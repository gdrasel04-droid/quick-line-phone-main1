import { jsPDF } from 'jspdf';
import {
  CashHandover,
  Sale,
  SaleCommissionSnapshot,
  SaleItem,
  SaleItemCommissionSnapshot,
  Salesman,
  StaffCommissionAdjustment,
  StaffCommissionPayment,
  StaffCommissionRule,
  UserStaff,
} from '../types';
import {
  calculateStaffProfitCommission,
  computeSaleCommissionSnapshot,
  extractEmployeeCommissionRule,
  formatBHD,
  getSaleCost,
  getSaleProfit,
} from '../services/storage';

// ============================================================================
// PUBLIC INTERFACES & TYPES
// ============================================================================

export interface ShopPdfMetadata {
  shopName: string;
  shopLocation?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVatNumber?: string;
  shopEmail?: string;
  shopTagline?: string;
  logoUrl?: string;
}

export interface StaffReportRowPdf {
  salesman: Salesman;
  employeeId?: string;
  roleLabel?: string;
  monthlySalary: number;
  earnedCommission: number;
  bonusTotal?: number;
  deductionsTotal?: number;
  netAdjustments?: number;
  salaryPaid?: number;
  remainingSalary?: number;
  commissionPaid: number;
  commissionUnpaid: number;
  totalSalaryPlusEarnedCommission: number;
  currentHandCash?: number;
  commissionInfo: {
    commissionType: string;
    description: string;
    actualGrossProfit?: number;
    blocksCount?: number;
  };
  stats: {
    totalSales: number;
    grossProfit: number;
    totalInvoices: number;
    sales?: Sale[];
    refundedSales?: Sale[];
  };
  payments: StaffCommissionPayment[];
  adjustments?: StaffCommissionAdjustment[];
  refundedSales?: Sale[];
}

export interface StaffCommissionPdfParams extends ShopPdfMetadata {
  month: string;
  startDate: string;
  endDate: string;
  generatedByName?: string;
  reportRows: StaffReportRowPdf[];
  allPaymentsInMonth: StaffCommissionPayment[];
  allAdjustmentsInMonth?: StaffCommissionAdjustment[];
  totals: {
    totalSalary: number;
    totalSalaryPaid?: number;
    totalRemainingSalary?: number;
    totalEarnedCommission: number;
    totalBonus?: number;
    totalDeductions?: number;
    totalCommissionPaid: number;
    totalCommissionUnpaid: number;
    totalCombined: number;
  };
}

export interface StaffItemWiseSaleRow {
  saleDate: string;
  invoiceNumber: string;
  customerName: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  salesAmount: number;
  costAmount: number;
  profitAmount: number;
  appliedRuleLabel: string;
  eligible: boolean;
  commissionAmount: number;
  paymentMethod: string;
}

export interface StaffInvoiceCommissionGroup {
  saleId: string;
  invoiceNumber: string;
  saleDate: string;
  customerName: string;
  paymentMethod: string;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  reassignedTag: boolean;
  items: StaffItemWiseSaleRow[];
  totalQty: number;
  totalSales: number;
  totalCost: number;
  totalProfit: number;
  commissionSubtotal: number;
}

export interface StaffItemWiseBreakdownResult {
  items: StaffItemWiseSaleRow[];
  invoiceGroups: StaffInvoiceCommissionGroup[];
  refundedSales: Sale[];
  totalInvoices: number;
  totalQty: number;
  totalSales: number;
  totalCost: number;
  totalProfit: number;
  totalCommission: number;
}

export interface StaffSalesHistoryPdfParams extends ShopPdfMetadata {
  salesman: Salesman;
  employeeId?: string;
  roleLabel?: string;
  sales: Sale[];
  refundedSales?: Sale[];
  dateRangeLabel: string;
  monthLabel?: string;
  filterSummary?: string;
  currentHandCash?: number;
  handovers?: CashHandover[];
  monthlySalary?: number;
  salaryPaid?: number;
  commissionPaid?: number;
  netAdjustments?: number;
  payments?: StaffCommissionPayment[];
  adjustments?: StaffCommissionAdjustment[];
  generatedByName?: string;
}

export type StaffDocumentReportType =
  | 'complete_sales'
  | 'invoice_wise'
  | 'item_wise_sales'
  | 'monthly_sales'
  | 'item_wise_commission'
  | 'monthly_salary_commission'
  | 'date_range_sales';

export interface StaffProfileDocumentParams extends ShopPdfMetadata {
  reportType: StaffDocumentReportType;
  staff: UserStaff;
  employeeId?: string;
  roleLabel?: string;
  dateRangeLabel: string;
  monthLabel?: string;
  sales: Sale[];
  refundedSales?: Sale[];
  earnedCommission: number;
  monthlySalary: number;
  salaryPaid?: number;
  commissionPaid?: number;
  netAdjustments?: number;
  adjustments?: StaffCommissionAdjustment[];
  payments?: StaffCommissionPayment[];
  rule?: StaffCommissionRule;
  isFieldAgent?: boolean;
  currentHandCash?: number;
  generatedByName?: string;
}

export interface UnifiedPayrollRowPdf {
  employeeKey: string;
  employeeType: 'staff' | 'field_agent' | 'linked';
  employeeId?: string;
  user?: UserStaff;
  salesman?: Salesman;
  name: string;
  roleLabel: string;
  phone: string;
  monthlySalary: number;
  earnedCommission: number;
  netAdjustments: number;
  adjustedCommission: number;
  commissionPaid: number;
  salaryPaid: number;
  remainingCommission: number;
  remainingSalary: number;
  totalMonthlyPayable: number;
  totalPaid: number;
  totalRemaining: number;
  totalInvoices: number;
  totalSales: number;
  grossProfit: number;
  rule?: StaffCommissionRule;
  sales?: Sale[];
  refundedSales?: Sale[];
  payments?: StaffCommissionPayment[];
  adjustments?: StaffCommissionAdjustment[];
  currentHandCash?: number;
}

// ============================================================================
// INTERNAL FORMATTING & ASSET HELPERS
// ============================================================================

const REPORT_TYPE_TITLES: Record<
  StaffDocumentReportType,
  { title: string; subtitle: string; code: string }
> = {
  complete_sales: {
    title: 'COMPLETE STAFF SALES & COMMISSION STATEMENT',
    subtitle: 'Full Invoice-Wise & Item-Wise Sales, Commission & Compensation Record',
    code: 'Complete Statement',
  },
  invoice_wise: {
    title: 'INVOICE-WISE SALES & COMMISSION STATEMENT',
    subtitle: 'Detailed Invoice & Item-Level Attribution, Payments, Due & Commission',
    code: 'Invoice-Wise',
  },
  item_wise_sales: {
    title: 'ITEM-WISE SALES & COMMISSION STATEMENT',
    subtitle: 'Line-by-Line Product Sales, Quantities, Profit, Rate & Earned Commission',
    code: 'Item-Wise Sales',
  },
  monthly_sales: {
    title: 'MONTHLY STAFF SALES & COMMISSION STATEMENT',
    subtitle: 'Monthly Sales Volume, Item-Wise Commission, Salary & Payment Reconciliation',
    code: 'Monthly Statement',
  },
  item_wise_commission: {
    title: 'ITEM-WISE COMMISSION BREAKDOWN STATEMENT',
    subtitle: 'Item-Level Commission Attribution, Applied Rules, Invoice Subtotals & Payouts',
    code: 'Item Commission',
  },
  monthly_salary_commission: {
    title: 'MONTHLY SALARY & COMMISSION STATEMENT',
    subtitle: 'Complete Compensation Statement: Salary, Item Commission, Bonuses & Payments',
    code: 'Salary & Commission',
  },
  date_range_sales: {
    title: 'DATE-RANGE SALES & COMMISSION STATEMENT',
    subtitle: 'Period-Scoped Staff Sales, Item Commission, Earnings & Payment History',
    code: 'Date-Range Report',
  },
};

export function formatMonthDisplay(monthStr: string): string {
  const parts = (monthStr || '').split('-');
  if (parts.length !== 2) return monthStr;
  const year = parseInt(parts[0], 10);
  const mon = parseInt(parts[1], 10);
  if (isNaN(year) || isNaN(mon) || mon < 1 || mon > 12) return monthStr;
  const monthNames = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return `${monthNames[mon - 1]} ${year} (${monthStr})`;
}

export function formatShortSaleDate(dateStr?: string): string {
  if (!dateStr) return '-';
  const clean = String(dateStr).trim();
  const datePart = clean.split('T')[0].split(' ')[0];
  return datePart || clean.slice(0, 10);
}

export function formatGeneratedDateDisplay(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function formatItemRuleLabel(
  snapItem: Pick<SaleItemCommissionSnapshot, 'eligible' | 'ruleApplied' | 'rateApplied' | 'source'>,
  ruleSnapshot?: StaffCommissionRule,
  saleItem?: SaleItem
): string {
  if (
    saleItem &&
    (saleItem.returnStatus === 'returned' ||
      saleItem.returnStatus === 'refunded' ||
      saleItem.isRefunded ||
      saleItem.isReturned)
  ) {
    return 'Returned (0)';
  }
  if (!snapItem.eligible || snapItem.source === 'excluded') {
    return 'Excluded';
  }
  const tag =
    snapItem.source === 'override_product'
      ? ' (Prod)'
      : snapItem.source === 'override_category'
      ? ' (Cat)'
      : '';

  const rateNum = Number(snapItem.rateApplied || 0);
  switch (snapItem.ruleApplied) {
    case 'percentage':
      return `${rateNum}% Prof${tag}`;
    case 'sales_percentage':
      return `${rateNum}% Sale${tag}`;
    case 'fixed_per_item':
      return `${rateNum.toFixed(3)}/pc${tag}`;
    case 'fixed_block': {
      const bSize = Number(ruleSnapshot?.profitBlockSize || 5);
      return `${bSize}BD=${rateNum.toFixed(3)}${tag}`;
    }
    case 'none':
    default:
      return 'No Comm.';
  }
}

function resolveEmployeeRuleFromProfile(
  employee: Partial<Salesman & UserStaff>,
  explicitRule?: StaffCommissionRule
): StaffCommissionRule {
  if (explicitRule) return explicitRule;
  return extractEmployeeCommissionRule(employee);
}

function resolveCompensationTotals(input: {
  monthlySalary?: number;
  earnedCommission: number;
  bonusTotal?: number;
  deductionsTotal?: number;
  netAdjustments?: number;
  salaryPaid?: number;
  commissionPaid?: number;
  payments?: StaffCommissionPayment[];
  adjustments?: StaffCommissionAdjustment[];
}) {
  const monthlySalary = Number(Math.max(0, input.monthlySalary || 0).toFixed(3));
  const earnedCommission = Number(Math.max(0, input.earnedCommission || 0).toFixed(3));

  const adjustmentsList = (input.adjustments || []).filter((a) => !a.isDeleted);
  let bonusTotal = 0;
  let deductionsTotal = 0;

  if (typeof input.bonusTotal === 'number' || typeof input.deductionsTotal === 'number') {
    bonusTotal = Number(Math.max(0, input.bonusTotal || 0).toFixed(3));
    deductionsTotal = Number(Math.max(0, input.deductionsTotal || 0).toFixed(3));
  } else if (adjustmentsList.length > 0) {
    bonusTotal = Number(
      adjustmentsList
        .filter((a) => a.adjustmentType === 'bonus')
        .reduce((s, a) => s + Math.max(0, a.amount || 0), 0)
        .toFixed(3)
    );
    deductionsTotal = Number(
      adjustmentsList
        .filter((a) => a.adjustmentType === 'deduction')
        .reduce((s, a) => s + Math.max(0, a.amount || 0), 0)
        .toFixed(3)
    );
  } else if (typeof input.netAdjustments === 'number' && input.netAdjustments !== 0) {
    if (input.netAdjustments > 0) {
      bonusTotal = Number(input.netAdjustments.toFixed(3));
    } else {
      deductionsTotal = Number(Math.abs(input.netAdjustments).toFixed(3));
    }
  }

  const netAdjustments = Number((bonusTotal - deductionsTotal).toFixed(3));
  const adjustedCommission = Number(Math.max(0, earnedCommission + netAdjustments).toFixed(3));

  const paymentsList = (input.payments || []).filter((p) => !p.isDeleted);
  const salaryPaid =
    typeof input.salaryPaid === 'number'
      ? Number(Math.max(0, input.salaryPaid).toFixed(3))
      : Number(
          paymentsList
            .filter((p) => p.paymentCategory === 'salary')
            .reduce((s, p) => s + Math.max(0, p.amount || 0), 0)
            .toFixed(3)
        );
  const commissionPaid =
    typeof input.commissionPaid === 'number'
      ? Number(Math.max(0, input.commissionPaid).toFixed(3))
      : Number(
          paymentsList
            .filter((p) => p.paymentCategory !== 'salary')
            .reduce((s, p) => s + Math.max(0, p.amount || 0), 0)
            .toFixed(3)
        );

  const remainingSalary = Number(Math.max(0, monthlySalary - salaryPaid).toFixed(3));
  const remainingCommission = Number(Math.max(0, adjustedCommission - commissionPaid).toFixed(3));
  const totalEarnings = Number(
    Math.max(0, monthlySalary + earnedCommission + bonusTotal - deductionsTotal).toFixed(3)
  );
  const totalPaid = Number((salaryPaid + commissionPaid).toFixed(3));
  const finalRemainingPayable = Number((remainingSalary + remainingCommission).toFixed(3));

  return {
    monthlySalary,
    earnedCommission,
    bonusTotal,
    deductionsTotal,
    netAdjustments,
    adjustedCommission,
    salaryPaid,
    commissionPaid,
    remainingSalary,
    remainingCommission,
    totalEarnings,
    totalPaid,
    finalRemainingPayable,
  };
}

/**
 * Safely converts a shop logo Data URL or HTTP URL to PNG data URL + dimensions
 * for jsPDF embedding. Returns null cleanly on SSR/Node or broken image without throwing.
 */
export async function loadLogoAsPng(
  logoUrl?: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!logoUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  const clean = logoUrl.trim();
  if (!clean) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { dataUrl: string; width: number; height: number } | null) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const timer = setTimeout(() => finish(null), 3500);

    try {
      const img = new Image();
      if (!clean.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        clearTimeout(timer);
        try {
          const w = img.naturalWidth || img.width || 120;
          const h = img.naturalHeight || img.height || 60;
          if (w <= 0 || h <= 0) {
            finish(null);
            return;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          finish({
            dataUrl: canvas.toDataURL('image/png'),
            width: w,
            height: h,
          });
        } catch {
          finish(null);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        finish(null);
      };
      img.src = clean;
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

// ============================================================================
// CORE INVOICE-WISE & ITEM-WISE COMMISSION RECONCILIATION ENGINE
// ============================================================================

export function buildDetailedInvoiceCommissionStatement(params: {
  employeeType: 'staff' | 'field_agent' | 'linked';
  employeeId: string;
  employeeName: string;
  rule: StaffCommissionRule;
  sales: Sale[];
  refundedSales?: Sale[];
  authoritativeEarnedCommission?: number;
}): StaffItemWiseBreakdownResult {
  const {
    employeeType,
    employeeId,
    employeeName,
    rule,
    sales,
    refundedSales = [],
    authoritativeEarnedCommission,
  } = params;

  const activeMap = new Map<string, Sale>();
  const refundedMap = new Map<string, Sale>();

  (refundedSales || []).forEach((s) => {
    if (!s) return;
    const key = s.id || s.invoiceNumber;
    if (key) refundedMap.set(key, s);
  });

  (sales || []).forEach((s) => {
    if (!s) return;
    const key = s.id || s.invoiceNumber;
    if (!key) return;
    if (s.status === 'refunded') {
      refundedMap.set(key, s);
      return;
    }
    if (!activeMap.has(key)) {
      activeMap.set(key, s);
    }
  });

  const sortedActive = Array.from(activeMap.values()).sort((a, b) =>
    String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || ''))
  );
  const sortedRefunded = Array.from(refundedMap.values()).sort((a, b) =>
    String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || ''))
  );

  const invoiceGroups: StaffInvoiceCommissionGroup[] = [];
  const allItemRows: StaffItemWiseSaleRow[] = [];
  const legacyItemIndices: number[] = [];

  sortedActive.forEach((sale) => {
    const saleDate = formatShortSaleDate(sale.date || sale.createdAt);
    const invNo = sale.invoiceNumber || sale.id;
    const customer = sale.customerName || 'Walk-in Customer';
    const paymentMethod = String(sale.paymentMethod || 'cash');

    const rawSnap = sale.commissionSnapshot;
    const hasValidSnapshot = Boolean(
      rawSnap &&
        rawSnap.status !== 'unassigned' &&
        rawSnap.assigneeType !== 'owner_admin' &&
        rawSnap.assigneeType !== 'none' &&
        Array.isArray(rawSnap.itemBreakdown) &&
        rawSnap.itemBreakdown.length > 0
    );

    const resolvedSnap: SaleCommissionSnapshot = hasValidSnapshot
      ? (rawSnap as SaleCommissionSnapshot)
      : computeSaleCommissionSnapshot(sale, {
          type: employeeType === 'staff' ? 'staff' : 'field_agent',
          id: employeeId,
          name: employeeName,
          rule,
        });

    const saleItems = Array.isArray(sale.items) ? sale.items : [];
    const snapItems = Array.isArray(resolvedSnap.itemBreakdown)
      ? resolvedSnap.itemBreakdown
      : [];

    const groupItems: StaffItemWiseSaleRow[] = [];

    if (snapItems.length > 0) {
      snapItems.forEach((snapIt, idx) => {
        const rawSaleItem = saleItems[idx];
        const qty = Number(snapIt.quantity ?? rawSaleItem?.quantity ?? 0) || 1;
        const unitPrice =
          typeof rawSaleItem?.unitPrice === 'number'
            ? rawSaleItem.unitPrice
            : typeof rawSaleItem?.sellingPrice === 'number'
            ? rawSaleItem.sellingPrice
            : qty > 0
            ? Number((snapIt.netRevenue / qty).toFixed(3))
            : 0;
        const row: StaffItemWiseSaleRow = {
          saleDate,
          invoiceNumber: invNo,
          customerName: customer,
          itemName: snapIt.productName || rawSaleItem?.productName || 'Item',
          quantity: qty,
          unitPrice: Number(unitPrice.toFixed(3)),
          salesAmount: Number((snapIt.netRevenue || 0).toFixed(3)),
          costAmount: Number((snapIt.cost || 0).toFixed(3)),
          profitAmount: Number((snapIt.profit || 0).toFixed(3)),
          appliedRuleLabel: formatItemRuleLabel(snapIt, resolvedSnap.ruleSnapshot, rawSaleItem),
          eligible: Boolean(snapIt.eligible),
          commissionAmount: Number((snapIt.earnedCommission || 0).toFixed(3)),
          paymentMethod,
        };
        if (!hasValidSnapshot && row.eligible) {
          legacyItemIndices.push(allItemRows.length);
        }
        groupItems.push(row);
        allItemRows.push(row);
      });
    } else {
      const fallbackTotal = Number((sale.grandTotal || 0).toFixed(3));
      const fallbackCost = Number(getSaleCost(sale).toFixed(3));
      const fallbackProfit = Number(getSaleProfit(sale).toFixed(3));
      const fallbackComm = Number((resolvedSnap.earnedCommission || 0).toFixed(3));
      const row: StaffItemWiseSaleRow = {
        saleDate,
        invoiceNumber: invNo,
        customerName: customer,
        itemName: 'Invoice Sale',
        quantity: 1,
        unitPrice: fallbackTotal,
        salesAmount: fallbackTotal,
        costAmount: fallbackCost,
        profitAmount: fallbackProfit,
        appliedRuleLabel: formatItemRuleLabel(
          {
            eligible: fallbackComm > 0,
            ruleApplied: resolvedSnap.ruleSnapshot?.commissionType || rule.commissionType,
            rateApplied: resolvedSnap.ruleSnapshot?.commissionRate || rule.commissionRate,
            source: 'default_rule',
          },
          resolvedSnap.ruleSnapshot
        ),
        eligible: fallbackComm > 0,
        commissionAmount: fallbackComm,
        paymentMethod,
      };
      if (!hasValidSnapshot && row.eligible) {
        legacyItemIndices.push(allItemRows.length);
      }
      groupItems.push(row);
      allItemRows.push(row);
    }

    const groupTotalQty = Number(groupItems.reduce((s, r) => s + r.quantity, 0).toFixed(2));
    const groupTotalSales = Number(groupItems.reduce((s, r) => s + r.salesAmount, 0).toFixed(3));
    const groupTotalCost = Number(groupItems.reduce((s, r) => s + r.costAmount, 0).toFixed(3));
    const groupTotalProfit = Number(groupItems.reduce((s, r) => s + r.profitAmount, 0).toFixed(3));
    const groupCommSubtotal = Number(
      groupItems.reduce((s, r) => s + r.commissionAmount, 0).toFixed(3)
    );

    invoiceGroups.push({
      saleId: sale.id || invNo,
      invoiceNumber: invNo,
      saleDate,
      customerName: customer,
      paymentMethod,
      grandTotal: Number((sale.grandTotal || 0).toFixed(3)),
      paidAmount: Number((sale.paidAmount || 0).toFixed(3)),
      dueAmount: Number((sale.dueAmount || 0).toFixed(3)),
      reassignedTag: Boolean(sale.staffAssignmentUpdatedAt),
      items: groupItems,
      totalQty: groupTotalQty,
      totalSales: groupTotalSales,
      totalCost: groupTotalCost,
      totalProfit: groupTotalProfit,
      commissionSubtotal: groupCommSubtotal,
    });
  });

  // Reconcile any tiny rounding/pooling tolerance on un-snapshotted legacy rows when an authoritative commission total is supplied
  if (
    typeof authoritativeEarnedCommission === 'number' &&
    legacyItemIndices.length > 0 &&
    allItemRows.length > 0
  ) {
    const currentSum = Number(
      allItemRows.reduce((s, r) => s + r.commissionAmount, 0).toFixed(3)
    );
    const diff = Number((authoritativeEarnedCommission - currentSum).toFixed(3));
    if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.15) {
      const targetIdx =
        [...legacyItemIndices].reverse().find((i) => allItemRows[i].commissionAmount + diff >= 0) ??
        legacyItemIndices[legacyItemIndices.length - 1];
      allItemRows[targetIdx].commissionAmount = Number(
        Math.max(0, allItemRows[targetIdx].commissionAmount + diff).toFixed(3)
      );
      // Sync group subtotal
      const targetInv = allItemRows[targetIdx].invoiceNumber;
      const grp = invoiceGroups.find((g) => g.invoiceNumber === targetInv);
      if (grp) {
        grp.commissionSubtotal = Number(
          grp.items.reduce((s, r) => s + r.commissionAmount, 0).toFixed(3)
        );
      }
    }
  }

  const totalQty = Number(allItemRows.reduce((sum, r) => sum + r.quantity, 0).toFixed(2));
  const totalSales = Number(allItemRows.reduce((sum, r) => sum + r.salesAmount, 0).toFixed(3));
  const totalCost = Number(allItemRows.reduce((sum, r) => sum + r.costAmount, 0).toFixed(3));
  const totalProfit = Number(allItemRows.reduce((sum, r) => sum + r.profitAmount, 0).toFixed(3));
  const totalCommission = Number(
    allItemRows.reduce((sum, r) => sum + r.commissionAmount, 0).toFixed(3)
  );

  return {
    items: allItemRows,
    invoiceGroups,
    refundedSales: sortedRefunded,
    totalInvoices: invoiceGroups.length,
    totalQty,
    totalSales,
    totalCost,
    totalProfit,
    totalCommission,
  };
}

/**
 * Expands a staff/agent's non-refunded sales into item-wise rows while preserving
 * full invoice-wise subtotals, unit selling prices, applied commission rules, and
 * 100% reconciliation with storage commission calculations.
 */
export function buildStaffItemWiseSalesRows(
  salesman: Salesman,
  sales: Sale[],
  authoritativeEarnedCommission?: number
): StaffItemWiseBreakdownResult {
  const rule = extractEmployeeCommissionRule(salesman);
  return buildDetailedInvoiceCommissionStatement({
    employeeType: 'field_agent',
    employeeId: salesman.id,
    employeeName: salesman.name,
    rule,
    sales,
    authoritativeEarnedCommission,
  });
}

// ============================================================================
// SHARED A4 STATEMENT LAYOUT PRIMITIVES
// ============================================================================

export interface PdfLayoutContext {
  doc: jsPDF;
  pageW: number;
  pageH: number;
  marginX: number;
  contentW: number;
  bottomMargin: number;
  y: number;
  shopName: string;
  reportTitle: string;
  periodLabel: string;
  continuationSubtitle?: string;
}

export function createPortraitPdfContext(
  shopName: string,
  reportTitle: string,
  periodLabel: string
): PdfLayoutContext {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  return {
    doc,
    pageW: 210,
    pageH: 297,
    marginX: 14,
    contentW: 182,
    bottomMargin: 16,
    y: 12,
    shopName: shopName || 'QUICK BILL',
    reportTitle,
    periodLabel,
  };
}

function renderContinuationBanner(ctx: PdfLayoutContext): void {
  const { doc, marginX, contentW, shopName, reportTitle, periodLabel, continuationSubtitle } = ctx;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, ctx.y, contentW, 8, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  const leftText = continuationSubtitle
    ? `${shopName.toUpperCase()}  |  ${continuationSubtitle} (Continued)`
    : `${shopName.toUpperCase()}  |  ${reportTitle} (Continued)`;
  doc.text(leftText.slice(0, 74), marginX + 3, ctx.y + 5.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(250, 204, 21);
  doc.text(periodLabel.slice(0, 32), marginX + contentW - 3, ctx.y + 5.2, { align: 'right' });
  ctx.y += 10.5;
}

export function ensureSpace(ctx: PdfLayoutContext, neededHeight: number, onNewPage?: () => void): void {
  if (ctx.y + neededHeight > ctx.pageH - ctx.bottomMargin) {
    ctx.doc.addPage();
    ctx.y = 12;
    renderContinuationBanner(ctx);
    if (onNewPage) onNewPage();
  }
}

/**
 * Section 1: Centered Professional Shop Header using ONLY the target shop's saved info & logo.
 */
export function renderShopStatementHeader(
  ctx: PdfLayoutContext,
  shop: ShopPdfMetadata,
  logoData: { dataUrl: string; width: number; height: number } | null,
  reportMeta: {
    title: string;
    subtitle: string;
    periodLabel: string;
    generatedDateDisplay: string;
    generatedByName: string;
  }
): void {
  const { doc, pageW, marginX, contentW } = ctx;
  const centerX = pageW / 2;

  // Top Navy Accent Bar
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, ctx.y, contentW, 2, 'F');
  ctx.y += 4;

  // Centered Shop Logo (if saved and loaded)
  if (logoData) {
    try {
      const maxLogoW = 32;
      const maxLogoH = 16;
      const ratio = logoData.width / (logoData.height || 1);
      let renderW = maxLogoH * ratio;
      let renderH = maxLogoH;
      if (renderW > maxLogoW) {
        renderW = maxLogoW;
        renderH = maxLogoW / (ratio || 1);
      }
      const logoX = centerX - renderW / 2;
      doc.addImage(logoData.dataUrl, 'PNG', logoX, ctx.y, renderW, renderH);
      ctx.y += renderH + 3;
    } catch {
      // Safe no-op if logo draw fails
    }
  }

  // Centered Shop Name
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text((shop.shopName || 'QUICK BILL').toUpperCase(), centerX, ctx.y + 3.5, {
    align: 'center',
  });
  ctx.y += 5.8;

  // Centered Shop Address (wrapped cleanly if long)
  if (shop.shopLocation && shop.shopLocation.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    const addrLines = doc.splitTextToSize(shop.shopLocation.trim(), contentW - 16) as string[];
    addrLines.slice(0, 2).forEach((line) => {
      doc.text(line, centerX, ctx.y + 2.5, { align: 'center' });
      ctx.y += 3.6;
    });
  }

  // Centered Business Registration & Contact Line (Phone, Email, CR, VAT/TRN)
  const businessDetails = [
    shop.shopPhone ? `Tel: ${shop.shopPhone}` : '',
    shop.shopEmail ? `Email: ${shop.shopEmail}` : '',
    shop.shopCr ? `CR No: ${shop.shopCr}` : '',
    shop.shopVatNumber ? `VAT / TRN: ${shop.shopVatNumber}` : '',
  ].filter(Boolean);

  if (businessDetails.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(71, 85, 105);
    const detailText = businessDetails.join('   |   ');
    const detailLines = doc.splitTextToSize(detailText, contentW - 8) as string[];
    detailLines.slice(0, 2).forEach((line) => {
      doc.text(line, centerX, ctx.y + 2.5, { align: 'center' });
      ctx.y += 3.5;
    });
  }

  if (shop.shopTagline && shop.shopTagline.trim()) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(shop.shopTagline.trim().slice(0, 95), centerX, ctx.y + 2.4, { align: 'center' });
    ctx.y += 3.5;
  }

  ctx.y += 1.5;

  // Statement Title Banner
  const titleBarH = 15.5;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, ctx.y, contentW, titleBarH, 1.8, 1.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(reportMeta.title.slice(0, 62), marginX + 4, ctx.y + 6.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(203, 213, 225);
  doc.text(reportMeta.subtitle.slice(0, 78), marginX + 4, ctx.y + 11.6);

  // Right-aligned Period + PDF Generation Date inside banner
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text(`Period: ${reportMeta.periodLabel}`.slice(0, 38), marginX + contentW - 4, ctx.y + 5.8, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Generated: ${reportMeta.generatedDateDisplay}  |  By: ${reportMeta.generatedByName}`.slice(0, 44),
    marginX + contentW - 4,
    ctx.y + 11.4,
    { align: 'right' }
  );

  ctx.y += titleBarH + 4;
}

/**
 * Section 2: Staff / Field Agent Information & KPI Strip
 */
function renderEmployeeInfoSection(
  ctx: PdfLayoutContext,
  info: {
    name: string;
    employeeId?: string;
    phone?: string;
    roleLabel: string;
    periodLabel: string;
    commissionRuleDescription: string;
    totalInvoices: number;
    refundedCount: number;
    totalItemsSold: number;
    totalEligibleSales: number;
    monthlySalary?: number;
    totalCommissionEarned: number;
    isFieldAgent?: boolean;
    currentHandCash?: number;
    workflowNote?: string;
    filterSummary?: string;
  }
): void {
  const { doc, marginX, contentW } = ctx;
  ensureSpace(ctx, 42);

  // Top Details Box (Name, Employee ID, Period, Assigned Role)
  const metaBoxH = info.filterSummary ? 20 : 15.5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, ctx.y, contentW, metaBoxH, 1.5, 1.5, 'FD');

  const col1X = marginX + 3.5;
  const col2X = marginX + 94;

  // Row 1
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('EMPLOYEE NAME:', col1X, ctx.y + 4.8);
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${info.name}${info.phone ? ` (${info.phone})` : ''}`.slice(0, 44),
    col1X + 27,
    ctx.y + 4.8
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('EMPLOYEE ID:', col2X, ctx.y + 4.8);
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text((info.employeeId || '-').slice(0, 30), col2X + 23, ctx.y + 4.8);

  // Row 2
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('ASSIGNED ROLE:', col1X, ctx.y + 10.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(30, 64, 175);
  doc.text(info.roleLabel.slice(0, 40), col1X + 27, ctx.y + 10.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('REPORT PERIOD:', col2X, ctx.y + 10.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(15, 23, 42);
  doc.text(info.periodLabel.slice(0, 32), col2X + 25, ctx.y + 10.2);

  // Optional 3rd line inside box (Filter or Workflow)
  if (info.filterSummary) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.4);
    doc.setTextColor(100, 116, 139);
    doc.text(`Notes / Filters: ${info.filterSummary}`.slice(0, 110), col1X, ctx.y + 15.6);
  }

  ctx.y += metaBoxH + 2.5;

  // 5 Performance & Compensation KPI Cards:
  // Total Invoices | Total Items Sold | Eligible Sales Amount | Main / Basic Salary | Total Commission Earned
  const kpiGap = 2.5;
  const kpiW = (contentW - kpiGap * 4) / 5;
  const kpiH = 16;
  const salaryValue = typeof info.monthlySalary === 'number' ? info.monthlySalary : 0;

  const cards: Array<{
    label: string;
    value: string;
    sub: string;
    bg: [number, number, number];
    border: [number, number, number];
    fg: [number, number, number];
  }> = [
    {
      label: 'TOTAL INVOICES',
      value: String(info.totalInvoices),
      sub:
        info.refundedCount > 0
          ? `+${info.refundedCount} refunded excl.`
          : 'Eligible invoices',
      bg: [248, 250, 252],
      border: [203, 213, 225],
      fg: [15, 23, 42],
    },
    {
      label: 'ITEMS SOLD',
      value: String(info.totalItemsSold),
      sub: 'Total unit quantity',
      bg: [238, 242, 255],
      border: [199, 210, 254],
      fg: [55, 48, 163],
    },
    {
      label: 'ELIGIBLE SALES',
      value: formatBHD(info.totalEligibleSales),
      sub: 'Net sales revenue',
      bg: [236, 253, 245],
      border: [167, 243, 208],
      fg: [6, 95, 70],
    },
    {
      label: 'MAIN / BASIC SALARY',
      value: formatBHD(salaryValue),
      sub: 'Monthly base salary',
      bg: [239, 246, 255],
      border: [147, 197, 253],
      fg: [30, 64, 175],
    },
    {
      label: 'TOTAL COMMISSION',
      value: formatBHD(info.totalCommissionEarned),
      sub: info.commissionRuleDescription || 'Item-wise rate',
      bg: [254, 243, 199],
      border: [252, 211, 77],
      fg: [146, 64, 14],
    },
  ];

  cards.forEach((c, idx) => {
    const x = marginX + (kpiW + kpiGap) * idx;
    doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
    doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
    doc.setLineWidth(0.22);
    doc.roundedRect(x, ctx.y, kpiW, kpiH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.3);
    doc.setTextColor(c.fg[0], c.fg[1], c.fg[2]);
    doc.text(c.label, x + 2, ctx.y + 4.3);

    doc.setFontSize(8.1);
    doc.text(c.value, x + 2, ctx.y + 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.2);
    doc.setTextColor(71, 85, 105);
    doc.text(c.sub.slice(0, 22), x + 2, ctx.y + 14);
  });

  ctx.y += kpiH + 2.5;

  // Workflow Policy / Field Agent Hand Cash Callout (separated strictly from payroll)
  if (info.isFieldAgent && info.currentHandCash !== undefined) {
    ensureSpace(ctx, 8);
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(252, 211, 77);
    doc.roundedRect(marginX, ctx.y, contentW, 6.5, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(146, 64, 14);
    doc.text(
      `Field Agent Cash Workflow — Current Hand Cash Balance (Separate from Payroll): ${formatBHD(
        info.currentHandCash
      )}`,
      marginX + 3,
      ctx.y + 4.3
    );
    ctx.y += 8.5;
  } else if (info.workflowNote) {
    ensureSpace(ctx, 8);
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(marginX, ctx.y, contentW, 6.5, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(22, 101, 52);
    doc.text(info.workflowNote.slice(0, 105), marginX + 3, ctx.y + 4.3);
    ctx.y += 8.5;
  } else {
    ctx.y += 1.5;
  }
}

/**
 * Section 3: Complete Invoice-Wise & Item-Wise Commission Table with Invoice Subtotals & Overall Total.
 * Repeats table headers on every new page and prevents awkward mid-row/mid-subtotal splits.
 */
function renderInvoiceItemCommissionTable(
  ctx: PdfLayoutContext,
  breakdown: StaffItemWiseBreakdownResult
): void {
  const { doc, marginX, contentW } = ctx;

  // Columns totaling 182mm: 16 + 22 + 42 + 8 + 18 + 19 + 18 + 20 + 19 = 182mm
  const cols = {
    date: 16,
    inv: 22,
    item: 42,
    qty: 8,
    unitPrice: 18,
    saleAmt: 19,
    profit: 18,
    rule: 20,
    comm: 19,
  };

  const drawTableHeader = () => {
    doc.setFillColor(30, 41, 59); // slate-800
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.2);
    doc.rect(marginX, ctx.y, contentW, 6.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.9);
    doc.setTextColor(255, 255, 255);

    let x = marginX;
    doc.text('DATE', x + 1.2, ctx.y + 4.5);
    x += cols.date;
    doc.text('INVOICE #', x + 1.2, ctx.y + 4.5);
    x += cols.inv;
    doc.text('PRODUCT / ITEM', x + 1.2, ctx.y + 4.5);
    x += cols.item;
    doc.text('QTY', x + cols.qty - 1, ctx.y + 4.5, { align: 'right' });
    x += cols.qty;
    doc.text('UNIT PRICE', x + cols.unitPrice - 1, ctx.y + 4.5, { align: 'right' });
    x += cols.unitPrice;
    doc.text('SALE AMT', x + cols.saleAmt - 1, ctx.y + 4.5, { align: 'right' });
    x += cols.saleAmt;
    doc.text('PROFIT', x + cols.profit - 1, ctx.y + 4.5, { align: 'right' });
    x += cols.profit;
    doc.text('RATE / RULE', x + 1.2, ctx.y + 4.5);
    x += cols.rule;
    doc.text('ITEM COMM.', x + cols.comm - 1, ctx.y + 4.5, { align: 'right' });

    ctx.y += 6.8;
  };

  // Ensure Section Title + Table Header + At least 1 row stay together
  ensureSpace(ctx, 24);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('INVOICE-WISE & ITEM-WISE COMMISSION DETAILS', marginX, ctx.y + 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${breakdown.totalInvoices} eligible invoice(s)  |  ${breakdown.items.length} itemized line(s)  |  ${breakdown.totalQty} total unit(s)`,
    marginX,
    ctx.y + 5.8
  );
  ctx.y += 8.2;

  drawTableHeader();

  if (breakdown.invoiceGroups.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.rect(marginX, ctx.y, contentW, 8.5, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.2);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'No eligible active sales invoices recorded for this employee within the selected period.',
      marginX + 3.5,
      ctx.y + 5.5
    );
    ctx.y += 11;
  } else {
    breakdown.invoiceGroups.forEach((grp, grpIdx) => {
      const isMultiItem = grp.items.length > 1;
      const subtotalH = isMultiItem ? 6.2 : 0;

      // Keep small invoices (<= 3 items) intact on the same page whenever possible
      if (grp.items.length <= 3) {
        const estimatedGroupH = grp.items.length * 7.2 + subtotalH;
        ensureSpace(ctx, estimatedGroupH, drawTableHeader);
      }

      grp.items.forEach((it, itemIdx) => {
        const isLastItem = itemIdx === grp.items.length - 1;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.1);
        const itemNameLines = doc.splitTextToSize(
          it.itemName || 'Item',
          cols.item - 2.4
        ) as string[];
        const displayLines = itemNameLines.slice(0, 2);
        if (itemNameLines.length > 2 && displayLines[1]) {
          displayLines[1] = `${displayLines[1].slice(0, Math.max(1, displayLines[1].length - 3))}...`;
        }
        const hasSubInvTag = grp.reassignedTag && itemIdx === 0;
        const rowH = displayLines.length > 1 || hasSubInvTag ? 8.8 : 6.4;
        const neededWithSubtotal = rowH + (isLastItem ? subtotalH : 0);

        ensureSpace(ctx, neededWithSubtotal, drawTableHeader);

        const evenGroup = grpIdx % 2 === 0;
        if (!it.eligible) {
          doc.setFillColor(248, 250, 252);
        } else if (evenGroup) {
          doc.setFillColor(255, 255, 255);
        } else {
          doc.setFillColor(249, 250, 251);
        }
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.12);
        doc.rect(marginX, ctx.y, contentW, rowH, 'FD');

        const textY = displayLines.length > 1 || hasSubInvTag ? ctx.y + 3.6 : ctx.y + 4.3;
        let x = marginX;

        // Date
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.9);
        doc.setTextColor(71, 85, 105);
        doc.text(it.saleDate, x + 1.2, textY);
        x += cols.date;

        // Invoice #
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.9);
        doc.setTextColor(37, 99, 235);
        const invText = (it.invoiceNumber || '-').slice(0, 16);
        doc.text(invText, x + 1.2, textY);
        if (hasSubInvTag) {
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(5);
          doc.setTextColor(100, 116, 139);
          doc.text('[Reassigned]', x + 1.2, textY + 3.4);
        }
        x += cols.inv;

        // Product / Item Name (1 or 2 lines)
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.1);
        doc.setTextColor(15, 23, 42);
        displayLines.forEach((ln, lnIdx) => {
          doc.text(ln, x + 1.2, textY + lnIdx * 3.3);
        });
        x += cols.item;

        // Qty
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.1);
        doc.setTextColor(51, 65, 85);
        doc.text(String(it.quantity), x + cols.qty - 1, textY, { align: 'right' });
        x += cols.qty;

        // Unit Price
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
        doc.text(it.unitPrice.toFixed(3), x + cols.unitPrice - 1, textY, { align: 'right' });
        x += cols.unitPrice;

        // Sale Amount
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(15, 23, 42);
        doc.text(it.salesAmount.toFixed(3), x + cols.saleAmt - 1, textY, { align: 'right' });
        x += cols.saleAmt;

        // Profit
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(
          it.profitAmount >= 0 ? 5 : 225,
          it.profitAmount >= 0 ? 150 : 29,
          it.profitAmount >= 0 ? 105 : 72
        );
        doc.text(it.profitAmount.toFixed(3), x + cols.profit - 1, textY, { align: 'right' });
        x += cols.profit;

        // Applied Rule / Rate
        doc.setFont('helvetica', it.eligible ? 'normal' : 'italic');
        doc.setFontSize(5.7);
        doc.setTextColor(it.eligible ? 71 : 148, it.eligible ? 85 : 163, it.eligible ? 105 : 184);
        doc.text(it.appliedRuleLabel.slice(0, 15), x + 1.2, textY);
        x += cols.rule;

        // Commission Earned
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(it.eligible ? 180 : 148, it.eligible ? 83 : 163, it.eligible ? 9 : 184);
        doc.text(it.commissionAmount.toFixed(3), x + cols.comm - 1, textY, { align: 'right' });

        ctx.y += rowH;
      });

      // Multi-Item Invoice Commission Subtotal Row
      if (isMultiItem) {
        doc.setFillColor(254, 249, 231); // subtle warm subtotal tint
        doc.setDrawColor(217, 119, 6);
        doc.setLineWidth(0.15);
        doc.rect(marginX, ctx.y, contentW, subtotalH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.9);
        doc.setTextColor(120, 53, 15);
        const subLabel = `Invoice ${grp.invoiceNumber} Subtotal (${grp.items.length} items, ${grp.totalQty} pcs)  |  ${grp.customerName}${
          grp.reassignedTag ? ' [Reassigned]' : ''
        }`;
        doc.text(subLabel.slice(0, 62), marginX + 2, ctx.y + 4.1);

        let sx = marginX + cols.date + cols.inv + cols.item;
        doc.text(String(grp.totalQty), sx + cols.qty - 1, ctx.y + 4.1, { align: 'right' });
        sx += cols.qty + cols.unitPrice;
        doc.text(grp.totalSales.toFixed(3), sx + cols.saleAmt - 1, ctx.y + 4.1, {
          align: 'right',
        });
        sx += cols.saleAmt;
        doc.setTextColor(6, 95, 70);
        doc.text(grp.totalProfit.toFixed(3), sx + cols.profit - 1, ctx.y + 4.1, {
          align: 'right',
        });
        sx += cols.profit + cols.rule;
        doc.setTextColor(146, 64, 14);
        doc.text(grp.commissionSubtotal.toFixed(3), sx + cols.comm - 1, ctx.y + 4.1, {
          align: 'right',
        });

        ctx.y += subtotalH;
      } else {
        // Subtle invoice group separator bottom edge for clear visual distinction between invoices
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.25);
        doc.line(marginX, ctx.y, marginX + contentW, ctx.y);
      }
    });

    // Overall Table Grand Totals Row
    ensureSpace(ctx, 10, drawTableHeader);
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.28);
    doc.rect(marginX, ctx.y, contentW, 7.6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `OVERALL TOTALS (${breakdown.totalInvoices} Invoices | ${breakdown.items.length} Items):`,
      marginX + 2,
      ctx.y + 4.9
    );

    let tx = marginX + cols.date + cols.inv + cols.item;
    doc.text(String(breakdown.totalQty), tx + cols.qty - 1, ctx.y + 4.9, { align: 'right' });
    tx += cols.qty + cols.unitPrice;
    doc.text(formatBHD(breakdown.totalSales), tx + cols.saleAmt - 1, ctx.y + 4.9, {
      align: 'right',
    });
    tx += cols.saleAmt;
    doc.setTextColor(6, 95, 70);
    doc.text(formatBHD(breakdown.totalProfit), tx + cols.profit - 1, ctx.y + 4.9, {
      align: 'right',
    });
    tx += cols.profit + cols.rule;
    doc.setTextColor(146, 64, 14);
    doc.text(formatBHD(breakdown.totalCommission), tx + cols.comm - 1, ctx.y + 4.9, {
      align: 'right',
    });

    ctx.y += 10.5;
  }

  // Excluded Refunded / Cancelled Invoices Section (0.000 BHD Commission)
  if (breakdown.refundedSales.length > 0) {
    ensureSpace(ctx, 18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(190, 18, 60);
    doc.text(
      `EXCLUDED REFUNDED / CANCELLED INVOICES (${breakdown.refundedSales.length}) — 0.000 BHD COMMISSION`,
      marginX,
      ctx.y + 2
    );
    ctx.y += 4.5;

    breakdown.refundedSales.forEach((rs) => {
      ensureSpace(ctx, 6.5);
      doc.setFillColor(255, 241, 242);
      doc.setDrawColor(254, 205, 211);
      doc.setLineWidth(0.15);
      doc.rect(marginX, ctx.y, contentW, 6.2, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(159, 18, 57);
      const rText = `${formatShortSaleDate(rs.date || rs.createdAt)}  |  ${
        rs.invoiceNumber || rs.id
      }  |  ${rs.customerName || 'Walk-in'}  |  REFUNDED (Original: ${formatBHD(rs.grandTotal || 0)})`;
      doc.text(rText.slice(0, 88), marginX + 2.5, ctx.y + 4.1);

      doc.setFont('helvetica', 'bold');
      doc.text('Comm: 0.000 BD', marginX + contentW - 2.5, ctx.y + 4.1, { align: 'right' });
      ctx.y += 6.2;
    });
    ctx.y += 4;
  }
}

/**
 * Section 4: Separate Salary, Commission, Bonus, Deductions & Total Earnings Reconciliation Block
 */
function renderFinancialSummarySection(
  ctx: PdfLayoutContext,
  summary: ReturnType<typeof resolveCompensationTotals>
): void {
  const { doc, marginX, contentW } = ctx;
  ensureSpace(ctx, 56);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('COMPENSATION SUMMARY — SALARY, COMMISSION & BALANCES', marginX, ctx.y + 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Salary and Commission payouts are accounted strictly separately without cross-crediting',
    marginX,
    ctx.y + 5.8
  );
  ctx.y += 8;

  const colGap = 4;
  const colW = (contentW - colGap) / 2; // 89mm each
  const leftX = marginX;
  const rightX = marginX + colW + colGap;

  // Left Box: EARNINGS BREAKDOWN
  const leftRows: Array<{ label: string; value: string; bold?: boolean; accent?: [number, number, number]; dark?: boolean }> = [
    { label: 'Monthly Basic Salary', value: formatBHD(summary.monthlySalary), accent: [55, 48, 163] },
    { label: 'Total Item-Wise Commission', value: formatBHD(summary.earnedCommission), accent: [146, 64, 14] },
    { label: 'Additional Bonus', value: `+${formatBHD(summary.bonusTotal)}`, accent: [5, 150, 105] },
    { label: 'Deductions', value: `-${formatBHD(summary.deductionsTotal)}`, accent: [190, 18, 60] },
    {
      label: 'TOTAL EARNINGS (Salary + Comm + Bonus - Ded)',
      value: formatBHD(summary.totalEarnings),
      bold: true,
      dark: true,
    },
  ];

  // Right Box: PAYMENTS & REMAINING BALANCES
  const rightRows: Array<{ label: string; value: string; bold?: boolean; accent?: [number, number, number]; dark?: boolean }> = [
    { label: 'Salary Paid (Disbursed)', value: formatBHD(summary.salaryPaid), accent: [5, 150, 105] },
    { label: 'Remaining Salary Due', value: formatBHD(summary.remainingSalary), accent: [190, 18, 60] },
    { label: 'Commission Paid (Disbursed)', value: formatBHD(summary.commissionPaid), accent: [5, 150, 105] },
    { label: 'Remaining Commission Due', value: formatBHD(summary.remainingCommission), accent: [190, 18, 60] },
    { label: 'Total Amount Paid (Salary + Commission)', value: formatBHD(summary.totalPaid), bold: true, accent: [15, 23, 42] },
    { label: 'FINAL REMAINING PAYABLE', value: formatBHD(summary.finalRemainingPayable), bold: true, dark: true },
  ];

  const rowH = 6.2;
  const startY = ctx.y;

  // Header Left
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(199, 210, 254);
  doc.setLineWidth(0.2);
  doc.rect(leftX, startY, colW, 6.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(55, 48, 163);
  doc.text('A. EARNINGS BREAKDOWN', leftX + 2.5, startY + 4.2);

  leftRows.forEach((r, idx) => {
    const ry = startY + 6.2 + idx * rowH;
    if (r.dark) {
      doc.setFillColor(15, 23, 42);
      doc.setDrawColor(15, 23, 42);
      doc.rect(leftX, ry, colW, rowH + 0.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.3);
      doc.setTextColor(250, 204, 21);
      doc.text(r.label, leftX + 2.5, ry + 4.5);
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text(r.value, leftX + colW - 2.5, ry + 4.5, { align: 'right' });
    } else {
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(leftX, ry, colW, rowH, 'FD');
      doc.setFont('helvetica', r.bold ? 'bold' : 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(51, 65, 85);
      doc.text(r.label, leftX + 2.5, ry + 4.2);
      doc.setFont('helvetica', 'bold');
      const ac = r.accent || [15, 23, 42];
      doc.setTextColor(ac[0], ac[1], ac[2]);
      doc.text(r.value, leftX + colW - 2.5, ry + 4.2, { align: 'right' });
    }
  });

  // Header Right
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.setLineWidth(0.2);
  doc.rect(rightX, startY, colW, 6.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(6, 95, 70);
  doc.text('B. DISBURSEMENTS & REMAINING DUE', rightX + 2.5, startY + 4.2);

  rightRows.forEach((r, idx) => {
    const ry = startY + 6.2 + idx * rowH;
    if (r.dark) {
      doc.setFillColor(15, 23, 42);
      doc.setDrawColor(15, 23, 42);
      doc.rect(rightX, ry, colW, rowH + 0.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(110, 231, 183);
      doc.text(r.label, rightX + 2.5, ry + 4.5);
      doc.setFontSize(7.8);
      doc.setTextColor(255, 255, 255);
      doc.text(r.value, rightX + colW - 2.5, ry + 4.5, { align: 'right' });
    } else {
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(rightX, ry, colW, rowH, 'FD');
      doc.setFont('helvetica', r.bold ? 'bold' : 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(51, 65, 85);
      doc.text(r.label, rightX + 2.5, ry + 4.2);
      doc.setFont('helvetica', 'bold');
      const ac = r.accent || [15, 23, 42];
      doc.setTextColor(ac[0], ac[1], ac[2]);
      doc.text(r.value, rightX + colW - 2.5, ry + 4.2, { align: 'right' });
    }
  });

  const blockH = 6.2 + Math.max(leftRows.length, rightRows.length) * rowH + 0.8;
  ctx.y = startY + blockH + 4.5;
}

/**
 * Section 5: Payment & Adjustment History Table showing Date, Type (Salary / Commission / Bonus / Adjustment),
 * Amount, Payment Method, Reference/Note, plus separate Total Salary Paid & Total Commission Paid totals.
 */
function renderPaymentHistorySection(
  ctx: PdfLayoutContext,
  payments: StaffCommissionPayment[],
  adjustments: StaffCommissionAdjustment[],
  totals: { salaryPaid: number; commissionPaid: number; bonusTotal: number; deductionsTotal: number }
): void {
  const { doc, marginX, contentW } = ctx;

  // Merge cash payments and payroll adjustments into unified chronological ledger rows
  interface HistoryEntry {
    date: string;
    typeLabel: string;
    category: 'salary' | 'commission' | 'bonus' | 'deduction';
    method: string;
    reference: string;
    amountDisplay: string;
  }

  const entries: HistoryEntry[] = [];

  (payments || [])
    .filter((p) => !p.isDeleted)
    .forEach((p) => {
      const isSalary = p.paymentCategory === 'salary';
      const refParts = [p.referenceNo ? `Ref: ${p.referenceNo}` : '', p.notes || ''].filter(Boolean);
      entries.push({
        date: formatShortSaleDate(p.paymentDate || p.createdAt),
        typeLabel: isSalary ? 'SALARY' : 'COMMISSION',
        category: isSalary ? 'salary' : 'commission',
        method: p.paymentMethod || 'Cash',
        reference: refParts.join(' — ') || '-',
        amountDisplay: formatBHD(p.amount || 0),
      });
    });

  (adjustments || [])
    .filter((a) => !a.isDeleted)
    .forEach((a) => {
      const isDeduction = a.adjustmentType === 'deduction';
      entries.push({
        date: formatShortSaleDate(a.date || a.createdAt),
        typeLabel: isDeduction ? 'ADJUSTMENT (DEDUCTION)' : 'BONUS',
        category: isDeduction ? 'deduction' : 'bonus',
        method: 'Payroll Adjustment',
        reference: a.reason || '-',
        amountDisplay: `${isDeduction ? '-' : '+'}${formatBHD(a.amount || 0)}`,
      });
    });

  entries.sort((a, b) => a.date.localeCompare(b.date));

  // Total 182mm: 22 + 34 + 30 + 68 + 28 = 182mm
  const pCols = {
    date: 22,
    type: 34,
    method: 30,
    ref: 68,
    amount: 28,
  };

  const drawPayHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, ctx.y, contentW, 6.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(51, 65, 85);

    let x = marginX;
    doc.text('PAYMENT DATE', x + 1.5, ctx.y + 4.3);
    x += pCols.date;
    doc.text('PAYMENT TYPE', x + 1.5, ctx.y + 4.3);
    x += pCols.type;
    doc.text('METHOD', x + 1.5, ctx.y + 4.3);
    x += pCols.method;
    doc.text('REFERENCE / NOTE', x + 1.5, ctx.y + 4.3);
    x += pCols.ref;
    doc.text('AMOUNT (BHD)', x + pCols.amount - 1.5, ctx.y + 4.3, { align: 'right' });

    ctx.y += 6.5;
  };

  ensureSpace(ctx, 24);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('PAYMENT & ADJUSTMENT HISTORY', marginX, ctx.y + 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Itemized Salary payouts, Commission payouts, Bonuses, and Deductions with separate totals',
    marginX,
    ctx.y + 5.8
  );
  ctx.y += 8;

  drawPayHeader();

  if (entries.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.rect(marginX, ctx.y, contentW, 7.5, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('No salary or commission payments recorded in this period.', marginX + 3, ctx.y + 4.8);
    ctx.y += 7.5;
  } else {
    entries.forEach((e, idx) => {
      ensureSpace(ctx, 7, drawPayHeader);

      doc.setFillColor(
        idx % 2 === 0 ? 255 : 248,
        idx % 2 === 0 ? 255 : 250,
        idx % 2 === 0 ? 255 : 252
      );
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.12);
      doc.rect(marginX, ctx.y, contentW, 6.6, 'FD');

      let x = marginX;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(51, 65, 85);
      doc.text(e.date, x + 1.5, ctx.y + 4.3);
      x += pCols.date;

      doc.setFont('helvetica', 'bold');
      if (e.category === 'salary') {
        doc.setTextColor(67, 56, 202);
      } else if (e.category === 'commission') {
        doc.setTextColor(180, 83, 9);
      } else if (e.category === 'bonus') {
        doc.setTextColor(5, 150, 105);
      } else {
        doc.setTextColor(190, 18, 60);
      }
      doc.text(e.typeLabel.slice(0, 22), x + 1.5, ctx.y + 4.3);
      x += pCols.type;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(e.method.slice(0, 18), x + 1.5, ctx.y + 4.3);
      x += pCols.method;

      doc.setTextColor(15, 23, 42);
      doc.text(e.reference.slice(0, 44), x + 1.5, ctx.y + 4.3);
      x += pCols.ref;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(
        e.category === 'deduction' ? 190 : 15,
        e.category === 'deduction' ? 18 : 23,
        e.category === 'deduction' ? 60 : 42
      );
      doc.text(e.amountDisplay, x + pCols.amount - 1.5, ctx.y + 4.3, { align: 'right' });

      ctx.y += 6.6;
    });
  }

  // Separate Totals Strip for Total Salary Paid vs Total Commission Paid
  ensureSpace(ctx, 10);
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(199, 210, 254);
  doc.setLineWidth(0.2);
  doc.rect(marginX, ctx.y, contentW, 7.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(55, 48, 163);
  doc.text(`Total Salary Paid: ${formatBHD(totals.salaryPaid)}`, marginX + 3, ctx.y + 4.9);

  doc.setTextColor(146, 64, 14);
  doc.text(`Total Commission Paid: ${formatBHD(totals.commissionPaid)}`, marginX + 64, ctx.y + 4.9);

  doc.setTextColor(15, 23, 42);
  doc.text(
    `Total Disbursed: ${formatBHD(Number((totals.salaryPaid + totals.commissionPaid).toFixed(3)))}`,
    marginX + contentW - 3,
    ctx.y + 4.9,
    { align: 'right' }
  );

  ctx.y += 11;
}

export function renderSignatureBlock(ctx: PdfLayoutContext, generatedByName: string): void {
  const { doc, marginX, contentW } = ctx;
  ensureSpace(ctx, 20);

  const sigW = (contentW - 16) / 3;
  const labels = [
    { title: 'PREPARED & AUDITED BY', sub: `${generatedByName}  |  ${formatShortSaleDate(new Date().toISOString())}` },
    { title: 'EMPLOYEE ACKNOWLEDGEMENT', sub: 'Signature: ____________  |  Date: ________' },
    { title: 'PROPRIETOR / APPROVAL', sub: 'Authorized Sign: _________  |  Stamp' },
  ];

  labels.forEach((lbl, idx) => {
    const sx = marginX + (sigW + 8) * idx;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(51, 65, 85);
    doc.text(lbl.title, sx, ctx.y + 3.5);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(sx, ctx.y + 11.5, sx + sigW, ctx.y + 11.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(100, 116, 139);
    doc.text(lbl.sub.slice(0, 36), sx, ctx.y + 15);
  });

  ctx.y += 18;
}

export function applyPageFooters(
  doc: jsPDF,
  shopName: string,
  reportTitle: string,
  periodLabel: string,
  generatedByName: string
): void {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const ts = formatGeneratedDateDisplay();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 11.5, pageW - marginX, pageH - 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${(shopName || 'QUICK BILL').toUpperCase()} — ${reportTitle}  |  ${periodLabel}`.slice(0, 72),
      marginX,
      pageH - 7
    );
    doc.text(
      `By: ${generatedByName}  |  ${ts}  |  Page ${i} of ${totalPages}`,
      pageW - marginX,
      pageH - 7,
      { align: 'right' }
    );
  }
}

/**
 * Renders a complete single-employee financial statement body (Info -> Invoice-Wise Items ->
 * Financial Summary -> Payment History) into an open PdfLayoutContext.
 */
function renderFullEmployeeStatementBody(
  ctx: PdfLayoutContext,
  opts: {
    name: string;
    employeeId?: string;
    phone?: string;
    roleLabel: string;
    periodLabel: string;
    employeeType: 'staff' | 'field_agent' | 'linked';
    rule: StaffCommissionRule;
    sales: Sale[];
    refundedSales?: Sale[];
    authoritativeEarnedCommission?: number;
    monthlySalary: number;
    salaryPaid?: number;
    commissionPaid?: number;
    bonusTotal?: number;
    deductionsTotal?: number;
    netAdjustments?: number;
    payments?: StaffCommissionPayment[];
    adjustments?: StaffCommissionAdjustment[];
    isFieldAgent?: boolean;
    currentHandCash?: number;
    handovers?: CashHandover[];
    workflowNote?: string;
    filterSummary?: string;
  }
): void {
  const breakdown = buildDetailedInvoiceCommissionStatement({
    employeeType: opts.employeeType,
    employeeId: opts.employeeId || opts.name,
    employeeName: opts.name,
    rule: opts.rule,
    sales: opts.sales,
    refundedSales: opts.refundedSales,
    authoritativeEarnedCommission: opts.authoritativeEarnedCommission,
  });

  const earnedComm =
    typeof opts.authoritativeEarnedCommission === 'number'
      ? Number(opts.authoritativeEarnedCommission.toFixed(3))
      : breakdown.totalCommission;

  const compTotals = resolveCompensationTotals({
    monthlySalary: opts.monthlySalary,
    earnedCommission: earnedComm,
    bonusTotal: opts.bonusTotal,
    deductionsTotal: opts.deductionsTotal,
    netAdjustments: opts.netAdjustments,
    salaryPaid: opts.salaryPaid,
    commissionPaid: opts.commissionPaid,
    payments: opts.payments,
    adjustments: opts.adjustments,
  });

  ctx.continuationSubtitle = `${ctx.reportTitle} — ${opts.name}`;

  const formatRuleDesc = (r: StaffCommissionRule): string => {
    const anyDesc = (r as { description?: string }).description;
    if (anyDesc) return anyDesc;
    switch (r.commissionType) {
      case 'percentage':
        return `${Number(r.commissionRate || 0)}% of Profit`;
      case 'sales_percentage':
        return `${Number(r.commissionRate || 0)}% of Sales`;
      case 'fixed_per_item':
        return `${Number(r.fixedAmountPerItem || 0).toFixed(3)} BD / item`;
      case 'fixed_block':
        return `${Number(r.profitBlockSize || 5).toFixed(3)} BD profit = ${Number(
          r.commissionPerBlock || 0
        ).toFixed(3)} BD`;
      default:
        return 'No commission configured';
    }
  };

  renderEmployeeInfoSection(ctx, {
    name: opts.name,
    employeeId: opts.employeeId,
    phone: opts.phone,
    roleLabel: opts.roleLabel,
    periodLabel: opts.periodLabel,
    commissionRuleDescription: formatRuleDesc(opts.rule),
    totalInvoices: breakdown.totalInvoices,
    refundedCount: breakdown.refundedSales.length,
    totalItemsSold: breakdown.totalQty,
    totalEligibleSales: breakdown.totalSales,
    monthlySalary: compTotals.monthlySalary,
    totalCommissionEarned: compTotals.earnedCommission,
    isFieldAgent: opts.isFieldAgent,
    currentHandCash: opts.currentHandCash,
    workflowNote: opts.workflowNote,
    filterSummary: opts.filterSummary,
  });

  renderInvoiceItemCommissionTable(ctx, breakdown);

  renderFinancialSummarySection(ctx, compTotals);

  renderPaymentHistorySection(
    ctx,
    opts.payments || [],
    opts.adjustments || [],
    {
      salaryPaid: compTotals.salaryPaid,
      commissionPaid: compTotals.commissionPaid,
      bonusTotal: compTotals.bonusTotal,
      deductionsTotal: compTotals.deductionsTotal,
    }
  );
}

// ============================================================================
// 1. STAFF / FIELD AGENT COMMISSION & SALARY REPORT PDF
// ============================================================================

export async function generateStaffCommissionPdf(
  params: StaffCommissionPdfParams
): Promise<jsPDF> {
  const {
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    shopEmail = '',
    shopTagline = '',
    logoUrl,
    month,
    startDate,
    endDate,
    generatedByName = 'Shop Administrator',
    reportRows,
    allPaymentsInMonth,
    allAdjustmentsInMonth = [],
    totals,
  } = params;

  const logoData = await loadLogoAsPng(logoUrl);
  const monthLabel = formatMonthDisplay(month);
  const periodLabel = `${monthLabel} (${startDate} to ${endDate})`;
  const reportTitle =
    reportRows.length === 1
      ? `${reportRows[0].salesman.name.toUpperCase()} — MONTHLY STATEMENT`
      : 'STAFF & FIELD AGENT MONTHLY COMPENSATION REPORT';

  const shopMeta: ShopPdfMetadata = {
    shopName,
    shopLocation,
    shopPhone,
    shopCr,
    shopVatNumber,
    shopEmail,
    shopTagline,
    logoUrl,
  };

  const ctx = createPortraitPdfContext(shopName, reportTitle, periodLabel);

  renderShopStatementHeader(ctx, shopMeta, logoData, {
    title: reportTitle,
    subtitle: 'Complete Monthly Salary, Item-Wise Commission, Bonus, Deductions & Payment History',
    periodLabel: monthLabel,
    generatedDateDisplay: formatGeneratedDateDisplay(),
    generatedByName,
  });

  if (reportRows.length === 1) {
    const row = reportRows[0];
    const smRule = resolveEmployeeRuleFromProfile(row.salesman);
    const empAdjustments =
      row.adjustments ??
      allAdjustmentsInMonth.filter(
        (a) =>
          a.employeeId === row.salesman.id ||
          a.linkedSalesmanId === row.salesman.id ||
          (row.salesman.linkedUserId && a.linkedUserId === row.salesman.linkedUserId)
      );
    const empPayments =
      row.payments && row.payments.length > 0
        ? row.payments
        : allPaymentsInMonth.filter(
            (p) =>
              p.salesmanId === row.salesman.id ||
              (row.salesman.linkedUserId && p.staffUserId === row.salesman.linkedUserId)
          );

    renderFullEmployeeStatementBody(ctx, {
      name: row.salesman.name,
      employeeId: row.employeeId || row.salesman.nationalId || row.salesman.id,
      phone: row.salesman.phone,
      roleLabel: row.roleLabel || 'Field Sales Agent',
      periodLabel,
      employeeType: 'field_agent',
      rule: smRule,
      sales: row.stats.sales || [],
      refundedSales: row.refundedSales || row.stats.refundedSales || [],
      authoritativeEarnedCommission: row.earnedCommission,
      monthlySalary: row.monthlySalary,
      salaryPaid: row.salaryPaid,
      commissionPaid: row.commissionPaid,
      bonusTotal: row.bonusTotal,
      deductionsTotal: row.deductionsTotal,
      netAdjustments: row.netAdjustments,
      payments: empPayments,
      adjustments: empAdjustments,
      isFieldAgent: true,
      currentHandCash: row.currentHandCash,
    });
  } else {
    // Multi-employee overview page followed by complete individual statements per person
    const aggSalaryPaid =
      typeof totals.totalSalaryPaid === 'number'
        ? totals.totalSalaryPaid
        : Number(
            allPaymentsInMonth
              .filter((p) => p.paymentCategory === 'salary' && !p.isDeleted)
              .reduce((s, p) => s + (p.amount || 0), 0)
              .toFixed(3)
          );
    const aggRemSalary =
      typeof totals.totalRemainingSalary === 'number'
        ? totals.totalRemainingSalary
        : Number(Math.max(0, totals.totalSalary - aggSalaryPaid).toFixed(3));
    const aggBonus =
      typeof totals.totalBonus === 'number'
        ? totals.totalBonus
        : Number(
            allAdjustmentsInMonth
              .filter((a) => !a.isDeleted && a.adjustmentType === 'bonus')
              .reduce((s, a) => s + (a.amount || 0), 0)
              .toFixed(3)
          );
    const aggDeductions =
      typeof totals.totalDeductions === 'number'
        ? totals.totalDeductions
        : Number(
            allAdjustmentsInMonth
              .filter((a) => !a.isDeleted && a.adjustmentType === 'deduction')
              .reduce((s, a) => s + (a.amount || 0), 0)
              .toFixed(3)
          );

    const { doc, marginX, contentW } = ctx;
    const combinedInvoicesCount = reportRows.reduce((s, r) => s + (r.stats?.totalInvoices || 0), 0);
    const combinedItemsCount = reportRows.reduce(
      (s, r) =>
        s +
        (r.stats?.sales || []).reduce(
          (iSum, sale) =>
            iSum + (sale.items || []).reduce((q, it) => q + (Number(it.quantity) || 0), 0),
          0
        ),
      0
    );
    const combinedSalesTotal = Number(
      reportRows.reduce((s, r) => s + (r.stats?.totalSales || 0), 0).toFixed(3)
    );
    renderEmployeeInfoSection(ctx, {
      name: `All Employees Combined (${reportRows.length})`,
      employeeId: `${reportRows.length} Active Profiles`,
      roleLabel: 'Combined Staff & Field Agents',
      periodLabel: monthLabel,
      commissionRuleDescription: 'Aggregated monthly commission',
      totalInvoices: combinedInvoicesCount,
      refundedCount: reportRows.reduce((s, r) => s + (r.refundedSales?.length || r.stats?.refundedSales?.length || 0), 0),
      totalItemsSold: combinedItemsCount,
      totalEligibleSales: combinedSalesTotal,
      monthlySalary: totals.totalSalary,
      totalCommissionEarned: totals.totalEarnedCommission,
    });

    renderFinancialSummarySection(
      ctx,
      resolveCompensationTotals({
        monthlySalary: totals.totalSalary,
        earnedCommission: totals.totalEarnedCommission,
        bonusTotal: aggBonus,
        deductionsTotal: aggDeductions,
        salaryPaid: aggSalaryPaid,
        commissionPaid: totals.totalCommissionPaid,
      })
    );

    // Overview Summary Table across 182mm: 8 + 38 + 14 + 22 + 20 + 20 + 20 + 20 + 20 = 182mm
    const ovCols = {
      idx: 8,
      name: 38,
      inv: 14,
      sales: 22,
      salary: 20,
      salPaid: 20,
      comm: 20,
      cmPaid: 20,
      remDue: 20,
    };

    const drawOverviewHeader = () => {
      doc.setFillColor(30, 41, 59);
      doc.rect(marginX, ctx.y, contentW, 6.8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.9);
      doc.setTextColor(255, 255, 255);
      let x = marginX;
      doc.text('#', x + 1.5, ctx.y + 4.5); x += ovCols.idx;
      doc.text('EMPLOYEE', x + 1.5, ctx.y + 4.5); x += ovCols.name;
      doc.text('INV', x + ovCols.inv - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.inv;
      doc.text('SALES', x + ovCols.sales - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.sales;
      doc.text('SALARY', x + ovCols.salary - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.salary;
      doc.text('SAL. PAID', x + ovCols.salPaid - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.salPaid;
      doc.text('EARNED CM', x + ovCols.comm - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.comm;
      doc.text('CM PAID', x + ovCols.cmPaid - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.cmPaid;
      doc.text('TOTAL REM', x + ovCols.remDue - 1.2, ctx.y + 4.5, { align: 'right' });
      ctx.y += 6.8;
    };

    ensureSpace(ctx, 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`EXECUTIVE SUMMARY — ALL EMPLOYEES (${reportRows.length})`, marginX, ctx.y + 2);
    ctx.y += 5;
    drawOverviewHeader();

    if (reportRows.length === 0) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, ctx.y, contentW, 8, 'FD');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text('No staff or field agent records found for this month.', marginX + 3, ctx.y + 5);
      ctx.y += 10;
    } else {
      reportRows.forEach((row, idx) => {
        ensureSpace(ctx, 7, drawOverviewHeader);
        const empPayments =
          row.payments && row.payments.length > 0
            ? row.payments
            : allPaymentsInMonth.filter(
                (p) =>
                  p.salesmanId === row.salesman.id ||
                  (row.salesman.linkedUserId && p.staffUserId === row.salesman.linkedUserId)
              );
        const empAdjustments =
          row.adjustments ??
          allAdjustmentsInMonth.filter(
            (a) =>
              a.employeeId === row.salesman.id ||
              a.linkedSalesmanId === row.salesman.id ||
              (row.salesman.linkedUserId && a.linkedUserId === row.salesman.linkedUserId)
          );
        const comp = resolveCompensationTotals({
          monthlySalary: row.monthlySalary,
          earnedCommission: row.earnedCommission,
          bonusTotal: row.bonusTotal,
          deductionsTotal: row.deductionsTotal,
          netAdjustments: row.netAdjustments,
          salaryPaid: row.salaryPaid,
          commissionPaid: row.commissionPaid,
          payments: empPayments,
          adjustments: empAdjustments,
        });

        doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(marginX, ctx.y, contentW, 6.8, 'FD');

        let x = marginX;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.2);
        doc.setTextColor(100, 116, 139);
        doc.text(String(idx + 1), x + 1.5, ctx.y + 4.5); x += ovCols.idx;

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(row.salesman.name.slice(0, 24), x + 1.5, ctx.y + 4.5); x += ovCols.name;

        doc.setFont('helvetica', 'normal');
        doc.text(String(row.stats.totalInvoices), x + ovCols.inv - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.inv;
        doc.text(row.stats.totalSales.toFixed(3), x + ovCols.sales - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.sales;
        doc.setTextColor(55, 48, 163);
        doc.text(comp.monthlySalary.toFixed(3), x + ovCols.salary - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.salary;
        doc.setTextColor(5, 150, 105);
        doc.text(comp.salaryPaid.toFixed(3), x + ovCols.salPaid - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.salPaid;
        doc.setTextColor(180, 83, 9);
        doc.text(comp.earnedCommission.toFixed(3), x + ovCols.comm - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.comm;
        doc.setTextColor(5, 150, 105);
        doc.text(comp.commissionPaid.toFixed(3), x + ovCols.cmPaid - 1.2, ctx.y + 4.5, { align: 'right' }); x += ovCols.cmPaid;
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(190, 18, 60);
        doc.text(comp.finalRemainingPayable.toFixed(3), x + ovCols.remDue - 1.2, ctx.y + 4.5, { align: 'right' });
        ctx.y += 6.8;
      });

      // Totals Row
      ensureSpace(ctx, 8);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(148, 163, 184);
      doc.rect(marginX, ctx.y, contentW, 7.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(15, 23, 42);
      doc.text('GRAND TOTALS:', marginX + 2, ctx.y + 4.7);
      let x = marginX + ovCols.idx + ovCols.name + ovCols.inv + ovCols.sales;
      doc.setTextColor(55, 48, 163);
      doc.text(formatBHD(totals.totalSalary), x + ovCols.salary - 1.2, ctx.y + 4.7, { align: 'right' }); x += ovCols.salary;
      doc.setTextColor(5, 150, 105);
      doc.text(formatBHD(aggSalaryPaid), x + ovCols.salPaid - 1.2, ctx.y + 4.7, { align: 'right' }); x += ovCols.salPaid;
      doc.setTextColor(180, 83, 9);
      doc.text(formatBHD(totals.totalEarnedCommission), x + ovCols.comm - 1.2, ctx.y + 4.7, { align: 'right' }); x += ovCols.comm;
      doc.setTextColor(5, 150, 105);
      doc.text(formatBHD(totals.totalCommissionPaid), x + ovCols.cmPaid - 1.2, ctx.y + 4.7, { align: 'right' }); x += ovCols.cmPaid;
      doc.setTextColor(190, 18, 60);
      doc.text(
        formatBHD(Number((aggRemSalary + totals.totalCommissionUnpaid).toFixed(3))),
        x + ovCols.remDue - 1.2,
        ctx.y + 4.7,
        { align: 'right' }
      );
      ctx.y += 11;
    }

    // Individual Complete Standalone Statement per Employee
    reportRows.forEach((row) => {
      doc.addPage();
      ctx.y = 12;

      renderShopStatementHeader(ctx, shopMeta, logoData, {
        title: `INDIVIDUAL STATEMENT — ${row.salesman.name.toUpperCase()}`,
        subtitle: 'Complete Invoice-Wise Commission, Salary, Bonus, Deductions & Payment History',
        periodLabel: monthLabel,
        generatedDateDisplay: formatGeneratedDateDisplay(),
        generatedByName,
      });

      const smRule = resolveEmployeeRuleFromProfile(row.salesman);
      const empPayments =
        row.payments && row.payments.length > 0
          ? row.payments
          : allPaymentsInMonth.filter(
              (p) =>
                p.salesmanId === row.salesman.id ||
                (row.salesman.linkedUserId && p.staffUserId === row.salesman.linkedUserId)
            );
      const empAdjustments =
        row.adjustments ??
        allAdjustmentsInMonth.filter(
          (a) =>
            a.employeeId === row.salesman.id ||
            a.linkedSalesmanId === row.salesman.id ||
            (row.salesman.linkedUserId && a.linkedUserId === row.salesman.linkedUserId)
        );

      renderFullEmployeeStatementBody(ctx, {
        name: row.salesman.name,
        employeeId: row.employeeId || row.salesman.nationalId || row.salesman.id,
        phone: row.salesman.phone,
        roleLabel: row.roleLabel || 'Field Sales Agent',
        periodLabel,
        employeeType: 'field_agent',
        rule: smRule,
        sales: row.stats.sales || [],
        refundedSales: row.refundedSales || row.stats.refundedSales || [],
        authoritativeEarnedCommission: row.earnedCommission,
        monthlySalary: row.monthlySalary,
        salaryPaid: row.salaryPaid,
        commissionPaid: row.commissionPaid,
        bonusTotal: row.bonusTotal,
        deductionsTotal: row.deductionsTotal,
        netAdjustments: row.netAdjustments,
        payments: empPayments,
        adjustments: empAdjustments,
        isFieldAgent: true,
        currentHandCash: row.currentHandCash,
      });
    });
  }

  renderSignatureBlock(ctx, generatedByName);
  applyPageFooters(ctx.doc, shopName, reportTitle, periodLabel, generatedByName);

  return ctx.doc;
}

export async function downloadStaffCommissionPdf(
  params: StaffCommissionPdfParams,
  filename?: string
): Promise<void> {
  const doc = await generateStaffCommissionPdf(params);
  const safeName =
    filename ||
    `Staff_Commission_Report_${params.month.replace(/[\s/\\:]+/g, '_')}_${new Date()
      .toISOString()
      .slice(0, 10)}.pdf`;
  doc.save(safeName);
}

// ============================================================================
// 2. FIELD AGENT SALES HISTORY & COMMISSION STATEMENT PDF
// ============================================================================

export async function generateStaffSalesHistoryPdf(
  params: StaffSalesHistoryPdfParams
): Promise<jsPDF> {
  const {
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    shopEmail = '',
    shopTagline = '',
    logoUrl,
    salesman,
    employeeId,
    roleLabel = 'Field Sales Agent',
    sales,
    refundedSales = [],
    dateRangeLabel,
    monthLabel,
    filterSummary,
    currentHandCash,
    monthlySalary,
    salaryPaid,
    commissionPaid,
    netAdjustments,
    payments = [],
    adjustments = [],
    generatedByName = 'Shop Administrator',
  } = params;

  const logoData = await loadLogoAsPng(logoUrl);
  const periodDisplay = monthLabel ? `${formatMonthDisplay(monthLabel)} (${dateRangeLabel})` : dateRangeLabel;
  const reportTitle = `FIELD AGENT SALES & COMMISSION STATEMENT`;

  const shopMeta: ShopPdfMetadata = {
    shopName,
    shopLocation,
    shopPhone,
    shopCr,
    shopVatNumber,
    shopEmail,
    shopTagline,
    logoUrl,
  };

  const ctx = createPortraitPdfContext(shopName, reportTitle, periodDisplay);

  renderShopStatementHeader(ctx, shopMeta, logoData, {
    title: reportTitle,
    subtitle: 'Complete Invoice-Wise Commission, Item Details, Salary, Earnings & Payment History',
    periodLabel: periodDisplay,
    generatedDateDisplay: formatGeneratedDateDisplay(),
    generatedByName,
  });

  const smRule = resolveEmployeeRuleFromProfile(salesman);
  const salaryVal =
    typeof monthlySalary === 'number'
      ? monthlySalary
      : typeof salesman.monthlySalary === 'number' && salesman.monthlySalary > 0
      ? Number(salesman.monthlySalary.toFixed(3))
      : 0;

  renderFullEmployeeStatementBody(ctx, {
    name: salesman.name,
    employeeId: employeeId || salesman.nationalId || salesman.id,
    phone: salesman.phone,
    roleLabel,
    periodLabel: periodDisplay,
    employeeType: 'field_agent',
    rule: smRule,
    sales,
    refundedSales,
    monthlySalary: salaryVal,
    salaryPaid,
    commissionPaid,
    netAdjustments,
    payments,
    adjustments,
    isFieldAgent: true,
    currentHandCash,
    filterSummary,
  });

  renderSignatureBlock(ctx, generatedByName);
  applyPageFooters(ctx.doc, shopName, `${reportTitle} (${salesman.name})`, periodDisplay, generatedByName);

  return ctx.doc;
}

export async function downloadStaffSalesHistoryPdf(
  params: StaffSalesHistoryPdfParams,
  filename?: string
): Promise<void> {
  const doc = await generateStaffSalesHistoryPdf(params);
  const safeStaff = params.salesman.name.replace(/[\s/\\:]+/g, '_');
  const safeName =
    filename ||
    `Field_Agent_Statement_${safeStaff}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(safeName);
}

// ============================================================================
// 3. INDIVIDUAL STAFF / AGENT REPORT PDF (ALL 7 DOCUMENT MODES)
// ============================================================================

function resolveStaffSaleCommission(sale: Sale, staff: UserStaff): number {
  if (sale.status === 'refunded') return 0;
  if (sale.commissionSnapshot && sale.commissionSnapshot.status !== 'unassigned') {
    return Number((sale.commissionSnapshot.earnedCommission || 0).toFixed(3));
  }
  const profit = getSaleProfit(sale);
  const qty = (sale.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  return calculateStaffProfitCommission(staff as any, profit, sale.grandTotal || 0, qty)
    .earnedCommission;
}

export async function generateStaffDocumentPdf(
  params: StaffProfileDocumentParams
): Promise<jsPDF> {
  const {
    reportType,
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    shopEmail = '',
    shopTagline = '',
    logoUrl,
    staff,
    employeeId,
    roleLabel = staff.customRoleName || staff.role || 'Staff',
    dateRangeLabel,
    monthLabel,
    sales,
    refundedSales = [],
    earnedCommission,
    monthlySalary,
    salaryPaid,
    commissionPaid,
    netAdjustments,
    adjustments = [],
    payments = [],
    rule,
    isFieldAgent = Boolean(staff.alsoEnableAsFieldAgent),
    currentHandCash,
    generatedByName = 'Shop Administrator',
  } = params;

  const meta = REPORT_TYPE_TITLES[reportType] || REPORT_TYPE_TITLES.complete_sales;
  const logoData = await loadLogoAsPng(logoUrl);
  const periodDisplay =
    monthLabel && (reportType === 'monthly_sales' || reportType === 'monthly_salary_commission')
      ? formatMonthDisplay(monthLabel)
      : dateRangeLabel;

  const shopMeta: ShopPdfMetadata = {
    shopName,
    shopLocation,
    shopPhone,
    shopCr,
    shopVatNumber,
    shopEmail,
    shopTagline,
    logoUrl,
  };

  const ctx = createPortraitPdfContext(shopName, meta.title, periodDisplay);

  renderShopStatementHeader(ctx, shopMeta, logoData, {
    title: meta.title,
    subtitle: meta.subtitle,
    periodLabel: periodDisplay,
    generatedDateDisplay: formatGeneratedDateDisplay(),
    generatedByName,
  });

  const resolvedRule = resolveEmployeeRuleFromProfile(staff, rule);
  const workflowNote = isFieldAgent
    ? 'Dual-Role Staff + Field Agent Workflow (Counter sales route to Main Shop Cash Drawer; Field cash routes to Hand Cash)'
    : 'Main Shop Cash Drawer Workflow (Staff sales route directly to Main Shop Cash / Card / Bank — Zero Hand Cash)';

  renderFullEmployeeStatementBody(ctx, {
    name: staff.name,
    employeeId: employeeId || staff.id,
    phone: staff.phone,
    roleLabel,
    periodLabel: periodDisplay,
    employeeType: isFieldAgent ? 'linked' : 'staff',
    rule: resolvedRule,
    sales,
    refundedSales,
    authoritativeEarnedCommission: earnedCommission,
    monthlySalary,
    salaryPaid,
    commissionPaid,
    netAdjustments,
    payments,
    adjustments,
    isFieldAgent,
    currentHandCash: isFieldAgent ? currentHandCash : undefined,
    workflowNote,
  });

  renderSignatureBlock(ctx, generatedByName);
  applyPageFooters(ctx.doc, shopName, `${meta.title} (${staff.name})`, periodDisplay, generatedByName);

  return ctx.doc;
}

export async function downloadStaffDocumentPdf(
  params: StaffProfileDocumentParams,
  filename?: string
): Promise<void> {
  const doc = await generateStaffDocumentPdf(params);
  const safeStaff = (params.staff.name || 'Staff').replace(/[\s/\\:]+/g, '_');
  const safeName =
    filename ||
    `Staff_${params.reportType}_${safeStaff}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(safeName);
}

export function exportStaffSalesCsv(
  staff: UserStaff,
  sales: Sale[],
  filename?: string
): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Date',
    'Invoice Number',
    'Customer',
    'Workflow Mode',
    'Payment Method',
    'Status',
    'Gross Sales (BHD)',
    'Discount (BHD)',
    'Net Sales (BHD)',
    'Paid (BHD)',
    'Due (BHD)',
    'Cost (BHD)',
    'Profit (BHD)',
    'Earned Commission (BHD)',
  ];
  const lines = [headers.map(esc).join(',')];
  (sales || []).forEach((s) => {
    const net = Number((s.grandTotal || 0).toFixed(3));
    const disc = Number((s.discount || 0).toFixed(3));
    const comm = resolveStaffSaleCommission(s, staff);
    lines.push(
      [
        formatShortSaleDate(s.date || s.createdAt),
        s.invoiceNumber,
        s.customerName || 'Walk-in',
        s.assignmentMode === 'field_agent' || s.isFieldSale ? 'Field Agent' : 'Staff (Main Drawer)',
        s.paymentMethod || 'cash',
        s.status || 'completed',
        (net + disc).toFixed(3),
        disc.toFixed(3),
        net.toFixed(3),
        (s.paidAmount || 0).toFixed(3),
        (s.dueAmount || 0).toFixed(3),
        getSaleCost(s).toFixed(3),
        getSaleProfit(s).toFixed(3),
        comm.toFixed(3),
      ]
        .map(esc)
        .join(',')
    );
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download =
    filename ||
    `Staff_Sales_${(staff.name || 'Staff').replace(/[\s/\\:]+/g, '_')}_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================================================
// 4. UNIFIED MONTHLY PAYROLL PDF (OVERVIEW + COMPLETE PER-EMPLOYEE STATEMENTS)
// ============================================================================

export async function generateUnifiedMonthlyPayrollPdf(
  params: ShopPdfMetadata & {
    month: string;
    generatedByName?: string;
    rows: UnifiedPayrollRowPdf[];
  }
): Promise<jsPDF> {
  const {
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    shopEmail = '',
    shopTagline = '',
    logoUrl,
    month,
    generatedByName = 'Admin',
    rows,
  } = params;

  const logoData = await loadLogoAsPng(logoUrl);
  const monthLabel = formatMonthDisplay(month);
  const reportTitle = 'UNIFIED MONTHLY SALARY & COMMISSION PAYROLL STATEMENT';

  const shopMeta: ShopPdfMetadata = {
    shopName,
    shopLocation,
    shopPhone,
    shopCr,
    shopVatNumber,
    shopEmail,
    shopTagline,
    logoUrl,
  };

  const ctx = createPortraitPdfContext(shopName, reportTitle, monthLabel);

  renderShopStatementHeader(ctx, shopMeta, logoData, {
    title: reportTitle,
    subtitle: 'Executive Payroll Summary & Complete Individual Invoice-Wise Commission Statements',
    periodLabel: monthLabel,
    generatedDateDisplay: formatGeneratedDateDisplay(),
    generatedByName,
  });

  // Executive Aggregate Totals across all rows
  const agg = rows.reduce(
    (acc, r) => {
      const comp = resolveCompensationTotals({
        monthlySalary: r.monthlySalary,
        earnedCommission: r.earnedCommission,
        netAdjustments: r.netAdjustments,
        salaryPaid: r.salaryPaid,
        commissionPaid: r.commissionPaid,
        payments: r.payments,
        adjustments: r.adjustments,
      });
      return {
        monthlySalary: Number((acc.monthlySalary + comp.monthlySalary).toFixed(3)),
        earnedCommission: Number((acc.earnedCommission + comp.earnedCommission).toFixed(3)),
        bonusTotal: Number((acc.bonusTotal + comp.bonusTotal).toFixed(3)),
        deductionsTotal: Number((acc.deductionsTotal + comp.deductionsTotal).toFixed(3)),
        salaryPaid: Number((acc.salaryPaid + comp.salaryPaid).toFixed(3)),
        commissionPaid: Number((acc.commissionPaid + comp.commissionPaid).toFixed(3)),
      };
    },
    {
      monthlySalary: 0,
      earnedCommission: 0,
      bonusTotal: 0,
      deductionsTotal: 0,
      salaryPaid: 0,
      commissionPaid: 0,
    }
  );

  const combinedUnifiedInvoices = rows.reduce((s, r) => s + (r.totalInvoices || 0), 0);
  const combinedUnifiedItems = rows.reduce(
    (s, r) =>
      s +
      (r.sales || []).reduce(
        (iSum, sale) =>
          iSum + (sale.items || []).reduce((q, it) => q + (Number(it.quantity) || 0), 0),
        0
      ),
    0
  );
  const combinedUnifiedSales = Number(
    rows.reduce((s, r) => s + (r.totalSales || 0), 0).toFixed(3)
  );
  renderEmployeeInfoSection(ctx, {
    name: `All Employees Payroll Combined (${rows.length})`,
    employeeId: `${rows.length} Staff & Agents`,
    roleLabel: 'Unified Monthly Payroll Overview',
    periodLabel: monthLabel,
    commissionRuleDescription: 'Aggregated monthly commission',
    totalInvoices: combinedUnifiedInvoices,
    refundedCount: rows.reduce((s, r) => s + (r.refundedSales?.length || 0), 0),
    totalItemsSold: combinedUnifiedItems,
    totalEligibleSales: combinedUnifiedSales,
    monthlySalary: agg.monthlySalary,
    totalCommissionEarned: agg.earnedCommission,
  });

  renderFinancialSummarySection(
    ctx,
    resolveCompensationTotals({
      monthlySalary: agg.monthlySalary,
      earnedCommission: agg.earnedCommission,
      bonusTotal: agg.bonusTotal,
      deductionsTotal: agg.deductionsTotal,
      salaryPaid: agg.salaryPaid,
      commissionPaid: agg.commissionPaid,
    })
  );

  // Executive Summary Table (182mm portrait):
  // 34 + 9 + 19 + 17 + 16 + 18 + 16 + 16 + 17 + 20 = 182mm
  const cols = {
    name: 34,
    inv: 9,
    sales: 19,
    salary: 17,
    salPaid: 16,
    comm: 18,
    adj: 16,
    commPaid: 16,
    salRem: 17,
    totRem: 20,
  };

  const { doc, marginX, contentW } = ctx;

  const drawOverviewHeader = () => {
    doc.setFillColor(30, 41, 59);
    doc.rect(marginX, ctx.y, contentW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(255, 255, 255);
    let x = marginX;
    doc.text('EMPLOYEE & ROLE', x + 1.2, ctx.y + 4.7); x += cols.name;
    doc.text('INV', x + cols.inv - 0.8, ctx.y + 4.7, { align: 'right' }); x += cols.inv;
    doc.text('SALES', x + cols.sales - 0.8, ctx.y + 4.7, { align: 'right' }); x += cols.sales;
    doc.text('SALARY', x + cols.salary - 0.8, ctx.y + 4.7, { align: 'right' }); x += cols.salary;
    doc.text('SAL.PAID', x + cols.salPaid - 0.8, ctx.y + 4.7, { align: 'right' }); x += cols.salPaid;
    doc.text('EARN.CM', x + cols.comm - 0.8, ctx.y + 4.7, { align: 'right' }); x += cols.comm;
    doc.text('BON/DED', x + cols.adj - 0.8, ctx.y + 4.7, { align: 'right' }); x += cols.adj;
    doc.text('CM PAID', x + cols.commPaid - 0.8, ctx.y + 4.7, { align: 'right' }); x += cols.commPaid;
    doc.text('SAL.REM', x + cols.salRem - 0.8, ctx.y + 4.7, { align: 'right' }); x += cols.salRem;
    doc.text('TOTAL DUE', x + cols.totRem - 0.8, ctx.y + 4.7, { align: 'right' });
    ctx.y += 7;
  };

  ensureSpace(ctx, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(`ALL EMPLOYEES PAYROLL SUMMARY (${rows.length})`, marginX, ctx.y + 2);
  ctx.y += 5;
  drawOverviewHeader();

  if (rows.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, ctx.y, contentW, 8, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('No staff or field agent payroll records for this month.', marginX + 3, ctx.y + 5.2);
    ctx.y += 10;
  } else {
    rows.forEach((r, idx) => {
      ensureSpace(ctx, 9, drawOverviewHeader);
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.12);
      doc.rect(marginX, ctx.y, contentW, 8.2, 'FD');

      let x = marginX;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(15, 23, 42);
      doc.text(r.name.slice(0, 21), x + 1.2, ctx.y + 3.8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.4);
      doc.setTextColor(100, 116, 139);
      doc.text(r.roleLabel.slice(0, 24), x + 1.2, ctx.y + 6.9);
      x += cols.name;

      doc.setFontSize(6);
      doc.setTextColor(51, 65, 85);
      doc.text(String(r.totalInvoices), x + cols.inv - 0.8, ctx.y + 5.1, { align: 'right' }); x += cols.inv;
      doc.text(r.totalSales.toFixed(3), x + cols.sales - 0.8, ctx.y + 5.1, { align: 'right' }); x += cols.sales;
      doc.setTextColor(55, 48, 163);
      doc.text(r.monthlySalary.toFixed(3), x + cols.salary - 0.8, ctx.y + 5.1, { align: 'right' }); x += cols.salary;
      doc.setTextColor(5, 150, 105);
      doc.text(r.salaryPaid.toFixed(3), x + cols.salPaid - 0.8, ctx.y + 5.1, { align: 'right' }); x += cols.salPaid;
      doc.setTextColor(180, 83, 9);
      doc.text(r.earnedCommission.toFixed(3), x + cols.comm - 0.8, ctx.y + 5.1, { align: 'right' }); x += cols.comm;
      doc.setTextColor(71, 85, 105);
      doc.text(`${r.netAdjustments >= 0 ? '+' : ''}${r.netAdjustments.toFixed(3)}`, x + cols.adj - 0.8, ctx.y + 5.1, { align: 'right' }); x += cols.adj;
      doc.setTextColor(5, 150, 105);
      doc.text(r.commissionPaid.toFixed(3), x + cols.commPaid - 0.8, ctx.y + 5.1, { align: 'right' }); x += cols.commPaid;
      doc.setTextColor(190, 18, 60);
      doc.text(r.remainingSalary.toFixed(3), x + cols.salRem - 0.8, ctx.y + 5.1, { align: 'right' }); x += cols.salRem;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(r.totalRemaining.toFixed(3), x + cols.totRem - 0.8, ctx.y + 5.1, { align: 'right' });

      ctx.y += 8.2;
    });

    // Individual Complete Standalone Statements for every Employee in Payroll
    rows.forEach((r) => {
      doc.addPage();
      ctx.y = 12;

      const empTypeLabel =
        r.employeeType === 'linked'
          ? 'Dual-Role Staff + Field Agent'
          : r.employeeType === 'field_agent'
          ? 'Field Sales Agent'
          : 'Shop Staff';

      renderShopStatementHeader(ctx, shopMeta, logoData, {
        title: `EMPLOYEE MONTHLY STATEMENT — ${r.name.toUpperCase()}`,
        subtitle: `${empTypeLabel} (${r.roleLabel}) — Complete Invoice-Wise Commission & Payroll Statement`,
        periodLabel: monthLabel,
        generatedDateDisplay: formatGeneratedDateDisplay(),
        generatedByName,
      });

      const fallbackSource = r.user || r.salesman || {};
      const resolvedRule = resolveEmployeeRuleFromProfile(fallbackSource, r.rule);
      const isField = r.employeeType === 'field_agent' || r.employeeType === 'linked';

      renderFullEmployeeStatementBody(ctx, {
        name: r.name,
        employeeId:
          r.employeeId || r.salesman?.nationalId || r.user?.id || r.salesman?.id || r.employeeKey,
        phone: r.phone !== '-' ? r.phone : undefined,
        roleLabel: r.roleLabel,
        periodLabel: monthLabel,
        employeeType: r.employeeType,
        rule: resolvedRule,
        sales: r.sales || [],
        refundedSales: r.refundedSales || [],
        authoritativeEarnedCommission: r.earnedCommission,
        monthlySalary: r.monthlySalary,
        salaryPaid: r.salaryPaid,
        commissionPaid: r.commissionPaid,
        netAdjustments: r.netAdjustments,
        payments: r.payments || [],
        adjustments: r.adjustments || [],
        isFieldAgent: isField,
        currentHandCash: isField ? r.currentHandCash : undefined,
        workflowNote: !isField
          ? 'Main Shop Cash Drawer Workflow (Staff sales route directly to Main Shop Cash / Card / Bank — Zero Hand Cash)'
          : undefined,
      });
    });
  }

  renderSignatureBlock(ctx, generatedByName);
  applyPageFooters(ctx.doc, shopName, reportTitle, monthLabel, generatedByName);

  return ctx.doc;
}

export async function downloadUnifiedMonthlyPayrollPdf(
  params: ShopPdfMetadata & {
    month: string;
    generatedByName?: string;
    rows: UnifiedPayrollRowPdf[];
  }
): Promise<void> {
  const doc = await generateUnifiedMonthlyPayrollPdf(params);
  doc.save(`Payroll_Statement_${params.month}.pdf`);
}

export function exportUnifiedPayrollCsv(month: string, rows: UnifiedPayrollRowPdf[]): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Employee',
    'Category',
    'Role',
    'Invoices',
    'Net Sales (BHD)',
    'Gross Profit (BHD)',
    'Monthly Salary (BHD)',
    'Salary Paid (BHD)',
    'Remaining Salary (BHD)',
    'Earned Commission (BHD)',
    'Manual Adjustments (BHD)',
    'Commission Paid (BHD)',
    'Remaining Commission (BHD)',
    'Total Remaining Payable (BHD)',
  ];
  const lines = [headers.map(esc).join(',')];
  rows.forEach((r) => {
    lines.push(
      [
        r.name,
        r.employeeType,
        r.roleLabel,
        r.totalInvoices,
        r.totalSales.toFixed(3),
        r.grossProfit.toFixed(3),
        r.monthlySalary.toFixed(3),
        r.salaryPaid.toFixed(3),
        r.remainingSalary.toFixed(3),
        r.earnedCommission.toFixed(3),
        r.netAdjustments.toFixed(3),
        r.commissionPaid.toFixed(3),
        r.remainingCommission.toFixed(3),
        r.totalRemaining.toFixed(3),
      ]
        .map(esc)
        .join(',')
    );
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Monthly_Salary_Commission_${month}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
