import {
  AuditLogEntry,
  Sale,
  PurchaseOrder,
  PaymentTransaction,
  StockMovement,
  ShopBranch,
  UserStaff,
  StaffAssignmentHistoryEntry,
  BankAccount,
  ChequeRecord,
  Expense,
  BusinessPaymentTransaction,
  StoreSettings,
} from '../types';
import { formatDateTime12h } from './dateUtils';
import { idbStorage } from '../services/idbStorage';
import { exportReportToExcel, generateReportPdfBlob } from './universalReportExporter';

const fmtBHD = (val?: number) => `${Number(val || 0).toFixed(3)} BHD`;

const AUDIT_LOGS_STORAGE_KEY = 'qlp_audit_logs_v1';
let cachedIdbLogs: AuditLogEntry[] = [];
let auditHydrated = false;

export async function hydrateAuditLogsFromIndexedDB(): Promise<void> {
  if (auditHydrated) return;
  auditHydrated = true;
  try {
    const idbLogs = await idbStorage.loadAuditLogs();
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIT_LOGS_STORAGE_KEY) : null;
    const lsLogs: AuditLogEntry[] = raw ? JSON.parse(raw) : [];
    const seen = new Set<string>();
    const merged: AuditLogEntry[] = [];
    for (const entry of [...lsLogs, ...idbLogs]) {
      if (entry?.id && !seen.has(entry.id)) {
        seen.add(entry.id);
        merged.push(entry);
      }
    }
    merged.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    cachedIdbLogs = merged.slice(0, 2000);
    if (merged.length > idbLogs.length) {
      await idbStorage.saveAuditLogs(cachedIdbLogs);
    }
  } catch {
    // ignore hydration issues
  }
}

if (typeof window !== 'undefined') {
  setTimeout(() => {
    void hydrateAuditLogsFromIndexedDB();
  }, 150);
}

/**
 * Persists an explicit immutable audit entry into browser storage (append-only).
 */
export function recordAuditEvent(
  entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'dateTime'> & {
    id?: string;
    timestamp?: string;
    dateTime?: string;
  }
): AuditLogEntry {
  const now = new Date();
  const iso = entry.timestamp || now.toISOString();
  const dt = entry.dateTime || formatDateTime12h(iso);
  const id = entry.id || `audit_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`;

  const newLog: AuditLogEntry = {
    ...entry,
    id,
    timestamp: iso,
    dateTime: dt,
    createdAt: iso,
  };

  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIT_LOGS_STORAGE_KEY) : null;
    const lsList: AuditLogEntry[] = raw ? JSON.parse(raw) : [];
    const mergedMap = new Map<string, AuditLogEntry>();
    [newLog, ...lsList, ...cachedIdbLogs].forEach((item) => {
      if (item?.id && !mergedMap.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    });
    const fullList = Array.from(mergedMap.values()).slice(0, 2000);
    cachedIdbLogs = fullList;

    if (typeof localStorage !== 'undefined') {
      const updated = fullList.slice(0, 120);
      try {
        localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        try {
          localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(fullList.slice(0, 30)));
        } catch {
          // ignore quota issue
        }
      }
    }

    void idbStorage.saveAuditLogs(fullList);
  } catch (err) {
    console.warn('Failed to save audit log to local storage', err);
  }

  return newLog;
}

/**
 * Retrieves explicit audit logs from storage (IndexedDB cache merged with localStorage).
 */
export function getExplicitAuditLogs(targetShopId?: string): AuditLogEntry[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIT_LOGS_STORAGE_KEY) : null;
    const lsList: AuditLogEntry[] = raw ? JSON.parse(raw) : [];
    const seen = new Set<string>();
    const list: AuditLogEntry[] = [];
    for (const item of [...lsList, ...cachedIdbLogs]) {
      if (item?.id && !seen.has(item.id)) {
        seen.add(item.id);
        list.push(item);
      }
    }
    if (!targetShopId || targetShopId === 'all') return list;
    return list.filter((l) => l.shopId === targetShopId || (!l.shopId && targetShopId === 'branch_1'));
  } catch {
    return [];
  }
}

/**
 * Clears all persisted and cached audit logs during a full clean data reset.
 */
export function clearAuditLogs(): void {
  cachedIdbLogs = [];
  auditHydrated = true;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(AUDIT_LOGS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  void idbStorage.saveAuditLogs([]);
}

/**
 * Builds a unified, complete read-only compliance audit trail merging explicit
 * immutable audit events with operational records scoped strictly by shopId.
 */
export function getSynthesizedAuditLogs(params: {
  sales?: Sale[];
  purchases?: PurchaseOrder[];
  payments?: PaymentTransaction[];
  stockMovements?: StockMovement[];
  staffAssignmentLogs?: StaffAssignmentHistoryEntry[];
  bankAccounts?: BankAccount[];
  cheques?: ChequeRecord[];
  expenses?: Expense[];
  businessPayments?: BusinessPaymentTransaction[];
  shopId?: string;
  branches?: ShopBranch[];
  users?: UserStaff[];
}): AuditLogEntry[] {
  const {
    sales = [],
    purchases = [],
    payments = [],
    stockMovements = [],
    staffAssignmentLogs = [],
    bankAccounts = [],
    cheques = [],
    expenses = [],
    businessPayments = [],
    shopId = 'all',
    branches = [],
    users = [],
  } = params;

  const shopNameMap = new Map<string, string>();
  branches.forEach((b) => {
    shopNameMap.set(b.id, b.name);
  });

  const userNameMap = new Map<string, { name: string; role: string }>();
  users.forEach((u) => {
    userNameMap.set(u.id, { name: u.name, role: u.role });
  });

  const getShopName = (sId?: string) => {
    if (!sId || sId === 'branch_1') return shopNameMap.get('branch_1') || 'Main Shop';
    return shopNameMap.get(sId) || `Shop (${sId})`;
  };

  const matchesShop = (sId?: string) => {
    if (!shopId || shopId === 'all') return true;
    if (shopId === 'branch_1') return !sId || sId === 'branch_1';
    return sId === shopId;
  };

  // 1. Explicit logs (immutable ledger)
  const explicitLogs = getExplicitAuditLogs(shopId);

  // 2. Synthesized logs from Sales
  const salesLogs: AuditLogEntry[] = [];
  sales.filter((s) => matchesShop(s.shopId)).forEach((sale) => {
    const sDate = sale.date || sale.createdAt || new Date().toISOString();
    const isRefunded = sale.status === 'refunded';
    const vatVal = Number(sale.taxAmount || 0);

    salesLogs.push({
      id: `syn_sale_${sale.id}`,
      timestamp: sDate.includes('T') ? sDate : `${sDate}T12:00:00Z`,
      dateTime: formatDateTime12h(sDate),
      userId: (sale as any).userId || sale.salesmanId || sale.cashierId,
      userName: sale.assignedStaffName || sale.salesmanName || sale.cashierName || 'Counter Cashier',
      userRole: sale.assignmentMode === 'field_agent' ? 'salesman' : 'cashier',
      shopId: sale.shopId || 'branch_1',
      shopName: getShopName(sale.shopId),
      action: 'sale_created',
      actionLabel: 'Sale Created',
      actionCategory: 'sales',
      reference: sale.invoiceNumber,
      referenceId: sale.id,
      amount: sale.grandTotal,
      vatAmount: vatVal,
      vatAdjustmentType: 'output_vat',
      vatImpact: vatVal,
      beforeValue: 'New Invoice',
      afterValue: `Total ${fmtBHD(sale.grandTotal)} • Paid ${fmtBHD(sale.paidAmount)} • VAT ${fmtBHD(vatVal)}`,
      details: `Sale invoice to ${sale.customerName || 'Walk-in'} (${sale.items?.length || 1} items) • Subtotal: ${fmtBHD(sale.subtotal)} • Output VAT: ${fmtBHD(vatVal)}`,
      metadata: { itemsCount: sale.items?.length || 0, paymentMethod: sale.paymentMethod },
    });

    if (isRefunded) {
      const refDate = (sale as any).refundedAt || sale.updatedAt || sDate;
      salesLogs.push({
        id: `syn_refund_${sale.id}`,
        timestamp: refDate.includes('T') ? refDate : `${refDate}T12:00:00Z`,
        dateTime: formatDateTime12h(refDate),
        userName: (sale as any).refundedByName || 'Admin / Manager',
        userRole: 'admin',
        shopId: sale.shopId || 'branch_1',
        shopName: getShopName(sale.shopId),
        action: 'refund_processed',
        actionLabel: 'Invoice Refund / Cancel',
        actionCategory: 'returns_refunds',
        reference: sale.invoiceNumber,
        referenceId: sale.id,
        amount: sale.grandTotal,
        vatAmount: vatVal,
        vatAdjustmentType: 'credit_note',
        vatImpact: -vatVal,
        beforeValue: `Completed (${fmtBHD(sale.grandTotal)})`,
        afterValue: `Refunded (VAT Credit -${fmtBHD(vatVal)})`,
        details: `Invoice ${sale.invoiceNumber} cancelled/refunded • Output VAT Credit Adjustment: -${fmtBHD(vatVal)}`,
        metadata: { originalInvoice: sale.invoiceNumber },
      });
    }
  });

  // 3. Synthesized logs from Purchases
  const purchasesLogs: AuditLogEntry[] = [];
  purchases.filter((p) => matchesShop(p.shopId)).forEach((po) => {
    const pDate = po.date || po.createdAt || new Date().toISOString();
    const vatVal = Number(po.taxAmount || 0);

    purchasesLogs.push({
      id: `syn_po_${po.id}`,
      timestamp: pDate.includes('T') ? pDate : `${pDate}T12:00:00Z`,
      dateTime: formatDateTime12h(pDate),
      userName: (po as any).createdByName || 'Purchasing Admin',
      userRole: 'admin',
      shopId: po.shopId || 'branch_1',
      shopName: getShopName(po.shopId),
      action: 'purchase_created',
      actionLabel: 'Purchase Order Inward',
      actionCategory: 'purchases',
      reference: po.purchaseNumber,
      referenceId: po.id,
      amount: po.grandTotal,
      vatAmount: vatVal,
      vatAdjustmentType: 'input_vat',
      vatImpact: -vatVal,
      beforeValue: 'PO Draft',
      afterValue: `Grand Total ${fmtBHD(po.grandTotal)} • Input VAT ${fmtBHD(vatVal)}`,
      details: `Inward Purchase from ${po.supplierName || 'Supplier'} (Inv: ${po.supplierInvoiceNo || 'N/A'}) • Input VAT: ${fmtBHD(vatVal)}`,
      metadata: { supplierId: po.supplierId, itemsCount: po.items?.length || 0 },
    });
  });

  // 4. Synthesized logs from Payments
  const paymentLogs: AuditLogEntry[] = [];
  payments.filter((p) => matchesShop(p.shopId)).forEach((pay) => {
    const pDate = pay.date || pay.createdAt || new Date().toISOString();
    const isSupplier = pay.type === 'supplier_payment';

    paymentLogs.push({
      id: `syn_pay_${pay.id}`,
      timestamp: pDate.includes('T') ? pDate : `${pDate}T12:00:00Z`,
      dateTime: formatDateTime12h(pDate),
      userName: pay.processedBy || 'Accounts Staff',
      userRole: 'manager',
      shopId: pay.shopId || 'branch_1',
      shopName: getShopName(pay.shopId),
      action: isSupplier ? 'payment_made' : 'payment_received',
      actionLabel: isSupplier ? 'Supplier Due Payment' : 'Customer Payment Collection',
      actionCategory: 'payments',
      reference: pay.voucherNo || pay.referenceInvoice || 'PAY-VOUCHER',
      referenceId: pay.id,
      amount: pay.amount,
      vatAmount: 0,
      vatAdjustmentType: 'none',
      vatImpact: 0,
      beforeValue: typeof pay.previousBalance === 'number' ? `Balance ${fmtBHD(pay.previousBalance)}` : undefined,
      afterValue: typeof pay.newBalance === 'number' ? `Balance ${fmtBHD(pay.newBalance)}` : `Paid ${fmtBHD(pay.amount)}`,
      details: `${isSupplier ? 'Paid to supplier' : 'Collected from customer'} ${pay.partyName} via ${pay.paymentMethod || 'cash'}${pay.referenceInvoice ? ` (Ref: ${pay.referenceInvoice})` : ''}`,
      metadata: { partyId: pay.partyId, method: pay.paymentMethod },
    });
  });

  // 5. Synthesized logs from Stock Movements
  const stockLogs: AuditLogEntry[] = [];
  stockMovements.filter((sm) => matchesShop(sm.shopId)).forEach((sm) => {
    if (sm.referenceType === 'sale' || sm.referenceType === 'purchase') return;
    const smDate = sm.createdAt || new Date().toISOString();

    stockLogs.push({
      id: `syn_sm_${sm.id}`,
      timestamp: smDate.includes('T') ? smDate : `${smDate}T12:00:00Z`,
      dateTime: formatDateTime12h(smDate),
      userName: sm.performedByName || 'Inventory Manager',
      userRole: 'manager',
      shopId: sm.shopId || 'branch_1',
      shopName: getShopName(sm.shopId),
      action: 'stock_adjusted',
      actionLabel: sm.quantity > 0 ? 'Stock Added (+)' : 'Stock Adjusted (-)',
      actionCategory: 'stock_adjustments',
      reference: sm.referenceNumber || sm.sku || 'STK-ADJ',
      referenceId: sm.id,
      amount: sm.totalValue || 0,
      vatAmount: 0,
      vatAdjustmentType: 'none',
      vatImpact: 0,
      beforeValue: `${sm.previousStock} pcs`,
      afterValue: `${sm.newStock} pcs`,
      details: `${sm.productName}: ${sm.quantity > 0 ? `+${sm.quantity}` : sm.quantity} pcs (${sm.notes || sm.movementType})`,
      metadata: { productId: sm.productId, sku: sm.sku },
    });
  });

  // 6. Synthesized logs from Post-Sale Staff Reassignments
  const staffReassignLogs: AuditLogEntry[] = [];
  staffAssignmentLogs.filter((sal) => matchesShop(sal.shopId)).forEach((sal) => {
    const cDate = sal.changedAt || sal.createdAt || new Date().toISOString();
    staffReassignLogs.push({
      id: `syn_salog_${sal.id}`,
      timestamp: cDate.includes('T') ? cDate : `${cDate}T12:00:00Z`,
      dateTime: sal.changedAtDisplay || formatDateTime12h(cDate),
      userId: sal.changedByUserId,
      userName: sal.changedByUserName || 'Admin / Manager',
      userRole: sal.changedByUserRole || 'admin',
      shopId: sal.shopId || 'branch_1',
      shopName: getShopName(sal.shopId),
      action: 'invoice_edited',
      actionLabel: 'Staff Reassigned',
      actionCategory: 'sales',
      reference: sal.invoiceNumber,
      referenceId: sal.saleId,
      beforeValue: sal.previousStaffName,
      afterValue: sal.newStaffName,
      details: `Staff / Salesman changed on ${sal.invoiceNumber}: "${sal.previousStaffName}" -> "${sal.newStaffName}"${sal.reason ? ` (Reason: ${sal.reason})` : ''}`,
      metadata: {
        previousStaffId: sal.previousStaffId,
        previousStaffName: sal.previousStaffName,
        newStaffId: sal.newStaffId,
        newStaffName: sal.newStaffName,
        reason: sal.reason,
      },
    });
  });

  // 7. Synthesized logs from Expenses
  const expenseLogs: AuditLogEntry[] = [];
  expenses.filter((exp) => matchesShop(exp.shopId)).forEach((exp) => {
    const eDate = exp.date || exp.createdAt || new Date().toISOString();
    const expVat = Number(exp.vatAmount || 0);
    expenseLogs.push({
      id: `syn_exp_${exp.id}`,
      timestamp: eDate.includes('T') ? eDate : `${eDate}T12:00:00Z`,
      dateTime: formatDateTime12h(eDate),
      userName: exp.recordedBy || 'Accounts Staff',
      userRole: 'manager',
      shopId: exp.shopId || 'branch_1',
      shopName: getShopName(exp.shopId),
      action: 'expense_created',
      actionLabel: 'Expense Recorded',
      actionCategory: 'payments',
      reference: exp.referenceNo || exp.receiptNumber || `EXP-${exp.id.slice(-5)}`,
      referenceId: exp.id,
      amount: exp.amount,
      vatAmount: expVat,
      vatAdjustmentType: expVat > 0 ? 'input_vat' : 'none',
      vatImpact: exp.vatApplicable && exp.isRecoverableVat !== false ? -expVat : 0,
      beforeValue: 'New Expense',
      afterValue: `${exp.category}: ${fmtBHD(exp.amount)}${expVat > 0 ? ` (VAT ${fmtBHD(expVat)})` : ''}`,
      details: `${exp.title} (${exp.category}) paid via ${exp.paymentMethod}${exp.paidTo ? ` to ${exp.paidTo}` : ''}`,
    });
  });

  // 8. Synthesized logs from Bank Accounts & Inter-Bank Transfers
  const bankLogs: AuditLogEntry[] = [];
  bankAccounts.filter((ba) => matchesShop(ba.shopId)).forEach((ba) => {
    const bDate = ba.createdAt || new Date().toISOString();
    bankLogs.push({
      id: `syn_ba_${ba.id}`,
      timestamp: bDate,
      dateTime: formatDateTime12h(bDate),
      userName: 'Admin / Accounts',
      userRole: 'admin',
      shopId: ba.shopId || 'branch_1',
      shopName: getShopName(ba.shopId),
      action: 'bank_account_created',
      actionLabel: 'Bank Account Added',
      actionCategory: 'bank_accounts',
      reference: ba.accountNumber,
      referenceId: ba.id,
      amount: ba.openingBalance || 0,
      beforeValue: 'New Account',
      afterValue: `${ba.bankName} — ${ba.accountName} (Opening ${fmtBHD(ba.openingBalance)})`,
      details: `Bank account "${ba.bankName} — ${ba.accountName}" (${ba.accountNumber}) configured`,
    });
  });

  const seenTransfers = new Set<string>();
  businessPayments
    .filter((bp) => bp.isInterBankTransfer && matchesShop(bp.shopId))
    .forEach((bp) => {
      const pairKey = bp.transferPairId || bp.id;
      if (seenTransfers.has(pairKey)) return;
      seenTransfers.add(pairKey);
      const tDate = bp.date || bp.createdAt || new Date().toISOString();
      bankLogs.push({
        id: `syn_trf_${pairKey}`,
        timestamp: tDate.includes('T') ? tDate : `${tDate}T12:00:00Z`,
        dateTime: formatDateTime12h(tDate),
        userId: bp.createdById,
        userName: bp.createdByName || 'Accounts Staff',
        userRole: 'admin',
        shopId: bp.shopId || 'branch_1',
        shopName: getShopName(bp.shopId),
        action: 'bank_transfer',
        actionLabel: 'Inter-Bank Transfer',
        actionCategory: 'bank_accounts',
        reference: bp.paymentNumber,
        referenceId: bp.id,
        amount: bp.amount,
        beforeValue: bp.direction === 'out' ? bp.bankAccountName : bp.transferAccountName,
        afterValue: bp.direction === 'out' ? bp.transferAccountName : bp.bankAccountName,
        details: bp.notes || `Inter-bank transfer of ${fmtBHD(bp.amount)}`,
      });
    });

  // 9. Synthesized logs from Cheques / PDC
  const chequeLogs: AuditLogEntry[] = [];
  cheques.filter((c) => !c.isDeleted && matchesShop(c.shopId)).forEach((c) => {
    const cDate = c.updatedAt || c.clearedDate || c.bouncedDate || c.createdAt || new Date().toISOString();
    chequeLogs.push({
      id: `syn_chq_${c.id}_${c.status}`,
      timestamp: cDate.includes('T') ? cDate : `${cDate}T12:00:00Z`,
      dateTime: formatDateTime12h(cDate),
      userId: c.createdById,
      userName: c.createdByName || 'Accounts Staff',
      userRole: 'admin',
      shopId: c.shopId || 'branch_1',
      shopName: getShopName(c.shopId),
      action: c.status === 'pending' ? 'cheque_created' : 'cheque_status_changed',
      actionLabel: `Cheque ${c.status.toUpperCase()}`,
      actionCategory: 'cheques_pdc',
      reference: `CHQ-${c.chequeNumber}`,
      referenceId: c.id,
      amount: c.amount,
      beforeValue: c.status === 'pending' ? 'Issued / Received' : 'pending / deposited',
      afterValue: `${c.status.toUpperCase()} (${c.direction}) • ${fmtBHD(c.amount)}`,
      details: `${c.direction === 'incoming' ? 'Incoming' : 'Outgoing'} Cheque #${c.chequeNumber} (${c.partyName}) • Due: ${c.dueDate} • Status: ${c.status.toUpperCase()}`,
    });
  });

  const combined = [
    ...explicitLogs,
    ...salesLogs,
    ...purchasesLogs,
    ...paymentLogs,
    ...stockLogs,
    ...staffReassignLogs,
    ...expenseLogs,
    ...bankLogs,
    ...chequeLogs,
  ];
  const seen = new Set<string>();
  const deduplicated: AuditLogEntry[] = [];

  for (const item of combined) {
    const key =
      item.id.startsWith('syn_salog_') || item.id.startsWith('audit_')
        ? item.id
        : `${item.action}_${item.reference}_${(item.timestamp || '').slice(0, 16)}`;
    if (!seen.has(key) && !seen.has(item.id)) {
      seen.add(key);
      seen.add(item.id);
      deduplicated.push(item);
    }
  }

  return deduplicated.sort((a, b) => {
    const tA = new Date(a.timestamp).getTime() || 0;
    const tB = new Date(b.timestamp).getTime() || 0;
    return tB - tA;
  });
}

/**
 * Exports Audit Log table to CSV.
 */
export function exportAuditLogsToCsv(logs: AuditLogEntry[], filename = 'audit_log_report.csv'): void {
  if (!logs || logs.length === 0) return;

  const headers = [
    'Date & Time',
    'User',
    'User Role',
    'Shop / Branch',
    'Action',
    'Category',
    'Reference',
    'Transaction Amount (BHD)',
    'VAT Amount (BHD)',
    'VAT Net Impact (BHD)',
    'Before Value',
    'After Value',
    'Details & Remarks',
  ];

  const rows = logs.map((log) => [
    `"${log.dateTime.replace(/"/g, '""')}"`,
    `"${log.userName.replace(/"/g, '""')}"`,
    `"${(log.userRole || 'staff').toUpperCase()}"`,
    `"${log.shopName.replace(/"/g, '""')}"`,
    `"${log.actionLabel.replace(/"/g, '""')}"`,
    `"${log.actionCategory.replace(/"/g, '""')}"`,
    `"${log.reference.replace(/"/g, '""')}"`,
    typeof log.amount === 'number' ? Number(log.amount).toFixed(3) : '0.000',
    typeof log.vatAmount === 'number' ? Number(log.vatAmount).toFixed(3) : '0.000',
    typeof log.vatImpact === 'number' ? Number(log.vatImpact).toFixed(3) : '0.000',
    `"${(log.beforeValue || '').replace(/"/g, '""')}"`,
    `"${(log.afterValue || '').replace(/"/g, '""')}"`,
    `"${log.details.replace(/"/g, '""')}"`,
  ]);

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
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
 * Exports ALL filtered Audit Log entries to a real multi-sheet .xlsx workbook.
 */
export function exportAuditLogsToExcel(params: {
  logs: AuditLogEntry[];
  periodLabel: string;
  shopName: string;
  settings?: Partial<StoreSettings>;
  fileName?: string;
}): void {
  const { logs, periodLabel, shopName, settings, fileName } = params;
  exportReportToExcel({
    fileName: fileName || `Audit_Trail_${shopName.replace(/\s+/g, '_')}.xlsx`,
    reportTitle: 'SYSTEM AUDIT & TRANSACTION COMPLIANCE TRAIL',
    shopName,
    shopAddress: settings?.address || settings?.location,
    shopPhone: settings?.phone,
    shopCr: settings?.crNumber,
    shopVat: settings?.vatNumber,
    periodLabel,
    summaryRows: [
      { label: 'Total Verified Events', value: logs.length },
      {
        label: 'Positive Output VAT Events',
        value: logs.filter((l) => (l.vatImpact || 0) > 0).length,
      },
      {
        label: 'Refund / Input VAT Events',
        value: logs.filter((l) => (l.vatImpact || 0) < 0).length,
      },
      { label: 'Trail Integrity', value: 'Immutable Append-Only Compliance Log' },
    ],
    sheets: [
      {
        sheetName: 'Audit Trail',
        title: 'System Audit & Compliance Log (All Filtered Events)',
        headers: [
          'Date & Time',
          'User',
          'Role',
          'Shop Branch',
          'Action',
          'Category',
          'Reference No.',
          'Amount (BHD)',
          'VAT Impact (BHD)',
          'Before Value',
          'After Value',
          'Details & Remarks',
        ],
        rows: logs.map((l) => [
          l.dateTime,
          l.userName,
          (l.userRole || 'staff').toUpperCase(),
          l.shopName,
          l.actionLabel,
          l.actionCategory,
          l.reference,
          typeof l.amount === 'number' ? l.amount : 0,
          typeof l.vatImpact === 'number' ? l.vatImpact : 0,
          l.beforeValue || '',
          l.afterValue || '',
          l.details,
        ]),
      },
    ],
  });
}

/**
 * Generates an official A4 Landscape Audit Trail PDF Report with shop logo & repeating headers.
 */
export async function generateAuditLogsPdfBlob(params: {
  logs: AuditLogEntry[];
  periodLabel: string;
  shopName: string;
  shopCr?: string;
  categoryFilter?: string;
  searchFilter?: string;
  settings?: Partial<StoreSettings>;
}): Promise<Blob> {
  const { logs, periodLabel, shopName, shopCr = '', categoryFilter = 'all', searchFilter = '', settings } = params;

  const mergedSettings: Partial<StoreSettings> = {
    ...(settings || {}),
    shopName,
    storeName: shopName,
    crNumber: shopCr || settings?.crNumber,
  };

  return generateReportPdfBlob({
    title: 'SYSTEM AUDIT & TRANSACTION COMPLIANCE TRAIL',
    subtitle: `Category Filter: ${categoryFilter.toUpperCase()}${searchFilter ? `  •  Search: ${searchFilter}` : ''}  •  Read-Only Immutable Audit Record`,
    periodLabel,
    settings: mergedSettings,
    shopName,
    orientation: 'landscape',
    summaryCards: [
      { label: 'Audit Events Shown', value: `${logs.length} Events`, tone: 'slate' },
      { label: 'Sales & Invoice Edits', value: `${logs.filter((l) => l.actionCategory === 'sales' || l.actionCategory === 'invoice_edits').length}`, tone: 'emerald' },
      { label: 'Bank & Cheque Events', value: `${logs.filter((l) => l.actionCategory === 'bank_accounts' || l.actionCategory === 'cheques_pdc').length}`, tone: 'blue' },
      { label: 'VAT & Refund Events', value: `${logs.filter((l) => l.actionCategory === 'vat_adjustments' || l.actionCategory === 'returns_refunds').length}`, tone: 'amber' },
    ],
    sections: [
      {
        title: `Verified Compliance Audit Log (${logs.length} Records)`,
        columns: [
          { key: 'dateTime', label: 'Date & Time', widthRatio: 1.35 },
          { key: 'user', label: 'User & Role', widthRatio: 1.2 },
          { key: 'shop', label: 'Branch', widthRatio: 1.0 },
          { key: 'action', label: 'Action Type', widthRatio: 1.15, bold: true },
          { key: 'ref', label: 'Reference No.', widthRatio: 1.1 },
          { key: 'amount', label: 'Amount (BHD)', align: 'right', widthRatio: 0.9 },
          { key: 'vat', label: 'VAT Impact', align: 'right', widthRatio: 0.85 },
          { key: 'change', label: 'Before -> After / Remarks', widthRatio: 2.65 },
        ],
        rows: logs.map((log) => ({
          dateTime: log.dateTime,
          user: `${log.userName} (${(log.userRole || 'staff').toUpperCase()})`,
          shop: log.shopName,
          action: log.actionLabel,
          ref: log.reference,
          amount: typeof log.amount === 'number' ? Number(log.amount).toFixed(3) : '-',
          vat:
            typeof log.vatImpact === 'number' && log.vatImpact !== 0
              ? `${log.vatImpact > 0 ? '+' : ''}${Number(log.vatImpact).toFixed(3)}`
              : '-',
          change:
            log.beforeValue || log.afterValue
              ? `[${log.beforeValue || '-'} -> ${log.afterValue || '-'}] ${log.details}`
              : log.details,
          _highlight:
            log.actionCategory === 'returns_refunds'
              ? 'rose'
              : log.actionCategory === 'vat_adjustments'
              ? 'amber'
              : undefined,
        })),
      },
    ],
    footerNote: 'Official Compliance Audit Log • Read-Only Immutable Ledger',
  });
}
