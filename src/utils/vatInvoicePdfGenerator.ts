import { jsPDF } from 'jspdf';
import {
  Customer,
  IMEIPhone,
  Product,
  Sale,
  SaleItem,
  Salesman,
  StoreSettings,
  TaxTreatment,
  CreditNote,
} from '../types';
import { formatBHD } from '../services/storage';
import { splitDateTime12h, sanitizeCustomerNotes } from './dateUtils';
import { normalizeVatRatePercent, roundBHD } from './consignmentVat';
import { resolveSaleVatPresentation } from './invoiceDiscountSummary';
import { loadLogoAsPng } from './staffCommissionPdfGenerator';
import type { VatReportCalculationResult } from './vatReportService';

const fmtBHD = (val?: number) => `${Number(val || 0).toFixed(3)} BHD`;

function safePdfText(input?: string | number | null): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, '')
    .replace(/\s+\/\s*$/g, '')
    .trim();
}

function classifyTaxTreatment(
  item: SaleItem,
  vatRate: number,
  saleHasVat: boolean
): {
  categoryLabel: string;
  shortTag: string;
  kind: 'standard' | 'zero_rated' | 'exempt' | 'out_of_scope';
} {
  if (vatRate > 0 && saleHasVat) {
    return {
      categoryLabel: `Standard-Rated (${vatRate}%)`,
      shortTag: `Std ${vatRate}%`,
      kind: 'standard',
    };
  }
  const t: TaxTreatment | undefined = item.taxTreatment;
  if (t === 'zero_rated') {
    return { categoryLabel: 'Zero-Rated (0%)', shortTag: 'Zero 0%', kind: 'zero_rated' };
  }
  if (t === 'out_of_scope') {
    return { categoryLabel: 'Out-of-Scope (N/A)', shortTag: 'OOS', kind: 'out_of_scope' };
  }
  if (t === 'exempt' || item.sellingVatMode === 'exempt') {
    return { categoryLabel: 'Exempt Supply (0%)', shortTag: 'Exempt', kind: 'exempt' };
  }
  return { categoryLabel: 'Exempt / 0% VAT', shortTag: '0% VAT', kind: 'exempt' };
}

export interface ResolvedVatLineBreakdown {
  index: number;
  productName: string;
  descriptionLine: string;
  sku: string;
  barcode: string;
  imei: string;
  warranty: string;
  qty: number;
  unitPrice: number;
  itemDiscount: number;
  headerDiscountShare: number;
  totalDiscount: number;
  taxableAmount: number;
  vatRate: number;
  vatAmount: number;
  finalTotalInclVat: number;
  treatmentLabel: string;
  treatmentShort: string;
  treatmentKind: 'standard' | 'zero_rated' | 'exempt' | 'out_of_scope';
}

export interface ResolvedSaleVatInvoiceData {
  sale: Sale;
  invoiceDate: string;
  invoiceTime: string;
  statusLabel: string;
  paymentMethodLabel: string;
  staffName: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerCpr: string;
  customerTrn: string;
  lines: ResolvedVatLineBreakdown[];
  grossSubtotalBeforeDisc: number;
  totalDiscount: number;
  taxableNetTotal: number;
  zeroRatedTotal: number;
  exemptTotal: number;
  outOfScopeTotal: number;
  outputVatTotal: number;
  effectiveVatRate: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  treatmentTags: string[];
  notes: string;
}

export function resolveSaleVatInvoiceData(params: {
  sale: Sale;
  settings?: Partial<StoreSettings> | null;
  customers?: Customer[];
  products?: Product[];
  salesmen?: Salesman[];
  imeiPhones?: IMEIPhone[];
}): ResolvedSaleVatInvoiceData {
  const { sale, settings, customers, products, salesmen } = params;

  const { date: invoiceDate, time: invoiceTime } = splitDateTime12h(
    String(sale.date || sale.createdAt || ''),
    ''
  );

  const matchedCustomer = (customers || []).find(
    (c) =>
      (sale.customerId && c.id === sale.customerId) ||
      (sale.customerPhone && c.phone && c.phone.trim() === sale.customerPhone.trim()) ||
      (sale.customerName &&
        c.name &&
        c.name.trim().toLowerCase() === sale.customerName.trim().toLowerCase())
  );

  const customerName = sale.customerName || matchedCustomer?.name || 'Walk-in Customer';
  const customerPhone = sale.customerPhone || matchedCustomer?.phone || '-';
  const customerAddress =
    (sale as Sale & { customerAddress?: string }).customerAddress ||
    matchedCustomer?.address ||
    '-';
  const customerCpr =
    (sale as Sale & { customerCpr?: string }).customerCpr ||
    matchedCustomer?.cprNumber ||
    '';
  const customerTrn =
    (sale as Sale & { customerVatNumber?: string; vatNumber?: string }).customerVatNumber ||
    (sale as Sale & { vatNumber?: string }).vatNumber ||
    (matchedCustomer as (Customer & { vatNumber?: string; trn?: string }) | undefined)?.vatNumber ||
    (matchedCustomer as (Customer & { trn?: string }) | undefined)?.trn ||
    '';

  const saleWithLegacyStaff = sale as Sale & { staffId?: string; staffName?: string };
  const resolvedStaffId = sale.salesmanId || sale.assignedStaffId || saleWithLegacyStaff.staffId;
  const matchedStaff = (salesmen || []).find((sm) => resolvedStaffId && sm.id === resolvedStaffId);
  const staffName =
    sale.salesmanName ||
    sale.assignedStaffName ||
    saleWithLegacyStaff.staffName ||
    matchedStaff?.name ||
    sale.cashierName ||
    'POS Counter';

  const saleVatMeta = resolveSaleVatPresentation(sale, settings);
  const settingsDefaultRate = normalizeVatRatePercent(settings?.taxRate ?? 10) || 10;
  const effectiveVatRate = saleVatMeta.isVatApplied
    ? saleVatMeta.taxRatePercent || settingsDefaultRate
    : 0;
  const saleVatTotal = roundBHD(Math.max(0, Number(sale.taxAmount) || 0));
  const saleHasVat = saleVatTotal > 0.0001 || saleVatMeta.isVatApplied;

  const items = Array.isArray(sale.items) ? sale.items : [];
  const headerDisc = roundBHD(Math.max(0, Number(sale.discount) || 0));

  const rawLines = items.map((item) => {
    const qty = Math.max(0, Number(item.quantity ?? 1) || 1);
    const unitPrice = roundBHD(Math.max(0, Number(item.unitPrice ?? item.sellingPrice ?? 0) || 0));
    const grossBeforeDisc = roundBHD(qty * unitPrice);
    const itemDisc = roundBHD(Math.max(0, Number(item.discount) || 0));
    const afterItemDisc = roundBHD(
      typeof item.total === 'number' && !Number.isNaN(item.total)
        ? Math.max(0, item.total)
        : Math.max(0, grossBeforeDisc - itemDisc)
    );
    return { item, qty, unitPrice, grossBeforeDisc, itemDisc, afterItemDisc };
  });

  const sumAfterItemDisc = roundBHD(rawLines.reduce((s, r) => s + r.afterItemDisc, 0));

  // Prorate invoice header discount deterministically with residual reconciliation
  const headerDiscShares = rawLines.map((r) =>
    headerDisc > 0 && sumAfterItemDisc > 0
      ? roundBHD((r.afterItemDisc * headerDisc) / sumAfterItemDisc)
      : 0
  );
  if (headerDisc > 0 && rawLines.length > 0 && sumAfterItemDisc > 0) {
    const allocatedSum = roundBHD(headerDiscShares.reduce((s, v) => s + v, 0));
    const diff = roundBHD(headerDisc - allocatedSum);
    if (Math.abs(diff) > 0.0001) {
      let maxIdx = 0;
      for (let i = 1; i < rawLines.length; i++) {
        if (rawLines[i].afterItemDisc > rawLines[maxIdx].afterItemDisc) maxIdx = i;
      }
      headerDiscShares[maxIdx] = roundBHD(
        Math.max(0, Math.min(rawLines[maxIdx].afterItemDisc, headerDiscShares[maxIdx] + diff))
      );
    }
  }

  // First pass: resolve taxable amounts, rates & unadjusted VAT amounts
  const provisionalLines = rawLines.map((raw, idx) => {
    const { item, qty, unitPrice, itemDisc } = raw;
    const matchedProduct = (products || []).find(
      (p) =>
        (item.productId && p.id === item.productId) ||
        (item.sku && p.sku && p.sku === item.sku) ||
        (item.productName && p.name && p.name.toLowerCase() === item.productName.toLowerCase())
    );

    const hShare = headerDiscShares[idx] || 0;
    const taxableNet =
      typeof item.taxableAmount === 'number' && !Number.isNaN(item.taxableAmount) && headerDisc === 0
        ? roundBHD(Math.max(0, item.taxableAmount))
        : roundBHD(Math.max(0, raw.afterItemDisc - hShare));

    const normLineRate = normalizeVatRatePercent(item.taxRate);
    const isExplicitZero =
      item.vatApplicable === false ||
      item.taxRate === 0 ||
      item.taxTreatment === 'exempt' ||
      item.taxTreatment === 'zero_rated' ||
      item.taxTreatment === 'out_of_scope';

    const lineVatRate =
      isExplicitZero || !saleHasVat
        ? 0
        : normLineRate > 0
        ? normLineRate
        : effectiveVatRate;

    const rawVatAmt =
      lineVatRate > 0
        ? typeof item.taxAmount === 'number' && !Number.isNaN(item.taxAmount) && headerDisc === 0
          ? roundBHD(Math.max(0, item.taxAmount))
          : roundBHD(taxableNet * (lineVatRate / 100))
        : 0;

    const classification = classifyTaxTreatment(item, lineVatRate, saleHasVat);

    const sku = item.sku || matchedProduct?.sku || '';
    const barcode = item.barcode || matchedProduct?.barcode || '';
    const imei =
      item.imeiNumbers && item.imeiNumbers.length > 0
        ? item.imeiNumbers.filter(Boolean).join(', ')
        : item.imei || (matchedProduct as any)?.imei || '';
    const warranty = item.warranty || matchedProduct?.warranty || '';

    const specParts: string[] = [];
    if (item.description || matchedProduct?.description) {
      specParts.push(String(item.description || matchedProduct?.description));
    }
    if (item.category || matchedProduct?.category) {
      specParts.push(`Cat: ${item.category || matchedProduct?.category}`);
    }
    if (sku) specParts.push(`SKU: ${sku}`);
    if (barcode) specParts.push(`BC: ${barcode}`);
    if (imei) specParts.push(`IMEI/SN: ${imei}`);
    if (warranty) specParts.push(`Warranty: ${warranty}`);
    if (item.sourceLocationName && item.stockType !== 'consignment') {
      specParts.push(`Stock: ${item.sourceLocationName}`);
    }

    return {
      index: idx + 1,
      productName: item.productName || matchedProduct?.name || 'Item',
      descriptionLine: specParts.join(' • '),
      sku: sku || '-',
      barcode: barcode || '-',
      imei: imei || '-',
      warranty: warranty || '-',
      qty,
      unitPrice,
      itemDiscount: itemDisc,
      headerDiscountShare: hShare,
      totalDiscount: roundBHD(itemDisc + hShare),
      taxableAmount: taxableNet,
      vatRate: lineVatRate,
      vatAmount: rawVatAmt,
      finalTotalInclVat: roundBHD(taxableNet + rawVatAmt),
      treatmentLabel: classification.categoryLabel,
      treatmentShort: classification.shortTag,
      treatmentKind: classification.kind,
    };
  });

  // Reconcile line VAT amounts cleanly to exact sale.taxAmount so invoice totals match 100%
  if (provisionalLines.length > 0 && saleHasVat) {
    const computedVatSum = roundBHD(provisionalLines.reduce((s, l) => s + l.vatAmount, 0));
    const vatDiff = roundBHD(saleVatTotal - computedVatSum);
    if (Math.abs(vatDiff) >= 0.0005 && Math.abs(vatDiff) <= Math.max(0.05, saleVatTotal * 0.25 + 0.02)) {
      const taxableIdxList = provisionalLines
        .map((l, idx) => ({ idx, val: l.taxableAmount }))
        .filter((e) => provisionalLines[e.idx].vatRate > 0);
      const targetIdx =
        taxableIdxList.length > 0
          ? taxableIdxList.reduce((best, cur) => (cur.val > best.val ? cur : best), taxableIdxList[0]).idx
          : 0;
      provisionalLines[targetIdx].vatAmount = roundBHD(
        Math.max(0, provisionalLines[targetIdx].vatAmount + vatDiff)
      );
      provisionalLines[targetIdx].finalTotalInclVat = roundBHD(
        provisionalLines[targetIdx].taxableAmount + provisionalLines[targetIdx].vatAmount
      );
    }
  }

  let taxableNetTotal = 0;
  let zeroRatedTotal = 0;
  let exemptTotal = 0;
  let outOfScopeTotal = 0;

  provisionalLines.forEach((l) => {
    if (l.treatmentKind === 'standard') taxableNetTotal = roundBHD(taxableNetTotal + l.taxableAmount);
    else if (l.treatmentKind === 'zero_rated') zeroRatedTotal = roundBHD(zeroRatedTotal + l.taxableAmount);
    else if (l.treatmentKind === 'out_of_scope') outOfScopeTotal = roundBHD(outOfScopeTotal + l.taxableAmount);
    else exemptTotal = roundBHD(exemptTotal + l.taxableAmount);
  });

  const grossSubtotalBeforeDisc =
    provisionalLines.length > 0
      ? roundBHD(provisionalLines.reduce((s, l) => s + roundBHD(l.qty * l.unitPrice), 0))
      : roundBHD(Number(sale.subtotal) || 0);

  const totalDiscount =
    provisionalLines.length > 0
      ? roundBHD(provisionalLines.reduce((s, l) => s + l.totalDiscount, 0))
      : headerDisc;

  if (provisionalLines.length === 0) {
    const netFallback = Math.max(
      0,
      roundBHD(
        typeof sale.subtotal === 'number' && !Number.isNaN(sale.subtotal)
          ? Number(sale.subtotal) - headerDisc
          : (Number(sale.grandTotal) || 0) - saleVatTotal
      )
    );
    if (saleVatTotal > 0) taxableNetTotal = netFallback;
    else exemptTotal = netFallback;
  }

  const treatmentTags: string[] = [];
  if (taxableNetTotal > 0 || saleVatTotal > 0) treatmentTags.push(`Std ${effectiveVatRate || settingsDefaultRate}%`);
  if (zeroRatedTotal > 0) treatmentTags.push('Zero-Rated');
  if (exemptTotal > 0) treatmentTags.push('Exempt');
  if (outOfScopeTotal > 0) treatmentTags.push('Out-of-Scope');

  const statusLabel =
    sale.status === 'refunded'
      ? 'REFUNDED / VOID'
      : (sale.dueAmount || 0) > 0.0001
      ? 'PARTIAL DUE'
      : 'PAID';

  const paymentMethodLabel = String(sale.paymentMethod || 'cash')
    .replace(/_/g, ' ')
    .toUpperCase();

  return {
    sale,
    invoiceDate: invoiceDate || (sale.date || sale.createdAt || '').slice(0, 10),
    invoiceTime: invoiceTime || '',
    statusLabel,
    paymentMethodLabel,
    staffName,
    customerName,
    customerPhone,
    customerAddress,
    customerCpr,
    customerTrn,
    lines: provisionalLines,
    grossSubtotalBeforeDisc,
    totalDiscount,
    taxableNetTotal,
    zeroRatedTotal,
    exemptTotal,
    outOfScopeTotal,
    outputVatTotal: saleVatTotal,
    effectiveVatRate: saleHasVat ? effectiveVatRate : 0,
    grandTotal: roundBHD(Number(sale.grandTotal) || 0),
    paidAmount: roundBHD(Math.max(0, Number(sale.paidAmount) || 0)),
    dueAmount: roundBHD(Math.max(0, Number(sale.dueAmount) || 0)),
    treatmentTags: treatmentTags.length > 0 ? treatmentTags : ['Exempt'],
    notes: sanitizeCustomerNotes(sale.notes) || '',
  };
}

/**
 * Draws the shared A4 Dark Slate Shop Branding Header with Shop Logo, CR, VAT TRN, Period & Title.
 */
async function createVatPdfShopHeader(params: {
  doc: jsPDF;
  title: string;
  subtitle: string;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
  shopName?: string;
  shopCr?: string;
  shopVatNumber?: string;
  marginX: number;
  contentW: number;
}) {
  const { doc, title, subtitle, periodLabel, settings, shopName: rawName, shopCr: rawCr, shopVatNumber: rawVat, marginX, contentW } = params;
  const shopName = safePdfText(rawName || settings?.shopName || settings?.storeName) || 'QUICK BILL';
  const shopAddress = safePdfText(settings?.address || settings?.location);
  const shopPhone = safePdfText(settings?.phone);
  const shopEmail = safePdfText(settings?.email);
  const shopCr = safePdfText(rawCr || settings?.crNumber);
  const shopVat = safePdfText(rawVat || settings?.vatNumber);
  const logoInfo = await loadLogoAsPng(settings?.logoUrl || settings?.logo);

  const drawHeader = (isContinuation: boolean): number => {
    const y = 9;
    const headerH = isContinuation ? 13.5 : 26;
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(marginX, y, contentW, headerH, 2, 2, 'F');

    let textStartX = marginX + 4;
    if (logoInfo && !isContinuation) {
      const maxLogoW = 19;
      const maxLogoH = 17;
      const aspect = logoInfo.width / Math.max(1, logoInfo.height);
      let drawW = maxLogoW;
      let drawH = drawW / aspect;
      if (drawH > maxLogoH) {
        drawH = maxLogoH;
        drawW = drawH * aspect;
      }
      const logoX = marginX + 3.5;
      const logoY = y + (headerH - drawH) / 2;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(logoX - 0.8, logoY - 0.8, drawW + 1.6, drawH + 1.6, 1, 1, 'F');
      try {
        doc.addImage(logoInfo.dataUrl, 'PNG', logoX, logoY, drawW, drawH);
      } catch {
        // ignore logo failure
      }
      textStartX = logoX + drawW + 4.5;
    }

    const availW = marginX + contentW - textStartX - 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isContinuation ? 9.2 : 11.5);
    doc.setTextColor(255, 255, 255);
    doc.text(title.toUpperCase(), textStartX, y + (isContinuation ? 5.8 : 6.8));

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(203, 213, 225);

    if (isContinuation) {
      doc.text(`${shopName} • Period: ${safePdfText(periodLabel)} (Continued)`, textStartX, y + 10.4);
      return y + headerH + 3.5;
    }

    const contactParts = [shopName];
    if (shopAddress) contactParts.push(shopAddress);
    if (shopPhone) contactParts.push(`Tel: ${shopPhone}`);
    if (shopEmail) contactParts.push(shopEmail);
    const contactLine = (doc.splitTextToSize(contactParts.join('  •  '), availW) as string[])[0] || shopName;
    doc.text(contactLine, textStartX, y + 12.2);

    const regParts: string[] = [];
    if (shopCr) regParts.push(`CR: ${shopCr}`);
    if (shopVat) regParts.push(`VAT TRN: ${shopVat}`);
    regParts.push(`Period: ${safePdfText(periodLabel)}`);
    const regLine = (doc.splitTextToSize(regParts.join('   |   '), availW) as string[])[0] || '';
    doc.text(regLine, textStartX, y + 17.2);

    doc.setFontSize(6.6);
    doc.setTextColor(148, 163, 184);
    const subLine = (doc.splitTextToSize(safePdfText(subtitle), availW) as string[])[0] || '';
    doc.text(subLine, textStartX, y + 22.0);

    return y + headerH + 4;
  };

  return { shopName, drawHeader };
}

function drawFourSummaryCards(params: {
  doc: jsPDF;
  y: number;
  marginX: number;
  contentW: number;
  cards: Array<{
    label: string;
    value: string;
    sublabel: string;
    bg: [number, number, number];
    border: [number, number, number];
    text: [number, number, number];
  }>;
}): number {
  const { doc, y, marginX, contentW, cards } = params;
  const gap = 2.6;
  const cardW = (contentW - gap * (cards.length - 1)) / cards.length;
  const cardH = 15.5;

  cards.forEach((c, idx) => {
    const cx = marginX + idx * (cardW + gap);
    doc.setFillColor(...c.bg);
    doc.setDrawColor(...c.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, y, cardW, cardH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(...c.text);
    doc.text(c.label.toUpperCase(), cx + 2.2, y + 4.3);

    doc.setFontSize(8.5);
    doc.text(c.value, cx + 2.2, y + 9.9);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.4);
    doc.setTextColor(100, 116, 139);
    const subLine = (doc.splitTextToSize(c.sublabel, cardW - 4.4) as string[])[0] || '';
    doc.text(subLine, cx + 2.2, y + 13.7);
  });

  return y + cardH + 4.5;
}

function stampPageFooters(doc: jsPDF, pageW: number, pageH: number, marginX: number, label: string) {
  const totalPages = doc.getNumberOfPages();
  const ts = new Date().toLocaleString();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 9.5, pageW - marginX, pageH - 9.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${label} • Generated ${ts}`, marginX, pageH - 5.2);
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 5.2, { align: 'right' });
  }
}

/**
 * 2. Complete SALES VAT INVOICE(S) PDF Generator
 * Supports both single invoice and full filtered invoice lists across multi-page A4.
 * Includes shop info, logo, CR, VAT TRN, customer info, invoice #, date, status,
 * full item descriptions, quantities, prices, discounts, taxable amount, VAT rate,
 * VAT amount, and final total.
 */
export async function generateSalesVatInvoicesPdfBlob(params: {
  sales: Sale[];
  settings: StoreSettings;
  periodLabel: string;
  shopName?: string;
  shopCr?: string;
  shopVatNumber?: string;
  customers?: Customer[];
  products?: Product[];
  salesmen?: Salesman[];
  imeiPhones?: IMEIPhone[];
  searchQuery?: string;
  creditNotes?: CreditNote[];
}): Promise<Blob> {
  const {
    sales,
    settings,
    periodLabel,
    shopName: rawShopName,
    shopCr,
    shopVatNumber,
    customers,
    products,
    salesmen,
    imeiPhones,
    searchQuery,
    creditNotes = [],
  } = params;

  const resolvedInvoices = (sales || []).map((sale) =>
    resolveSaleVatInvoiceData({ sale, settings, customers, products, salesmen, imeiPhones })
  );

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 8;
  const contentW = pageW - marginX * 2; // 194mm
  const bottomLimit = pageH - 13;

  const isSingle = resolvedInvoices.length === 1;
  const titleText = isSingle
    ? `SALES VAT INVOICE — ${safePdfText(resolvedInvoices[0].sale.invoiceNumber)}`
    : 'SALES VAT INVOICES — COMPLETE DETAILED STATEMENT';
  const subtitleParts = [
    `Invoices Included: ${resolvedInvoices.length}`,
    searchQuery?.trim() ? `Search Filter: "${searchQuery.trim()}"` : '',
    'Includes Full Customer, Itemized Prices, Discounts, Taxable Base, VAT Rate, VAT Amount & Grand Total',
  ].filter(Boolean);

  const { shopName, drawHeader } = await createVatPdfShopHeader({
    doc,
    title: titleText,
    subtitle: subtitleParts.join(' • '),
    periodLabel,
    settings,
    shopName: rawShopName,
    shopCr,
    shopVatNumber,
    marginX,
    contentW,
  });

  let y = drawHeader(false);

  const activeInvoices = resolvedInvoices.filter((r) => r.sale.status !== 'refunded');
  const refundedCount = resolvedInvoices.length - activeInvoices.length;
  const sumDiscounts = roundBHD(activeInvoices.reduce((s, r) => s + r.totalDiscount, 0));
  const sumTaxable = roundBHD(activeInvoices.reduce((s, r) => s + r.taxableNetTotal, 0));
  const sumNonTaxable = roundBHD(
    activeInvoices.reduce((s, r) => s + r.zeroRatedTotal + r.exemptTotal + r.outOfScopeTotal, 0)
  );
  const sumVat = roundBHD(activeInvoices.reduce((s, r) => s + r.outputVatTotal, 0));
  const sumGrand = roundBHD(activeInvoices.reduce((s, r) => s + r.grandTotal, 0));
  const creditNotesTotal = roundBHD(
    (creditNotes || []).reduce((s, cn) => s + (Number(cn.amount) || 0), 0)
  );
  const netGrandAfterCredits = roundBHD(Math.max(0, sumGrand - creditNotesTotal));

  y = drawFourSummaryCards({
    doc,
    y,
    marginX,
    contentW,
    cards: [
      {
        label: 'Sales VAT Invoices',
        value: `${resolvedInvoices.length} Docs`,
        sublabel: `${activeInvoices.length} Active • ${refundedCount} Refunded`,
        bg: [248, 250, 252],
        border: [203, 213, 225],
        text: [15, 23, 42],
      },
      {
        label: 'Total Discounts',
        value: fmtBHD(sumDiscounts),
        sublabel: `Active invoices discount total`,
        bg: [255, 251, 235],
        border: [253, 230, 138],
        text: [146, 64, 14],
      },
      {
        label: 'Taxable Base (Net)',
        value: fmtBHD(sumTaxable),
        sublabel: `Zero / Exempt / OOS: ${fmtBHD(sumNonTaxable)}`,
        bg: [239, 246, 255],
        border: [191, 219, 254],
        text: [29, 78, 216],
      },
      {
        label: creditNotesTotal > 0 ? 'Net Total (After CN)' : 'VAT & Final Total',
        value: fmtBHD(netGrandAfterCredits),
        sublabel:
          creditNotesTotal > 0
            ? `Gross: ${fmtBHD(sumGrand)} • CN: -${fmtBHD(creditNotesTotal)}`
            : `Total VAT Collected: ${fmtBHD(sumVat)}`,
        bg: [236, 253, 245],
        border: [167, 243, 208],
        text: [6, 95, 70],
      },
    ],
  });

  if (resolvedInvoices.length === 0 && creditNotes.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No sales VAT invoices match the active period or search criteria.', pageW / 2, y + 10, {
      align: 'center',
    });
    stampPageFooters(doc, pageW, pageH, marginX, `${shopName} • Sales VAT Invoices PDF`);
    return doc.output('blob');
  }

  // Table column geometry (sum = 194mm)
  const cols = [
    { label: '#', w: 6.5, align: 'center' as const },
    { label: 'Item Description & Specifications', w: 58.5, align: 'left' as const },
    { label: 'Qty', w: 10, align: 'center' as const },
    { label: 'Unit Price', w: 19.5, align: 'right' as const },
    { label: 'Discount', w: 18, align: 'right' as const },
    { label: 'Taxable Amt', w: 22, align: 'right' as const },
    { label: 'VAT Rate', w: 15, align: 'center' as const },
    { label: 'VAT Amt', w: 20, align: 'right' as const },
    { label: 'Final Total', w: 24.5, align: 'right' as const },
  ];
  const colXs: number[] = [];
  let runX = marginX;
  cols.forEach((c) => {
    colXs.push(runX);
    runX += c.w;
  });

  const drawItemTableHeader = (currY: number): number => {
    const thH = 6.5;
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, currY, contentW, thH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.7);
    doc.setTextColor(30, 41, 59);

    cols.forEach((c, idx) => {
      const x = colXs[idx];
      if (c.align === 'right') doc.text(c.label, x + c.w - 1.2, currY + 4.3, { align: 'right' });
      else if (c.align === 'center') doc.text(c.label, x + c.w / 2, currY + 4.3, { align: 'center' });
      else doc.text(c.label, x + 1.4, currY + 4.3);
    });
    return currY + thH;
  };

  for (let i = 0; i < resolvedInvoices.length; i++) {
    const inv = resolvedInvoices[i];
    const isRefunded = inv.sale.status === 'refunded';

    const leftMetaLine = `#${i + 1}  |  INV: ${safePdfText(inv.sale.invoiceNumber)}  |  Date: ${safePdfText(inv.invoiceDate)}${
      inv.invoiceTime ? ` ${safePdfText(inv.invoiceTime)}` : ''
    }  |  Status: ${inv.statusLabel}  |  Pay: ${safePdfText(inv.paymentMethodLabel)}  |  Staff: ${safePdfText(inv.staffName)}`;

    const custExtras: string[] = [`Customer: ${safePdfText(inv.customerName)}`, `Tel: ${safePdfText(inv.customerPhone)}`];
    if (inv.customerCpr) custExtras.push(`CPR: ${safePdfText(inv.customerCpr)}`);
    if (inv.customerTrn) custExtras.push(`Customer TRN: ${safePdfText(inv.customerTrn)}`);
    if (inv.customerAddress && inv.customerAddress !== '-') custExtras.push(`Addr: ${safePdfText(inv.customerAddress)}`);
    const custMetaLine = custExtras.join('  |  ');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    const leftLines = doc.splitTextToSize(leftMetaLine, contentW - 5) as string[];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    const custLines = doc.splitTextToSize(custMetaLine, contentW - 5) as string[];

    const invBoxH = leftLines.length * 3.3 + custLines.length * 3.1 + 3.2;

    if (y + invBoxH + 13 > bottomLimit) {
      doc.addPage();
      y = drawHeader(true);
    }

    // Invoice metadata header box
    doc.setFillColor(isRefunded ? 255 : 248, isRefunded ? 241 : 250, isRefunded ? 242 : 252);
    doc.setDrawColor(isRefunded ? 253 : 148, isRefunded ? 164 : 163, isRefunded ? 175 : 184);
    doc.setLineWidth(0.28);
    doc.rect(marginX, y, contentW, invBoxH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(isRefunded ? 190 : 15, isRefunded ? 18 : 23, isRefunded ? 60 : 42);
    doc.text(leftLines, marginX + 2.5, y + 3.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(51, 65, 85);
    doc.text(custLines, marginX + 2.5, y + 3.8 + leftLines.length * 3.3);
    y += invBoxH;

    y = drawItemTableHeader(y);

    if (inv.lines.length === 0) {
      if (y + 5.5 > bottomLimit) {
        doc.addPage();
        y = drawHeader(true);
        y = drawItemTableHeader(y);
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, 5.5, 'S');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.1);
      doc.setTextColor(100, 116, 139);
      doc.text('No itemized lines stored on this invoice.', marginX + 2.5, y + 3.7);
      y += 5.5;
    } else {
      for (let li = 0; li < inv.lines.length; li++) {
        const line = inv.lines[li];

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.3);
        const nameWrapped = doc.splitTextToSize(safePdfText(line.productName), cols[1].w - 2.6) as string[];

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.5);
        const specWrapped = line.descriptionLine
          ? (doc.splitTextToSize(safePdfText(line.descriptionLine), cols[1].w - 2.6) as string[])
          : [];

        const vatRateStr = line.vatRate > 0 ? `${line.vatRate}%` : line.treatmentShort;
        const discStr = line.totalDiscount > 0 ? `-${line.totalDiscount.toFixed(3)}` : '0.000';

        const descBlockLines = nameWrapped.length + specWrapped.length;
        const rowH = Math.max(5.6, descBlockLines * 2.9 + 2.2);

        if (y + rowH > bottomLimit) {
          doc.addPage();
          y = drawHeader(true);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.4);
          doc.setTextColor(30, 41, 59);
          doc.text(`Invoice ${safePdfText(inv.sale.invoiceNumber)} — ${safePdfText(inv.customerName)} (Continued)`, marginX, y + 2.5);
          y += 4;
          y = drawItemTableHeader(y);
        }

        if (li % 2 === 1) {
          doc.setFillColor(250, 251, 253);
          doc.rect(marginX, y, contentW, rowH, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.15);
        doc.rect(marginX, y, contentW, rowH, 'S');

        const baseTextY = y + 3.5;

        // #
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        doc.text(String(line.index), colXs[0] + cols[0].w / 2, baseTextY, { align: 'center' });

        // Description + Specs
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.3);
        doc.setTextColor(15, 23, 42);
        doc.text(nameWrapped, colXs[1] + 1.4, baseTextY);
        if (specWrapped.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.4);
          doc.setTextColor(100, 116, 139);
          doc.text(specWrapped, colXs[1] + 1.4, baseTextY + nameWrapped.length * 2.9);
        }

        // Qty
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(30, 41, 59);
        doc.text(String(line.qty), colXs[2] + cols[2].w / 2, baseTextY, { align: 'center' });

        // Unit Price
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
        doc.text(line.unitPrice.toFixed(3), colXs[3] + cols[3].w - 1.2, baseTextY, { align: 'right' });

        // Discount
        if (line.totalDiscount > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(190, 18, 60);
        } else {
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(148, 163, 184);
        }
        doc.text(discStr, colXs[4] + cols[4].w - 1.2, baseTextY, { align: 'right' });

        // Taxable Amt
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(30, 41, 59);
        doc.text(line.taxableAmount.toFixed(3), colXs[5] + cols[5].w - 1.2, baseTextY, { align: 'right' });

        // VAT Rate
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(line.vatRate > 0 ? 29 : 100, line.vatRate > 0 ? 78 : 116, line.vatRate > 0 ? 216 : 139);
        doc.text(vatRateStr, colXs[6] + cols[6].w / 2, baseTextY, { align: 'center' });

        // VAT Amount
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(6, 95, 70);
        doc.text(line.vatAmount.toFixed(3), colXs[7] + cols[7].w - 1.2, baseTextY, { align: 'right' });

        // Final Total
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(line.finalTotalInclVat.toFixed(3), colXs[8] + cols[8].w - 1.2, baseTextY, { align: 'right' });

        y += rowH;
      }
    }

    // Per-Invoice Totals Bar
    const summaryText =
      `Gross Subtotal: ${formatBHD(inv.grossSubtotalBeforeDisc)}   |   ` +
      `Discount: -${formatBHD(inv.totalDiscount)}   |   ` +
      `Taxable Net: ${formatBHD(inv.taxableNetTotal)}` +
      (inv.zeroRatedTotal + inv.exemptTotal + inv.outOfScopeTotal > 0
        ? `   |   Non-Taxable: ${formatBHD(inv.zeroRatedTotal + inv.exemptTotal + inv.outOfScopeTotal)}`
        : '') +
      `   |   VAT (${inv.effectiveVatRate}%): ${formatBHD(inv.outputVatTotal)}   |   ` +
      `Final Total: ${formatBHD(inv.grandTotal)}   |   ` +
      `Paid: ${formatBHD(inv.paidAmount)}   |   Due: ${formatBHD(inv.dueAmount)}` +
      (inv.notes ? `   |   Note: ${safePdfText(inv.notes)}` : '');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    const sumLines = doc.splitTextToSize(summaryText, contentW - 5) as string[];
    const sumH = Math.max(6.2, sumLines.length * 3.1 + 2.4);

    if (y + sumH > bottomLimit) {
      doc.addPage();
      y = drawHeader(true);
    }
    doc.setFillColor(isRefunded ? 255 : 239, isRefunded ? 228 : 246, isRefunded ? 230 : 255);
    doc.setDrawColor(isRefunded ? 253 : 191, isRefunded ? 164 : 219, isRefunded ? 175 : 254);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, contentW, sumH, 'FD');
    doc.setTextColor(isRefunded ? 159 : 15, isRefunded ? 18 : 23, isRefunded ? 57 : 42);
    doc.text(sumLines, marginX + 2.5, y + 3.8);
    y += sumH + 4;
  }

  if (creditNotes.length > 0) {
    if (y + 22 > bottomLimit) {
      doc.addPage();
      y = drawHeader(true);
    }
    doc.setFillColor(159, 18, 57);
    doc.rect(marginX, y, contentW, 6.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.0);
    doc.setTextColor(255, 255, 255);
    doc.text(`CREDIT NOTES DEDUCTED (${creditNotes.length})`, marginX + 2.5, y + 4.3);
    doc.text(`-${fmtBHD(creditNotesTotal)}`, marginX + contentW - 2.5, y + 4.3, { align: 'right' });
    y += 6.2;

    creditNotes.forEach((cn, idx) => {
      if (y + 6.2 > bottomLimit) {
        doc.addPage();
        y = drawHeader(true);
      }
      if (idx % 2 === 1) {
        doc.setFillColor(255, 250, 250);
        doc.rect(marginX, y, contentW, 5.8, 'F');
      }
      doc.setDrawColor(254, 205, 211);
      doc.rect(marginX, y, contentW, 5.8, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.1);
      doc.setTextColor(30, 64, 175);
      doc.text(safePdfText(cn.creditNoteNumber), marginX + 2, y + 4.0);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(
        safePdfText(
          `${(cn.date || cn.createdAt || '').slice(0, 10)}  |  ${cn.customerName || 'General'}  |  Inv: ${cn.invoiceNumber || '-'}  |  ${cn.reason || '-'}`
        ).slice(0, 88),
        marginX + 34,
        y + 4.0
      );
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(190, 18, 60);
      doc.text(`-${fmtBHD(Number(cn.amount) || 0)}`, marginX + contentW - 2, y + 4.0, { align: 'right' });
      y += 5.8;
    });

    if (y + 8 > bottomLimit) {
      doc.addPage();
      y = drawHeader(true);
    }
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.rect(marginX, y, contentW, 7.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Gross Invoices: ${fmtBHD(sumGrand)}   |   Less Credit Notes: -${fmtBHD(creditNotesTotal)}   |   NET TOTAL: ${fmtBHD(netGrandAfterCredits)}`,
      marginX + contentW / 2,
      y + 4.7,
      { align: 'center' }
    );
    y += 9;
  }

  stampPageFooters(doc, pageW, pageH, marginX, `${shopName} • Sales VAT Invoices PDF`);
  return doc.output('blob');
}

/**
 * 3. Complete OUTPUT VAT INVOICE(S) PDF Generator
 * Includes full Output VAT Reconciliation Summary (Boxes 1, 2, 3, 3b, 4, Box A),
 * Invoice-Level Output VAT Register, and Complete Item-Level Output VAT Breakdown
 * across all matching invoices on multi-page A4.
 */
export async function generateOutputVatInvoicesPdfBlob(params: {
  sales: Sale[];
  result?: VatReportCalculationResult;
  settings: StoreSettings;
  periodLabel: string;
  shopName?: string;
  shopCr?: string;
  shopVatNumber?: string;
  customers?: Customer[];
  products?: Product[];
  salesmen?: Salesman[];
  imeiPhones?: IMEIPhone[];
  searchQuery?: string;
}): Promise<Blob> {
  const {
    sales,
    result,
    settings,
    periodLabel,
    shopName: rawShopName,
    shopCr,
    shopVatNumber,
    customers,
    products,
    salesmen,
    imeiPhones,
    searchQuery,
  } = params;

  const resolvedInvoices = (sales || []).map((sale) =>
    resolveSaleVatInvoiceData({ sale, settings, customers, products, salesmen, imeiPhones })
  );

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 8;
  const contentW = pageW - marginX * 2; // 194mm
  const bottomLimit = pageH - 13;

  const isSingle = resolvedInvoices.length === 1;
  const titleText = isSingle
    ? `OUTPUT VAT INVOICE SCHEDULE — ${safePdfText(resolvedInvoices[0].sale.invoiceNumber)}`
    : 'OUTPUT VAT INVOICES & ITEM-LEVEL TAX BREAKDOWN';

  const subtitleParts = [
    `Invoices Audited: ${resolvedInvoices.length}`,
    searchQuery?.trim() ? `Filter: "${searchQuery.trim()}"` : '',
    'Invoice-Level & Item-Level Output VAT Reconciliation (Bahrain NBR Box 1-4)',
  ].filter(Boolean);

  const { shopName, drawHeader } = await createVatPdfShopHeader({
    doc,
    title: titleText,
    subtitle: subtitleParts.join(' • '),
    periodLabel,
    settings,
    shopName: rawShopName,
    shopCr,
    shopVatNumber,
    marginX,
    contentW,
  });

  let y = drawHeader(false);

  // Aggregate Output VAT metrics directly from resolved invoices (matching computeVatReport logic)
  const grossTaxableNet = roundBHD(resolvedInvoices.reduce((s, r) => s + r.taxableNetTotal, 0));
  const grossZeroRated = roundBHD(resolvedInvoices.reduce((s, r) => s + r.zeroRatedTotal, 0));
  const grossExempt = roundBHD(resolvedInvoices.reduce((s, r) => s + r.exemptTotal, 0));
  const grossOos = roundBHD(resolvedInvoices.reduce((s, r) => s + r.outOfScopeTotal, 0));
  const grossOutputVat = roundBHD(resolvedInvoices.reduce((s, r) => s + r.outputVatTotal, 0));
  const grossGrandTotal = roundBHD(resolvedInvoices.reduce((s, r) => s + r.grandTotal, 0));
  const refundedInvoices = resolvedInvoices.filter((r) => r.sale.status === 'refunded');
  const refundNetCredit = roundBHD(
    refundedInvoices.reduce(
      (s, r) => s + r.taxableNetTotal + r.zeroRatedTotal + r.exemptTotal + r.outOfScopeTotal,
      0
    )
  );
  const refundVatCredit = result
    ? result.salesRefundVatCredit
    : roundBHD(refundedInvoices.reduce((s, r) => s + r.outputVatTotal, 0));
  const netOutputVatDue = result && !searchQuery?.trim()
    ? result.netOutputVat
    : roundBHD(grossOutputVat - refundVatCredit);

  y = drawFourSummaryCards({
    doc,
    y,
    marginX,
    contentW,
    cards: [
      {
        label: 'Output VAT Billed (Box 1)',
        value: fmtBHD(grossOutputVat),
        sublabel: `Taxable Sales Net: ${fmtBHD(grossTaxableNet)}`,
        bg: [236, 253, 245],
        border: [167, 243, 208],
        text: [6, 95, 70],
      },
      {
        label: 'Zero / Exempt / OOS',
        value: fmtBHD(roundBHD(grossZeroRated + grossExempt + grossOos)),
        sublabel: `ZR: ${grossZeroRated.toFixed(3)} • EX: ${grossExempt.toFixed(3)} • OOS: ${grossOos.toFixed(3)}`,
        bg: [239, 246, 255],
        border: [191, 219, 254],
        text: [29, 78, 216],
      },
      {
        label: 'Refund / Credit Notes',
        value: `-${fmtBHD(refundVatCredit)}`,
        sublabel: `${refundedInvoices.length} Refunded • Net: -${fmtBHD(refundNetCredit)}`,
        bg: [255, 241, 242],
        border: [254, 205, 211],
        text: [190, 18, 60],
      },
      {
        label: 'Net Output VAT Due (Box A)',
        value: fmtBHD(netOutputVatDue),
        sublabel: `Gross Billed Total: ${fmtBHD(grossGrandTotal)}`,
        bg: [248, 250, 252],
        border: [203, 213, 225],
        text: [15, 23, 42],
      },
    ],
  });

  if (resolvedInvoices.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No output VAT invoices match the active period or search criteria.', pageW / 2, y + 10, {
      align: 'center',
    });
    stampPageFooters(doc, pageW, pageH, marginX, `${shopName} • Output VAT Invoices PDF`);
    return doc.output('blob');
  }

  // ===========================================================================
  // PART 1: INVOICE-LEVEL OUTPUT VAT SCHEDULE
  // ===========================================================================
  const regCols = [
    { label: 'Date', w: 17, align: 'left' as const },
    { label: 'Invoice No.', w: 23, align: 'left' as const },
    { label: 'Customer', w: 33, align: 'left' as const },
    { label: 'Status', w: 16, align: 'center' as const },
    { label: 'Treatment', w: 22, align: 'left' as const },
    { label: 'Disc.', w: 14, align: 'right' as const },
    { label: 'Taxable Net', w: 18, align: 'right' as const },
    { label: 'Zero/Ex/OOS', w: 16.5, align: 'right' as const },
    { label: 'Rate', w: 9, align: 'center' as const },
    { label: 'Output VAT', w: 13.5, align: 'right' as const },
    { label: 'Total', w: 12, align: 'right' as const },
  ];
  const regXs: number[] = [];
  let rX = marginX;
  regCols.forEach((c) => {
    regXs.push(rX);
    rX += c.w;
  });

  const drawRegSectionHeader = (withTitle: boolean) => {
    if (withTitle) {
      if (y + 18 > bottomLimit) {
        doc.addPage();
        y = drawHeader(true);
      }
      doc.setFillColor(30, 41, 59);
      doc.rect(marginX, y, contentW, 6.2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(255, 255, 255);
      doc.text(
        `1. INVOICE-LEVEL OUTPUT VAT REGISTER (${resolvedInvoices.length} INVOICES)`,
        marginX + 2.5,
        y + 4.3
      );
      y += 6.2;
    }
    if (y + 10 > bottomLimit) {
      doc.addPage();
      y = drawHeader(true);
    }
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, contentW, 6.4, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4);
    doc.setTextColor(30, 41, 59);
    regCols.forEach((c, i) => {
      if (c.align === 'right') doc.text(c.label, regXs[i] + c.w - 1, y + 4.2, { align: 'right' });
      else if (c.align === 'center') doc.text(c.label, regXs[i] + c.w / 2, y + 4.2, { align: 'center' });
      else doc.text(c.label, regXs[i] + 1, y + 4.2);
    });
    y += 6.4;
  };

  drawRegSectionHeader(true);

  for (let i = 0; i < resolvedInvoices.length; i++) {
    const inv = resolvedInvoices[i];
    const isRef = inv.sale.status === 'refunded';
    const nonTaxable = roundBHD(inv.zeroRatedTotal + inv.exemptTotal + inv.outOfScopeTotal);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    const cellVals = [
      safePdfText(inv.invoiceDate),
      safePdfText(inv.sale.invoiceNumber),
      safePdfText(inv.customerName + (inv.customerTrn ? ` (TRN: ${inv.customerTrn})` : '')),
      inv.statusLabel,
      inv.treatmentTags.join(' + '),
      inv.totalDiscount > 0 ? `-${inv.totalDiscount.toFixed(3)}` : '0.000',
      inv.taxableNetTotal.toFixed(3),
      nonTaxable.toFixed(3),
      `${inv.effectiveVatRate}%`,
      inv.outputVatTotal.toFixed(3),
      inv.grandTotal.toFixed(3),
    ];
    const wrapped = cellVals.map((val, cIdx) =>
      doc.splitTextToSize(val, Math.max(5, regCols[cIdx].w - 1.8)) as string[]
    );
    const maxL = Math.max(1, ...wrapped.map((w) => w.length));
    const rowH = Math.max(5.0, maxL * 2.9 + 1.8);

    if (y + rowH > bottomLimit) {
      doc.addPage();
      y = drawHeader(true);
      drawRegSectionHeader(false);
    }

    if (i % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, contentW, rowH, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

    wrapped.forEach((lines, cIdx) => {
      const c = regCols[cIdx];
      const isBold = cIdx === 1 || cIdx === 9 || cIdx === 10;
      doc.setFont('helvetica', isBold ? 'bold' : 'normal');
      doc.setFontSize(5.5);
      if (isRef) doc.setTextColor(190, 18, 60);
      else if (cIdx === 9) doc.setTextColor(6, 95, 70);
      else doc.setTextColor(30, 41, 59);

      lines.forEach((ln, lIdx) => {
        const ly = y + 3.3 + lIdx * 2.9;
        if (c.align === 'right') doc.text(ln, regXs[cIdx] + c.w - 1, ly, { align: 'right' });
        else if (c.align === 'center') doc.text(ln, regXs[cIdx] + c.w / 2, ly, { align: 'center' });
        else doc.text(ln, regXs[cIdx] + 1, ly);
      });
    });

    y += rowH;
  }

  // Output VAT Register Summary Total Row
  const sumDiscAll = roundBHD(resolvedInvoices.reduce((s, r) => s + r.totalDiscount, 0));
  const sumNonTaxAll = roundBHD(grossZeroRated + grossExempt + grossOos);
  if (y + 7 > bottomLimit) {
    doc.addPage();
    y = drawHeader(true);
  }
  doc.setFillColor(226, 232, 240);
  doc.rect(marginX, y, contentW, 6.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.7);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `GROSS REGISTER TOTAL (${resolvedInvoices.length} docs • Net After Refunds Due: ${fmtBHD(netOutputVatDue)})`,
    regXs[0] + 1,
    y + 4.2
  );
  doc.text(`-${sumDiscAll.toFixed(3)}`, regXs[5] + regCols[5].w - 1, y + 4.2, { align: 'right' });
  doc.text(grossTaxableNet.toFixed(3), regXs[6] + regCols[6].w - 1, y + 4.2, { align: 'right' });
  doc.text(sumNonTaxAll.toFixed(3), regXs[7] + regCols[7].w - 1, y + 4.2, { align: 'right' });
  doc.text(grossOutputVat.toFixed(3), regXs[9] + regCols[9].w - 1, y + 4.2, { align: 'right' });
  doc.text(grossGrandTotal.toFixed(3), regXs[10] + regCols[10].w - 1, y + 4.2, { align: 'right' });
  y += 10;

  // ===========================================================================
  // PART 2: COMPLETE ITEM-LEVEL OUTPUT VAT BREAKDOWN BY INVOICE
  // ===========================================================================
  if (y + 22 > bottomLimit) {
    doc.addPage();
    y = drawHeader(true);
  }
  doc.setFillColor(30, 41, 59);
  doc.rect(marginX, y, contentW, 6.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(255, 255, 255);
  doc.text(
    `2. COMPLETE ITEM-LEVEL OUTPUT VAT BREAKDOWN (ALL ${resolvedInvoices.length} INVOICES)`,
    marginX + 2.5,
    y + 4.3
  );
  y += 8.2;

  // Item-level Output VAT Columns (sum = 194mm)
  const itemCols = [
    { label: '#', w: 6.5, align: 'center' as const },
    { label: 'Item Description / SKU / IMEI', w: 53.5, align: 'left' as const },
    { label: 'Qty', w: 9, align: 'center' as const },
    { label: 'Unit Price', w: 17.5, align: 'right' as const },
    { label: 'Discount', w: 16, align: 'right' as const },
    { label: 'VAT Class', w: 22.5, align: 'left' as const },
    { label: 'Taxable Base', w: 20, align: 'right' as const },
    { label: 'VAT %', w: 11.5, align: 'center' as const },
    { label: 'Output VAT', w: 17.5, align: 'right' as const },
    { label: 'Line Total', w: 20, align: 'right' as const },
  ];
  const itemXs: number[] = [];
  let iX = marginX;
  itemCols.forEach((c) => {
    itemXs.push(iX);
    iX += c.w;
  });

  const drawItemOutputHeader = (currY: number): number => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, currY, contentW, 6.0, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4);
    doc.setTextColor(30, 41, 59);
    itemCols.forEach((c, idx) => {
      if (c.align === 'right') doc.text(c.label, itemXs[idx] + c.w - 1, currY + 4.0, { align: 'right' });
      else if (c.align === 'center') doc.text(c.label, itemXs[idx] + c.w / 2, currY + 4.0, { align: 'center' });
      else doc.text(c.label, itemXs[idx] + 1, currY + 4.0);
    });
    return currY + 6.0;
  };

  for (let i = 0; i < resolvedInvoices.length; i++) {
    const inv = resolvedInvoices[i];
    const isRef = inv.sale.status === 'refunded';

    const invSubText =
      `#${i + 1} • ${safePdfText(inv.sale.invoiceNumber)} • Date: ${safePdfText(inv.invoiceDate)} • ` +
      `Customer: ${safePdfText(inv.customerName)} (${safePdfText(inv.customerPhone)})` +
      (inv.customerTrn ? ` • TRN: ${safePdfText(inv.customerTrn)}` : '') +
      ` • Status: ${inv.statusLabel} • ${inv.treatmentTags.join(' + ')}`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    const invSubLines = doc.splitTextToSize(invSubText, contentW - 4) as string[];
    const invSubH = Math.max(6.0, invSubLines.length * 3.1 + 2.4);

    if (y + invSubH + 12 > bottomLimit) {
      doc.addPage();
      y = drawHeader(true);
    }

    doc.setFillColor(isRef ? 255 : 239, isRef ? 241 : 246, isRef ? 242 : 255);
    doc.setDrawColor(isRef ? 253 : 191, isRef ? 164 : 219, isRef ? 175 : 254);
    doc.rect(marginX, y, contentW, invSubH, 'FD');
    doc.setTextColor(isRef ? 190 : 30, isRef ? 18 : 58, isRef ? 60 : 138);
    doc.text(invSubLines, marginX + 2, y + 3.7);
    y += invSubH;

    y = drawItemOutputHeader(y);

    if (inv.lines.length === 0) {
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, 5.2, 'S');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(5.8);
      doc.setTextColor(100, 116, 139);
      doc.text('No line items recorded.', marginX + 2, y + 3.5);
      y += 5.2;
    } else {
      for (let li = 0; li < inv.lines.length; li++) {
        const line = inv.lines[li];
        const descFull = line.descriptionLine
          ? `${safePdfText(line.productName)}\n${safePdfText(line.descriptionLine)}`
          : safePdfText(line.productName);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.5);
        const descLines = doc.splitTextToSize(descFull, itemCols[1].w - 2) as string[];
        const classLines = doc.splitTextToSize(line.treatmentLabel, itemCols[5].w - 2) as string[];
        const maxLines = Math.max(1, descLines.length, classLines.length);
        const rowH = Math.max(5.2, maxLines * 2.9 + 1.8);

        if (y + rowH > bottomLimit) {
          doc.addPage();
          y = drawHeader(true);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.2);
          doc.setTextColor(30, 41, 59);
          doc.text(`Output VAT Items — ${safePdfText(inv.sale.invoiceNumber)} (Continued)`, marginX, y + 2.6);
          y += 4;
          y = drawItemOutputHeader(y);
        }

        if (li % 2 === 1) {
          doc.setFillColor(250, 251, 253);
          doc.rect(marginX, y, contentW, rowH, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.rect(marginX, y, contentW, rowH, 'S');

        const ty = y + 3.4;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.6);
        doc.setTextColor(100, 116, 139);
        doc.text(String(line.index), itemXs[0] + itemCols[0].w / 2, ty, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(descLines[0] || '', itemXs[1] + 1, ty);
        if (descLines.length > 1) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.2);
          doc.setTextColor(100, 116, 139);
          doc.text(descLines.slice(1), itemXs[1] + 1, ty + 2.9);
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.6);
        doc.setTextColor(30, 41, 59);
        doc.text(String(line.qty), itemXs[2] + itemCols[2].w / 2, ty, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.text(line.unitPrice.toFixed(3), itemXs[3] + itemCols[3].w - 1, ty, { align: 'right' });

        doc.setTextColor(line.totalDiscount > 0 ? 190 : 148, line.totalDiscount > 0 ? 18 : 163, line.totalDiscount > 0 ? 60 : 184);
        doc.text(line.totalDiscount > 0 ? `-${line.totalDiscount.toFixed(3)}` : '0.000', itemXs[4] + itemCols[4].w - 1, ty, { align: 'right' });

        doc.setTextColor(51, 65, 85);
        doc.text(classLines, itemXs[5] + 1, ty);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(15, 23, 42);
        doc.text(line.taxableAmount.toFixed(3), itemXs[6] + itemCols[6].w - 1, ty, { align: 'right' });

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(line.vatRate > 0 ? 29 : 100, line.vatRate > 0 ? 78 : 116, line.vatRate > 0 ? 216 : 139);
        doc.text(`${line.vatRate}%`, itemXs[7] + itemCols[7].w / 2, ty, { align: 'center' });

        doc.setTextColor(isRef ? 190 : 6, isRef ? 18 : 95, isRef ? 60 : 70);
        doc.text(line.vatAmount.toFixed(3), itemXs[8] + itemCols[8].w - 1, ty, { align: 'right' });

        doc.setTextColor(15, 23, 42);
        doc.text(line.finalTotalInclVat.toFixed(3), itemXs[9] + itemCols[9].w - 1, ty, { align: 'right' });

        y += rowH;
      }
    }

    // Per-Invoice Output VAT Reconciliation Footer
    const footText =
      `Invoice Summary: Taxable Net ${fmtBHD(inv.taxableNetTotal)}  |  ` +
      `Zero-Rated ${fmtBHD(inv.zeroRatedTotal)}  |  ` +
      `Exempt ${fmtBHD(inv.exemptTotal)}  |  ` +
      `Discounts -${fmtBHD(inv.totalDiscount)}  |  ` +
      `${isRef ? 'Refund Credit VAT' : 'Output VAT'}: ${isRef ? '-' : ''}${fmtBHD(inv.outputVatTotal)}  |  ` +
      `Grand Total: ${fmtBHD(inv.grandTotal)}`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.9);
    const footLines = doc.splitTextToSize(footText, contentW - 4) as string[];
    const footH = Math.max(5.5, footLines.length * 3.0 + 2.0);
    if (y + footH > bottomLimit) {
      doc.addPage();
      y = drawHeader(true);
    }
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, contentW, footH, 'FD');
    doc.setTextColor(isRef ? 190 : 15, isRef ? 18 : 23, isRef ? 60 : 42);
    doc.text(footLines, marginX + 2, y + 3.5);
    y += footH + 3.5;
  }

  stampPageFooters(doc, pageW, pageH, marginX, `${shopName} • Output VAT Invoices PDF`);
  return doc.output('blob');
}
