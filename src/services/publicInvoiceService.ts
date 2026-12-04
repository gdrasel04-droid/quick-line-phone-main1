import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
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
const SYNC_CIRCUIT_BREAKER_KEY = 'quickline_sync_circuit_breaker_v1';
const MAX_LOGO_DATA_URL_LENGTH = 300000;

const TRANSIENT_BREAKER_MAX_AGE_MS = 3 * 60 * 1000;

export function isSyncCircuitBreakerOpenSync(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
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
  if (typeof localStorage === 'undefined') return;
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  const isQuota =
    code.includes('resource-exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota');
  const isPerm =
    code.includes('permission-denied') ||
    msg.includes('permission-denied') ||
    msg.includes('insufficient permissions');
  const isUnauth =
    code.includes('unauthenticated') || msg.includes('unauthenticated');
  if (!isQuota && !isPerm && !isUnauth) return;

  try {
    const now = Date.now();
    const cooldownMs = isQuota ? 86_400_000 : isPerm ? 21_600_000 : 3_600_000;
    const payload = {
      open: true,
      reason: isQuota ? 'quota_exceeded' : isPerm ? 'permission_denied' : 'unauthenticated',
      errorCode: code || (isQuota ? 'resource-exhausted' : isPerm ? 'permission-denied' : 'unauthenticated'),
      errorMessage: String(err?.message || 'Firestore sync paused by circuit breaker').slice(0, 400),
      openedAtMs: now,
      cooldownUntilMs: now + cooldownMs,
      failureCount: 1,
      requiresManualReset: isQuota || isPerm,
    };
    localStorage.setItem(SYNC_CIRCUIT_BREAKER_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

// In-memory digest & createdAt caches per publicInvoiceId to avoid duplicate reads & writes
const lastPublishedDigestById = new Map<string, string>();
const publishedCreatedAtById = new Map<string, string>();
const inFlightPublishes = new Map<string, Promise<boolean>>();
let lastPendingPublicCount: number = 0;

function readLocalPendingMap(): Record<string, PublicInvoiceReceipt> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PENDING_PUBLIC_INVOICES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getPendingPublicInvoiceCountSync(): number {
  const lsMap = readLocalPendingMap();
  return Math.max(Object.keys(lsMap).length, lastPendingPublicCount);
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

  if (clean.length <= 180000) {
    return clean;
  }

  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    try {
      const compressed = await new Promise<string>((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 260;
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
            const pngUrl = canvas.toDataURL('image/png');
            if (pngUrl.length <= MAX_LOGO_DATA_URL_LENGTH) {
              resolve(pngUrl);
              return;
            }
            const jpegUrl = canvas.toDataURL('image/jpeg', 0.82);
            resolve(jpegUrl.length <= MAX_LOGO_DATA_URL_LENGTH ? jpegUrl : '');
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
  return JSON.stringify(stableFields);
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
  if (map[publicInvoiceId]) {
    delete map[publicInvoiceId];
    lastPendingPublicCount = Object.keys(map).length;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(PENDING_PUBLIC_INVOICES_KEY, JSON.stringify(map));
      } catch {
        // ignore
      }
    }
    void idbStorage.savePendingPublicInvoices(map);
  }
}

function withPublicInvoiceTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err: any = new Error(`${label} timed out (>${ms}ms).`);
      err.code = 'timeout';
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
          publishedCreatedAtById.set(receipt.id, existingData.createdAt);
        }
      }
    } catch {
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
    publishedCreatedAtById.set(receipt.id, payloadToWrite.createdAt);
    removePendingPublicInvoice(receipt.id);
    lastPublishedDigestById.set(receipt.id, computeContentDigest(receipt));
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
      !params.sale.updatedAt &&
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

/**
 * Flushes any queued public invoice snapshots (from localStorage + IndexedDB) once online, authenticated,
 * and Sync Circuit Breaker is closed.
 */
export async function flushPendingPublicInvoices(): Promise<void> {
  if (
    isSyncCircuitBreakerOpenSync() ||
    !auth.currentUser ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return;
  }

  try {
    const lsMap = readLocalPendingMap();
    const idbMap = await idbStorage.loadPendingPublicInvoices();
    const mergedMap: Record<string, PublicInvoiceReceipt> = { ...idbMap, ...lsMap };
    const items = Object.values(mergedMap);
    lastPendingPublicCount = items.length;
    if (items.length === 0) return;

    for (const receipt of items) {
      if (
        isSyncCircuitBreakerOpenSync() ||
        !auth.currentUser ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) {
        break;
      }
      const ok = await writePublicInvoiceToFirestore(receipt);
      if (!ok && isSyncCircuitBreakerOpenSync()) {
        break;
      }
    }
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
 * Clears all pending public invoice publish queues and in-memory caches.
 */
export function clearPendingPublicInvoices(): void {
  lastPublishedDigestById.clear();
  publishedCreatedAtById.clear();
  inFlightPublishes.clear();
  lastPendingPublicCount = 0;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(PENDING_PUBLIC_INVOICES_KEY);
    } catch {
      // ignore
    }
  }
  void idbStorage.savePendingPublicInvoices({});
}
