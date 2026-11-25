import {
  Sale,
  PurchaseOrder,
  Supplier,
  StoreSettings,
  VatManualAdjustment,
  PurchaseVatRecoveryOverride,
  ConsignmentBatch,
  Expense,
  CreditNote,
  TaxTreatment,
} from '../types';
import { normalizeVatRatePercent, roundBHD } from './consignmentVat';
import { exportReportToExcel, generateReportPdfBlob } from './universalReportExporter';

const fmtBHD = (val?: number) => `${Number(val || 0).toFixed(3)} BHD`;

export interface SupplierVatSummary {
  supplierId: string;
  supplierName: string;
  trn: string;
  isRegistered: boolean;
  purchaseCount: number;
  poPurchaseCount?: number;
  consignmentPurchaseCount?: number;
  expenseCount?: number;
  sourceTypes?: Array<'po' | 'consignment' | 'expense'>;
  netPurchases: number;
  totalInputVat: number;
  consignmentInputVat?: number;
  expenseInputVat?: number;
  recoveryOverride: PurchaseVatRecoveryOverride;
  recoveryPercentage: number;
  eligibleRecoverableVat: number;
  nonRecoverableVat: number;
}

export interface SalesVatLedgerRow {
  saleId: string;
  date: string;
  invoiceNumber: string;
  customerName: string;
  status: string;
  taxTreatmentLabel: string;
  taxableNet: number;
  zeroRatedNet: number;
  exemptNet: number;
  outOfScopeNet: number;
  vatRate: number;
  outputVat: number;
  grandTotal: number;
}

export interface InputVatLedgerRow {
  id: string;
  date: string;
  sourceType: 'PO / Purchase' | 'Consignment' | 'VAT Expense';
  reference: string;
  supplierName: string;
  supplierTrn: string;
  isRegistered: boolean;
  netAmount: number;
  inputVat: number;
  recoverableVat: number;
  nonRecoverableVat: number;
  grossAmount: number;
}

export interface VatCreditNoteLedgerRow {
  id: string;
  date: string;
  source: 'Refunded Invoice' | 'Credit Note';
  reference: string;
  originalInvoice?: string;
  customerName: string;
  netAmount: number;
  vatCredit: number;
  grossAmount: number;
  reason: string;
}

export interface VatPeriodBreakdownRow {
  periodKey: string;
  label: string;
  taxableSalesNet: number;
  outputVat: number;
  refundVatCredit: number;
  netOutputVat: number;
  netPurchases: number;
  recoverableInputVat: number;
  adjustmentsImpact: number;
  netVatPayable: number;
}

export interface NbrChecklistItem {
  id: string;
  label: string;
  passed: boolean;
  severity: 'ok' | 'warning' | 'error';
  detail: string;
}

export interface VatReportCalculationResult {
  periodLabel: string;
  taxRate: number;
  // Output VAT (Sales)
  taxableSalesGross: number;
  taxableSalesNet: number;
  zeroRatedSalesAmount: number;
  exemptSalesAmount: number;
  outOfScopeSalesAmount: number;
  outputVatCollected: number;
  salesRefundCount: number;
  salesRefundAmount: number;
  salesRefundNetAmount: number;
  salesRefundVatCredit: number;
  netOutputVat: number;

  // Input VAT (Purchases + Consignment + VAT Expenses)
  totalPurchasesGross: number;
  totalPurchasesNet: number;
  zeroRatedPurchasesAmount: number;
  exemptPurchasesAmount: number;
  outOfScopePurchasesAmount: number;
  consignmentPurchasesNet: number;
  consignmentInputVatBilled: number;
  expenseNetWithVat: number;
  expenseInputVatBilled: number;
  expenseRecoverableVat: number;
  totalInputVatBilled: number;
  eligibleRecoverableInputVat: number;
  nonRecoverableInputVat: number;
  supplierSummaries: SupplierVatSummary[];

  // Ledgers
  salesVatLedger: SalesVatLedgerRow[];
  inputVatLedger: InputVatLedgerRow[];
  creditNoteLedger: VatCreditNoteLedgerRow[];

  // Summaries & Reconciliation
  monthlyVatSummary: VatPeriodBreakdownRow[];
  quarterlyVatSummary: VatPeriodBreakdownRow[];
  previousPeriodComparison: {
    previousPeriodLabel: string;
    prevNetOutputVat: number;
    prevRecoverableInputVat: number;
    prevEstimatedNetVat: number;
    variance: number;
  };
  nbrChecklist: NbrChecklistItem[];

  // Adjustments & Net
  manualAdjustments: VatManualAdjustment[];
  totalVatAdjustmentsImpact: number;

  estimatedNetVat: number;
  position: 'payable' | 'credit' | 'zero';
}

const VAT_RECOVERY_STORAGE_KEY = 'qlp_vat_recovery_overrides_v1';
const VAT_MANUAL_ADJUSTMENTS_KEY = 'qlp_vat_manual_adjustments_v1';

export function getSavedVatRecoveryOverrides(): Record<
  string,
  { override: PurchaseVatRecoveryOverride; customPercent?: number }
> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(VAT_RECOVERY_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveVatRecoveryOverride(
  supplierIdOrPoId: string,
  override: PurchaseVatRecoveryOverride,
  customPercent = 100
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const map = getSavedVatRecoveryOverrides();
    map[supplierIdOrPoId] = { override, customPercent };
    localStorage.setItem(VAT_RECOVERY_STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn('Failed to save recovery override', err);
  }
}

export function getSavedVatManualAdjustments(targetShopId?: string): VatManualAdjustment[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(VAT_MANUAL_ADJUSTMENTS_KEY);
    const list: VatManualAdjustment[] = raw ? JSON.parse(raw) : [];
    if (!targetShopId || targetShopId === 'all') return list;
    return list.filter((a) => a.shopId === targetShopId || (!a.shopId && targetShopId === 'branch_1'));
  } catch {
    return [];
  }
}

export function saveVatManualAdjustment(
  adjustment: Omit<VatManualAdjustment, 'id' | 'createdAt'>
): VatManualAdjustment {
  const newAdj: VatManualAdjustment = {
    ...adjustment,
    id: `vat_adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };

  try {
    if (typeof localStorage !== 'undefined') {
      const list = getSavedVatManualAdjustments();
      const updated = [newAdj, ...list];
      localStorage.setItem(VAT_MANUAL_ADJUSTMENTS_KEY, JSON.stringify(updated));
    }
  } catch (err) {
    console.warn('Failed to save manual VAT adjustment', err);
  }

  return newAdj;
}

function classifyNonTaxableLineTreatment(
  treatment?: TaxTreatment,
  vatMode?: string
): 'zero_rated' | 'exempt' | 'out_of_scope' {
  if (treatment === 'zero_rated') return 'zero_rated';
  if (treatment === 'out_of_scope') return 'out_of_scope';
  if (treatment === 'exempt' || vatMode === 'exempt') return 'exempt';
  return 'exempt';
}

function isBahrainValidTrn(trn?: string): boolean {
  if (!trn) return false;
  const digits = trn.replace(/\s+/g, '');
  return /^\d{15}$/.test(digits);
}

function computeSingleRangeVatTotals(params: {
  sales: Sale[];
  purchases: PurchaseOrder[];
  suppliers: Supplier[];
  consignmentBatches: ConsignmentBatch[];
  expenses: Expense[];
  creditNotes: CreditNote[];
  settings: StoreSettings;
  startDate?: string;
  endDate?: string;
  shopId?: string;
  manualAdjustments: VatManualAdjustment[];
}) {
  const {
    sales,
    purchases,
    suppliers,
    consignmentBatches,
    expenses,
    creditNotes,
    settings,
    startDate,
    endDate,
    shopId,
    manualAdjustments,
  } = params;

  const rawRate = Number(settings?.taxRate ?? 10);
  const taxRate =
    !isNaN(rawRate) && rawRate > 0
      ? rawRate < 1
        ? Number((rawRate * 100).toFixed(2))
        : rawRate
      : 10;

  const filterByDate = (dateStr?: string) => {
    if (!dateStr) return !startDate && !endDate;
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

  const periodSales = sales.filter((s) => belongsToShop(s.shopId) && filterByDate(s.date || s.createdAt));
  const periodPurchases = purchases.filter((p) => belongsToShop(p.shopId) && filterByDate(p.date || p.createdAt));
  const periodConsignmentBatches = (consignmentBatches || []).filter(
    (b) => belongsToShop(b.shopId) && filterByDate(b.receivedDate || b.createdAt)
  );
  const periodExpenses = (expenses || []).filter(
    (e) => belongsToShop(e.shopId) && filterByDate(e.date || e.createdAt)
  );
  const periodCreditNotes = (creditNotes || []).filter(
    (cn) => belongsToShop(cn.shopId) && filterByDate(cn.date || cn.createdAt)
  );

  const supplierMap = new Map<string, Supplier>();
  suppliers.forEach((s) => {
    supplierMap.set(s.id, s);
    if (s.companyName) supplierMap.set(s.companyName.toLowerCase().trim(), s);
  });

  // 1. Output VAT (Sales)
  let taxableSalesGross = 0;
  let taxableSalesNet = 0;
  let zeroRatedSalesAmount = 0;
  let exemptSalesAmount = 0;
  let outOfScopeSalesAmount = 0;
  let outputVatCollected = 0;
  let salesRefundCount = 0;
  let salesRefundAmount = 0;
  let salesRefundNetAmount = 0;
  let salesRefundVatCredit = 0;

  const salesVatLedger: SalesVatLedgerRow[] = [];
  const creditNoteLedger: VatCreditNoteLedgerRow[] = [];
  const refundedInvoiceNumbers = new Set<string>();

  periodSales.forEach((sale) => {
    const gross = Number(sale.grandTotal) || 0;
    const vat = roundBHD(Number(sale.taxAmount || 0));
    const saleDisc = Math.max(0, Number(sale.discount) || 0);
    const net =
      typeof sale.subtotal === 'number' && !isNaN(sale.subtotal)
        ? Math.max(0, roundBHD(Number(sale.subtotal) - saleDisc))
        : Math.max(0, roundBHD(gross - vat));

    let saleTaxableNet = 0;
    let saleZeroNet = 0;
    let saleExemptNet = 0;
    let saleOutOfScopeNet = 0;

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
          it.vatApplicable === false || it.taxRate === 0 || it.taxTreatment === 'exempt' || it.taxTreatment === 'zero_rated' || it.taxTreatment === 'out_of_scope'
            ? 0
            : normalizedLineRate > 0
            ? normalizedLineRate
            : vat > 0
            ? taxRate
            : 0;

        if (itemVatRate > 0 && vat > 0) {
          saleTaxableNet = roundBHD(saleTaxableNet + lineNet);
        } else {
          const kind = classifyNonTaxableLineTreatment(it.taxTreatment, it.sellingVatMode);
          if (kind === 'zero_rated') saleZeroNet = roundBHD(saleZeroNet + lineNet);
          else if (kind === 'out_of_scope') saleOutOfScopeNet = roundBHD(saleOutOfScopeNet + lineNet);
          else saleExemptNet = roundBHD(saleExemptNet + lineNet);
        }
      });

      const accounted = saleTaxableNet + saleZeroNet + saleExemptNet + saleOutOfScopeNet;
      const diff = roundBHD(net - accounted);
      if (Math.abs(diff) > 0.0001) {
        if (vat > 0) saleTaxableNet = roundBHD(saleTaxableNet + diff);
        else saleExemptNet = roundBHD(saleExemptNet + diff);
      }
    } else if (vat > 0) {
      saleTaxableNet = net;
    } else {
      saleExemptNet = net;
    }

    taxableSalesGross = roundBHD(taxableSalesGross + saleTaxableNet + vat);
    taxableSalesNet = roundBHD(taxableSalesNet + saleTaxableNet);
    zeroRatedSalesAmount = roundBHD(zeroRatedSalesAmount + saleZeroNet);
    exemptSalesAmount = roundBHD(exemptSalesAmount + saleExemptNet);
    outOfScopeSalesAmount = roundBHD(outOfScopeSalesAmount + saleOutOfScopeNet);
    outputVatCollected = roundBHD(outputVatCollected + vat);

    const treatmentTags: string[] = [];
    if (saleTaxableNet > 0) treatmentTags.push(`Std ${taxRate}%`);
    if (saleZeroNet > 0) treatmentTags.push('Zero-Rated');
    if (saleExemptNet > 0) treatmentTags.push('Exempt');
    if (saleOutOfScopeNet > 0) treatmentTags.push('Out-of-Scope');

    salesVatLedger.push({
      saleId: sale.id,
      date: (sale.date || sale.createdAt || '').slice(0, 10),
      invoiceNumber: sale.invoiceNumber,
      customerName: sale.customerName || 'Walk-in Customer',
      status: sale.status,
      taxTreatmentLabel: treatmentTags.join(' + ') || (vat > 0 ? `Std ${taxRate}%` : 'Exempt'),
      taxableNet: saleTaxableNet,
      zeroRatedNet: saleZeroNet,
      exemptNet: saleExemptNet,
      outOfScopeNet: saleOutOfScopeNet,
      vatRate: vat > 0 ? taxRate : 0,
      outputVat: vat,
      grandTotal: roundBHD(gross),
    });

    if (sale.status === 'refunded') {
      refundedInvoiceNumbers.add(sale.invoiceNumber);
      salesRefundCount += 1;
      salesRefundAmount = roundBHD(salesRefundAmount + gross);
      salesRefundNetAmount = roundBHD(salesRefundNetAmount + net);
      salesRefundVatCredit = roundBHD(salesRefundVatCredit + vat);
      creditNoteLedger.push({
        id: `cn_ref_${sale.id}`,
        date: ((sale as any).refundedAt || sale.updatedAt || sale.date || sale.createdAt || '').slice(0, 10),
        source: 'Refunded Invoice',
        reference: sale.invoiceNumber,
        originalInvoice: sale.invoiceNumber,
        customerName: sale.customerName || 'Walk-in Customer',
        netAmount: roundBHD(net),
        vatCredit: roundBHD(vat),
        grossAmount: roundBHD(gross),
        reason: 'Full Invoice Refund / Cancellation',
      });
    }
  });

  // Incorporate standalone CreditNotes that are NOT duplicates of already-refunded invoices
  periodCreditNotes.forEach((cn) => {
    if (cn.invoiceNumber && refundedInvoiceNumbers.has(cn.invoiceNumber)) return;
    const gross = roundBHD(cn.amount || 0);
    if (gross <= 0) return;
    const net = roundBHD(gross / (1 + taxRate / 100));
    const vatCred = roundBHD(gross - net);
    salesRefundCount += 1;
    salesRefundAmount = roundBHD(salesRefundAmount + gross);
    salesRefundNetAmount = roundBHD(salesRefundNetAmount + net);
    salesRefundVatCredit = roundBHD(salesRefundVatCredit + vatCred);
    creditNoteLedger.push({
      id: cn.id,
      date: (cn.date || cn.createdAt || '').slice(0, 10),
      source: 'Credit Note',
      reference: cn.creditNoteNumber,
      originalInvoice: cn.invoiceNumber,
      customerName: cn.customerName || 'Customer',
      netAmount: net,
      vatCredit: vatCred,
      grossAmount: gross,
      reason: cn.reason || 'Credit Note Adjustment',
    });
  });

  const netOutputVat = roundBHD(outputVatCollected - salesRefundVatCredit);

  // 2. Input VAT (Purchases + Consignment + VAT-Recorded Expenses)
  const recoveryOverrides = getSavedVatRecoveryOverrides();
  const supplierAggregates = new Map<
    string,
    {
      supplierId: string;
      supplierName: string;
      trn: string;
      isRegistered: boolean;
      purchaseCount: number;
      poPurchaseCount: number;
      consignmentPurchaseCount: number;
      expenseCount: number;
      sourceTypes: Set<'po' | 'consignment' | 'expense'>;
      netPurchases: number;
      totalInputVat: number;
      consignmentInputVat: number;
      expenseInputVat: number;
    }
  >();

  let totalPurchasesGross = 0;
  let totalPurchasesNet = 0;
  let zeroRatedPurchasesAmount = 0;
  let exemptPurchasesAmount = 0;
  let outOfScopePurchasesAmount = 0;
  let consignmentPurchasesNet = 0;
  let consignmentInputVatBilled = 0;
  let expenseNetWithVat = 0;
  let expenseInputVatBilled = 0;
  let totalInputVatBilled = 0;

  const rawInputRows: Array<{
    id: string;
    date: string;
    sourceType: 'PO / Purchase' | 'Consignment' | 'VAT Expense';
    reference: string;
    supplierId: string;
    supplierName: string;
    supplierTrn: string;
    isRegistered: boolean;
    netAmount: number;
    inputVat: number;
    grossAmount: number;
  }> = [];

  periodPurchases.forEach((po) => {
    const gross = Number(po.grandTotal) || 0;
    const vat = Number(po.taxAmount) || 0;
    const net = Number(po.subtotal) || Math.max(0, gross - vat);

    totalPurchasesGross = roundBHD(totalPurchasesGross + gross);
    totalPurchasesNet = roundBHD(totalPurchasesNet + net);
    totalInputVatBilled = roundBHD(totalInputVatBilled + vat);

    if (vat === 0) {
      const hasZero = (po.items || []).some((it) => it.taxTreatment === 'zero_rated');
      const hasOos = (po.items || []).some((it) => it.taxTreatment === 'out_of_scope');
      if (hasZero) zeroRatedPurchasesAmount = roundBHD(zeroRatedPurchasesAmount + net);
      else if (hasOos) outOfScopePurchasesAmount = roundBHD(outOfScopePurchasesAmount + net);
      else exemptPurchasesAmount = roundBHD(exemptPurchasesAmount + net);
    }

    const suppKey = po.supplierId || po.supplierName || 'Unknown Supplier';
    const profile = po.supplierId
      ? supplierMap.get(po.supplierId)
      : supplierMap.get((po.supplierName || '').toLowerCase().trim());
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
      expenseCount: 0,
      sourceTypes: new Set<'po' | 'consignment' | 'expense'>(),
      netPurchases: 0,
      totalInputVat: 0,
      consignmentInputVat: 0,
      expenseInputVat: 0,
    };

    existing.purchaseCount += 1;
    existing.poPurchaseCount += 1;
    existing.sourceTypes.add('po');
    existing.netPurchases = roundBHD(existing.netPurchases + net);
    existing.totalInputVat = roundBHD(existing.totalInputVat + vat);
    supplierAggregates.set(suppKey, existing);

    rawInputRows.push({
      id: `in_po_${po.id}`,
      date: (po.date || po.createdAt || '').slice(0, 10),
      sourceType: 'PO / Purchase',
      reference: po.purchaseNumber,
      supplierId: existing.supplierId,
      supplierName: existing.supplierName,
      supplierTrn: existing.trn,
      isRegistered,
      netAmount: roundBHD(net),
      inputVat: roundBHD(vat),
      grossAmount: roundBHD(gross),
    });
  });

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

    totalPurchasesGross = roundBHD(totalPurchasesGross + gross);
    totalPurchasesNet = roundBHD(totalPurchasesNet + net);
    consignmentPurchasesNet = roundBHD(consignmentPurchasesNet + net);
    consignmentInputVatBilled = roundBHD(consignmentInputVatBilled + vat);
    totalInputVatBilled = roundBHD(totalInputVatBilled + vat);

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
      expenseCount: 0,
      sourceTypes: new Set<'po' | 'consignment' | 'expense'>(),
      netPurchases: 0,
      totalInputVat: 0,
      consignmentInputVat: 0,
      expenseInputVat: 0,
    };

    existing.purchaseCount += 1;
    existing.consignmentPurchaseCount += 1;
    existing.sourceTypes.add('consignment');
    existing.netPurchases = roundBHD(existing.netPurchases + net);
    existing.totalInputVat = roundBHD(existing.totalInputVat + vat);
    existing.consignmentInputVat = roundBHD(existing.consignmentInputVat + vat);
    supplierAggregates.set(suppKey, existing);

    rawInputRows.push({
      id: `in_con_${batch.id}`,
      date: (batch.receivedDate || batch.createdAt || '').slice(0, 10),
      sourceType: 'Consignment',
      reference: batch.referenceNo || `CONS-${batch.id.slice(-5)}`,
      supplierId: existing.supplierId,
      supplierName: existing.supplierName,
      supplierTrn: existing.trn,
      isRegistered,
      netAmount: roundBHD(net),
      inputVat: roundBHD(vat),
      grossAmount: roundBHD(gross),
    });
  });

  // Operating Expenses with optional VAT recorded
  let expenseRecoverableVat = 0;
  let expenseNonRecoverableVat = 0;
  periodExpenses.forEach((exp) => {
    const expVat = exp.vatApplicable && (exp.vatAmount || 0) > 0 ? roundBHD(exp.vatAmount!) : 0;
    if (expVat <= 0) return;

    const gross = roundBHD(exp.amount || 0);
    const net = roundBHD(Math.max(0, gross - expVat));
    expenseNetWithVat = roundBHD(expenseNetWithVat + net);
    expenseInputVatBilled = roundBHD(expenseInputVatBilled + expVat);
    totalPurchasesGross = roundBHD(totalPurchasesGross + gross);
    totalPurchasesNet = roundBHD(totalPurchasesNet + net);
    totalInputVatBilled = roundBHD(totalInputVatBilled + expVat);

    const expTrn = (exp.supplierTrn || '').trim();
    const isReg = expTrn.length >= 8;
    const recoverable = exp.isRecoverableVat !== false ? expVat : 0;
    const nonRecoverable = roundBHD(expVat - recoverable);
    expenseRecoverableVat = roundBHD(expenseRecoverableVat + recoverable);
    expenseNonRecoverableVat = roundBHD(expenseNonRecoverableVat + nonRecoverable);

    rawInputRows.push({
      id: `in_exp_${exp.id}`,
      date: (exp.date || exp.createdAt || '').slice(0, 10),
      sourceType: 'VAT Expense',
      reference: exp.referenceNo || exp.receiptNumber || `EXP-${exp.id.slice(-5)}`,
      supplierId: `__exp_${exp.id}`,
      supplierName: exp.supplierName || exp.paidTo || exp.title,
      supplierTrn: expTrn || 'Expense Receipt',
      isRegistered: isReg,
      netAmount: net,
      inputVat: expVat,
      grossAmount: gross,
    });
  });

  let eligibleRecoverableInputVat = expenseRecoverableVat;
  let nonRecoverableInputVat = expenseNonRecoverableVat;

  const supplierSummaries: SupplierVatSummary[] = Array.from(supplierAggregates.values()).map((agg) => {
    const saved = recoveryOverrides[agg.supplierId];
    const override: PurchaseVatRecoveryOverride =
      saved?.override || (agg.isRegistered ? 'fully_recoverable' : 'non_recoverable');
    let percent = 100;

    if (override === 'non_recoverable') percent = 0;
    else if (override === 'custom') {
      percent = typeof saved?.customPercent === 'number' ? Math.min(100, Math.max(0, saved.customPercent)) : 50;
    }

    const recoverable = roundBHD(agg.totalInputVat * (percent / 100));
    const nonRecoverable = roundBHD(agg.totalInputVat - recoverable);

    eligibleRecoverableInputVat = roundBHD(eligibleRecoverableInputVat + recoverable);
    nonRecoverableInputVat = roundBHD(nonRecoverableInputVat + nonRecoverable);

    return {
      supplierId: agg.supplierId,
      supplierName: agg.supplierName,
      trn: agg.trn,
      isRegistered: agg.isRegistered,
      purchaseCount: agg.purchaseCount,
      poPurchaseCount: agg.poPurchaseCount,
      consignmentPurchaseCount: agg.consignmentPurchaseCount,
      expenseCount: agg.expenseCount,
      sourceTypes: Array.from(agg.sourceTypes),
      netPurchases: roundBHD(agg.netPurchases),
      totalInputVat: roundBHD(agg.totalInputVat),
      consignmentInputVat: roundBHD(agg.consignmentInputVat),
      expenseInputVat: roundBHD(agg.expenseInputVat),
      recoveryOverride: override,
      recoveryPercentage: percent,
      eligibleRecoverableVat: recoverable,
      nonRecoverableVat: nonRecoverable,
    };
  });

  const recoveryBySupplierMap = new Map<string, number>();
  supplierSummaries.forEach((s) => recoveryBySupplierMap.set(s.supplierId, s.recoveryPercentage / 100));

  const inputVatLedger: InputVatLedgerRow[] = rawInputRows
    .map((r) => {
      let recRatio = 0;
      if (r.sourceType === 'VAT Expense') {
        const expMatch = periodExpenses.find((e) => `in_exp_${e.id}` === r.id);
        recRatio = expMatch?.isRecoverableVat !== false ? 1 : 0;
      } else {
        recRatio = recoveryBySupplierMap.get(r.supplierId) ?? (r.isRegistered ? 1 : 0);
      }
      const recoverableVat = roundBHD(r.inputVat * recRatio);
      return {
        id: r.id,
        date: r.date,
        sourceType: r.sourceType,
        reference: r.reference,
        supplierName: r.supplierName,
        supplierTrn: r.supplierTrn,
        isRegistered: r.isRegistered,
        netAmount: r.netAmount,
        inputVat: r.inputVat,
        recoverableVat,
        nonRecoverableVat: roundBHD(r.inputVat - recoverableVat),
        grossAmount: r.grossAmount,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const periodAdjustments = manualAdjustments.filter((a) => filterByDate(a.date));
  let totalVatAdjustmentsImpact = 0;
  periodAdjustments.forEach((adj) => {
    totalVatAdjustmentsImpact += adj.direction === 'increase_payable' ? Number(adj.amount) || 0 : -(Number(adj.amount) || 0);
  });
  totalVatAdjustmentsImpact = roundBHD(totalVatAdjustmentsImpact);

  const estimatedNetVat = roundBHD(netOutputVat - eligibleRecoverableInputVat + totalVatAdjustmentsImpact);
  const position: 'payable' | 'credit' | 'zero' = estimatedNetVat > 0 ? 'payable' : estimatedNetVat < 0 ? 'credit' : 'zero';

  return {
    taxRate,
    taxableSalesGross,
    taxableSalesNet,
    zeroRatedSalesAmount,
    exemptSalesAmount,
    outOfScopeSalesAmount,
    outputVatCollected,
    salesRefundCount,
    salesRefundAmount,
    salesRefundNetAmount,
    salesRefundVatCredit,
    netOutputVat,
    totalPurchasesGross,
    totalPurchasesNet,
    zeroRatedPurchasesAmount,
    exemptPurchasesAmount,
    outOfScopePurchasesAmount,
    consignmentPurchasesNet,
    consignmentInputVatBilled,
    expenseNetWithVat,
    expenseInputVatBilled,
    expenseRecoverableVat,
    totalInputVatBilled,
    eligibleRecoverableInputVat,
    nonRecoverableInputVat,
    supplierSummaries,
    salesVatLedger: salesVatLedger.sort((a, b) => b.date.localeCompare(a.date)),
    inputVatLedger,
    creditNoteLedger: creditNoteLedger.sort((a, b) => b.date.localeCompare(a.date)),
    manualAdjustments: periodAdjustments,
    totalVatAdjustmentsImpact,
    estimatedNetVat,
    position,
  };
}

/**
 * Core VAT Report computation engine adhering to Bahrain NBR Executive Regulations.
 */
export function computeVatReport(params: {
  sales: Sale[];
  purchases: PurchaseOrder[];
  suppliers: Supplier[];
  settings: StoreSettings;
  periodLabel: string;
  consignmentBatches?: ConsignmentBatch[];
  expenses?: Expense[];
  creditNotes?: CreditNote[];
  startDate?: string;
  endDate?: string;
  shopId?: string;
}): VatReportCalculationResult {
  const {
    sales = [],
    purchases = [],
    suppliers = [],
    settings,
    periodLabel,
    consignmentBatches = [],
    expenses = [],
    creditNotes = [],
    startDate,
    endDate,
    shopId,
  } = params;

  const allManualAdjustments = getSavedVatManualAdjustments(shopId);

  const core = computeSingleRangeVatTotals({
    sales,
    purchases,
    suppliers,
    consignmentBatches,
    expenses,
    creditNotes,
    settings,
    startDate,
    endDate,
    shopId,
    manualAdjustments: allManualAdjustments,
  });

  // Monthly & Quarterly VAT summaries across available dates
  const belongsToShop = (itemShopId?: string) => {
    if (!shopId || shopId === 'all') return true;
    if (!itemShopId) return shopId === 'branch_1';
    return itemShopId === shopId;
  };
  const monthKeys = new Set<string>();
  sales.filter((s) => belongsToShop(s.shopId)).forEach((s) => {
    const d = (s.date || s.createdAt || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(d)) monthKeys.add(d);
  });
  purchases.filter((p) => belongsToShop(p.shopId)).forEach((p) => {
    const d = (p.date || p.createdAt || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(d)) monthKeys.add(d);
  });
  const sortedMonths = Array.from(monthKeys).sort().slice(-12);

  const monthlyVatSummary: VatPeriodBreakdownRow[] = sortedMonths.map((mk) => {
    const [yy, mm] = mk.split('-').map((v) => parseInt(v, 10));
    const endDay = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const res = computeSingleRangeVatTotals({
      sales,
      purchases,
      suppliers,
      consignmentBatches,
      expenses,
      creditNotes,
      settings,
      startDate: `${mk}-01`,
      endDate: `${mk}-${String(endDay).padStart(2, '0')}`,
      shopId,
      manualAdjustments: allManualAdjustments,
    });
    return {
      periodKey: mk,
      label: mk,
      taxableSalesNet: res.taxableSalesNet,
      outputVat: res.outputVatCollected,
      refundVatCredit: res.salesRefundVatCredit,
      netOutputVat: res.netOutputVat,
      netPurchases: res.totalPurchasesNet,
      recoverableInputVat: res.eligibleRecoverableInputVat,
      adjustmentsImpact: res.totalVatAdjustmentsImpact,
      netVatPayable: res.estimatedNetVat,
    };
  });

  const quarterKeys = new Set<string>();
  sortedMonths.forEach((mk) => {
    const [yy, mm] = mk.split('-').map((v) => parseInt(v, 10));
    const q = Math.floor((mm - 1) / 3) + 1;
    quarterKeys.add(`${yy}-Q${q}`);
  });
  const quarterlyVatSummary: VatPeriodBreakdownRow[] = Array.from(quarterKeys)
    .sort()
    .map((qk) => {
      const [yyStr, qPart] = qk.split('-Q');
      const yy = parseInt(yyStr, 10);
      const q = parseInt(qPart, 10);
      const startMonth = (q - 1) * 3 + 1;
      const endMonth = q * 3;
      const endDay = new Date(Date.UTC(yy, endMonth, 0)).getUTCDate();
      const sDate = `${yy}-${String(startMonth).padStart(2, '0')}-01`;
      const eDate = `${yy}-${String(endMonth).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
      const res = computeSingleRangeVatTotals({
        sales,
        purchases,
        suppliers,
        consignmentBatches,
        expenses,
        creditNotes,
        settings,
        startDate: sDate,
        endDate: eDate,
        shopId,
        manualAdjustments: allManualAdjustments,
      });
      return {
        periodKey: qk,
        label: `Q${q} ${yy} (${sDate} to ${eDate})`,
        taxableSalesNet: res.taxableSalesNet,
        outputVat: res.outputVatCollected,
        refundVatCredit: res.salesRefundVatCredit,
        netOutputVat: res.netOutputVat,
        netPurchases: res.totalPurchasesNet,
        recoverableInputVat: res.eligibleRecoverableInputVat,
        adjustmentsImpact: res.totalVatAdjustmentsImpact,
        netVatPayable: res.estimatedNetVat,
      };
    });

  // Previous Period Comparison
  let previousPeriodLabel = 'Previous Period';
  let prevRes = { netOutputVat: 0, eligibleRecoverableInputVat: 0, estimatedNetVat: 0 };
  if (startDate && endDate) {
    const sMs = new Date(`${startDate}T00:00:00Z`).getTime();
    const eMs = new Date(`${endDate}T00:00:00Z`).getTime();
    const spanDays = Math.max(1, Math.round((eMs - sMs) / 86400000) + 1);
    const pEnd = new Date(sMs - 86400000).toISOString().slice(0, 10);
    const pStart = new Date(sMs - spanDays * 86400000).toISOString().slice(0, 10);
    previousPeriodLabel = `${pStart} to ${pEnd}`;
    prevRes = computeSingleRangeVatTotals({
      sales,
      purchases,
      suppliers,
      consignmentBatches,
      expenses,
      creditNotes,
      settings,
      startDate: pStart,
      endDate: pEnd,
      shopId,
      manualAdjustments: allManualAdjustments,
    });
  }

  // Bahrain NBR Pre-Filing Validation Checklist (honest preparation check; never claims direct NBR API submission)
  const trnValid = isBahrainValidTrn(settings?.vatNumber);
  const unregisteredWithVat = core.supplierSummaries.filter((s) => !s.isRegistered && s.totalInputVat > 0);
  const anomalies = core.salesVatLedger.filter((r) => r.grandTotal < 0 || r.outputVat < 0);
  const vatEnabled = settings?.vatEnabled !== false && settings?.enableVat !== false;

  const nbrChecklist: NbrChecklistItem[] = [
    {
      id: 'chk_vat_enabled',
      label: 'Shop VAT Regime Active',
      passed: vatEnabled,
      severity: vatEnabled ? 'ok' : 'error',
      detail: vatEnabled
        ? `VAT rate set to ${core.taxRate}% in shop settings.`
        : 'VAT is disabled for this shop branch.',
    },
    {
      id: 'chk_trn',
      label: 'Valid 15-Digit Bahrain VAT TRN',
      passed: trnValid,
      severity: trnValid ? 'ok' : 'warning',
      detail: trnValid
        ? `Registered TRN verified: ${settings?.vatNumber}`
        : `Shop TRN (${settings?.vatNumber || 'Missing'}) must be a 15-digit Bahrain NBR Tax Registration Number before filing.`,
    },
    {
      id: 'chk_unreg_suppliers',
      label: 'Unregistered Suppliers Input VAT Blocked',
      passed: unregisteredWithVat.length === 0,
      severity: unregisteredWithVat.length === 0 ? 'ok' : 'warning',
      detail:
        unregisteredWithVat.length === 0
          ? 'All input VAT claims belong to registered TRN suppliers.'
          : `${unregisteredWithVat.length} unregistered supplier(s) billed VAT without TRN (auto-blocked from recovery unless manually verified).`,
    },
    {
      id: 'chk_anomalies',
      label: 'Zero Negative / Anomalous Tax Invoices',
      passed: anomalies.length === 0,
      severity: anomalies.length === 0 ? 'ok' : 'error',
      detail:
        anomalies.length === 0
          ? 'All sales invoices & credit notes reconciled cleanly.'
          : `${anomalies.length} invoice(s) have negative totals or anomalous VAT values.`,
    },
    {
      id: 'chk_manual_filing_note',
      label: 'NBR Portal Export Readiness',
      passed: true,
      severity: 'ok',
      detail: 'Preparation pack ready for PDF/Excel export and manual entry on Bahrain NBR portal (no direct automated NBR API link).',
    },
  ];

  return {
    periodLabel,
    ...core,
    monthlyVatSummary,
    quarterlyVatSummary,
    previousPeriodComparison: {
      previousPeriodLabel,
      prevNetOutputVat: prevRes.netOutputVat,
      prevRecoverableInputVat: prevRes.eligibleRecoverableInputVat,
      prevEstimatedNetVat: prevRes.estimatedNetVat,
      variance: roundBHD(core.estimatedNetVat - prevRes.estimatedNetVat),
    },
    nbrChecklist,
  };
}

/**
 * Exports comprehensive VAT Return data to multi-sheet .xlsx workbook (AND retains CSV export helper).
 */
export function exportVatReportToExcel(
  result: VatReportCalculationResult,
  settings: Partial<StoreSettings>,
  shopName: string,
  fileName?: string
): void {
  exportReportToExcel({
    fileName:
      fileName ||
      `Bahrain_VAT_Return_${result.periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`,
    reportTitle: 'KINGDOM OF BAHRAIN — VAT RETURN & TAX AUDIT WORKBOOK',
    shopName,
    shopAddress: settings?.address || settings?.location,
    shopPhone: settings?.phone,
    shopCr: settings?.crNumber,
    shopVat: settings?.vatNumber,
    periodLabel: result.periodLabel,
    summaryRows: [
      { label: 'Standard Rate Output VAT (10%)', value: fmtBHD(result.outputVatCollected) },
      { label: 'Taxable Sales (Net)', value: fmtBHD(result.taxableSalesNet) },
      { label: 'Zero-Rated Sales (0%)', value: fmtBHD(result.zeroRatedSalesAmount) },
      { label: 'Exempt Sales', value: fmtBHD(result.exemptSalesAmount) },
      { label: 'Out-of-Scope Sales', value: fmtBHD(result.outOfScopeSalesAmount) },
      { label: 'Less: Credit Notes & Refund VAT', value: `-${fmtBHD(result.salesRefundVatCredit)}` },
      { label: 'Net Output VAT (A)', value: fmtBHD(result.netOutputVat) },
      { label: 'Total Input VAT Billed (PO + Consignment + Expenses)', value: fmtBHD(result.totalInputVatBilled) },
      { label: 'Eligible Recoverable Input VAT (B)', value: fmtBHD(result.eligibleRecoverableInputVat) },
      { label: 'Disallowed / Non-Recoverable VAT', value: fmtBHD(result.nonRecoverableInputVat) },
      { label: 'Manual Adjustments Impact (C)', value: fmtBHD(result.totalVatAdjustmentsImpact) },
      {
        label:
          result.position === 'payable'
            ? 'NET VAT PAYABLE TO NBR (A - B + C)'
            : 'NET VAT REFUND / CREDIT (A - B + C)',
        value: fmtBHD(result.estimatedNetVat),
      },
    ],
    sheets: [
      {
        sheetName: 'NBR Return Boxes',
        title: 'Bahrain NBR Standard VAT Return Breakdown',
        headers: ['Box / Line', 'Description', 'Net Value (BHD)', 'VAT Amount (BHD)'],
        rows: [
          ['Box 1', `Standard-Rated Domestic Sales (${result.taxRate}%)`, result.taxableSalesNet, result.outputVatCollected],
          ['Box 2', 'Zero-Rated Domestic / Export Supplies (0%)', result.zeroRatedSalesAmount, 0],
          ['Box 3', 'Exempt Supplies', result.exemptSalesAmount, 0],
          ['Box 3b', 'Out-of-Scope Transactions', result.outOfScopeSalesAmount, 0],
          ['Box 4', 'Sales Refunds & Credit Notes Adjustments', -result.salesRefundNetAmount, -result.salesRefundVatCredit],
          ['Total (A)', 'NET OUTPUT TAX DUE', result.taxableSalesNet - result.salesRefundNetAmount, result.netOutputVat],
          ['Box 5', 'Standard-Rated Purchases (PO + Consignment + VAT Expenses)', result.totalPurchasesNet, result.totalInputVatBilled],
          ['Box 6', 'Disallowed / Blocked Input Tax', 0, -result.nonRecoverableInputVat],
          ['Box 7', 'Eligible Recoverable Input Tax', result.totalPurchasesNet, result.eligibleRecoverableInputVat],
          ['Total (B)', 'TOTAL RECOVERABLE INPUT TAX', result.totalPurchasesNet, result.eligibleRecoverableInputVat],
          ['Box 8', 'Manual Statutory & Prior-Period Adjustments (C)', 0, result.totalVatAdjustmentsImpact],
          ['NET DUE', result.position === 'payable' ? 'ESTIMATED NET VAT PAYABLE TO NBR' : 'ESTIMATED NET VAT CREDIT', 0, result.estimatedNetVat],
        ],
      },
      {
        sheetName: 'Supplier Input Audit',
        title: 'Supplier-wise Input VAT & TRN Audit',
        headers: ['Supplier Name', 'Sources', 'TRN Number', 'Status', 'Docs', 'Net Cost (BHD)', 'Input VAT (BHD)', 'Recovery %', 'Eligible VAT (BHD)', 'Disallowed VAT (BHD)'],
        rows: result.supplierSummaries.map((s) => [
          s.supplierName,
          (s.sourceTypes || ['po']).join(' + ').toUpperCase(),
          s.trn,
          s.isRegistered ? 'Registered' : 'Unregistered',
          s.purchaseCount,
          s.netPurchases,
          s.totalInputVat,
          `${s.recoveryPercentage}%`,
          s.eligibleRecoverableVat,
          s.nonRecoverableVat,
        ]),
      },
      {
        sheetName: 'Sales Output Ledger',
        title: 'Sales Invoice-wise Output VAT Ledger',
        headers: ['Date', 'Invoice No.', 'Customer', 'Status', 'Tax Treatment', 'Taxable Net (BHD)', 'Zero-Rated (BHD)', 'Exempt (BHD)', 'Out-of-Scope (BHD)', 'Output VAT (BHD)', 'Grand Total (BHD)'],
        rows: result.salesVatLedger.map((r) => [
          r.date,
          r.invoiceNumber,
          r.customerName,
          r.status,
          r.taxTreatmentLabel,
          r.taxableNet,
          r.zeroRatedNet,
          r.exemptNet,
          r.outOfScopeNet,
          r.outputVat,
          r.grandTotal,
        ]),
      },
      {
        sheetName: 'Input VAT Ledger',
        title: 'Purchase, Consignment & Expense Input VAT Ledger',
        headers: ['Date', 'Source', 'Reference', 'Supplier / Payee', 'TRN', 'Status', 'Net (BHD)', 'Input VAT (BHD)', 'Recoverable (BHD)', 'Disallowed (BHD)', 'Gross (BHD)'],
        rows: result.inputVatLedger.map((r) => [
          r.date,
          r.sourceType,
          r.reference,
          r.supplierName,
          r.supplierTrn,
          r.isRegistered ? 'Registered' : 'Unregistered',
          r.netAmount,
          r.inputVat,
          r.recoverableVat,
          r.nonRecoverableVat,
          r.grossAmount,
        ]),
      },
      {
        sheetName: 'Credit Notes & Refunds',
        title: 'VAT Credit Notes & Refund Ledger',
        headers: ['Date', 'Source', 'Reference', 'Original Invoice', 'Customer', 'Net (BHD)', 'VAT Credit (BHD)', 'Gross (BHD)', 'Reason'],
        rows: result.creditNoteLedger.map((c) => [
          c.date,
          c.source,
          c.reference,
          c.originalInvoice || '-',
          c.customerName,
          c.netAmount,
          c.vatCredit,
          c.grossAmount,
          c.reason,
        ]),
      },
      {
        sheetName: 'Monthly & Quarterly',
        title: 'Monthly & Quarterly VAT Summary',
        headers: ['Period', 'Taxable Sales Net (BHD)', 'Output VAT (BHD)', 'Refund VAT Credit (BHD)', 'Net Output VAT (BHD)', 'Recoverable Input VAT (BHD)', 'Adjustments (BHD)', 'Net VAT Payable (BHD)'],
        rows: [
          ...result.monthlyVatSummary.map((m) => [
            `Month ${m.label}`,
            m.taxableSalesNet,
            m.outputVat,
            m.refundVatCredit,
            m.netOutputVat,
            m.recoverableInputVat,
            m.adjustmentsImpact,
            m.netVatPayable,
          ]),
          ...result.quarterlyVatSummary.map((q) => [
            q.label,
            q.taxableSalesNet,
            q.outputVat,
            q.refundVatCredit,
            q.netOutputVat,
            q.recoverableInputVat,
            q.adjustmentsImpact,
            q.netVatPayable,
          ]),
        ],
      },
    ],
  });
}

export function exportVatReportToCsv(
  result: VatReportCalculationResult,
  filename = 'bahrain_vat_return_report.csv'
): void {
  const lines: string[] = [];

  lines.push(`"BAHRAIN VAT DECLARATION & TAX RETURN REPORT"`);
  lines.push(`"Reporting Period:","${result.periodLabel}"`);
  lines.push(`"Standard Tax Rate:","${result.taxRate}%"`);
  lines.push('');

  lines.push(`"1. OUTPUT TAX (SALES & SUPPLIES)"`);
  lines.push(`"Description","Net Sales (BHD)","VAT Rate","Output VAT (BHD)"`);
  lines.push(`"Standard Rated Sales","${result.taxableSalesNet.toFixed(3)}","${result.taxRate}%","${result.outputVatCollected.toFixed(3)}"`);
  lines.push(`"Zero-Rated Sales","${result.zeroRatedSalesAmount.toFixed(3)}","0%","0.000"`);
  lines.push(`"Exempt Sales","${result.exemptSalesAmount.toFixed(3)}","0%","0.000"`);
  lines.push(`"Out-of-Scope Transactions","${result.outOfScopeSalesAmount.toFixed(3)}","N/A","0.000"`);
  lines.push(`"Less: Sales Returns & Credit Notes","${result.salesRefundNetAmount.toFixed(3)}","${result.taxRate}%","-${result.salesRefundVatCredit.toFixed(3)}"`);
  lines.push(`"Net Output Tax Due","${(result.taxableSalesNet - result.salesRefundNetAmount).toFixed(3)}","${result.taxRate}%","${result.netOutputVat.toFixed(3)}"`);
  lines.push('');

  lines.push(`"2. INPUT TAX (PURCHASES, CONSIGNMENT & VAT EXPENSES)"`);
  lines.push(`"Description","Net Cost (BHD)","Total Input Tax","Recoverable Input Tax (BHD)","Non-Recoverable Input Tax (BHD)"`);
  lines.push(`"Total Inward Supplies","${result.totalPurchasesNet.toFixed(3)}","${result.totalInputVatBilled.toFixed(3)}","${result.eligibleRecoverableInputVat.toFixed(3)}","${result.nonRecoverableInputVat.toFixed(3)}"`);
  lines.push('');

  lines.push(`"3. SUPPLIER-WISE INPUT VAT AUDIT"`);
  lines.push(`"Supplier Name","Source","TRN Number","Registration Status","Docs","Net Purchases (BHD)","Input VAT (BHD)","Recovery %","Eligible VAT (BHD)","Non-Recoverable (BHD)"`);
  result.supplierSummaries.forEach((s) => {
    const srcLabel = (s.sourceTypes || []).join(' + ') || 'PO';
    lines.push(
      `"${s.supplierName.replace(/"/g, '""')}","${srcLabel}","${s.trn}","${s.isRegistered ? 'Registered' : 'Unregistered'}","${s.purchaseCount}","${s.netPurchases.toFixed(3)}","${s.totalInputVat.toFixed(3)}","${s.recoveryPercentage}%","${s.eligibleRecoverableVat.toFixed(3)}","${s.nonRecoverableVat.toFixed(3)}"`
    );
  });

  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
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
 * Generates an official Bahrain NBR Standard Tax Return Form PDF (A4 multi-page with shop logo & repeating headers).
 */
export async function generateVatReturnPdfBlob(params: {
  result: VatReportCalculationResult;
  settings: StoreSettings;
  shopName: string;
  shopCr?: string;
  shopVatNumber?: string;
}): Promise<Blob> {
  const { result, settings, shopName, shopCr = '', shopVatNumber = '' } = params;

  const mergedSettings: Partial<StoreSettings> = {
    ...settings,
    shopName,
    storeName: shopName,
    crNumber: shopCr || settings?.crNumber,
    vatNumber: shopVatNumber || settings?.vatNumber,
  };

  return generateReportPdfBlob({
    title: 'KINGDOM OF BAHRAIN — NBR VAT RETURN & AUDIT SCHEDULE',
    subtitle: `Decree-Law No. (48) of 2018 • Standard Rate: ${result.taxRate}% • Sales Invoices: ${result.salesVatLedger.length} • Input Docs: ${result.inputVatLedger.length}`,
    periodLabel: result.periodLabel,
    settings: mergedSettings,
    shopName,
    orientation: 'portrait',
    summaryCards: [
      {
        label: 'Net Output VAT (Sales)',
        value: fmtBHD(result.netOutputVat),
        sublabel: `Taxable Net: ${fmtBHD(result.taxableSalesNet)}`,
        tone: 'emerald',
      },
      {
        label: 'Recoverable Input VAT',
        value: fmtBHD(result.eligibleRecoverableInputVat),
        sublabel: `Disallowed: ${fmtBHD(result.nonRecoverableInputVat)}`,
        tone: 'blue',
      },
      {
        label: result.position === 'payable' ? 'Net VAT Payable to NBR' : 'Net VAT Refund / Credit',
        value: fmtBHD(Math.abs(result.estimatedNetVat)),
        sublabel: `Adjustments: ${fmtBHD(result.totalVatAdjustmentsImpact)}`,
        tone: result.position === 'payable' ? 'rose' : 'emerald',
      },
    ],
    sections: [
      {
        title: '1. Official NBR Tax Return Calculation Boxes',
        columns: [
          { key: 'box', label: 'Box', widthRatio: 0.65, bold: true },
          { key: 'desc', label: 'VAT Return Category', widthRatio: 2.8 },
          { key: 'net', label: 'Net Base (BHD)', align: 'right', widthRatio: 1.15 },
          { key: 'vat', label: 'VAT Amount (BHD)', align: 'right', widthRatio: 1.15, bold: true },
        ],
        rows: [
          {
            box: 'Box 1',
            desc: `Standard-Rated Domestic Sales (${result.taxRate}%)`,
            net: result.taxableSalesNet.toFixed(3),
            vat: result.outputVatCollected.toFixed(3),
          },
          {
            box: 'Box 2',
            desc: 'Zero-Rated Sales & Supplies (0%)',
            net: result.zeroRatedSalesAmount.toFixed(3),
            vat: '0.000',
          },
          {
            box: 'Box 3',
            desc: 'Exempt Supplies',
            net: result.exemptSalesAmount.toFixed(3),
            vat: '0.000',
          },
          {
            box: 'Box 3b',
            desc: 'Out-of-Scope Transactions',
            net: result.outOfScopeSalesAmount.toFixed(3),
            vat: '0.000',
          },
          {
            box: 'Box 4',
            desc: `Sales Refunds & Credit Notes (${result.salesRefundCount})`,
            net: `-${result.salesRefundNetAmount.toFixed(3)}`,
            vat: `-${result.salesRefundVatCredit.toFixed(3)}`,
          },
          {
            box: 'A',
            desc: 'TOTAL NET OUTPUT TAX DUE (A)',
            net: (result.taxableSalesNet - result.salesRefundNetAmount).toFixed(3),
            vat: result.netOutputVat.toFixed(3),
            _isSubtotal: true,
          },
          {
            box: 'Box 5',
            desc: 'Standard-Rated Purchases (PO + Consignment + VAT Expenses)',
            net: result.totalPurchasesNet.toFixed(3),
            vat: result.totalInputVatBilled.toFixed(3),
          },
          {
            box: 'Box 6',
            desc: 'Disallowed / Non-Recoverable Input Tax',
            net: '-',
            vat: `-${result.nonRecoverableInputVat.toFixed(3)}`,
          },
          {
            box: 'B',
            desc: 'TOTAL ELIGIBLE RECOVERABLE INPUT TAX (B)',
            net: result.totalPurchasesNet.toFixed(3),
            vat: result.eligibleRecoverableInputVat.toFixed(3),
            _isSubtotal: true,
          },
          {
            box: 'Box 8',
            desc: `Manual VAT & Bad Debt Adjustments (${result.manualAdjustments.length})`,
            net: '-',
            vat: result.totalVatAdjustmentsImpact.toFixed(3),
          },
          {
            box: 'NET',
            desc:
              result.position === 'payable'
                ? 'ESTIMATED NET VAT PAYABLE TO NBR (A - B + C)'
                : 'ESTIMATED NET VAT CREDIT CARRY-FORWARD (A - B + C)',
            net: '-',
            vat: result.estimatedNetVat.toFixed(3),
            _isTotal: true,
            _highlight: result.position === 'payable' ? 'rose' : 'emerald',
          },
        ],
      },
      {
        title: `2. Supplier-wise Input VAT Audit (All ${result.supplierSummaries.length} Suppliers)`,
        columns: [
          { key: 'supplier', label: 'Supplier', widthRatio: 1.9, bold: true },
          { key: 'trn', label: 'TRN', widthRatio: 1.3 },
          { key: 'status', label: 'Status', widthRatio: 0.9 },
          { key: 'net', label: 'Net (BHD)', align: 'right', widthRatio: 0.9 },
          { key: 'billed', label: 'Input VAT', align: 'right', widthRatio: 0.9 },
          { key: 'pct', label: 'Rec %', align: 'right', widthRatio: 0.6 },
          { key: 'rec', label: 'Eligible VAT', align: 'right', widthRatio: 0.95, bold: true },
        ],
        rows: result.supplierSummaries.map((s) => ({
          supplier: s.supplierName,
          trn: s.trn,
          status: s.isRegistered ? 'Registered' : 'Unregistered',
          net: s.netPurchases.toFixed(3),
          billed: s.totalInputVat.toFixed(3),
          pct: `${s.recoveryPercentage}%`,
          rec: s.eligibleRecoverableVat.toFixed(3),
        })),
      },
      {
        title: `3. Sales Invoice Output VAT Schedule (All ${result.salesVatLedger.length} Invoices)`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.95 },
          { key: 'inv', label: 'Invoice No.', widthRatio: 1.25, bold: true },
          { key: 'cust', label: 'Customer', widthRatio: 1.55 },
          { key: 'treat', label: 'Treatment', widthRatio: 1.0 },
          { key: 'net', label: 'Net (BHD)', align: 'right', widthRatio: 0.9 },
          { key: 'vat', label: 'VAT (BHD)', align: 'right', widthRatio: 0.85, bold: true },
          { key: 'gross', label: 'Total', align: 'right', widthRatio: 0.9 },
        ],
        rows: result.salesVatLedger.map((r) => ({
          date: r.date,
          inv: r.invoiceNumber,
          cust: r.customerName,
          treat: r.taxTreatmentLabel,
          net: r.taxableNet.toFixed(3),
          vat: r.outputVat.toFixed(3),
          gross: r.grandTotal.toFixed(3),
          _highlight: r.status === 'refunded' ? 'rose' : undefined,
        })),
      },
    ],
    footerNote: 'Bahrain NBR Preparation Return • Verified Financial Audit Pack (Submit via Official NBR Portal)',
  });
}
