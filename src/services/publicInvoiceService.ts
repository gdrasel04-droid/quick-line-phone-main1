import {
  collection,
  deleteDoc,
  doc,
  DocumentSnapshot,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  startAfter,
} from 'firebase/firestore';
import {
  auth,
  db,
  getLastQuotaObservedMessage,
  handleFirestoreError,
  isQuotaExceededError,
  OperationType,
  pauseFirestoreNetworkForQuota,
  wasQuotaErrorObservedRecently,
} from '../firebase';
import {
  PublicInvoiceLineItem,
  PublicInvoiceReceipt,
  Sale,
  ShopBranch,
  StoreSettings,
} from '../types';
import { formatTime12h, splitDateTime12h } from '../utils/dateUtils';
import {
  isValidPublicInvoiceId,
  resolvePublicInvoiceCredentials,
  sanitizePublicIdSegment,
} from '../utils/publicInvoiceLinks';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';
import { idbStorage } from './idbStorage';
import { resolveSaleVatPresentation } from '../utils/invoiceDiscountSummary';
export {
  fetchPublicInvoice,
  sanitizePublicReceiptRecord,
  type FetchPublicInvoiceResult,
} from './publicInvoiceReader';

const PENDING_PUBLIC_INVOICES_KEY = 'quickline_pending_public_invoices_v1';
const PENDING_PUBLIC_INVOICE_DELETES_KEY = 'quickline_pending_public_invoice_deletes_v1';
const SYNC_CIRCUIT_BREAKER_KEY = 'quickline_sync_circuit_breaker_v1';
const PUBLISHED_DIGEST_CACHE_KEY = 'quickline_pub_inv_digests_v1';
const MAX_LOGO_DATA_URL_LENGTH = 9500;

const TRANSIENT_BREAKER_MAX_AGE_MS = 3 * 60 * 1000;

export function isSyncCircuitBreakerOpenSync(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(SYNC_CIRCUIT_BREAKER_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed?.open) {
      localStorage.removeItem(SYNC_CIRCUIT_BREAKER_KEY);
      return false;
    }
    const now = Date.now();
    const isTransient =
      parsed.reason === 'timeout' || parsed.reason === 'repeated_failures';
    // Transient network/timeout pauses ALWAYS auto-expire — never permanently lock across days/restarts
    if (isTransient) {
      const openedAt = Number(parsed.openedAtMs || 0);
      const cooldownUntil = Number(parsed.cooldownUntilMs || 0);
      if (
        parsed.requiresManualReset ||
        cooldownUntil <= now ||
        (openedAt > 0 && now - openedAt > TRANSIENT_BREAKER_MAX_AGE_MS)
      ) {
        localStorage.removeItem(SYNC_CIRCUIT_BREAKER_KEY);
        return false;
      }
      return true;
    }
    if (!parsed.requiresManualReset && Number(parsed.cooldownUntilMs || 0) <= now) {
      localStorage.removeItem(SYNC_CIRCUIT_BREAKER_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function tripCircuitBreakerForPublicInvoiceError(err: any): void {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  const isQuota =
    isQuotaExceededError(err) ||
    ((code === 'timeout' || msg.includes('timed out')) && wasQuotaErrorObservedRecently(120_000));
  const isPerm =
    code.includes('permission-denied') ||
    msg.includes('permission-denied') ||
    msg.includes('insufficient permissions');
  const isUnauth =
    code.includes('unauthenticated') || msg.includes('unauthenticated');
  if (!isQuota && !isPerm && !isUnauth) return;

  if (isQuota) {
    pauseFirestoreNetworkForQuota();
  }

  try {
    if (typeof localStorage === 'undefined') return;
    const now = Date.now();
    const reason = isQuota ? 'quota_exceeded' : isPerm ? 'permission_denied' : 'unauthenticated';
    const cooldownMs = isQuota ? 86_400_000 : isPerm ? 21_600_000 : 3_600_000;
    const payload = {
      open: true,
      reason,
      errorCode: code || (isQuota ? 'resource-exhausted' : isPerm ? 'permission-denied' : 'unauthenticated'),
      errorMessage: String(
        (isQuota ? getLastQuotaObservedMessage() : '') ||
          err?.message ||
          'Firestore sync paused by circuit breaker'
      ).slice(0, 400),
      openedAtMs: now,
      cooldownUntilMs: now + cooldownMs,
      failureCount: 1,
      requiresManualReset: isQuota || isPerm,
    };
    localStorage.setItem(SYNC_CIRCUIT_BREAKER_KEY, JSON.stringify(payload));
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel('quickline_sync_coordination_v1');
        ch.postMessage({ type: 'CIRCUIT_BREAKER_OPENED', reason });
        ch.close();
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore storage errors
  }
}

// Persistent + in-memory digest & createdAt caches per publicInvoiceId to eliminate duplicate reads & writes
const CREATED_AT_CACHE_KEY = 'quickline_pub_inv_created_v1';
const lastPublishedDigestById = new Map<string, string>((() => {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PUBLISHED_DIGEST_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return Object.entries<string>(parsed).slice(-500);
        }
      }
    }
  } catch {}
  return [];
})());

function persistPublishedDigestEntry(id: string, digest: string) {
  if (!id || !digest) return;
  lastPublishedDigestById.set(id, digest);
  try {
    if (typeof localStorage !== 'undefined') {
      const entries = Array.from(lastPublishedDigestById.entries()).slice(-500);
      localStorage.setItem(PUBLISHED_DIGEST_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    }
  } catch {}
}

function removePublishedDigestEntry(id: string) {
  if (!id) return;
  lastPublishedDigestById.delete(id);
  try {
    if (typeof localStorage !== 'undefined') {
      const entries = Array.from(lastPublishedDigestById.entries()).slice(-500);
      localStorage.setItem(PUBLISHED_DIGEST_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    }
  } catch {}
}

const publishedCreatedAtById = new Map<string, string>((() => {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(CREATED_AT_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return Object.entries<string>(parsed).slice(-300);
        }
      }
    }
  } catch {}
  return [];
})());
const inFlightPublishes = new Map<string, Promise<boolean>>();
const publicPublishRetryAfterMs = new Map<string, number>();
const publicPublishFailureCount = new Map<string, number>();
const publicDeleteRetryAfterMs = new Map<string, number>();
const publicDeleteFailureCount = new Map<string, number>();
const MAX_PUBLIC_AUTO_RETRIES = 3;
let lastPendingPublicCount: number = 0;

function persistCreatedAtCacheEntry(id: string, createdAt: string) {
  if (!id || !createdAt) return;
  publishedCreatedAtById.set(id, createdAt);
  try {
    if (typeof localStorage !== 'undefined') {
      const entries = Array.from(publishedCreatedAtById.entries()).slice(-300);
      localStorage.setItem(CREATED_AT_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    }
  } catch {}
}

function removeCreatedAtCacheEntry(id: string) {
  if (!id) return;
  publishedCreatedAtById.delete(id);
  try {
    if (typeof localStorage !== 'undefined') {
      const entries = Array.from(publishedCreatedAtById.entries()).slice(-300);
      localStorage.setItem(CREATED_AT_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    }
  } catch {}
}

function readLocalPendingMap(): Record<string, PublicInvoiceReceipt> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(PENDING_PUBLIC_INVOICES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readPendingPublicDeletes(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(PENDING_PUBLIC_INVOICE_DELETES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? Array.from(new Set(parsed.map((x) => String(x || '').trim()).filter(isValidPublicInvoiceId)))
      : [];
  } catch {
    return [];
  }
}

function writePendingPublicDeletes(ids: string[]) {
  const unique = Array.from(
    new Set((ids || []).map((x) => String(x || '').trim()).filter(isValidPublicInvoiceId))
  ).slice(-2000);
  if (typeof localStorage !== 'undefined') {
    try {
      if (unique.length === 0) {
        localStorage.removeItem(PENDING_PUBLIC_INVOICE_DELETES_KEY);
      } else {
        localStorage.setItem(PENDING_PUBLIC_INVOICE_DELETES_KEY, JSON.stringify(unique));
      }
    } catch {
      // ignore storage errors
    }
  }
}

function enqueuePendingPublicDeletes(ids: string[]) {
  const existing = readPendingPublicDeletes();
  writePendingPublicDeletes([...existing, ...ids]);
}

function removePendingPublicDelete(id: string) {
  const clean = String(id || '').trim();
  if (!clean) return;
  const existing = readPendingPublicDeletes();
  if (existing.includes(clean)) {
    writePendingPublicDeletes(existing.filter((x) => x !== clean));
  }
}

export function getPendingPublicInvoiceCountSync(): number {
  const lsMap = readLocalPendingMap();
  const now = Date.now();
  const activePendingIds = Object.keys(lsMap).filter((id) => {
    const fails = publicPublishFailureCount.get(id) || 0;
    const retryAfter = publicPublishRetryAfterMs.get(id) || 0;
    return fails < MAX_PUBLIC_AUTO_RETRIES && now >= retryAfter;
  });
  const pendingDeletes = readPendingPublicDeletes().filter((id) => {
    const fails = publicDeleteFailureCount.get(id) || 0;
    const retryAfter = publicDeleteRetryAfterMs.get(id) || 0;
    return fails < MAX_PUBLIC_AUTO_RETRIES && now >= retryAfter;
  });
  return Math.max(activePendingIds.length, lastPendingPublicCount) + pendingDeletes.length;
}

function clipString(value: unknown, maxLen: number): string {
  const s = String(value ?? '').trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen).trim();
}

function roundBhd(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(3));
}

function normalizeVatRate(rate?: number): number {
  const num = Number(rate);
  if (!Number.isFinite(num) || num < 0) return 0;
  if (num > 0 && num < 1) return Number((num * 100).toFixed(2));
  return Number(num.toFixed(2));
}

function formatPaymentMethodLabel(method?: string): string {
  switch (method) {
    case 'benefit_pay':
      return 'BenefitPay (Fawri+ / QR)';
    case 'cash':
      return 'Cash';
    case 'card':
      return 'Card (Debit / Credit POS)';
    case 'customer_credit':
      return 'Customer Credit / On Account';
    case 'customer_advance':
      return 'Customer Advance Deposit';
    case 'partial':
      return 'Partial Payment';
    case 'split':
      return 'Split Payment';
    default:
      return clipString((method || 'Cash').replace(/_/g, ' ').toUpperCase(), 80);
  }
}

/**
 * Downscales an inline Data URL shop logo if needed so the public invoice document
 * stays compact and well below Firestore's 1MB document limit while remaining crisp.
 */
export async function prepareLogoForPublicInvoice(rawLogo?: string | null): Promise<string> {
  const clean = String(rawLogo || '').trim();
  if (!clean) return '';

  if (clean.startsWith('https://') || clean.startsWith('http://') || clean.startsWith('/')) {
    return clean.length <= 2000 ? clean : '';
  }

  if (!clean.startsWith('data:image/')) {
    return '';
  }

  if (clean.length <= 8000) {
    return clean;
  }

  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    try {
      const compressed = await new Promise<string>((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 96;
            const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
            const targetW = Math.max(1, Math.round((img.width || maxDim) * scale));
            const targetH = Math.max(1, Math.round((img.height || maxDim) * scale));
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve('');
              return;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const jpegUrl = canvas.toDataURL('image/jpeg', 0.72);
            if (jpegUrl.length <= MAX_LOGO_DATA_URL_LENGTH) {
              resolve(jpegUrl);
              return;
            }
            const compactJpeg = canvas.toDataURL('image/jpeg', 0.52);
            resolve(compactJpeg.length <= MAX_LOGO_DATA_URL_LENGTH ? compactJpeg : '');
          } catch {
            resolve('');
          }
        };
        img.onerror = () => resolve('');
        img.src = clean;
      });
      if (compressed) return compressed;
    } catch {
      // fall through
    }
  }

  return clean.length <= MAX_LOGO_DATA_URL_LENGTH ? clean : '';
}

function formatReceiptDateTime(sale: Sale): string {
  const raw = (sale.date || sale.createdAt || '').trim();
  if (!raw) {
    return new Date().toISOString().replace('T', ' ').slice(0, 16);
  }
  const parts = splitDateTime12h(raw, '');
  if (parts.time) {
    return clipString(`${parts.date} ${parts.time}`, 80);
  }
  if (sale.createdAt) {
    const fallbackTime = formatTime12h(sale.createdAt, '');
    if (fallbackTime) {
      return clipString(`${parts.date || raw} ${fallbackTime}`, 80);
    }
  }
  return clipString(raw, 80);
}

/**
 * Constructs a schema-validated PublicInvoiceReceipt payload containing ONLY
 * business, VAT, item, payment, and terms fields. All customer personal details
 * (name, phone, address, email, free-form customer notes) are strictly excluded.
 */
export async function buildPublicInvoiceReceiptPayload(params: {
  sale: Sale;
  settings: StoreSettings;
  branch?: ShopBranch | null;
  invoiceDateTimeFull?: string;
}): Promise<PublicInvoiceReceipt | null> {
  const { sale, settings, branch, invoiceDateTimeFull } = params;
  if (!sale || !sale.invoiceNumber) return null;

  const shopId = sanitizePublicIdSegment(sale.shopId || branch?.id || 'branch_1', 128);
  const saleId = sanitizePublicIdSegment(sale.id || sale.invoiceNumber, 128);
  const { publicQrId, publicQrToken } = resolvePublicInvoiceCredentials({
    shopId,
    saleId,
    invoiceNumber: sale.invoiceNumber,
    dateSeed: sale.createdAt || sale.date || '',
    publicQrId: sale.publicQrId,
    publicQrToken: sale.publicQrToken,
  });

  if (!isValidPublicInvoiceId(publicQrId) || !isValidPublicInvoiceId(publicQrToken)) {
    return null;
  }

  const sellerName = clipString(
    settings.shopName || settings.storeName || branch?.name || '',
    150
  );
  const sellerTagline = clipString(settings.tagline || '', 200);
  const saleVatPresentation = resolveSaleVatPresentation(sale, settings);
  const isVatEnabled = saleVatPresentation.isVatApplied;
  const vatNumber = isVatEnabled ? clipString(settings.vatNumber || branch?.vatNumber || '', 50) : '';
  const crNumber = clipString(settings.crNumber || branch?.crNumber || '', 50);
  const sellerAddress = clipString(
    settings.address || settings.location || branch?.location || '',
    250
  );
  const sellerPhone = clipString(settings.phone || branch?.phone || '', 60);
  const sellerEmail = clipString(settings.email || branch?.email || '', 150);
  const rawLogo = settings.logoUrl || settings.logo || branch?.logoUrl || branch?.logo || '';
  const sellerLogoUrl = await prepareLogoForPublicInvoice(rawLogo);

  const items: PublicInvoiceLineItem[] = (sale.items || []).slice(0, 200).map((it, idx) => {
    const qty = Number.isFinite(Number(it.quantity)) ? Number(it.quantity) : 1;
    const unitPrice = roundBhd(it.unitPrice);
    const discount = roundBhd(it.discount || 0);
    const lineTotal = roundBhd(it.total ?? Math.max(0, unitPrice * qty - discount));
    const imeiList =
      Array.isArray(it.imeiNumbers) && it.imeiNumbers.length > 0
        ? it.imeiNumbers.filter(Boolean).join(', ')
        : it.imei || '';

    const lineItem: PublicInvoiceLineItem = {
      name: clipString(it.productName || `Item ${idx + 1}`, 150),
      quantity: qty,
      unitPrice,
      discount,
      total: lineTotal,
    };
    if (it.warranty && it.warranty.trim()) {
      lineItem.warranty = clipString(it.warranty, 100);
    }
    if (imeiList.trim()) {
      lineItem.imeiSummary = clipString(imeiList, 120);
    }
    return lineItem;
  });

  const rawRate =
    typeof sale.taxRate === 'number' && !Number.isNaN(sale.taxRate) && sale.taxRate >= 0
      ? sale.taxRate
      : Number(settings.taxRate ?? 10);

  const footerText = clipString(
    (settings.invoiceFooter ?? settings.receiptFooterText ?? '').trim(),
    500
  );
  const termsText = clipString((settings.invoiceTermsAndConditions ?? '').trim(), 1000);

  const createdAt = clipString(
    sale.createdAt || sale.originalDate || sale.date || new Date().toISOString(),
    60
  );
  const updatedAt = clipString(new Date().toISOString(), 60);

  const status: 'completed' | 'partial_due' | 'refunded' =
    sale.status === 'refunded'
      ? 'refunded'
      : Number(sale.dueAmount || 0) > 0.0001
      ? 'partial_due'
      : 'completed';

  const receipt: PublicInvoiceReceipt = {
    id: publicQrId,
    shopId,
    saleId,
    accessToken: publicQrToken,
    sellerName: sellerName || 'Shop',
    vatNumber,
    invoiceNumber: clipString(sale.invoiceNumber, 60),
    invoiceDateTime: clipString(invoiceDateTimeFull || formatReceiptDateTime(sale), 80),
    items,
    subtotal: roundBhd(sale.subtotal),
    discount: roundBhd(sale.discount),
    vatRate: isVatEnabled ? saleVatPresentation.taxRatePercent : 0,
    vatAmount: isVatEnabled ? roundBhd(sale.taxAmount) : 0,
    grandTotal: roundBhd(sale.grandTotal),
    paidAmount: roundBhd(sale.paidAmount),
    dueAmount: roundBhd(sale.dueAmount),
    paymentMethod: formatPaymentMethodLabel(sale.paymentMethod),
    currency: clipString(settings.currency || 'BHD', 12) || 'BHD',
    status,
    createdAt,
    updatedAt,
  };

  if (sellerTagline) receipt.sellerTagline = sellerTagline;
  if (sellerLogoUrl) receipt.sellerLogoUrl = sellerLogoUrl;
  if (crNumber) receipt.crNumber = crNumber;
  if (sellerAddress) receipt.sellerAddress = sellerAddress;
  if (sellerPhone) receipt.sellerPhone = sellerPhone;
  if (sellerEmail) receipt.sellerEmail = sellerEmail;
  if (footerText) receipt.footerText = footerText;
  if (termsText) receipt.termsText = termsText;

  return receipt;
}

function computeContentDigest(receipt: PublicInvoiceReceipt): string {
  const { updatedAt: _omitUpdated, ...stableFields } = receipt;
  const serialized = JSON.stringify(stableFields);
  let hash = 0x811c9dc5;
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${serialized.length}_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function enqueuePendingPublicInvoice(receipt: PublicInvoiceReceipt) {
  const map = readLocalPendingMap();
  map[receipt.id] = receipt;
  // Bound queue size safely for localStorage mirror while preserving full map in IndexedDB
  const entries = Object.entries(map).slice(-100);
  const nextMap = Object.fromEntries(entries);
  lastPendingPublicCount = Object.keys(nextMap).length;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(PENDING_PUBLIC_INVOICES_KEY, JSON.stringify(nextMap));
    } catch {
      // ignore storage quota issues; IndexedDB stores full queue
    }
  }
  void idbStorage.savePendingPublicInvoices(nextMap);
}

function removePendingPublicInvoice(publicInvoiceId: string) {
  const map = readLocalPendingMap();
  let updatedMap = map;
  if (map[publicInvoiceId]) {
    delete map[publicInvoiceId];
    updatedMap = map;
    lastPendingPublicCount = Object.keys(map).length;
    if (typeof localStorage !== 'undefined') {
      try {
        if (lastPendingPublicCount === 0) {
          localStorage.removeItem(PENDING_PUBLIC_INVOICES_KEY);
        } else {
          localStorage.setItem(PENDING_PUBLIC_INVOICES_KEY, JSON.stringify(map));
        }
      } catch {
        // ignore
      }
    }
  }
  publicPublishRetryAfterMs.delete(publicInvoiceId);
  publicPublishFailureCount.delete(publicInvoiceId);
  void idbStorage
    .loadPendingPublicInvoices()
    .then((idbMap) => {
      if (idbMap && idbMap[publicInvoiceId]) {
        const nextIdb = { ...idbMap };
        delete nextIdb[publicInvoiceId];
        lastPendingPublicCount = Math.max(Object.keys(updatedMap).length, Object.keys(nextIdb).length);
        return idbStorage.savePendingPublicInvoices(nextIdb);
      }
      return undefined;
    })
    .catch(() => {});
}

function withPublicInvoiceTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  if (wasQuotaErrorObservedRecently(120_000)) {
    const err: any = new Error(
      getLastQuotaObservedMessage() || `${label} aborted: Firestore daily quota exceeded.`
    );
    err.code = 'resource-exhausted';
    return Promise.reject(err);
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err: any = new Error(`${label} timed out (>${ms}ms).`);
      err.code = wasQuotaErrorObservedRecently(120_000) ? 'resource-exhausted' : 'timeout';
      reject(err);
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function writePublicInvoiceToFirestore(
  receipt: PublicInvoiceReceipt,
  options?: { isKnownNewSale?: boolean }
): Promise<boolean> {
  if (
    isSyncCircuitBreakerOpenSync() ||
    !auth.currentUser ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    enqueuePendingPublicInvoice(receipt);
    return false;
  }

  const docPath = `public_invoices/${receipt.id}`;
  const docRef = doc(db, 'public_invoices', receipt.id);

  // Preserve immutable createdAt if known locally or cached; skip redundant getDoc for brand-new sales
  let payloadToWrite = { ...receipt };
  const cachedCreatedAt = publishedCreatedAtById.get(receipt.id);
  if (cachedCreatedAt) {
    payloadToWrite.createdAt = cachedCreatedAt;
  } else if (!options?.isKnownNewSale) {
    try {
      const existingSnap = await withPublicInvoiceTimeout(
        getDoc(docRef),
        10000,
        'Public invoice read'
      );
      if (existingSnap.exists()) {
        const existingData = existingSnap.data();
        if (existingData?.createdAt && typeof existingData.createdAt === 'string') {
          payloadToWrite.createdAt = existingData.createdAt;
          persistCreatedAtCacheEntry(receipt.id, existingData.createdAt);
        }
      }
    } catch (readErr: any) {
      tripCircuitBreakerForPublicInvoiceError(readErr);
      if (isSyncCircuitBreakerOpenSync()) {
        enqueuePendingPublicInvoice(receipt);
        return false;
      }
      // Proceed with constructed createdAt
    }
  }

  const cleanDoc = sanitizeForFirestore(payloadToWrite);
  try {
    await withPublicInvoiceTimeout(
      setDoc(docRef, cleanDoc, { merge: false }),
      15000,
      'Public invoice publish'
    );
    persistCreatedAtCacheEntry(receipt.id, payloadToWrite.createdAt);
    removePendingPublicInvoice(receipt.id);
    persistPublishedDigestEntry(receipt.id, computeContentDigest(receipt));
    return true;
  } catch (err: any) {
    tripCircuitBreakerForPublicInvoiceError(err);
    const msg = String(err?.message || '');
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      try {
        handleFirestoreError(err, OperationType.WRITE, docPath);
      } catch {
        // Logged via handleFirestoreError; avoid crashing UI background sync
      }
    }
    enqueuePendingPublicInvoice(receipt);
    return false;
  }
}

/**
 * Publishes or updates the read-only customer receipt snapshot in Firestore `/public_invoices/{id}`.
 * Automatically skips redundant identical writes and queues offline changes cleanly.
 */
export async function publishPublicInvoiceForSale(params: {
  sale: Sale;
  settings: StoreSettings;
  branch?: ShopBranch | null;
  invoiceDateTimeFull?: string;
  force?: boolean;
}): Promise<boolean> {
  try {
    const receipt = await buildPublicInvoiceReceiptPayload(params);
    if (!receipt) return false;

    removePendingPublicDelete(receipt.id);

    const digest = computeContentDigest(receipt);
    if (!params.force && lastPublishedDigestById.get(receipt.id) === digest) {
      return true;
    }

    if (
      !auth.currentUser ||
      (typeof navigator !== 'undefined' && !navigator.onLine) ||
      isSyncCircuitBreakerOpenSync()
    ) {
      enqueuePendingPublicInvoice(receipt);
      return false;
    }

    const existingPromise = inFlightPublishes.get(receipt.id);
    if (existingPromise) {
      return await existingPromise;
    }

    const isKnownNewSale =
      !params.force &&
      (!params.sale.updatedAt || params.sale.updatedAt === params.sale.createdAt) &&
      !lastPublishedDigestById.has(receipt.id);

    const job = writePublicInvoiceToFirestore(receipt, { isKnownNewSale }).finally(() => {
      inFlightPublishes.delete(receipt.id);
    });
    inFlightPublishes.set(receipt.id, job);
    return await job;
  } catch {
    return false;
  }
}

function buildActiveSaleIdLookups(activeSales: Sale[]): {
  validPublicIds: Set<string>;
  validSaleIds: Set<string>;
} {
  const validPublicIds = new Set<string>();
  const validSaleIds = new Set<string>();
  for (const s of activeSales || []) {
    if (!s) continue;
    if (s.id) validSaleIds.add(String(s.id));
    if (s.publicQrId && isValidPublicInvoiceId(s.publicQrId)) {
      validPublicIds.add(s.publicQrId);
    }
    if (s.invoiceNumber) {
      const shopId = sanitizePublicIdSegment(s.shopId || 'branch_1', 128);
      const saleId = sanitizePublicIdSegment(s.id || s.invoiceNumber, 128);
      const { publicQrId } = resolvePublicInvoiceCredentials({
        shopId,
        saleId,
        invoiceNumber: s.invoiceNumber,
        dateSeed: s.createdAt || s.date || '',
        publicQrId: s.publicQrId,
        publicQrToken: s.publicQrToken,
      });
      if (publicQrId && isValidPublicInvoiceId(publicQrId)) {
        validPublicIds.add(publicQrId);
      }
    }
  }
  return { validPublicIds, validSaleIds };
}

/**
 * Flushes any queued public invoice deletions AND pending publishes once online, authenticated,
 * and Sync Circuit Breaker is closed. Also discards stale queued publishes for locally deleted sales.
 */
export async function flushPendingPublicInvoices(options?: {
  activeSales?: Sale[];
}): Promise<void> {
  if (
    isSyncCircuitBreakerOpenSync() ||
    !auth.currentUser ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return;
  }

  const nowMs = Date.now();
  // 1. Flush any queued deletions first so deleted invoices are guaranteed removed from Firestore
  const pendingDeletes = readPendingPublicDeletes().filter((id) => {
    const fails = publicDeleteFailureCount.get(id) || 0;
    const retryAfter = publicDeleteRetryAfterMs.get(id) || 0;
    return fails < MAX_PUBLIC_AUTO_RETRIES && nowMs >= retryAfter;
  });
  if (pendingDeletes.length > 0) {
    const delRes = await deletePublicInvoicesFromCloud(pendingDeletes);
    if (delRes.queuedCount > 0) {
      for (const id of readPendingPublicDeletes()) {
        const nextFails = (publicDeleteFailureCount.get(id) || 0) + 1;
        publicDeleteFailureCount.set(id, nextFails);
        publicDeleteRetryAfterMs.set(id, Date.now() + Math.min(600_000, 30_000 * nextFails));
      }
    }
    if (isSyncCircuitBreakerOpenSync()) return;
  }

  // 2. Flush queued publishes (skipping any invoice whose parent sale has been deleted)
  try {
    const lsMap = readLocalPendingMap();
    const idbMap = await idbStorage.loadPendingPublicInvoices();
    const mergedMap: Record<string, PublicInvoiceReceipt> = { ...idbMap, ...lsMap };
    const items = Object.values(mergedMap);
    const eligibleItems = items.filter((r) => {
      const fails = publicPublishFailureCount.get(r.id) || 0;
      const retryAfter = publicPublishRetryAfterMs.get(r.id) || 0;
      return fails < MAX_PUBLIC_AUTO_RETRIES && Date.now() >= retryAfter;
    });
    lastPendingPublicCount = eligibleItems.length;
    if (eligibleItems.length === 0) return;

    const activeLookup = options?.activeSales
      ? buildActiveSaleIdLookups(options.activeSales)
      : null;

    let remainingEligible = eligibleItems.length;
    for (const receipt of eligibleItems) {
      if (
        isSyncCircuitBreakerOpenSync() ||
        !auth.currentUser ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) {
        break;
      }

      if (activeLookup) {
        const stillExists =
          activeLookup.validPublicIds.has(receipt.id) ||
          (receipt.saleId && activeLookup.validSaleIds.has(String(receipt.saleId)));
        if (!stillExists) {
          removePendingPublicInvoice(receipt.id);
          await deletePublicInvoicesFromCloud([receipt.id]);
          remainingEligible = Math.max(0, remainingEligible - 1);
          continue;
        }
      }

      const ok = await writePublicInvoiceToFirestore(receipt);
      if (ok) {
        remainingEligible = Math.max(0, remainingEligible - 1);
      } else {
        const nextFails = (publicPublishFailureCount.get(receipt.id) || 0) + 1;
        publicPublishFailureCount.set(receipt.id, nextFails);
        publicPublishRetryAfterMs.set(receipt.id, Date.now() + Math.min(600_000, 30_000 * nextFails));
        remainingEligible = Math.max(0, remainingEligible - 1);
        if (isSyncCircuitBreakerOpenSync()) {
          break;
        }
      }
    }
    lastPendingPublicCount = remainingEligible;
  } catch {
    // ignore
  }
}

/**
 * Collects all known public_invoices document IDs from sales and pending local/IDB queues
 * so they can be deleted individually from Firestore (where collection list is disallowed).
 */
export async function collectAllKnownPublicInvoiceIds(sales: Sale[]): Promise<string[]> {
  const ids = new Set<string>();
  if (Array.isArray(sales)) {
    for (const s of sales) {
      if (!s) continue;
      if (s.publicQrId && isValidPublicInvoiceId(s.publicQrId)) {
        ids.add(s.publicQrId);
      }
      if (s.invoiceNumber) {
        const shopId = sanitizePublicIdSegment(s.shopId || 'branch_1', 128);
        const saleId = sanitizePublicIdSegment(s.id || s.invoiceNumber, 128);
        const { publicQrId } = resolvePublicInvoiceCredentials({
          shopId,
          saleId,
          invoiceNumber: s.invoiceNumber,
          dateSeed: s.createdAt || s.date || '',
          publicQrId: s.publicQrId,
          publicQrToken: s.publicQrToken,
        });
        if (publicQrId && isValidPublicInvoiceId(publicQrId)) {
          ids.add(publicQrId);
        }
      }
    }
  }
  const lsMap = readLocalPendingMap();
  for (const key of Object.keys(lsMap)) {
    if (isValidPublicInvoiceId(key)) ids.add(key);
  }
  try {
    const idbMap = await idbStorage.loadPendingPublicInvoices();
    for (const key of Object.keys(idbMap)) {
      if (isValidPublicInvoiceId(key)) ids.add(key);
    }
  } catch {
    // ignore
  }
  return Array.from(ids);
}

/**
 * Permanently deletes public receipt snapshots from Firestore `/public_invoices/{id}`
 * and persists failed/offline IDs in `quickline_pending_public_invoice_deletes_v1` so they
 * are guaranteed to delete on the next sync pass.
 */
export async function deletePublicInvoicesFromCloud(publicInvoiceIds: string[]): Promise<{
  deletedCount: number;
  queuedCount: number;
}> {
  const uniqueIds = Array.from(
    new Set((publicInvoiceIds || []).map((id) => String(id || '').trim()).filter(isValidPublicInvoiceId))
  );
  if (uniqueIds.length === 0) return { deletedCount: 0, queuedCount: 0 };

  for (const id of uniqueIds) {
    removePendingPublicInvoice(id);
    removePublishedDigestEntry(id);
    removeCreatedAtCacheEntry(id);
  }
  enqueuePendingPublicDeletes(uniqueIds);

  if (
    isSyncCircuitBreakerOpenSync() ||
    !auth.currentUser ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return { deletedCount: 0, queuedCount: uniqueIds.length };
  }

  let deletedCount = 0;
  let queuedCount = 0;
  const BATCH_SIZE = 5;

  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    if (isSyncCircuitBreakerOpenSync()) {
      queuedCount += uniqueIds.length - i;
      break;
    }
    const batch = uniqueIds.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (id) => {
        try {
          await withPublicInvoiceTimeout(
            deleteDoc(doc(db, 'public_invoices', id)),
            10000,
            `Public invoice delete (${id})`
          );
          removePendingPublicDelete(id);
          deletedCount += 1;
        } catch (err: any) {
          const code = String(err?.code || '').toLowerCase();
          if (code.includes('not-found')) {
            removePendingPublicDelete(id);
            return;
          }
          tripCircuitBreakerForPublicInvoiceError(err);
          queuedCount += 1;
        }
      })
    );
  }

  return { deletedCount, queuedCount };
}

/**
 * Scans bounded pages of Firestore `/public_invoices` (Super Admin only per security rules)
 * and permanently removes any orphaned/deleted receipt documents whose saleId & id no longer
 * exist in `activeSales`.
 */
export async function cleanupOrphanedPublicInvoicesInCloud(
  activeSales: Sale[],
  options?: {
    isSuperAdmin?: boolean;
    maxPages?: number;
    pageSize?: number;
  }
): Promise<{
  scanned: number;
  deleted: number;
  hasMore: boolean;
  error?: string;
}> {
  if (!options?.isSuperAdmin) {
    return {
      scanned: 0,
      deleted: 0,
      hasMore: false,
      error: 'Super Admin access required to list all public invoices.',
    };
  }
  if (
    isSyncCircuitBreakerOpenSync() ||
    !auth.currentUser ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return {
      scanned: 0,
      deleted: 0,
      hasMore: false,
      error: 'Offline or authentication unavailable.',
    };
  }

  const { validPublicIds, validSaleIds } = buildActiveSaleIdLookups(activeSales || []);
  const pageSize = Math.min(250, Math.max(20, Number(options?.pageSize ?? 200)));
  const maxPages = Math.min(10, Math.max(1, Number(options?.maxPages ?? 5)));

  let scanned = 0;
  let deleted = 0;
  let hasMore = false;
  let cursorDoc: DocumentSnapshot | null = null;

  try {
    for (let pageIdx = 0; pageIdx < maxPages; pageIdx++) {
      if (isSyncCircuitBreakerOpenSync()) break;
      const q = cursorDoc
        ? query(collection(db, 'public_invoices'), startAfter(cursorDoc), limit(pageSize))
        : query(collection(db, 'public_invoices'), limit(pageSize));
      const snap = await withPublicInvoiceTimeout(
        getDocs(q),
        15000,
        `Scan public invoices (page ${pageIdx + 1})`
      );
      if (snap.empty) {
        hasMore = false;
        break;
      }

      scanned += snap.docs.length;
      cursorDoc = snap.docs[snap.docs.length - 1];
      hasMore = snap.docs.length === pageSize;

      const orphanIds: string[] = [];
      for (const docSnap of snap.docs) {
        const data = docSnap.data() as Partial<PublicInvoiceReceipt> | undefined;
        const saleId = data?.saleId ? String(data.saleId) : '';
        const stillExists =
          validPublicIds.has(docSnap.id) || (saleId && validSaleIds.has(saleId));
        if (!stillExists) {
          orphanIds.push(docSnap.id);
        }
      }

      if (orphanIds.length > 0) {
        const res = await deletePublicInvoicesFromCloud(orphanIds);
        deleted += res.deletedCount;
      }

      if (!hasMore) break;
    }

      return { scanned, deleted, hasMore };
  } catch (err: any) {
    tripCircuitBreakerForPublicInvoiceError(err);
    return {
      scanned,
      deleted,
      hasMore,
      error: err?.message || 'Failed to clean orphaned public invoices.',
    };
  }
}

function extractPublicReceiptYmd(primary?: string | null, fallback?: string | null): string {
  for (const val of [primary, fallback]) {
    const raw = String(val || '').trim();
    if (!raw) continue;
    const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const dmy = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  return '';
}

/**
 * Deletes Firestore `/public_invoices` documents whose receipt/created date falls within
 * `[fromDate, toDate]` while preserving any receipt whose sale still exists in `activeSales`
 * (e.g. protected unpaid due invoices).
 */
export async function cleanupPublicInvoicesInCloudByDateRange(params: {
  fromDate: string;
  toDate: string;
  activeSales: Sale[];
  isSuperAdmin?: boolean;
  maxPages?: number;
  pageSize?: number;
}): Promise<{
  scanned: number;
  deleted: number;
  hasMore: boolean;
  error?: string;
}> {
  if (!params.isSuperAdmin) {
    return {
      scanned: 0,
      deleted: 0,
      hasMore: false,
      error: 'Super Admin access required to scan all public invoices by date.',
    };
  }
  const fromDate = extractPublicReceiptYmd(params.fromDate);
  const toDate = extractPublicReceiptYmd(params.toDate);
  if (!fromDate || !toDate || fromDate > toDate) {
    return {
      scanned: 0,
      deleted: 0,
      hasMore: false,
      error: 'Invalid date range.',
    };
  }
  if (
    isSyncCircuitBreakerOpenSync() ||
    !auth.currentUser ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return {
      scanned: 0,
      deleted: 0,
      hasMore: false,
      error: 'Offline or authentication unavailable.',
    };
  }

  const { validPublicIds, validSaleIds } = buildActiveSaleIdLookups(params.activeSales || []);
  const pageSize = Math.min(250, Math.max(20, Number(params.pageSize ?? 200)));
  const maxPages = Math.min(10, Math.max(1, Number(params.maxPages ?? 8)));

  let scanned = 0;
  let deleted = 0;
  let hasMore = false;
  let cursorDoc: DocumentSnapshot | null = null;

  try {
    for (let pageIdx = 0; pageIdx < maxPages; pageIdx++) {
      if (isSyncCircuitBreakerOpenSync()) break;
      const q = cursorDoc
        ? query(collection(db, 'public_invoices'), startAfter(cursorDoc), limit(pageSize))
        : query(collection(db, 'public_invoices'), limit(pageSize));
      const snap = await withPublicInvoiceTimeout(
        getDocs(q),
        15000,
        `Scan public invoices by date (page ${pageIdx + 1})`
      );
      if (snap.empty) {
        hasMore = false;
        break;
      }

      scanned += snap.docs.length;
      cursorDoc = snap.docs[snap.docs.length - 1];
      hasMore = snap.docs.length === pageSize;

      const deleteIds: string[] = [];
      for (const docSnap of snap.docs) {
        const data = docSnap.data() as Partial<PublicInvoiceReceipt> | undefined;
        const saleId = data?.saleId ? String(data.saleId) : '';
        const stillExistsInActive =
          validPublicIds.has(docSnap.id) || (saleId && validSaleIds.has(saleId));
        if (stillExistsInActive) continue;

        const ymd = extractPublicReceiptYmd(data?.createdAt, data?.invoiceDateTime);
        if (ymd && ymd >= fromDate && ymd <= toDate) {
          deleteIds.push(docSnap.id);
        }
      }

      if (deleteIds.length > 0) {
        const res = await deletePublicInvoicesFromCloud(deleteIds);
        deleted += res.deletedCount;
      }

      if (!hasMore) break;
    }

    return { scanned, deleted, hasMore };
  } catch (err: any) {
    tripCircuitBreakerForPublicInvoiceError(err);
    return {
      scanned,
      deleted,
      hasMore,
      error: err?.message || 'Failed to clean public invoices by date range.',
    };
  }
}

/**
 * Clears all pending public invoice publish/delete queues and in-memory caches.
 */
export function clearPendingPublicInvoices(): void {
  lastPublishedDigestById.clear();
  publishedCreatedAtById.clear();
  inFlightPublishes.clear();
  lastPendingPublicCount = 0;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(PENDING_PUBLIC_INVOICES_KEY);
      localStorage.removeItem(PENDING_PUBLIC_INVOICE_DELETES_KEY);
      localStorage.removeItem(CREATED_AT_CACHE_KEY);
      localStorage.removeItem(PUBLISHED_DIGEST_CACHE_KEY);
    } catch {
      // ignore
    }
  }
  void idbStorage.savePendingPublicInvoices({});
}
