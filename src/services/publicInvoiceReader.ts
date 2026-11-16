import firebaseConfig from '../../firebase-applet-config.json';
import { PublicInvoiceLineItem, PublicInvoiceReceipt } from '../types';
import { isValidPublicInvoiceId } from '../utils/publicInvoiceLinks';

export interface FetchPublicInvoiceResult {
  status: 'found' | 'not_found' | 'invalid_link' | 'error';
  invoice?: PublicInvoiceReceipt;
}

interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number | string;
  booleanValue?: boolean;
  nullValue?: null;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

function decodeFirestoreRestValue(val?: FirestoreRestValue | null): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val && val.stringValue !== undefined) return String(val.stringValue);
  if ('integerValue' in val && val.integerValue !== undefined) return Number(val.integerValue);
  if ('doubleValue' in val && val.doubleValue !== undefined) return Number(val.doubleValue);
  if ('booleanValue' in val && val.booleanValue !== undefined) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val && val.arrayValue) {
    const arr = Array.isArray(val.arrayValue.values) ? val.arrayValue.values : [];
    return arr.map((item) => decodeFirestoreRestValue(item));
  }
  if ('mapValue' in val && val.mapValue) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreRestDocument(fields?: Record<string, FirestoreRestValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [key, val] of Object.entries(fields)) {
    out[key] = decodeFirestoreRestValue(val);
  }
  return out;
}

function safeNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Strictly constructs a sanitized PublicInvoiceReceipt containing ONLY business, VAT, item,
 * and payment fields — explicitly stripping any customer PII (name, phone, address, email, notes)
 * even if present on historical snapshots.
 */
export function sanitizePublicReceiptRecord(raw: Record<string, unknown>): PublicInvoiceReceipt | null {
  const invoiceNumber = String(raw.invoiceNumber || '').trim();
  const id = String(raw.id || '').trim();
  const shopId = String(raw.shopId || '').trim();
  const saleId = String(raw.saleId || '').trim();
  const accessToken = String(raw.accessToken || '').trim();
  const sellerName = String(raw.sellerName || '').trim();
  const invoiceDateTime = String(raw.invoiceDateTime || '').trim();

  if (!id || !invoiceNumber || !accessToken || !sellerName) {
    return null;
  }

  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: PublicInvoiceLineItem[] = rawItems.slice(0, 200).map((it: any, idx: number) => {
    const item: PublicInvoiceLineItem = {
      name: String(it?.name || `Item ${idx + 1}`).trim(),
      quantity: safeNum(it?.quantity || 1),
      unitPrice: safeNum(it?.unitPrice),
      discount: safeNum(it?.discount),
      total: safeNum(it?.total),
    };
    if (it?.warranty && String(it.warranty).trim()) {
      item.warranty = String(it.warranty).trim();
    }
    if (it?.imeiSummary && String(it.imeiSummary).trim()) {
      item.imeiSummary = String(it.imeiSummary).trim();
    }
    return item;
  });

  const statusVal = String(raw.status || 'completed');
  const status: 'completed' | 'partial_due' | 'refunded' =
    statusVal === 'refunded'
      ? 'refunded'
      : statusVal === 'partial_due'
      ? 'partial_due'
      : 'completed';

  const sanitized: PublicInvoiceReceipt = {
    id,
    shopId,
    saleId,
    accessToken,
    sellerName,
    vatNumber: String(raw.vatNumber || '').trim(),
    invoiceNumber,
    invoiceDateTime,
    items,
    subtotal: safeNum(raw.subtotal),
    discount: safeNum(raw.discount),
    vatRate: safeNum(raw.vatRate),
    vatAmount: safeNum(raw.vatAmount),
    grandTotal: safeNum(raw.grandTotal),
    paidAmount: safeNum(raw.paidAmount),
    dueAmount: safeNum(raw.dueAmount),
    currency: String(raw.currency || 'BHD').trim() || 'BHD',
    status,
    createdAt: String(raw.createdAt || '').trim(),
    updatedAt: String(raw.updatedAt || '').trim(),
  };

  if (raw.sellerTagline && String(raw.sellerTagline).trim()) {
    sanitized.sellerTagline = String(raw.sellerTagline).trim();
  }
  if (raw.sellerLogoUrl && String(raw.sellerLogoUrl).trim()) {
    sanitized.sellerLogoUrl = String(raw.sellerLogoUrl).trim();
  }
  if (raw.crNumber && String(raw.crNumber).trim()) {
    sanitized.crNumber = String(raw.crNumber).trim();
  }
  if (raw.sellerAddress && String(raw.sellerAddress).trim()) {
    sanitized.sellerAddress = String(raw.sellerAddress).trim();
  }
  if (raw.sellerPhone && String(raw.sellerPhone).trim()) {
    sanitized.sellerPhone = String(raw.sellerPhone).trim();
  }
  if (raw.sellerEmail && String(raw.sellerEmail).trim()) {
    sanitized.sellerEmail = String(raw.sellerEmail).trim();
  }
  if (raw.paymentMethod && String(raw.paymentMethod).trim()) {
    sanitized.paymentMethod = String(raw.paymentMethod).trim();
  }
  if (raw.footerText && String(raw.footerText).trim()) {
    sanitized.footerText = String(raw.footerText).trim();
  }
  if (raw.termsText && String(raw.termsText).trim()) {
    sanitized.termsText = String(raw.termsText).trim();
  }

  return sanitized;
}

/**
 * Cookie-less, stateless public invoice fetch using direct Firestore HTTPS REST API
 * (`credentials: 'omit'`, zero cookies, zero Firebase Auth, zero IndexedDB/localStorage).
 * Works cleanly on older and newer iOS Safari and Android Chrome browsers.
 */
export async function fetchPublicInvoice(
  publicInvoiceId: string,
  accessToken: string
): Promise<FetchPublicInvoiceResult> {
  const cleanId = (publicInvoiceId || '').trim();
  const cleanToken = (accessToken || '').trim();

  if (!isValidPublicInvoiceId(cleanId) || !isValidPublicInvoiceId(cleanToken)) {
    return { status: 'invalid_link' };
  }

  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const apiKey = firebaseConfig.apiKey;

  const restUrl =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/${encodeURIComponent(databaseId)}` +
    `/documents/public_invoices/${encodeURIComponent(cleanId)}?key=${encodeURIComponent(apiKey)}`;

  try {
    const response = await fetch(restUrl, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
    });

    if (response.status === 404) {
      return { status: 'not_found' };
    }

    if (!response.ok) {
      return { status: 'error' };
    }

    const body = (await response.json()) as { fields?: Record<string, FirestoreRestValue> };
    if (!body || !body.fields) {
      return { status: 'not_found' };
    }

    const decoded = decodeFirestoreRestDocument(body.fields);
    const invoice = sanitizePublicReceiptRecord(decoded);
    if (!invoice) {
      return { status: 'not_found' };
    }

    if (!invoice.accessToken || invoice.accessToken !== cleanToken) {
      return { status: 'invalid_link' };
    }

    return {
      status: 'found',
      invoice,
    };
  } catch {
    return { status: 'error' };
  }
}
