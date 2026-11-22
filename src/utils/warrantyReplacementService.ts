import {
  Product,
  Sale,
  SaleItem,
  StoreSettings,
  WarrantyReplacementRecord,
} from '../types';
import { getBahrainNowDate, sanitizeCustomerNotes } from './dateUtils';

export interface WarrantyCalculationResult {
  hasWarranty: boolean;
  warrantyText: string;
  totalDurationDays: number;
  durationLabel: string;
  startDateStr: string; // YYYY-MM-DD (Immutable original start date)
  expiryDateStr: string; // YYYY-MM-DD (Immutable original expiry date)
  elapsedDays: number;
  remainingDays: number;
  remainingLabel: string;
  isExpired: boolean;
  isExpiringSoon: boolean;
  status: 'active' | 'expiring_soon' | 'expired' | 'no_warranty';
  percentElapsed: number;
}

export interface ItemWarrantyReplacementSummary {
  replacementCount: number;
  latestReplacementDate: string | null;
  latestReplacementDateDisplay: string | null;
  entries: WarrantyReplacementRecord[];
  allOldImeis: string[];
  allNewImeis: string[];
  schedule: WarrantyCalculationResult;
}

export interface OriginalInvoiceWarrantyRemarkGroup {
  saleItemIndex: number;
  originalSaleDate: string;
  originalSaleDateDisplay: string;
  originalInvoiceNumber: string;
  productName: string;
  productModel?: string;
  warrantyDuration: string;
  originalWarrantyStartDate: string;
  originalWarrantyStartDateDisplay: string;
  originalWarrantyExpiryDate: string;
  originalWarrantyExpiryDateDisplay: string;
  replacementCount: number;
  entries: Array<{
    replacementNumber: number;
    ordinalLabel: string;
    replacementDate: string;
    replacementDateDisplay: string;
    oldSerialImei?: string;
    newSerialImei?: string;
    replacementDocumentNumber: string;
    notes: string;
    processedByName: string;
    isAuthorizedException?: boolean;
    exceptionReason?: string;
  }>;
}

/**
 * Extracts a canonical YYYY-MM-DD date string in Bahrain local calendar
 * from any supported string format (`YYYY-MM-DD`, `YYYY-MM-DD HH:mm:ss`, `DD-MM-YYYY`, or ISO).
 */
export function parseCanonicalIsoDate(raw?: string | null, fallbackDate?: string): string {
  const clean = (raw || '').trim();
  if (!clean) {
    return fallbackDate || getBahrainNowDate();
  }

  // Exact or leading YYYY-MM-DD
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = clean.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  }

  // Fallback JS Date parsing -> Bahrain timezone YYYY-MM-DD
  try {
    const d = new Date(clean);
    if (!isNaN(d.getTime())) {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Bahrain',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      return formatter.format(d);
    }
  } catch {
    // ignore
  }

  return fallbackDate || getBahrainNowDate();
}

function isoToUtcMidnightMs(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return Date.UTC(2026, 0, 1);
  return Date.UTC(y, m - 1, d);
}

function utcMidnightMsToIso(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addCalendarMonthsUtc(isoDate: string, monthsToAdd: number): string {
  const [y, m, d] = isoDate.split('-').map((n) => parseInt(n, 10));
  const targetMonthIndex = m - 1 + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  // Clamp day to last valid day of target month
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const safeDay = Math.min(d, lastDayOfTargetMonth);
  const dt = new Date(Date.UTC(targetYear, targetMonth, safeDay));
  return utcMidnightMsToIso(dt.getTime());
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  return utcMidnightMsToIso(isoToUtcMidnightMs(isoDate) + deltaDays * 86_400_000);
}

export function diffCalendarDays(fromIso: string, toIso: string): number {
  return Math.round((isoToUtcMidnightMs(toIso) - isoToUtcMidnightMs(fromIso)) / 86_400_000);
}

/**
 * Formats YYYY-MM-DD (or timestamp) as DD-MM-YYYY for official customer receipts & remarks.
 */
export function formatDisplayDateDMY(raw?: string | null): string {
  if (!raw || !raw.trim()) return 'N/A';
  const iso = parseCanonicalIsoDate(raw);
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return raw;
  return `${d}-${m}-${y}`;
}

export function getReplacementOrdinalLabel(num: number): string {
  const n = Math.max(1, Math.floor(Number(num) || 1));
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatRemainingWarrantyLabel(remainingDays: number, isExpired: boolean): string {
  if (isExpired || remainingDays < 0) {
    const ago = Math.abs(remainingDays);
    return `Expired ${ago} ${ago === 1 ? 'day' : 'days'} ago`;
  }
  if (remainingDays === 0) {
    return '0 days left (Expires Today)';
  }
  if (remainingDays >= 30) {
    const approxMonths = Math.floor(remainingDays / 30);
    const remDays = remainingDays % 30;
    return remDays > 0
      ? `${remainingDays} days left (~${approxMonths}m ${remDays}d)`
      : `${remainingDays} days left (~${approxMonths} ${approxMonths === 1 ? 'month' : 'months'})`;
  }
  return `${remainingDays} ${remainingDays === 1 ? 'day' : 'days'} left`;
}

/**
 * Computes the strict, immutable original warranty schedule anchored to the original sale date.
 * - Inclusive term semantics: e.g. 20-11-2026 + 1 Year => expiry 19-11-2027.
 * - Remaining warranty on any later replacement date is computed strictly against originalExpiryDate.
 */
export function calculateOriginalWarrantySchedule(
  rawWarranty: string | undefined | null,
  originalSaleDateStr: string | undefined | null,
  referenceDateStr?: string | null
): WarrantyCalculationResult {
  const cleanWarranty = (rawWarranty || '').trim();
  const lower = cleanWarranty.toLowerCase();
  const startIso = parseCanonicalIsoDate(originalSaleDateStr);
  const refIso = referenceDateStr ? parseCanonicalIsoDate(referenceDateStr) : getBahrainNowDate();

  if (
    !cleanWarranty ||
    lower === 'no warranty' ||
    lower === 'none' ||
    lower === 'n/a' ||
    lower === 'na' ||
    lower === 'no' ||
    lower === 'without warranty' ||
    lower.startsWith('no warranty') ||
    lower === '0 days' ||
    lower === '0 months' ||
    lower === '0 years'
  ) {
    const elapsedDays = Math.max(0, diffCalendarDays(startIso, refIso));
    return {
      hasWarranty: false,
      warrantyText: 'NO WARRANTY — This item was sold without warranty.',
      totalDurationDays: 0,
      durationLabel: 'No Warranty',
      startDateStr: startIso,
      expiryDateStr: '',
      elapsedDays,
      remainingDays: 0,
      remainingLabel: 'No Warranty',
      isExpired: true,
      isExpiringSoon: false,
      status: 'no_warranty',
      percentElapsed: 100,
    };
  }

  let durationLabel = cleanWarranty;
  let expiryIso = '';

  const yearMatch = lower.match(/(\d+)\s*(?:year|yr|y)s?/);
  const monthMatch = lower.match(/(\d+)\s*(?:month|mo|m)s?/);
  const weekMatch = lower.match(/(\d+)\s*(?:week|wk|w)s?/);
  const dayMatch = lower.match(/(\d+)\s*(?:day|d)s?/);

  if (yearMatch) {
    const years = Math.max(1, parseInt(yearMatch[1], 10));
    durationLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;
    // 1 Year starting 20-11-2026 covers through 19-11-2027
    const anniversaryIso = addCalendarMonthsUtc(startIso, years * 12);
    expiryIso = addDaysIso(anniversaryIso, -1);
  } else if (monthMatch) {
    const months = Math.max(1, parseInt(monthMatch[1], 10));
    durationLabel = `${months} ${months === 1 ? 'Month' : 'Months'}`;
    const targetIso = addCalendarMonthsUtc(startIso, months);
    expiryIso = addDaysIso(targetIso, -1);
  } else if (weekMatch) {
    const weeks = Math.max(1, parseInt(weekMatch[1], 10));
    durationLabel = `${weeks} ${weeks === 1 ? 'Week' : 'Weeks'}`;
    expiryIso = addDaysIso(startIso, Math.max(0, weeks * 7 - 1));
  } else if (dayMatch) {
    const days = Math.max(1, parseInt(dayMatch[1], 10));
    durationLabel = `${days} ${days === 1 ? 'Day' : 'Days'}`;
    expiryIso = addDaysIso(startIso, Math.max(0, days - 1));
  } else if (lower.includes('lifetime')) {
    durationLabel = 'Lifetime Warranty';
    expiryIso = addDaysIso(addCalendarMonthsUtc(startIso, 100 * 12), -1);
  } else {
    // Sensible 30-day fallback if non-standard text warranty string was stored
    expiryIso = addDaysIso(startIso, 29);
  }

  const totalDurationDays = Math.max(1, diffCalendarDays(startIso, expiryIso) + 1);
  const elapsedDays = Math.max(0, diffCalendarDays(startIso, refIso));
  const remainingDays = diffCalendarDays(refIso, expiryIso);
  const isExpired = remainingDays < 0;
  const isExpiringSoon = remainingDays >= 0 && remainingDays <= 30;
  const status: WarrantyCalculationResult['status'] = isExpired
    ? 'expired'
    : isExpiringSoon
    ? 'expiring_soon'
    : 'active';
  const percentElapsed = Math.min(
    100,
    Math.max(0, Math.round((elapsedDays / totalDurationDays) * 100))
  );

  return {
    hasWarranty: true,
    warrantyText: cleanWarranty,
    totalDurationDays,
    durationLabel,
    startDateStr: startIso,
    expiryDateStr: expiryIso,
    elapsedDays,
    remainingDays,
    remainingLabel: formatRemainingWarrantyLabel(remainingDays, isExpired),
    isExpired,
    isExpiringSoon,
    status,
    percentElapsed,
  };
}

/**
 * Computes chronological replacement summary for an individual sold item.
 */
export function buildItemReplacementSummary(
  item: SaleItem,
  sale: Sale,
  replacementsForItem: WarrantyReplacementRecord[],
  referenceDateStr?: string | null
): ItemWarrantyReplacementSummary {
  const rawWarranty = item.warranty?.trim() || sale.warrantyGranted?.trim() || '';
  const schedule = calculateOriginalWarrantySchedule(
    rawWarranty,
    sale.date || sale.createdAt,
    referenceDateStr
  );

  const sorted = [...(replacementsForItem || [])].sort((a, b) => {
    if (a.replacementNumber !== b.replacementNumber) {
      return a.replacementNumber - b.replacementNumber;
    }
    const dateCmp = (a.replacementDate || '').localeCompare(b.replacementDate || '');
    if (dateCmp !== 0) return dateCmp;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });

  const allOldImeisSet = new Set<string>();
  const allNewImeisSet = new Set<string>();

  sorted.forEach((rec) => {
    if (rec.oldSerialImei?.trim()) allOldImeisSet.add(rec.oldSerialImei.trim());
    (rec.oldSerialImeis || []).forEach((s) => s?.trim() && allOldImeisSet.add(s.trim()));
    if (rec.newSerialImei?.trim()) allNewImeisSet.add(rec.newSerialImei.trim());
    (rec.newSerialImeis || []).forEach((s) => s?.trim() && allNewImeisSet.add(s.trim()));
  });

  const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;

  return {
    replacementCount: sorted.length,
    latestReplacementDate: latest?.replacementDate || null,
    latestReplacementDateDisplay: latest?.replacementDate
      ? formatDisplayDateDMY(latest.replacementDate)
      : null,
    entries: sorted,
    allOldImeis: Array.from(allOldImeisSet),
    allNewImeis: Array.from(allNewImeisSet),
    schedule,
  };
}

/**
 * Builds structured `WARRANTY REPLACEMENT HISTORY` remark groups attached dynamically
 * whenever viewing, printing, generating PDF, or sharing an original invoice that has replacements.
 * Does NOT alter original invoice totals, payment history, sale date, or warranty expiry.
 */
export function buildOriginalInvoiceWarrantyRemarks(
  sale: Sale | null | undefined,
  allReplacementsForSale: WarrantyReplacementRecord[],
  products?: Product[]
): OriginalInvoiceWarrantyRemarkGroup[] {
  if (!sale || !Array.isArray(allReplacementsForSale) || allReplacementsForSale.length === 0) {
    return [];
  }

  const byItemIdx = new Map<number, WarrantyReplacementRecord[]>();
  allReplacementsForSale.forEach((rec) => {
    if (
      rec.originalSaleId !== sale.id &&
      (rec.originalInvoiceNumber || '').trim().toUpperCase() !==
        (sale.invoiceNumber || '').trim().toUpperCase()
    ) {
      return;
    }
    const idx = typeof rec.saleItemIndex === 'number' ? rec.saleItemIndex : 0;
    const arr = byItemIdx.get(idx) || [];
    arr.push(rec);
    byItemIdx.set(idx, arr);
  });

  const groups: OriginalInvoiceWarrantyRemarkGroup[] = [];
  const sortedItemIndices = Array.from(byItemIdx.keys()).sort((a, b) => a - b);

  sortedItemIndices.forEach((itemIdx) => {
    const list = (byItemIdx.get(itemIdx) || []).sort((a, b) => {
      if (a.replacementNumber !== b.replacementNumber) {
        return a.replacementNumber - b.replacementNumber;
      }
      const dateCmp = (a.replacementDate || '').localeCompare(b.replacementDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
    if (list.length === 0) return;

    const first = list[0];
    const saleItem = sale.items?.[itemIdx];
    const matchedProd = products?.find((p) => p.id === (saleItem?.productId || first.originalProductId));
    const schedule = calculateOriginalWarrantySchedule(
      first.originalWarrantyDuration || saleItem?.warranty || sale.warrantyGranted,
      first.originalSaleDate || sale.date || sale.createdAt
    );

    const origSaleIso = parseCanonicalIsoDate(first.originalSaleDate || sale.date || sale.createdAt);
    const origStartIso = first.originalWarrantyStartDate || schedule.startDateStr || origSaleIso;
    const origExpiryIso = first.originalWarrantyExpiryDate || schedule.expiryDateStr || '';

    groups.push({
      saleItemIndex: itemIdx,
      originalSaleDate: origSaleIso,
      originalSaleDateDisplay: formatDisplayDateDMY(origSaleIso),
      originalInvoiceNumber: first.originalInvoiceNumber || sale.invoiceNumber,
      productName: saleItem?.productName || first.originalProductName || 'Item',
      productModel: first.originalProductModel || matchedProd?.model || undefined,
      warrantyDuration: first.originalWarrantyDuration || schedule.durationLabel || 'Warranty',
      originalWarrantyStartDate: origStartIso,
      originalWarrantyStartDateDisplay: formatDisplayDateDMY(origStartIso),
      originalWarrantyExpiryDate: origExpiryIso,
      originalWarrantyExpiryDateDisplay: origExpiryIso
        ? formatDisplayDateDMY(origExpiryIso)
        : 'N/A',
      replacementCount: list.length,
      entries: list.map((rec, idx) => {
        const repNum = rec.replacementNumber || idx + 1;
        return {
          replacementNumber: repNum,
          ordinalLabel: getReplacementOrdinalLabel(repNum),
          replacementDate: rec.replacementDate,
          replacementDateDisplay: formatDisplayDateDMY(rec.replacementDate),
          oldSerialImei: rec.oldSerialImei,
          newSerialImei: rec.newSerialImei,
          replacementDocumentNumber: rec.replacementDocumentNumber,
          notes: rec.replacementNotes || '',
          processedByName: rec.processedByName || 'Staff',
          isAuthorizedException: rec.isAuthorizedException,
          exceptionReason: rec.exceptionReason,
        };
      }),
    });
  });

  return groups;
}

/**
 * Formats the structured text lines for `WARRANTY REPLACEMENT HISTORY` remark blocks
 * printed onto original invoices & WhatsApp invoice text.
 */
export function formatOriginalInvoiceRemarkLines(
  groups: OriginalInvoiceWarrantyRemarkGroup[]
): string[] {
  if (!groups || groups.length === 0) return [];
  const lines: string[] = [];

  groups.forEach((g, idx) => {
    if (idx > 0) lines.push('');
    lines.push('WARRANTY REPLACEMENT HISTORY');
    lines.push(`Original Sale Date: ${g.originalSaleDateDisplay}`);
    lines.push(`Original Invoice: ${g.originalInvoiceNumber}`);
    lines.push(`Product: ${g.productName}${g.productModel ? ` (${g.productModel})` : ''}`);
    lines.push(`Warranty: ${g.warrantyDuration}`);
    lines.push(`Original Warranty Expiry: ${g.originalWarrantyExpiryDateDisplay}`);
    lines.push(`Replacement Count: ${g.replacementCount} ${g.replacementCount === 1 ? 'Time' : 'Times'}`);
    lines.push('Replacement History:');
    g.entries.forEach((entry) => {
      const imeiPart =
        entry.oldSerialImei || entry.newSerialImei
          ? ` | IMEI/SN: ${entry.oldSerialImei || '-'} -> ${entry.newSerialImei || '-'}`
          : '';
      const docPart = entry.replacementDocumentNumber ? ` [${entry.replacementDocumentNumber}]` : '';
      const excPart = entry.isAuthorizedException ? ' (Authorized Exception)' : '';
      lines.push(
        `* ${entry.ordinalLabel} Replacement: ${entry.replacementDateDisplay}${docPart}${imeiPart}${excPart}`
      );
    });
  });

  return lines;
}

export interface ResolvedOriginalSalePrice {
  unitSellingPrice: number | null;
  totalSellingAmount: number | null;
  originalQuantity: number;
  hasMultipleQty: boolean;
}

/**
 * Resolves the exact Original Sale Price strictly from the saved original invoice line item
 * (falling back to snapshot fields saved on the WarrantyReplacementRecord).
 * NEVER uses replacement product cost or current catalog selling price.
 */
export function resolveOriginalSalePrice(
  record: WarrantyReplacementRecord,
  originalSale?: Sale | null,
  fallbackSaleItem?: SaleItem | null
): ResolvedOriginalSalePrice {
  let matchedItem: SaleItem | undefined | null = undefined;
  if (originalSale?.items && originalSale.items.length > 0) {
    if (
      typeof record.saleItemIndex === 'number' &&
      record.saleItemIndex >= 0 &&
      originalSale.items[record.saleItemIndex]
    ) {
      matchedItem = originalSale.items[record.saleItemIndex];
    } else {
      matchedItem = originalSale.items.find(
        (it) =>
          (record.originalProductId && it.productId === record.originalProductId) ||
          (record.originalProductName &&
            it.productName?.toLowerCase().trim() === record.originalProductName.toLowerCase().trim())
      );
    }
  }
  if (!matchedItem && fallbackSaleItem) {
    matchedItem = fallbackSaleItem;
  }

  const rawUnit =
    typeof matchedItem?.unitPrice === 'number' && !isNaN(matchedItem.unitPrice)
      ? matchedItem.unitPrice
      : typeof matchedItem?.sellingPrice === 'number' && !isNaN(matchedItem.sellingPrice)
      ? matchedItem.sellingPrice
      : typeof record.originalUnitSellingPrice === 'number' && !isNaN(record.originalUnitSellingPrice)
      ? record.originalUnitSellingPrice
      : null;

  const qty = Math.max(1, Number(matchedItem?.quantity ?? record.originalQuantity ?? 1) || 1);

  const rawTotal =
    typeof matchedItem?.total === 'number' && !isNaN(matchedItem.total)
      ? matchedItem.total
      : typeof matchedItem?.totalRevenue === 'number' && !isNaN(matchedItem.totalRevenue)
      ? matchedItem.totalRevenue
      : typeof record.originalTotalSellingPrice === 'number' && !isNaN(record.originalTotalSellingPrice)
      ? record.originalTotalSellingPrice
      : rawUnit !== null
      ? Number((rawUnit * qty - (Number(matchedItem?.discount) || 0)).toFixed(3))
      : null;

  return {
    unitSellingPrice: rawUnit,
    totalSellingAmount: rawTotal,
    originalQuantity: qty,
    hasMultipleQty: qty > 1,
  };
}

export function formatReplacementPriceBHD(
  amount: number | null | undefined,
  currency = 'BHD'
): string {
  if (typeof amount !== 'number' || isNaN(amount)) return 'N/A';
  const cur = (currency || 'BHD').trim() || 'BHD';
  return `${amount.toFixed(3)} ${cur}`;
}

/**
 * Builds the WhatsApp text message for the dedicated Customer Warranty Replacement Document
 * (`WARRANTY REPLACEMENT – NO NEW SALE`).
 */
export function buildWarrantyReplacementWhatsAppText(params: {
  record: WarrantyReplacementRecord;
  allReplacementsForItem: WarrantyReplacementRecord[];
  settings: StoreSettings;
  originalSale?: Sale | null;
  fallbackSaleItem?: SaleItem | null;
}): string {
  const { record, allReplacementsForItem, settings, originalSale, fallbackSaleItem } = params;
  const shopName = (settings.shopName || settings.storeName || '').trim();
  const shopPhone = (settings.phone || '').trim();
  const shopAddress = (settings.address || '').trim();
  const currency = (settings.currency || 'BHD').trim() || 'BHD';
  const origPrice = resolveOriginalSalePrice(record, originalSale, fallbackSaleItem);
  const sortedHistory = [...(allReplacementsForItem || [record])].sort((a, b) => {
    if (a.replacementNumber !== b.replacementNumber) {
      return a.replacementNumber - b.replacementNumber;
    }
    return (a.replacementDate || '').localeCompare(b.replacementDate || '');
  });

  const schedule = calculateOriginalWarrantySchedule(
    record.originalWarrantyDuration,
    record.originalSaleDate,
    record.replacementDate
  );

  const prevHistoryLines = sortedHistory.map((h) => {
    const ord = getReplacementOrdinalLabel(h.replacementNumber);
    const imeiTxt =
      h.oldSerialImei || h.newSerialImei
        ? ` (Old: ${h.oldSerialImei || '-'} -> New: ${h.newSerialImei || '-'})`
        : '';
    return `* ${ord} Replacement: ${formatDisplayDateDMY(h.replacementDate)}${imeiTxt}`;
  });

  const parts: string[] = [];
  if (shopName) parts.push(`*${shopName}*`);
  if (shopAddress) parts.push(shopAddress);
  if (shopPhone) parts.push(`Tel: ${shopPhone}`);
  parts.push('================================');
  parts.push('*WARRANTY REPLACEMENT – NO NEW SALE*');
  parts.push(`Replacement Doc No: *${record.replacementDocumentNumber}*`);
  parts.push('================================');
  parts.push(`Customer: *${record.customerName}*`);
  if (record.customerPhone) parts.push(`Phone: ${record.customerPhone}`);
  parts.push(`Original Invoice: *${record.originalInvoiceNumber}*`);
  parts.push(`Original Sale Date: ${formatDisplayDateDMY(record.originalSaleDate)}`);
  parts.push(`Original Product: ${record.originalProductName}${record.originalProductModel ? ` (${record.originalProductModel})` : ''}${origPrice.originalQuantity > 1 ? ` (Qty: ${origPrice.originalQuantity})` : ''}`);
  if (origPrice.unitSellingPrice !== null) {
    if (origPrice.hasMultipleQty && origPrice.totalSellingAmount !== null) {
      parts.push(`Original Sale Price (Unit): ${formatReplacementPriceBHD(origPrice.unitSellingPrice, currency)} (Reference Only)`);
      parts.push(`Original Sale Total (Qty ${origPrice.originalQuantity}): ${formatReplacementPriceBHD(origPrice.totalSellingAmount, currency)} (Reference Only)`);
    } else {
      parts.push(`Original Sale Price: ${formatReplacementPriceBHD(origPrice.unitSellingPrice, currency)} (Reference Only)`);
    }
  }
  parts.push(`Original Warranty: ${record.originalWarrantyDuration}`);
  parts.push(`Original Warranty Start: ${formatDisplayDateDMY(record.originalWarrantyStartDate)}`);
  parts.push(`Original Warranty Expiry: *${formatDisplayDateDMY(record.originalWarrantyExpiryDate)}*`);
  parts.push('--------------------------------');
  parts.push(`Current Replacement Date: *${formatDisplayDateDMY(record.replacementDate)}*`);
  parts.push(`Current Replacement Count: *${getReplacementOrdinalLabel(record.replacementNumber)} Replacement* (${sortedHistory.length} ${sortedHistory.length === 1 ? 'Time' : 'Times'} Total)`);
  parts.push(`Remaining Original Warranty: ${schedule.isExpired ? 'Expired (Authorized Exception)' : schedule.remainingLabel}`);
  parts.push(`Replacement Item Given: *${record.newProductName}* (Qty: ${record.replacedQuantity})`);
  if (record.oldSerialImei) parts.push(`Old Defective Serial/IMEI: ${record.oldSerialImei}`);
  if (record.newSerialImei) parts.push(`New Replacement Serial/IMEI: *${record.newSerialImei}*`);
  if (sanitizeCustomerNotes(record.replacementNotes)) {
    parts.push(`Replacement Notes: ${sanitizeCustomerNotes(record.replacementNotes)}`);
  }
  if (record.isAuthorizedException && record.exceptionReason) {
    parts.push(`Authorized Exception: ${record.exceptionReason}`);
  }
  parts.push('--------------------------------');
  parts.push('*Warranty Replacement Dates History:*');
  parts.push(...prevHistoryLines);
  parts.push('--------------------------------');
  parts.push('_Note: This warranty replacement carries ONLY the remaining original warranty up to the Original Warranty Expiry Date. No new sale, charge, or warranty reset applies._');
  return parts.join('\n');
}
