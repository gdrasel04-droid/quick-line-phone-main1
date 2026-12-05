import {
  Sale,
  PurchaseOrder,
  Product,
  Customer,
  Supplier,
  Expense,
  PaymentTransaction,
  StockMovement,
  RepairTicket,
  Salesman,
  CashHandover,
  BankAccount,
  ChequeRecord,
  CustomerAdvanceTransaction,
  SupplierAdvanceTransaction,
  BusinessPaymentTransaction,
  StaffCommissionPayment,
  ConsignmentBatch,
  ConsignmentSaleLink,
  StoreSettings,
  BalanceSheetConfig,
  StockBatch,
} from '../types';
import { getSaleEffectiveRevenue, getSaleActualCost, getSaleGrossProfit } from './invoiceDiscountSummary';
import { roundBHD } from './consignmentVat';

export type ReportDatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'all'
  | 'custom';

export type DateBasisMode = 'sale_date' | 'settlement_date';

export interface ResolvedDateRange {
  preset: ReportDatePreset;
  startDate: string; // YYYY-MM-DD or '' for all
  endDate: string; // YYYY-MM-DD or '' for all
  label: string;
}

export function extractDateOnly(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return '';
}

export function getSaleAccountingDate(sale: Sale, basis: DateBasisMode = 'sale_date'): string {
  if (basis === 'settlement_date' && sale.paymentMethod === 'card' && sale.settlementDate) {
    return extractDateOnly(sale.settlementDate);
  }
  return extractDateOnly(sale.date || sale.createdAt);
}

export function belongsToShopScope(itemShopId: string | undefined, targetShopId?: string): boolean {
  if (!targetShopId || targetShopId === 'all') return true;
  if (targetShopId === 'branch_1') return !itemShopId || itemShopId === 'branch_1';
  return itemShopId === targetShopId;
}

export function isDateWithinRange(dateRaw: string | undefined, startDate: string, endDate: string): boolean {
  const d = extractDateOnly(dateRaw);
  if (!d) return false;
  if (startDate && d < startDate) return false;
  if (endDate && d > endDate) return false;
  return true;
}

export function resolveReportDateRange(
  preset: ReportDatePreset,
  customStart?: string,
  customEnd?: string,
  referenceToday?: string
): ResolvedDateRange {
  const today = referenceToday ? extractDateOnly(referenceToday) : new Date().toISOString().slice(0, 10);
  const [y, m, d] = today.split('-').map((n) => parseInt(n, 10));
  const refDate = new Date(Date.UTC(y, m - 1, d));

  const fmtIso = (dt: Date) => dt.toISOString().slice(0, 10);

  if (preset === 'today') {
    return { preset, startDate: today, endDate: today, label: `Today (${today})` };
  }
  if (preset === 'yesterday') {
    const ydt = new Date(refDate.getTime() - 86400000);
    const s = fmtIso(ydt);
    return { preset, startDate: s, endDate: s, label: `Yesterday (${s})` };
  }
  if (preset === 'this_week') {
    const dayOfWeek = refDate.getUTCDay();
    const weekStart = new Date(refDate.getTime() - dayOfWeek * 86400000);
    const s = fmtIso(weekStart);
    return { preset, startDate: s, endDate: today, label: `This Week (${s} to ${today})` };
  }
  if (preset === 'this_month') {
    const s = `${today.slice(0, 7)}-01`;
    return { preset, startDate: s, endDate: today, label: `This Month (${s} to ${today})` };
  }
  if (preset === 'last_month') {
    const prevMonthEnd = new Date(Date.UTC(y, m - 1, 0));
    const prevMonthStart = new Date(Date.UTC(prevMonthEnd.getUTCFullYear(), prevMonthEnd.getUTCMonth(), 1));
    const s = fmtIso(prevMonthStart);
    const e = fmtIso(prevMonthEnd);
    return { preset, startDate: s, endDate: e, label: `Last Month (${s} to ${e})` };
  }
  if (preset === 'this_year') {
    const s = `${today.slice(0, 4)}-01-01`;
    return { preset, startDate: s, endDate: today, label: `This Year (${s} to ${today})` };
  }
  if (preset === 'custom') {
    const s = extractDateOnly(customStart) || today;
    const e = extractDateOnly(customEnd) || s;
    const orderedStart = s <= e ? s : e;
    const orderedEnd = s <= e ? e : s;
    return {
      preset,
      startDate: orderedStart,
      endDate: orderedEnd,
      label: `Custom (${orderedStart} to ${orderedEnd})`,
    };
  }
  return { preset: 'all', startDate: '', endDate: '', label: 'All Time' };
}

// ============================================================================
// 1. CASH FLOW REPORT
// ============================================================================

export interface CashFlowEntry {
  id: string;
  date: string;
  category: string;
  direction: 'in' | 'out';
  amount: number;
  reference: string;
  partyName: string;
  notes: string;
}

export interface CashFlowSummaryBucket {
  periodKey: string; // YYYY-MM-DD or YYYY-MM
  openingBalance: number;
  cashIn: number;
  cashOut: number;
  netChange: number;
  closingBalance: number;
  txCount: number;
}

export interface CashFlowReportResult {
  periodLabel: string;
  startDate: string;
  endDate: string;
  configuredOpeningCash: number;
  openingCashBalance: number;
  cashSales: number;
  customerDueCollections: number;
  customerAdvanceReceived: number;
  repairCashReceipts: number;
  salesmanHandovers: number;
  otherCashIn: number;
  totalCashIn: number;
  cashPurchases: number;
  expensePayments: number;
  supplierPayments: number;
  salaryAndCommissionPayments: number;
  refundsAndAdvanceOut: number;
  otherCashOut: number;
  totalCashOut: number;
  netCashFlow: number;
  closingCashBalance: number;
  dailyBreakdown: CashFlowSummaryBucket[];
  monthlyBreakdown: CashFlowSummaryBucket[];
  entries: CashFlowEntry[];
}

export function computeCashFlowReport(params: {
  sales: Sale[];
  purchases: PurchaseOrder[];
  expenses: Expense[];
  payments: PaymentTransaction[];
  repairs: RepairTicket[];
  salesmen: Salesman[];
  cashHandovers?: CashHandover[];
  customerAdvances?: CustomerAdvanceTransaction[];
  supplierAdvances?: SupplierAdvanceTransaction[];
  businessPayments?: BusinessPaymentTransaction[];
  staffCommissionPayments?: StaffCommissionPayment[];
  settings: Partial<StoreSettings>;
  shopId?: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
}): CashFlowReportResult {
  const {
    sales = [],
    purchases = [],
    expenses = [],
    payments = [],
    repairs = [],
    salesmen = [],
    cashHandovers = [],
    customerAdvances = [],
    supplierAdvances = [],
    businessPayments = [],
    staffCommissionPayments = [],
    settings,
    shopId = 'branch_1',
    startDate,
    endDate,
    periodLabel,
  } = params;

  const configuredOpeningCash = Number(Number(settings?.cashOpeningBalance || 0).toFixed(3));
  const allCashEvents: Array<CashFlowEntry & { bucketCategory: keyof Omit<CashFlowReportResult, 'entries' | 'dailyBreakdown' | 'monthlyBreakdown' | 'periodLabel' | 'startDate' | 'endDate'> }> = [];

  // Sales (Counter Cash + Split cash portion; Field Agent cash stays with agent until recorded handover to prevent double-counting)
  sales.filter((s) => s.status !== 'refunded' && belongsToShopScope(s.shopId, shopId)).forEach((sale) => {
    const isField =
      sale.assignmentMode === 'field_agent' ||
      (sale.assignmentMode !== 'staff' &&
        sale.assignmentMode !== 'owner_admin' &&
        sale.assignmentMode !== 'unassigned' &&
        Boolean(
          sale.isFieldSale ||
            (sale.salesmanId &&
              sale.salesmanId !== '__not_assigned__' &&
              sale.salesmanId !== '__owner_admin__')
        ));
    if (isField) return;
    const sDate = extractDateOnly(sale.date || sale.createdAt);
    if (!sDate) return;
    let cashPaid = 0;
    const rawPaid = typeof sale.paidAmount === 'number' && !Number.isNaN(sale.paidAmount) ? sale.paidAmount : sale.grandTotal || 0;
    if (sale.paymentMethod === 'cash' || (sale.paymentMethod === 'partial' && rawPaid > 0)) {
      cashPaid = rawPaid;
    } else if (sale.paymentMethod === 'split' && (sale.splitDetails?.cash || 0) > 0) {
      cashPaid = sale.splitDetails?.cash || 0;
    }
    if (cashPaid > 0) {
      allCashEvents.push({
        id: `cf_sale_${sale.id}`,
        date: sDate,
        category: 'Cash Sales',
        direction: 'in',
        amount: roundBHD(cashPaid),
        reference: sale.invoiceNumber,
        partyName: sale.customerName || 'Walk-in',
        notes: `Cash received on invoice ${sale.invoiceNumber}`,
        bucketCategory: 'cashSales',
      });
    }
  });

  // Repairs advance cash receipts (not tied to an invoice already recorded in sales)
  const saleInvoiceNumbers = new Set(sales.map((s) => s.invoiceNumber));
  repairs.filter((r) => belongsToShopScope(r.shopId, shopId)).forEach((r) => {
    if (r.invoiceNumber && saleInvoiceNumbers.has(r.invoiceNumber)) return;
    const paid = Number(r.advancePaid || r.paidAmount || 0);
    if (paid > 0 && (!r.paymentMethod || r.paymentMethod === 'cash')) {
      const rDate = extractDateOnly(r.receivedDate || r.createdAt);
      if (rDate) {
        allCashEvents.push({
          id: `cf_rep_${r.id}`,
          date: rDate,
          category: 'Repair Cash Receipt',
          direction: 'in',
          amount: roundBHD(paid),
          reference: r.ticketNumber,
          partyName: r.customerName,
          notes: `Repair ticket ${r.ticketNumber}`,
          bucketCategory: 'repairCashReceipts',
        });
      }
    }
  });

  // Payment vouchers: customer_receipt (cash), supplier_payment (cash), refund (cash)
  const purchaseNumbersWithPaid = new Set(
    purchases.filter((p) => belongsToShopScope(p.shopId, shopId) && (p.paidAmount || 0) > 0).map((p) => p.purchaseNumber)
  );
  payments.filter((p) => belongsToShopScope(p.shopId, shopId)).forEach((pay) => {
    if (pay.paymentMethod !== 'cash' || (pay.amount || 0) <= 0) return;
    const pDate = extractDateOnly(pay.date || pay.createdAt);
    if (!pDate) return;

    if (pay.type === 'customer_receipt') {
      // Avoid duplicating immediate invoice checkout cash OR advance deposits/reversals already captured in Customer Advances
      if (
        pay.referenceType === 'sale' ||
        pay.referenceType === 'advance_deposit' ||
        pay.referenceType === 'advance_refund' ||
        pay.referenceType === 'supplier_advance_refund' ||
        pay.referenceType === 'advance_reversal' ||
        (pay.referenceInvoice && pay.referenceType !== 'account_settlement')
      ) {
        return;
      }
      allCashEvents.push({
        id: `cf_cust_${pay.id}`,
        date: pDate,
        category: 'Customer Due Collection',
        direction: 'in',
        amount: roundBHD(pay.amount),
        reference: pay.voucherNo || pay.referenceInvoice || 'CR-CASH',
        partyName: pay.partyName,
        notes: pay.notes || 'Customer due cash collection',
        bucketCategory: 'customerDueCollections',
      });
    } else if (pay.type === 'supplier_payment') {
      if (
        pay.referenceType === 'supplier_advance_deposit' ||
        pay.referenceType === 'supplier_advance_refund' ||
        pay.referenceType === 'advance_reversal' ||
        (pay.referenceInvoice && purchaseNumbersWithPaid.has(pay.referenceInvoice))
      ) {
        return;
      }
      allCashEvents.push({
        id: `cf_supp_${pay.id}`,
        date: pDate,
        category: 'Supplier Due Payment',
        direction: 'out',
        amount: roundBHD(pay.amount),
        reference: pay.voucherNo || pay.referenceInvoice || 'SP-CASH',
        partyName: pay.partyName,
        notes: pay.notes || 'Supplier payment (Cash)',
        bucketCategory: 'supplierPayments',
      });
    } else if (pay.type === 'refund') {
      if (
        pay.referenceType === 'advance_refund' ||
        pay.referenceType === 'advance_deposit' ||
        pay.referenceType === 'supplier_advance_refund' ||
        pay.referenceType === 'advance_reversal'
      ) {
        return;
      }
      allCashEvents.push({
        id: `cf_ref_${pay.id}`,
        date: pDate,
        category: 'Sales Refund Paid (Cash)',
        direction: 'out',
        amount: roundBHD(pay.amount),
        reference: pay.voucherNo || pay.referenceInvoice || 'REF-CASH',
        partyName: pay.partyName,
        notes: pay.notes || 'Customer refund paid in cash',
        bucketCategory: 'refundsAndAdvanceOut',
      });
    }
  });

  // Customer Advance Deposits / Refunds (Cash)
  customerAdvances.filter((ca) => belongsToShopScope(ca.shopId, shopId)).forEach((ca) => {
    if (ca.paymentMethod !== 'cash' || (ca.amount || 0) <= 0) return;
    const cDate = extractDateOnly(ca.date || ca.createdAt);
    if (!cDate) return;
    if (ca.type === 'deposit') {
      allCashEvents.push({
        id: `cf_adv_in_${ca.id}`,
        date: cDate,
        category: ca.isReversal ? 'Customer Advance Reversal (In)' : 'Customer Advance Received',
        direction: 'in',
        amount: roundBHD(ca.amount),
        reference: ca.reference || 'ADV-IN',
        partyName: ca.customerName,
        notes: ca.notes || 'Customer advance cash deposit',
        bucketCategory: 'customerAdvanceReceived',
      });
    } else if (ca.type === 'refund') {
      allCashEvents.push({
        id: `cf_adv_out_${ca.id}`,
        date: cDate,
        category: ca.isReversal ? 'Customer Advance Reversal (Out)' : 'Customer Advance Refunded',
        direction: 'out',
        amount: roundBHD(ca.amount),
        reference: ca.reference || 'ADV-REF',
        partyName: ca.customerName,
        notes: ca.notes || 'Customer advance cash refund',
        bucketCategory: 'refundsAndAdvanceOut',
      });
    }
  });

  // Supplier Advance Payments / Refunds (Cash)
  supplierAdvances.filter((sa) => belongsToShopScope(sa.shopId, shopId)).forEach((sa) => {
    if (sa.paymentMethod !== 'cash' || (sa.amount || 0) <= 0) return;
    const sDate = extractDateOnly(sa.date || sa.createdAt);
    if (!sDate) return;
    if (sa.type === 'deposit') {
      allCashEvents.push({
        id: `cf_sup_adv_out_${sa.id}`,
        date: sDate,
        category: sa.isReversal ? 'Supplier Advance Reversal (Out)' : 'Supplier Advance Paid (Cash)',
        direction: 'out',
        amount: roundBHD(sa.amount),
        reference: sa.reference || 'SADV-OUT',
        partyName: sa.supplierName,
        notes: sa.notes || 'Supplier advance cash payment',
        bucketCategory: 'supplierPayments',
      });
    } else if (sa.type === 'refund') {
      allCashEvents.push({
        id: `cf_sup_adv_in_${sa.id}`,
        date: sDate,
        category: sa.isReversal ? 'Supplier Advance Reversal (In)' : 'Supplier Advance Refund (Cash)',
        direction: 'in',
        amount: roundBHD(sa.amount),
        reference: sa.reference || 'SADV-IN',
        partyName: sa.supplierName,
        notes: sa.notes || 'Supplier advance cash refund received',
        bucketCategory: 'otherCashIn',
      });
    }
  });

  // Field Salesman Cash Handovers (combined deduplicated from salesmen[].handovers and cashHandovers)
  const seenHandoverIds = new Set<string>();
  const combinedHandovers: Array<CashHandover & { salesmanNameResolved?: string }> = [];
  salesmen.filter((sm) => belongsToShopScope(sm.shopId, shopId)).forEach((sm) => {
    (sm.handovers || []).forEach((h) => {
      if (h?.id && !seenHandoverIds.has(h.id)) {
        seenHandoverIds.add(h.id);
        combinedHandovers.push({ ...h, salesmanNameResolved: sm.name });
      }
    });
  });
  cashHandovers.filter((h) => belongsToShopScope(h.shopId, shopId)).forEach((h) => {
    if (h?.id && !seenHandoverIds.has(h.id)) {
      seenHandoverIds.add(h.id);
      combinedHandovers.push({ ...h, salesmanNameResolved: h.salesmanName });
    }
  });
  combinedHandovers.forEach((h) => {
    const hDate = extractDateOnly(h.date || h.createdAt);
    if (hDate && (h.amount || 0) > 0) {
      allCashEvents.push({
        id: `cf_hnd_${h.id}`,
        date: hDate,
        category: 'Salesman Cash Handover',
        direction: 'in',
        amount: roundBHD(h.amount),
        reference: `HANDOVER-${h.id.slice(-5).toUpperCase()}`,
        partyName: h.salesmanNameResolved || h.salesmanName || 'Field Agent',
        notes: h.notes || `Cash received from ${h.salesmanNameResolved || 'Field Agent'}`,
        bucketCategory: 'salesmanHandovers',
      });
    }
  });

  // Cash Purchases
  purchases.filter((po) => belongsToShopScope(po.shopId, shopId)).forEach((po) => {
    if (po.paymentMethod !== 'cash' || (po.paidAmount || 0) <= 0) return;
    const pDate = extractDateOnly(po.date || po.createdAt);
    if (pDate) {
      allCashEvents.push({
        id: `cf_po_${po.id}`,
        date: pDate,
        category: 'Cash Purchase',
        direction: 'out',
        amount: roundBHD(po.paidAmount),
        reference: po.purchaseNumber,
        partyName: po.supplierName,
        notes: po.notes || `Purchase paid in cash (${po.purchaseNumber})`,
        bucketCategory: 'cashPurchases',
      });
    }
  });

  // Cash Expenses (separate salary category cleanly if recorded under Expenses)
  expenses.filter((exp) => belongsToShopScope(exp.shopId, shopId)).forEach((exp) => {
    if (exp.paymentMethod !== 'cash' || (exp.amount || 0) <= 0) return;
    const eDate = extractDateOnly(exp.date || exp.createdAt);
    if (eDate) {
      const isSalaryExpense = exp.category === 'salaries';
      allCashEvents.push({
        id: `cf_exp_${exp.id}`,
        date: eDate,
        category: isSalaryExpense ? 'Salary Expense (Cash)' : `Expense (${exp.category})`,
        direction: 'out',
        amount: roundBHD(exp.amount),
        reference: exp.referenceNo || exp.receiptNumber || `EXP-${exp.id.slice(-5)}`,
        partyName: exp.paidTo || exp.title,
        notes: exp.title + (exp.notes ? ` — ${exp.notes}` : ''),
        bucketCategory: isSalaryExpense ? 'salaryAndCommissionPayments' : 'expensePayments',
      });
    }
  });

  // Staff & Field Agent Salary / Commission Cash Payouts (strictly distinct table)
  staffCommissionPayments
    .filter((sp) => !sp.isDeleted && belongsToShopScope(sp.shopId, shopId))
    .forEach((sp) => {
      const method = (sp.paymentMethod || 'cash').toLowerCase();
      if (method !== 'cash') return;
      if ((sp.amount || 0) <= 0) return;
      const pDate = extractDateOnly(sp.paymentDate || sp.createdAt);
      if (pDate) {
        const isSalary = sp.paymentCategory === 'salary';
        allCashEvents.push({
          id: `cf_payr_${sp.id}`,
          date: pDate,
          category: isSalary ? 'Staff Salary Payout (Cash)' : 'Staff / Agent Commission (Cash)',
          direction: 'out',
          amount: roundBHD(sp.amount),
          reference: sp.referenceNo || `${isSalary ? 'SAL' : 'COMM'}-${sp.month}`,
          partyName: sp.salesmanName,
          notes: sp.notes || `${isSalary ? 'Salary' : 'Commission'} for ${sp.month}`,
          bucketCategory: 'salaryAndCommissionPayments',
        });
      }
    });

  // Business Transactions (Cash)
  businessPayments
    .filter((bp) => !bp.isInterBankTransfer && bp.destinationSource === 'cash' && belongsToShopScope(bp.shopId, shopId))
    .forEach((bp) => {
      const bDate = extractDateOnly(bp.date || bp.createdAt);
      if (!bDate || (bp.amount || 0) <= 0) return;
      allCashEvents.push({
        id: `cf_biz_${bp.id}`,
        date: bDate,
        category: bp.direction === 'in' ? 'Other Cash In' : 'Other Cash Out',
        direction: bp.direction,
        amount: roundBHD(bp.amount),
        reference: bp.paymentNumber,
        partyName: bp.partyName || 'Business Cash Transaction',
        notes: bp.notes || bp.reference || '',
        bucketCategory: bp.direction === 'in' ? 'otherCashIn' : 'otherCashOut',
      });
    });

  // Compute opening cash balance prior to startDate
  let priorNetCash = 0;
  const periodEvents: typeof allCashEvents = [];

  allCashEvents.forEach((ev) => {
    if (startDate && ev.date < startDate) {
      priorNetCash += ev.direction === 'in' ? ev.amount : -ev.amount;
      return;
    }
    if (endDate && ev.date > endDate) {
      return;
    }
    periodEvents.push(ev);
  });

  const openingCashBalance = roundBHD(configuredOpeningCash + priorNetCash);

  const sums = {
    cashSales: 0,
    customerDueCollections: 0,
    customerAdvanceReceived: 0,
    repairCashReceipts: 0,
    salesmanHandovers: 0,
    otherCashIn: 0,
    cashPurchases: 0,
    expensePayments: 0,
    supplierPayments: 0,
    salaryAndCommissionPayments: 0,
    refundsAndAdvanceOut: 0,
    otherCashOut: 0,
  };

  periodEvents.forEach((ev) => {
    if (ev.bucketCategory in sums) {
      (sums as any)[ev.bucketCategory] = roundBHD((sums as any)[ev.bucketCategory] + ev.amount);
    }
  });

  const totalCashIn = roundBHD(
    sums.cashSales +
      sums.customerDueCollections +
      sums.customerAdvanceReceived +
      sums.repairCashReceipts +
      sums.salesmanHandovers +
      sums.otherCashIn
  );
  const totalCashOut = roundBHD(
    sums.cashPurchases +
      sums.expensePayments +
      sums.supplierPayments +
      sums.salaryAndCommissionPayments +
      sums.refundsAndAdvanceOut +
      sums.otherCashOut
  );
  const netCashFlow = roundBHD(totalCashIn - totalCashOut);
  const closingCashBalance = roundBHD(openingCashBalance + netCashFlow);

  // Build Daily & Monthly Breakdowns with running Opening/Closing continuity
  const sortedChrono = [...periodEvents].sort((a, b) => a.date.localeCompare(b.date));

  const buildBuckets = (keyExtractor: (d: string) => string): CashFlowSummaryBucket[] => {
    const map = new Map<string, { cashIn: number; cashOut: number; txCount: number }>();
    sortedChrono.forEach((ev) => {
      const k = keyExtractor(ev.date);
      const cur = map.get(k) || { cashIn: 0, cashOut: 0, txCount: 0 };
      if (ev.direction === 'in') cur.cashIn = roundBHD(cur.cashIn + ev.amount);
      else cur.cashOut = roundBHD(cur.cashOut + ev.amount);
      cur.txCount += 1;
      map.set(k, cur);
    });
    let runningOpening = openingCashBalance;
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([periodKey, val]) => {
        const netChange = roundBHD(val.cashIn - val.cashOut);
        const closing = roundBHD(runningOpening + netChange);
        const bucket: CashFlowSummaryBucket = {
          periodKey,
          openingBalance: roundBHD(runningOpening),
          cashIn: val.cashIn,
          cashOut: val.cashOut,
          netChange,
          closingBalance: closing,
          txCount: val.txCount,
        };
        runningOpening = closing;
        return bucket;
      });
  };

  const dailyBreakdown = buildBuckets((d) => d);
  const monthlyBreakdown = buildBuckets((d) => d.slice(0, 7));

  return {
    periodLabel,
    startDate,
    endDate,
    configuredOpeningCash,
    openingCashBalance,
    ...sums,
    totalCashIn,
    totalCashOut,
    netCashFlow,
    closingCashBalance,
    dailyBreakdown,
    monthlyBreakdown,
    entries: [...periodEvents].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

// ============================================================================
// 2. BANK ACCOUNT REPORT
// ============================================================================

export interface BankAccountReportRow {
  accountId: string; // '__unassigned__' for legacy/unassigned bank bucket
  bankName: string;
  accountName: string;
  accountNumber: string;
  isUnassigned: boolean;
  openingBalanceAtStart: number;
  cardAndBenefitIn: number;
  otherBankIn: number;
  clearedChequesIn: number;
  interBankTransfersIn: number;
  totalIn: number;
  purchasesAndSupplierOut: number;
  expensesAndPayrollOut: number;
  clearedChequesOut: number;
  interBankTransfersOut: number;
  otherBankOut: number;
  totalOut: number;
  closingBalance: number;
  txCount: number;
}

export interface BankReportTxRow {
  id: string;
  date: string;
  bankAccountId: string;
  bankAccountLabel: string;
  type: string;
  direction: 'in' | 'out';
  amount: number;
  paymentMethod: string;
  isInterBankTransfer: boolean;
  reference: string;
  partyName: string;
  notes: string;
}

export interface BankAccountReportResult {
  periodLabel: string;
  accounts: BankAccountReportRow[];
  transactions: BankReportTxRow[];
  totals: {
    openingBalanceAtStart: number;
    totalExternalIn: number;
    totalExternalOut: number;
    interBankTransferVolume: number;
    totalClosingBalance: number;
    cardAndBenefitSettlementTotal: number;
  };
}

export function computeBankAccountReport(params: {
  bankAccounts: BankAccount[];
  sales: Sale[];
  purchases: PurchaseOrder[];
  expenses: Expense[];
  payments: PaymentTransaction[];
  repairs: RepairTicket[];
  cheques: ChequeRecord[];
  customerAdvances?: CustomerAdvanceTransaction[];
  supplierAdvances?: SupplierAdvanceTransaction[];
  businessPayments?: BusinessPaymentTransaction[];
  staffCommissionPayments?: StaffCommissionPayment[];
  settings: Partial<StoreSettings>;
  shopId?: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
  selectedBankAccountId?: string;
  dateBasis?: DateBasisMode;
}): BankAccountReportResult {
  const {
    bankAccounts = [],
    sales = [],
    purchases = [],
    expenses = [],
    payments = [],
    repairs = [],
    cheques = [],
    customerAdvances = [],
    supplierAdvances = [],
    businessPayments = [],
    staffCommissionPayments = [],
    settings,
    shopId = 'branch_1',
    startDate,
    endDate,
    periodLabel,
    selectedBankAccountId = 'all',
    dateBasis = 'sale_date',
  } = params;

  const scopedAccounts = bankAccounts.filter((a) => !a.isDeleted && belongsToShopScope(a.shopId, shopId));
  const accountLookup = new Map<string, BankAccount>();
  scopedAccounts.forEach((a) => accountLookup.set(a.id, a));

  const resolveBankBucket = (bankAccountId?: string, bankAccountName?: string, bankName?: string) => {
    if (bankAccountId && accountLookup.has(bankAccountId)) {
      const a = accountLookup.get(bankAccountId)!;
      return {
        id: a.id,
        label: `${a.bankName} — ${a.accountName}`,
      };
    }
    return {
      id: '__unassigned__',
      label: bankAccountName || bankName || 'General / Unassigned Bank',
    };
  };

  interface RawBankEvent extends BankReportTxRow {
    categoryKind:
      | 'card_benefit_in'
      | 'cleared_cheque_in'
      | 'transfer_in'
      | 'other_in'
      | 'po_supplier_out'
      | 'expense_payroll_out'
      | 'cleared_cheque_out'
      | 'transfer_out'
      | 'other_out';
  }

  const events: RawBankEvent[] = [];

  // Sales (card / benefit_pay / bank_transfer / split card+benefitPay)
  sales.filter((s) => s.status !== 'refunded' && belongsToShopScope(s.shopId, shopId)).forEach((sale) => {
    const sDate = getSaleAccountingDate(sale, dateBasis);
    if (!sDate) return;
    let bankAmt = 0;
    const rawPaid = typeof sale.paidAmount === 'number' && !Number.isNaN(sale.paidAmount) ? sale.paidAmount : sale.grandTotal || 0;
    if (sale.paymentMethod === 'card' || sale.paymentMethod === 'benefit_pay') {
      bankAmt =
        dateBasis === 'settlement_date' && sale.paymentMethod === 'card' && typeof sale.expectedSettlementAmount === 'number'
          ? sale.expectedSettlementAmount
          : rawPaid;
    } else if (sale.paymentMethod === 'split') {
      const cardPart =
        dateBasis === 'settlement_date' && typeof sale.cardFeeAmount === 'number'
          ? Math.max(0, (sale.splitDetails?.card || 0) - sale.cardFeeAmount)
          : sale.splitDetails?.card || 0;
      bankAmt = cardPart + (sale.splitDetails?.benefitPay || 0);
    }
    if (bankAmt > 0) {
      const b = resolveBankBucket(sale.bankAccountId, sale.bankAccountName, sale.bankName);
      events.push({
        id: `bk_sale_${sale.id}`,
        date: sDate,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: sale.paymentMethod === 'benefit_pay' ? 'BenefitPay Sale' : 'Card / Bank Sale',
        direction: 'in',
        amount: roundBHD(bankAmt),
        paymentMethod: sale.paymentMethod,
        isInterBankTransfer: false,
        reference: sale.invoiceNumber,
        partyName: sale.customerName || 'Walk-in',
        notes:
          sale.paymentMethod === 'card' && (sale.cardFeeAmount || 0) > 0
            ? `Gross ${roundBHD(sale.grossSaleAmount || sale.grandTotal).toFixed(3)} • Fee ${roundBHD(sale.cardFeeAmount).toFixed(3)}`
            : `Invoice ${sale.invoiceNumber}`,
        categoryKind: 'card_benefit_in',
      });
    }
  });

  // Customer & Supplier Bank Payments
  const poWithPaid = new Set(
    purchases.filter((p) => belongsToShopScope(p.shopId, shopId) && (p.paidAmount || 0) > 0).map((p) => p.purchaseNumber)
  );
  payments.filter((p) => belongsToShopScope(p.shopId, shopId)).forEach((p) => {
    if (p.paymentMethod === 'cash' || (p.amount || 0) <= 0) return;
    const pDate = extractDateOnly(p.date || p.createdAt);
    if (!pDate) return;
    const b = resolveBankBucket(p.bankAccountId, p.bankAccountName, p.bankName);
    if (p.type === 'customer_receipt') {
      if (
        p.referenceType === 'sale' ||
        p.referenceType === 'advance_deposit' ||
        p.referenceType === 'advance_refund' ||
        p.referenceType === 'supplier_advance_refund' ||
        p.referenceType === 'advance_reversal' ||
        (p.referenceInvoice && p.referenceType !== 'account_settlement')
      ) {
        return;
      }
      events.push({
        id: `bk_pay_${p.id}`,
        date: pDate,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: 'Customer Bank Collection',
        direction: 'in',
        amount: roundBHD(p.amount),
        paymentMethod: p.paymentMethod,
        isInterBankTransfer: false,
        reference: p.voucherNo || 'CR-BANK',
        partyName: p.partyName,
        notes: p.notes || '',
        categoryKind: p.paymentMethod === 'benefit_pay' || p.paymentMethod === 'card' ? 'card_benefit_in' : 'other_in',
      });
    } else if (p.type === 'supplier_payment') {
      if (
        p.referenceType === 'supplier_advance_deposit' ||
        p.referenceType === 'supplier_advance_refund' ||
        p.referenceType === 'advance_reversal' ||
        (p.referenceInvoice && poWithPaid.has(p.referenceInvoice))
      ) {
        return;
      }
      events.push({
        id: `bk_pay_${p.id}`,
        date: pDate,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: 'Supplier Bank Payment',
        direction: 'out',
        amount: roundBHD(p.amount),
        paymentMethod: p.paymentMethod,
        isInterBankTransfer: false,
        reference: p.voucherNo || 'SP-BANK',
        partyName: p.partyName,
        notes: p.notes || '',
        categoryKind: 'po_supplier_out',
      });
    } else if (p.type === 'refund') {
      if (
        p.referenceType === 'advance_refund' ||
        p.referenceType === 'advance_deposit' ||
        p.referenceType === 'supplier_advance_refund' ||
        p.referenceType === 'advance_reversal'
      ) {
        return;
      }
      events.push({
        id: `bk_ref_${p.id}`,
        date: pDate,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: 'Bank Refund Out',
        direction: 'out',
        amount: roundBHD(p.amount),
        paymentMethod: p.paymentMethod,
        isInterBankTransfer: false,
        reference: p.voucherNo || 'REF-BANK',
        partyName: p.partyName,
        notes: p.notes || '',
        categoryKind: 'other_out',
      });
    }
  });

  // Repairs paid by Bank/Card/BenefitPay (unlinked)
  const saleNums = new Set(sales.map((s) => s.invoiceNumber));
  repairs.filter((r) => belongsToShopScope(r.shopId, shopId)).forEach((r) => {
    if (r.invoiceNumber && saleNums.has(r.invoiceNumber)) return;
    const amt = Number(r.advancePaid || r.paidAmount || 0);
    if (amt > 0 && r.paymentMethod && r.paymentMethod !== 'cash') {
      const rDate = extractDateOnly(r.receivedDate || r.createdAt);
      if (rDate) {
        const b = resolveBankBucket(undefined);
        events.push({
          id: `bk_rep_${r.id}`,
          date: rDate,
          bankAccountId: b.id,
          bankAccountLabel: b.label,
          type: 'Repair Bank Receipt',
          direction: 'in',
          amount: roundBHD(amt),
          paymentMethod: r.paymentMethod,
          isInterBankTransfer: false,
          reference: r.ticketNumber,
          partyName: r.customerName,
          notes: `Repair ticket ${r.ticketNumber}`,
          categoryKind: 'card_benefit_in',
        });
      }
    }
  });

  // Purchases paid by Bank
  purchases.filter((po) => belongsToShopScope(po.shopId, shopId)).forEach((po) => {
    if (!po.paymentMethod || po.paymentMethod === 'cash' || (po.paidAmount || 0) <= 0) return;
    const pDate = extractDateOnly(po.date || po.createdAt);
    if (!pDate) return;
    const b = resolveBankBucket(po.bankAccountId, po.bankAccountName, po.bankName);
    events.push({
      id: `bk_po_${po.id}`,
      date: pDate,
      bankAccountId: b.id,
      bankAccountLabel: b.label,
      type: 'Bank Purchase',
      direction: 'out',
      amount: roundBHD(po.paidAmount),
      paymentMethod: po.paymentMethod,
      isInterBankTransfer: false,
      reference: po.purchaseNumber,
      partyName: po.supplierName,
      notes: po.notes || `PO ${po.purchaseNumber}`,
      categoryKind: 'po_supplier_out',
    });
  });

  // Bank Expenses
  expenses.filter((exp) => belongsToShopScope(exp.shopId, shopId)).forEach((exp) => {
    if (exp.paymentMethod === 'cash' || (exp.amount || 0) <= 0) return;
    const eDate = extractDateOnly(exp.date || exp.createdAt);
    if (!eDate) return;
    const b = resolveBankBucket(exp.bankAccountId, exp.bankAccountName, exp.bankName);
    events.push({
      id: `bk_exp_${exp.id}`,
      date: eDate,
      bankAccountId: b.id,
      bankAccountLabel: b.label,
      type: `Expense (${exp.category})`,
      direction: 'out',
      amount: roundBHD(exp.amount),
      paymentMethod: exp.paymentMethod,
      isInterBankTransfer: false,
      reference: exp.referenceNo || exp.receiptNumber || `EXP-${exp.id.slice(-5)}`,
      partyName: exp.paidTo || exp.title,
      notes: exp.title,
      categoryKind: 'expense_payroll_out',
    });
  });

  // Staff / Agent Bank / BenefitPay Payouts
  staffCommissionPayments
    .filter((sp) => !sp.isDeleted && belongsToShopScope(sp.shopId, shopId))
    .forEach((sp) => {
      const m = (sp.paymentMethod || 'cash').toLowerCase();
      if (m === 'cash' || (sp.amount || 0) <= 0) return;
      const d = extractDateOnly(sp.paymentDate || sp.createdAt);
      if (!d) return;
      const b = resolveBankBucket(undefined);
      events.push({
        id: `bk_payr_${sp.id}`,
        date: d,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: sp.paymentCategory === 'salary' ? 'Staff Salary (Bank)' : 'Commission Payout (Bank)',
        direction: 'out',
        amount: roundBHD(sp.amount),
        paymentMethod: sp.paymentMethod || 'bank_transfer',
        isInterBankTransfer: false,
        reference: sp.referenceNo || `PAYR-${sp.month}`,
        partyName: sp.salesmanName,
        notes: sp.notes || '',
        categoryKind: 'expense_payroll_out',
      });
    });

  // Customer Advances (Bank)
  customerAdvances.filter((ca) => belongsToShopScope(ca.shopId, shopId)).forEach((ca) => {
    if (!ca.paymentMethod || ca.paymentMethod === 'cash' || ca.paymentMethod === 'customer_advance' || ca.paymentMethod === 'correction' || (ca.amount || 0) <= 0) return;
    const d = extractDateOnly(ca.date || ca.createdAt);
    if (!d) return;
    const b = resolveBankBucket(undefined);
    if (ca.type === 'deposit') {
      events.push({
        id: `bk_adv_in_${ca.id}`,
        date: d,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: 'Customer Advance (Bank)',
        direction: 'in',
        amount: roundBHD(ca.amount),
        paymentMethod: ca.paymentMethod,
        isInterBankTransfer: false,
        reference: ca.reference || 'ADV-IN',
        partyName: ca.customerName,
        notes: ca.notes || '',
        categoryKind: 'other_in',
      });
    } else if (ca.type === 'refund') {
      events.push({
        id: `bk_adv_out_${ca.id}`,
        date: d,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: ca.isReversal ? 'Customer Advance Reversal (Bank Out)' : 'Customer Advance Refund (Bank)',
        direction: 'out',
        amount: roundBHD(ca.amount),
        paymentMethod: ca.paymentMethod,
        isInterBankTransfer: false,
        reference: ca.reference || 'ADV-REF',
        partyName: ca.customerName,
        notes: ca.notes || '',
        categoryKind: 'other_out',
      });
    }
  });

  // Supplier Advances (Bank)
  supplierAdvances.filter((sa) => belongsToShopScope(sa.shopId, shopId)).forEach((sa) => {
    if (!sa.paymentMethod || sa.paymentMethod === 'cash' || sa.paymentMethod === 'correction' || sa.paymentMethod === 'supplier_advance' || (sa.amount || 0) <= 0) return;
    const d = extractDateOnly(sa.date || sa.createdAt);
    if (!d) return;
    const b = resolveBankBucket(undefined);
    if (sa.type === 'deposit') {
      events.push({
        id: `bk_sadv_out_${sa.id}`,
        date: d,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: sa.isReversal ? 'Supplier Advance Reversal (Bank Out)' : 'Supplier Advance Paid (Bank)',
        direction: 'out',
        amount: roundBHD(sa.amount),
        paymentMethod: sa.paymentMethod,
        isInterBankTransfer: false,
        reference: sa.reference || 'SADV-OUT',
        partyName: sa.supplierName,
        notes: sa.notes || '',
        categoryKind: 'po_supplier_out',
      });
    } else if (sa.type === 'refund') {
      events.push({
        id: `bk_sadv_in_${sa.id}`,
        date: d,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: sa.isReversal ? 'Supplier Advance Reversal (Bank In)' : 'Supplier Advance Refund (Bank)',
        direction: 'in',
        amount: roundBHD(sa.amount),
        paymentMethod: sa.paymentMethod,
        isInterBankTransfer: false,
        reference: sa.reference || 'SADV-IN',
        partyName: sa.supplierName,
        notes: sa.notes || '',
        categoryKind: 'other_in',
      });
    }
  });

  // Business Transactions & Inter-Bank Transfers
  businessPayments
    .filter((bp) => bp.destinationSource === 'bank' && belongsToShopScope(bp.shopId, shopId))
    .forEach((bp) => {
      const d = extractDateOnly(bp.date || bp.createdAt);
      if (!d || (bp.amount || 0) <= 0) return;
      const b = resolveBankBucket(bp.bankAccountId, bp.bankAccountName, bp.bankName);
      const isTransfer = Boolean(bp.isInterBankTransfer);
      events.push({
        id: `bk_biz_${bp.id}`,
        date: d,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: isTransfer
          ? bp.direction === 'in'
            ? 'Inter-Bank Transfer In'
            : 'Inter-Bank Transfer Out'
          : bp.direction === 'in'
          ? 'Other Bank In'
          : 'Other Bank Out',
        direction: bp.direction,
        amount: roundBHD(bp.amount),
        paymentMethod: bp.paymentMethod || 'bank_transfer',
        isInterBankTransfer: isTransfer,
        reference: bp.paymentNumber,
        partyName: bp.partyName || 'Bank Transaction',
        notes: bp.notes || '',
        categoryKind: isTransfer
          ? bp.direction === 'in'
            ? 'transfer_in'
            : 'transfer_out'
          : bp.direction === 'in'
          ? 'other_in'
          : 'other_out',
      });
    });

  // Cleared Cheques ONLY (status === 'cleared')
  cheques
    .filter((c) => !c.isDeleted && c.status === 'cleared' && belongsToShopScope(c.shopId, shopId))
    .forEach((chq) => {
      const d = extractDateOnly(chq.clearedDate || chq.dueDate || chq.issueDate);
      if (!d || (chq.amount || 0) <= 0) return;
      const b = resolveBankBucket(chq.bankAccountId, chq.bankAccountName, chq.bankName);
      const isIn = chq.direction === 'incoming';
      events.push({
        id: `bk_chq_${chq.id}`,
        date: d,
        bankAccountId: b.id,
        bankAccountLabel: b.label,
        type: isIn ? 'Cleared Cheque In' : 'Cleared Cheque Out',
        direction: isIn ? 'in' : 'out',
        amount: roundBHD(chq.amount),
        paymentMethod: 'cheque',
        isInterBankTransfer: false,
        reference: `CHQ-${chq.chequeNumber}`,
        partyName: chq.partyName,
        notes: `Due ${chq.dueDate} • Cleared ${d}`,
        categoryKind: isIn ? 'cleared_cheque_in' : 'cleared_cheque_out',
      });
    });

  // Build per-account rows
  const rowMap = new Map<string, BankAccountReportRow>();
  scopedAccounts.forEach((acc) => {
    rowMap.set(acc.id, {
      accountId: acc.id,
      bankName: acc.bankName,
      accountName: acc.accountName,
      accountNumber: acc.accountNumber,
      isUnassigned: false,
      openingBalanceAtStart: roundBHD(acc.openingBalance || 0),
      cardAndBenefitIn: 0,
      otherBankIn: 0,
      clearedChequesIn: 0,
      interBankTransfersIn: 0,
      totalIn: 0,
      purchasesAndSupplierOut: 0,
      expensesAndPayrollOut: 0,
      clearedChequesOut: 0,
      interBankTransfersOut: 0,
      otherBankOut: 0,
      totalOut: 0,
      closingBalance: roundBHD(acc.openingBalance || 0),
      txCount: 0,
    });
  });

  const legacyBankOpening = roundBHD(settings?.bankOpeningBalance || 0);
  const unassignedBucket: BankAccountReportRow = {
    accountId: '__unassigned__',
    bankName: 'General / Unassigned Bank',
    accountName: 'Legacy / Card Settlement Pool',
    accountNumber: 'UNASSIGNED',
    isUnassigned: true,
    openingBalanceAtStart: legacyBankOpening,
    cardAndBenefitIn: 0,
    otherBankIn: 0,
    clearedChequesIn: 0,
    interBankTransfersIn: 0,
    totalIn: 0,
    purchasesAndSupplierOut: 0,
    expensesAndPayrollOut: 0,
    clearedChequesOut: 0,
    interBankTransfersOut: 0,
    otherBankOut: 0,
    totalOut: 0,
    closingBalance: legacyBankOpening,
    txCount: 0,
  };

  const periodTxs: BankReportTxRow[] = [];
  events.forEach((ev) => {
    const bucket = rowMap.get(ev.bankAccountId) || unassignedBucket;
    if (startDate && ev.date < startDate) {
      bucket.openingBalanceAtStart = roundBHD(
        bucket.openingBalanceAtStart + (ev.direction === 'in' ? ev.amount : -ev.amount)
      );
      return;
    }
    if (endDate && ev.date > endDate) {
      return;
    }

    bucket.txCount += 1;
    if (ev.direction === 'in') {
      if (ev.categoryKind === 'card_benefit_in') bucket.cardAndBenefitIn = roundBHD(bucket.cardAndBenefitIn + ev.amount);
      else if (ev.categoryKind === 'cleared_cheque_in') bucket.clearedChequesIn = roundBHD(bucket.clearedChequesIn + ev.amount);
      else if (ev.categoryKind === 'transfer_in') bucket.interBankTransfersIn = roundBHD(bucket.interBankTransfersIn + ev.amount);
      else bucket.otherBankIn = roundBHD(bucket.otherBankIn + ev.amount);
      bucket.totalIn = roundBHD(bucket.totalIn + ev.amount);
    } else {
      if (ev.categoryKind === 'po_supplier_out') bucket.purchasesAndSupplierOut = roundBHD(bucket.purchasesAndSupplierOut + ev.amount);
      else if (ev.categoryKind === 'expense_payroll_out') bucket.expensesAndPayrollOut = roundBHD(bucket.expensesAndPayrollOut + ev.amount);
      else if (ev.categoryKind === 'cleared_cheque_out') bucket.clearedChequesOut = roundBHD(bucket.clearedChequesOut + ev.amount);
      else if (ev.categoryKind === 'transfer_out') bucket.interBankTransfersOut = roundBHD(bucket.interBankTransfersOut + ev.amount);
      else bucket.otherBankOut = roundBHD(bucket.otherBankOut + ev.amount);
      bucket.totalOut = roundBHD(bucket.totalOut + ev.amount);
    }

    periodTxs.push(ev);
  });

  const allAccountRows: BankAccountReportRow[] = [...Array.from(rowMap.values())];
  if (
    legacyBankOpening > 0 ||
    unassignedBucket.txCount > 0 ||
    Math.abs(unassignedBucket.openingBalanceAtStart) > 0.0001
  ) {
    allAccountRows.push(unassignedBucket);
  }

  allAccountRows.forEach((r) => {
    r.closingBalance = roundBHD(r.openingBalanceAtStart + r.totalIn - r.totalOut);
  });

  const filteredAccounts =
    selectedBankAccountId && selectedBankAccountId !== 'all'
      ? allAccountRows.filter((a) => a.accountId === selectedBankAccountId)
      : allAccountRows;

  const filteredTransactions = (
    selectedBankAccountId && selectedBankAccountId !== 'all'
      ? periodTxs.filter((t) => t.bankAccountId === selectedBankAccountId)
      : periodTxs
  ).sort((a, b) => b.date.localeCompare(a.date));

  const totals = filteredAccounts.reduce(
    (acc, r) => ({
      openingBalanceAtStart: roundBHD(acc.openingBalanceAtStart + r.openingBalanceAtStart),
      totalExternalIn: roundBHD(acc.totalExternalIn + (r.totalIn - r.interBankTransfersIn)),
      totalExternalOut: roundBHD(acc.totalExternalOut + (r.totalOut - r.interBankTransfersOut)),
      interBankTransferVolume: roundBHD(acc.interBankTransferVolume + r.interBankTransfersIn),
      totalClosingBalance: roundBHD(acc.totalClosingBalance + r.closingBalance),
      cardAndBenefitSettlementTotal: roundBHD(acc.cardAndBenefitSettlementTotal + r.cardAndBenefitIn),
    }),
    {
      openingBalanceAtStart: 0,
      totalExternalIn: 0,
      totalExternalOut: 0,
      interBankTransferVolume: 0,
      totalClosingBalance: 0,
      cardAndBenefitSettlementTotal: 0,
    }
  );

  return {
    periodLabel,
    accounts: filteredAccounts,
    transactions: filteredTransactions,
    totals,
  };
}

// ============================================================================
// 3. PAYMENT RECONCILIATION REPORT
// ============================================================================

export interface PaymentChannelSummary {
  channel: string;
  label: string;
  txCount: number;
  grossAmount: number;
  feeAmount: number;
  netSettledAmount: number;
}

export interface PaymentReconciliationRow {
  id: string;
  date: string;
  source: 'Invoice Checkout' | 'Customer Due Settlement' | 'Customer Advance' | 'Cleared Cheque' | 'Inter-Bank Transfer';
  reference: string;
  partyName: string;
  paymentMethodLabel: string;
  grossAmount: number;
  feeAmount: number;
  netAmount: number;
  status: string;
}

export interface PaymentReconciliationResult {
  periodLabel: string;
  channels: PaymentChannelSummary[];
  rows: PaymentReconciliationRow[];
  totals: {
    cash: number;
    benefitPay: number;
    cardGross: number;
    cardFees: number;
    cardNetSettlement: number;
    bankTransfer: number;
    customerCreditOnAccount: number;
    customerAdvanceApplied: number;
    clearedChequesIn: number;
    pendingChequesIn: number;
    totalCollectedValue: number;
  };
}

export function computePaymentReconciliationReport(params: {
  sales: Sale[];
  payments: PaymentTransaction[];
  cheques: ChequeRecord[];
  businessPayments?: BusinessPaymentTransaction[];
  shopId?: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
  dateBasis?: DateBasisMode;
}): PaymentReconciliationResult {
  const {
    sales = [],
    payments = [],
    cheques = [],
    businessPayments = [],
    shopId = 'branch_1',
    startDate,
    endDate,
    periodLabel,
    dateBasis = 'sale_date',
  } = params;

  const channelMap = new Map<string, PaymentChannelSummary>();
  const addChannel = (channel: string, label: string, gross: number, fee = 0, net = gross) => {
    const existing = channelMap.get(channel) || {
      channel,
      label,
      txCount: 0,
      grossAmount: 0,
      feeAmount: 0,
      netSettledAmount: 0,
    };
    existing.txCount += 1;
    existing.grossAmount = roundBHD(existing.grossAmount + gross);
    existing.feeAmount = roundBHD(existing.feeAmount + fee);
    existing.netSettledAmount = roundBHD(existing.netSettledAmount + net);
    channelMap.set(channel, existing);
  };

  const rows: PaymentReconciliationRow[] = [];
  let cash = 0;
  let benefitPay = 0;
  let cardGross = 0;
  let cardFees = 0;
  let cardNetSettlement = 0;
  let bankTransfer = 0;
  let customerCreditOnAccount = 0;
  let customerAdvanceApplied = 0;
  let clearedChequesIn = 0;
  let pendingChequesIn = 0;

  // 1. Invoices (active non-refunded sales in period) — split payments decomposed cleanly without double-counting
  sales
    .filter((s) => s.status !== 'refunded' && belongsToShopScope(s.shopId, shopId))
    .forEach((sale) => {
      const sDate = getSaleAccountingDate(sale, dateBasis);
      if (!isDateWithinRange(sDate, startDate, endDate)) return;

      if (sale.paymentMethod === 'split' && sale.splitDetails) {
        const cAmt = Number(sale.splitDetails.cash || 0);
        const bAmt = Number(sale.splitDetails.benefitPay || 0);
        const cardAmt = Number(sale.splitDetails.card || 0);
        const fee = Number(sale.cardFeeAmount || 0);

        if (cAmt > 0) {
          cash = roundBHD(cash + cAmt);
          addChannel('cash', 'Cash Counter / Till', cAmt);
          rows.push({
            id: `pr_split_cash_${sale.id}`,
            date: sDate,
            source: 'Invoice Checkout',
            reference: sale.invoiceNumber,
            partyName: sale.customerName,
            paymentMethodLabel: 'Split (Cash Leg)',
            grossAmount: roundBHD(cAmt),
            feeAmount: 0,
            netAmount: roundBHD(cAmt),
            status: 'Collected',
          });
        }
        if (bAmt > 0) {
          benefitPay = roundBHD(benefitPay + bAmt);
          addChannel('benefit_pay', 'BenefitPay', bAmt);
          rows.push({
            id: `pr_split_ben_${sale.id}`,
            date: sDate,
            source: 'Invoice Checkout',
            reference: sale.invoiceNumber,
            partyName: sale.customerName,
            paymentMethodLabel: 'Split (BenefitPay Leg)',
            grossAmount: roundBHD(bAmt),
            feeAmount: 0,
            netAmount: roundBHD(bAmt),
            status: 'Settled',
          });
        }
        if (cardAmt > 0) {
          const netCard = Math.max(0, roundBHD(cardAmt - fee));
          cardGross = roundBHD(cardGross + cardAmt);
          cardFees = roundBHD(cardFees + fee);
          cardNetSettlement = roundBHD(cardNetSettlement + netCard);
          addChannel('card', 'Debit / Credit Card (POS)', cardAmt, fee, netCard);
          rows.push({
            id: `pr_split_card_${sale.id}`,
            date: sDate,
            source: 'Invoice Checkout',
            reference: sale.invoiceNumber,
            partyName: sale.customerName,
            paymentMethodLabel: 'Split (Card Leg)',
            grossAmount: roundBHD(cardAmt),
            feeAmount: roundBHD(fee),
            netAmount: netCard,
            status: sale.settlementDate ? `Settled ${sale.settlementDate}` : 'POS Settled',
          });
        }
      } else if (sale.paymentMethod === 'cash') {
        const amt = Number(sale.paidAmount || sale.grandTotal || 0);
        if (amt > 0) {
          cash = roundBHD(cash + amt);
          addChannel('cash', 'Cash Counter / Till', amt);
          rows.push({
            id: `pr_cash_${sale.id}`,
            date: sDate,
            source: 'Invoice Checkout',
            reference: sale.invoiceNumber,
            partyName: sale.customerName,
            paymentMethodLabel: 'Cash',
            grossAmount: roundBHD(amt),
            feeAmount: 0,
            netAmount: roundBHD(amt),
            status: 'Collected',
          });
        }
      } else if (sale.paymentMethod === 'benefit_pay') {
        const amt = Number(sale.paidAmount || sale.grandTotal || 0);
        if (amt > 0) {
          benefitPay = roundBHD(benefitPay + amt);
          addChannel('benefit_pay', 'BenefitPay', amt);
          rows.push({
            id: `pr_ben_${sale.id}`,
            date: sDate,
            source: 'Invoice Checkout',
            reference: sale.invoiceNumber,
            partyName: sale.customerName,
            paymentMethodLabel: 'BenefitPay',
            grossAmount: roundBHD(amt),
            feeAmount: 0,
            netAmount: roundBHD(amt),
            status: 'Settled',
          });
        }
      } else if (sale.paymentMethod === 'card') {
        const gross = Number(sale.grossSaleAmount || sale.paidAmount || sale.grandTotal || 0);
        const fee = Number(sale.cardFeeAmount || 0);
        const netCard = typeof sale.expectedSettlementAmount === 'number' ? sale.expectedSettlementAmount : Math.max(0, roundBHD(gross - fee));
        if (gross > 0) {
          cardGross = roundBHD(cardGross + gross);
          cardFees = roundBHD(cardFees + fee);
          cardNetSettlement = roundBHD(cardNetSettlement + netCard);
          addChannel('card', 'Debit / Credit Card (POS)', gross, fee, netCard);
          rows.push({
            id: `pr_card_${sale.id}`,
            date: sDate,
            source: 'Invoice Checkout',
            reference: sale.invoiceNumber,
            partyName: sale.customerName,
            paymentMethodLabel: 'Debit / Credit Card',
            grossAmount: roundBHD(gross),
            feeAmount: roundBHD(fee),
            netAmount: roundBHD(netCard),
            status: sale.settlementDate ? `Settled ${sale.settlementDate}` : 'POS Settled',
          });
        }
      }

      if ((sale.dueAmount || 0) > 0) {
        customerCreditOnAccount = roundBHD(customerCreditOnAccount + sale.dueAmount);
        addChannel('customer_credit', 'Customer Credit (On Account / Due)', sale.dueAmount, 0, 0);
      }
      if ((sale.advanceAmountUsed || 0) > 0) {
        customerAdvanceApplied = roundBHD(customerAdvanceApplied + sale.advanceAmountUsed!);
        addChannel('customer_advance', 'Customer Advance Applied', sale.advanceAmountUsed!);
        rows.push({
          id: `pr_adv_${sale.id}`,
          date: sDate,
          source: 'Customer Advance',
          reference: sale.invoiceNumber,
          partyName: sale.customerName,
          paymentMethodLabel: 'Customer Advance Applied',
          grossAmount: roundBHD(sale.advanceAmountUsed!),
          feeAmount: 0,
          netAmount: roundBHD(sale.advanceAmountUsed!),
          status: 'Applied',
        });
      }
    });

  // 2. Subsequent Customer Due Account Settlements (exclude checkout receipts so zero duplication!)
  payments
    .filter((p) => belongsToShopScope(p.shopId, shopId) && p.type === 'customer_receipt' && p.referenceType === 'account_settlement')
    .forEach((p) => {
      const d = extractDateOnly(p.date || p.createdAt);
      if (!isDateWithinRange(d, startDate, endDate)) return;
      const amt = roundBHD(p.amount || 0);
      if (amt <= 0) return;

      if (p.paymentMethod === 'cash') {
        cash = roundBHD(cash + amt);
        addChannel('cash', 'Cash Counter / Till', amt);
      } else if (p.paymentMethod === 'benefit_pay') {
        benefitPay = roundBHD(benefitPay + amt);
        addChannel('benefit_pay', 'BenefitPay', amt);
      } else if (p.paymentMethod === 'card') {
        cardGross = roundBHD(cardGross + amt);
        cardNetSettlement = roundBHD(cardNetSettlement + amt);
        addChannel('card', 'Debit / Credit Card (POS)', amt);
      } else {
        bankTransfer = roundBHD(bankTransfer + amt);
        addChannel('bank_transfer', 'Bank Transfers', amt);
      }

      rows.push({
        id: `pr_settle_${p.id}`,
        date: d,
        source: 'Customer Due Settlement',
        reference: p.voucherNo || p.referenceInvoice || 'DUE-PAY',
        partyName: p.partyName,
        paymentMethodLabel: `Due Settlement (${p.paymentMethod})`,
        grossAmount: amt,
        feeAmount: 0,
        netAmount: amt,
        status: 'Collected',
      });
    });

  // 3. Business Payment-In via Bank Transfer (excluding inter-bank transfers from collection totals, showing transfers transparently)
  businessPayments
    .filter((bp) => belongsToShopScope(bp.shopId, shopId) && bp.direction === 'in')
    .forEach((bp) => {
      const d = extractDateOnly(bp.date || bp.createdAt);
      if (!isDateWithinRange(d, startDate, endDate)) return;
      const amt = roundBHD(bp.amount || 0);
      if (amt <= 0) return;
      if (bp.isInterBankTransfer) {
        rows.push({
          id: `pr_trf_${bp.id}`,
          date: d,
          source: 'Inter-Bank Transfer',
          reference: bp.paymentNumber,
          partyName: bp.transferAccountName || bp.partyName || 'Internal Transfer',
          paymentMethodLabel: 'Inter-Bank Transfer (Excluded from Sales)',
          grossAmount: amt,
          feeAmount: 0,
          netAmount: amt,
          status: 'Internal',
        });
        return;
      }
      if (bp.paymentMethod === 'bank_transfer' || bp.destinationSource === 'bank') {
        bankTransfer = roundBHD(bankTransfer + amt);
        addChannel('bank_transfer', 'Bank Transfers', amt);
        rows.push({
          id: `pr_biz_bt_${bp.id}`,
          date: d,
          source: 'Customer Due Settlement',
          reference: bp.paymentNumber,
          partyName: bp.partyName || 'Bank Receipt',
          paymentMethodLabel: 'Bank Transfer',
          grossAmount: amt,
          feeAmount: 0,
          netAmount: amt,
          status: 'Settled',
        });
      }
    });

  // 4. Cheques (Cleared vs Pending/Deposited)
  cheques
    .filter((c) => !c.isDeleted && c.direction === 'incoming' && belongsToShopScope(c.shopId, shopId))
    .forEach((c) => {
      const relevantDate = c.status === 'cleared' ? extractDateOnly(c.clearedDate || c.dueDate) : extractDateOnly(c.dueDate || c.issueDate);
      if (!isDateWithinRange(relevantDate, startDate, endDate)) return;
      const amt = roundBHD(c.amount || 0);
      if (c.status === 'cleared') {
        clearedChequesIn = roundBHD(clearedChequesIn + amt);
        addChannel('cheque_cleared', 'Cheques (Cleared Only)', amt);
        rows.push({
          id: `pr_chq_${c.id}`,
          date: relevantDate,
          source: 'Cleared Cheque',
          reference: `CHQ-${c.chequeNumber}`,
          partyName: c.partyName,
          paymentMethodLabel: `Cleared Cheque (${c.bankName})`,
          grossAmount: amt,
          feeAmount: 0,
          netAmount: amt,
          status: 'Cleared',
        });
      } else if (c.status === 'pending' || c.status === 'deposited') {
        pendingChequesIn = roundBHD(pendingChequesIn + amt);
      }
    });

  const totalCollectedValue = roundBHD(cash + benefitPay + cardNetSettlement + bankTransfer + clearedChequesIn);

  return {
    periodLabel,
    channels: Array.from(channelMap.values()),
    rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
    totals: {
      cash,
      benefitPay,
      cardGross,
      cardFees,
      cardNetSettlement,
      bankTransfer,
      customerCreditOnAccount,
      customerAdvanceApplied,
      clearedChequesIn,
      pendingChequesIn,
      totalCollectedValue,
    },
  };
}

// ============================================================================
// 4. CHEQUE & PDC REPORT
// ============================================================================

export interface ChequePdcBankSummary {
  bankName: string;
  count: number;
  incomingCleared: number;
  incomingPending: number;
  outgoingCleared: number;
  outgoingPending: number;
  bouncedCount: number;
}

export interface ChequePdcReportResult {
  periodLabel: string;
  cheques: ChequeRecord[];
  upcomingPdcs: ChequeRecord[];
  overdueCheques: ChequeRecord[];
  clearedTransactions: ChequeRecord[];
  bouncedOrCancelled: ChequeRecord[];
  bankSummaries: ChequePdcBankSummary[];
  totals: {
    totalCount: number;
    incomingPending: number;
    incomingCleared: number;
    outgoingPending: number;
    outgoingCleared: number;
    overdueAmount: number;
    upcomingAmount: number;
    bouncedAmount: number;
    cancelledCount: number;
  };
}

export function computeChequePdcReport(params: {
  cheques: ChequeRecord[];
  shopId?: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
  asOfToday?: string;
}): ChequePdcReportResult {
  const { cheques = [], shopId = 'branch_1', startDate, endDate, periodLabel, asOfToday } = params;
  const todayStr = asOfToday ? extractDateOnly(asOfToday) : new Date().toISOString().slice(0, 10);

  const scoped = cheques.filter((c) => {
    if (!c || c.isDeleted || !belongsToShopScope(c.shopId, shopId)) return false;
    if (!startDate && !endDate) return true;
    const d = c.status === 'cleared' ? extractDateOnly(c.clearedDate || c.dueDate) : extractDateOnly(c.dueDate || c.issueDate);
    return isDateWithinRange(d, startDate, endDate);
  });

  const upcomingPdcs: ChequeRecord[] = [];
  const overdueCheques: ChequeRecord[] = [];
  const clearedTransactions: ChequeRecord[] = [];
  const bouncedOrCancelled: ChequeRecord[] = [];
  const bankMap = new Map<string, ChequePdcBankSummary>();

  let incomingPending = 0;
  let incomingCleared = 0;
  let outgoingPending = 0;
  let outgoingCleared = 0;
  let overdueAmount = 0;
  let upcomingAmount = 0;
  let bouncedAmount = 0;
  let cancelledCount = 0;

  scoped.forEach((c) => {
    const amt = roundBHD(c.amount || 0);
    const bName = c.bankAccountName || c.bankName || 'Unspecified Bank';
    const bSum = bankMap.get(bName) || {
      bankName: bName,
      count: 0,
      incomingCleared: 0,
      incomingPending: 0,
      outgoingCleared: 0,
      outgoingPending: 0,
      bouncedCount: 0,
    };
    bSum.count += 1;

    if (c.status === 'pending' || c.status === 'deposited') {
      if (c.direction === 'incoming') {
        incomingPending = roundBHD(incomingPending + amt);
        bSum.incomingPending = roundBHD(bSum.incomingPending + amt);
      } else {
        outgoingPending = roundBHD(outgoingPending + amt);
        bSum.outgoingPending = roundBHD(bSum.outgoingPending + amt);
      }
      if (c.dueDate && c.dueDate < todayStr) {
        overdueCheques.push(c);
        overdueAmount = roundBHD(overdueAmount + amt);
      } else {
        upcomingPdcs.push(c);
        upcomingAmount = roundBHD(upcomingAmount + amt);
      }
    } else if (c.status === 'cleared') {
      clearedTransactions.push(c);
      if (c.direction === 'incoming') {
        incomingCleared = roundBHD(incomingCleared + amt);
        bSum.incomingCleared = roundBHD(bSum.incomingCleared + amt);
      } else {
        outgoingCleared = roundBHD(outgoingCleared + amt);
        bSum.outgoingCleared = roundBHD(bSum.outgoingCleared + amt);
      }
    } else if (c.status === 'bounced') {
      bouncedOrCancelled.push(c);
      bouncedAmount = roundBHD(bouncedAmount + amt);
      bSum.bouncedCount += 1;
    } else if (c.status === 'cancelled') {
      bouncedOrCancelled.push(c);
      cancelledCount += 1;
    }

    bankMap.set(bName, bSum);
  });

  return {
    periodLabel,
    cheques: [...scoped].sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
    upcomingPdcs: upcomingPdcs.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
    overdueCheques: overdueCheques.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
    clearedTransactions: clearedTransactions.sort((a, b) => (b.clearedDate || b.dueDate || '').localeCompare(a.clearedDate || a.dueDate || '')),
    bouncedOrCancelled,
    bankSummaries: Array.from(bankMap.values()),
    totals: {
      totalCount: scoped.length,
      incomingPending,
      incomingCleared,
      outgoingPending,
      outgoingCleared,
      overdueAmount,
      upcomingAmount,
      bouncedAmount,
      cancelledCount,
    },
  };
}

// ============================================================================
// 5. ITEM-WISE PROFIT REPORT
// ============================================================================

export interface ItemWiseProfitInvoiceLine {
  saleId: string;
  invoiceNumber: string;
  date: string;
  customerName: string;
  qty: number;
  netSales: number;
  fifoCost: number;
  profit: number;
  isRefunded: boolean;
}

export interface ItemWiseProfitRow {
  productId: string;
  productName: string;
  sku: string;
  category: string;
  qtySold: number;
  returnedQty: number;
  netQtySold: number;
  grossSalesAmount: number;
  netSalesAmount: number;
  fifoCogs: number;
  grossProfit: number;
  marginPct: number;
  invoiceLines: ItemWiseProfitInvoiceLine[];
}

export interface ItemWiseProfitReportResult {
  periodLabel: string;
  items: ItemWiseProfitRow[];
  totals: {
    totalProducts: number;
    totalQtySold: number;
    totalReturnedQty: number;
    netQtySold: number;
    netSalesAmount: number;
    totalFifoCogs: number;
    totalGrossProfit: number;
    overallMarginPct: number;
  };
}

export function computeItemWiseProfitReport(params: {
  sales: Sale[];
  products: Product[];
  shopId?: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
  dateBasis?: DateBasisMode;
}): ItemWiseProfitReportResult {
  const { sales = [], products = [], shopId = 'branch_1', startDate, endDate, periodLabel, dateBasis = 'sale_date' } = params;

  const prodLookup = new Map<string, Product>();
  products.forEach((p) => prodLookup.set(p.id, p));

  const map = new Map<string, ItemWiseProfitRow>();

  sales.filter((s) => belongsToShopScope(s.shopId, shopId)).forEach((sale) => {
    const sDate = getSaleAccountingDate(sale, dateBasis);
    if (!isDateWithinRange(sDate, startDate, endDate)) return;

    const isRefunded = sale.status === 'refunded';
    const saleEffectiveRev = getSaleEffectiveRevenue(sale);
    const saleItems = sale.items || [];
    const rawLineSum = saleItems.reduce((sum, it) => sum + (Number(it.total) || 0), 0);

    saleItems.forEach((it) => {
      const qty = Math.max(0, Number(it.quantity) || 0);
      if (qty === 0) return;
      const prod = it.productId ? prodLookup.get(it.productId) : undefined;
      const key = it.productId || it.productName.toLowerCase().trim();
      const existing = map.get(key) || {
        productId: it.productId || key,
        productName: it.productName || prod?.name || 'Unnamed Item',
        sku: it.sku || prod?.sku || '-',
        category: String(it.category || prod?.category || 'General'),
        qtySold: 0,
        returnedQty: 0,
        netQtySold: 0,
        grossSalesAmount: 0,
        netSalesAmount: 0,
        fifoCogs: 0,
        grossProfit: 0,
        marginPct: 0,
        invoiceLines: [],
      };

      // Allocate net revenue proportionally across lines so invoice-level discounts, VAT & card fees reconcile accurately
      const lineShare = rawLineSum > 0 ? (Number(it.total) || 0) / rawLineSum : saleItems.length > 0 ? 1 / saleItems.length : 1;
      const lineNetRev = roundBHD(saleEffectiveRev * lineShare);
      const batchCost =
        Array.isArray(it.batchAllocations) && it.batchAllocations.length > 0
          ? roundBHD(it.batchAllocations.reduce((s, b) => s + Number(b.quantity || 0) * Number(b.unitCost || 0), 0))
          : typeof it.totalCost === 'number' && !isNaN(it.totalCost)
          ? roundBHD(it.totalCost)
          : roundBHD((Number(it.unitCost ?? it.purchasePrice ?? prod?.costPrice ?? 0)) * qty);

      if (isRefunded) {
        existing.returnedQty += qty;
        existing.invoiceLines.push({
          saleId: sale.id,
          invoiceNumber: sale.invoiceNumber,
          date: sDate,
          customerName: sale.customerName,
          qty,
          netSales: 0,
          fifoCost: 0,
          profit: 0,
          isRefunded: true,
        });
      } else {
        existing.qtySold += qty;
        existing.netQtySold += qty;
        existing.grossSalesAmount = roundBHD(existing.grossSalesAmount + (Number(it.total) || 0));
        existing.netSalesAmount = roundBHD(existing.netSalesAmount + lineNetRev);
        existing.fifoCogs = roundBHD(existing.fifoCogs + batchCost);
        existing.grossProfit = roundBHD(existing.netSalesAmount - existing.fifoCogs);
        existing.invoiceLines.push({
          saleId: sale.id,
          invoiceNumber: sale.invoiceNumber,
          date: sDate,
          customerName: sale.customerName,
          qty,
          netSales: lineNetRev,
          fifoCost: batchCost,
          profit: roundBHD(lineNetRev - batchCost),
          isRefunded: false,
        });
      }

      map.set(key, existing);
    });
  });

  const items = Array.from(map.values())
    .map((r) => ({
      ...r,
      marginPct: r.netSalesAmount > 0 ? Number(((r.grossProfit / r.netSalesAmount) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.grossProfit - a.grossProfit);

  const totals = items.reduce(
    (acc, r) => ({
      totalProducts: acc.totalProducts + 1,
      totalQtySold: acc.totalQtySold + r.qtySold,
      totalReturnedQty: acc.totalReturnedQty + r.returnedQty,
      netQtySold: acc.netQtySold + r.netQtySold,
      netSalesAmount: roundBHD(acc.netSalesAmount + r.netSalesAmount),
      totalFifoCogs: roundBHD(acc.totalFifoCogs + r.fifoCogs),
      totalGrossProfit: roundBHD(acc.totalGrossProfit + r.grossProfit),
      overallMarginPct: 0,
    }),
    {
      totalProducts: 0,
      totalQtySold: 0,
      totalReturnedQty: 0,
      netQtySold: 0,
      netSalesAmount: 0,
      totalFifoCogs: 0,
      totalGrossProfit: 0,
      overallMarginPct: 0,
    }
  );
  totals.overallMarginPct =
    totals.netSalesAmount > 0 ? Number(((totals.totalGrossProfit / totals.netSalesAmount) * 100).toFixed(2)) : 0;

  return { periodLabel, items, totals };
}

// ============================================================================
// 6. STOCK MOVEMENT REPORT
// ============================================================================

export interface StockMovementSummaryRow {
  productId: string;
  productName: string;
  sku: string;
  category: string;
  openingStock: number;
  purchasesIn: number;
  salesOut: number;
  purchaseReturns: number;
  salesReturns: number;
  positiveAdjustments: number;
  negativeAdjustments: number;
  closingStock: number;
  movementCount: number;
}

export interface StockMovementReportResult {
  periodLabel: string;
  productRows: StockMovementSummaryRow[];
  movements: StockMovement[];
  consignmentMovements: ConsignmentBatch[];
  totals: {
    openingStock: number;
    purchasesIn: number;
    salesOut: number;
    purchaseReturns: number;
    salesReturns: number;
    positiveAdjustments: number;
    negativeAdjustments: number;
    closingStock: number;
    consignmentUnitsReceived: number;
    consignmentUnitsSold: number;
  };
}

export function computeStockMovementReport(params: {
  products: Product[];
  stockMovements: StockMovement[];
  consignmentBatches?: ConsignmentBatch[];
  shopId?: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
}): StockMovementReportResult {
  const { products = [], stockMovements = [], consignmentBatches = [], shopId = 'branch_1', startDate, endDate, periodLabel } = params;

  const scopedProducts = products.filter((p) => belongsToShopScope(p.shopId, shopId));
  const scopedMovements = stockMovements.filter((m) => belongsToShopScope(m.shopId, shopId));
  const scopedConsignment = consignmentBatches.filter((b) => belongsToShopScope(b.shopId, shopId));

  const rowMap = new Map<string, StockMovementSummaryRow>();
  scopedProducts.forEach((p) => {
    rowMap.set(p.id, {
      productId: p.id,
      productName: p.name,
      sku: p.sku || p.code || '-',
      category: String(p.category || 'General'),
      openingStock: Number(p.stock || 0),
      purchasesIn: 0,
      salesOut: 0,
      purchaseReturns: 0,
      salesReturns: 0,
      positiveAdjustments: 0,
      negativeAdjustments: 0,
      closingStock: Number(p.stock || 0),
      movementCount: 0,
    });
  });

  // Back-calculate Opening Stock (as of startDate) and Closing Stock (as of endDate) from current live stock using movement deltas
  const periodMovements: StockMovement[] = [];
  scopedMovements.forEach((m) => {
    const mDate = extractDateOnly(m.createdAt);
    if (!mDate) return;
    let row = rowMap.get(m.productId);
    if (!row) {
      row = {
        productId: m.productId,
        productName: m.productName,
        sku: m.sku || '-',
        category: 'General',
        openingStock: 0,
        purchasesIn: 0,
        salesOut: 0,
        purchaseReturns: 0,
        salesReturns: 0,
        positiveAdjustments: 0,
        negativeAdjustments: 0,
        closingStock: 0,
        movementCount: 0,
      };
      rowMap.set(m.productId, row);
    }

    const qty = Number(m.quantity) || 0;

    // Reverse any movement AFTER endDate to reconstruct Closing Stock as of endDate
    if (endDate && mDate > endDate) {
      row.closingStock -= qty;
      row.openingStock -= qty;
      return;
    }

    // Reverse movements from startDate..endDate when computing openingStock prior to startDate
    if (startDate && mDate >= startDate) {
      row.openingStock -= qty;
    } else if (startDate && mDate < startDate) {
      return; // Strictly before period: already reflected in both openingStock and closingStock
    }

    periodMovements.push(m);
    row.movementCount += 1;

    const absQty = Math.abs(qty);
    if (m.movementType === 'purchase' || m.movementType === 'purchase_in') {
      row.purchasesIn += absQty;
    } else if (m.movementType === 'sale' || m.movementType === 'sale_out') {
      row.salesOut += absQty;
    } else if (m.movementType === 'purchase_return') {
      row.purchaseReturns += absQty;
    } else if (m.movementType === 'sale_refund' || m.movementType === 'return_in' || m.movementType === 'warranty_return_restock') {
      row.salesReturns += absQty;
    } else if (qty >= 0) {
      row.positiveAdjustments += absQty;
    } else {
      row.negativeAdjustments += absQty;
    }
  });

  // For 'all' time when startDate is blank, reconstruct openingStock cleanly
  if (!startDate) {
    rowMap.forEach((row) => {
      const periodDelta =
        row.purchasesIn + row.salesReturns + row.positiveAdjustments - row.salesOut - row.purchaseReturns - row.negativeAdjustments;
      row.openingStock = Math.max(0, row.closingStock - periodDelta);
    });
  }

  const productRows = Array.from(rowMap.values())
    .filter((r) => r.movementCount > 0 || r.openingStock !== 0 || r.closingStock !== 0)
    .sort((a, b) => b.movementCount - a.movementCount || a.productName.localeCompare(b.productName));

  const totals = productRows.reduce(
    (acc, r) => ({
      openingStock: acc.openingStock + r.openingStock,
      purchasesIn: acc.purchasesIn + r.purchasesIn,
      salesOut: acc.salesOut + r.salesOut,
      purchaseReturns: acc.purchaseReturns + r.purchaseReturns,
      salesReturns: acc.salesReturns + r.salesReturns,
      positiveAdjustments: acc.positiveAdjustments + r.positiveAdjustments,
      negativeAdjustments: acc.negativeAdjustments + r.negativeAdjustments,
      closingStock: acc.closingStock + r.closingStock,
      consignmentUnitsReceived: 0,
      consignmentUnitsSold: 0,
    }),
    {
      openingStock: 0,
      purchasesIn: 0,
      salesOut: 0,
      purchaseReturns: 0,
      salesReturns: 0,
      positiveAdjustments: 0,
      negativeAdjustments: 0,
      closingStock: 0,
      consignmentUnitsReceived: 0,
      consignmentUnitsSold: 0,
    }
  );

  const periodConsignment = scopedConsignment.filter((b) => isDateWithinRange(b.receivedDate || b.createdAt, startDate, endDate));
  totals.consignmentUnitsReceived = periodConsignment.reduce((s, b) => s + Number(b.initialQuantity || 0), 0);
  totals.consignmentUnitsSold = periodConsignment.reduce((s, b) => s + Math.max(0, Number(b.initialQuantity || 0) - Number(b.remainingQuantity || 0)), 0);

  return {
    periodLabel,
    productRows,
    movements: [...periodMovements].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    consignmentMovements: periodConsignment,
    totals,
  };
}

// ============================================================================
// 7. INVENTORY VALUATION AS-OF-DATE REPORT (FIFO LAYERS + CONSIGNMENT SEPARATED)
// ============================================================================

export interface ValuationBatchLayer {
  batchId: string;
  receivedDate: string;
  referenceNumber?: string;
  remainingQty: number;
  unitCost: number;
  layerCostValue: number;
}

export interface InventoryValuationItemRow {
  productId: string;
  productName: string;
  sku: string;
  category: string;
  qtyOnHandAsOfDate: number;
  weightedAvgCost: number;
  fifoCostValue: number;
  sellingPrice: number;
  retailValue: number;
  potentialProfit: number;
  layers: ValuationBatchLayer[];
}

export interface ConsignmentValuationRow {
  batchId: string;
  supplierName: string;
  productName: string;
  receivedDate: string;
  remainingQtyAsOfDate: number;
  unitCostExclVat: number;
  totalCostValue: number;
  sellingPrice: number;
  retailValue: number;
}

export interface InventoryValuationReportResult {
  asOfDate: string;
  shopOwnedItems: InventoryValuationItemRow[];
  consignmentItems: ConsignmentValuationRow[];
  totals: {
    shopOwnedUnits: number;
    shopOwnedCostValue: number;
    shopOwnedRetailValue: number;
    shopOwnedUnrealizedProfit: number;
    consignmentUnits: number;
    consignmentCostValue: number;
    consignmentRetailValue: number;
  };
}

export function computeInventoryValuationAsOfDate(params: {
  products: Product[];
  stockMovements: StockMovement[];
  consignmentBatches?: ConsignmentBatch[];
  consignmentSales?: ConsignmentSaleLink[];
  shopId?: string;
  asOfDate: string;
}): InventoryValuationReportResult {
  const { products = [], stockMovements = [], consignmentBatches = [], consignmentSales = [], shopId = 'branch_1', asOfDate } = params;
  const targetDate = extractDateOnly(asOfDate) || new Date().toISOString().slice(0, 10);

  const scopedProducts = products.filter((p) => belongsToShopScope(p.shopId, shopId));
  const futureMovementsByProduct = new Map<string, StockMovement[]>();

  stockMovements
    .filter((m) => belongsToShopScope(m.shopId, shopId))
    .forEach((m) => {
      const mDate = extractDateOnly(m.createdAt);
      if (mDate && mDate > targetDate) {
        const list = futureMovementsByProduct.get(m.productId) || [];
        list.push(m);
        futureMovementsByProduct.set(m.productId, list);
      }
    });

  const shopOwnedItems: InventoryValuationItemRow[] = [];

  scopedProducts.forEach((p) => {
    // Clone current batches
    let workingBatches: Array<{ id: string; receivedAt: string; referenceNumber?: string; remainingQty: number; unitCost: number }> =
      Array.isArray(p.stockBatches) && p.stockBatches.length > 0
        ? p.stockBatches.map((b) => ({
            id: b.id,
            receivedAt: extractDateOnly(b.receivedAt || p.createdAt) || targetDate,
            referenceNumber: b.referenceNumber,
            remainingQty: Number(b.remainingQuantity ?? 0),
            unitCost: Number(b.unitCost ?? p.costPrice ?? 0),
          }))
        : (p.stock || 0) > 0
        ? [
            {
              id: `legacy_${p.id}`,
              receivedAt: extractDateOnly(p.createdAt) || targetDate,
              referenceNumber: 'STOCK',
              remainingQty: Number(p.stock || 0),
              unitCost: Number(p.costPrice ?? p.purchasePrice ?? 0),
            },
          ]
        : [];

    let qtyAsOfDate = Number(p.stock || 0);
    const futureMovs = (futureMovementsByProduct.get(p.id) || []).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );

    // Reverse every movement after targetDate
    futureMovs.forEach((m) => {
      const delta = Number(m.quantity) || 0;
      qtyAsOfDate -= delta;

      if (delta < 0) {
        // Future sale/reduction consumed stock AFTER targetDate -> restore those units back to FIFO valuation
        const qtyToRestore = Math.abs(delta);
        if (Array.isArray(m.batchAllocations) && m.batchAllocations.length > 0) {
          m.batchAllocations.forEach((alloc) => {
            const match = workingBatches.find((b) => b.id === alloc.batchId);
            if (match) {
              match.remainingQty += Number(alloc.quantity) || 0;
            } else {
              workingBatches.push({
                id: alloc.batchId || `restored_${m.id}`,
                receivedAt: extractDateOnly(m.createdAt) || targetDate,
                referenceNumber: m.referenceNumber,
                remainingQty: Number(alloc.quantity) || 0,
                unitCost: Number(alloc.unitCost ?? m.unitCost ?? p.costPrice ?? 0),
              });
            }
          });
        } else {
          workingBatches.unshift({
            id: `restored_${m.id}`,
            receivedAt: extractDateOnly(m.createdAt) || targetDate,
            referenceNumber: m.referenceNumber,
            remainingQty: qtyToRestore,
            unitCost: Number(m.unitCost ?? p.costPrice ?? 0),
          });
        }
      } else if (delta > 0) {
        // Future purchase/addition added stock AFTER targetDate -> remove those units from newest layers
        let remainingToRemove = delta;
        for (let i = workingBatches.length - 1; i >= 0 && remainingToRemove > 0; i--) {
          const take = Math.min(workingBatches[i].remainingQty, remainingToRemove);
          workingBatches[i].remainingQty -= take;
          remainingToRemove -= take;
        }
      }
    });

    qtyAsOfDate = Math.max(0, Number(qtyAsOfDate.toFixed(3)));
    const activeLayers: ValuationBatchLayer[] = workingBatches
      .filter((b) => b.remainingQty > 0.0001 && b.receivedAt <= targetDate)
      .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
      .map((b) => ({
        batchId: b.id,
        receivedDate: b.receivedAt,
        referenceNumber: b.referenceNumber,
        remainingQty: Number(b.remainingQty.toFixed(3)),
        unitCost: roundBHD(b.unitCost),
        layerCostValue: roundBHD(b.remainingQty * b.unitCost),
      }));

    // Reconcile layer total with reconstructed qtyAsOfDate cleanly if legacy batches had gaps
    const layerQtySum = activeLayers.reduce((s, l) => s + l.remainingQty, 0);
    if (qtyAsOfDate > 0 && Math.abs(layerQtySum - qtyAsOfDate) > 0.001) {
      if (layerQtySum === 0) {
        const fallbackUnitCost = roundBHD(p.costPrice ?? p.purchasePrice ?? 0);
        activeLayers.push({
          batchId: `val_${p.id}`,
          receivedDate: targetDate,
          referenceNumber: 'VALUATION',
          remainingQty: qtyAsOfDate,
          unitCost: fallbackUnitCost,
          layerCostValue: roundBHD(qtyAsOfDate * fallbackUnitCost),
        });
      }
    }

    if (qtyAsOfDate <= 0 && activeLayers.length === 0) return;

    const finalQty = layerQtySum > 0 ? layerQtySum : qtyAsOfDate;
    const fifoCostValue = roundBHD(activeLayers.reduce((s, l) => s + l.layerCostValue, 0));
    const weightedAvgCost = finalQty > 0 ? roundBHD(fifoCostValue / finalQty) : roundBHD(p.costPrice ?? 0);
    const sellingPrice = roundBHD(p.sellingPrice || 0);
    const retailValue = roundBHD(finalQty * sellingPrice);

    shopOwnedItems.push({
      productId: p.id,
      productName: p.name,
      sku: p.sku || p.code || '-',
      category: String(p.category || 'General'),
      qtyOnHandAsOfDate: Number(finalQty.toFixed(3)),
      weightedAvgCost,
      fifoCostValue,
      sellingPrice,
      retailValue,
      potentialProfit: roundBHD(retailValue - fifoCostValue),
      layers: activeLayers,
    });
  });

  // Consignment Stock Valuation as of targetDate (strictly separated)
  const futureConsignmentSoldByStock = new Map<string, number>();
  consignmentSales
    .filter((cs) => belongsToShopScope(cs.shopId, shopId))
    .forEach((cs) => {
      const d = extractDateOnly(cs.date || cs.createdAt);
      if (d && d > targetDate) {
        futureConsignmentSoldByStock.set(
          cs.consignmentStockId,
          (futureConsignmentSoldByStock.get(cs.consignmentStockId) || 0) + Number(cs.quantity || 0)
        );
      }
    });

  const consignmentItems: ConsignmentValuationRow[] = [];
  consignmentBatches
    .filter((b) => belongsToShopScope(b.shopId, shopId))
    .forEach((b) => {
      const recDate = extractDateOnly(b.receivedDate || b.createdAt);
      if (recDate && recDate > targetDate) return;
      const baseRem = Number(b.remainingQuantity ?? 0);
      const restoredFuture = futureConsignmentSoldByStock.get(b.consignmentStockId || b.id) || 0;
      const remAsOf = Math.min(Number(b.initialQuantity || 0), Math.max(0, baseRem + restoredFuture));
      if (remAsOf <= 0) return;
      const unitCost = roundBHD(b.unitCostExclVat ?? 0);
      const sellPrice = roundBHD(b.sellingPrice || 0);
      consignmentItems.push({
        batchId: b.id,
        supplierName: b.supplierName,
        productName: b.productName,
        receivedDate: recDate || targetDate,
        remainingQtyAsOfDate: remAsOf,
        unitCostExclVat: unitCost,
        totalCostValue: roundBHD(remAsOf * unitCost),
        sellingPrice: sellPrice,
        retailValue: roundBHD(remAsOf * sellPrice),
      });
    });

  const totals = {
    shopOwnedUnits: Number(shopOwnedItems.reduce((s, r) => s + r.qtyOnHandAsOfDate, 0).toFixed(3)),
    shopOwnedCostValue: roundBHD(shopOwnedItems.reduce((s, r) => s + r.fifoCostValue, 0)),
    shopOwnedRetailValue: roundBHD(shopOwnedItems.reduce((s, r) => s + r.retailValue, 0)),
    shopOwnedUnrealizedProfit: roundBHD(shopOwnedItems.reduce((s, r) => s + r.potentialProfit, 0)),
    consignmentUnits: Number(consignmentItems.reduce((s, r) => s + r.remainingQtyAsOfDate, 0).toFixed(3)),
    consignmentCostValue: roundBHD(consignmentItems.reduce((s, r) => s + r.totalCostValue, 0)),
    consignmentRetailValue: roundBHD(consignmentItems.reduce((s, r) => s + r.retailValue, 0)),
  };

  return {
    asOfDate: targetDate,
    shopOwnedItems: shopOwnedItems.sort((a, b) => b.fifoCostValue - a.fifoCostValue),
    consignmentItems,
    totals,
  };
}

// ============================================================================
// 8. DISCOUNT REPORT
// ============================================================================

export interface DiscountInvoiceRow {
  saleId: string;
  invoiceNumber: string;
  date: string;
  customerName: string;
  employeeName: string;
  grossSubtotal: number;
  invoiceDiscountAmount: number;
  invoiceDiscountType: 'fixed' | 'percent';
  itemDiscountTotal: number;
  totalDiscount: number;
  netTotal: number;
}

export interface DiscountEmployeeSummary {
  employeeName: string;
  discountedInvoices: number;
  totalDiscountGiven: number;
  totalSalesNet: number;
}

export interface DiscountReportResult {
  periodLabel: string;
  rows: DiscountInvoiceRow[];
  employeeSummaries: DiscountEmployeeSummary[];
  totals: {
    discountedInvoicesCount: number;
    invoiceDiscountTotal: number;
    itemDiscountTotal: number;
    totalDiscountGiven: number;
    fixedDiscountTotal: number;
    percentDiscountTotal: number;
    previousPeriodDiscountTotal: number;
    discountVarianceAmount: number;
    discountVariancePct: number;
  };
}

export function computeDiscountReport(params: {
  sales: Sale[];
  shopId?: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
}): DiscountReportResult {
  const { sales = [], shopId = 'branch_1', startDate, endDate, periodLabel } = params;

  const extractDiscountsForSale = (sale: Sale) => {
    const invDisc = Math.max(0, Number(sale.discount || 0));
    const itemDisc = roundBHD((sale.items || []).reduce((s, it) => s + Math.max(0, Number(it.discount || 0)), 0));
    return { invDisc: roundBHD(invDisc), itemDisc, total: roundBHD(invDisc + itemDisc) };
  };

  const rows: DiscountInvoiceRow[] = [];
  const empMap = new Map<string, DiscountEmployeeSummary>();
  let invoiceDiscountTotal = 0;
  let itemDiscountTotal = 0;
  let fixedDiscountTotal = 0;
  let percentDiscountTotal = 0;

  sales
    .filter((s) => s.status !== 'refunded' && belongsToShopScope(s.shopId, shopId))
    .forEach((sale) => {
      const sDate = extractDateOnly(sale.date || sale.createdAt);
      if (!isDateWithinRange(sDate, startDate, endDate)) return;

      const d = extractDiscountsForSale(sale);
      if (d.total <= 0) return;

      invoiceDiscountTotal = roundBHD(invoiceDiscountTotal + d.invDisc);
      itemDiscountTotal = roundBHD(itemDiscountTotal + d.itemDisc);
      if (d.invDisc > 0) {
        if (sale.discountType === 'percent') percentDiscountTotal = roundBHD(percentDiscountTotal + d.invDisc);
        else fixedDiscountTotal = roundBHD(fixedDiscountTotal + d.invDisc);
      }
      (sale.items || []).forEach((it) => {
        const ld = Math.max(0, Number(it.discount || 0));
        if (ld > 0) {
          if (it.discountType === 'percent') percentDiscountTotal = roundBHD(percentDiscountTotal + ld);
          else fixedDiscountTotal = roundBHD(fixedDiscountTotal + ld);
        }
      });

      const empName = sale.assignedStaffName || sale.salesmanName || sale.cashierName || 'Unassigned';
      const empCur = empMap.get(empName) || {
        employeeName: empName,
        discountedInvoices: 0,
        totalDiscountGiven: 0,
        totalSalesNet: 0,
      };
      empCur.discountedInvoices += 1;
      empCur.totalDiscountGiven = roundBHD(empCur.totalDiscountGiven + d.total);
      empCur.totalSalesNet = roundBHD(empCur.totalSalesNet + (sale.grandTotal || 0));
      empMap.set(empName, empCur);

      rows.push({
        saleId: sale.id,
        invoiceNumber: sale.invoiceNumber,
        date: sDate,
        customerName: sale.customerName,
        employeeName: empName,
        grossSubtotal: roundBHD((sale.subtotal || 0) + d.itemDisc),
        invoiceDiscountAmount: d.invDisc,
        invoiceDiscountType: sale.discountType || 'fixed',
        itemDiscountTotal: d.itemDisc,
        totalDiscount: d.total,
        netTotal: roundBHD(sale.grandTotal || 0),
      });
    });

  // Previous period comparison
  let previousPeriodDiscountTotal = 0;
  if (startDate && endDate) {
    const sMs = new Date(`${startDate}T00:00:00Z`).getTime();
    const eMs = new Date(`${endDate}T00:00:00Z`).getTime();
    const spanDays = Math.max(1, Math.round((eMs - sMs) / 86400000) + 1);
    const prevEnd = new Date(sMs - 86400000).toISOString().slice(0, 10);
    const prevStart = new Date(sMs - spanDays * 86400000).toISOString().slice(0, 10);

    sales
      .filter((s) => s.status !== 'refunded' && belongsToShopScope(s.shopId, shopId))
      .forEach((sale) => {
        const sDate = extractDateOnly(sale.date || sale.createdAt);
        if (!isDateWithinRange(sDate, prevStart, prevEnd)) return;
        previousPeriodDiscountTotal = roundBHD(previousPeriodDiscountTotal + extractDiscountsForSale(sale).total);
      });
  }

  const totalDiscountGiven = roundBHD(invoiceDiscountTotal + itemDiscountTotal);
  const discountVarianceAmount = roundBHD(totalDiscountGiven - previousPeriodDiscountTotal);
  const discountVariancePct =
    previousPeriodDiscountTotal > 0
      ? Number(((discountVarianceAmount / previousPeriodDiscountTotal) * 100).toFixed(2))
      : 0;

  return {
    periodLabel,
    rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
    employeeSummaries: Array.from(empMap.values()).sort((a, b) => b.totalDiscountGiven - a.totalDiscountGiven),
    totals: {
      discountedInvoicesCount: rows.length,
      invoiceDiscountTotal,
      itemDiscountTotal,
      totalDiscountGiven,
      fixedDiscountTotal,
      percentDiscountTotal,
      previousPeriodDiscountTotal,
      discountVarianceAmount,
      discountVariancePct,
    },
  };
}

// ============================================================================
// 9. TAX & EXPENSE SUMMARY
// ============================================================================

export interface ExpenseCategorySummaryRow {
  category: string;
  count: number;
  grossAmount: number;
  vatAmount: number;
  recoverableVatAmount: number;
  netExclVat: number;
}

export interface TaxAndExpenseSummaryResult {
  periodLabel: string;
  categories: ExpenseCategorySummaryRow[];
  expenses: Expense[];
  totals: {
    totalExpensesGross: number;
    totalVatOnExpenses: number;
    recoverableVatOnExpenses: number;
    totalExpensesExclVat: number;
    periodGrossProfit: number;
    netProfitAfterExpenses: number;
  };
}

export function computeTaxAndExpenseSummary(params: {
  expenses: Expense[];
  sales: Sale[];
  shopId?: string;
  startDate: string;
  endDate: string;
  periodLabel: string;
}): TaxAndExpenseSummaryResult {
  const { expenses = [], sales = [], shopId = 'branch_1', startDate, endDate, periodLabel } = params;

  const periodExpenses = expenses
    .filter((e) => belongsToShopScope(e.shopId, shopId) && isDateWithinRange(e.date || e.createdAt, startDate, endDate))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const catMap = new Map<string, ExpenseCategorySummaryRow>();
  let totalExpensesGross = 0;
  let totalVatOnExpenses = 0;
  let recoverableVatOnExpenses = 0;

  periodExpenses.forEach((e) => {
    const gross = roundBHD(e.amount || 0);
    const vat = e.vatApplicable && (e.vatAmount || 0) > 0 ? roundBHD(e.vatAmount!) : 0;
    const recVat = vat > 0 && e.isRecoverableVat !== false ? vat : 0;
    const netExcl = roundBHD(Math.max(0, gross - vat));

    totalExpensesGross = roundBHD(totalExpensesGross + gross);
    totalVatOnExpenses = roundBHD(totalVatOnExpenses + vat);
    recoverableVatOnExpenses = roundBHD(recoverableVatOnExpenses + recVat);

    const cat = e.category || 'other';
    const cur = catMap.get(cat) || {
      category: cat,
      count: 0,
      grossAmount: 0,
      vatAmount: 0,
      recoverableVatAmount: 0,
      netExclVat: 0,
    };
    cur.count += 1;
    cur.grossAmount = roundBHD(cur.grossAmount + gross);
    cur.vatAmount = roundBHD(cur.vatAmount + vat);
    cur.recoverableVatAmount = roundBHD(cur.recoverableVatAmount + recVat);
    cur.netExclVat = roundBHD(cur.netExclVat + netExcl);
    catMap.set(cat, cur);
  });

  const totalExpensesExclVat = roundBHD(Math.max(0, totalExpensesGross - totalVatOnExpenses));

  const periodGrossProfit = roundBHD(
    sales
      .filter((s) => s.status !== 'refunded' && belongsToShopScope(s.shopId, shopId) && isDateWithinRange(s.date || s.createdAt, startDate, endDate))
      .reduce((sum, s) => sum + getSaleGrossProfit(s), 0)
  );

  // Operating profit deducts net operating expenses (excluding recoverable VAT if claimed as tax credit)
  const effectiveOperatingExpense = roundBHD(totalExpensesGross - recoverableVatOnExpenses);
  const netProfitAfterExpenses = roundBHD(periodGrossProfit - effectiveOperatingExpense);

  return {
    periodLabel,
    categories: Array.from(catMap.values()).sort((a, b) => b.grossAmount - a.grossAmount),
    expenses: periodExpenses,
    totals: {
      totalExpensesGross,
      totalVatOnExpenses,
      recoverableVatOnExpenses,
      totalExpensesExclVat,
      periodGrossProfit,
      netProfitAfterExpenses,
    },
  };
}

// ============================================================================
// 10. BALANCE SHEET (AS OF SELECTED DATE — STRICT ACCOUNTING INTEGRITY)
// ============================================================================

export interface BalanceSheetLineItem {
  id: string;
  section: 'asset' | 'liability' | 'equity';
  label: string;
  amount: number;
  source: 'Live Ledger' | 'FIFO Inventory Engine' | 'Manual Configuration';
  isConfigured: boolean;
  drilldownDetails: Array<{ label: string; reference?: string; amount: number; notes?: string }>;
}

export interface BalanceSheetResult {
  asOfDate: string;
  assets: BalanceSheetLineItem[];
  liabilities: BalanceSheetLineItem[];
  equity: BalanceSheetLineItem[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  balanceDifference: number; // totalAssets - totalLiabilitiesAndEquity (NEVER faked!)
  isBalanced: boolean;
  missingConfigurations: string[];
  accumulatedNetProfitBreakdown: {
    netSalesRevenueExclVat: number;
    fifoCogs: number;
    grossProfit: number;
    operatingExpenses: number;
    staffPayrollPayouts: number;
    accumulatedNetProfit: number;
  };
}

export function computeBalanceSheetAsOfDate(params: {
  sales: Sale[];
  purchases: PurchaseOrder[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  expenses: Expense[];
  payments: PaymentTransaction[];
  repairs: RepairTicket[];
  salesmen: Salesman[];
  cashHandovers?: CashHandover[];
  bankAccounts: BankAccount[];
  cheques: ChequeRecord[];
  stockMovements: StockMovement[];
  customerAdvances?: CustomerAdvanceTransaction[];
  supplierAdvances?: SupplierAdvanceTransaction[];
  businessPayments?: BusinessPaymentTransaction[];
  staffCommissionPayments?: StaffCommissionPayment[];
  consignmentBatches?: ConsignmentBatch[];
  consignmentSales?: ConsignmentSaleLink[];
  settings: Partial<StoreSettings>;
  shopId?: string;
  asOfDate: string;
}): BalanceSheetResult {
  const {
    sales = [],
    purchases = [],
    products = [],
    customers = [],
    suppliers = [],
    expenses = [],
    payments = [],
    repairs = [],
    salesmen = [],
    cashHandovers = [],
    bankAccounts = [],
    cheques = [],
    stockMovements = [],
    customerAdvances = [],
    supplierAdvances = [],
    businessPayments = [],
    staffCommissionPayments = [],
    consignmentBatches = [],
    consignmentSales = [],
    settings,
    shopId = 'branch_1',
    asOfDate,
  } = params;

  const targetDate = extractDateOnly(asOfDate) || new Date().toISOString().slice(0, 10);
  const cfg: BalanceSheetConfig = settings?.balanceSheetConfig || {};
  const missingConfigurations: string[] = [];

  // 1. Cash in Hand (Main Shop Till as of targetDate)
  const cashFlowUpToDate = computeCashFlowReport({
    sales,
    purchases,
    expenses,
    payments,
    repairs,
    salesmen,
    cashHandovers,
    customerAdvances,
    supplierAdvances,
    businessPayments,
    staffCommissionPayments,
    settings,
    shopId,
    startDate: '',
    endDate: targetDate,
    periodLabel: `Up to ${targetDate}`,
  });
  const mainShopCash = cashFlowUpToDate.closingCashBalance;

  // 2. Field Agent Hand Cash up to targetDate
  const handoverByAgent = new Map<string, number>();
  const seenH = new Set<string>();
  const recordH = (id: string, smId: string, amt: number, dt?: string) => {
    if (!id || seenH.has(id)) return;
    seenH.add(id);
    const d = extractDateOnly(dt);
    if (!d || d <= targetDate) {
      handoverByAgent.set(smId, roundBHD((handoverByAgent.get(smId) || 0) + amt));
    }
  };
  salesmen.filter((sm) => belongsToShopScope(sm.shopId, shopId)).forEach((sm) => {
    (sm.handovers || []).forEach((h) => recordH(h.id, sm.id, h.amount, h.date || h.createdAt));
  });
  cashHandovers.filter((h) => belongsToShopScope(h.shopId, shopId)).forEach((h) => {
    recordH(h.id, h.salesmanId, h.amount, h.date || h.createdAt);
  });

  const agentDrilldown: BalanceSheetLineItem['drilldownDetails'] = [];
  let fieldAgentHandCash = 0;
  salesmen
    .filter((sm) => !sm.isDeleted && !sm.dualRoleDisabled && belongsToShopScope(sm.shopId, shopId))
    .forEach((sm) => {
      const cashCollected = sales
        .filter(
          (s) =>
            s.status !== 'refunded' &&
            belongsToShopScope(s.shopId, shopId) &&
            (s.salesmanId === sm.id || s.assignedStaffId === sm.id) &&
            isDateWithinRange(s.date || s.createdAt, '', targetDate)
        )
        .reduce((sum, s) => {
          if (s.paymentMethod === 'cash') return sum + (s.paidAmount || s.grandTotal || 0);
          if (s.paymentMethod === 'partial' && (s.paidAmount || 0) > 0) return sum + (s.paidAmount || 0);
          if (s.paymentMethod === 'split' && (s.splitDetails?.cash || 0) > 0) return sum + (s.splitDetails?.cash || 0);
          return sum;
        }, 0);
      const handed = handoverByAgent.get(sm.id) || 0;
      const onHand = roundBHD(Math.max(0, (sm.openingBalance || 0) + cashCollected - handed));
      fieldAgentHandCash = roundBHD(fieldAgentHandCash + onHand);
      if (onHand > 0) {
        agentDrilldown.push({
          label: sm.name,
          reference: `Opening ${roundBHD(sm.openingBalance || 0).toFixed(3)} + Cash ${roundBHD(cashCollected).toFixed(3)} - Handover ${roundBHD(handed).toFixed(3)}`,
          amount: onHand,
        });
      }
    });

  // 3. Bank Account Balances as of targetDate
  const bankReportAsOf = computeBankAccountReport({
    bankAccounts,
    sales,
    purchases,
    expenses,
    payments,
    repairs,
    cheques,
    customerAdvances,
    supplierAdvances,
    businessPayments,
    staffCommissionPayments,
    settings,
    shopId,
    startDate: '',
    endDate: targetDate,
    periodLabel: `As of ${targetDate}`,
  });

  const bankAssetLines: BalanceSheetLineItem[] = bankReportAsOf.accounts.map((acc) => ({
    id: `bs_bank_${acc.accountId}`,
    section: 'asset',
    label: acc.isUnassigned ? 'Bank — General / Unassigned Pool' : `Bank — ${acc.bankName} (${acc.accountName})`,
    amount: acc.closingBalance,
    source: 'Live Ledger',
    isConfigured: true,
    drilldownDetails: bankReportAsOf.transactions
      .filter((t) => t.bankAccountId === acc.accountId)
      .slice(0, 30)
      .map((t) => ({
        label: `${t.date} • ${t.type} (${t.direction === 'in' ? '+' : '-'})`,
        reference: t.reference,
        amount: t.direction === 'in' ? t.amount : -t.amount,
      })),
  }));

  // 4. Customer Outstanding Receivables as of targetDate
  // If targetDate >= today, use authoritative customer.dueBalance reconciled with unpaid invoices;
  // otherwise reconstruct as-of-date receivables from invoices & payments up to targetDate.
  const todayStr = new Date().toISOString().slice(0, 10);
  const custDrilldown: BalanceSheetLineItem['drilldownDetails'] = [];
  let customerReceivables = 0;

  if (targetDate >= todayStr) {
    customers
      .filter((c) => belongsToShopScope(c.shopId, shopId) && (c.dueBalance || 0) > 0.0001)
      .forEach((c) => {
        const due = roundBHD(c.dueBalance || 0);
        customerReceivables = roundBHD(customerReceivables + due);
        custDrilldown.push({ label: c.name, reference: c.phone, amount: due });
      });
  } else {
    const custDueMap = new Map<string, { name: string; due: number }>();
    sales
      .filter((s) => s.status !== 'refunded' && belongsToShopScope(s.shopId, shopId) && extractDateOnly(s.date || s.createdAt) <= targetDate)
      .forEach((s) => {
        const origDue = Math.max(0, roundBHD((s.grandTotal || 0) - (s.paidAmount || 0) - (s.dueAmount || 0) <= 0 ? (s.dueAmount || 0) : (s.grandTotal || 0) - (s.paidAmount || 0)));
        if (origDue > 0) {
          const k = s.customerId || s.customerName;
          const cur = custDueMap.get(k) || { name: s.customerName, due: 0 };
          cur.due = roundBHD(cur.due + origDue);
          custDueMap.set(k, cur);
        }
      });
    payments
      .filter((p) => belongsToShopScope(p.shopId, shopId) && p.type === 'customer_receipt' && p.referenceType === 'account_settlement' && extractDateOnly(p.date || p.createdAt) <= targetDate)
      .forEach((p) => {
        const k = p.partyId || p.partyName;
        const cur = custDueMap.get(k);
        if (cur) {
          cur.due = Math.max(0, roundBHD(cur.due - (p.amount || 0)));
        }
      });
    custDueMap.forEach((v) => {
      if (v.due > 0.0001) {
        customerReceivables = roundBHD(customerReceivables + v.due);
        custDrilldown.push({ label: v.name, amount: v.due });
      }
    });
  }

  // 5. Inventory Value (FIFO Cost as of targetDate)
  const valuationAsOf = computeInventoryValuationAsOfDate({
    products,
    stockMovements,
    consignmentBatches,
    consignmentSales,
    shopId,
    asOfDate: targetDate,
  });
  const inventoryCostValue = valuationAsOf.totals.shopOwnedCostValue;

  // 6. Supplier Outstanding Payables (as of targetDate)
  const suppDrilldown: BalanceSheetLineItem['drilldownDetails'] = [];
  let supplierPayables = 0;
  if (targetDate >= todayStr) {
    suppliers
      .filter((s) => belongsToShopScope(s.shopId, shopId) && (s.dueBalance || 0) > 0.0001)
      .forEach((s) => {
        const due = roundBHD(s.dueBalance || 0);
        supplierPayables = roundBHD(supplierPayables + due);
        suppDrilldown.push({ label: s.companyName || s.name || 'Supplier', reference: s.phone, amount: due });
      });
  } else {
    const suppDueMap = new Map<string, { name: string; due: number }>();
    purchases
      .filter((p) => belongsToShopScope(p.shopId, shopId) && extractDateOnly(p.date || p.createdAt) <= targetDate)
      .forEach((p) => {
        if ((p.dueAmount || 0) > 0) {
          const k = p.supplierId || p.supplierName;
          const cur = suppDueMap.get(k) || { name: p.supplierName, due: 0 };
          cur.due = roundBHD(cur.due + (p.dueAmount || 0));
          suppDueMap.set(k, cur);
        }
      });
    payments
      .filter((p) => belongsToShopScope(p.shopId, shopId) && p.type === 'supplier_payment' && extractDateOnly(p.date || p.createdAt) <= targetDate)
      .forEach((p) => {
        const k = p.partyId || p.partyName;
        const cur = suppDueMap.get(k);
        if (cur) cur.due = Math.max(0, roundBHD(cur.due - (p.amount || 0)));
      });
    suppDueMap.forEach((v) => {
      if (v.due > 0.0001) {
        supplierPayables = roundBHD(supplierPayables + v.due);
        suppDrilldown.push({ label: v.name, amount: v.due });
      }
    });
  }

  // 7. Customer Advances / Deposits Liability
  const advDrilldown: BalanceSheetLineItem['drilldownDetails'] = [];
  let customerAdvanceLiability = 0;
  customers
    .filter((c) => belongsToShopScope(c.shopId, shopId) && (c.advanceBalance || 0) > 0.0001)
    .forEach((c) => {
      const adv = roundBHD(c.advanceBalance || 0);
      customerAdvanceLiability = roundBHD(customerAdvanceLiability + adv);
      advDrilldown.push({ label: c.name, reference: c.phone, amount: adv });
    });

  // 8. Consignment Supplier Payable (Unsettled sold consignment payables up to targetDate)
  const consDrilldown: BalanceSheetLineItem['drilldownDetails'] = [];
  let consignmentPayable = 0;
  consignmentSales
    .filter((cs) => belongsToShopScope(cs.shopId, shopId) && !cs.isSettled && extractDateOnly(cs.date || cs.createdAt) <= targetDate)
    .forEach((cs) => {
      const totalLiab = Number(cs.soldPayableTotal ?? cs.soldCostTotal ?? 0);
      const settled = Number(cs.settledAmount || 0);
      const rem = Math.max(0, roundBHD(totalLiab - settled));
      if (rem > 0) {
        consignmentPayable = roundBHD(consignmentPayable + rem);
        consDrilldown.push({ label: `${cs.supplierName} — ${cs.productName}`, reference: cs.invoiceNumber, amount: rem });
      }
    });

  // 9. Accumulated Net Profit / (Loss) up to targetDate
  let netSalesRevenueExclVat = 0;
  let fifoCogs = 0;
  sales
    .filter((s) => s.status !== 'refunded' && belongsToShopScope(s.shopId, shopId) && extractDateOnly(s.date || s.createdAt) <= targetDate)
    .forEach((s) => {
      netSalesRevenueExclVat = roundBHD(netSalesRevenueExclVat + getSaleEffectiveRevenue(s));
      fifoCogs = roundBHD(fifoCogs + getSaleActualCost(s));
    });
  const grossProfit = roundBHD(netSalesRevenueExclVat - fifoCogs);
  const operatingExpenses = roundBHD(
    expenses
      .filter((e) => belongsToShopScope(e.shopId, shopId) && extractDateOnly(e.date || e.createdAt) <= targetDate)
      .reduce((sum, e) => {
        const gross = Number(e.amount || 0);
        const recVat = e.vatApplicable && e.isRecoverableVat !== false ? Number(e.vatAmount || 0) : 0;
        return sum + Math.max(0, gross - recVat);
      }, 0)
  );
  const staffPayrollPayouts = roundBHD(
    staffCommissionPayments
      .filter((sp) => !sp.isDeleted && belongsToShopScope(sp.shopId, shopId) && extractDateOnly(sp.paymentDate || sp.createdAt) <= targetDate)
      .reduce((sum, sp) => sum + Number(sp.amount || 0), 0)
  );
  const accumulatedNetProfit = roundBHD(grossProfit - operatingExpenses - staffPayrollPayouts);

  // Explicit Configuration Warnings (NEVER fake or plug!)
  if (typeof cfg.openingOwnerCapital !== 'number') {
    missingConfigurations.push('Opening Owner Capital is not configured yet (set in Configure Balance Sheet).');
  }
  if (!settings?.cashOpeningBalance && settings?.cashOpeningBalance !== 0) {
    missingConfigurations.push('Shop Opening Cash Balance has not been explicitly initialized in Cash & Bank.');
  }
  if (scopedAccountCountCheck(bankAccounts, shopId) === 0 && !settings?.bankOpeningBalance) {
    missingConfigurations.push('No Bank Accounts or Bank Opening Balance configured.');
  }

  function scopedAccountCountCheck(accts: BankAccount[], sId: string) {
    return accts.filter((a) => !a.isDeleted && belongsToShopScope(a.shopId, sId)).length;
  }

  // Assemble Asset Lines
  const assets: BalanceSheetLineItem[] = [
    {
      id: 'bs_cash_hand',
      section: 'asset',
      label: 'Cash in Hand (Main Shop Till)',
      amount: mainShopCash,
      source: 'Live Ledger',
      isConfigured: true,
      drilldownDetails: cashFlowUpToDate.entries.slice(0, 30).map((e) => ({
        label: `${e.date} • ${e.category}`,
        reference: e.reference,
        amount: e.direction === 'in' ? e.amount : -e.amount,
      })),
    },
    ...(fieldAgentHandCash > 0 || agentDrilldown.length > 0
      ? [
          {
            id: 'bs_agent_cash',
            section: 'asset' as const,
            label: 'Cash with Field Sales Agents',
            amount: fieldAgentHandCash,
            source: 'Live Ledger' as const,
            isConfigured: true,
            drilldownDetails: agentDrilldown,
          },
        ]
      : []),
    ...bankAssetLines,
    {
      id: 'bs_cust_rec',
      section: 'asset',
      label: 'Customer Outstanding Receivables',
      amount: customerReceivables,
      source: 'Live Ledger',
      isConfigured: true,
      drilldownDetails: custDrilldown,
    },
    {
      id: 'bs_inventory',
      section: 'asset',
      label: 'Inventory Stock Value (Shop-Owned FIFO Cost)',
      amount: inventoryCostValue,
      source: 'FIFO Inventory Engine',
      isConfigured: true,
      drilldownDetails: valuationAsOf.shopOwnedItems.map((i) => ({
        label: `${i.productName} (${i.qtyOnHandAsOfDate} pcs @ avg ${i.weightedAvgCost.toFixed(3)})`,
        reference: i.sku,
        amount: i.fifoCostValue,
      })),
    },
  ];

  if (typeof cfg.otherAssets === 'number' && cfg.otherAssets !== 0) {
    assets.push({
      id: 'bs_other_assets',
      section: 'asset',
      label: 'Other Business Assets (Equipment / Fixtures / Deposits)',
      amount: roundBHD(cfg.otherAssets),
      source: 'Manual Configuration',
      isConfigured: true,
      drilldownDetails: [{ label: 'Configured Other Business Assets', amount: roundBHD(cfg.otherAssets) }],
    });
  }
  if (typeof cfg.otherReceivables === 'number' && cfg.otherReceivables !== 0) {
    assets.push({
      id: 'bs_other_rec',
      section: 'asset',
      label: 'Other Receivables',
      amount: roundBHD(cfg.otherReceivables),
      source: 'Manual Configuration',
      isConfigured: true,
      drilldownDetails: [{ label: 'Configured Other Receivables', amount: roundBHD(cfg.otherReceivables) }],
    });
  }
  (cfg.customAssets || []).forEach((cl) => {
    assets.push({
      id: `bs_ca_${cl.id}`,
      section: 'asset',
      label: cl.label,
      amount: roundBHD(cl.amount || 0),
      source: 'Manual Configuration',
      isConfigured: true,
      drilldownDetails: [{ label: cl.label, notes: cl.notes, amount: roundBHD(cl.amount || 0) }],
    });
  });

  // Assemble Liabilities
  const liabilities: BalanceSheetLineItem[] = [
    {
      id: 'bs_supp_pay',
      section: 'liability',
      label: 'Supplier Outstanding Payables',
      amount: supplierPayables,
      source: 'Live Ledger',
      isConfigured: true,
      drilldownDetails: suppDrilldown,
    },
    {
      id: 'bs_cust_adv',
      section: 'liability',
      label: 'Customer Advances & Deposits Held',
      amount: customerAdvanceLiability,
      source: 'Live Ledger',
      isConfigured: true,
      drilldownDetails: advDrilldown,
    },
    ...(consignmentPayable > 0
      ? [
          {
            id: 'bs_cons_pay',
            section: 'liability' as const,
            label: 'Consignment Supplier Payables (Sold Stock Due)',
            amount: consignmentPayable,
            source: 'Live Ledger' as const,
            isConfigured: true,
            drilldownDetails: consDrilldown,
          },
        ]
      : []),
  ];

  if (typeof cfg.unpaidExpenses === 'number' && cfg.unpaidExpenses !== 0) {
    liabilities.push({
      id: 'bs_unpaid_exp',
      section: 'liability',
      label: 'Unpaid Business Expenses / Accruals',
      amount: roundBHD(cfg.unpaidExpenses),
      source: 'Manual Configuration',
      isConfigured: true,
      drilldownDetails: [{ label: 'Configured Unpaid Expenses', amount: roundBHD(cfg.unpaidExpenses) }],
    });
  }
  if (typeof cfg.outstandingLoans === 'number' && cfg.outstandingLoans !== 0) {
    liabilities.push({
      id: 'bs_loans',
      section: 'liability',
      label: 'Outstanding Business Loans',
      amount: roundBHD(cfg.outstandingLoans),
      source: 'Manual Configuration',
      isConfigured: true,
      drilldownDetails: [{ label: 'Configured Outstanding Loans', amount: roundBHD(cfg.outstandingLoans) }],
    });
  }
  if (typeof cfg.otherLiabilities === 'number' && cfg.otherLiabilities !== 0) {
    liabilities.push({
      id: 'bs_other_liab',
      section: 'liability',
      label: 'Other Business Liabilities',
      amount: roundBHD(cfg.otherLiabilities),
      source: 'Manual Configuration',
      isConfigured: true,
      drilldownDetails: [{ label: 'Configured Other Liabilities', amount: roundBHD(cfg.otherLiabilities) }],
    });
  }
  (cfg.customLiabilities || []).forEach((cl) => {
    liabilities.push({
      id: `bs_cl_${cl.id}`,
      section: 'liability',
      label: cl.label,
      amount: roundBHD(cl.amount || 0),
      source: 'Manual Configuration',
      isConfigured: true,
      drilldownDetails: [{ label: cl.label, notes: cl.notes, amount: roundBHD(cl.amount || 0) }],
    });
  });

  // Assemble Owner's Equity
  const equity: BalanceSheetLineItem[] = [
    {
      id: 'bs_open_cap',
      section: 'equity',
      label: 'Opening Owner Capital',
      amount: typeof cfg.openingOwnerCapital === 'number' ? roundBHD(cfg.openingOwnerCapital) : 0,
      source: 'Manual Configuration',
      isConfigured: typeof cfg.openingOwnerCapital === 'number',
      drilldownDetails: [
        {
          label: typeof cfg.openingOwnerCapital === 'number' ? 'Configured Opening Owner Capital' : 'Not yet configured (0.000 BHD assumed without plug)',
          amount: typeof cfg.openingOwnerCapital === 'number' ? roundBHD(cfg.openingOwnerCapital) : 0,
        },
      ],
    },
    ...(typeof cfg.additionalOwnerCapital === 'number' && cfg.additionalOwnerCapital !== 0
      ? [
          {
            id: 'bs_add_cap',
            section: 'equity' as const,
            label: 'Additional Capital Introduced',
            amount: roundBHD(cfg.additionalOwnerCapital),
            source: 'Manual Configuration' as const,
            isConfigured: true,
            drilldownDetails: [{ label: 'Additional Capital Introduced', amount: roundBHD(cfg.additionalOwnerCapital) }],
          },
        ]
      : []),
    ...(typeof cfg.ownerDrawings === 'number' && cfg.ownerDrawings !== 0
      ? [
          {
            id: 'bs_drawings',
            section: 'equity' as const,
            label: 'Less: Owner Drawings / Withdrawals',
            amount: -Math.abs(roundBHD(cfg.ownerDrawings)),
            source: 'Manual Configuration' as const,
            isConfigured: true,
            drilldownDetails: [{ label: 'Owner Drawings', amount: -Math.abs(roundBHD(cfg.ownerDrawings)) }],
          },
        ]
      : []),
    ...(typeof cfg.retainedEarnings === 'number' && cfg.retainedEarnings !== 0
      ? [
          {
            id: 'bs_retained',
            section: 'equity' as const,
            label: 'Prior Retained Earnings',
            amount: roundBHD(cfg.retainedEarnings),
            source: 'Manual Configuration' as const,
            isConfigured: true,
            drilldownDetails: [{ label: 'Prior Retained Earnings', amount: roundBHD(cfg.retainedEarnings) }],
          },
        ]
      : []),
    {
      id: 'bs_accum_profit',
      section: 'equity',
      label: 'Accumulated Net Profit / (Loss) from Operations',
      amount: accumulatedNetProfit,
      source: 'Live Ledger',
      isConfigured: true,
      drilldownDetails: [
        { label: 'Net Sales Revenue (Excl. VAT & Refunds)', amount: netSalesRevenueExclVat },
        { label: 'Less: FIFO Cost of Goods Sold', amount: -fifoCogs },
        { label: 'Gross Profit', amount: grossProfit },
        { label: 'Less: Operating Expenses (Net of Recoverable VAT)', amount: -operatingExpenses },
        { label: 'Less: Staff Salary & Commission Payouts', amount: -staffPayrollPayouts },
      ],
    },
  ];

  (cfg.customEquity || []).forEach((cl) => {
    equity.push({
      id: `bs_ce_${cl.id}`,
      section: 'equity',
      label: cl.label,
      amount: roundBHD(cl.amount || 0),
      source: 'Manual Configuration',
      isConfigured: true,
      drilldownDetails: [{ label: cl.label, notes: cl.notes, amount: roundBHD(cl.amount || 0) }],
    });
  });

  const totalAssets = roundBHD(assets.reduce((s, a) => s + a.amount, 0));
  const totalLiabilities = roundBHD(liabilities.reduce((s, l) => s + l.amount, 0));
  const totalEquity = roundBHD(equity.reduce((s, e) => s + e.amount, 0));
  const totalLiabilitiesAndEquity = roundBHD(totalLiabilities + totalEquity);
  const balanceDifference = roundBHD(totalAssets - totalLiabilitiesAndEquity);
  const isBalanced = Math.abs(balanceDifference) < 0.005;

  return {
    asOfDate: targetDate,
    assets,
    liabilities,
    equity,
    totalAssets,
    totalLiabilities,
    totalEquity,
    totalLiabilitiesAndEquity,
    balanceDifference,
    isBalanced,
    missingConfigurations,
    accumulatedNetProfitBreakdown: {
      netSalesRevenueExclVat,
      fifoCogs,
      grossProfit,
      operatingExpenses,
      staffPayrollPayouts,
      accumulatedNetProfit,
    },
  };
}
