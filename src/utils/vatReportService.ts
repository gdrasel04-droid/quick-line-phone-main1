import { jsPDF } from 'jspdf';
import {
  Sale,
  PurchaseOrder,
  Supplier,
  StoreSettings,
  VatManualAdjustment,
  PurchaseVatRecoveryOverride,
  ConsignmentBatch,
} from '../types';
import { formatBHD } from '../services/storage';
import { normalizeVatRatePercent, roundBHD } from './consignmentVat';

export interface SupplierVatSummary {
  supplierId: string;
  supplierName: string;
  trn: string;
  isRegistered: boolean;
  purchaseCount: number;
  poPurchaseCount?: number;
  consignmentPurchaseCount?: number;
  sourceTypes?: Array<'po' | 'consignment'>;
  netPurchases: number; // Excl. VAT
  totalInputVat: number; // Total VAT charged on invoices
  consignmentInputVat?: number;
  recoveryOverride: PurchaseVatRecoveryOverride;
  recoveryPercentage: number; // 0 - 100
  eligibleRecoverableVat: number; // Reclaimable amount
  nonRecoverableVat: number; // Blocked or disallowed amount
}

export interface VatReportCalculationResult {
  periodLabel: string;
  taxRate: number; // e.g. 10%
  // Output VAT (Sales)
  taxableSalesGross: number; // Incl. VAT
  taxableSalesNet: number; // Excl. VAT
  exemptSalesAmount: number; // Exempt / 0% VAT sales lines
  outputVatCollected: number;
  salesRefundCount: number;
  salesRefundAmount: number;
  salesRefundNetAmount: number;
  salesRefundVatCredit: number;
  netOutputVat: number; // outputVatCollected - salesRefundVatCredit

  // Input VAT (Purchases + Consignment Purchases)
  totalPurchasesGross: number; // Incl. VAT
  totalPurchasesNet: number; // Excl. VAT
  consignmentPurchasesNet: number;
  consignmentInputVatBilled: number;
  totalInputVatBilled: number;
  eligibleRecoverableInputVat: number;
  nonRecoverableInputVat: number;
  supplierSummaries: SupplierVatSummary[];

  // Adjustments & Net
  manualAdjustments: VatManualAdjustment[];
  totalVatAdjustmentsImpact: number; // +/- impact on payable

  estimatedNetVat: number; // netOutputVat - eligibleRecoverableInputVat + totalVatAdjustmentsImpact
  position: 'payable' | 'credit' | 'zero';
}

const VAT_RECOVERY_STORAGE_KEY = 'qlp_vat_recovery_overrides_v1';
const VAT_MANUAL_ADJUSTMENTS_KEY = 'qlp_vat_manual_adjustments_v1';

/**
 * Loads saved supplier VAT recovery overrides from localStorage.
 */
export function getSavedVatRecoveryOverrides(): Record<string, { override: PurchaseVatRecoveryOverride; customPercent?: number }> {
  try {
    const raw = localStorage.getItem(VAT_RECOVERY_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/**
 * Saves a supplier recovery override.
 */
export function saveVatRecoveryOverride(
  supplierIdOrPoId: string,
  override: PurchaseVatRecoveryOverride,
  customPercent = 100
): void {
  try {
    const map = getSavedVatRecoveryOverrides();
    map[supplierIdOrPoId] = { override, customPercent };
    localStorage.setItem(VAT_RECOVERY_STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn('Failed to save recovery override', err);
  }
}

/**
 * Loads manual VAT adjustments.
 */
export function getSavedVatManualAdjustments(targetShopId?: string): VatManualAdjustment[] {
  try {
    const raw = localStorage.getItem(VAT_MANUAL_ADJUSTMENTS_KEY);
    const list: VatManualAdjustment[] = raw ? JSON.parse(raw) : [];
    if (!targetShopId || targetShopId === 'all') return list;
    return list.filter((a) => a.shopId === targetShopId || (!a.shopId && targetShopId === 'branch_1'));
  } catch {
    return [];
  }
}

/**
 * Records a new manual VAT adjustment.
 */
export function saveVatManualAdjustment(adjustment: Omit<VatManualAdjustment, 'id' | 'createdAt'>): VatManualAdjustment {
  const newAdj: VatManualAdjustment = {
    ...adjustment,
    id: `vat_adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };

  try {
    const list = getSavedVatManualAdjustments();
    const updated = [newAdj, ...list];
    localStorage.setItem(VAT_MANUAL_ADJUSTMENTS_KEY, JSON.stringify(updated));
  } catch (err) {
    console.warn('Failed to save manual VAT adjustment', err);
  }

  return newAdj;
}

/**
 * Core VAT Report computation engine adhering to Bahrain NBR rules:
 * - Do not assume all purchase VAT is recoverable
 * - Separate registered suppliers with valid TRN from unregistered suppliers
 * - Incorporate credit notes & refunds
 * - Accurately compute estimated Net VAT Payable or Credit
 */
export function computeVatReport(params: {
  sales: Sale[];
  purchases: PurchaseOrder[];
  suppliers: Supplier[];
  settings: StoreSettings;
  periodLabel: string;
  consignmentBatches?: ConsignmentBatch[];
  startDate?: string;
  endDate?: string;
  shopId?: string;
}): VatReportCalculationResult {
  const {
    sales,
    purchases,
    suppliers,
    settings,
    periodLabel,
    consignmentBatches = [],
    startDate,
    endDate,
    shopId,
  } = params;

  const rawRate = Number(settings?.taxRate ?? 10);
  const taxRate = !isNaN(rawRate) && rawRate > 0 ? (rawRate < 1 ? Number((rawRate * 100).toFixed(2)) : rawRate) : 10;

  // Filter by date range if provided
  const filterByDate = (dateStr?: string) => {
    if (!dateStr) return true;
    const d = dateStr.slice(0, 10);
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const belongsToShop = (itemShopId?: string) => {
    if (!shopId || shopId === 'all') return true;
    if (!itemShopId) return shopId === 'branch_1';
    return itemShopId === shopId;
  };

  const periodSales = sales.filter((s) => {
    const d = s.date || s.createdAt;
    return belongsToShop(s.shopId) && filterByDate(d);
  });

  const periodPurchases = purchases.filter((p) => {
    const d = p.date || p.createdAt;
    return belongsToShop(p.shopId) && filterByDate(d);
  });

  const periodConsignmentBatches = (consignmentBatches || []).filter((b) => {
    const d = b.receivedDate || b.createdAt;
    return belongsToShop(b.shopId) && filterByDate(d);
  });

  // Supplier lookup map for TRN and registration
  const supplierMap = new Map<string, Supplier>();
  suppliers.forEach((s) => {
    supplierMap.set(s.id, s);
    if (s.companyName) supplierMap.set(s.companyName.toLowerCase().trim(), s);
  });

  // 1. Output VAT (Sales)
  // Box 1 accumulates ALL sales in the period (both active and refunded) while splitting taxable vs exempt items;
  // Box 4 accumulates refunded sales so Net Output VAT = Box 1 Output VAT - Box 4 Refund VAT Credit.
  let taxableSalesGross = 0;
  let taxableSalesNet = 0;
  let exemptSalesAmount = 0;
  let outputVatCollected = 0;
  let salesRefundCount = 0;
  let salesRefundAmount = 0;
  let salesRefundNetAmount = 0;
  let salesRefundVatCredit = 0;

  periodSales.forEach((sale) => {
    const gross = Number(sale.grandTotal) || 0;
    const vat = roundBHD(Number(sale.taxAmount || 0));
    const saleDisc = Math.max(0, Number(sale.discount) || 0);
    const net =
      typeof sale.subtotal === 'number' && !isNaN(sale.subtotal)
        ? Math.max(0, roundBHD(Number(sale.subtotal) - saleDisc))
        : Math.max(0, roundBHD(gross - vat));

    let saleTaxableNet = 0;
    let saleExemptNet = 0;

    if (Array.isArray(sale.items) && sale.items.length > 0) {
      const rawLineSum = sale.items.reduce((sum, it) => sum + (Number(it.total) || 0), 0);
      const scale = rawLineSum > 0 && net > 0 ? net / rawLineSum : 1;

      sale.items.forEach((it) => {
        const lineNet =
          typeof it.taxableAmount === 'number' && !isNaN(it.taxableAmount)
            ? roundBHD(Math.max(0, it.taxableAmount))
            : roundBHD((Number(it.total) || 0) * scale);
        const normalizedLineRate = normalizeVatRatePercent(it.taxRate);
        const itemVatRate =
          it.vatApplicable === false || it.taxRate === 0
            ? 0
            : normalizedLineRate > 0
            ? normalizedLineRate
            : vat > 0
            ? taxRate
            : 0;
        if (itemVatRate > 0 && vat > 0) {
          saleTaxableNet = roundBHD(saleTaxableNet + lineNet);
        } else {
          saleExemptNet = roundBHD(saleExemptNet + lineNet);
        }
      });

      // Keep taxable + exempt net reconciled cleanly to invoice net
      const diff = roundBHD(net - (saleTaxableNet + saleExemptNet));
      if (Math.abs(diff) > 0.0001) {
        if (vat > 0) {
          saleTaxableNet = roundBHD(saleTaxableNet + diff);
        } else {
          saleExemptNet = roundBHD(saleExemptNet + diff);
        }
      }
    } else if (vat > 0) {
      saleTaxableNet = net;
    } else {
      saleExemptNet = net;
    }

    taxableSalesGross += saleTaxableNet + vat;
    taxableSalesNet += saleTaxableNet;
    exemptSalesAmount += saleExemptNet;
    outputVatCollected += vat;

    if (sale.status === 'refunded') {
      salesRefundCount += 1;
      salesRefundAmount += gross;
      salesRefundNetAmount += net;
      salesRefundVatCredit += vat;
    }
  });

  const netOutputVat = Number((outputVatCollected - salesRefundVatCredit).toFixed(3));

  // 2. Input VAT (Purchases & Consignment Batches)
  const recoveryOverrides = getSavedVatRecoveryOverrides();
  const supplierAggregates = new Map<string, {
    supplierId: string;
    supplierName: string;
    trn: string;
    isRegistered: boolean;
    purchaseCount: number;
    poPurchaseCount: number;
    consignmentPurchaseCount: number;
    sourceTypes: Set<'po' | 'consignment'>;
    netPurchases: number;
    totalInputVat: number;
    consignmentInputVat: number;
  }>();

  let totalPurchasesGross = 0;
  let totalPurchasesNet = 0;
  let consignmentPurchasesNet = 0;
  let consignmentInputVatBilled = 0;
  let totalInputVatBilled = 0;

  periodPurchases.forEach((po) => {
    const gross = Number(po.grandTotal) || 0;
    const vat = Number(po.taxAmount) || 0;
    const net = Number(po.subtotal) || Math.max(0, gross - vat);

    totalPurchasesGross += gross;
    totalPurchasesNet += net;
    totalInputVatBilled += vat;

    const suppKey = po.supplierId || po.supplierName || 'Unknown Supplier';
    const profile = po.supplierId ? supplierMap.get(po.supplierId) : supplierMap.get((po.supplierName || '').toLowerCase().trim());
    const trn = (profile?.vatNumber || (po as any).supplierVatNumber || '').trim();
    const isRegistered = trn.length >= 8;

    const existing = supplierAggregates.get(suppKey) || {
      supplierId: po.supplierId || suppKey,
      supplierName: po.supplierName || profile?.companyName || 'Supplier',
      trn: trn || 'Unregistered / No TRN',
      isRegistered,
      purchaseCount: 0,
      poPurchaseCount: 0,
      consignmentPurchaseCount: 0,
      sourceTypes: new Set<'po' | 'consignment'>(),
      netPurchases: 0,
      totalInputVat: 0,
      consignmentInputVat: 0,
    };

    existing.purchaseCount += 1;
    existing.poPurchaseCount += 1;
    existing.sourceTypes.add('po');
    existing.netPurchases += net;
    existing.totalInputVat += vat;
    supplierAggregates.set(suppKey, existing);
  });

  // Add Consignment Batches (recorded in consignment_batches, never duplicated in POs)
  periodConsignmentBatches.forEach((batch) => {
    const qty = Number(batch.initialQuantity) || 0;
    const net =
      typeof batch.totalPurchaseExclVat === 'number' && !isNaN(batch.totalPurchaseExclVat)
        ? Number(batch.totalPurchaseExclVat)
        : Number((Number(batch.unitCostExclVat || 0) * qty).toFixed(3));
    const vat = batch.vatApplicable
      ? typeof batch.totalPurchaseVat === 'number' && !isNaN(batch.totalPurchaseVat)
        ? Number(batch.totalPurchaseVat)
        : Number((Number(batch.purchaseVatPerUnit || 0) * qty).toFixed(3))
      : 0;
    const gross =
      typeof batch.totalPurchaseInclVat === 'number' && !isNaN(batch.totalPurchaseInclVat)
        ? Number(batch.totalPurchaseInclVat)
        : Number((net + vat).toFixed(3));

    totalPurchasesGross += gross;
    totalPurchasesNet += net;
    consignmentPurchasesNet += net;
    consignmentInputVatBilled += vat;
    totalInputVatBilled += vat;

    const suppKey = batch.supplierId || batch.supplierName || 'Consignment Supplier';
    const profile = batch.supplierId
      ? supplierMap.get(batch.supplierId)
      : supplierMap.get((batch.supplierName || '').toLowerCase().trim());
    const trn = (profile?.vatNumber || (batch as any).supplierVatNumber || '').trim();
    const isRegistered = trn.length >= 8;

    const existing = supplierAggregates.get(suppKey) || {
      supplierId: batch.supplierId || suppKey,
      supplierName: batch.supplierName || profile?.companyName || 'Consignment Supplier',
      trn: trn || 'Unregistered / No TRN',
      isRegistered,
      purchaseCount: 0,
      poPurchaseCount: 0,
      consignmentPurchaseCount: 0,
      sourceTypes: new Set<'po' | 'consignment'>(),
      netPurchases: 0,
      totalInputVat: 0,
      consignmentInputVat: 0,
    };

    existing.purchaseCount += 1;
    existing.consignmentPurchaseCount += 1;
    existing.sourceTypes.add('consignment');
    existing.netPurchases += net;
    existing.totalInputVat += vat;
    existing.consignmentInputVat += vat;
    supplierAggregates.set(suppKey, existing);
  });

  let eligibleRecoverableInputVat = 0;
  let nonRecoverableInputVat = 0;

  const supplierSummaries: SupplierVatSummary[] = Array.from(supplierAggregates.values()).map((agg) => {
    const saved = recoveryOverrides[agg.supplierId];
    // DO NOT ASSUME ALL PURCHASE VAT IS RECOVERABLE:
    // If supplier is NOT registered with TRN -> default to 0% recoverable.
    // If registered -> default to 100% recoverable unless overridden by user.
    let override: PurchaseVatRecoveryOverride = saved?.override || (agg.isRegistered ? 'fully_recoverable' : 'non_recoverable');
    let percent = 100;

    if (override === 'non_recoverable') {
      percent = 0;
    } else if (override === 'custom') {
      percent = typeof saved?.customPercent === 'number' ? Math.min(100, Math.max(0, saved.customPercent)) : 50;
    } else {
      percent = 100;
    }

    const recoverable = Number((agg.totalInputVat * (percent / 100)).toFixed(3));
    const nonRecoverable = Number((agg.totalInputVat - recoverable).toFixed(3));

    eligibleRecoverableInputVat += recoverable;
    nonRecoverableInputVat += nonRecoverable;

    return {
      supplierId: agg.supplierId,
      supplierName: agg.supplierName,
      trn: agg.trn,
      isRegistered: agg.isRegistered,
      purchaseCount: agg.purchaseCount,
      poPurchaseCount: agg.poPurchaseCount,
      consignmentPurchaseCount: agg.consignmentPurchaseCount,
      sourceTypes: Array.from(agg.sourceTypes),
      netPurchases: Number(agg.netPurchases.toFixed(3)),
      totalInputVat: Number(agg.totalInputVat.toFixed(3)),
      consignmentInputVat: Number(agg.consignmentInputVat.toFixed(3)),
      recoveryOverride: override,
      recoveryPercentage: percent,
      eligibleRecoverableVat: recoverable,
      nonRecoverableVat: nonRecoverable,
    };
  });

  eligibleRecoverableInputVat = Number(eligibleRecoverableInputVat.toFixed(3));
  nonRecoverableInputVat = Number(nonRecoverableInputVat.toFixed(3));

  // 3. Manual Adjustments
  const allManualAdjustments = getSavedVatManualAdjustments(shopId).filter((a) => filterByDate(a.date));
  let totalVatAdjustmentsImpact = 0;
  allManualAdjustments.forEach((adj) => {
    if (adj.direction === 'increase_payable') {
      totalVatAdjustmentsImpact += Number(adj.amount) || 0;
    } else {
      totalVatAdjustmentsImpact -= Number(adj.amount) || 0;
    }
  });
  totalVatAdjustmentsImpact = Number(totalVatAdjustmentsImpact.toFixed(3));

  // 4. Net VAT Position = Net Output VAT - Eligible Recoverable Input VAT + Adjustments
  const estimatedNetVat = Number((netOutputVat - eligibleRecoverableInputVat + totalVatAdjustmentsImpact).toFixed(3));
  const position = estimatedNetVat > 0 ? 'payable' : estimatedNetVat < 0 ? 'credit' : 'zero';

  return {
    periodLabel,
    taxRate,
    taxableSalesGross: Number(taxableSalesGross.toFixed(3)),
    taxableSalesNet: Number(taxableSalesNet.toFixed(3)),
    exemptSalesAmount: Number(exemptSalesAmount.toFixed(3)),
    outputVatCollected: Number(outputVatCollected.toFixed(3)),
    salesRefundCount,
    salesRefundAmount: Number(salesRefundAmount.toFixed(3)),
    salesRefundNetAmount: Number(salesRefundNetAmount.toFixed(3)),
    salesRefundVatCredit: Number(salesRefundVatCredit.toFixed(3)),
    netOutputVat,
    totalPurchasesGross: Number(totalPurchasesGross.toFixed(3)),
    totalPurchasesNet: Number(totalPurchasesNet.toFixed(3)),
    consignmentPurchasesNet: Number(consignmentPurchasesNet.toFixed(3)),
    consignmentInputVatBilled: Number(consignmentInputVatBilled.toFixed(3)),
    totalInputVatBilled: Number(totalInputVatBilled.toFixed(3)),
    eligibleRecoverableInputVat,
    nonRecoverableInputVat,
    supplierSummaries,
    manualAdjustments: allManualAdjustments,
    totalVatAdjustmentsImpact,
    estimatedNetVat,
    position,
  };
}

/**
 * Exports comprehensive VAT Return data to CSV / Excel spreadsheet.
 */
export function exportVatReportToCsv(result: VatReportCalculationResult, filename = 'bahrain_vat_return_report.csv'): void {
  const lines: string[] = [];

  lines.push(`"BAHRAIN VAT DECLARATION & TAX RETURN REPORT"`);
  lines.push(`"Reporting Period:","${result.periodLabel}"`);
  lines.push(`"Standard Tax Rate:","${result.taxRate}%"`);
  lines.push(`"Generated:","${new Date().toLocaleString()}"`);
  lines.push('');

  lines.push(`"1. OUTPUT TAX (SALES & SUPPLIES)"`);
  lines.push(`"Description","Net Sales (BHD)","VAT Rate","Output VAT (BHD)"`);
  lines.push(`"Standard Rated Sales","${result.taxableSalesNet.toFixed(3)}","${result.taxRate}%","${result.outputVatCollected.toFixed(3)}"`);
  lines.push(`"Exempt / 0% Sales & Supplies","${result.exemptSalesAmount.toFixed(3)}","0%","0.000"`);
  lines.push(`"Less: Sales Returns & Credit Notes","${result.salesRefundNetAmount.toFixed(3)}","${result.taxRate}%","-${result.salesRefundVatCredit.toFixed(3)}"`);
  lines.push(`"Net Output Tax Due","${(result.taxableSalesNet - result.salesRefundNetAmount).toFixed(3)}","${result.taxRate}%","${result.netOutputVat.toFixed(3)}"`);
  lines.push('');

  lines.push(`"2. INPUT TAX (PURCHASES & CONSIGNMENT RECEIPTS)"`);
  lines.push(`"Description","Net Cost (BHD)","Total Input Tax","Recoverable Input Tax (BHD)","Non-Recoverable Input Tax (BHD)"`);
  lines.push(`"Total Inward Supplies (incl. Consignment: ${result.consignmentPurchasesNet.toFixed(3)} BHD / VAT: ${result.consignmentInputVatBilled.toFixed(3)} BHD)","${result.totalPurchasesNet.toFixed(3)}","${result.totalInputVatBilled.toFixed(3)}","${result.eligibleRecoverableInputVat.toFixed(3)}","${result.nonRecoverableInputVat.toFixed(3)}"`);
  lines.push('');

  lines.push(`"3. SUPPLIER-WISE INPUT VAT AUDIT"`);
  lines.push(`"Supplier Name","Source","TRN Number","Registration Status","Bills/Batches","Net Purchases (BHD)","Input VAT (BHD)","Recovery %","Eligible VAT (BHD)","Non-Recoverable (BHD)"`);
  result.supplierSummaries.forEach((s) => {
    const srcLabel = (s.sourceTypes || []).map((t) => (t === 'consignment' ? 'Consignment' : 'PO')).join(' + ') || 'PO';
    lines.push(
      `"${s.supplierName.replace(/"/g, '""')}","${srcLabel}","${s.trn}","${s.isRegistered ? 'Registered' : 'Unregistered'}","${s.purchaseCount}","${s.netPurchases.toFixed(3)}","${s.totalInputVat.toFixed(3)}","${s.recoveryPercentage}%","${s.eligibleRecoverableVat.toFixed(3)}","${s.nonRecoverableVat.toFixed(3)}"`
    );
  });
  lines.push('');

  lines.push(`"4. NET VAT POSITION & ASSESSMENT"`);
  lines.push(`"Metric","Amount (BHD)"`);
  lines.push(`"Net Output Tax Due","${result.netOutputVat.toFixed(3)}"`);
  lines.push(`"Less: Eligible Recoverable Input Tax","-${result.eligibleRecoverableInputVat.toFixed(3)}"`);
  lines.push(`"VAT Adjustments (Net)","${result.totalVatAdjustmentsImpact.toFixed(3)}"`);
  lines.push(
    `"${result.position === 'payable' ? 'ESTIMATED NET VAT PAYABLE TO NBR' : result.position === 'credit' ? 'ESTIMATED NET VAT CREDIT (REFUNDABLE)' : 'NET VAT POSITION'}","${result.estimatedNetVat.toFixed(3)}"`
  );

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generates an official Bahrain NBR Standard Tax Return Form PDF (A4 format).
 */
export async function generateVatReturnPdfBlob(params: {
  result: VatReportCalculationResult;
  settings: StoreSettings;
  shopName: string;
  shopCr?: string;
  shopVatNumber?: string;
}): Promise<Blob> {
  const { result, settings, shopName, shopCr = '', shopVatNumber = '' } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const contentW = pageW - marginX * 2;

  let y = 12;

  // Header Box
  doc.setFillColor(15, 23, 42); // slate-900
  doc.roundedRect(marginX, y, contentW, 28, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text('KINGDOM OF BAHRAIN — VAT RETURN & TAX AUDIT DECLARATION', marginX + 5, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const crPart = shopCr ? `   |   CR Number: ${shopCr}` : '';
  const trnPart = shopVatNumber ? `VAT Registration No (TRN): ${shopVatNumber}   |   ` : '';
  doc.text(`Taxable Entity: ${(shopName || '').toUpperCase()}${crPart}`, marginX + 5, y + 14.5);
  doc.text(`${trnPart}Tax Period: ${result.periodLabel}`, marginX + 5, y + 20);
  doc.text(`Standard VAT Rate: ${result.taxRate}%   |   Executive Regulation: Decree-Law No. (48) of 2018`, marginX + 5, y + 25);

  y += 33;

  // Key KPI Cards (3 boxes)
  const boxW = (contentW - 6) / 3;

  // Box 1: Output VAT
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(marginX, y, boxW, 18, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(21, 128, 61);
  doc.text('1. TOTAL OUTPUT VAT (SALES)', marginX + 3, y + 5);
  doc.setFontSize(10.5);
  doc.text(formatBHD(result.netOutputVat), marginX + 3, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text(`Taxable Sales: ${formatBHD(result.taxableSalesNet)}`, marginX + 3, y + 16);

  // Box 2: Recoverable Input VAT
  const b2X = marginX + boxW + 3;
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(b2X, y, boxW, 18, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(29, 78, 216);
  doc.text('2. RECOVERABLE INPUT VAT', b2X + 3, y + 5);
  doc.setFontSize(10.5);
  doc.text(formatBHD(result.eligibleRecoverableInputVat), b2X + 3, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text(`Disallowed VAT: ${formatBHD(result.nonRecoverableInputVat)}`, b2X + 3, y + 16);

  // Box 3: Net VAT Payable / Credit
  const b3X = marginX + (boxW + 3) * 2;
  const isPayable = result.position === 'payable';
  if (isPayable) {
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(254, 202, 202);
  } else {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
  }
  doc.roundedRect(b3X, y, boxW, 18, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  if (isPayable) {
    doc.setTextColor(185, 28, 28);
  } else {
    doc.setTextColor(6, 95, 70);
  }
  doc.text(isPayable ? '3. NET VAT PAYABLE TO NBR' : '3. NET VAT REFUND CREDIT', b3X + 3, y + 5);
  doc.setFontSize(11);
  doc.text(formatBHD(Math.abs(result.estimatedNetVat)), b3X + 3, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text(isPayable ? 'Status: Payment Due' : 'Status: Carry Forward Credit', b3X + 3, y + 16);

  y += 23;

  // Formal NBR Return Table (Box by Box)
  doc.setFillColor(30, 41, 59);
  doc.rect(marginX, y, contentW, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('OFFICIAL NBR TAX RETURN CALCULATION BREAKDOWN', marginX + 3, y + 4.5);
  y += 6.5;

  const drawReturnRow = (boxNo: string, title: string, amountNet: string, vatAmount: string, isTotal = false) => {
    if (isTotal) {
      doc.setFillColor(241, 245, 249);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.rect(marginX, y, contentW, 6, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, y + 6, marginX + contentW, y + 6);

    doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
    doc.setFontSize(7);
    if (isTotal) {
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setTextColor(71, 85, 105);
    }

    doc.text(boxNo, marginX + 2, y + 4.2);
    doc.text(title, marginX + 16, y + 4.2);
    doc.text(amountNet, marginX + 130, y + 4.2, { align: 'right' });
    doc.text(vatAmount, marginX + contentW - 3, y + 4.2, { align: 'right' });
    y += 6;
  };

  drawReturnRow('Box 1', `Standard-rated Sales (Taxable at ${result.taxRate}%)`, formatBHD(result.taxableSalesNet), formatBHD(result.outputVatCollected));
  drawReturnRow('Box 2', 'Zero-rated Sales & Supplies (Domestic)', '0.000 BHD', '0.000 BHD');
  drawReturnRow('Box 3', 'Exempt / Non-VAT Supplies', formatBHD(result.exemptSalesAmount), '0.000 BHD');
  drawReturnRow('Box 4', 'Sales Returns & Credit Notes Adjustments', formatBHD(result.salesRefundNetAmount), `-${formatBHD(result.salesRefundVatCredit)}`);
  drawReturnRow('Total', 'TOTAL OUTPUT TAX DUE (A)', formatBHD(result.taxableSalesNet - result.salesRefundNetAmount), formatBHD(result.netOutputVat), true);

  y += 2;
  drawReturnRow('Box 5', 'Total Inward Supplies (PO + Consignment)', formatBHD(result.totalPurchasesNet), formatBHD(result.totalInputVatBilled));
  drawReturnRow('Box 6', 'Disallowed / Non-Recoverable Input Tax (Blocked / Unregistered)', formatBHD(result.totalPurchasesNet * (result.nonRecoverableInputVat / Math.max(1, result.totalInputVatBilled))), `-${formatBHD(result.nonRecoverableInputVat)}`);
  drawReturnRow('Box 7', 'Eligible Recoverable Input Tax on Purchases', formatBHD(result.totalPurchasesNet * (result.eligibleRecoverableInputVat / Math.max(1, result.totalInputVatBilled))), formatBHD(result.eligibleRecoverableInputVat));
  drawReturnRow('Total', 'TOTAL ELIGIBLE RECOVERABLE INPUT TAX (B)', '-', formatBHD(result.eligibleRecoverableInputVat), true);

  y += 2;
  drawReturnRow('Box 8', 'Bad Debt & Manual Prior-Period VAT Adjustments (C)', '-', formatBHD(result.totalVatAdjustmentsImpact));
  drawReturnRow('NET', isPayable ? 'ESTIMATED NET VAT PAYABLE (A - B + C)' : 'ESTIMATED NET VAT CREDIT DUE (A - B + C)', '-', formatBHD(result.estimatedNetVat), true);

  y += 5;

  // Supplier-wise Input VAT Audit Table
  doc.setFillColor(30, 41, 59);
  doc.rect(marginX, y, contentW, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('SUPPLIER-WISE INPUT TAX RECOVERY AUDIT (EXECUTIVE REGULATIONS)', marginX + 3, y + 4.2);
  y += 6;

  doc.setFillColor(248, 250, 252);
  doc.rect(marginX, y, contentW, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Supplier Name', marginX + 2, y + 3.8);
  doc.text('TRN Number', marginX + 50, y + 3.8);
  doc.text('Status', marginX + 86, y + 3.8);
  doc.text('Net Purchases', marginX + 116, y + 3.8, { align: 'right' });
  doc.text('Input VAT', marginX + 138, y + 3.8, { align: 'right' });
  doc.text('Recovery', marginX + 158, y + 3.8, { align: 'right' });
  doc.text('Eligible Recoverable', marginX + contentW - 2, y + 3.8, { align: 'right' });
  y += 5.5;

  result.supplierSummaries.slice(0, 10).forEach((s) => {
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, y + 5, marginX + contentW, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(15, 23, 42);

    doc.text(s.supplierName.slice(0, 26), marginX + 2, y + 3.5);
    doc.text(s.trn.slice(0, 18), marginX + 50, y + 3.5);
    doc.text(s.isRegistered ? 'Verified ✓' : 'Unregistered', marginX + 86, y + 3.5);
    doc.text(formatBHD(s.netPurchases), marginX + 116, y + 3.5, { align: 'right' });
    doc.text(formatBHD(s.totalInputVat), marginX + 138, y + 3.5, { align: 'right' });
    doc.text(`${s.recoveryPercentage}%`, marginX + 158, y + 3.5, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatBHD(s.eligibleRecoverableVat), marginX + contentW - 2, y + 3.5, { align: 'right' });
    y += 5;
  });

  // Regulatory Declaration & Signatures
  y = Math.max(y + 8, pageH - 42);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentW, 26, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(30, 41, 59);
  doc.text('STATUTORY DECLARATION UNDER BAHRAIN VAT LEGISLATION:', marginX + 3, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'I hereby declare that the particulars given in this tax return and supplier audit schedule are true, correct, and complete in accordance with Decree-Law No. (48) of 2018 on Value Added Tax.',
    marginX + 3,
    y + 9
  );

  doc.setDrawColor(203, 213, 225);
  doc.line(marginX + 3, y + 18, marginX + 60, y + 18);
  doc.line(marginX + contentW - 60, y + 18, marginX + contentW - 3, y + 18);

  doc.text('Authorized Signatory & Stamp', marginX + 3, y + 22);
  doc.text('Date of Filing & Submission', marginX + contentW - 60, y + 22);

  // Footer page stamp
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `${shopName} • Bahrain NBR VAT Declaration Report • Generated on ${new Date().toLocaleString()}`,
    pageW / 2,
    pageH - 4,
    { align: 'center' }
  );

  return doc.output('blob');
}
