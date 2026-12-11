import {
  Sale,
  PurchaseOrder,
  RepairTicket,
  StoreSettings,
  Customer,
  Salesman,
  Supplier,
  Product,
  IMEIPhone,
  PaymentTransaction,
  CreditNote,
} from '../types';
import {
  storage,
  formatBHD,
  formatAmountInWords,
  getRepairFinancials,
  getSaleRevenue,
  getSaleCost,
} from '../services/storage';
import { formatTime12h, getCurrentTime12h, sanitizeCustomerNotes } from './dateUtils';
import {
  generateInvoicePdfBlob,
  generatePurchasePdfBlob,
  generateDetailedReportPdfBlob,
  DetailedPdfFieldSelection,
  loadSavedDetailedPdfFields,
  buildDetailedReportFileName,
  downloadPdfBlob,
  openExternalUrlSafely,
  resolveInvoiceStaffName,
  getInvoiceThemePalette,
  getQrCodeDimensions,
} from './invoicePdfGenerator';
import {
  generateVatInvoiceQrResult,
  isVatQrOptionEnabledForShop,
} from './vatInvoiceQr';
import {
  getSaleItemDiscountDisplay,
  getInvoiceSummaryMetrics,
  resolveSaleVatPresentation,
} from './invoiceDiscountSummary';
import { normalizeVatRatePercent } from './consignmentVat';
import {
  isDesktopApp,
  ensureDesktopEngineReachable,
  getDesktopWhatsAppStatus,
  sendDesktopWhatsAppPng,
  sendDesktopWhatsAppPdf,
  blobToBase64DataUrl,
} from '../services/desktopBridgeService';

/**
 * Official Shop Test WhatsApp Number (Requirements 14 & 15):
 * Used exclusively when testing the WhatsApp invoice workflow so test messages
 * are NEVER sent to unknown or unrelated people's numbers.
 */
export const SHOP_TEST_WHATSAPP_NUMBER = '';
export const SHOP_TEST_WHATSAPP_DIGITS = '';

export interface NormalizedWhatsAppPhone {
  isValid: boolean;
  rawPhone: string;
  normalizedPhone: string; // Digits only with country code, e.g. "97334586629"
  displayPhone: string; // Formatted for display, e.g. "+973 3458 6629"
  errorMessage?: string;
}

export interface WhatsAppDispatchRecord {
  id: string;
  timestamp: string;
  docNumber: string;
  customerName: string;
  recipientDisplay: string;
  recipientDigits: string;
  isTestToShop: boolean;
  deliveryMode: 'desktop_qr_silent' | 'cloud_api_direct' | 'one_click_chat_with_pdf' | 'web_share_files';
  pdfFilename: string;
  pdfSizeBytes: number;
  imagePrepared: boolean;
  imageCopiedToClipboard: boolean;
  messagePreview: string;
  whatsappUrl: string;
  cloudApiMessageId?: string;
}

export interface ReminderStatementInvoiceRow {
  invoiceNumber: string;
  date: string;
  total: number;
  paid: number;
  due: number;
}

export interface ReminderStatementImagePayload {
  docNumber: string;
  title?: string;
  customerName: string;
  customerPhone?: string;
  messageText: string;
  outstandingDue: number;
  warrantyPeriod?: string;
  pendingInvoices?: ReminderStatementInvoiceRow[];
}

const LAST_DISPATCH_STORAGE_KEY = 'qlp_last_whatsapp_dispatch_v1';

/**
 * Normalizes any phone string into a valid WhatsApp E.164 digit string (without '+')
 * with automatic Bahrain (+973) prefixing for 8-digit local numbers.
 */
export function normalizeWhatsAppNumber(rawInput?: string | null): NormalizedWhatsAppPhone {
  const raw = (rawInput || '').trim();
  if (!raw) {
    return {
      isValid: false,
      rawPhone: '',
      normalizedPhone: '',
      displayPhone: '',
      errorMessage:
        'No WhatsApp/phone number is saved for this customer. Please enter or save a valid WhatsApp number first.',
    };
  }

  // Extract digits only
  let digits = raw.replace(/\D/g, '');

  // Strip leading 00 international prefix if present
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  // Strip single leading 0 for 9-digit local input (e.g. 034586629 -> 34586629)
  if (digits.length === 9 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  // Bahrain 8-digit mobile/landline number -> automatically prefix 973
  if (digits.length === 8) {
    digits = `973${digits}`;
  }

  if (digits.length < 7 || digits.length > 15) {
    return {
      isValid: false,
      rawPhone: raw,
      normalizedPhone: digits,
      displayPhone: raw,
      errorMessage: `Invalid WhatsApp phone number "${raw}". Please provide a valid 8-digit Bahrain number or international number with country code.`,
    };
  }

  // Format display string nicely
  let displayPhone = `+${digits}`;
  if (digits.startsWith('973') && digits.length === 11) {
    const localPart = digits.slice(3);
    displayPhone = `+973 ${localPart.slice(0, 4)} ${localPart.slice(4)}`;
  }

  return {
    isValid: true,
    rawPhone: raw,
    normalizedPhone: digits,
    displayPhone,
  };
}

/**
 * Resolves the customer's saved phone number from the invoice or linked customer record.
 * Requirement 1 & 17: Always use the customer's own saved WhatsApp number automatically.
 */
export function resolveCustomerWhatsAppPhone(
  sale?: Sale | null,
  repairTicket?: RepairTicket | null,
  customerInfo?: Customer | null,
  customersList?: Customer[]
): string {
  // 1. Direct phone saved on the sale invoice or repair ticket
  const directPhone = (sale ? sale.customerPhone : repairTicket?.customerPhone)?.trim();
  if (directPhone && directPhone.replace(/\D/g, '').length >= 7) {
    return directPhone;
  }

  // 2. Phone from resolved customerInfo object
  if (customerInfo?.phone && customerInfo.phone.replace(/\D/g, '').length >= 7) {
    return customerInfo.phone.trim();
  }

  // 3. Lookup in customers list by ID or exact name
  if (customersList && customersList.length > 0) {
    const targetId = sale?.customerId;
    const targetName = (sale ? sale.customerName : repairTicket?.customerName)?.trim().toLowerCase();
    const matched = customersList.find(
      (c) =>
        (targetId && c.id === targetId) ||
        (targetName &&
          targetName !== 'walk-in customer' &&
          c.name.trim().toLowerCase() === targetName)
    );
    if (matched?.phone && matched.phone.replace(/\D/g, '').length >= 7) {
      return matched.phone.trim();
    }
  }

  return directPhone || '';
}

export function resolveSupplierWhatsAppPhone(
  purchase?: PurchaseOrder | null,
  supplierInfo?: Supplier | null,
  suppliersList?: Supplier[]
): string {
  if (supplierInfo?.phone && supplierInfo.phone.replace(/\D/g, '').length >= 7) {
    return supplierInfo.phone.trim();
  }
  if (purchase && suppliersList && suppliersList.length > 0) {
    const targetId = purchase.supplierId;
    const targetName = (purchase.supplierName || purchase.supplier || '').trim().toLowerCase();
    const matched = suppliersList.find(
      (s) =>
        (targetId && s.id === targetId) ||
        (targetName &&
          ((s.companyName || '').trim().toLowerCase() === targetName ||
            (s.name || '').trim().toLowerCase() === targetName))
    );
    if (matched?.phone && matched.phone.replace(/\D/g, '').length >= 7) {
      return matched.phone.trim();
    }
  }
  return '';
}

export interface WhatsAppCustomMessageParts {
  customText: string;
  instaLine: string;
  instaInputValue: string;
  locLine: string;
  locInputValue: string;
}

export function parseWhatsAppCustomMessageParts(
  rawCustomMessage?: string,
  explicitInstagram?: string,
  explicitLocation?: string
): WhatsAppCustomMessageParts {
  // If dedicated explicit fields are provided, preserve custom message with all arbitrary text and links (Facebook, TikTok, etc.)
  if (explicitInstagram !== undefined || explicitLocation !== undefined) {
    const customText = (rawCustomMessage || '').trim();

    const rawInsta = (explicitInstagram || '').trim();
    const instaWithoutEmoji = rawInsta.replace(/^[📸📷]+\s*/g, '').trim();
    const instaInputValue = instaWithoutEmoji.replace(/^instagram\s*:?\s*/i, '').trim();
    const instaLine = instaWithoutEmoji
      ? /^instagram\b/i.test(instaWithoutEmoji)
        ? instaWithoutEmoji
        : `Instagram: ${instaWithoutEmoji}`
      : '';

    const rawLoc = (explicitLocation || '').trim();
    const locInputValue = rawLoc.replace(/^[📍🗺️]+\s*/g, '').trim();
    const locLine = rawLoc
      ? rawLoc.startsWith('📍')
        ? rawLoc
        : `📍 ${locInputValue}`
      : '';

    return {
      customText,
      instaLine,
      instaInputValue,
      locLine,
      locInputValue,
    };
  }

  // Legacy fallback: parse composite string into custom text, Instagram, and Location
  const raw = (rawCustomMessage || '').replace(/\r\n/g, '\n');
  if (!raw.trim()) {
    return {
      customText: '',
      instaLine: '',
      instaInputValue: '',
      locLine: '',
      locInputValue: '',
    };
  }

  const rawLines = raw.split('\n');
  const customLines: string[] = [];
  const instaRawParts: string[] = [];
  const locRawParts: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      customLines.push(line);
      continue;
    }

    // Precise Instagram pattern (never matches Facebook or TikTok)
    const isInsta =
      trimmed.startsWith('📸') ||
      trimmed.startsWith('📷') ||
      /^(https?:\/\/)?(www\.)?instagram\.com/i.test(trimmed) ||
      /^instagram\b/i.test(trimmed) ||
      /^انستغرام\b|^انستقرام\b/i.test(trimmed);

    // Precise Location pattern (never matches Facebook or TikTok)
    const isLoc =
      !isInsta &&
      (trimmed.startsWith('📍') ||
        trimmed.startsWith('🗺') ||
        /^(https?:\/\/)?(www\.)?(maps\.google|google\.com\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(trimmed) ||
        /^location\b/i.test(trimmed) ||
        /^الموقع\b/i.test(trimmed));

    if (isInsta) {
      let combined = trimmed;
      if (
        !/https?:\/\//i.test(trimmed) &&
        i + 1 < rawLines.length &&
        /^https?:\/\//i.test(rawLines[i + 1].trim())
      ) {
        combined = `${trimmed} ${rawLines[i + 1].trim()}`;
        i++;
      }
      instaRawParts.push(combined);
    } else if (isLoc) {
      let combined = trimmed;
      if (
        !/https?:\/\//i.test(trimmed) &&
        i + 1 < rawLines.length &&
        /^https?:\/\//i.test(rawLines[i + 1].trim())
      ) {
        combined = `${trimmed} ${rawLines[i + 1].trim()}`;
        i++;
      }
      locRawParts.push(combined);
    } else {
      customLines.push(line);
    }
  }

  const customText = customLines.join('\n').trim();

  // Remove 📸 / 📷 emoji before Instagram while keeping Instagram link intact
  const rawInstaJoined = instaRawParts.join('\n').trim();
  const instaWithoutEmoji = rawInstaJoined.replace(/^[📸📷]+\s*/g, '').trim();
  const instaInputValue = instaWithoutEmoji.replace(/^instagram\s*:?\s*/i, '').trim();
  const instaLine = instaWithoutEmoji
    ? /^instagram\b/i.test(instaWithoutEmoji)
      ? instaWithoutEmoji
      : `Instagram: ${instaWithoutEmoji}`
    : '';

  // Clean Location link
  const rawLocJoined = locRawParts.join('\n').trim();
  const locInputValue = rawLocJoined.replace(/^[📍🗺️]+\s*/g, '').trim();
  const locLine = rawLocJoined
    ? rawLocJoined.startsWith('📍')
      ? rawLocJoined
      : `📍 ${rawLocJoined.replace(/^[📍🗺️]+\s*/g, '')}`
    : '';

  return {
    customText,
    instaLine,
    instaInputValue,
    locLine,
    locInputValue,
  };
}

export function formatStructuredWhatsAppCustomBlock(
  rawCustomMessage?: string,
  explicitInstagram?: string,
  explicitLocation?: string
): string {
  const { customText, instaLine, locLine } = parseWhatsAppCustomMessageParts(
    rawCustomMessage,
    explicitInstagram,
    explicitLocation
  );
  // Order: 2. Custom Message (any text & links) -> 3. Instagram link -> 4. Location link
  // Skip empty fields and show each section on a separate line
  return [customText, instaLine, locLine].filter(Boolean).join('\n');
}

/**
 * Formats the exact WhatsApp Invoice Text Message when Enabled:
 *
 * [Custom Message 1, if provided]
 *
 * [Transaction_Type] :
 * Invoice Amount: [Invoice_Amount]
 * Balance: [Transaction_Balance]
 *
 * Thanks for doing business with us.
 * Regards,
 * [Firm_Name]
 *
 * [Custom Message 2, if provided]
 *
 * Instagram: [Instagram link, if provided]
 * Location: [Location link, if provided]
 *
 * Skip empty optional fields and their labels.
 * When Disabled: returns empty string "" (only PNG invoice photo is sent).
 */
export function formatWhatsAppInvoiceTextMessage(params: {
  transactionType: 'Sale Invoice' | 'Purchase Invoice' | 'Repair Invoice' | string;
  invoiceAmount: number;
  transactionBalance: number;
  firmName?: string;
  customMessage1?: string;
  customMessage?: string;
  instagramUrl?: string;
  locationUrl?: string;
  isEnabled?: boolean;
}): string {
  const {
    transactionType,
    invoiceAmount,
    transactionBalance,
    firmName = '',
    customMessage1,
    customMessage,
    instagramUrl,
    locationUrl,
    isEnabled = true,
  } = params;

  if (isEnabled === false) {
    return '';
  }

  const cleanFirm = (firmName || '').trim();
  const cleanCustom1 = (customMessage1 || '').trim();
  const cleanCustom2 = (customMessage || '').trim();

  // Clean Instagram link (skip empty field and label)
  const rawInsta = (instagramUrl || '').trim();
  const cleanInsta = rawInsta
    .replace(/^[📸📷]+\s*/g, '')
    .replace(/^instagram\s*:?\s*/i, '')
    .trim();

  // Clean Location link (skip empty field and label)
  const rawLoc = (locationUrl || '').trim();
  const cleanLoc = rawLoc
    .replace(/^[📍🗺️]+\s*/g, '')
    .replace(/^location\s*:?\s*/i, '')
    .trim();

  const lines: string[] = [];

  // 1. Optional Custom Message 1 at the very top (skip cleanly if empty)
  if (cleanCustom1) {
    lines.push(cleanCustom1);
    lines.push('');
  }

  // 2. Existing Default Invoice Message (all existing default text and fields preserved unchanged)
  lines.push(
    `${transactionType} :`,
    `Invoice Amount: ${formatBHD(invoiceAmount)}`,
    `Balance: ${formatBHD(transactionBalance)}`,
    '',
    'Thanks for doing business with us.',
    'Regards,'
  );
  if (cleanFirm) {
    lines.push(cleanFirm);
  }

  // 3. Optional Custom Message 2 after default invoice message (skip cleanly if empty)
  if (cleanCustom2) {
    lines.push('');
    lines.push(cleanCustom2);
  }

  // Optional Links (skip empty fields and labels)
  const linkLines: string[] = [];
  if (cleanInsta) {
    linkLines.push(`Instagram: ${cleanInsta}`);
  }
  if (cleanLoc) {
    linkLines.push(`Location: ${cleanLoc}`);
  }

  if (linkLines.length > 0) {
    lines.push('');
    lines.push(linkLines.join('\n'));
  }

  return lines.join('\n');
}

/**
 * Backwards-compatible compose helper
 */
export function composeWhatsAppInvoiceMessage(params: {
  transactionDetails?: string;
  transactionType?: string;
  invoiceAmount?: number;
  transactionBalance?: number;
  firmName?: string;
  customMessage1?: string;
  customMessage?: string;
  instagramUrl?: string;
  locationUrl?: string;
  invoiceTextEnabled?: boolean;
  includeTransactionDetails?: boolean;
}): string {
  const isEnabled = params.invoiceTextEnabled !== false;
  if (!isEnabled) return '';

  return formatWhatsAppInvoiceTextMessage({
    transactionType: params.transactionType || 'Sale Invoice',
    invoiceAmount: params.invoiceAmount ?? 0,
    transactionBalance: params.transactionBalance ?? 0,
    firmName: params.firmName,
    customMessage1: params.customMessage1,
    customMessage: params.customMessage,
    instagramUrl: params.instagramUrl,
    locationUrl: params.locationUrl,
    isEnabled,
  });
}

/**
 * Builds the exact WhatsApp invoice message using the persistent "WhatsApp Invoice Text Message" setting:
 *
 * [Custom Message 1, if provided]
 *
 * [Transaction_Type] :
 * Invoice Amount: [Invoice_Amount]
 * Balance: [Transaction_Balance]
 *
 * Thanks for doing business with us.
 * Regards,
 * [Firm_Name]
 *
 * [Custom Message 2, if provided]
 *
 * Instagram: [Instagram link, if provided]
 * Location: [Location link, if provided]
 *
 * When Disabled: returns "" so ONLY the PNG invoice photo is sent.
 */
export interface WhatsAppFeatureAccessFlags {
  allowSendInvoice?: boolean;
  allowNormalText?: boolean;
  allowCtrlVPng?: boolean;
  allowPdfImageAttachment?: boolean;
  allowCustomTemplates?: boolean;
  allowCloudApi?: boolean;
  allowAutoBackendWhatsApp?: boolean;
}

export function buildWhatsAppInvoiceMessage(params: {
  sale?: Sale | null;
  purchase?: PurchaseOrder | null;
  repairTicket?: RepairTicket | null;
  settings: StoreSettings;
  customerInfo?: Customer | null;
  salesmenList?: Salesman[];
  invoiceDateTime?: { date: string; time: string; full: string };
  paymentInfo?: { label: string; short: string; arabic: string };
  pdfFilename?: string;
  transactionType?: string;
  invoiceAmount?: number;
  transactionBalance?: number;
  shopId?: string;
  featureAccess?: WhatsAppFeatureAccessFlags;
}): string {
  const { sale, purchase, repairTicket, settings, shopId, featureAccess } = params;
  const resolvedShopId =
    shopId || sale?.shopId || purchase?.shopId || repairTicket?.shopId;

  const canUseNormalText =
    featureAccess?.allowNormalText !== undefined
      ? featureAccess.allowNormalText
      : typeof storage?.hasFeatureAccess === 'function'
      ? storage.hasFeatureAccess('whatsapp.normal_text', resolvedShopId)
      : true;

  if (!canUseNormalText) {
    return '';
  }

  // Persistent shop-specific setting: "WhatsApp Invoice Text Message"
  const isTextEnabled =
    settings?.whatsappInvoiceTextMessageEnabled !== undefined
      ? settings.whatsappInvoiceTextMessageEnabled
      : (settings?.whatsappInvoiceTextEnabled !== false);

  if (!isTextEnabled) {
    return '';
  }

  const firmName = settings?.shopName || settings?.storeName || '';

  const canUseCustomTemplates =
    featureAccess?.allowCustomTemplates !== undefined
      ? featureAccess.allowCustomTemplates
      : typeof storage?.hasFeatureAccess === 'function'
      ? storage.hasFeatureAccess('whatsapp.custom_templates', resolvedShopId)
      : true;

  // Extract custom message 1, custom message 2, and optional link fields (gated by whatsapp.custom_templates)
  const customText1 = canUseCustomTemplates ? (settings?.whatsappCustomMessage1 || '').trim() : '';
  let customText2 = canUseCustomTemplates ? (settings?.whatsappCustomMessage || '').trim() : '';
  let instaUrl = canUseCustomTemplates
    ? (settings?.whatsappInstagram !== undefined ? settings.whatsappInstagram : '').trim()
    : '';
  let locUrl = canUseCustomTemplates
    ? (settings?.whatsappLocation !== undefined ? settings.whatsappLocation : '').trim()
    : '';

  if (
    canUseCustomTemplates &&
    settings?.whatsappInstagram === undefined &&
    settings?.whatsappLocation === undefined &&
    settings?.whatsappCustomMessage
  ) {
    const parsed = parseWhatsAppCustomMessageParts(settings.whatsappCustomMessage);
    customText2 = parsed.customText;
    instaUrl = parsed.instaInputValue;
    locUrl = parsed.locInputValue;
  }

  if (sale) {
    return formatWhatsAppInvoiceTextMessage({
      transactionType: 'Sale Invoice',
      invoiceAmount: sale.grandTotal ?? 0,
      transactionBalance: sale.dueAmount ?? 0,
      firmName,
      customMessage1: customText1,
      customMessage: customText2,
      instagramUrl: instaUrl,
      locationUrl: locUrl,
      isEnabled: isTextEnabled,
    });
  }

  if (purchase) {
    return formatWhatsAppInvoiceTextMessage({
      transactionType: 'Purchase Invoice',
      invoiceAmount: purchase.grandTotal ?? 0,
      transactionBalance: purchase.dueAmount ?? 0,
      firmName,
      customMessage1: customText1,
      customMessage: customText2,
      instagramUrl: instaUrl,
      locationUrl: locUrl,
      isEnabled: isTextEnabled,
    });
  }

  if (repairTicket) {
    const fin = getRepairFinancials(repairTicket);
    return formatWhatsAppInvoiceTextMessage({
      transactionType: 'Repair Invoice',
      invoiceAmount: fin.repairTotal ?? repairTicket.finalCost ?? 0,
      transactionBalance: fin.balanceDue ?? 0,
      firmName,
      customMessage1: customText1,
      customMessage: customText2,
      instagramUrl: instaUrl,
      locationUrl: locUrl,
      isEnabled: isTextEnabled,
    });
  }

  if (params.transactionType && params.invoiceAmount !== undefined) {
    return formatWhatsAppInvoiceTextMessage({
      transactionType: params.transactionType,
      invoiceAmount: params.invoiceAmount,
      transactionBalance: params.transactionBalance ?? 0,
      firmName,
      customMessage1: customText1,
      customMessage: customText2,
      instagramUrl: instaUrl,
      locationUrl: locUrl,
      isEnabled: isTextEnabled,
    });
  }

  return '';
}

/**
 * Loads the shop logo image already saved in Settings (same logo used by invoice/print system).
 * Never uses a random or default logo if none is saved.
 */
async function loadSavedShopLogoImage(logoUrl?: string): Promise<HTMLImageElement | null> {
  const cleanUrl = (logoUrl || '').trim();
  if (!cleanUrl || typeof window === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  return new Promise((resolve) => {
    try {
      const img = new Image();
      if (!cleanUrl.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = cleanUrl;
    } catch {
      resolve(null);
    }
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function wrapCanvasMultilineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text || !text.trim()) return [];
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = word;
        } else {
          // Single very long word (e.g., long IMEI list or URL)
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          currentLine = chunk;
        }
      }
    }
    if (currentLine) {
      lines.push(currentLine);
    }
  }
  return lines;
}

function drawCanvasMapPinIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.25, r * 0.62, Math.PI * 0.85, Math.PI * 0.15, false);
  ctx.lineTo(cx, cy + r * 0.92);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.25, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCanvasPhoneIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx - r * 0.48, cy - r * 0.48, r * 0.3, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.48, cy + r * 0.48, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.48, cy - r * 0.48);
  ctx.quadraticCurveTo(cx - r * 0.28, cy + r * 0.28, cx + r * 0.48, cy + r * 0.48);
  ctx.stroke();
  ctx.restore();
}

function drawCanvasMailIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  const w = r * 1.8;
  const h = r * 1.3;
  const x = cx - w / 2;
  const y = cy - h / 2;
  drawRoundedRectPath(ctx, x, y, w, h, 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 1, y + 1);
  ctx.lineTo(cx, cy + h * 0.12);
  ctx.lineTo(x + w - 1, y + 1);
  ctx.stroke();
  ctx.restore();
}

function drawCanvasUserIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.35, r * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.88, r * 0.72, Math.PI * 1.15, Math.PI * 1.85, false);
  ctx.stroke();
  ctx.restore();
}

function drawCanvasReceiptIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  const w = r * 1.35;
  const h = r * 1.65;
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.strokeRect(x, y, w, h);
  ctx.beginPath();
  ctx.moveTo(x + 2.2, y + h * 0.36);
  ctx.lineTo(x + w - 2.2, y + h * 0.36);
  ctx.moveTo(x + 2.2, y + h * 0.66);
  ctx.lineTo(x + w - 2.2, y + h * 0.66);
  ctx.stroke();
  ctx.restore();
}

function drawCanvasShieldCheckIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.9);
  ctx.lineTo(cx + r * 0.78, cy - r * 0.55);
  ctx.lineTo(cx + r * 0.68, cy + r * 0.25);
  ctx.lineTo(cx, cy + r * 0.92);
  ctx.lineTo(cx - r * 0.68, cy + r * 0.25);
  ctx.lineTo(cx - r * 0.78, cy - r * 0.55);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.32, cy + r * 0.02);
  ctx.lineTo(cx - r * 0.06, cy + r * 0.28);
  ctx.lineTo(cx + r * 0.38, cy - r * 0.2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Generates a high-resolution PNG Image Blob of the existing invoice data
 * matching the on-screen invoice preview (icons, header, cards, table, totals,
 * Terms & Exchange Conditions, Invoice Terms & Conditions, and Footer/Return Policy).
 */
export async function generateInvoiceImageBlob(params: {
  sale?: Sale | null;
  purchase?: PurchaseOrder | null;
  repairTicket?: RepairTicket | null;
  reminderStatement?: ReminderStatementImagePayload | null;
  settings: StoreSettings;
  customerInfo?: Customer | null;
  supplierInfo?: Supplier | null;
  customersList?: Customer[];
  suppliersList?: Supplier[];
  salesList?: Sale[];
  salesmenList?: Salesman[];
  invoiceDateTime: { date: string; time: string; full: string };
  paymentInfo: { label: string; short: string; arabic: string };
}): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  try {
    const {
      sale,
      purchase,
      repairTicket,
      reminderStatement,
      settings,
      customerInfo,
      supplierInfo,
      customersList,
      suppliersList,
      salesList,
      salesmenList,
      invoiceDateTime,
      paymentInfo,
    } = params;
    const isSale = !!sale;
    const isPurchase = !sale && !repairTicket && !!purchase;
    const isReminder = !sale && !repairTicket && !purchase && !!reminderStatement;
    const invoiceSummary = getInvoiceSummaryMetrics(sale, customerInfo, customersList, salesList);
    const isRepairSale = Boolean(isSale && sale && sale.invoiceType === 'repair');
    const staffName = isSale
      ? resolveInvoiceStaffName(sale, salesmenList)
      : repairTicket?.technicianName || '';
    const shopName = settings?.shopName || settings?.storeName || '';
    const shopTagline = settings?.tagline || '';
    const shopAddress = settings?.address || settings?.location || '';
    const shopPhone = settings?.phone || '';
    const shopEmail = (settings?.email || '').trim();
    const shopCr = (settings?.crNumber || '').trim();
    const saleVatPresentation = resolveSaleVatPresentation(sale, settings);
    const isVatEnabled = isSale
      ? saleVatPresentation.isVatApplied
      : isPurchase
      ? Number(purchase?.taxAmount || 0) > 0 || settings?.vatEnabled !== false
      : isReminder
      ? Boolean((settings?.vatNumber || '').trim())
      : settings?.vatEnabled !== false && settings?.enableVat !== false;
    const shopVatNumber = isVatEnabled ? (settings?.vatNumber || '').trim() : '';
    const baseConfiguredTaxRate = normalizeVatRatePercent(settings?.taxRate ?? 10) || 10;
    const configuredTaxRate = isSale
      ? saleVatPresentation.taxRatePercent
      : isVatEnabled
      ? baseConfiguredTaxRate
      : 0;
    const docNumber =
      (isSale
        ? sale?.invoiceNumber
        : isPurchase
        ? purchase?.purchaseNumber
        : repairTicket
        ? repairTicket.ticketNumber
        : reminderStatement?.docNumber) || 'INV-000';
    const customerName =
      (isSale
        ? sale?.customerName
        : isPurchase
        ? purchase?.supplierName || supplierInfo?.companyName || supplierInfo?.name || 'Supplier'
        : repairTicket
        ? repairTicket.customerName
        : reminderStatement?.customerName || customerInfo?.name) || 'Walk-in Customer';
    const customerPhone =
      (isSale
        ? sale?.customerPhone || customerInfo?.phone || ''
        : isPurchase
        ? resolveSupplierWhatsAppPhone(purchase, supplierInfo, suppliersList) || supplierInfo?.phone || ''
        : repairTicket
        ? repairTicket.customerPhone || customerInfo?.phone || ''
        : reminderStatement?.customerPhone || customerInfo?.phone || '') || '';

    // Only the text entered in the existing Terms & Conditions and Footer/Return Policy boxes
    const shopFooterText = (
      settings?.invoiceFooter ??
      settings?.receiptFooterText ??
      ''
    ).trim();
    const invoiceTermsText = (settings?.invoiceTermsAndConditions ?? '').trim();

    // Load the exact shop logo and optional QR code saved in Settings
    const savedLogoSrc = settings?.logoUrl || settings?.logo || '';
    const logoImg = await loadSavedShopLogoImage(savedLogoSrc);
    const savedQrSrc = settings?.qrCodeUrl || settings?.qrCode || '';
    const qrImg = await loadSavedShopLogoImage(savedQrSrc);

    let vatQrImg: HTMLImageElement | null = null;
    let vatQrMissingNotice: string | null = null;
    if (isVatEnabled && isVatQrOptionEnabledForShop(settings) && isSale && sale) {
      try {
        const normalizedSaleTaxRate = saleVatPresentation.taxRatePercent;
        const vatRes = await generateVatInvoiceQrResult({
          saleId: sale.id,
          shopId: (sale.shopId || settings?.id || 'branch_1').trim(),
          publicQrId: sale.publicQrId,
          publicQrToken: sale.publicQrToken,
          baseUrl: settings?.publicInvoiceBaseUrl,
          sellerName: shopName,
          vatNumber: shopVatNumber,
          invoiceNumber: (sale.invoiceNumber || '').trim(),
          invoiceDateTime: invoiceDateTime.full,
          items: (sale.items || []).map((item) => ({
            name: item.productName,
            quantity: Number(item.quantity) || 1,
            unitPrice: Number(item.unitPrice) || 0,
            discount: Number(item.discount || 0),
            total: Number(item.total ?? (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1)) || 0,
          })),
          subtotal: Number(sale.subtotal) || 0,
          discount: Number(sale.discount || 0),
          vatRate: normalizedSaleTaxRate,
          vatAmount: Number(sale.taxAmount || 0),
          totalWithVat: Number(sale.grandTotal) || 0,
          paidAmount: Number(sale.paidAmount || 0),
          dueAmount: Number(sale.dueAmount || 0),
        });
        if (vatRes.dataUrl) {
          vatQrImg = await loadSavedShopLogoImage(vatRes.dataUrl);
        } else if (vatRes.warningMessage) {
          vatQrMissingNotice = vatRes.warningMessage;
        }
      } catch {
        // ignore
      }
    }

    const qrDims = getQrCodeDimensions(settings);
    const theme = getInvoiceThemePalette(settings);

    const width = 880;
    const padX = 28;
    const contentW = width - padX * 2;

    const renderInvoiceToCanvas = (ctx: CanvasRenderingContext2D, dryRun: boolean): number => {
      let y = 24;

      if (!dryRun) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, ctx.canvas.height);
      }

      // Classic Theme Top Gradient Accent Bar
      if (theme.id === 'classic') {
        if (!dryRun) {
          const grad = ctx.createLinearGradient(padX, y, padX + contentW, y);
          grad.addColorStop(0, '#1e293b');
          grad.addColorStop(0.55, '#b45309');
          grad.addColorStop(1, '#f59e0b');
          ctx.fillStyle = grad;
          drawRoundedRectPath(ctx, padX, y, contentW, 6, 4);
          ctx.fill();
        }
        y += 10;
      }

      // --- 1. TOP HEADER CONTAINER (Matching On-Screen A4 Preview) ---
      const hPad = 16;
      const leftMaxW = 480;
      const innerLeftX = padX + hPad;
      let logoBoxW = 0;
      let logoBoxH = 0;
      let logoDrawW = 0;
      let logoDrawH = 0;
      let textStartX = innerLeftX;

      if (logoImg) {
        const natW = logoImg.naturalWidth || logoImg.width || 100;
        const natH = logoImg.naturalHeight || logoImg.height || 48;
        const ratio = Math.min(130 / natW, 48 / natH);
        logoDrawW = Math.max(28, natW * ratio);
        logoDrawH = Math.max(24, natH * ratio);
        logoBoxW = logoDrawW + 10;
        logoBoxH = logoDrawH + 10;
        textStartX = innerLeftX + logoBoxW + 12;
      }

      ctx.font = '900 20px Inter, system-ui, sans-serif';
      const titleLines = wrapCanvasMultilineText(
        ctx,
        shopName,
        Math.max(180, leftMaxW - (textStartX - innerLeftX) - 70)
      );
      ctx.font = '500 11.5px Inter, system-ui, sans-serif';
      const tagLines = wrapCanvasMultilineText(
        ctx,
        shopTagline,
        Math.max(200, leftMaxW - (textStartX - innerLeftX))
      );
      ctx.font = '400 11.5px Inter, system-ui, sans-serif';
      const addrLines = wrapCanvasMultilineText(ctx, shopAddress, leftMaxW - 22);

      const brandBlockH = Math.max(
        logoImg ? logoBoxH : 44,
        titleLines.length * 24 + tagLines.length * 16 + 18
      );
      const contactBlockH =
        10 + addrLines.length * 17 + 19 + 22;
      const leftHeaderH = hPad * 2 + brandBlockH + contactBlockH;

      const qrCardSize = qrImg ? qrDims.a4SizePx : 0;
      const qrCardW = qrImg ? qrCardSize + 14 : 0;
      const qrCardH = qrImg ? qrCardSize + 26 : 0;

      const rightRowsCount =
        3 + (isRepairSale && sale?.repairTicketNumber ? 1 : 0) + (isSale && sale ? 1 : 0);
      const rightMetaH = hPad * 2 + 34 + rightRowsCount * 19;
      const headerBoxH = Math.max(leftHeaderH, rightMetaH, qrImg ? qrCardH + hPad * 2 : 0);

      if (!dryRun) {
        ctx.fillStyle = theme.headerBgHex;
        ctx.strokeStyle = theme.headerBorderHex;
        ctx.lineWidth = 1.2;
        drawRoundedRectPath(ctx, padX, y, contentW, headerBoxH, 12);
        ctx.fill();
        ctx.stroke();
      }

      let ly = y + hPad;
      if (logoImg && !dryRun) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        drawRoundedRectPath(ctx, innerLeftX, ly, logoBoxW, logoBoxH, 8);
        ctx.fill();
        ctx.stroke();
        ctx.drawImage(logoImg, innerLeftX + 5, ly + 5, logoDrawW, logoDrawH);
      }

      let ty = ly + 18;
      ctx.font = '900 20px Inter, system-ui, sans-serif';
      const firstTitleW = ctx.measureText(titleLines[0] || shopName).width;
      if (!dryRun) {
        ctx.fillStyle = theme.primaryTextHex;
        titleLines.forEach((line, i) => {
          ctx.fillText(line, textStartX, ty + i * 23);
        });

        // POS ERP Pill Badge next to Shop Name
        const pillX = Math.min(innerLeftX + leftMaxW - 58, textStartX + firstTitleW + 10);
        const pillY = ly + 3;
        ctx.fillStyle = theme.badgeBgHex;
        ctx.strokeStyle = theme.badgeBorderHex;
        ctx.lineWidth = 1;
        drawRoundedRectPath(ctx, pillX, pillY, 54, 18, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = theme.badgeTextHex;
        ctx.font = '700 9.5px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('POS ERP', pillX + 27, pillY + 12.5);
        ctx.textAlign = 'left';
      }

      let subY = ly + titleLines.length * 23 + 2;
      if (!dryRun) {
        ctx.fillStyle = '#64748b';
        ctx.font = '500 11.5px Inter, system-ui, sans-serif';
        tagLines.forEach((line) => {
          ctx.fillText(line, textStartX, subY + 12);
          subY += 16;
        });
      }

      let contactY = y + hPad + brandBlockH + 8;
      // Location (MapPin) Icon + Address (only when saved)
      if (shopAddress && addrLines.length > 0) {
        if (!dryRun) {
          drawCanvasMapPinIcon(ctx, innerLeftX + 6, contactY + 4, 6.2, theme.primaryHex);
          ctx.fillStyle = '#475569';
          ctx.font = '400 11.5px Inter, system-ui, sans-serif';
        }
        addrLines.forEach((line) => {
          if (!dryRun) {
            ctx.fillText(line, innerLeftX + 18, contactY + 8);
          }
          contactY += 17;
        });
      }

      // Phone Icon + Tel + Email Icon + Email
      if (shopPhone || shopEmail) {
        if (!dryRun) {
          let rowX = innerLeftX;
          ctx.fillStyle = '#475569';
          ctx.font = '500 11px monospace';
          if (shopPhone) {
            drawCanvasPhoneIcon(ctx, rowX + 6, contactY + 4, 5.8, theme.primaryHex);
            const telStr = `Tel: ${shopPhone}`;
            ctx.fillText(telStr, rowX + 18, contactY + 8);
            rowX += 18 + ctx.measureText(telStr).width + 18;
          }
          if (shopEmail) {
            drawCanvasMailIcon(ctx, rowX + 6, contactY + 4, 5.8, theme.primaryHex);
            ctx.fillText(`Email: ${shopEmail}`, rowX + 18, contactY + 8);
          }
        }
        contactY += 19;
      }

      // CR No & VAT TRN Row
      if (!dryRun && (shopCr || (isVatEnabled && shopVatNumber))) {
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(innerLeftX, contactY - 4);
        ctx.lineTo(innerLeftX + leftMaxW - 20, contactY - 4);
        ctx.stroke();

        ctx.font = '700 11px monospace';
        let regX = innerLeftX;
        if (shopCr) {
          ctx.fillStyle = '#1e293b';
          const crStr = `CR No: ${shopCr}`;
          ctx.fillText(crStr, regX, contactY + 11);
          regX += ctx.measureText(crStr).width + 20;
        }
        if (isVatEnabled && shopVatNumber) {
          ctx.fillStyle = '#1d4ed8';
          ctx.fillText(`VAT TRN: ${shopVatNumber}`, regX, contactY + 11);
        }
      }

      // Right Header: Badge, Metadata & Optional QR Code ("Scan To Pay")
      const innerRightEdge = width - padX - hPad;
      const rightTextEdge = qrImg ? innerRightEdge - qrCardW - 14 : innerRightEdge;
      let ry = y + hPad;

      if (qrImg && !dryRun) {
        const qrBoxX = innerRightEdge - qrCardW;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        drawRoundedRectPath(ctx, qrBoxX, ry, qrCardW, qrCardH, 10);
        ctx.fill();
        ctx.stroke();
        ctx.drawImage(qrImg, qrBoxX + 7, ry + 6, qrCardSize, qrCardSize);
        ctx.fillStyle = theme.primaryTextHex;
        ctx.font = '900 9.5px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SCAN TO PAY', qrBoxX + qrCardW / 2, ry + qrCardSize + 19);
        ctx.textAlign = 'left';
      }

      const docBadgeTitle = isSale
        ? isRepairSale
          ? 'REPAIR INVOICE / فاتورة صيانة'
          : isVatEnabled
          ? 'TAX INVOICE / فاتورة ضريبية'
          : 'SALES INVOICE / فاتورة مبيعات'
        : isPurchase
        ? 'PURCHASE ORDER / فاتورة مشتريات'
        : isReminder
        ? reminderStatement?.title || 'REMINDER STATEMENT / إشعار تذكير'
        : 'REPAIR JOB INVOICE / سند صيانة';

      if (!dryRun) {
        ctx.font = '900 11.5px Inter, system-ui, sans-serif';
        const badgeW = Math.max(190, ctx.measureText(docBadgeTitle).width + 24);
        ctx.fillStyle = theme.badgeBgHex;
        ctx.strokeStyle = theme.badgeBorderHex;
        ctx.lineWidth = 1;
        drawRoundedRectPath(ctx, rightTextEdge - badgeW, ry, badgeW, 26, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = theme.badgeTextHex;
        ctx.textAlign = 'center';
        ctx.fillText(docBadgeTitle, rightTextEdge - badgeW / 2, ry + 17);
        ctx.textAlign = 'left';
      }
      ry += 35;

      const drawHeaderMetaLine = (label: string, val: string, boldVal = false) => {
        if (!val) return;
        if (!dryRun) {
          ctx.font = `${boldVal ? '700' : '500'} 12px monospace`;
          const valW = ctx.measureText(val).width;
          ctx.fillStyle = boldVal ? '#0f172a' : '#1e293b';
          ctx.textAlign = 'right';
          ctx.fillText(val, rightTextEdge, ry + 11);
          ctx.font = '400 11.5px Inter, system-ui, sans-serif';
          ctx.fillStyle = '#94a3b8';
          ctx.fillText(label, rightTextEdge - valW - 8, ry + 11);
          ctx.textAlign = 'left';
        }
        ry += 19;
      };

      drawHeaderMetaLine(
        isPurchase ? 'Purchase No:' : isReminder ? 'Statement Ref:' : repairTicket ? 'Ticket No:' : 'Invoice Number:',
        docNumber,
        true
      );
      if (isPurchase && purchase?.supplierInvoiceNo) {
        drawHeaderMetaLine('Supplier Inv #:', purchase.supplierInvoiceNo, true);
      }
      if (isRepairSale && sale?.repairTicketNumber) {
        drawHeaderMetaLine('Repair Ticket ID:', sale.repairTicketNumber, true);
      }
      drawHeaderMetaLine(isPurchase ? 'Purchase Date:' : isReminder ? 'Notice Date:' : 'Invoice Date:', invoiceDateTime.date);
      drawHeaderMetaLine(isPurchase ? 'Time:' : isReminder ? 'Time:' : 'Invoice Time:', formatTime12h(invoiceDateTime.time, invoiceDateTime.time));
      if ((isSale && sale) || (repairTicket && staffName)) {
        drawHeaderMetaLine(repairTicket ? 'Technician:' : 'Staff / Salesman:', staffName, true);
      }

      y += headerBoxH + 14;

      // --- 2. CUSTOMER & TRANSACTION OVERVIEW CARDS (2 COLUMNS) ---
      const cardGap = 14;
      const cardW = (contentW - cardGap) / 2;
      const leftCardX = padX;
      const rightCardX = padX + cardW + cardGap;

      ctx.font = '700 14px Inter, system-ui, sans-serif';
      const custNameLines = wrapCanvasMultilineText(ctx, customerName, cardW - 28);
      ctx.font = '400 11.5px Inter, system-ui, sans-serif';
      const resolvedLeftAddr = isPurchase ? supplierInfo?.address : customerInfo?.address;
      const custAddrLines = resolvedLeftAddr
        ? wrapCanvasMultilineText(ctx, `Address: ${resolvedLeftAddr}`, cardW - 28)
        : [];
      ctx.font = '600 11.5px Inter, system-ui, sans-serif';
      const payChannelLines = wrapCanvasMultilineText(ctx, paymentInfo.label, cardW - 125);

      const leftCardContentH =
        34 +
        custNameLines.length * 19 +
        18 +
        (customerInfo?.cprNumber ? 17 : 0) +
        custAddrLines.length * 16 +
        28;
      const rightCardContentH =
        34 + 22 + Math.max(1, payChannelLines.length) * 17 + 18 + (isVatEnabled ? 28 : 12);
      const overviewCardH = Math.max(114, leftCardContentH, rightCardContentH);

      if (!dryRun) {
        // Left Card
        ctx.fillStyle = theme.cardBgHex;
        ctx.strokeStyle = theme.cardBorderHex;
        ctx.lineWidth = 1;
        drawRoundedRectPath(ctx, leftCardX, y, cardW, overviewCardH, 12);
        ctx.fill();
        ctx.stroke();

        drawCanvasUserIcon(ctx, leftCardX + 19, y + 18, 6, theme.primaryTextHex);
        ctx.fillStyle = theme.primaryTextHex;
        ctx.font = '700 10.5px Inter, system-ui, sans-serif';
        ctx.fillText(
          isPurchase
            ? 'SUPPLIER INFORMATION (بيانات المورد)'
            : 'BILLED TO / CUSTOMER INFORMATION (بيانات العميل)',
          leftCardX + 31,
          y + 22
        );

        let cy = y + 43;
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 14px Inter, system-ui, sans-serif';
        custNameLines.forEach((line) => {
          ctx.fillText(line, leftCardX + 14, cy);
          cy += 19;
        });

        ctx.fillStyle = '#334155';
        ctx.font = '500 11.5px monospace';
        ctx.fillText(
          `Phone: ${customerPhone || (isPurchase ? 'Not Provided' : 'N/A (Walk-in Counter)')}`,
          leftCardX + 14,
          cy
        );
        cy += 17;

        if (!isPurchase && customerInfo?.cprNumber) {
          ctx.fillText(`CPR No: ${customerInfo.cprNumber}`, leftCardX + 14, cy);
          cy += 17;
        }
        if (isPurchase && purchase?.supplierInvoiceNo) {
          ctx.fillText(`Supplier Inv #: ${purchase.supplierInvoiceNo}`, leftCardX + 14, cy);
          cy += 17;
        }
        if (custAddrLines.length > 0) {
          ctx.font = '400 11.5px Inter, system-ui, sans-serif';
          ctx.fillStyle = '#475569';
          custAddrLines.forEach((line) => {
            ctx.fillText(line, leftCardX + 14, cy);
            cy += 16;
          });
        }

        ctx.strokeStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(leftCardX + 14, y + overviewCardH - 25);
        ctx.lineTo(leftCardX + cardW - 14, y + overviewCardH - 25);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '500 11px Inter, system-ui, sans-serif';
        ctx.fillText(
          isPurchase
            ? `Supplier Account: ${supplierInfo ? 'Registered Supplier' : 'Purchase Order'}`
            : `Customer Account: ${customerInfo ? 'Registered Customer' : 'Retail Walk-in (Bahrain)'}`,
          leftCardX + 14,
          y + overviewCardH - 9
        );

        // Right Card
        ctx.fillStyle = theme.cardBgHex;
        ctx.strokeStyle = theme.cardBorderHex;
        ctx.lineWidth = 1;
        drawRoundedRectPath(ctx, rightCardX, y, cardW, overviewCardH, 12);
        ctx.fill();
        ctx.stroke();

        drawCanvasReceiptIcon(ctx, rightCardX + 19, y + 18, 6, theme.primaryTextHex);
        ctx.fillStyle = theme.primaryTextHex;
        ctx.font = '700 10.5px Inter, system-ui, sans-serif';
        ctx.fillText('TRANSACTION & ACCOUNTING STATUS', rightCardX + 31, y + 22);

        let rcy = y + 43;
        ctx.fillStyle = '#64748b';
        ctx.font = '400 11.5px Inter, system-ui, sans-serif';
        ctx.fillText(isPurchase ? 'Voucher Status:' : 'Invoice Status:', rightCardX + 14, rcy);

        const statusText =
          isSale && sale
            ? sale.status === 'refunded'
              ? 'REFUNDED / مرتجع'
              : sale.dueAmount > 0
              ? 'PARTIAL DUE / رصيد متبقي'
              : 'FULLY SETTLED / مدفوع بالكامل'
            : isPurchase && purchase
            ? purchase.paymentStatus === 'paid'
              ? 'PAID IN FULL / مدفوع بالكامل'
              : purchase.paymentStatus === 'partial'
              ? 'PARTIAL DUE / رصيد متبقي'
              : 'CREDIT DUE / آجل'
            : isReminder && reminderStatement
            ? reminderStatement.outstandingDue > 0.0001
              ? 'BALANCE DUE / رصيد مستحق'
              : 'ACCOUNT ACTIVE / حساب نشط'
            : repairTicket && getRepairFinancials(repairTicket).balanceDue > 0
            ? 'BALANCE DUE / رصيد متبقي'
            : 'SETTLED / مدفوع';

        ctx.font = '700 10px Inter, system-ui, sans-serif';
        const pillW = ctx.measureText(statusText).width + 18;
        const pillX = rightCardX + cardW - 14 - pillW;
        if (isSale && sale?.status === 'refunded') {
          ctx.fillStyle = '#ffe4e6';
        } else if (
          (isSale && sale && sale.dueAmount > 0) ||
          (isPurchase && purchase && purchase.dueAmount > 0) ||
          (isReminder && reminderStatement && reminderStatement.outstandingDue > 0.0001) ||
          (repairTicket && getRepairFinancials(repairTicket).balanceDue > 0)
        ) {
          ctx.fillStyle = '#fef3c7';
        } else {
          ctx.fillStyle = '#d1fae5';
        }
        drawRoundedRectPath(ctx, pillX, rcy - 12, pillW, 18, 9);
        ctx.fill();
        ctx.fillStyle =
          isSale && sale?.status === 'refunded'
            ? '#9f1239'
            : (isSale && sale && sale.dueAmount > 0) ||
              (isPurchase && purchase && purchase.dueAmount > 0) ||
              (isReminder && reminderStatement && reminderStatement.outstandingDue > 0.0001) ||
              (repairTicket && getRepairFinancials(repairTicket).balanceDue > 0)
            ? '#92400e'
            : '#065f46';
        ctx.textAlign = 'center';
        ctx.fillText(statusText, pillX + pillW / 2, rcy + 0.5);
        ctx.textAlign = 'left';
        rcy += 21;

        if ((isSale && sale) || isPurchase || repairTicket) {
          ctx.fillStyle = '#64748b';
          ctx.font = '400 11.5px Inter, system-ui, sans-serif';
          ctx.fillText('Payment Channel:', rightCardX + 14, rcy);
          ctx.fillStyle = '#1e293b';
          ctx.font = '600 11.5px Inter, system-ui, sans-serif';
          ctx.textAlign = 'right';
          payChannelLines.forEach((line) => {
            ctx.fillText(line, rightCardX + cardW - 14, rcy);
            rcy += 17;
          });
          ctx.textAlign = 'left';
        }

        ctx.fillStyle = '#475569';
        ctx.font = '400 11.5px Inter, system-ui, sans-serif';
        ctx.fillText('Currency:', rightCardX + 14, rcy);
        ctx.fillStyle = '#1e293b';
        ctx.font = '600 11.5px monospace';
        ctx.textAlign = 'right';
        ctx.fillText('Bahraini Dinar (BHD)', rightCardX + cardW - 14, rcy);
        ctx.textAlign = 'left';

        if (isVatEnabled && shopVatNumber) {
          ctx.strokeStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(rightCardX + 14, y + overviewCardH - 25);
          ctx.lineTo(rightCardX + cardW - 14, y + overviewCardH - 25);
          ctx.stroke();

          ctx.fillStyle = '#475569';
          ctx.font = '400 11px Inter, system-ui, sans-serif';
          ctx.fillText('VAT Registration No:', rightCardX + 14, y + overviewCardH - 9);
          ctx.fillStyle = '#1e293b';
          ctx.font = '600 11px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(
            shopVatNumber,
            rightCardX + cardW - 14,
            y + overviewCardH - 9
          );
          ctx.textAlign = 'left';
        }
      }

      y += overviewCardH + 14;

      // --- 3. ITEMS TABLE (SALE) OR REPAIR DETAILS ---
      if (isSale && sale) {
        if (isVatEnabled) {
          const colDescW = Math.round(contentW * 0.34);
          const colQtyW = Math.round(contentW * 0.07);
          const colRateW = Math.round(contentW * 0.14);
          const colVatW = Math.round(contentW * 0.13);
          const colIncRateW = Math.round(contentW * 0.16);
          const colTotW =
            contentW - colDescW - colQtyW - colRateW - colVatW - colIncRateW;

          const xDesc = padX;
          const xQty = xDesc + colDescW;
          const xRate = xQty + colQtyW;
          const xVat = xRate + colRateW;
          const xIncRate = xVat + colVatW;
          const xTot = xIncRate + colIncRateW;

          const thH = 38;
          if (!dryRun) {
            ctx.fillStyle = theme.tableHeaderBgHex;
            ctx.strokeStyle = theme.tableHeaderBorderHex;
            ctx.lineWidth = 1;
            ctx.fillRect(padX, y, contentW, thH);
            ctx.strokeRect(padX, y, contentW, thH);

            ctx.fillStyle = theme.tableHeaderTextHex;
            ctx.font = '700 11px Inter, system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText('# Item Description & Specifications', xDesc + 10, y + 17);
            ctx.font = '400 9.5px Inter, system-ui, sans-serif';
            ctx.fillText('اسم المنتج والمواصفات والرقم التسلسلي', xDesc + 10, y + 31);

            ctx.font = '700 11px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Qty', xQty + colQtyW / 2, y + 23);
            ctx.textAlign = 'right';
            ctx.fillText('Unit/Price', xRate + colRateW - 10, y + 23);
            ctx.fillText(`VAT/${configuredTaxRate}%`, xVat + colVatW - 10, y + 23);
            ctx.fillText('Unit/Incld VAT', xIncRate + colIncRateW - 10, y + 23);
            ctx.fillText('Total Incld VAT', xTot + colTotW - 12, y + 23);
            ctx.textAlign = 'left';
          }
          y += thH;

          sale.items.forEach((item) => {
            const normalizedItemRate = normalizeVatRatePercent(item.taxRate);
            const itemTaxRate =
              item.vatApplicable === false || item.taxRate === 0
                ? 0
                : normalizedItemRate > 0
                ? normalizedItemRate
                : configuredTaxRate || 0;
            const taxFraction = itemTaxRate / 100;
            const unitRate = Number(item.unitPrice) || 0;
            const unitVat = Number((unitRate * taxFraction).toFixed(3));
            const includeVatUnitRate = Number((unitRate + unitVat).toFixed(3));
            const disp = getSaleItemDiscountDisplay(item, itemTaxRate);

            ctx.font = '700 12.5px Inter, system-ui, sans-serif';
            const prodLines = wrapCanvasMultilineText(
              ctx,
              item.productName || 'Item',
              colDescW - 20
            );

            const hasWarranty = Boolean(item.warranty && item.warranty.trim());
            const warrantyStr = hasWarranty
              ? `Warranty: ${item.warranty!.trim()} • Verified ✓`
              : '';
            ctx.font = '600 10.5px Inter, system-ui, sans-serif';
            const warrantyLines = hasWarranty
              ? wrapCanvasMultilineText(ctx, warrantyStr, colDescW - 28)
              : [];

            const hasImei = Boolean(item.imeiNumbers && item.imeiNumbers.length > 0);
            const imeiStr = hasImei ? `IMEI / SN: ${item.imeiNumbers!.join(', ')}` : '';
            ctx.font = '700 10px monospace';
            const imeiLines = hasImei
              ? wrapCanvasMultilineText(ctx, imeiStr, colDescW - 28)
              : [];

            const hasSku = Boolean(item.sku && item.sku.trim());
            const skuLines = hasSku ? [`SKU: ${item.sku!.trim()}`] : [];

            const warrantyBlockH = warrantyLines.length > 0 ? warrantyLines.length * 15 + 8 : 0;
            const imeiBlockH = imeiLines.length > 0 ? imeiLines.length * 14 + 8 : 0;
            const skuBlockH = skuLines.length * 14;
            const discBlockH = disp.hasDiscount ? 34 : 0;

            const rowH = Math.max(
              38,
              16 + prodLines.length * 17 + warrantyBlockH + imeiBlockH + skuBlockH + discBlockH
            );

            if (!dryRun) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(padX, y, contentW, rowH);
              ctx.strokeStyle = '#e2e8f0';
              ctx.lineWidth = 1;
              ctx.strokeRect(padX, y, contentW, rowH);

              ctx.textAlign = 'left';
              ctx.fillStyle = '#0f172a';
              ctx.font = '700 12.5px Inter, system-ui, sans-serif';
              let itemCurY = y + 21;
              prodLines.forEach((line) => {
                ctx.fillText(line, xDesc + 10, itemCurY);
                itemCurY += 17;
              });

              if (warrantyLines.length > 0) {
                ctx.font = '600 10.5px Inter, system-ui, sans-serif';
                const maxW = Math.max(...warrantyLines.map((l) => ctx.measureText(l).width));
                const bW = Math.min(colDescW - 20, maxW + 14);
                const bH = warrantyLines.length * 15 + 4;
                ctx.fillStyle = '#ecfdf5';
                ctx.strokeStyle = '#a7f3d0';
                drawRoundedRectPath(ctx, xDesc + 10, itemCurY - 11, bW, bH, 4);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = '#047857';
                warrantyLines.forEach((line, wIdx) => {
                  ctx.fillText(line, xDesc + 16, itemCurY + wIdx * 15);
                });
                itemCurY += warrantyBlockH;
              }

              if (imeiLines.length > 0) {
                ctx.font = '700 10px monospace';
                const maxW = Math.max(...imeiLines.map((l) => ctx.measureText(l).width));
                const bW = Math.min(colDescW - 20, maxW + 14);
                const bH = imeiLines.length * 14 + 4;
                ctx.fillStyle = '#eff6ff';
                ctx.strokeStyle = '#bfdbfe';
                drawRoundedRectPath(ctx, xDesc + 10, itemCurY - 11, bW, bH, 4);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = '#1d4ed8';
                imeiLines.forEach((line, iIdx) => {
                  ctx.fillText(line, xDesc + 16, itemCurY + iIdx * 14);
                });
                itemCurY += imeiBlockH;
              }

              if (skuLines.length > 0) {
                ctx.font = '400 10px monospace';
                ctx.fillStyle = '#94a3b8';
                ctx.fillText(skuLines[0], xDesc + 10, itemCurY);
                itemCurY += skuBlockH;
              }

              if (disp.hasDiscount) {
                ctx.fillStyle = '#fda4af';
                ctx.fillRect(xDesc + 10, itemCurY - 10, 2.5, 26);
                const dRight = xDesc + Math.min(colDescW - 14, 215);
                ctx.font = '700 10.5px monospace';
                ctx.fillStyle = '#e11d48';
                ctx.textAlign = 'left';
                ctx.fillText(disp.discountLabel, xDesc + 18, itemCurY);
                ctx.textAlign = 'right';
                ctx.fillText(`: -${disp.discountIncVat.toFixed(3)}`, dRight, itemCurY);

                ctx.fillStyle = '#0f172a';
                ctx.textAlign = 'left';
                ctx.fillText('Final amount', xDesc + 18, itemCurY + 14);
                ctx.textAlign = 'right';
                ctx.fillText(`: ${disp.netIncVat.toFixed(3)}`, dRight, itemCurY + 14);
                ctx.textAlign = 'left';
              }

              ctx.font = '600 12px monospace';
              ctx.fillStyle = '#1e293b';
              ctx.textAlign = 'center';
              ctx.fillText(String(item.quantity), xQty + colQtyW / 2, y + 22);

              ctx.textAlign = 'right';
              ctx.font = '400 12px monospace';
              ctx.fillStyle = '#334155';
              ctx.fillText(formatBHD(unitRate), xRate + colRateW - 10, y + 22);

              ctx.font = '400 12px monospace';
              ctx.fillStyle = '#334155';
              ctx.fillText(formatBHD(unitVat), xVat + colVatW - 10, y + 22);

              ctx.font = '600 12px monospace';
              ctx.fillStyle = '#1e293b';
              ctx.fillText(formatBHD(includeVatUnitRate), xIncRate + colIncRateW - 10, y + 22);

              ctx.font = '700 12.5px monospace';
              ctx.fillStyle = '#0f172a';
              ctx.fillText(formatBHD(disp.netIncVat), xTot + colTotW - 12, y + 22);
              ctx.textAlign = 'left';
            }

            y += rowH;
          });
        } else {
          const colNumW = Math.round(contentW * 0.05);
          const colDescW = Math.round(contentW * 0.41);
          const colQtyW = Math.round(contentW * 0.09);
          const colRateW = Math.round(contentW * 0.15);
          const colDiscW = Math.round(contentW * 0.14);
          const colTotW = contentW - colNumW - colDescW - colQtyW - colRateW - colDiscW;

          const xNum = padX;
          const xDesc = xNum + colNumW;
          const xQty = xDesc + colDescW;
          const xRate = xQty + colQtyW;
          const xDisc = xRate + colRateW;
          const xTot = xDisc + colDiscW;

          const thH = 38;
          if (!dryRun) {
            ctx.fillStyle = theme.tableHeaderBgHex;
            ctx.strokeStyle = theme.tableHeaderBorderHex;
            ctx.lineWidth = 1;
            ctx.fillRect(padX, y, contentW, thH);
            ctx.strokeRect(padX, y, contentW, thH);

            ctx.fillStyle = theme.tableHeaderTextHex;
            ctx.font = '700 11px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('#', xNum + colNumW / 2, y + 23);
            ctx.textAlign = 'left';
            ctx.fillText('ITEM DESCRIPTION & SPECIFICATIONS', xDesc + 10, y + 17);
            ctx.font = '400 9.5px Inter, system-ui, sans-serif';
            ctx.fillText('اسم المنتج والمواصفات والرقم التسلسلي', xDesc + 10, y + 31);

            ctx.font = '700 11px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('QTY', xQty + colQtyW / 2, y + 23);
            ctx.textAlign = 'right';
            ctx.fillText('SELLING RATE', xRate + colRateW - 10, y + 23);
            ctx.fillText('DISCOUNT', xDisc + colDiscW - 10, y + 23);
            ctx.fillText('TOTAL BHD', xTot + colTotW - 10, y + 23);
            ctx.textAlign = 'left';
          }
          y += thH;

          sale.items.forEach((item, idx) => {
            const disp = getSaleItemDiscountDisplay(item, 0);

            ctx.font = '700 12.5px Inter, system-ui, sans-serif';
            const prodLines = wrapCanvasMultilineText(
              ctx,
              item.productName || 'Item',
              colDescW - 20
            );

            const hasWarranty = Boolean(item.warranty && item.warranty.trim());
            const warrantyStr = hasWarranty
              ? `Warranty: ${item.warranty!.trim()} • Verified ✓`
              : '';
            ctx.font = '600 10.5px Inter, system-ui, sans-serif';
            const warrantyLines = hasWarranty
              ? wrapCanvasMultilineText(ctx, warrantyStr, colDescW - 28)
              : [];

            const hasImei = Boolean(item.imeiNumbers && item.imeiNumbers.length > 0);
            const imeiStr = hasImei ? `IMEI / SN: ${item.imeiNumbers!.join(', ')}` : '';
            ctx.font = '700 10px monospace';
            const imeiLines = hasImei
              ? wrapCanvasMultilineText(ctx, imeiStr, colDescW - 28)
              : [];

            const hasSku = Boolean(item.sku && item.sku.trim());
            const skuLines = hasSku ? [`SKU: ${item.sku!.trim()}`] : [];

            const warrantyBlockH = warrantyLines.length > 0 ? warrantyLines.length * 15 + 8 : 0;
            const imeiBlockH = imeiLines.length > 0 ? imeiLines.length * 14 + 8 : 0;
            const skuBlockH = skuLines.length * 14;
            const discBlockH = disp.hasDiscount ? 34 : 0;

            const rowH = Math.max(
              38,
              16 + prodLines.length * 17 + warrantyBlockH + imeiBlockH + skuBlockH + discBlockH
            );

            if (!dryRun) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(padX, y, contentW, rowH);
              ctx.strokeStyle = '#e2e8f0';
              ctx.lineWidth = 1;
              ctx.strokeRect(padX, y, contentW, rowH);

              ctx.fillStyle = '#94a3b8';
              ctx.font = '500 12px monospace';
              ctx.textAlign = 'center';
              ctx.fillText(String(idx + 1), xNum + colNumW / 2, y + 22);

              ctx.textAlign = 'left';
              ctx.fillStyle = '#0f172a';
              ctx.font = '700 12.5px Inter, system-ui, sans-serif';
              let itemCurY = y + 21;
              prodLines.forEach((line) => {
                ctx.fillText(line, xDesc + 10, itemCurY);
                itemCurY += 17;
              });

              if (warrantyLines.length > 0) {
                ctx.font = '600 10.5px Inter, system-ui, sans-serif';
                const maxW = Math.max(...warrantyLines.map((l) => ctx.measureText(l).width));
                const bW = Math.min(colDescW - 20, maxW + 14);
                const bH = warrantyLines.length * 15 + 4;
                ctx.fillStyle = '#ecfdf5';
                ctx.strokeStyle = '#a7f3d0';
                drawRoundedRectPath(ctx, xDesc + 10, itemCurY - 11, bW, bH, 4);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = '#047857';
                warrantyLines.forEach((line, wIdx) => {
                  ctx.fillText(line, xDesc + 16, itemCurY + wIdx * 15);
                });
                itemCurY += warrantyBlockH;
              }

              if (imeiLines.length > 0) {
                ctx.font = '700 10px monospace';
                const maxW = Math.max(...imeiLines.map((l) => ctx.measureText(l).width));
                const bW = Math.min(colDescW - 20, maxW + 14);
                const bH = imeiLines.length * 14 + 4;
                ctx.fillStyle = '#eff6ff';
                ctx.strokeStyle = '#bfdbfe';
                drawRoundedRectPath(ctx, xDesc + 10, itemCurY - 11, bW, bH, 4);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = '#1d4ed8';
                imeiLines.forEach((line, iIdx) => {
                  ctx.fillText(line, xDesc + 16, itemCurY + iIdx * 14);
                });
                itemCurY += imeiBlockH;
              }

              if (skuLines.length > 0) {
                ctx.font = '400 10px monospace';
                ctx.fillStyle = '#94a3b8';
                ctx.fillText(skuLines[0], xDesc + 10, itemCurY);
                itemCurY += skuBlockH;
              }

              if (disp.hasDiscount) {
                ctx.fillStyle = '#fda4af';
                ctx.fillRect(xDesc + 10, itemCurY - 10, 2.5, 26);
                const dRight = xDesc + Math.min(colDescW - 14, 215);
                ctx.font = '700 10.5px monospace';
                ctx.fillStyle = '#e11d48';
                ctx.textAlign = 'left';
                ctx.fillText(disp.discountLabel, xDesc + 18, itemCurY);
                ctx.textAlign = 'right';
                ctx.fillText(`: -${disp.discountAmount.toFixed(3)}`, dRight, itemCurY);

                ctx.fillStyle = '#0f172a';
                ctx.textAlign = 'left';
                ctx.fillText('Final amount', xDesc + 18, itemCurY + 14);
                ctx.textAlign = 'right';
                ctx.fillText(`: ${disp.netAmount.toFixed(3)}`, dRight, itemCurY + 14);
                ctx.textAlign = 'left';
              }

              ctx.font = '600 12px monospace';
              ctx.fillStyle = '#1e293b';
              ctx.textAlign = 'center';
              ctx.fillText(String(item.quantity), xQty + colQtyW / 2, y + 22);

              ctx.textAlign = 'right';
              ctx.font = '400 12px monospace';
              ctx.fillStyle = '#334155';
              ctx.fillText(formatBHD(disp.unitPrice), xRate + colRateW - 10, y + 22);

              if (disp.hasDiscount) {
                ctx.font = '600 12px monospace';
                ctx.fillStyle = '#e11d48';
                ctx.fillText(`-${formatBHD(disp.discountAmount)}`, xDisc + colDiscW - 10, y + 22);
              } else {
                ctx.font = '400 12px monospace';
                ctx.fillStyle = '#94a3b8';
                ctx.fillText('0.000', xDisc + colDiscW - 10, y + 22);
              }

              ctx.font = '700 12.5px monospace';
              ctx.fillStyle = '#0f172a';
              ctx.fillText(formatBHD(disp.netAmount), xTot + colTotW - 10, y + 22);
              ctx.textAlign = 'left';
            }

            y += rowH;
          });
        }

        // Order Notes if present
        const cleanNotes = sanitizeCustomerNotes(sale.notes);
        if (cleanNotes) {
          y += 10;
          ctx.font = '400 11.5px Inter, system-ui, sans-serif';
          const noteLines = wrapCanvasMultilineText(ctx, cleanNotes, contentW - 28);
          const noteBoxH = 30 + noteLines.length * 16;
          if (!dryRun) {
            ctx.fillStyle = '#eff6ff';
            ctx.strokeStyle = '#bfdbfe';
            drawRoundedRectPath(ctx, padX, y, contentW, noteBoxH, 10);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#1e3a8a';
            ctx.font = '700 11.5px Inter, system-ui, sans-serif';
            ctx.fillText('Invoice Notes & Special Remarks:', padX + 12, y + 18);
            ctx.fillStyle = '#172554';
            ctx.font = '400 11.5px Inter, system-ui, sans-serif';
            noteLines.forEach((line, nIdx) => {
              ctx.fillText(line, padX + 12, y + 35 + nIdx * 16);
            });
          }
          y += noteBoxH;
        }

        // --- 4. TOTALS BREAKDOWN ROW ---
        y += 14;
        const wordsStr = `${formatBHD(sale.grandTotal)} — ${formatAmountInWords(sale.grandTotal, settings?.currency)}`;
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        const wordsLines = wrapCanvasMultilineText(ctx, wordsStr, cardW - 44);
        const wordsBoxH = 26 + wordsLines.length * 15;
        const totalsCardH =
          (sale.discount > 0 ? 284 : 262) -
          (isVatEnabled ? 0 : 22) +
          ((sale.additionalCharges || 0) > 0 ? 22 : 0) +
          wordsBoxH;

        // Left: VAT Verification QR Card on Canvas
        if (vatQrImg && !dryRun) {
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1;
          drawRoundedRectPath(ctx, padX, y, cardW, totalsCardH, 12);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#0f172a';
          ctx.font = '700 12.5px Inter, system-ui, sans-serif';
          ctx.fillText('VAT VERIFICATION QR', padX + 16, y + 24);

          const qrBoxSize = 118;
          const qrX = padX + 16;
          const qrY = y + 34;
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#e2e8f0';
          drawRoundedRectPath(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 8);
          ctx.fill();
          ctx.stroke();
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(vatQrImg, qrX + 2, qrY + 2, qrBoxSize - 4, qrBoxSize - 4);
          ctx.restore();

          const vyX = qrX + qrBoxSize + 14;
          let vty = qrY + 12;

          const drawVatDetail = (lbl: string, val: string) => {
            ctx.fillStyle = '#64748b';
            ctx.font = '700 10px Inter, system-ui, sans-serif';
            ctx.fillText(lbl, vyX, vty);
            ctx.fillStyle = '#0f172a';
            ctx.font = '600 11px monospace';
            ctx.fillText(val, vyX, vty + 14);
            vty += 28;
          };

          drawVatDetail('VAT Registration (TRN):', shopVatNumber);
          drawVatDetail('Invoice Ref:', docNumber);
          drawVatDetail('Total VAT:', `${formatBHD(sale.taxAmount || 0)} (${configuredTaxRate}%)`);
          drawVatDetail('Total Incl. VAT:', formatBHD(sale.grandTotal));
          drawVatDetail('Paid / Due:', `${formatBHD(sale.paidAmount || 0)} / ${formatBHD(sale.dueAmount || 0)}`);

          const vCardBottomY = y + totalsCardH - 18;
          ctx.strokeStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(padX + 16, vCardBottomY - 10);
          ctx.lineTo(padX + cardW - 16, vCardBottomY - 10);
          ctx.stroke();

          ctx.fillStyle = '#94a3b8';
          ctx.font = '500 9.5px Inter, system-ui, sans-serif';
          ctx.fillText(
            'Bahrain VAT Decree-Law No. (48) of 2018 Verification Data',
            padX + 16,
            vCardBottomY + 2
          );
        } else if (vatQrMissingNotice && !dryRun) {
          ctx.fillStyle = '#fffbeb';
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 1;
          drawRoundedRectPath(ctx, padX, y, cardW, 74, 12);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#92400e';
          ctx.font = '700 11.5px Inter, system-ui, sans-serif';
          ctx.fillText('VAT VERIFICATION QR', padX + 16, y + 24);
          ctx.font = '500 11px Inter, system-ui, sans-serif';
          const warnLines = wrapCanvasMultilineText(ctx, vatQrMissingNotice, cardW - 32);
          warnLines.slice(0, 2).forEach((ln, idx) => {
            ctx.fillText(ln, padX + 16, y + 44 + idx * 15);
          });
        }

        // Right Formal Totals Card
        if (!dryRun) {
          ctx.fillStyle = theme.cardBgHex;
          ctx.strokeStyle = theme.cardBorderHex;
          ctx.lineWidth = 1;
          drawRoundedRectPath(ctx, rightCardX, y, cardW, totalsCardH, 12);
          ctx.fill();
          ctx.stroke();

          let rty = y + 24;
          const drawRightTotRow = (label: string, val: string, color = '#475569', valColor = '#0f172a') => {
            ctx.fillStyle = color;
            ctx.font = '400 12px Inter, system-ui, sans-serif';
            ctx.fillText(label, rightCardX + 14, rty);
            ctx.fillStyle = valColor;
            ctx.font = '600 12px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(val, rightCardX + cardW - 14, rty);
            ctx.textAlign = 'left';
            rty += 22;
          };

          drawRightTotRow('Subtotal (Net Amount):', formatBHD(sale.subtotal));
          if (sale.discount > 0) {
            drawRightTotRow(
              'Discount Applied:',
              `-${formatBHD(sale.discount)}`,
              '#e11d48',
              '#e11d48'
            );
          }
          if (isVatEnabled) {
            drawRightTotRow(
              `VAT ${configuredTaxRate}%:`,
              formatBHD(sale.taxAmount || 0)
            );
          }
          if ((sale.additionalCharges || 0) > 0) {
            drawRightTotRow(
              `${(sale.additionalChargesLabel || '').trim() || 'Additional Charges'}:`,
              `+${formatBHD(sale.additionalCharges!)}`
            );
          }

          ctx.strokeStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.moveTo(rightCardX + 14, rty - 10);
          ctx.lineTo(rightCardX + cardW - 14, rty - 10);
          ctx.stroke();

          ctx.fillStyle = '#0f172a';
          ctx.font = '900 15px Inter, system-ui, sans-serif';
          ctx.fillText('Grand Total', rightCardX + 14, rty + 8);
          ctx.fillStyle = theme.primaryHex;
          ctx.font = '900 17px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(formatBHD(sale.grandTotal), rightCardX + cardW - 14, rty + 10);
          ctx.textAlign = 'left';
          rty += 22;

          // Inner White Box for Total Amount in Words
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#e2e8f0';
          drawRoundedRectPath(ctx, rightCardX + 14, rty, cardW - 28, wordsBoxH, 8);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#64748b';
          ctx.font = '700 9.5px Inter, system-ui, sans-serif';
          ctx.fillText('TOTAL AMOUNT IN WORDS:', rightCardX + 22, rty + 14);
          ctx.fillStyle = '#334155';
          ctx.font = '600 11px Inter, system-ui, sans-serif';
          wordsLines.forEach((line, wIdx) => {
            ctx.fillText(line, rightCardX + 22, rty + 30 + wIdx * 15);
          });
          rty += wordsBoxH + 16;

          ctx.strokeStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(rightCardX + 14, rty - 10);
          ctx.lineTo(rightCardX + cardW - 14, rty - 10);
          ctx.stroke();

          drawRightTotRow('Payment Method:', paymentInfo.label, '#334155', '#0f172a');
          drawRightTotRow('Received:', formatBHD(invoiceSummary.received), '#334155', '#0f172a');

          const dueBoxY = rty - 10;
          if (invoiceSummary.balance > 0) {
            ctx.fillStyle = '#fffbeb';
            ctx.strokeStyle = '#fde68a';
            drawRoundedRectPath(ctx, rightCardX + 14, dueBoxY, cardW - 28, 30, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#78350f';
            ctx.font = '700 12px Inter, system-ui, sans-serif';
            ctx.fillText('Balance', rightCardX + 22, dueBoxY + 19);
            ctx.fillStyle = '#b45309';
            ctx.font = '700 14px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(formatBHD(invoiceSummary.balance), rightCardX + cardW - 22, dueBoxY + 20);
            ctx.textAlign = 'left';
          } else {
            ctx.fillStyle = '#ecfdf5';
            ctx.strokeStyle = '#a7f3d0';
            drawRoundedRectPath(ctx, rightCardX + 14, dueBoxY, cardW - 28, 30, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#065f46';
            ctx.font = '600 12px Inter, system-ui, sans-serif';
            ctx.fillText('Balance', rightCardX + 22, dueBoxY + 19);
            ctx.font = '700 12px monospace';
            ctx.textAlign = 'right';
            ctx.fillText('0.000 BHD (Settled)', rightCardX + cardW - 22, dueBoxY + 19);
            ctx.textAlign = 'left';
          }

          rty = dueBoxY + 30 + 22;
          drawRightTotRow('Previous Balance:', formatBHD(invoiceSummary.previousBalance), '#334155', '#0f172a');
          drawRightTotRow('Current Balance:', formatBHD(invoiceSummary.currentBalance), '#334155', '#0f172a');

          ctx.strokeStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(rightCardX + 14, rty - 12);
          ctx.lineTo(rightCardX + cardW - 14, rty - 12);
          ctx.stroke();

          ctx.fillStyle = '#065f46';
          ctx.font = '700 12px Inter, system-ui, sans-serif';
          ctx.fillText('You Saved:', rightCardX + 14, rty + 4);
          ctx.font = '800 12.5px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(formatBHD(invoiceSummary.youSaved), rightCardX + cardW - 14, rty + 4);
          ctx.textAlign = 'left';
        }

        y += totalsCardH + 16;
      } else if (repairTicket) {
        const fin = getRepairFinancials(repairTicket);
        const imeiSerial = repairTicket.deviceImei || repairTicket.imeiOrSerial || 'N/A';
        const statusUpper = String(repairTicket.status || 'pending').replace(/_/g, ' ').toUpperCase();
        const warrantyLabel = (repairTicket.warrantyPeriod || repairTicket.warrantyGranted || '').trim();

        // 3A. Device & Diagnostic Overview Strip
        ctx.font = '400 11.5px Inter, system-ui, sans-serif';
        const issueLines = wrapCanvasMultilineText(
          ctx,
          `Reported Issue: ${repairTicket.issueDescription || 'General Inspection & Service'}`,
          contentW - 28
        );
        const devBoxH = 52 + issueLines.length * 16 + (warrantyLabel ? 18 : 0);
        if (!dryRun) {
          ctx.fillStyle = theme.cardBgHex;
          ctx.strokeStyle = theme.cardBorderHex;
          ctx.lineWidth = 1;
          drawRoundedRectPath(ctx, padX, y, contentW, devBoxH, 12);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#0f172a';
          ctx.font = '800 13px Inter, system-ui, sans-serif';
          ctx.fillText(
            `Device: ${repairTicket.deviceBrand || ''} ${repairTicket.deviceModel || 'Device'}`.trim() +
              (repairTicket.deviceColor ? ` (${repairTicket.deviceColor})` : ''),
            padX + 14,
            y + 22
          );
          ctx.fillStyle = theme.primaryTextHex;
          ctx.font = '700 11px Inter, system-ui, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(`STATUS: ${statusUpper}`, padX + contentW - 14, y + 22);
          ctx.textAlign = 'left';

          ctx.fillStyle = '#475569';
          ctx.font = '600 11px monospace';
          ctx.fillText(
            `IMEI / Serial: ${imeiSerial}   •   Technician: ${repairTicket.technicianName || 'Workshop Team'}`,
            padX + 14,
            y + 40
          );

          let iy = y + 58;
          ctx.fillStyle = '#334155';
          ctx.font = '400 11.5px Inter, system-ui, sans-serif';
          issueLines.forEach((ln) => {
            ctx.fillText(ln, padX + 14, iy);
            iy += 16;
          });
          if (warrantyLabel) {
            ctx.fillStyle = '#047857';
            ctx.font = '700 11px Inter, system-ui, sans-serif';
            ctx.fillText(`Repair Warranty Coverage: ${warrantyLabel}`, padX + 14, iy + 2);
          }
        }
        y += devBoxH + 12;

        // 3B. Consolidated Repair Service & Replaced Components Table (Hides internal Labor vs Spare Part breakdown)
        const repRows: Array<{ desc: string; sub?: string; qty: number; rate: number; total: number }> = [];
        const partsList = Array.isArray(repairTicket.spareParts) ? repairTicket.spareParts : [];
        const partsSummary = partsList
          .map((sp) => `${sp.partName || 'Part'} x${Number(sp.quantity) || 1}`)
          .join(', ');
        repRows.push({
          desc: `Mobile Repair & Service — ${repairTicket.deviceBrand || ''} ${repairTicket.deviceModel || ''}`.trim(),
          sub: partsSummary
            ? `Ticket #${repairTicket.ticketNumber} • Parts: ${partsSummary}`
            : `Job Ticket #${repairTicket.ticketNumber}`,
          qty: 1,
          rate: fin.repairTotal,
          total: fin.repairTotal,
        });

        const colNumW = Math.round(contentW * 0.06);
        const colDescW = Math.round(contentW * 0.50);
        const colQtyW = Math.round(contentW * 0.09);
        const colRateW = Math.round(contentW * 0.17);
        const colTotW = contentW - colNumW - colDescW - colQtyW - colRateW;
        const xNum = padX;
        const xDesc = xNum + colNumW;
        const xQty = xDesc + colDescW;
        const xRate = xQty + colQtyW;
        const xTot = xRate + colRateW;

        const thH = 38;
        if (!dryRun) {
          ctx.fillStyle = theme.tableHeaderBgHex;
          ctx.strokeStyle = theme.tableHeaderBorderHex;
          ctx.lineWidth = 1;
          ctx.fillRect(padX, y, contentW, thH);
          ctx.strokeRect(padX, y, contentW, thH);

          ctx.fillStyle = theme.tableHeaderTextHex;
          ctx.font = '700 11px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('#', xNum + colNumW / 2, y + 23);
          ctx.textAlign = 'left';
          ctx.fillText('REPAIR SERVICE & SPARE PARTS DESCRIPTION', xDesc + 10, y + 17);
          ctx.font = '400 9.5px Inter, system-ui, sans-serif';
          ctx.fillText('تفاصيل الصيانة وقطع الغيار', xDesc + 10, y + 31);
          ctx.font = '700 11px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('QTY', xQty + colQtyW / 2, y + 23);
          ctx.textAlign = 'right';
          ctx.fillText('RATE (BHD)', xRate + colRateW - 10, y + 23);
          ctx.fillText('TOTAL (BHD)', xTot + colTotW - 12, y + 23);
          ctx.textAlign = 'left';
        }
        y += thH;

        repRows.forEach((row, idx) => {
          ctx.font = '700 12px Inter, system-ui, sans-serif';
          const descLines = wrapCanvasMultilineText(ctx, row.desc, colDescW - 20);
          const rowH = Math.max(38, 18 + descLines.length * 16 + (row.sub ? 14 : 0));
          if (!dryRun) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(padX, y, contentW, rowH);
            ctx.strokeStyle = '#e2e8f0';
            ctx.strokeRect(padX, y, contentW, rowH);

            ctx.fillStyle = '#94a3b8';
            ctx.font = '500 12px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(String(idx + 1), xNum + colNumW / 2, y + 22);

            ctx.textAlign = 'left';
            ctx.fillStyle = '#0f172a';
            ctx.font = '700 12px Inter, system-ui, sans-serif';
            let ryLine = y + 20;
            descLines.forEach((ln) => {
              ctx.fillText(ln, xDesc + 10, ryLine);
              ryLine += 16;
            });
            if (row.sub) {
              ctx.fillStyle = '#64748b';
              ctx.font = '500 10.5px Inter, system-ui, sans-serif';
              ctx.fillText(row.sub, xDesc + 10, ryLine);
            }

            ctx.fillStyle = '#1e293b';
            ctx.font = '600 12px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(String(row.qty), xQty + colQtyW / 2, y + 22);

            ctx.textAlign = 'right';
            ctx.font = '400 12px monospace';
            ctx.fillText(formatBHD(row.rate), xRate + colRateW - 10, y + 22);
            ctx.font = '700 12.5px monospace';
            ctx.fillStyle = '#0f172a';
            ctx.fillText(formatBHD(row.total), xTot + colTotW - 12, y + 22);
            ctx.textAlign = 'left';
          }
          y += rowH;
        });

        // 3C. Formal Repair Totals Card (Right Side) + Words
        y += 14;
        const repWordsStr = `${formatBHD(fin.repairTotal)} — ${formatAmountInWords(fin.repairTotal, settings?.currency)}`;
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        const repWordsLines = wrapCanvasMultilineText(ctx, repWordsStr, cardW - 44);
        const repWordsBoxH = 26 + repWordsLines.length * 15;
        const repTotalsH = 154 + repWordsBoxH;

        if (!dryRun) {
          if (repairTicket.notes || repairTicket.technicianNotes) {
            const noteTxt = (repairTicket.technicianNotes || repairTicket.notes || '').trim();
            const nLines = wrapCanvasMultilineText(ctx, noteTxt, cardW - 28);
            ctx.fillStyle = '#f8fafc';
            ctx.strokeStyle = '#e2e8f0';
            drawRoundedRectPath(ctx, padX, y, cardW, Math.min(repTotalsH, 52 + nLines.length * 16), 12);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#0f172a';
            ctx.font = '700 11.5px Inter, system-ui, sans-serif';
            ctx.fillText('Technician Remarks & Conditions:', padX + 14, y + 22);
            ctx.fillStyle = '#475569';
            ctx.font = '400 11px Inter, system-ui, sans-serif';
            nLines.slice(0, 6).forEach((ln, idx) => {
              ctx.fillText(ln, padX + 14, y + 40 + idx * 16);
            });
          }

          ctx.fillStyle = theme.cardBgHex;
          ctx.strokeStyle = theme.cardBorderHex;
          drawRoundedRectPath(ctx, rightCardX, y, cardW, repTotalsH, 12);
          ctx.fill();
          ctx.stroke();

          let rty = y + 24;
          const drawRepRow = (lbl: string, val: string, valColor = '#0f172a') => {
            ctx.fillStyle = '#475569';
            ctx.font = '400 12px Inter, system-ui, sans-serif';
            ctx.fillText(lbl, rightCardX + 14, rty);
            ctx.fillStyle = valColor;
            ctx.font = '600 12px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(val, rightCardX + cardW - 14, rty);
            ctx.textAlign = 'left';
            rty += 22;
          };

          ctx.fillStyle = '#0f172a';
          ctx.font = '900 15px Inter, system-ui, sans-serif';
          ctx.fillText('Total Repair Cost', rightCardX + 14, rty + 8);
          ctx.fillStyle = theme.primaryHex;
          ctx.font = '900 17px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(formatBHD(fin.repairTotal), rightCardX + cardW - 14, rty + 10);
          ctx.textAlign = 'left';
          rty += 22;

          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#e2e8f0';
          drawRoundedRectPath(ctx, rightCardX + 14, rty, cardW - 28, repWordsBoxH, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#64748b';
          ctx.font = '700 9.5px Inter, system-ui, sans-serif';
          ctx.fillText('TOTAL AMOUNT IN WORDS:', rightCardX + 22, rty + 14);
          ctx.fillStyle = '#334155';
          ctx.font = '600 11px Inter, system-ui, sans-serif';
          repWordsLines.forEach((ln, idx) => {
            ctx.fillText(ln, rightCardX + 22, rty + 30 + idx * 15);
          });
          rty += repWordsBoxH + 16;

          drawRepRow('Payment Method:', paymentInfo.label);
          drawRepRow('Advance / Paid:', formatBHD(fin.advancePaid), '#047857');

          const dueBoxY = rty - 10;
          if (fin.balanceDue > 0) {
            ctx.fillStyle = '#fffbeb';
            ctx.strokeStyle = '#fde68a';
            drawRoundedRectPath(ctx, rightCardX + 14, dueBoxY, cardW - 28, 30, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#78350f';
            ctx.font = '700 12px Inter, system-ui, sans-serif';
            ctx.fillText('Balance Due', rightCardX + 22, dueBoxY + 19);
            ctx.fillStyle = '#b45309';
            ctx.font = '700 14px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(formatBHD(fin.balanceDue), rightCardX + cardW - 22, dueBoxY + 20);
            ctx.textAlign = 'left';
          } else {
            ctx.fillStyle = '#ecfdf5';
            ctx.strokeStyle = '#a7f3d0';
            drawRoundedRectPath(ctx, rightCardX + 14, dueBoxY, cardW - 28, 30, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#065f46';
            ctx.font = '600 12px Inter, system-ui, sans-serif';
            ctx.fillText('Balance Due', rightCardX + 22, dueBoxY + 19);
            ctx.font = '700 12px monospace';
            ctx.textAlign = 'right';
            ctx.fillText('0.000 BHD (Settled)', rightCardX + cardW - 22, dueBoxY + 19);
            ctx.textAlign = 'left';
          }
        }
        y += repTotalsH + 16;
      } else if (isPurchase && purchase) {
        const colNumW = Math.round(contentW * 0.06);
        const colDescW = Math.round(contentW * 0.44);
        const colCatW = Math.round(contentW * 0.14);
        const colQtyW = Math.round(contentW * 0.08);
        const colRateW = Math.round(contentW * 0.14);
        const colTotW = contentW - colNumW - colDescW - colCatW - colQtyW - colRateW;

        const xNum = padX;
        const xDesc = xNum + colNumW;
        const xCat = xDesc + colDescW;
        const xQty = xCat + colCatW;
        const xRate = xQty + colQtyW;
        const xTot = xRate + colRateW;

        const thH = 36;
        if (!dryRun) {
          ctx.fillStyle = theme.tableHeaderBgHex;
          ctx.strokeStyle = theme.tableHeaderBorderHex;
          ctx.lineWidth = 1;
          ctx.fillRect(padX, y, contentW, thH);
          ctx.strokeRect(padX, y, contentW, thH);

          ctx.fillStyle = theme.tableHeaderTextHex;
          ctx.font = '700 11px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('#', xNum + colNumW / 2, y + 22);
          ctx.textAlign = 'left';
          ctx.fillText('ITEM DESCRIPTION & DETAILS', xDesc + 10, y + 22);
          ctx.fillText('CATEGORY', xCat + 8, y + 22);
          ctx.textAlign = 'center';
          ctx.fillText('QTY', xQty + colQtyW / 2, y + 22);
          ctx.textAlign = 'right';
          ctx.fillText('UNIT COST', xRate + colRateW - 10, y + 22);
          ctx.fillText('TOTAL BHD', xTot + colTotW - 10, y + 22);
          ctx.textAlign = 'left';
        }
        y += thH;

        (purchase.items || []).forEach((item, idx) => {
          ctx.font = '700 12px Inter, system-ui, sans-serif';
          const nameLines = wrapCanvasMultilineText(ctx, item.name || item.productName || 'Item', colDescW - 20);
          const hasImei = Boolean(item.imeis && item.imeis.length > 0);
          const imeiLines = hasImei
            ? wrapCanvasMultilineText(ctx, `IMEIs: ${item.imeis!.join(', ')}`, colDescW - 24)
            : [];
          const rowH = Math.max(36, 16 + nameLines.length * 16 + (imeiLines.length > 0 ? imeiLines.length * 14 + 6 : 0));

          if (!dryRun) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(padX, y, contentW, rowH);
            ctx.strokeStyle = '#e2e8f0';
            ctx.strokeRect(padX, y, contentW, rowH);

            ctx.fillStyle = '#94a3b8';
            ctx.font = '500 12px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(String(idx + 1), xNum + colNumW / 2, y + 21);

            ctx.textAlign = 'left';
            ctx.fillStyle = '#0f172a';
            ctx.font = '700 12px Inter, system-ui, sans-serif';
            let iy = y + 20;
            nameLines.forEach((ln) => {
              ctx.fillText(ln, xDesc + 10, iy);
              iy += 16;
            });
            if (imeiLines.length > 0) {
              ctx.font = '600 10px monospace';
              ctx.fillStyle = '#6b21a8';
              imeiLines.forEach((ln) => {
                ctx.fillText(ln, xDesc + 10, iy);
                iy += 14;
              });
            }

            ctx.fillStyle = '#475569';
            ctx.font = '500 11px Inter, system-ui, sans-serif';
            ctx.fillText(String(item.category || '').slice(0, 14), xCat + 8, y + 21);

            ctx.fillStyle = '#0f172a';
            ctx.font = '700 12px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(String(item.quantity), xQty + colQtyW / 2, y + 21);

            ctx.textAlign = 'right';
            ctx.font = '400 12px monospace';
            ctx.fillText(formatBHD(item.costPrice), xRate + colRateW - 10, y + 21);

            ctx.font = '700 12px monospace';
            ctx.fillText(formatBHD(item.total), xTot + colTotW - 10, y + 21);
            ctx.textAlign = 'left';
          }
          y += rowH;
        });

        y += 14;
        const poWordsStr = `${formatBHD(purchase.grandTotal)} — ${formatAmountInWords(purchase.grandTotal, settings?.currency)}`;
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        const poWordsLines = wrapCanvasMultilineText(ctx, poWordsStr, cardW - 44);
        const poWordsBoxH = 26 + poWordsLines.length * 15;
        const poTotalsH = 196 + poWordsBoxH;
        if (!dryRun) {
          if (purchase.notes) {
            const pNotes = wrapCanvasMultilineText(ctx, purchase.notes, cardW - 28);
            ctx.fillStyle = '#f8fafc';
            ctx.strokeStyle = '#e2e8f0';
            drawRoundedRectPath(ctx, padX, y, cardW, Math.min(poTotalsH, 50 + pNotes.length * 16), 12);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#0f172a';
            ctx.font = '700 11.5px Inter, system-ui, sans-serif';
            ctx.fillText('Purchase Voucher Notes:', padX + 14, y + 22);
            ctx.fillStyle = '#475569';
            ctx.font = '400 11px Inter, system-ui, sans-serif';
            pNotes.slice(0, 6).forEach((ln, idx) => {
              ctx.fillText(ln, padX + 14, y + 40 + idx * 16);
            });
          }

          ctx.fillStyle = theme.cardBgHex;
          ctx.strokeStyle = theme.cardBorderHex;
          drawRoundedRectPath(ctx, rightCardX, y, cardW, poTotalsH, 12);
          ctx.fill();
          ctx.stroke();

          let py = y + 24;
          const drawPoRow = (lbl: string, val: string, bold = false, valHex = '#0f172a') => {
            ctx.fillStyle = bold ? '#0f172a' : '#475569';
            ctx.font = `${bold ? '800 14px' : '500 12px'} Inter, system-ui, sans-serif`;
            ctx.fillText(lbl, rightCardX + 14, py);
            ctx.fillStyle = valHex;
            ctx.font = `${bold ? '800 15px' : '600 12px'} monospace`;
            ctx.textAlign = 'right';
            ctx.fillText(val, rightCardX + cardW - 14, py);
            ctx.textAlign = 'left';
            py += 22;
          };

          drawPoRow('Subtotal Excl. Tax:', formatBHD(purchase.subtotal));
          drawPoRow('VAT Amount:', formatBHD(purchase.taxAmount));

          ctx.strokeStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.moveTo(rightCardX + 14, py - 10);
          ctx.lineTo(rightCardX + cardW - 14, py - 10);
          ctx.stroke();

          drawPoRow('Grand Total', formatBHD(purchase.grandTotal), true, theme.primaryHex);

          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#e2e8f0';
          drawRoundedRectPath(ctx, rightCardX + 14, py - 4, cardW - 28, poWordsBoxH, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#64748b';
          ctx.font = '700 9.5px Inter, system-ui, sans-serif';
          ctx.fillText('TOTAL AMOUNT IN WORDS:', rightCardX + 22, py + 10);
          ctx.fillStyle = '#334155';
          ctx.font = '600 11px Inter, system-ui, sans-serif';
          poWordsLines.forEach((ln, idx) => {
            ctx.fillText(ln, rightCardX + 22, py + 26 + idx * 15);
          });
          py += poWordsBoxH + 14;

          drawPoRow('Payment Method:', paymentInfo.label);
          drawPoRow('Paid Amount:', formatBHD(purchase.paidAmount), false, '#047857');
          drawPoRow('Balance Due:', formatBHD(purchase.dueAmount), true, purchase.dueAmount > 0 ? '#b45309' : '#047857');
        }
        y += poTotalsH + 16;
      } else if (isReminder && reminderStatement) {
        const pendingRows = Array.isArray(reminderStatement.pendingInvoices)
          ? reminderStatement.pendingInvoices
          : [];

        if (pendingRows.length > 0) {
          const colNumW = Math.round(contentW * 0.06);
          const colInvW = Math.round(contentW * 0.28);
          const colDateW = Math.round(contentW * 0.18);
          const colTotW = Math.round(contentW * 0.16);
          const colPaidW = Math.round(contentW * 0.16);
          const colDueW = contentW - colNumW - colInvW - colDateW - colTotW - colPaidW;

          const xNum = padX;
          const xInv = xNum + colNumW;
          const xDate = xInv + colInvW;
          const xTot = xDate + colDateW;
          const xPaid = xTot + colTotW;
          const xDue = xPaid + colPaidW;

          const thH = 36;
          if (!dryRun) {
            ctx.fillStyle = theme.tableHeaderBgHex;
            ctx.strokeStyle = theme.tableHeaderBorderHex;
            ctx.fillRect(padX, y, contentW, thH);
            ctx.strokeRect(padX, y, contentW, thH);

            ctx.fillStyle = theme.tableHeaderTextHex;
            ctx.font = '700 11px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('#', xNum + colNumW / 2, y + 22);
            ctx.textAlign = 'left';
            ctx.fillText('INVOICE REFERENCE', xInv + 10, y + 22);
            ctx.fillText('DATE', xDate + 10, y + 22);
            ctx.textAlign = 'right';
            ctx.fillText('TOTAL BHD', xTot + colTotW - 10, y + 22);
            ctx.fillText('PAID BHD', xPaid + colPaidW - 10, y + 22);
            ctx.fillText('BALANCE DUE', xDue + colDueW - 10, y + 22);
            ctx.textAlign = 'left';
          }
          y += thH;

          pendingRows.slice(0, 12).forEach((inv, idx) => {
            const rowH = 34;
            if (!dryRun) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(padX, y, contentW, rowH);
              ctx.strokeStyle = '#e2e8f0';
              ctx.strokeRect(padX, y, contentW, rowH);

              ctx.fillStyle = '#94a3b8';
              ctx.font = '500 11.5px monospace';
              ctx.textAlign = 'center';
              ctx.fillText(String(idx + 1), xNum + colNumW / 2, y + 21);

              ctx.textAlign = 'left';
              ctx.fillStyle = '#0f172a';
              ctx.font = '700 12px monospace';
              ctx.fillText(inv.invoiceNumber, xInv + 10, y + 21);
              ctx.fillStyle = '#475569';
              ctx.font = '500 11.5px monospace';
              ctx.fillText(inv.date, xDate + 10, y + 21);

              ctx.textAlign = 'right';
              ctx.fillStyle = '#334155';
              ctx.fillText(formatBHD(inv.total), xTot + colTotW - 10, y + 21);
              ctx.fillStyle = '#047857';
              ctx.fillText(formatBHD(inv.paid), xPaid + colPaidW - 10, y + 21);
              ctx.fillStyle = inv.due > 0.0001 ? '#b45309' : '#047857';
              ctx.font = '700 12px monospace';
              ctx.fillText(formatBHD(inv.due), xDue + colDueW - 10, y + 21);
              ctx.textAlign = 'left';
            }
            y += rowH;
          });
          y += 14;
        }

        // Personalized Reminder Notice Card + Balance Summary Card
        ctx.font = '400 12px Inter, system-ui, sans-serif';
        const remMsgLines = wrapCanvasMultilineText(
          ctx,
          reminderStatement.messageText || `Reminder for ${customerName}`,
          cardW - 28
        );
        const remLeftH = Math.max(120, 44 + remMsgLines.length * 17);

        const dueVal = Math.max(0, Number(reminderStatement.outstandingDue) || 0);
        const remWordsStr = `${formatBHD(dueVal)} — ${formatAmountInWords(dueVal, settings?.currency)}`;
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        const remWordsLines = wrapCanvasMultilineText(ctx, remWordsStr, cardW - 44);
        const remRightH = Math.max(remLeftH, 108 + remWordsLines.length * 15);

        if (!dryRun) {
          ctx.fillStyle = '#eff6ff';
          ctx.strokeStyle = '#bfdbfe';
          drawRoundedRectPath(ctx, padX, y, cardW, remRightH, 12);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#1e3a8a';
          ctx.font = '700 11px Inter, system-ui, sans-serif';
          ctx.fillText('OFFICIAL CUSTOMER MESSAGE / إشعار العميل', padX + 14, y + 22);
          ctx.fillStyle = '#172554';
          ctx.font = '400 11.5px Inter, system-ui, sans-serif';
          remMsgLines.forEach((ln, idx) => {
            ctx.fillText(ln, padX + 14, y + 44 + idx * 17);
          });

          ctx.fillStyle = theme.cardBgHex;
          ctx.strokeStyle = theme.cardBorderHex;
          drawRoundedRectPath(ctx, rightCardX, y, cardW, remRightH, 12);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#475569';
          ctx.font = '700 11px Inter, system-ui, sans-serif';
          ctx.fillText('TOTAL OUTSTANDING BALANCE', rightCardX + 14, y + 24);
          ctx.fillStyle = dueVal > 0.0001 ? '#b45309' : '#047857';
          ctx.font = '900 22px monospace';
          ctx.fillText(`${formatBHD(dueVal)} ${settings?.currency || 'BHD'}`, rightCardX + 14, y + 54);

          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#e2e8f0';
          drawRoundedRectPath(ctx, rightCardX + 14, y + 68, cardW - 28, 28 + remWordsLines.length * 15, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#64748b';
          ctx.font = '700 9.5px Inter, system-ui, sans-serif';
          ctx.fillText('BALANCE IN WORDS:', rightCardX + 22, y + 83);
          ctx.fillStyle = '#334155';
          ctx.font = '600 11px Inter, system-ui, sans-serif';
          remWordsLines.forEach((ln, idx) => {
            ctx.fillText(ln, rightCardX + 22, y + 99 + idx * 15);
          });
        }
        y += remRightH + 16;
      }

      // --- 5. TERMS & EXCHANGE CONDITIONS (FOOTER / RETURN POLICY) ---
      if (shopFooterText) {
        ctx.font = '400 11px Inter, system-ui, sans-serif';
        const footerLines = wrapCanvasMultilineText(ctx, shopFooterText, contentW);
        if (footerLines.length > 0) {
          if (!dryRun) {
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(padX, y);
            ctx.lineTo(padX + contentW, y);
            ctx.stroke();

            ctx.fillStyle = '#334155';
            ctx.font = '700 11px Inter, system-ui, sans-serif';
            ctx.fillText(
              isSale
                ? 'TERMS & EXCHANGE CONDITIONS / الشروط وسياسة الاستبدال'
                : isPurchase
                ? 'PURCHASE VOUCHER NOTES & TERMS / شروط المشتريات'
                : isReminder
                ? 'REMINDER & PAYMENT NOTICE / ملاحظات الدفع'
                : 'REPAIR TERMS & CONDITIONS / شروط الصيانة',
              padX,
              y + 18
            );

            ctx.fillStyle = '#64748b';
            ctx.font = '400 11px Inter, system-ui, sans-serif';
            footerLines.forEach((line, idx) => {
              ctx.fillText(line, padX, y + 36 + idx * 16);
            });
          }
          y += 28 + footerLines.length * 16 + 10;
        }
      }

      // --- 6. INVOICE TERMS & CONDITIONS ---
      if (invoiceTermsText) {
        ctx.font = '400 11px Inter, system-ui, sans-serif';
        const customTermsLines = wrapCanvasMultilineText(ctx, invoiceTermsText, contentW);
        if (customTermsLines.length > 0) {
          if (!dryRun) {
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(padX, y);
            ctx.lineTo(padX + contentW, y);
            ctx.stroke();

            ctx.fillStyle = '#334155';
            ctx.font = '700 11px Inter, system-ui, sans-serif';
            ctx.fillText(
              isSale
                ? 'INVOICE TERMS & CONDITIONS / الشروط والأحكام'
                : 'TERMS & CONDITIONS / الشروط والأحكام',
              padX,
              y + 18
            );

            ctx.fillStyle = '#64748b';
            ctx.font = '400 11px Inter, system-ui, sans-serif';
            customTermsLines.forEach((line, idx) => {
              ctx.fillText(line, padX, y + 36 + idx * 16);
            });
          }
          y += 28 + customTermsLines.length * 16 + 10;
        }
      }

      // --- 7. CENTERED THANK-YOU BANNER ---
      y += 4;
      const bannerH = 48;
      if (!dryRun) {
        ctx.fillStyle = theme.thankYouBgHex;
        ctx.strokeStyle = theme.thankYouBorderHex;
        ctx.lineWidth = 1;
        drawRoundedRectPath(ctx, padX, y, contentW, bannerH, 12);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = theme.thankYouTextHex;
        ctx.font = '700 13.5px Inter, system-ui, sans-serif';
        ctx.fillText(
          isSale || isReminder
            ? `Thank you for choosing ${shopName}!`
            : isPurchase
            ? `Official Purchase Voucher — ${shopName}`
            : `Thank you for trusting ${shopName} Repair Workshop!`,
          width / 2,
          y + 20
        );
        ctx.fillStyle = '#475569';
        ctx.font = '500 11.5px Inter, system-ui, sans-serif';
        ctx.fillText(
          isSale || isReminder
            ? 'شكراً لتسوقكم معنا ويسعدنا دائماً تقديم أفضل الخدمات لكم'
            : isPurchase
            ? 'سند استلام ومشتريات معتمد من النظام'
            : 'نسعد بخدمتكم دائماً في مركز الصيانة المعتمد',
          width / 2,
          y + 38
        );
        ctx.textAlign = 'left';
      }
      y += bannerH + 16;

      // --- 8. SIGNATURES & STAMP BLOCK ---
      if (!dryRun) {
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, y);
        ctx.lineTo(padX + contentW, y);
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 10.5px Inter, system-ui, sans-serif';
        ctx.fillText(
          isSale || isReminder
            ? 'AUTHORIZED SIGNATORY & STAMP / ختم وتوقيع المحل'
            : isPurchase
            ? 'RECEIVED BY / STOREKEEPER'
            : 'AUTHORIZED WORKSHOP SIGNATORY',
          padX,
          y + 18
        );
        ctx.textAlign = 'right';
        ctx.fillText(
          isSale || isReminder
            ? 'CUSTOMER ACCEPTANCE SIGNATURE / توقيع المستلم'
            : isPurchase
            ? 'SUPPLIER REPRESENTATIVE'
            : 'CUSTOMER SIGNATURE',
          padX + contentW,
          y + 18
        );
        ctx.textAlign = 'left';

        const sigLineY = y + 48;
        ctx.strokeStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.moveTo(padX, sigLineY);
        ctx.lineTo(padX + 380, sigLineY);
        ctx.moveTo(padX + contentW - 380, sigLineY);
        ctx.lineTo(padX + contentW, sigLineY);
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.font = '400 11px Inter, system-ui, sans-serif';
        ctx.fillText(shopName, padX, sigLineY + 16);
        if ((isSale || repairTicket) && staffName) {
          ctx.fillStyle = '#64748b';
          ctx.font = '400 11px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(`${repairTicket ? 'Technician' : 'Staff / Salesman'}: ${staffName}`, padX + 380, sigLineY + 16);
        }
        ctx.fillStyle = '#475569';
        ctx.font = '400 11px Inter, system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(customerName, padX + contentW, sigLineY + 16);
        ctx.textAlign = 'left';
      }

      return y + 84;
    };

    // Pass 1: Measure exact height
    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = width;
    measureCanvas.height = 100;
    const measureCtx = measureCanvas.getContext('2d');
    if (!measureCtx) return null;
    const exactHeight = Math.max(520, Math.ceil(renderInvoiceToCanvas(measureCtx, true)));

    // Pass 2: Render crisp 2x resolution PNG
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = exactHeight * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, exactHeight);
    renderInvoiceToCanvas(ctx, false);

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/png', 0.95);
    });
  } catch (err) {
    console.warn('Invoice image generation fallback skipped:', err);
    return null;
  }
}

/**
 * Sends the generated Invoice PDF & caption directly via Official Meta WhatsApp Business Cloud API
 * when one-time authorization credentials are configured in Settings (Requirements 8, 9, 10).
 */
export async function sendInvoiceViaOfficialCloudApi(params: {
  phoneNumberId: string;
  accessToken: string;
  recipientDigits: string;
  pdfBlob: Blob;
  pdfFilename: string;
  captionMessage: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const { phoneNumberId, accessToken, recipientDigits, pdfBlob, pdfFilename, captionMessage } =
    params;

  try {
    // Step 1: Upload PDF document to Official WhatsApp Cloud Media endpoint
    const formData = new FormData();
    formData.append('messaging_product', 'whatsapp');
    formData.append('file', pdfBlob, pdfFilename);
    formData.append('type', 'application/pdf');

    const mediaRes = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId.trim())}/media`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken.trim()}`,
        },
        body: formData,
      }
    );

    if (!mediaRes.ok) {
      const errBody = await mediaRes.json().catch(() => ({}));
      return {
        success: false,
        error:
          errBody?.error?.message ||
          `WhatsApp Cloud API media upload failed (HTTP ${mediaRes.status})`,
      };
    }

    const mediaData = await mediaRes.json();
    const mediaId = mediaData?.id;
    if (!mediaId) {
      return {
        success: false,
        error: 'WhatsApp Cloud API did not return a valid media_id.',
      };
    }

    // Step 2: Send the Document Message with the uploaded PDF media_id and invoice message caption
    const msgRes = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId.trim())}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: recipientDigits,
          type: 'document',
          preview_url: true,
          document: {
            id: mediaId,
            filename: pdfFilename,
            caption: captionMessage.slice(0, 1024),
          },
        }),
      }
    );

    if (!msgRes.ok) {
      const errBody = await msgRes.json().catch(() => ({}));
      return {
        success: false,
        error:
          errBody?.error?.message ||
          `WhatsApp Cloud API message send failed (HTTP ${msgRes.status})`,
      };
    }

    const msgData = await msgRes.json();
    const messageId = msgData?.messages?.[0]?.id || `wamid.${Date.now()}`;

    // If captionMessage contains URLs (e.g. Instagram / Location links), also dispatch a link-preview enabled text payload if needed
    if (/https?:\/\/\S+/i.test(captionMessage)) {
      await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId.trim())}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken.trim()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: recipientDigits,
            type: 'text',
            preview_url: true,
            text: {
              preview_url: true,
              body: captionMessage,
            },
          }),
        }
      ).catch(() => {});
    }

    return {
      success: true,
      messageId,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error while connecting to Official WhatsApp Cloud API.',
    };
  }
}

export function getLastWhatsAppDispatchLog(): WhatsAppDispatchRecord | null {
  try {
    const raw = sessionStorage.getItem(LAST_DISPATCH_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WhatsAppDispatchRecord;
  } catch {
    return null;
  }
}

function saveWhatsAppDispatchLog(record: WhatsAppDispatchRecord) {
  try {
    sessionStorage.setItem(LAST_DISPATCH_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * One-Click Vyapar-Style Invoice WhatsApp Send Workflow (Requirements 1 - 19):
 * - Uses saved customer phone number automatically (or +973 34586629 when isTestToShop is true).
 * - If no phone number is saved, returns status: 'missing_phone' with a clear message instead of failing.
 * - Generates the existing Invoice PDF and a clear Invoice PNG Image.
 * - If Official WhatsApp Business Cloud API is authorized, sends PDF + message directly in 1 click.
 * - Otherwise executes the closest 1-click desktop/web workflow: prepares/downloads the PDF,
 *   copies the clear invoice image to clipboard for 1-keystroke paste, and opens the exact
 *   customer WhatsApp chat with the message pre-filled.
 */
export async function executeOneClickWhatsAppSend(params: {
  sale?: Sale | null;
  purchase?: PurchaseOrder | null;
  repairTicket?: RepairTicket | null;
  reminderStatement?: ReminderStatementImagePayload | null;
  settings: StoreSettings;
  customerInfo?: Customer | null;
  supplierInfo?: Supplier | null;
  customersList?: Customer[];
  suppliersList?: Supplier[];
  salesList?: Sale[];
  salesmenList?: Salesman[];
  format?: 'a4' | 'thermal';
  thermalRollWidth?: '80mm' | '58mm';
  invoiceDateTime: { date: string; time: string; full: string };
  paymentInfo: { label: string; short: string; arabic: string };
  overridePhone?: string;
  customCaption?: string;
  isTestToShop?: boolean;
  shopId?: string;
  silentBackgroundOnly?: boolean;
  requireBackendSend?: boolean;
  featureAccess?: WhatsAppFeatureAccessFlags;
}): Promise<{
  status: 'sent' | 'missing_phone' | 'error' | 'skipped_offline_qr';
  record?: WhatsAppDispatchRecord;
  pdfBlob?: Blob | null;
  imageBlob?: Blob | null;
  errorMessage?: string;
}> {
  const {
    sale,
    purchase,
    repairTicket,
    reminderStatement,
    settings,
    customerInfo,
    supplierInfo,
    customersList,
    suppliersList,
    salesList,
    salesmenList,
    format = 'a4',
    thermalRollWidth = '80mm',
    invoiceDateTime,
    paymentInfo,
    overridePhone,
    customCaption,
    isTestToShop = false,
    shopId,
    silentBackgroundOnly = false,
    requireBackendSend = false,
    featureAccess,
  } = params;

  const resolvedShopId =
    shopId || sale?.shopId || purchase?.shopId || repairTicket?.shopId || 'branch_1';

  const checkAccess = (
    overrideFlag: boolean | undefined,
    featureKey: string
  ): boolean => {
    if (overrideFlag !== undefined) return overrideFlag;
    if (typeof storage?.hasFeatureAccess === 'function') {
      return storage.hasFeatureAccess(featureKey, resolvedShopId);
    }
    return true;
  };

  const allowSendInvoice = checkAccess(featureAccess?.allowSendInvoice, 'whatsapp.send_invoice');
  const allowNormalText = checkAccess(featureAccess?.allowNormalText, 'whatsapp.normal_text');
  const allowCtrlVPng = checkAccess(featureAccess?.allowCtrlVPng, 'whatsapp.ctrl_v_png');
  const allowPdfImageAttachment = checkAccess(
    featureAccess?.allowPdfImageAttachment,
    'whatsapp.pdf_image_attachment'
  );
  const allowCustomTemplates = checkAccess(
    featureAccess?.allowCustomTemplates,
    'whatsapp.custom_templates'
  );
  const allowCloudApi = checkAccess(featureAccess?.allowCloudApi, 'special.whatsapp_cloud_api');
  const allowAutoBackendWhatsApp = checkAccess(
    featureAccess?.allowAutoBackendWhatsApp,
    'special.auto_backend_whatsapp'
  );

  if (!allowSendInvoice) {
    return {
      status: 'error',
      errorMessage:
        'WhatsApp Invoice Sending is disabled on this shop\'s subscription plan or feature overrides.',
    };
  }

  if (requireBackendSend && !allowAutoBackendWhatsApp) {
    return {
      status: 'error',
      errorMessage:
        'Auto Backend WhatsApp Message is locked on this shop plan (Gold/Platinum or Custom Override required).',
    };
  }

  const isSale = !!sale;
  const isPurchase = !!purchase;
  const isReminder = !sale && !purchase && !repairTicket && !!reminderStatement;
  const docNumber =
    (isSale
      ? sale?.invoiceNumber
      : isPurchase
      ? purchase?.supplierInvoiceNo || purchase?.purchaseNumber
      : repairTicket
      ? repairTicket.ticketNumber
      : reminderStatement?.docNumber) || 'INV-000';
  const customerName =
    (isSale
      ? sale?.customerName
      : isPurchase
      ? purchase?.supplierName || supplierInfo?.companyName || 'Valued Supplier'
      : repairTicket
      ? repairTicket.customerName
      : reminderStatement?.customerName || customerInfo?.name) || 'Walk-in Customer';

  const resolvedSupplierObj =
    supplierInfo ||
    (isPurchase && suppliersList
      ? suppliersList.find(
          (s) =>
            (purchase?.supplierId && s.id === purchase.supplierId) ||
            (purchase?.supplierName &&
              ((s.companyName || '').trim().toLowerCase() === purchase.supplierName.trim().toLowerCase() ||
                (s.name || '').trim().toLowerCase() === purchase.supplierName.trim().toLowerCase()))
        ) || null
      : null);

  // Requirements 14 & 15: When testing, strictly send ONLY to the saved WhatsApp Test Number in Settings.
  // Requirement 1 & 17: For normal invoices, use the customer's or supplier's own saved WhatsApp number automatically.
  const savedShopTestPhone = (settings?.whatsappBusinessPhone ?? '').trim();
  const targetRawPhone = isTestToShop
    ? savedShopTestPhone
    : overridePhone !== undefined
    ? overridePhone
    : isPurchase
    ? resolveSupplierWhatsAppPhone(purchase, resolvedSupplierObj, suppliersList)
    : isReminder
    ? reminderStatement?.customerPhone || customerInfo?.phone || ''
    : resolveCustomerWhatsAppPhone(sale, repairTicket, customerInfo, customersList);

  const normalized = normalizeWhatsAppNumber(targetRawPhone);

  // Requirement 18: If a customer/supplier has no WhatsApp/phone number, show a clear message instead of failing
  if (!normalized.isValid) {
    return {
      status: 'missing_phone',
      errorMessage: isTestToShop
        ? 'No WhatsApp Test Number is saved in Settings. Please save a WhatsApp Test Number first.'
        : normalized.errorMessage ||
          `No valid WhatsApp/phone number is saved for ${customerName}. Please enter a WhatsApp number to send this document.`,
    };
  }

  // Requirements 20, 21, 22: Automatically generate/download the A4 invoice PDF when WhatsApp invoice is sent
  const pdfFilename = `${isSale ? 'Invoice' : isPurchase ? 'Purchase' : isReminder ? 'Statement' : 'Repair'}_${docNumber}_A4.pdf`.replace(
    /[\s/\\:]+/g,
    '_'
  );

  // Build exact WhatsApp invoice message (or use customCaption when provided by Reminder Hub)
  const resolvedCustomCaption = customCaption !== undefined ? customCaption.trim() : '';
  const whatsappMessage = resolvedCustomCaption
    ? allowNormalText
      ? resolvedCustomCaption
      : ''
    : buildWhatsAppInvoiceMessage({
        sale,
        purchase,
        repairTicket,
        settings,
        customerInfo,
        salesmenList,
        invoiceDateTime,
        paymentInfo,
        pdfFilename,
        shopId: resolvedShopId,
        featureAccess: {
          allowNormalText,
          allowCustomTemplates,
        },
      });

  const cleanMessage = (whatsappMessage || '').trim();

  // Prepare A4 PDF attachment (when whatsapp.pdf_image_attachment or Cloud API is permitted)
  let pdfBlob: Blob | null = null;
  if (!isReminder && (allowPdfImageAttachment || (allowCloudApi && settings.whatsappApiEnabled))) {
    try {
      if (isPurchase && purchase) {
        pdfBlob = await generatePurchasePdfBlob({
          purchase,
          settings,
          supplier: resolvedSupplierObj,
          format: 'a4',
          thermalRollWidth,
        });
      } else {
        pdfBlob = await generateInvoicePdfBlob({
          sale,
          repairTicket,
          settings,
          customerInfo,
          customers: customersList,
          sales: salesList,
          salesmen: salesmenList,
          format: 'a4',
          thermalRollWidth,
          invoiceDateTime,
          paymentInfo,
        });
      }
    } catch (err) {
      console.error('Failed to generate A4 PDF for WhatsApp:', err);
    }
  }

  const engineReachable = await ensureDesktopEngineReachable();

  // Prepare clear PNG Image for Desktop QR Silent Send, Ctrl+V clipboard, or attachment preview
  const shouldGeneratePng =
    allowCtrlVPng ||
    allowPdfImageAttachment ||
    (engineReachable && allowAutoBackendWhatsApp) ||
    silentBackgroundOnly ||
    requireBackendSend;
  const imageBlob = shouldGeneratePng
    ? await generateInvoiceImageBlob({
        sale,
        purchase,
        repairTicket,
        reminderStatement,
        settings,
        customerInfo,
        supplierInfo: resolvedSupplierObj,
        customersList,
        suppliersList,
        salesList,
        salesmenList,
        invoiceDateTime,
        paymentInfo,
      })
    : null;

  const whatsappUrl = normalized.normalizedPhone
    ? cleanMessage
      ? `whatsapp://send?phone=${normalized.normalizedPhone}&text=${encodeURIComponent(cleanMessage)}`
      : `whatsapp://send?phone=${normalized.normalizedPhone}`
    : '';

  let desktopBackendError = '';

  // PC Desktop Engine (Electron IPC or Local Engine http://127.0.0.1:3877): send PNG + caption silently in background!
  if (engineReachable && allowAutoBackendWhatsApp) {
    if (!imageBlob) {
      desktopBackendError = 'Failed to render invoice PNG image for WhatsApp dispatch.';
    } else {
      try {
        const desktopWaStatus = await getDesktopWhatsAppStatus(resolvedShopId);
        if (
          desktopWaStatus?.connected ||
          desktopWaStatus?.state === 'connecting' ||
          desktopWaStatus?.hasSavedSession
        ) {
          const pngBase64 = await blobToBase64DataUrl(imageBlob);
          const desktopRes = await sendDesktopWhatsAppPng({
            shopId: resolvedShopId,
            recipientDigits: normalized.normalizedPhone,
            pngBase64,
            caption: cleanMessage,
          });
          if (desktopRes.success) {
            const record: WhatsAppDispatchRecord = {
              id: `wa_${Date.now()}`,
              timestamp: getCurrentTime12h(true),
              docNumber,
              customerName: isTestToShop ? `Shop Test (${customerName})` : customerName,
              recipientDisplay: normalized.displayPhone,
              recipientDigits: normalized.normalizedPhone,
              isTestToShop,
              deliveryMode: 'desktop_qr_silent',
              pdfFilename,
              pdfSizeBytes: pdfBlob?.size || imageBlob.size,
              imagePrepared: true,
              imageCopiedToClipboard: false,
              messagePreview: cleanMessage || '(WhatsApp Text Muted — PNG Photo Only)',
              whatsappUrl,
              cloudApiMessageId: desktopRes.messageId,
            };
            saveWhatsAppDispatchLog(record);
            return {
              status: 'sent',
              record,
              pdfBlob,
              imageBlob,
            };
          }
          desktopBackendError =
            desktopRes.error || 'Desktop WhatsApp background send failed.';
        } else {
          desktopBackendError =
            'WhatsApp QR is not connected. Open Settings → WhatsApp Settings and scan the QR code first.';
        }
      } catch (desktopWaErr: any) {
        desktopBackendError =
          desktopWaErr?.message || 'Desktop QR silent WhatsApp send failed.';
        console.warn('Desktop QR silent WhatsApp send skipped:', desktopWaErr);
      }
    }
  }

  // Check if Official Meta WhatsApp Business Cloud API direct-send is authorized & enabled
  if (
    allowCloudApi &&
    settings.whatsappApiEnabled &&
    settings.whatsappPhoneNumberId?.trim() &&
    settings.whatsappAccessToken?.trim() &&
    pdfBlob
  ) {
    const cloudRes = await sendInvoiceViaOfficialCloudApi({
      phoneNumberId: settings.whatsappPhoneNumberId,
      accessToken: settings.whatsappAccessToken,
      recipientDigits: normalized.normalizedPhone,
      pdfBlob,
      pdfFilename,
      captionMessage: cleanMessage,
    });

    if (cloudRes.success) {
      const record: WhatsAppDispatchRecord = {
        id: `wa_${Date.now()}`,
        timestamp: getCurrentTime12h(true),
        docNumber,
        customerName: isTestToShop ? `Shop Test (${customerName})` : customerName,
        recipientDisplay: normalized.displayPhone,
        recipientDigits: normalized.normalizedPhone,
        isTestToShop,
        deliveryMode: 'cloud_api_direct',
        pdfFilename,
        pdfSizeBytes: pdfBlob.size,
        imagePrepared: Boolean(imageBlob),
        imageCopiedToClipboard: false,
        messagePreview: cleanMessage || '(WhatsApp Invoice Text Message Disabled — PNG Photo Only)',
        whatsappUrl,
        cloudApiMessageId: cloudRes.messageId,
      };
      saveWhatsAppDispatchLog(record);
      return {
        status: 'sent',
        record,
        pdfBlob,
        imageBlob,
      };
    }
  }

  // When called purely for silent background Ctrl+P auto-send, never hijack focus with whatsapp://
  if (silentBackgroundOnly) {
    return {
      status: 'skipped_offline_qr',
      pdfBlob,
      imageBlob,
      errorMessage: !allowAutoBackendWhatsApp
        ? 'Auto Backend WhatsApp Message is locked on this shop plan.'
        : desktopBackendError || 'WhatsApp QR Linked Device is not connected on this Desktop PC.',
    };
  }

  // When explicitly clicking Quick Sent on PC (or whenever Desktop Engine is active), never fall back to Ctrl+V + whatsapp://
  const isMobileBrowser =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  if (requireBackendSend && (engineReachable || !isMobileBrowser || isDesktopApp())) {
    return {
      status: 'error',
      pdfBlob,
      imageBlob,
      errorMessage:
        desktopBackendError ||
        'Electron Local Engine (http://127.0.0.1:3877) / WhatsApp QR is not connected. Open QUICK BILL Desktop App and link QR in Settings → WhatsApp Settings.',
    };
  }

  // Copy clear Invoice PNG image to system clipboard ONLY when whatsapp.ctrl_v_png is enabled (manual fallback mode)
  let imageCopiedToClipboard = false;
  if (
    allowCtrlVPng &&
    imageBlob &&
    settings.whatsappCopyImageToClipboard !== false &&
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'image/png': imageBlob,
        }),
      ]);
      imageCopiedToClipboard = true;
    } catch {
      // Clipboard image write may require user gesture or HTTPS permission; fallback gracefully
    }
  }

  // Auto-download A4 PDF only if attachment permission is enabled (normal WhatsApp chat link still opens!)
  if (allowPdfImageAttachment && pdfBlob && settings.whatsappAutoDownloadPdf !== false) {
    downloadPdfBlob(pdfBlob, pdfFilename);
  }

  openExternalUrlSafely(whatsappUrl);

  const record: WhatsAppDispatchRecord = {
    id: `wa_${Date.now()}`,
    timestamp: getCurrentTime12h(true),
    docNumber,
    customerName: isTestToShop ? `Shop Test (${customerName})` : customerName,
    recipientDisplay: normalized.displayPhone,
    recipientDigits: normalized.normalizedPhone,
    isTestToShop,
    deliveryMode: 'one_click_chat_with_pdf',
    pdfFilename,
    pdfSizeBytes: pdfBlob?.size || 0,
    imagePrepared: Boolean(imageBlob),
    imageCopiedToClipboard,
    messagePreview: cleanMessage || '(WhatsApp Invoice Text Message Disabled — PNG Photo Only)',
    whatsappUrl,
  };

  saveWhatsAppDispatchLog(record);

  return {
    status: 'sent',
    record,
    pdfBlob,
    imageBlob,
  };
}

/**
 * Generates a high-contrast PNG snapshot of the Period Invoice List Report + Credit Notes deduction
 * for fallback dispatch on older Desktop Engine builds that only expose `/whatsapp/send-png`.
 */
export async function generateInvoiceListReportImageBlob(params: {
  settings: StoreSettings;
  periodLabel: string;
  sales: Sale[];
  creditNotes?: CreditNote[];
  summary: {
    totalInvoices: number;
    grossSalesBeforeCredits?: number;
    creditNotesAmount?: number;
    totalSales: number;
    totalPaid: number;
    totalDue: number;
    totalCOGS?: number;
    grossProfit?: number;
  };
  canViewProfitAndCost?: boolean;
}): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const {
    settings,
    periodLabel,
    sales,
    creditNotes = [],
    summary,
    canViewProfitAndCost = false,
  } = params;

  const shopName = (settings?.shopName || settings?.storeName || 'QUICK BILL').trim();
  const shopPhone = (settings?.phone || '').trim();
  const shopCr = (settings?.crNumber || '').trim();
  const logoImg = await loadSavedShopLogoImage(settings?.logoUrl || settings?.logo);

  const validSales = (sales || []).filter((s) => s.status !== 'refunded');
  const grossSales =
    typeof summary.grossSalesBeforeCredits === 'number'
      ? summary.grossSalesBeforeCredits
      : validSales.reduce((acc, s) => acc + getSaleRevenue(s), 0);
  const creditNotesTotal =
    typeof summary.creditNotesAmount === 'number'
      ? summary.creditNotesAmount
      : (creditNotes || []).reduce((acc, cn) => acc + (Number(cn.amount) || 0), 0);
  const netSales = Math.max(0, grossSales - creditNotesTotal);

  const shownSales = (sales || []).slice(0, 18);
  const extraSalesCount = Math.max(0, (sales || []).length - shownSales.length);
  const shownCredits = (creditNotes || []).slice(0, 12);
  const extraCreditsCount = Math.max(0, (creditNotes || []).length - shownCredits.length);

  const W = 960;
  const padX = 36;
  const contentW = W - padX * 2;
  const headerH = 112;
  const summaryH = 104;
  const salesHeaderH = 56;
  const salesRowsH = Math.max(1, shownSales.length) * 32 + (extraSalesCount > 0 ? 28 : 0);
  const creditsBlockH =
    shownCredits.length > 0
      ? 62 + shownCredits.length * 32 + (extraCreditsCount > 0 ? 28 : 0) + 56
      : 54;
  const footerH = 48;
  const H = Math.min(2050, headerH + summaryH + salesHeaderH + salesRowsH + creditsBlockH + footerH + 40);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Header band
  let y = 26;
  let titleX = padX;
  if (logoImg) {
    const ratio = Math.min(84 / logoImg.width, 56 / logoImg.height);
    const dw = Math.max(24, logoImg.width * ratio);
    const dh = Math.max(20, logoImg.height * ratio);
    ctx.drawImage(logoImg, padX, y + 2, dw, dh);
    titleX = padX + dw + 16;
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 22px Inter, system-ui, sans-serif';
  ctx.fillText(shopName.toUpperCase(), titleX, y + 24);

  ctx.fillStyle = '#475569';
  ctx.font = '600 13px Inter, system-ui, sans-serif';
  ctx.fillText(
    [shopCr ? `CR: ${shopCr}` : '', shopPhone ? `Tel: ${shopPhone}` : ''].filter(Boolean).join('  •  ') ||
      'Sales Invoices & Credit Ledger',
    titleX,
    y + 46
  );

  // Period Pill Top-Right
  const badgeText = `Period: ${periodLabel}`;
  ctx.font = '700 13px Inter, system-ui, sans-serif';
  const badgeW = Math.min(340, ctx.measureText(badgeText).width + 28);
  ctx.fillStyle = '#eff6ff';
  ctx.strokeStyle = '#bfdbfe';
  ctx.lineWidth = 1.5;
  ctx.fillRect(W - padX - badgeW, y + 6, badgeW, 32);
  ctx.strokeRect(W - padX - badgeW, y + 6, badgeW, 32);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillText(badgeText, W - padX - badgeW + 14, y + 27);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 11px monospace';
  const genStr = `Generated: ${getCurrentTime12h(true)}`;
  ctx.fillText(genStr, W - padX - ctx.measureText(genStr).width, y + 56);

  y = headerH;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(W - padX, y);
  ctx.stroke();

  // Summary Cards Row
  y += 16;
  const kpiCards = [
    { label: 'INVOICES', val: `${summary.totalInvoices}`, bg: '#f8fafc', border: '#cbd5e1', text: '#0f172a' },
    { label: 'GROSS TOTAL', val: formatBHD(grossSales), bg: '#eff6ff', border: '#bfdbfe', text: '#1e3a8a' },
    ...(creditNotesTotal > 0
      ? [
          {
            label: 'CREDIT NOTES',
            val: `-${formatBHD(creditNotesTotal)}`,
            bg: '#fff1f2',
            border: '#fecdd3',
            text: '#be123c',
          },
        ]
      : []),
    { label: 'NET TOTAL', val: formatBHD(netSales), bg: '#ecfdf5', border: '#a7f3d0', text: '#065f46' },
    { label: 'PAID', val: formatBHD(summary.totalPaid), bg: '#f8fafc', border: '#cbd5e1', text: '#047857' },
    { label: 'DUE', val: formatBHD(summary.totalDue), bg: '#fffbeb', border: '#fde68a', text: '#92400e' },
    ...(canViewProfitAndCost && typeof summary.grossProfit === 'number'
      ? [{ label: 'PROFIT', val: formatBHD(summary.grossProfit), bg: '#f0fdf4', border: '#bbf7d0', text: '#166534' }]
      : []),
  ];

  const gap = 8;
  const cardW = (contentW - gap * (kpiCards.length - 1)) / kpiCards.length;
  kpiCards.forEach((card, i) => {
    const cx = padX + i * (cardW + gap);
    ctx.fillStyle = card.bg;
    ctx.strokeStyle = card.border;
    ctx.lineWidth = 1.2;
    ctx.fillRect(cx, y, cardW, 64);
    ctx.strokeRect(cx, y, cardW, 64);

    ctx.fillStyle = card.text;
    ctx.font = '700 10px Inter, system-ui, sans-serif';
    ctx.fillText(card.label, cx + 10, y + 20);
    ctx.font = '800 15px monospace';
    ctx.fillText(card.val, cx + 10, y + 46);
  });

  y += 82;

  // Invoices Table Header
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(padX, y, contentW, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.fillText('INVOICE #', padX + 10, y + 19);
  ctx.fillText('DATE', padX + 180, y + 19);
  ctx.fillText('CUSTOMER', padX + 300, y + 19);
  ctx.fillText('TOTAL', padX + 590, y + 19);
  ctx.fillText('PAID', padX + 710, y + 19);
  ctx.fillText('DUE', padX + 820, y + 19);
  y += 30;

  if (shownSales.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = 'italic 12px Inter, system-ui, sans-serif';
    ctx.fillText('No invoices recorded in this period.', padX + 12, y + 22);
    y += 32;
  } else {
    shownSales.forEach((sale, idx) => {
      if (idx % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(padX, y, contentW, 30);
      }
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(padX, y + 30);
      ctx.lineTo(padX + contentW, y + 30);
      ctx.stroke();

      const invDate = String(sale.date || sale.createdAt || '').split('T')[0].split(' ')[0].slice(0, 10);
      ctx.fillStyle = '#1d4ed8';
      ctx.font = '700 11.5px monospace';
      ctx.fillText((sale.invoiceNumber || '').slice(0, 18), padX + 10, y + 20);

      ctx.fillStyle = '#475569';
      ctx.font = '500 11px monospace';
      ctx.fillText(invDate, padX + 180, y + 20);

      ctx.fillStyle = '#0f172a';
      ctx.font = '600 11.5px Inter, system-ui, sans-serif';
      ctx.fillText((sale.customerName || 'Walk-in Customer').slice(0, 30), padX + 300, y + 20);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 11.5px monospace';
      ctx.fillText(formatBHD(sale.grandTotal), padX + 590, y + 20);

      ctx.fillStyle = '#047857';
      ctx.fillText(formatBHD(sale.paidAmount), padX + 710, y + 20);

      ctx.fillStyle = sale.dueAmount > 0 ? '#b45309' : '#64748b';
      ctx.fillText(formatBHD(sale.dueAmount), padX + 820, y + 20);
      y += 30;
    });
  }

  if (extraSalesCount > 0) {
    ctx.fillStyle = '#475569';
    ctx.font = 'italic 11px Inter, system-ui, sans-serif';
    ctx.fillText(`+ ${extraSalesCount} more invoice(s) included in totals above`, padX + 10, y + 20);
    y += 28;
  }

  // Bottom Credit Notes Section (if any)
  if (shownCredits.length > 0) {
    y += 14;
    ctx.fillStyle = '#be123c';
    ctx.font = '800 13px Inter, system-ui, sans-serif';
    ctx.fillText(`CREDIT NOTES DEDUCTED (${creditNotes.length})`, padX, y + 14);
    y += 22;

    ctx.fillStyle = '#fff1f2';
    ctx.strokeStyle = '#fecdd3';
    ctx.fillRect(padX, y, contentW, 28);
    ctx.strokeRect(padX, y, contentW, 28);
    ctx.fillStyle = '#881337';
    ctx.font = '700 11px Inter, system-ui, sans-serif';
    ctx.fillText('CREDIT NOTE #', padX + 10, y + 18);
    ctx.fillText('DATE', padX + 170, y + 18);
    ctx.fillText('CUSTOMER', padX + 290, y + 18);
    ctx.fillText('REASON / REF INV', padX + 500, y + 18);
    ctx.fillText('DEDUCTION', padX + 800, y + 18);
    y += 28;

    shownCredits.forEach((cn, idx) => {
      ctx.fillStyle = idx % 2 === 1 ? '#fff1f2' : '#ffffff';
      ctx.fillRect(padX, y, contentW, 30);
      ctx.strokeStyle = '#ffe4e6';
      ctx.beginPath();
      ctx.moveTo(padX, y + 30);
      ctx.lineTo(padX + contentW, y + 30);
      ctx.stroke();

      const cnDate = String(cn.date || cn.createdAt || '').split('T')[0].split(' ')[0].slice(0, 10);
      ctx.fillStyle = '#be123c';
      ctx.font = '700 11.5px monospace';
      ctx.fillText((cn.creditNoteNumber || '').slice(0, 16), padX + 10, y + 20);

      ctx.fillStyle = '#475569';
      ctx.font = '500 11px monospace';
      ctx.fillText(cnDate, padX + 170, y + 20);

      ctx.fillStyle = '#0f172a';
      ctx.font = '600 11.5px Inter, system-ui, sans-serif';
      ctx.fillText((cn.customerName || 'Walk-in / Shop Credit').slice(0, 22), padX + 290, y + 20);

      const refAndReason = [cn.invoiceNumber ? `Inv: ${cn.invoiceNumber}` : '', cn.reason || '']
        .filter(Boolean)
        .join(' • ');
      ctx.fillStyle = '#475569';
      ctx.font = '500 11px Inter, system-ui, sans-serif';
      ctx.fillText(refAndReason.slice(0, 34), padX + 500, y + 20);

      ctx.fillStyle = '#be123c';
      ctx.font = '800 11.5px monospace';
      ctx.fillText(`-${formatBHD(Number(cn.amount) || 0)}`, padX + 800, y + 20);
      y += 30;
    });

    if (extraCreditsCount > 0) {
      ctx.fillStyle = '#be123c';
      ctx.font = 'italic 11px Inter, system-ui, sans-serif';
      ctx.fillText(`+ ${extraCreditsCount} more credit note(s) deducted`, padX + 10, y + 18);
      y += 24;
    }
  }

  // Final Net Invoice Total Reconciliation Strip at bottom
  y += 14;
  ctx.fillStyle = '#f1f5f9';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.fillRect(padX, y, contentW, 40);
  ctx.strokeRect(padX, y, contentW, 40);

  ctx.fillStyle = '#334155';
  ctx.font = '700 12px monospace';
  const reconLeft = `Gross Invoices Total: ${formatBHD(grossSales)}${
    creditNotesTotal > 0 ? `   -   Credit Notes: -${formatBHD(creditNotesTotal)}` : ''
  }`;
  ctx.fillText(reconLeft, padX + 14, y + 25);

  ctx.fillStyle = '#065f46';
  ctx.font = '800 13.5px monospace';
  const netStr = `NET INVOICE TOTAL: ${formatBHD(netSales)}`;
  ctx.fillText(netStr, W - padX - ctx.measureText(netStr).width - 14, y + 25);

  return await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 0.96);
  });
}

/**
 * Dispatches the Invoice List Detailed Report (with Credit Notes deducted at bottom)
 * directly to a user-specified phone number entered fresh on click.
 * Never reuses individual customer phones or caches recipients between clicks.
 */
export async function executeInvoiceListQuickSend(params: {
  overridePhone: string;
  periodLabel: string;
  dateFilter: string;
  customStartDate?: string;
  customEndDate?: string;
  sales: Sale[];
  creditNotes?: CreditNote[];
  summary: {
    totalInvoices: number;
    grossSalesBeforeCredits?: number;
    creditNotesAmount?: number;
    creditNotesCount?: number;
    totalSales: number;
    totalCOGS: number;
    grossProfit: number;
    grossMargin: number;
    totalPaid: number;
    totalDue: number;
    totalDiscount: number;
    totalVAT: number;
    totalItemsCount: number;
  };
  selectedFields?: DetailedPdfFieldSelection;
  settings: StoreSettings;
  customers?: Customer[];
  products?: Product[];
  salesmen?: Salesman[];
  imeiPhones?: IMEIPhone[];
  payments?: PaymentTransaction[];
  shopId?: string;
  canViewProfitAndCost?: boolean;
}): Promise<{
  status: 'sent' | 'missing_phone' | 'error';
  errorMessage?: string;
  deliveryMode?: string;
  fileName?: string;
}> {
  const {
    overridePhone,
    periodLabel,
    dateFilter,
    customStartDate,
    customEndDate,
    sales,
    creditNotes = [],
    summary,
    selectedFields,
    settings,
    customers = [],
    products = [],
    salesmen = [],
    imeiPhones = [],
    payments = [],
    shopId,
    canViewProfitAndCost = false,
  } = params;

  const normalized = normalizeWhatsAppNumber(overridePhone);
  if (!normalized.isValid) {
    return {
      status: 'missing_phone',
      errorMessage: normalized.errorMessage || 'Please enter a valid WhatsApp phone number.',
    };
  }

  const resolvedShopId = (shopId || settings?.id || 'branch_1').trim() || 'branch_1';
  const shopName = (settings?.shopName || settings?.storeName || 'QUICK BILL').trim();
  const grossSales =
    typeof summary.grossSalesBeforeCredits === 'number'
      ? summary.grossSalesBeforeCredits
      : Number((summary.totalSales + (summary.creditNotesAmount || 0)).toFixed(3));
  const creditNotesTotal =
    typeof summary.creditNotesAmount === 'number'
      ? summary.creditNotesAmount
      : Number(creditNotes.reduce((s, cn) => s + (Number(cn.amount) || 0), 0).toFixed(3));

  const creditNoteLines =
    creditNotesTotal > 0
      ? [
          `Credit Notes Deducted (${creditNotes.length}): -${formatBHD(creditNotesTotal)}`,
          ...creditNotes
            .slice(0, 8)
            .map(
              (cn) =>
                `  • ${cn.creditNoteNumber}: -${formatBHD(Number(cn.amount) || 0)}${
                  cn.customerName ? ` (${cn.customerName})` : ''
                }`
            ),
          creditNotes.length > 8 ? `  • ... +${creditNotes.length - 8} more` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const captionLines = [
    `*${shopName}* — Sales Invoices Report`,
    `Period: ${periodLabel}`,
    `Total Invoices: ${summary.totalInvoices}`,
    creditNotesTotal > 0 ? `Gross Invoices Total: ${formatBHD(grossSales)}` : '',
    creditNoteLines,
    `*Net Invoice Total: ${formatBHD(summary.totalSales)}*`,
    `Total Paid: ${formatBHD(summary.totalPaid)} | Total Due: ${formatBHD(summary.totalDue)}`,
    canViewProfitAndCost ? `Gross Profit: ${formatBHD(summary.grossProfit)} (${summary.grossMargin.toFixed(1)}%)` : '',
    `Generated: ${getCurrentTime12h(true)}`,
  ].filter(Boolean);
  const caption = captionLines.join('\n');

  const now = new Date();
  const printTimestamp =
    now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
    ' ' +
    getCurrentTime12h();
  const reportDocNumber = `INV-REP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;

  const fileName = buildDetailedReportFileName({
    dateFilter,
    customStartDate,
    customEndDate,
    sales,
  });

  const effectiveFields = selectedFields || loadSavedDetailedPdfFields();
  let pdfBlob: Blob | null = null;
  try {
    pdfBlob = await generateDetailedReportPdfBlob({
      sales,
      creditNotes,
      periodLabel,
      settings,
      reportDocNumber,
      printTimestamp,
      summary: {
        ...summary,
        grossSalesBeforeCredits: grossSales,
        creditNotesAmount: creditNotesTotal,
        creditNotesCount: creditNotes.length,
      },
      selectedFields: effectiveFields,
      customers,
      products,
      salesmen,
      imeiPhones,
      payments,
    });
  } catch (err) {
    console.error('Failed to generate Invoice List PDF for Quick Sent:', err);
  }

  const engineReachable = await ensureDesktopEngineReachable();
  let desktopBackendError = '';

  if (engineReachable) {
    try {
      const desktopWaStatus = await getDesktopWhatsAppStatus(resolvedShopId);
      if (
        desktopWaStatus?.connected ||
        desktopWaStatus?.state === 'connecting' ||
        desktopWaStatus?.hasSavedSession
      ) {
        if (pdfBlob) {
          const fileBase64 = await blobToBase64DataUrl(pdfBlob);
          const pdfRes = await sendDesktopWhatsAppPdf({
            shopId: resolvedShopId,
            recipientDigits: normalized.normalizedPhone,
            fileBase64,
            fileName,
            mimeType: 'application/pdf',
            caption,
          });
          if (pdfRes.success) {
            saveWhatsAppDispatchLog({
              id: `wa_list_${Date.now()}`,
              timestamp: getCurrentTime12h(true),
              docNumber: reportDocNumber,
              customerName: `Report (${periodLabel})`,
              recipientDisplay: normalized.displayPhone,
              recipientDigits: normalized.normalizedPhone,
              isTestToShop: false,
              deliveryMode: 'desktop_qr_silent',
              pdfFilename: fileName,
              pdfSizeBytes: pdfBlob.size,
              imagePrepared: false,
              imageCopiedToClipboard: false,
              messagePreview: caption,
              whatsappUrl: `whatsapp://send?phone=${normalized.normalizedPhone}`,
              cloudApiMessageId: pdfRes.messageId,
            });
            return {
              status: 'sent',
              deliveryMode: 'desktop_qr_silent',
              fileName,
            };
          }
          if (!pdfRes.unsupportedRoute) {
            desktopBackendError = pdfRes.error || 'Desktop WhatsApp PDF send failed.';
          } else {
            // Older desktop engine without /whatsapp/send-pdf: fall back cleanly to Report PNG via /whatsapp/send-png
            const imageBlob = await generateInvoiceListReportImageBlob({
              settings,
              periodLabel,
              sales,
              creditNotes,
              summary,
              canViewProfitAndCost,
            });
            if (imageBlob) {
              const pngBase64 = await blobToBase64DataUrl(imageBlob);
              const pngRes = await sendDesktopWhatsAppPng({
                shopId: resolvedShopId,
                recipientDigits: normalized.normalizedPhone,
                pngBase64,
                caption,
              });
              if (pngRes.success) {
                saveWhatsAppDispatchLog({
                  id: `wa_list_${Date.now()}`,
                  timestamp: getCurrentTime12h(true),
                  docNumber: reportDocNumber,
                  customerName: `Report PNG (${periodLabel})`,
                  recipientDisplay: normalized.displayPhone,
                  recipientDigits: normalized.normalizedPhone,
                  isTestToShop: false,
                  deliveryMode: 'desktop_qr_silent',
                  pdfFilename: fileName,
                  pdfSizeBytes: imageBlob.size,
                  imagePrepared: true,
                  imageCopiedToClipboard: false,
                  messagePreview: caption,
                  whatsappUrl: `whatsapp://send?phone=${normalized.normalizedPhone}`,
                  cloudApiMessageId: pngRes.messageId,
                });
                return {
                  status: 'sent',
                  deliveryMode: 'desktop_qr_silent',
                  fileName,
                };
              }
              desktopBackendError = pngRes.error || 'Desktop WhatsApp Report PNG send failed.';
            } else {
              desktopBackendError = 'Failed to render Report PNG fallback image.';
            }
          }
        } else {
          const imageBlob = await generateInvoiceListReportImageBlob({
            settings,
            periodLabel,
            sales,
            creditNotes,
            summary,
            canViewProfitAndCost,
          });
          if (imageBlob) {
            const pngBase64 = await blobToBase64DataUrl(imageBlob);
            const pngRes = await sendDesktopWhatsAppPng({
              shopId: resolvedShopId,
              recipientDigits: normalized.normalizedPhone,
              pngBase64,
              caption,
            });
            if (pngRes.success) {
              return {
                status: 'sent',
                deliveryMode: 'desktop_qr_silent',
                fileName,
              };
            }
            desktopBackendError = pngRes.error || 'Desktop WhatsApp Report PNG send failed.';
          }
        }
      } else {
        desktopBackendError =
          'WhatsApp QR is not connected. Open Settings → WhatsApp Settings and scan the QR code first.';
      }
    } catch (err: any) {
      desktopBackendError = err?.message || 'Desktop WhatsApp send failed.';
    }
  }

  if (
    settings?.whatsappApiEnabled &&
    settings?.whatsappPhoneNumberId?.trim() &&
    settings?.whatsappAccessToken?.trim() &&
    pdfBlob
  ) {
    const cloudRes = await sendInvoiceViaOfficialCloudApi({
      phoneNumberId: settings.whatsappPhoneNumberId,
      accessToken: settings.whatsappAccessToken,
      recipientDigits: normalized.normalizedPhone,
      pdfBlob,
      pdfFilename: fileName,
      captionMessage: caption,
    });
    if (cloudRes.success) {
      saveWhatsAppDispatchLog({
        id: `wa_list_${Date.now()}`,
        timestamp: getCurrentTime12h(true),
        docNumber: reportDocNumber,
        customerName: `Report (${periodLabel})`,
        recipientDisplay: normalized.displayPhone,
        recipientDigits: normalized.normalizedPhone,
        isTestToShop: false,
        deliveryMode: 'cloud_api_direct',
        pdfFilename: fileName,
        pdfSizeBytes: pdfBlob.size,
        imagePrepared: false,
        imageCopiedToClipboard: false,
        messagePreview: caption,
        whatsappUrl: `whatsapp://send?phone=${normalized.normalizedPhone}`,
        cloudApiMessageId: cloudRes.messageId,
      });
      return {
        status: 'sent',
        deliveryMode: 'cloud_api_direct',
        fileName,
      };
    }
  }

  const isMobileBrowser =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

  if (isMobileBrowser && !isDesktopApp()) {
    if (pdfBlob) {
      downloadPdfBlob(pdfBlob, fileName);
    }
    const whatsappUrl = `whatsapp://send?phone=${normalized.normalizedPhone}&text=${encodeURIComponent(caption)}`;
    openExternalUrlSafely(whatsappUrl);
    return {
      status: 'sent',
      deliveryMode: 'one_click_chat_with_pdf',
      fileName,
    };
  }

  return {
    status: 'error',
    errorMessage:
      desktopBackendError ||
      'QUICK BILL Desktop App WhatsApp QR is not connected. Open QUICK BILL Desktop App and link WhatsApp QR in Settings → WhatsApp Settings.',
  };
}

