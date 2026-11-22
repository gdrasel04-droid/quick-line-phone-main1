import { jsPDF } from 'jspdf';
import {
  AuditLogEntry,
  AuditActionType,
  AuditActionCategory,
  Sale,
  PurchaseOrder,
  PaymentTransaction,
  StockMovement,
  ShopBranch,
  UserStaff,
  StaffAssignmentHistoryEntry,
} from '../types';
import { formatBHD } from '../services/storage';
import { formatDateTime12h } from './dateUtils';
import { idbStorage } from '../services/idbStorage';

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
 * Persists an explicit audit entry into browser storage.
 */
export function recordAuditEvent(entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'dateTime'> & { id?: string; timestamp?: string; dateTime?: string }): AuditLogEntry {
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
      // Keep last 100 explicit logs in localStorage to avoid 5MB quota overflow
      const updated = fullList.slice(0, 100);
      try {
        localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        try {
          localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(fullList.slice(0, 30)));
        } catch {
          // ignore
        }
      }
    }

    // Persist full 2000-entry trail in IndexedDB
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
 * Builds a unified, complete audit trail merging explicit audit events and
 * existing operational transactions (sales, purchases, invoice edits, returns/refunds,
 * payments, and stock movements) without requiring data migration.
 */
export function getSynthesizedAuditLogs(params: {
  sales?: Sale[];
  purchases?: PurchaseOrder[];
  payments?: PaymentTransaction[];
  stockMovements?: StockMovement[];
  staffAssignmentLogs?: StaffAssignmentHistoryEntry[];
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

  // 1. Explicit logs from localStorage
  const explicitLogs = getExplicitAuditLogs(shopId);

  // 2. Synthesized logs from Sales
  const salesLogs: AuditLogEntry[] = [];
  sales.filter((s) => matchesShop(s.shopId)).forEach((sale) => {
    const sDate = sale.date || sale.createdAt || new Date().toISOString();
    const isRefunded = sale.status === 'refunded';
    const vatVal = Number(sale.taxAmount || 0);

    // Regular sale creation entry
    salesLogs.push({
      id: `syn_sale_${sale.id}`,
      timestamp: sDate.includes('T') ? sDate : `${sDate}T12:00:00Z`,
      dateTime: formatDateTime12h(sDate),
      userId: (sale as any).userId || (sale as any).salesmanId,
      userName: (sale as any).salesmanName || (sale as any).staffName || 'Counter Cashier',
      userRole: 'salesman',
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
      details: `Sale invoice to ${sale.customerName || 'Walk-in'} (${sale.items?.length || 1} items) • Subtotal: ${formatBHD(sale.subtotal)} • Output VAT: ${formatBHD(vatVal)}`,
      metadata: { itemsCount: sale.items?.length || 0, paymentMethod: sale.paymentMethod },
    });

    // If invoice was refunded, add refund/return audit entry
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
        details: `Invoice ${sale.invoiceNumber} cancelled/refunded • Output VAT Credit Adjustment: -${formatBHD(vatVal)} BHD`,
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
      details: `Inward Purchase from ${po.supplierName || 'Supplier'} (Inv: ${po.supplierInvoiceNo || 'N/A'}) • Input VAT: ${formatBHD(vatVal)}`,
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
      details: `${isSupplier ? 'Paid to supplier' : 'Collected from customer'} ${pay.partyName} via ${pay.paymentMethod || 'cash'}${pay.referenceInvoice ? ` (Ref: ${pay.referenceInvoice})` : ''}`,
      metadata: { partyId: pay.partyId, method: pay.paymentMethod },
    });
  });

  // 5. Synthesized logs from Stock Movements (Manual adjustments, Damages)
  const stockLogs: AuditLogEntry[] = [];
  stockMovements.filter((sm) => matchesShop(sm.shopId)).forEach((sm) => {
    if (sm.referenceType === 'sale' || sm.referenceType === 'purchase') {
      // Already covered by sales and purchases logs
      return;
    }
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
      actionLabel: sm.movementType === 'adjustment_in' ? 'Stock Added (+)' : 'Stock Adjusted (-)',
      actionCategory: 'stock_adjustments',
      reference: sm.referenceNumber || sm.sku || 'STK-ADJ',
      referenceId: sm.id,
      amount: sm.totalValue || 0,
      vatAmount: 0,
      vatAdjustmentType: 'none',
      vatImpact: 0,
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

  // Combine all, avoid duplicates by id or reference + action
  const combined = [...explicitLogs, ...salesLogs, ...purchasesLogs, ...paymentLogs, ...stockLogs, ...staffReassignLogs];
  const seen = new Set<string>();
  const deduplicated: AuditLogEntry[] = [];

  for (const item of combined) {
    const key = item.id.startsWith('syn_salog_')
      ? item.id
      : `${item.action}_${item.reference}_${item.timestamp.slice(0, 16)}`;
    if (!seen.has(key) && !seen.has(item.id)) {
      seen.add(key);
      seen.add(item.id);
      deduplicated.push(item);
    }
  }

  // Sort newest first
  return deduplicated.sort((a, b) => {
    const tA = new Date(a.timestamp).getTime() || 0;
    const tB = new Date(b.timestamp).getTime() || 0;
    return tB - tA;
  });
}

/**
 * Exports Audit Log table to CSV / Excel compatible format.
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
    'VAT Adjustment Type',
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
    `"${(log.vatAdjustmentType || 'none').replace(/"/g, '""')}"`,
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
 * Generates an official A4 Audit Trail PDF Report.
 */
export async function generateAuditLogsPdfBlob(params: {
  logs: AuditLogEntry[];
  periodLabel: string;
  shopName: string;
  shopCr?: string;
  categoryFilter?: string;
  searchFilter?: string;
}): Promise<Blob> {
  const { logs, periodLabel, shopName, shopCr = '', categoryFilter = 'all', searchFilter = '' } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 297;
  const pageH = 210;
  const marginX = 10;
  const contentW = pageW - marginX * 2;
  const bottomLimit = pageH - 12;

  let y = 10;

  const drawHeader = (pageNum: number, totalPages: number) => {
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(marginX, y, contentW, 16, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text(`${shopName.toUpperCase()} — SYSTEM AUDIT & TRANSACTION COMPLIANCE TRAIL`, marginX + 4, y + 6.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    doc.text(
      `Period: ${periodLabel}   |   Filter: ${categoryFilter.toUpperCase()}${searchFilter ? ` (${searchFilter})` : ''}${shopCr ? `   |   CR: ${shopCr}` : ''}   |   Records: ${logs.length}`,
      marginX + 4,
      y + 12
    );

    doc.text(`Page ${pageNum} of ${totalPages}`, marginX + contentW - 4, y + 12, { align: 'right' });
    y += 19;

    // Table Header
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, contentW, 7, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);

    doc.text('Date & Time', marginX + 2, y + 4.8);
    doc.text('User & Role', marginX + 38, y + 4.8);
    doc.text('Shop Branch', marginX + 80, y + 4.8);
    doc.text('Action Type', marginX + 116, y + 4.8);
    doc.text('Reference No.', marginX + 158, y + 4.8);
    doc.text('Amount (BHD)', marginX + 196, y + 4.8, { align: 'right' });
    doc.text('VAT Impact', marginX + 224, y + 4.8, { align: 'right' });
    doc.text('Details & Audit Remarks', marginX + 230, y + 4.8);

    y += 7;
  };

  drawHeader(1, 1);

  logs.forEach((log, idx) => {
    const rowH = 6.2;
    if (y + rowH > bottomLimit) {
      doc.addPage();
      y = 10;
      drawHeader(doc.getNumberOfPages(), doc.getNumberOfPages());
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, contentW, rowH, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    doc.text(log.dateTime, marginX + 2, y + 4.2);

    doc.setFont('helvetica', 'bold');
    doc.text(log.userName.slice(0, 18), marginX + 38, y + 4.2);

    doc.setFont('helvetica', 'normal');
    doc.text(log.shopName.slice(0, 18), marginX + 80, y + 4.2);

    doc.setFont('helvetica', 'bold');
    if (log.actionCategory === 'returns_refunds') {
      doc.setTextColor(225, 29, 72);
    } else if (log.actionCategory === 'sales') {
      doc.setTextColor(4, 120, 87);
    } else if (log.actionCategory === 'vat_adjustments') {
      doc.setTextColor(146, 64, 14);
    } else {
      doc.setTextColor(30, 41, 59);
    }
    doc.text(log.actionLabel.slice(0, 22), marginX + 116, y + 4.2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(log.reference.slice(0, 18), marginX + 158, y + 4.2);

    const amtStr = typeof log.amount === 'number' ? Number(log.amount).toFixed(3) : '-';
    doc.text(amtStr, marginX + 196, y + 4.2, { align: 'right' });

    const vatStr = typeof log.vatImpact === 'number' && log.vatImpact !== 0
      ? `${log.vatImpact > 0 ? '+' : ''}${Number(log.vatImpact).toFixed(3)}`
      : '-';
    if (typeof log.vatImpact === 'number' && log.vatImpact > 0) {
      doc.setTextColor(4, 120, 87);
    } else if (typeof log.vatImpact === 'number' && log.vatImpact < 0) {
      doc.setTextColor(225, 29, 72);
    }
    doc.text(vatStr, marginX + 224, y + 4.2, { align: 'right' });

    doc.setTextColor(71, 85, 105);
    doc.text(log.details.slice(0, 42), marginX + 230, y + 4.2);

    y += rowH;
  });

  // Stamp total pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `QUICK BILL ERP Compliance Trail  •  Generated on ${new Date().toLocaleString()}  •  Page ${p} of ${totalPages}`,
      pageW / 2,
      pageH - 4,
      { align: 'center' }
    );
  }

  return doc.output('blob');
}
