import {
  CreditNote,
  Customer,
  CustomerAdvanceTransaction,
  PaymentTransaction,
  PurchaseOrder,
  PurchaseItem,
  RepairTicket,
  Sale,
  SaleItem,
  Supplier,
  SupplierAdvanceTransaction,
} from '../types';
import { DatabaseState } from '../services/storage';
import { roundBHD } from './consignmentVat';

export type LedgerDatePreset =
  | 'all'
  | 'today'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export type PartyLedgerEventType =
  | 'sale'
  | 'purchase'
  | 'payment'
  | 'return_credit_note'
  | 'refund_payout'
  | 'advance_in'
  | 'advance_used'
  | 'advance_refund'
  | 'advance_reversal'
  | 'advance_correction'
  | 'repair_ticket';

export interface PartyLedgerItemLine {
  productName: string;
  sku?: string;
  imei?: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxAmount?: number;
  total: number;
  warranty?: string;
}

export interface PartyLedgerEntry {
  id: string;
  date: string; // YYYY-MM-DD
  dateTime: string;
  sortKey: string;
  type: PartyLedgerEventType;
  typeLabel: string;
  reference: string;
  paymentMethod?: string;
  amount: number; // Face / gross transaction amount
  dueDelta: number; // + increases Due (Customer) or Payable (Supplier), - decreases
  advanceDelta: number; // + increases Advance balance, - decreases
  runningDueBalance: number;
  runningAdvanceBalance: number;
  statusTag?: string;
  isReversal?: boolean;
  isSuperseded?: boolean;
  auditReason?: string;
  sourceTxId?: string;
  sourcePartyKind?: 'customer' | 'supplier';
  notes?: string;
  items?: PartyLedgerItemLine[];
  subtotal?: number;
  discountTotal?: number;
  taxTotal?: number;
  grandTotal?: number;
  paidAmount?: number;
  dueAmount?: number;
}

export interface CustomerSummaryMetrics {
  customer: Customer;
  salesCount: number;
  totalPiecesBought: number;
  totalPurchased: number;
  totalPaid: number;
  dueBalance: number;
  advanceBalance: number;
  returnsCount: number;
  creditNotesCount: number;
  totalReturned: number;
  repairsCount: number;
  lastVisit?: string;
  statusCategory: 'archived' | 'advance' | 'due' | 'settled';
  hasBalance: boolean;
}

export interface SupplierSummaryMetrics {
  supplier: Supplier;
  purchasesCount: number;
  totalPiecesPurchased: number;
  totalPurchased: number;
  totalPaid: number;
  payableBalance: number;
  advanceBalance: number;
  returnsCount: number;
  lastPurchaseDate?: string;
  statusCategory: 'archived' | 'advance' | 'payable' | 'settled';
  hasBalance: boolean;
}

export interface PartyFullLedgerResult {
  openingDueBalance: number;
  openingAdvanceBalance: number;
  closingDueBalance: number;
  closingAdvanceBalance: number;
  periodBilledTotal: number;
  periodPaymentsTotal: number;
  periodReturnsTotal: number;
  periodAdvanceInTotal: number;
  periodAdvanceUsedTotal: number;
  periodAdvanceRefundTotal: number;
  totalSalesOrPurchasesCount: number;
  totalPiecesCount: number;
  entries: PartyLedgerEntry[];
  sales: Sale[];
  purchases: PurchaseOrder[];
  returnsAndCreditNotes: Array<{
    id: string;
    date: string;
    reference: string;
    kind: string;
    amount: number;
    linkedInvoice?: string;
    notes?: string;
    items?: PartyLedgerItemLine[];
  }>;
  payments: PaymentTransaction[];
  advances: Array<CustomerAdvanceTransaction | SupplierAdvanceTransaction>;
}

export interface CombinedAdvanceLedgerRow {
  id: string;
  partyKind: 'customer' | 'supplier';
  partyId: string;
  partyName: string;
  partyPhone?: string;
  shopId?: string;
  date: string;
  dateTime: string;
  type: 'deposit' | 'deduction' | 'refund' | 'correction';
  typeLabel: string;
  amount: number;
  previousBalance: number;
  balanceAfter: number;
  paymentMethod?: string;
  reference?: string;
  notes?: string;
  processedBy?: string;
  status: 'active' | 'edited' | 'reversed';
  isReversal?: boolean;
  reversedTransactionId?: string;
  reversedByTransactionId?: string;
  editedFromTransactionId?: string;
  auditReason?: string;
  raw: CustomerAdvanceTransaction | SupplierAdvanceTransaction;
}

export function extractDateOnly(raw?: string): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return '';
}

export function resolveLedgerDateRange(
  preset: LedgerDatePreset,
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string; label: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  if (preset === 'today') {
    return { startDate: today, endDate: today, label: `Today (${today})` };
  }
  if (preset === 'this_month') {
    const start = `${today.slice(0, 7)}-01`;
    return { startDate: start, endDate: today, label: `This Month (${start} to ${today})` };
  }
  if (preset === 'last_month') {
    const y = now.getFullYear();
    const m = now.getMonth(); // 0-indexed current month
    const lastStart = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10);
    const lastEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    return { startDate: lastStart, endDate: lastEnd, label: `Last Month (${lastStart} to ${lastEnd})` };
  }
  if (preset === 'this_year') {
    const start = `${today.slice(0, 4)}-01-01`;
    return { startDate: start, endDate: today, label: `This Year (${start} to ${today})` };
  }
  if (preset === 'custom') {
    const s = customStart || '';
    const e = customEnd || '';
    const lbl = s && e ? `${s} to ${e}` : s ? `From ${s}` : e ? `Up to ${e}` : 'All Time';
    return { startDate: s, endDate: e, label: lbl };
  }
  return { startDate: '', endDate: '', label: 'All Time' };
}

export function belongsToPartyShop(recordShopId: string | undefined, activeShopId?: string): boolean {
  if (!activeShopId || activeShopId === 'all') return true;
  if (!recordShopId) return activeShopId === 'branch_1';
  return recordShopId === activeShopId;
}

export function normalizePartyName(v?: string): string {
  return (v || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizePartyPhone(v?: string): string {
  if (!v) return '';
  const d = v.replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00973') && d.length > 5) return d.slice(5);
  if (d.startsWith('973') && (d.length > 8 || v.trim().startsWith('+973'))) return d.slice(3);
  return d;
}

function normName(v?: string): string {
  return normalizePartyName(v);
}

function normPhoneDigits(v?: string): string {
  const d = normalizePartyPhone(v);
  return d.length >= 6 ? d.slice(-8) : d;
}

export function partyPhonesMatch(a?: string, b?: string): boolean {
  const na = normalizePartyPhone(a);
  const nb = normalizePartyPhone(b);
  if (!na || !nb) return false;
  if (na.length < 6 || nb.length < 6) return na === nb;
  if (na.length >= 8 && nb.length >= 8) return na.slice(-8) === nb.slice(-8);
  return na === nb;
}

export interface PartyDuplicateCheckResult<T> {
  exactMatch: T | null;
  phoneMatch: T | null;
  nameMatch: T | null;
}

export function findCustomerDuplicates(
  customers: Customer[],
  params: {
    name: string;
    phone: string;
    shopId?: string;
    excludeId?: string;
  }
): PartyDuplicateCheckResult<Customer> {
  const targetName = normalizePartyName(params.name);
  const isWalkIn = !targetName || targetName === 'walk-in customer';
  const targetPhone = normalizePartyPhone(params.phone);
  const scoped = (customers || []).filter(
    (c) => c.id !== params.excludeId && belongsToPartyShop(c.shopId, params.shopId)
  );

  let exactMatch: Customer | null = null;
  let phoneMatch: Customer | null = null;
  let nameMatch: Customer | null = null;

  for (const c of scoped) {
    const cName = normalizePartyName(c.name);
    const sameName = Boolean(targetName && cName && targetName === cName);
    const samePhone = Boolean(targetPhone && partyPhonesMatch(params.phone, c.phone));

    if (sameName && samePhone && !exactMatch) {
      exactMatch = c;
    }
    if (samePhone && !phoneMatch) {
      phoneMatch = c;
    }
    if (!isWalkIn && sameName && !samePhone && !nameMatch) {
      nameMatch = c;
    }
  }

  return { exactMatch, phoneMatch, nameMatch };
}

export function findSupplierDuplicates(
  suppliers: Supplier[],
  params: {
    name: string;
    phone: string;
    shopId?: string;
    excludeId?: string;
  }
): PartyDuplicateCheckResult<Supplier> {
  const targetName = normalizePartyName(params.name);
  const targetPhone = normalizePartyPhone(params.phone);
  const scoped = (suppliers || []).filter(
    (s) => s.id !== params.excludeId && belongsToPartyShop(s.shopId, params.shopId)
  );

  let exactMatch: Supplier | null = null;
  let phoneMatch: Supplier | null = null;
  let nameMatch: Supplier | null = null;

  for (const s of scoped) {
    const sName = normalizePartyName(s.companyName || s.name);
    const sameName = Boolean(targetName && sName && targetName === sName);
    const samePhone = Boolean(targetPhone && partyPhonesMatch(params.phone, s.phone));

    if (sameName && samePhone && !exactMatch) {
      exactMatch = s;
    }
    if (samePhone && !phoneMatch) {
      phoneMatch = s;
    }
    if (sameName && !samePhone && !nameMatch) {
      nameMatch = s;
    }
  }

  return { exactMatch, phoneMatch, nameMatch };
}

export function matchesCustomerRecord(
  customer: Customer,
  rec: {
    customerId?: string;
    partyId?: string;
    customerName?: string;
    partyName?: string;
    customerPhone?: string;
  }
): boolean {
  const recId = rec.customerId || rec.partyId;
  if (recId && recId === customer.id) return true;
  if (recId && recId !== customer.id && recId !== 'cust_walkin') return false;

  const custName = normName(customer.name);
  const isWalkIn = !custName || custName === 'walk-in customer';
  const rName = normName(rec.customerName || rec.partyName);
  const cPhone = normPhoneDigits(customer.phone);
  const rPhone = normPhoneDigits(rec.customerPhone);

  if (!isWalkIn && custName && rName && custName === rName) {
    // If both carry a valid mobile number and they conflict, do not mis-link different parties with the same name
    if (cPhone.length >= 6 && rPhone.length >= 6 && cPhone !== rPhone) {
      return false;
    }
    return true;
  }

  if (cPhone.length >= 6 && rPhone.length >= 6 && cPhone === rPhone) return true;

  return false;
}

export function matchesSupplierRecord(
  supplier: Supplier,
  rec: {
    supplierId?: string;
    partyId?: string;
    supplierName?: string;
    supplier?: string;
    partyName?: string;
    supplierPhone?: string;
  }
): boolean {
  const recId = rec.supplierId || rec.partyId;
  if (recId && recId === supplier.id) return true;
  if (recId && recId !== supplier.id) return false;

  const supName = normName(supplier.companyName || supplier.name);
  const rName = normName(rec.supplierName || rec.supplier || rec.partyName);
  const sPhone = normPhoneDigits(supplier.phone);
  const rPhone = normPhoneDigits(rec.supplierPhone);

  if (supName && rName && supName === rName) {
    if (sPhone.length >= 6 && rPhone.length >= 6 && sPhone !== rPhone) {
      return false;
    }
    return true;
  }

  if (sPhone.length >= 6 && rPhone.length >= 6 && sPhone === rPhone) return true;

  return false;
}

function toSaleItemLines(items?: SaleItem[]): PartyLedgerItemLine[] {
  return (items || []).map((it) => ({
    productName: it.productName || 'Item',
    sku: it.sku || it.barcode,
    imei: it.imei || (it.imeiNumbers && it.imeiNumbers.length > 0 ? it.imeiNumbers.join(', ') : undefined),
    quantity: Number(it.quantity || 0),
    unitPrice: roundBHD(it.unitPrice || it.sellingPrice || 0),
    discount: roundBHD(it.discount || 0),
    taxAmount: roundBHD(it.taxAmount || 0),
    total: roundBHD(it.total || (it.unitPrice || 0) * (it.quantity || 0) - (it.discount || 0)),
    warranty: it.warranty,
  }));
}

function toPurchaseItemLines(items?: PurchaseItem[]): PartyLedgerItemLine[] {
  return (items || []).map((it) => ({
    productName: it.productName || it.name || 'Item',
    sku: it.sku || it.barcode,
    imei: it.imeis && it.imeis.length > 0 ? it.imeis.join(', ') : undefined,
    quantity: Number(it.quantity || 0),
    unitPrice: roundBHD(it.costPrice || it.unitPrice || it.purchasePrice || 0),
    discount: roundBHD(it.lineDiscount || 0),
    total: roundBHD(it.total || 0),
    warranty: it.warranty,
  }));
}

export function computeCustomerSummary(
  customer: Customer,
  state: Readonly<DatabaseState>,
  shopId?: string
): CustomerSummaryMetrics {
  const targetShop = shopId ?? state.activeShopId;
  const custSales = (state.sales || []).filter(
    (s) => belongsToPartyShop(s.shopId, targetShop) && matchesCustomerRecord(customer, s)
  );
  const activeSales = custSales.filter((s) => s.status !== 'refunded');
  const refundedSales = custSales.filter((s) => s.status === 'refunded');

  const custCredits = (state.credit_notes || []).filter(
    (cn) => belongsToPartyShop(cn.shopId, targetShop) && matchesCustomerRecord(customer, cn)
  );
  const custRepairs = (state.repairs || []).filter(
    (r) => belongsToPartyShop(r.shopId, targetShop) && matchesCustomerRecord(customer, r)
  );

  const totalPiecesBought = activeSales.reduce(
    (sum, s) => sum + (s.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
    0
  );
  const totalPurchasedFromSales = roundBHD(activeSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0));
  const totalPaidFromSales = roundBHD(activeSales.reduce((sum, s) => sum + (s.paidAmount || 0), 0));
  const dueFromSales = roundBHD(activeSales.reduce((sum, s) => sum + (s.dueAmount || 0), 0));
  const unlinkedCreditTotal = roundBHD(
    custCredits
      .filter((cn) => !cn.invoiceId && !cn.invoiceNumber)
      .reduce((sum, cn) => sum + (cn.amount || 0), 0)
  );
  const effectiveDueFromSales = roundBHD(Math.max(0, dueFromSales - unlinkedCreditTotal));
  const storedDue = roundBHD(Math.max(0, customer.dueBalance ?? customer.balanceDue ?? 0));

  const dueBalance = roundBHD(Math.max(storedDue, effectiveDueFromSales));
  const advanceBalance = roundBHD(Math.max(0, customer.advanceBalance || 0));
  const totalPurchased = activeSales.length > 0 ? totalPurchasedFromSales : roundBHD(customer.totalPurchases || 0);
  const totalPaid =
    activeSales.length > 0
      ? totalPaidFromSales
      : roundBHD(customer.totalPaid ?? Math.max(0, totalPurchased - dueBalance));

  const partialReturnedItemsCount = custSales.reduce(
    (sum, s) =>
      sum +
      (s.items || []).filter((it) => it.isReturned || it.isRefunded || it.returnStatus).length,
    0
  );
  const returnsCount = refundedSales.length + custCredits.length + (refundedSales.length === 0 ? partialReturnedItemsCount : 0);
  const totalReturned = roundBHD(
    refundedSales.reduce((sum, s) => sum + (s.grandTotal || 0), 0) +
      custCredits.reduce((sum, cn) => sum + (cn.amount || 0), 0)
  );

  const latestSaleDate = custSales
    .map((s) => extractDateOnly(s.date || s.createdAt))
    .filter(Boolean)
    .sort()
    .pop();

  const isArchived = customer.status === 'archived' || customer.status === 'inactive';
  const statusCategory: CustomerSummaryMetrics['statusCategory'] = isArchived
    ? 'archived'
    : dueBalance > 0.0001
    ? 'due'
    : advanceBalance > 0.0001
    ? 'advance'
    : 'settled';

  return {
    customer,
    salesCount: activeSales.length,
    totalPiecesBought,
    totalPurchased,
    totalPaid,
    dueBalance,
    advanceBalance,
    returnsCount,
    creditNotesCount: custCredits.length,
    totalReturned,
    repairsCount: custRepairs.length,
    lastVisit: latestSaleDate || customer.lastVisit,
    statusCategory,
    hasBalance: dueBalance > 0.0001 || advanceBalance > 0.0001,
  };
}

export function computeSupplierSummary(
  supplier: Supplier,
  state: Readonly<DatabaseState>,
  shopId?: string
): SupplierSummaryMetrics {
  const targetShop = shopId ?? state.activeShopId;
  const supPurchases = (state.purchases || []).filter(
    (po) => belongsToPartyShop(po.shopId, targetShop) && matchesSupplierRecord(supplier, po)
  );

  const totalPiecesPurchased = supPurchases.reduce(
    (sum, po) => sum + (po.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
    0
  );
  const totalPurchasedFromPOs = roundBHD(supPurchases.reduce((sum, po) => sum + (po.grandTotal || 0), 0));
  const totalPaidFromPOs = roundBHD(supPurchases.reduce((sum, po) => sum + (po.paidAmount || 0), 0));
  const dueFromPOs = roundBHD(supPurchases.reduce((sum, po) => sum + (po.dueAmount || 0), 0));

  const supPayments = (state.payments || []).filter(
    (p) =>
      belongsToPartyShop(p.shopId, targetShop) &&
      p.type === 'supplier_payment' &&
      p.referenceType !== 'supplier_advance_deposit' &&
      p.referenceType !== 'supplier_advance_refund' &&
      p.referenceType !== 'advance_reversal' &&
      matchesSupplierRecord(supplier, { partyId: p.partyId, partyName: p.partyName })
  );
  const unlinkedSupPaymentsTotal = roundBHD(
    supPayments
      .filter((p) => !p.referenceInvoice)
      .reduce((sum, p) => sum + (p.amount || 0), 0)
  );

  const purchaseReturns = (state.stock_movements || []).filter(
    (sm) =>
      belongsToPartyShop(sm.shopId, targetShop) &&
      sm.movementType === 'purchase_return' &&
      supPurchases.some((po) => po.id === sm.referenceId || po.purchaseNumber === sm.referenceNumber)
  );
  const purchaseReturnsTotal = roundBHD(
    purchaseReturns.reduce(
      (sum, rm) => sum + roundBHD(rm.totalValue || Math.abs(rm.quantity || 0) * (rm.unitCost || 0)),
      0
    )
  );

  const effectiveDueFromPOs = roundBHD(
    Math.max(0, dueFromPOs - unlinkedSupPaymentsTotal - purchaseReturnsTotal)
  );
  const storedDue = roundBHD(Math.max(0, supplier.dueBalance ?? supplier.balanceDue ?? 0));
  const payableBalance = roundBHD(Math.max(storedDue, effectiveDueFromPOs));
  const advanceBalance = roundBHD(Math.max(0, supplier.advanceBalance || 0));
  const totalPurchased =
    supPurchases.length > 0
      ? totalPurchasedFromPOs
      : roundBHD(supplier.totalPurchases ?? supplier.totalPurchased ?? 0);
  const totalPaid =
    supPurchases.length > 0
      ? roundBHD(totalPaidFromPOs + unlinkedSupPaymentsTotal)
      : roundBHD(supplier.totalPaid ?? Math.max(0, totalPurchased - payableBalance));

  const lastPurchaseDate = supPurchases
    .map((po) => extractDateOnly(po.date || po.createdAt))
    .filter(Boolean)
    .sort()
    .pop();

  const isArchived = supplier.status === 'archived' || supplier.status === 'inactive';
  const statusCategory: SupplierSummaryMetrics['statusCategory'] = isArchived
    ? 'archived'
    : payableBalance > 0.0001
    ? 'payable'
    : advanceBalance > 0.0001
    ? 'advance'
    : 'settled';

  return {
    supplier,
    purchasesCount: supPurchases.length,
    totalPiecesPurchased,
    totalPurchased,
    totalPaid,
    payableBalance,
    advanceBalance,
    returnsCount: purchaseReturns.length,
    lastPurchaseDate,
    statusCategory,
    hasBalance: payableBalance > 0.0001 || advanceBalance > 0.0001,
  };
}

export function buildCustomerFullLedger(
  customer: Customer,
  state: Readonly<DatabaseState>,
  options?: {
    startDate?: string;
    endDate?: string;
    txTypeFilter?: string;
    searchQuery?: string;
    shopId?: string;
  }
): PartyFullLedgerResult {
  const targetShop = options?.shopId ?? state.activeShopId;
  const startDate = options?.startDate || '';
  const endDate = options?.endDate || '';
  const typeFilter = options?.txTypeFilter || 'all';
  const search = (options?.searchQuery || '').trim().toLowerCase();

  const sales = (state.sales || [])
    .filter((s) => belongsToPartyShop(s.shopId, targetShop) && matchesCustomerRecord(customer, s))
    .sort((a, b) => (a.date || a.createdAt || '').localeCompare(b.date || b.createdAt || ''));

  const payments = (state.payments || [])
    .filter(
      (p) =>
        belongsToPartyShop(p.shopId, targetShop) &&
        p.type !== 'supplier_payment' &&
        matchesCustomerRecord(customer, { partyId: p.partyId, partyName: p.partyName })
    )
    .sort((a, b) => (a.date || a.createdAt || '').localeCompare(b.date || b.createdAt || ''));

  const creditNotes = (state.credit_notes || [])
    .filter((cn) => belongsToPartyShop(cn.shopId, targetShop) && matchesCustomerRecord(customer, cn))
    .sort((a, b) => (a.date || a.createdAt || '').localeCompare(b.date || b.createdAt || ''));

  const advances = (state.customer_advances || [])
    .filter(
      (ca) =>
        belongsToPartyShop(ca.shopId, targetShop) &&
        matchesCustomerRecord(customer, {
          customerId: ca.customerId,
          customerName: ca.customerName,
          customerPhone: ca.customerPhone,
        })
    )
    .sort((a, b) => (a.date || a.createdAt || '').localeCompare(b.date || b.createdAt || ''));

  const repairs = (state.repairs || []).filter(
    (r) => belongsToPartyShop(r.shopId, targetShop) && matchesCustomerRecord(customer, r)
  );

  const rawEvents: Array<Omit<PartyLedgerEntry, 'runningDueBalance' | 'runningAdvanceBalance'>> = [];

  // Map invoice settlements & checkout payments linked to each sale to avoid missing/double-counting
  const directPaymentsByInvoice = new Map<string, number>();
  payments.forEach((p) => {
    if (
      p.referenceType === 'advance_deposit' ||
      p.referenceType === 'advance_refund' ||
      p.referenceType === 'advance_reversal' ||
      p.referenceType === 'account_settlement' ||
      p.type === 'refund'
    ) {
      return;
    }
    if (p.referenceInvoice) {
      directPaymentsByInvoice.set(
        p.referenceInvoice,
        roundBHD((directPaymentsByInvoice.get(p.referenceInvoice) || 0) + (p.amount || 0))
      );
    }
  });

  const settlementByInvoice = new Map<string, number>();
  payments.forEach((p) => {
    if (p.type === 'customer_receipt' && p.referenceType === 'account_settlement') {
      if (Array.isArray(p.invoiceAllocations) && p.invoiceAllocations.length > 0) {
        p.invoiceAllocations.forEach((al) => {
          settlementByInvoice.set(
            al.invoiceNumber,
            roundBHD((settlementByInvoice.get(al.invoiceNumber) || 0) + (al.amount || 0))
          );
        });
      } else if (p.referenceInvoice) {
        settlementByInvoice.set(
          p.referenceInvoice,
          roundBHD((settlementByInvoice.get(p.referenceInvoice) || 0) + (p.amount || 0))
        );
      }
    }
  });

  const returnsAndCreditNotes: PartyFullLedgerResult['returnsAndCreditNotes'] = [];

  sales.forEach((sale, idx) => {
    const sDate = extractDateOnly(sale.date || sale.createdAt);
    const dtStr = sale.date || sale.createdAt || sDate;
    const itemLines = toSaleItemLines(sale.items);
    const advUsed = roundBHD(sale.advanceAmountUsed || 0);

    rawEvents.push({
      id: `sale_${sale.id}`,
      date: sDate,
      dateTime: dtStr,
      sortKey: `${sale.createdAt || dtStr}_01_${idx}`,
      type: 'sale',
      typeLabel: sale.invoiceType === 'repair' ? 'Repair Invoice' : 'Sales Invoice',
      reference: sale.invoiceNumber,
      paymentMethod: sale.paymentMethod,
      amount: roundBHD(sale.grandTotal || 0),
      dueDelta: roundBHD(sale.grandTotal || 0),
      advanceDelta: 0,
      statusTag:
        sale.status === 'refunded'
          ? 'Refunded'
          : (sale.dueAmount || 0) > 0.0001
          ? (sale.paidAmount || 0) > 0
            ? 'Partial'
            : 'Due'
          : 'Paid',
      notes: sale.notes || `${itemLines.length} item(s)`,
      items: itemLines,
      subtotal: roundBHD(sale.subtotal || 0),
      discountTotal: roundBHD(sale.discount || 0),
      taxTotal: roundBHD(sale.taxAmount || 0),
      grandTotal: roundBHD(sale.grandTotal || 0),
      paidAmount: roundBHD(sale.paidAmount || 0),
      dueAmount: roundBHD(sale.dueAmount || 0),
    });

    // If checkout cash/card/benefitPay was received without a separate PaymentTransaction record
    const linkedPay = directPaymentsByInvoice.get(sale.invoiceNumber) || 0;
    const settledLater = settlementByInvoice.get(sale.invoiceNumber) || 0;
    const impliedDirectPay = Math.max(0, roundBHD((sale.paidAmount || 0) - advUsed - settledLater));
    if (impliedDirectPay - linkedPay > 0.001) {
      const missingDirect = roundBHD(impliedDirectPay - linkedPay);
      rawEvents.push({
        id: `sale_pay_${sale.id}`,
        date: sDate,
        dateTime: dtStr,
        sortKey: `${sale.createdAt || dtStr}_02_${idx}`,
        type: 'payment',
        typeLabel: 'POS Checkout Payment',
        reference: sale.invoiceNumber,
        paymentMethod: sale.paymentMethod,
        amount: missingDirect,
        dueDelta: -missingDirect,
        advanceDelta: 0,
        statusTag: 'Paid at POS',
        notes: `Immediate payment on ${sale.invoiceNumber}`,
      });
    }

    if (sale.status === 'refunded') {
      const refPayExists = payments.some(
        (p) => p.type === 'refund' && p.referenceInvoice === sale.invoiceNumber
      );
      const refDueReversal = roundBHD(sale.grandTotal || 0);
      rawEvents.push({
        id: `sale_ret_${sale.id}`,
        date: extractDateOnly(sale.updatedAt || sale.date || sale.createdAt) || sDate,
        dateTime: sale.updatedAt || dtStr,
        sortKey: `${sale.updatedAt || dtStr}_05_${idx}`,
        type: 'return_credit_note',
        typeLabel: 'Sales Return / Invoice Refund',
        reference: `RET-${sale.invoiceNumber}`,
        paymentMethod: sale.paymentMethod,
        amount: refDueReversal,
        dueDelta: -refDueReversal,
        advanceDelta: 0,
        statusTag: 'Refunded',
        notes: `Full invoice reversal & stock return for ${sale.invoiceNumber}`,
        items: itemLines,
      });
      if (!refPayExists && (sale.paidAmount || 0) > 0) {
        const cashOut = roundBHD(Math.max(0, (sale.paidAmount || 0) - advUsed));
        if (cashOut > 0) {
          rawEvents.push({
            id: `sale_refout_${sale.id}`,
            date: extractDateOnly(sale.updatedAt || sale.date || sale.createdAt) || sDate,
            dateTime: sale.updatedAt || dtStr,
            sortKey: `${sale.updatedAt || dtStr}_06_${idx}`,
            type: 'refund_payout',
            typeLabel: 'Refund Payout to Customer',
            reference: `REF-${sale.invoiceNumber}`,
            paymentMethod: sale.paymentMethod,
            amount: cashOut,
            dueDelta: cashOut,
            advanceDelta: 0,
            statusTag: 'Refund Paid',
            notes: `Cash/Bank refund payout for ${sale.invoiceNumber}`,
          });
        }
      }
      returnsAndCreditNotes.push({
        id: `ret_${sale.id}`,
        date: extractDateOnly(sale.updatedAt || sale.date || sale.createdAt) || sDate,
        reference: sale.invoiceNumber,
        kind: 'Full Invoice Refund',
        amount: refDueReversal,
        linkedInvoice: sale.invoiceNumber,
        notes: `Full sales return & refund`,
        items: itemLines,
      });
    }
  });

  // Payment Transactions (Collections, POS checkout receipts, Sales refund payouts; exclude advance_* vouchers which live in Advance loop)
  payments.forEach((p, idx) => {
    if (
      p.referenceType === 'advance_deposit' ||
      p.referenceType === 'advance_refund' ||
      p.referenceType === 'advance_reversal'
    ) {
      return;
    }
    const pDate = extractDateOnly(p.date || p.createdAt);
    const dtStr = p.date || p.createdAt || pDate;

    if (p.type === 'refund') {
      // Cash/bank payout to customer for a refunded invoice offsets the return credit
      const linkedSale = sales.find((s) => s.invoiceNumber === p.referenceInvoice);
      const advPortion = linkedSale ? roundBHD(linkedSale.advanceAmountUsed || 0) : 0;
      const cashRefundAmt = roundBHD(Math.max(0, (p.amount || 0) - advPortion));
      if (cashRefundAmt <= 0) return;
      rawEvents.push({
        id: `pay_${p.id}`,
        date: pDate,
        dateTime: dtStr,
        sortKey: `${p.createdAt || dtStr}_06_${idx}`,
        type: 'refund_payout',
        typeLabel: 'Refund Payout to Customer',
        reference: p.voucherNo || p.referenceInvoice || 'REFUND',
        paymentMethod: p.paymentMethod,
        amount: cashRefundAmt,
        dueDelta: cashRefundAmt,
        advanceDelta: 0,
        statusTag: 'Refund Paid',
        notes: p.notes || `Refund payout (${p.referenceInvoice || ''})`,
      });
      return;
    }

    const isCollection = p.referenceType === 'account_settlement';
    rawEvents.push({
      id: `pay_${p.id}`,
      date: pDate,
      dateTime: dtStr,
      sortKey: `${p.createdAt || dtStr}_${isCollection ? '04' : '02'}_${idx}`,
      type: 'payment',
      typeLabel: isCollection ? 'Due Payment Received' : 'Invoice Payment Received',
      reference: p.voucherNo + (p.referenceInvoice ? ` (${p.referenceInvoice})` : ''),
      paymentMethod: p.paymentMethod,
      amount: roundBHD(p.amount || 0),
      dueDelta: -roundBHD(p.amount || 0),
      advanceDelta: 0,
      statusTag: isCollection ? 'Due Settled' : 'Paid',
      notes: p.notes || (isCollection ? 'Customer due settlement' : 'Invoice checkout payment'),
    });
  });

  // Credit Notes
  creditNotes.forEach((cn, idx) => {
    const cDate = extractDateOnly(cn.date || cn.createdAt);
    const dtStr = cn.date || cn.createdAt || cDate;
    const cnItems: PartyLedgerItemLine[] = (cn.items || []).map((it) => ({
      productName: it.productName,
      imei: it.imei,
      quantity: it.quantity,
      unitPrice: roundBHD(it.unitPrice),
      discount: 0,
      total: roundBHD(it.total),
    }));
    rawEvents.push({
      id: `cn_${cn.id}`,
      date: cDate,
      dateTime: dtStr,
      sortKey: `${cn.createdAt || dtStr}_05_${idx}`,
      type: 'return_credit_note',
      typeLabel: cn.hasProductReturn ? 'Sales Return (Credit Note)' : 'Credit Note',
      reference: cn.creditNoteNumber + (cn.invoiceNumber ? ` (${cn.invoiceNumber})` : ''),
      amount: roundBHD(cn.amount || 0),
      dueDelta: -roundBHD(cn.amount || 0),
      advanceDelta: 0,
      statusTag: 'Credit Note',
      notes: `${cn.reason}${cn.notes ? ` — ${cn.notes}` : ''}`,
      items: cnItems.length > 0 ? cnItems : undefined,
    });
    returnsAndCreditNotes.push({
      id: cn.id,
      date: cDate,
      reference: cn.creditNoteNumber,
      kind: cn.hasProductReturn ? 'Sales Return' : 'Credit Note',
      amount: roundBHD(cn.amount || 0),
      linkedInvoice: cn.invoiceNumber,
      notes: `${cn.reason}${cn.notes ? ` — ${cn.notes}` : ''}`,
      items: cnItems.length > 0 ? cnItems : undefined,
    });
  });

  // Repairs with balance
  repairs.forEach((rep, idx) => {
    if (rep.invoiceNumber && sales.some((s) => s.invoiceNumber === rep.invoiceNumber)) return;
    if ((rep.finalCost || 0) <= 0) return;
    const rDate = extractDateOnly(rep.receivedDate || rep.createdAt);
    const dtStr = rep.receivedDate || rep.createdAt || rDate;
    rawEvents.push({
      id: `rep_${rep.id}`,
      date: rDate,
      dateTime: dtStr,
      sortKey: `${rep.createdAt || dtStr}_01_${idx}`,
      type: 'repair_ticket',
      typeLabel: 'Repair Service Ticket',
      reference: rep.ticketNumber,
      paymentMethod: rep.paymentMethod,
      amount: roundBHD(rep.finalCost || 0),
      dueDelta: roundBHD(rep.balanceDue || 0),
      advanceDelta: 0,
      statusTag: rep.status,
      notes: `${rep.deviceBrand} ${rep.deviceModel} — ${rep.issueDescription}`,
    });
  });

  // Customer Advance Transactions
  advances.forEach((adv, idx) => {
    const aDate = extractDateOnly(adv.date || adv.createdAt);
    const dtStr = adv.date || adv.createdAt || aDate;
    const amt = roundBHD(adv.amount || 0);
    const isInvoiceRestore =
      adv.type === 'refund' &&
      adv.paymentMethod === 'customer_advance' &&
      Boolean(adv.invoiceId || adv.invoiceNumber);

    let evType: PartyLedgerEventType = 'advance_in';
    let label = 'Advance Received';
    let advDelta = 0;
    let dueDelta = 0;

    if (adv.isReversal) {
      evType = 'advance_reversal';
      label = adv.type === 'refund' ? 'Advance Reversal (Offset Deposit)' : 'Advance Reversal (Restore)';
      advDelta = adv.type === 'refund' ? -amt : amt;
    } else if (adv.type === 'deposit') {
      evType = 'advance_in';
      label = 'Advance Received';
      advDelta = amt;
    } else if (adv.type === 'deduction') {
      evType = 'advance_used';
      label = 'Advance Applied to Invoice';
      advDelta = -amt;
      dueDelta = -amt;
    } else if (isInvoiceRestore) {
      evType = 'advance_in';
      label = 'Advance Restored (Invoice Refund)';
      advDelta = amt;
      dueDelta = amt; // offsets the full invoice return credit on due
    } else if (adv.type === 'refund') {
      evType = 'advance_refund';
      label = 'Advance Refunded to Customer';
      advDelta = -amt;
    } else if (adv.type === 'correction') {
      evType = 'advance_correction';
      label = 'Advance Balance Correction';
      advDelta = roundBHD((adv.balanceAfter || 0) - (adv.previousBalance || 0));
    }

    rawEvents.push({
      id: `cadv_${adv.id}`,
      date: aDate,
      dateTime: dtStr,
      sortKey: `${adv.createdAt || dtStr}_03_${idx}`,
      type: evType,
      typeLabel: label,
      reference: adv.invoiceNumber || adv.reference || adv.id.slice(-8).toUpperCase(),
      paymentMethod: adv.paymentMethod,
      amount: amt,
      dueDelta,
      advanceDelta: advDelta,
      statusTag: adv.status === 'reversed' ? 'Reversed' : adv.status === 'edited' ? 'Edited' : undefined,
      isReversal: adv.isReversal,
      isSuperseded: adv.status === 'reversed' || adv.status === 'edited',
      auditReason: adv.auditReason,
      sourceTxId: adv.id,
      sourcePartyKind: 'customer',
      notes: adv.notes || label,
    });
  });

  // Sort chronologically ascending
  rawEvents.sort((a, b) => {
    const dCmp = (a.date || '').localeCompare(b.date || '');
    if (dCmp !== 0) return dCmp;
    return a.sortKey.localeCompare(b.sortKey);
  });

  // Calculate opening balances prior to startDate & running balances chronologically
  let runningDue = 0;
  let runningAdv = 0;
  let openingDueBalance = 0;
  let openingAdvanceBalance = 0;
  let openingCaptured = false;

  const withRunningAll: PartyLedgerEntry[] = rawEvents.map((ev) => {
    if (startDate && !openingCaptured && ev.date >= startDate) {
      openingDueBalance = roundBHD(runningDue);
      openingAdvanceBalance = roundBHD(runningAdv);
      openingCaptured = true;
    }
    runningDue = roundBHD(runningDue + ev.dueDelta);
    runningAdv = roundBHD(Math.max(0, runningAdv + ev.advanceDelta));
    return {
      ...ev,
      runningDueBalance: roundBHD(Math.max(0, runningDue)),
      runningAdvanceBalance: runningAdv,
    };
  });

  if (startDate && !openingCaptured) {
    openingDueBalance = roundBHD(Math.max(0, runningDue));
    openingAdvanceBalance = roundBHD(Math.max(0, runningAdv));
  }

  // Filter by date range, type filter, and search query
  const filteredEntries = withRunningAll.filter((ev) => {
    if (startDate && ev.date && ev.date < startDate) return false;
    if (endDate && ev.date && ev.date > endDate) return false;
    if (typeFilter !== 'all') {
      if (typeFilter === 'sales' && ev.type !== 'sale') return false;
      if (typeFilter === 'payments' && ev.type !== 'payment') return false;
      if (typeFilter === 'returns' && ev.type !== 'return_credit_note' && ev.type !== 'refund_payout') return false;
      if (
        typeFilter === 'advances' &&
        !['advance_in', 'advance_used', 'advance_refund', 'advance_reversal', 'advance_correction'].includes(ev.type)
      ) {
        return false;
      }
    }
    if (search) {
      const itemHit = (ev.items || []).some(
        (it) =>
          it.productName.toLowerCase().includes(search) ||
          (it.sku || '').toLowerCase().includes(search) ||
          (it.imei || '').toLowerCase().includes(search)
      );
      const textHit =
        ev.reference.toLowerCase().includes(search) ||
        ev.typeLabel.toLowerCase().includes(search) ||
        (ev.notes || '').toLowerCase().includes(search) ||
        (ev.paymentMethod || '').toLowerCase().includes(search);
      if (!itemHit && !textHit) return false;
    }
    return true;
  });

  const closingDueBalance =
    filteredEntries.length > 0
      ? filteredEntries[filteredEntries.length - 1].runningDueBalance
      : openingDueBalance;
  const closingAdvanceBalance =
    filteredEntries.length > 0
      ? filteredEntries[filteredEntries.length - 1].runningAdvanceBalance
      : openingAdvanceBalance;

  // If All Time & no search/type filters, anchor final closing balance to authoritative customer balance
  const authoritativeDue = roundBHD(Math.max(0, customer.dueBalance ?? customer.balanceDue ?? 0));
  const authoritativeAdv = roundBHD(Math.max(0, customer.advanceBalance || 0));
  const isUnfilteredAll = !startDate && !endDate && typeFilter === 'all' && !search;

  const periodBilledTotal = roundBHD(
    filteredEntries.filter((e) => e.type === 'sale').reduce((s, e) => s + e.amount, 0)
  );
  const periodPaymentsTotal = roundBHD(
    filteredEntries.filter((e) => e.type === 'payment').reduce((s, e) => s + e.amount, 0)
  );
  const periodReturnsTotal = roundBHD(
    filteredEntries.filter((e) => e.type === 'return_credit_note').reduce((s, e) => s + e.amount, 0)
  );
  const periodAdvanceInTotal = roundBHD(
    filteredEntries
      .filter((e) => e.type === 'advance_in' && !e.isReversal && !e.isSuperseded)
      .reduce((s, e) => s + e.amount, 0)
  );
  const periodAdvanceUsedTotal = roundBHD(
    filteredEntries.filter((e) => e.type === 'advance_used').reduce((s, e) => s + e.amount, 0)
  );
  const periodAdvanceRefundTotal = roundBHD(
    filteredEntries
      .filter((e) => e.type === 'advance_refund' && !e.isReversal && !e.isSuperseded)
      .reduce((s, e) => s + e.amount, 0)
  );

  const filteredSales = sales.filter((s) => {
    const d = extractDateOnly(s.date || s.createdAt);
    if (startDate && d && d < startDate) return false;
    if (endDate && d && d > endDate) return false;
    return true;
  });

  return {
    openingDueBalance: roundBHD(Math.max(0, openingDueBalance)),
    openingAdvanceBalance: roundBHD(Math.max(0, openingAdvanceBalance)),
    closingDueBalance: isUnfilteredAll ? authoritativeDue : roundBHD(Math.max(0, closingDueBalance)),
    closingAdvanceBalance: isUnfilteredAll ? authoritativeAdv : roundBHD(Math.max(0, closingAdvanceBalance)),
    periodBilledTotal,
    periodPaymentsTotal,
    periodReturnsTotal,
    periodAdvanceInTotal,
    periodAdvanceUsedTotal,
    periodAdvanceRefundTotal,
    totalSalesOrPurchasesCount: filteredSales.filter((s) => s.status !== 'refunded').length,
    totalPiecesCount: filteredSales
      .filter((s) => s.status !== 'refunded')
      .reduce((sum, s) => sum + (s.items || []).reduce((q, it) => q + (it.quantity || 0), 0), 0),
    entries: filteredEntries,
    sales: filteredSales,
    purchases: [],
    returnsAndCreditNotes,
    payments,
    advances,
  };
}

export function buildSupplierFullLedger(
  supplier: Supplier,
  state: Readonly<DatabaseState>,
  options?: {
    startDate?: string;
    endDate?: string;
    txTypeFilter?: string;
    searchQuery?: string;
    shopId?: string;
  }
): PartyFullLedgerResult {
  const targetShop = options?.shopId ?? state.activeShopId;
  const startDate = options?.startDate || '';
  const endDate = options?.endDate || '';
  const typeFilter = options?.txTypeFilter || 'all';
  const search = (options?.searchQuery || '').trim().toLowerCase();

  const purchases = (state.purchases || [])
    .filter((po) => belongsToPartyShop(po.shopId, targetShop) && matchesSupplierRecord(supplier, po))
    .sort((a, b) => (a.date || a.createdAt || '').localeCompare(b.date || b.createdAt || ''));

  const payments = (state.payments || [])
    .filter(
      (p) =>
        belongsToPartyShop(p.shopId, targetShop) &&
        p.type === 'supplier_payment' &&
        matchesSupplierRecord(supplier, { partyId: p.partyId, partyName: p.partyName })
    )
    .sort((a, b) => (a.date || a.createdAt || '').localeCompare(b.date || b.createdAt || ''));

  const advances = (state.supplier_advances || [])
    .filter(
      (sa) =>
        belongsToPartyShop(sa.shopId, targetShop) &&
        matchesSupplierRecord(supplier, { supplierId: sa.supplierId, supplierName: sa.supplierName })
    )
    .sort((a, b) => (a.date || a.createdAt || '').localeCompare(b.date || b.createdAt || ''));

  const purchaseReturnMovements = (state.stock_movements || []).filter(
    (sm) =>
      belongsToPartyShop(sm.shopId, targetShop) &&
      sm.movementType === 'purchase_return' &&
      purchases.some((po) => po.id === sm.referenceId || po.purchaseNumber === sm.referenceNumber)
  );

  const rawEvents: Array<Omit<PartyLedgerEntry, 'runningDueBalance' | 'runningAdvanceBalance'>> = [];

  const paidVouchersByPo = new Map<string, number>();
  const advanceVoucherPoRefs = new Set<string>();
  payments.forEach((p) => {
    if (
      p.referenceType === 'supplier_advance_deposit' ||
      p.referenceType === 'supplier_advance_refund' ||
      p.referenceType === 'advance_reversal'
    ) {
      return;
    }
    if (p.referenceInvoice) {
      paidVouchersByPo.set(
        p.referenceInvoice,
        roundBHD((paidVouchersByPo.get(p.referenceInvoice) || 0) + (p.amount || 0))
      );
      if ((p.paymentMethod as string) === 'supplier_advance') {
        advanceVoucherPoRefs.add(p.referenceInvoice);
      }
    }
  });
  advances.forEach((adv) => {
    if (
      adv.type === 'deduction' &&
      !adv.isReversal &&
      adv.status !== 'reversed' &&
      adv.purchaseNumber &&
      !advanceVoucherPoRefs.has(adv.purchaseNumber)
    ) {
      paidVouchersByPo.set(
        adv.purchaseNumber,
        roundBHD((paidVouchersByPo.get(adv.purchaseNumber) || 0) + (adv.amount || 0))
      );
    }
  });

  purchases.forEach((po, idx) => {
    const pDate = extractDateOnly(po.date || po.createdAt);
    const dtStr = po.date || po.createdAt || pDate;
    const itemLines = toPurchaseItemLines(po.items);

    rawEvents.push({
      id: `po_${po.id}`,
      date: pDate,
      dateTime: dtStr,
      sortKey: `${po.createdAt || dtStr}_01_${idx}`,
      type: 'purchase',
      typeLabel: 'Purchase Bill / PO',
      reference: po.purchaseNumber + (po.supplierInvoiceNo ? ` • Bill ${po.supplierInvoiceNo}` : ''),
      paymentMethod: po.paymentMethod,
      amount: roundBHD(po.grandTotal || 0),
      dueDelta: roundBHD(po.grandTotal || 0),
      advanceDelta: 0,
      statusTag: po.paymentStatus === 'paid' ? 'Paid' : po.paymentStatus === 'partial' ? 'Partial' : 'Unpaid',
      notes: po.notes || `${itemLines.length} item(s)`,
      items: itemLines,
      subtotal: roundBHD(po.subtotal || 0),
      discountTotal: roundBHD(po.discountAmount || 0),
      taxTotal: roundBHD(po.taxAmount || 0),
      grandTotal: roundBHD(po.grandTotal || 0),
      paidAmount: roundBHD(po.paidAmount || 0),
      dueAmount: roundBHD(po.dueAmount || 0),
    });

    // If initial paid amount on PO exceeds explicit PaymentTransaction vouchers (and advance deductions), synthesize difference
    const voucherSum = paidVouchersByPo.get(po.purchaseNumber) || 0;
    const missingPoPay = roundBHD((po.paidAmount || 0) - voucherSum);
    if (missingPoPay > 0.001) {
      rawEvents.push({
        id: `po_pay_${po.id}`,
        date: pDate,
        dateTime: dtStr,
        sortKey: `${po.createdAt || dtStr}_02_${idx}`,
        type: 'payment',
        typeLabel: 'Payment at Purchase',
        reference: po.purchaseNumber,
        paymentMethod: po.paymentMethod,
        amount: missingPoPay,
        dueDelta: -missingPoPay,
        advanceDelta: 0,
        statusTag: 'Paid',
        notes: `Initial payment for ${po.purchaseNumber}`,
      });
    }
  });

  // Payment vouchers (excluding advance deposits/refunds/reversals AND supplier_advance payments which are represented in advances loop)
  payments.forEach((p, idx) => {
    if (
      p.referenceType === 'supplier_advance_deposit' ||
      p.referenceType === 'supplier_advance_refund' ||
      p.referenceType === 'advance_reversal' ||
      (p.paymentMethod as string) === 'supplier_advance'
    ) {
      return;
    }
    const pDate = extractDateOnly(p.date || p.createdAt);
    const dtStr = p.date || p.createdAt || pDate;
    rawEvents.push({
      id: `spay_${p.id}`,
      date: pDate,
      dateTime: dtStr,
      sortKey: `${p.createdAt || dtStr}_04_${idx}`,
      type: 'payment',
      typeLabel: 'Supplier Payment Made',
      reference: p.voucherNo + (p.referenceInvoice ? ` (${p.referenceInvoice})` : ''),
      paymentMethod: p.paymentMethod,
      amount: roundBHD(p.amount || 0),
      dueDelta: -roundBHD(p.amount || 0),
      advanceDelta: 0,
      statusTag: 'Paid',
      notes: p.notes || `Payment to ${supplier.companyName}`,
    });
  });

  // Purchase returns
  const returnsAndCreditNotes: PartyFullLedgerResult['returnsAndCreditNotes'] = [];
  purchaseReturnMovements.forEach((rm, idx) => {
    const rDate = extractDateOnly(rm.createdAt);
    const val = roundBHD(rm.totalValue || Math.abs(rm.quantity || 0) * (rm.unitCost || 0));
    rawEvents.push({
      id: `pret_${rm.id}`,
      date: rDate,
      dateTime: rm.createdAt,
      sortKey: `${rm.createdAt}_05_${idx}`,
      type: 'return_credit_note',
      typeLabel: 'Purchase Return',
      reference: rm.referenceNumber || `PR-${rm.id.slice(-6)}`,
      amount: val,
      dueDelta: -val,
      advanceDelta: 0,
      statusTag: 'Returned',
      notes: rm.notes || `Returned ${Math.abs(rm.quantity || 0)} x ${rm.productName}`,
    });
    returnsAndCreditNotes.push({
      id: rm.id,
      date: rDate,
      reference: rm.referenceNumber || rm.id,
      kind: 'Purchase Return',
      amount: val,
      linkedInvoice: rm.referenceNumber,
      notes: rm.notes,
      items: [
        {
          productName: rm.productName,
          sku: rm.sku,
          quantity: Math.abs(rm.quantity || 0),
          unitPrice: roundBHD(rm.unitCost || 0),
          discount: 0,
          total: val,
        },
      ],
    });
  });

  // Supplier Advances
  advances.forEach((adv, idx) => {
    const aDate = extractDateOnly(adv.date || adv.createdAt);
    const dtStr = adv.date || adv.createdAt || aDate;
    const amt = roundBHD(adv.amount || 0);

    let evType: PartyLedgerEventType = 'advance_in';
    let label = 'Advance Paid to Supplier';
    let advDelta = 0;
    let dueDelta = 0;

    if (adv.isReversal) {
      evType = 'advance_reversal';
      label = adv.type === 'refund' ? 'Advance Reversal (Offset Paid)' : 'Advance Reversal (Restore)';
      advDelta = adv.type === 'refund' ? -amt : amt;
    } else if (adv.type === 'deposit') {
      evType = 'advance_in';
      label = 'Advance Paid to Supplier';
      advDelta = amt;
    } else if (adv.type === 'deduction') {
      evType = 'advance_used';
      label = 'Advance Adjusted Against Purchase';
      advDelta = -amt;
      dueDelta = -amt;
    } else if (adv.type === 'refund') {
      evType = 'advance_refund';
      label = 'Advance Refunded by Supplier';
      advDelta = -amt;
    } else if (adv.type === 'correction') {
      evType = 'advance_correction';
      label = 'Supplier Advance Correction';
      advDelta = roundBHD((adv.balanceAfter || 0) - (adv.previousBalance || 0));
    }

    rawEvents.push({
      id: `sadv_${adv.id}`,
      date: aDate,
      dateTime: dtStr,
      sortKey: `${adv.createdAt || dtStr}_03_${idx}`,
      type: evType,
      typeLabel: label,
      reference: adv.purchaseNumber || adv.reference || adv.id.slice(-8).toUpperCase(),
      paymentMethod: adv.paymentMethod,
      amount: amt,
      dueDelta,
      advanceDelta: advDelta,
      statusTag: adv.status === 'reversed' ? 'Reversed' : adv.status === 'edited' ? 'Edited' : undefined,
      isReversal: adv.isReversal,
      isSuperseded: adv.status === 'reversed' || adv.status === 'edited',
      auditReason: adv.auditReason,
      sourceTxId: adv.id,
      sourcePartyKind: 'supplier',
      notes: adv.notes || label,
    });
  });

  rawEvents.sort((a, b) => {
    const dCmp = (a.date || '').localeCompare(b.date || '');
    if (dCmp !== 0) return dCmp;
    return a.sortKey.localeCompare(b.sortKey);
  });

  let runningDue = 0;
  let runningAdv = 0;
  let openingDueBalance = 0;
  let openingAdvanceBalance = 0;
  let openingCaptured = false;

  const withRunningAll: PartyLedgerEntry[] = rawEvents.map((ev) => {
    if (startDate && !openingCaptured && ev.date >= startDate) {
      openingDueBalance = roundBHD(Math.max(0, runningDue));
      openingAdvanceBalance = roundBHD(Math.max(0, runningAdv));
      openingCaptured = true;
    }
    runningDue = roundBHD(runningDue + ev.dueDelta);
    runningAdv = roundBHD(Math.max(0, runningAdv + ev.advanceDelta));
    return {
      ...ev,
      runningDueBalance: roundBHD(Math.max(0, runningDue)),
      runningAdvanceBalance: runningAdv,
    };
  });

  if (startDate && !openingCaptured) {
    openingDueBalance = roundBHD(Math.max(0, runningDue));
    openingAdvanceBalance = roundBHD(Math.max(0, runningAdv));
  }

  const filteredEntries = withRunningAll.filter((ev) => {
    if (startDate && ev.date && ev.date < startDate) return false;
    if (endDate && ev.date && ev.date > endDate) return false;
    if (typeFilter !== 'all') {
      if (typeFilter === 'purchases' && ev.type !== 'purchase') return false;
      if (typeFilter === 'payments' && ev.type !== 'payment') return false;
      if (typeFilter === 'returns' && ev.type !== 'return_credit_note') return false;
      if (
        typeFilter === 'advances' &&
        !['advance_in', 'advance_used', 'advance_refund', 'advance_reversal', 'advance_correction'].includes(ev.type)
      ) {
        return false;
      }
    }
    if (search) {
      const itemHit = (ev.items || []).some(
        (it) =>
          it.productName.toLowerCase().includes(search) ||
          (it.sku || '').toLowerCase().includes(search) ||
          (it.imei || '').toLowerCase().includes(search)
      );
      const textHit =
        ev.reference.toLowerCase().includes(search) ||
        ev.typeLabel.toLowerCase().includes(search) ||
        (ev.notes || '').toLowerCase().includes(search) ||
        (ev.paymentMethod || '').toLowerCase().includes(search);
      if (!itemHit && !textHit) return false;
    }
    return true;
  });

  const closingDueBalance =
    filteredEntries.length > 0
      ? filteredEntries[filteredEntries.length - 1].runningDueBalance
      : openingDueBalance;
  const closingAdvanceBalance =
    filteredEntries.length > 0
      ? filteredEntries[filteredEntries.length - 1].runningAdvanceBalance
      : openingAdvanceBalance;

  const authoritativePayable = roundBHD(Math.max(0, supplier.dueBalance ?? supplier.balanceDue ?? 0));
  const authoritativeAdv = roundBHD(Math.max(0, supplier.advanceBalance || 0));
  const isUnfilteredAll = !startDate && !endDate && typeFilter === 'all' && !search;

  const filteredPurchases = purchases.filter((po) => {
    const d = extractDateOnly(po.date || po.createdAt);
    if (startDate && d && d < startDate) return false;
    if (endDate && d && d > endDate) return false;
    return true;
  });

  return {
    openingDueBalance: roundBHD(Math.max(0, openingDueBalance)),
    openingAdvanceBalance: roundBHD(Math.max(0, openingAdvanceBalance)),
    closingDueBalance: isUnfilteredAll ? authoritativePayable : roundBHD(Math.max(0, closingDueBalance)),
    closingAdvanceBalance: isUnfilteredAll ? authoritativeAdv : roundBHD(Math.max(0, closingAdvanceBalance)),
    periodBilledTotal: roundBHD(
      filteredEntries.filter((e) => e.type === 'purchase').reduce((s, e) => s + e.amount, 0)
    ),
    periodPaymentsTotal: roundBHD(
      filteredEntries.filter((e) => e.type === 'payment').reduce((s, e) => s + e.amount, 0)
    ),
    periodReturnsTotal: roundBHD(
      filteredEntries.filter((e) => e.type === 'return_credit_note').reduce((s, e) => s + e.amount, 0)
    ),
    periodAdvanceInTotal: roundBHD(
      filteredEntries
        .filter((e) => e.type === 'advance_in' && !e.isReversal && !e.isSuperseded)
        .reduce((s, e) => s + e.amount, 0)
    ),
    periodAdvanceUsedTotal: roundBHD(
      filteredEntries.filter((e) => e.type === 'advance_used').reduce((s, e) => s + e.amount, 0)
    ),
    periodAdvanceRefundTotal: roundBHD(
      filteredEntries
        .filter((e) => e.type === 'advance_refund' && !e.isReversal && !e.isSuperseded)
        .reduce((s, e) => s + e.amount, 0)
    ),
    totalSalesOrPurchasesCount: filteredPurchases.length,
    totalPiecesCount: filteredPurchases.reduce(
      (sum, po) => sum + (po.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
      0
    ),
    entries: filteredEntries,
    sales: [],
    purchases: filteredPurchases,
    returnsAndCreditNotes,
    payments,
    advances,
  };
}

export function buildAllAdvancesLedger(
  state: Readonly<DatabaseState>,
  options?: {
    partyKindFilter?: 'all' | 'customer' | 'supplier';
    txTypeFilter?: 'all' | 'deposit' | 'deduction' | 'refund' | 'correction';
    statusFilter?: 'all' | 'active' | 'edited' | 'reversed';
    startDate?: string;
    endDate?: string;
    searchQuery?: string;
    shopId?: string;
  }
): {
  rows: CombinedAdvanceLedgerRow[];
  totalCustomerAdvancesHeld: number;
  totalSupplierAdvancesPaid: number;
  totalAdvanceUsed: number;
} {
  const targetShop = options?.shopId ?? state.activeShopId;
  const rows: CombinedAdvanceLedgerRow[] = [];

  (state.customer_advances || [])
    .filter((ca) => belongsToPartyShop(ca.shopId, targetShop))
    .forEach((ca) => {
      const d = extractDateOnly(ca.date || ca.createdAt);
      const isRestore =
        ca.type === 'refund' &&
        ca.paymentMethod === 'customer_advance' &&
        Boolean(ca.invoiceId || ca.invoiceNumber);
      const label = ca.isReversal
        ? 'Reversal Entry'
        : ca.type === 'deposit'
        ? 'Customer Advance Received'
        : ca.type === 'deduction'
        ? 'Applied to Sales Invoice'
        : isRestore
        ? 'Restored from Refunded Invoice'
        : ca.type === 'refund'
        ? 'Advance Refunded to Customer'
        : 'Manual Correction';

      rows.push({
        id: ca.id,
        partyKind: 'customer',
        partyId: ca.customerId,
        partyName: ca.customerName,
        partyPhone: ca.customerPhone,
        shopId: ca.shopId,
        date: d,
        dateTime: ca.date || ca.createdAt,
        type: ca.type,
        typeLabel: label,
        amount: roundBHD(ca.amount || 0),
        previousBalance: roundBHD(ca.previousBalance || 0),
        balanceAfter: roundBHD(ca.balanceAfter || 0),
        paymentMethod: ca.paymentMethod,
        reference: ca.invoiceNumber || ca.reference || ca.id.slice(-8).toUpperCase(),
        notes: ca.notes,
        processedBy: ca.cashierName,
        status: ca.status || 'active',
        isReversal: ca.isReversal,
        reversedTransactionId: ca.reversedTransactionId,
        reversedByTransactionId: ca.reversedByTransactionId,
        editedFromTransactionId: ca.editedFromTransactionId,
        auditReason: ca.auditReason,
        raw: ca,
      });
    });

  (state.supplier_advances || [])
    .filter((sa) => belongsToPartyShop(sa.shopId, targetShop))
    .forEach((sa) => {
      const d = extractDateOnly(sa.date || sa.createdAt);
      const label = sa.isReversal
        ? 'Reversal Entry'
        : sa.type === 'deposit'
        ? 'Advance Paid to Supplier'
        : sa.type === 'deduction'
        ? 'Applied to Purchase Bill'
        : sa.type === 'refund'
        ? 'Refund Received from Supplier'
        : 'Manual Correction';

      rows.push({
        id: sa.id,
        partyKind: 'supplier',
        partyId: sa.supplierId,
        partyName: sa.supplierName,
        partyPhone: sa.supplierPhone,
        shopId: sa.shopId,
        date: d,
        dateTime: sa.date || sa.createdAt,
        type: sa.type,
        typeLabel: label,
        amount: roundBHD(sa.amount || 0),
        previousBalance: roundBHD(sa.previousBalance || 0),
        balanceAfter: roundBHD(sa.balanceAfter || 0),
        paymentMethod: sa.paymentMethod,
        reference: sa.purchaseNumber || sa.reference || sa.id.slice(-8).toUpperCase(),
        notes: sa.notes,
        processedBy: sa.processedByName,
        status: sa.status || 'active',
        isReversal: sa.isReversal,
        reversedTransactionId: sa.reversedTransactionId,
        reversedByTransactionId: sa.reversedByTransactionId,
        editedFromTransactionId: sa.editedFromTransactionId,
        auditReason: sa.auditReason,
        raw: sa,
      });
    });

  rows.sort((a, b) => (b.dateTime || '').localeCompare(a.dateTime || ''));

  const search = (options?.searchQuery || '').trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (options?.partyKindFilter && options.partyKindFilter !== 'all' && r.partyKind !== options.partyKindFilter) {
      return false;
    }
    if (options?.txTypeFilter && options.txTypeFilter !== 'all' && r.type !== options.txTypeFilter) {
      return false;
    }
    if (options?.statusFilter && options.statusFilter !== 'all' && r.status !== options.statusFilter) {
      return false;
    }
    if (options?.startDate && r.date && r.date < options.startDate) return false;
    if (options?.endDate && r.date && r.date > options.endDate) return false;
    if (search) {
      const hay = `${r.partyName} ${r.partyPhone || ''} ${r.reference || ''} ${r.notes || ''} ${r.typeLabel}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const totalCustomerAdvancesHeld = roundBHD(
    (state.customers || [])
      .filter((c) => belongsToPartyShop(c.shopId, targetShop) && c.status !== 'archived' && c.status !== 'inactive')
      .reduce((sum, c) => sum + Math.max(0, c.advanceBalance || 0), 0)
  );
  const totalSupplierAdvancesPaid = roundBHD(
    (state.suppliers || [])
      .filter((s) => belongsToPartyShop(s.shopId, targetShop) && s.status !== 'archived' && s.status !== 'inactive')
      .reduce((sum, s) => sum + Math.max(0, s.advanceBalance || 0), 0)
  );
  const totalAdvanceUsed = roundBHD(
    rows
      .filter((r) => r.type === 'deduction' && r.status === 'active')
      .reduce((sum, r) => sum + r.amount, 0)
  );

  return {
    rows: filtered,
    totalCustomerAdvancesHeld,
    totalSupplierAdvancesPaid,
    totalAdvanceUsed,
  };
}
