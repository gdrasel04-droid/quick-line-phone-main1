import QRCode from 'qrcode';
import { StoreSettings } from '../types';
import {
  buildPublicInvoiceUrl,
  resolvePublicInvoiceCredentials,
} from './publicInvoiceLinks';

export interface VatQrLineItem {
  name: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  total: number;
}

export interface VatInvoicePayloadParams {
  saleId?: string;
  shopId?: string;
  publicQrId?: string;
  publicQrToken?: string;
  verificationUrl?: string;
  baseUrl?: string;
  sellerName: string;
  vatNumber: string;
  invoiceNumber: string;
  dateTime?: string;
  invoiceDateTime?: string;
  items?: VatQrLineItem[];
  subtotal: number;
  discount?: number;
  vatRate?: number;
  vatAmount: number;
  totalWithVat: number;
  paidAmount?: number;
  dueAmount?: number;
}

export interface VatQrValidationResult {
  valid: boolean;
  missingFields: string[];
  reason: string | null;
}

export interface VatQrGenerationResult {
  dataUrl: string | null;
  text: string;
  verificationUrl: string | null;
  publicQrId: string | null;
  publicQrToken: string | null;
  errorCorrectionLevel: 'M' | 'L';
  truncated: boolean;
  omittedItemCount: number;
  missingFields: string[];
  warningMessage: string | null;
}

function formatBhdAmount(val?: number): string {
  const num = Number(val);
  return (Number.isFinite(num) ? num : 0).toFixed(3);
}

function normalizeVatRatePercent(rate?: number): number {
  const num = Number(rate);
  if (!Number.isFinite(num) || num < 0) return 0;
  if (num > 0 && num < 1) return Number((num * 100).toFixed(2));
  return Number(num.toFixed(2));
}

function cleanSingleLine(value?: string): string {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks if VAT is enabled for the given shop settings.
 */
export function isVatEnabledForShop(settings?: StoreSettings | null): boolean {
  if (!settings) return false;
  return settings.vatEnabled !== false && settings.enableVat !== false;
}

/**
 * Checks if the dedicated VAT QR option is enabled in shop settings (independent of TRN presence).
 */
export function isVatQrOptionEnabledForShop(settings?: StoreSettings | null): boolean {
  if (!settings) return false;
  if (!isVatEnabledForShop(settings)) return false;
  // Active unless explicitly disabled by user
  if (settings.vatQrEnabled === false && settings.enableVatQr === false) return false;
  if (settings.vatQrEnabled !== undefined || settings.enableVatQr !== undefined) {
    return Boolean(settings.vatQrEnabled ?? settings.enableVatQr);
  }
  return true;
}

/**
 * Validates required VAT & invoice parameters without ever fabricating placeholder values.
 */
export function validateVatInvoiceQrParams(
  params: Partial<VatInvoicePayloadParams>
): VatQrValidationResult {
  const missingFields: string[] = [];

  if (!cleanSingleLine(params.sellerName)) {
    missingFields.push('Shop / Seller Name');
  }
  if (!cleanSingleLine(params.invoiceNumber)) {
    missingFields.push('Invoice Number');
  }

  if (missingFields.length > 0) {
    return {
      valid: false,
      missingFields,
      reason: `VAT QR unavailable: Missing ${missingFields.join(', ')}.`,
    };
  }

  return {
    valid: true,
    missingFields: [],
    reason: null,
  };
}

/**
 * Resolves the unique HTTPS link to the customer-facing read-only invoice details page.
 */
export function resolveVatInvoiceVerificationUrl(params: Partial<VatInvoicePayloadParams>): {
  url: string;
  publicQrId: string;
  publicQrToken: string;
} {
  const creds = resolvePublicInvoiceCredentials({
    shopId: cleanSingleLine(params.shopId) || 'branch_1',
    saleId: cleanSingleLine(params.saleId) || cleanSingleLine(params.invoiceNumber),
    invoiceNumber: cleanSingleLine(params.invoiceNumber),
    dateSeed: cleanSingleLine(params.invoiceDateTime || params.dateTime),
    publicQrId: params.publicQrId,
    publicQrToken: params.publicQrToken,
  });

  const explicit = (params.verificationUrl || '').trim();
  const url = explicit.startsWith('https://')
    ? explicit
    : buildPublicInvoiceUrl(creds.publicQrId, creds.publicQrToken, params.baseUrl);

  return {
    url,
    publicQrId: creds.publicQrId,
    publicQrToken: creds.publicQrToken,
  };
}

function formatItemLine(item: VatQrLineItem, index: number, compact = false): string {
  const name = cleanSingleLine(item.name) || `Item ${index + 1}`;
  const qty = Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : 1;
  const unitPrice = formatBhdAmount(item.unitPrice);
  const lineTotal = formatBhdAmount(item.total);
  const disc = Number(item.discount || 0);

  if (compact) {
    return disc > 0
      ? `${index + 1}.${name} ${qty}x${unitPrice}(-D:${formatBhdAmount(disc)})=${lineTotal}`
      : `${index + 1}.${name} ${qty}x${unitPrice}=${lineTotal}`;
  }

  return disc > 0
    ? `${index + 1}. ${name} | Qty:${qty} x ${unitPrice} BHD (-Disc ${formatBhdAmount(disc)}) = ${lineTotal} BHD`
    : `${index + 1}. ${name} | Qty:${qty} x ${unitPrice} BHD = ${lineTotal} BHD`;
}

/**
 * Human-readable invoice summary text (retained as helper utility for exports/previews).
 */
export function buildVatInvoiceQrText(
  params: VatInvoicePayloadParams,
  options?: { compactItems?: boolean }
): string {
  const seller = cleanSingleLine(params.sellerName);
  const trn = cleanSingleLine(params.vatNumber);
  const inv = cleanSingleLine(params.invoiceNumber);
  const dt = cleanSingleLine(params.dateTime || params.invoiceDateTime);

  const items = Array.isArray(params.items) ? params.items : [];
  const compact = Boolean(options?.compactItems);

  const subtotal = formatBhdAmount(params.subtotal);
  const discountNum = Number(params.discount || 0);
  const vatRate = normalizeVatRatePercent(params.vatRate);
  const vatAmount = formatBhdAmount(params.vatAmount);
  const totalWithVat = formatBhdAmount(params.totalWithVat);
  const paidAmount = formatBhdAmount(params.paidAmount);
  const dueAmount = formatBhdAmount(params.dueAmount);

  const headerLines: string[] = [
    `Seller: ${seller}`,
    `VAT TRN: ${trn}`,
    `Invoice No: ${inv}`,
  ];
  if (dt) {
    headerLines.push(`Date & Time: ${dt}`);
  }

  const itemLines: string[] = [];
  if (items.length > 0) {
    itemLines.push(`Items (${items.length}):`);
    items.forEach((item, idx) => {
      itemLines.push(formatItemLine(item, idx, compact));
    });
  }

  const footerLines: string[] = [`Subtotal: ${subtotal} BHD`];
  if (discountNum > 0) {
    footerLines.push(`Discount: -${formatBhdAmount(discountNum)} BHD`);
  }
  footerLines.push(`VAT (${vatRate}%): ${vatAmount} BHD`);
  footerLines.push(`Total Amount: ${totalWithVat} BHD`);
  footerLines.push(`Paid Amount: ${paidAmount} BHD`);
  footerLines.push(`Balance Due: ${dueAmount} BHD`);

  return [...headerLines, ...itemLines, ...footerLines].join('\n');
}

/**
 * Prepares the QR payload encoding the HTTPS link to this invoice's read-only details page.
 */
export function prepareVatInvoiceQrPayload(params: VatInvoicePayloadParams): {
  text: string;
  verificationUrl: string;
  publicQrId: string;
  publicQrToken: string;
  errorCorrectionLevel: 'M' | 'L';
  truncated: boolean;
  omittedItemCount: number;
} {
  const { url, publicQrId, publicQrToken } = resolveVatInvoiceVerificationUrl(params);
  return {
    text: url,
    verificationUrl: url,
    publicQrId,
    publicQrToken,
    errorCorrectionLevel: 'M',
    truncated: false,
    omittedItemCount: 0,
  };
}

/**
 * Generates a crisp, black-on-white PNG Data URL encoding the unique HTTPS link
 * to the customer-facing read-only invoice details page.
 */
export async function generateVatInvoiceQrResult(
  params: VatInvoicePayloadParams
): Promise<VatQrGenerationResult> {
  const validation = validateVatInvoiceQrParams(params);
  if (!validation.valid) {
    return {
      dataUrl: null,
      text: '',
      verificationUrl: null,
      publicQrId: null,
      publicQrToken: null,
      errorCorrectionLevel: 'M',
      truncated: false,
      omittedItemCount: 0,
      missingFields: validation.missingFields,
      warningMessage: validation.reason,
    };
  }

  const prepared = prepareVatInvoiceQrPayload(params);
  try {
    const dataUrl = await QRCode.toDataURL(prepared.text, {
      errorCorrectionLevel: prepared.errorCorrectionLevel,
      margin: 4, // Standard ISO/IEC 18004 4-module white quiet zone for reliable iPhone & Android camera scans
      scale: 7, // Exact integer pixels per QR module for ultra-sharp edges on screen, PDF, and 203 DPI thermal paper
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
    return {
      dataUrl,
      text: prepared.text,
      verificationUrl: prepared.verificationUrl,
      publicQrId: prepared.publicQrId,
      publicQrToken: prepared.publicQrToken,
      errorCorrectionLevel: prepared.errorCorrectionLevel,
      truncated: false,
      omittedItemCount: 0,
      missingFields: [],
      warningMessage: null,
    };
  } catch (err) {
    console.error('Failed to generate VAT invoice verification QR code:', err);
    return {
      dataUrl: null,
      text: prepared.text,
      verificationUrl: prepared.verificationUrl,
      publicQrId: prepared.publicQrId,
      publicQrToken: prepared.publicQrToken,
      errorCorrectionLevel: prepared.errorCorrectionLevel,
      truncated: false,
      omittedItemCount: 0,
      missingFields: [],
      warningMessage: 'Failed to encode VAT invoice QR code.',
    };
  }
}

/**
 * Convenience wrapper returning the crisp QR PNG Data URL (or '' if invalid/failed).
 */
export async function generateVatInvoiceQrDataUrl(
  params: VatInvoicePayloadParams
): Promise<string> {
  const res = await generateVatInvoiceQrResult(params);
  return res.dataUrl || '';
}

/**
 * Helper to determine if VAT QR code is fully ready to render for the current shop settings:
 * 1. VAT must be enabled for the shop (vatEnabled !== false && enableVat !== false).
 * 2. Dedicated VAT QR option must be enabled (vatQrEnabled === true || enableVatQr === true).
 * 3. Shop must have a configured VAT registration number (vatNumber).
 */
export function isVatQrEnabledForShop(settings?: StoreSettings | null): boolean {
  if (!settings) return false;
  const isVatOn = isVatEnabledForShop(settings);
  const isQrOn = Boolean(settings.vatQrEnabled ?? settings.enableVatQr);
  const hasTrn = Boolean(cleanSingleLine(settings.vatNumber));
  return isVatOn && isQrOn && hasTrn;
}
