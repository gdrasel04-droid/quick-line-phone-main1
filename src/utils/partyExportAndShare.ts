import {
  Customer,
  PurchaseOrder,
  Sale,
  StoreSettings,
  Supplier,
} from '../types';
import { formatBHD } from '../services/storage';
import {
  buildExcelWorkbookBuffer,
  downloadReportPdf,
  exportReportToExcel,
  generateReportPdfBlob,
  ReportExcelOptions,
  ReportPdfOptions,
} from './universalReportExporter';
import { normalizeWhatsAppNumber } from './whatsappInvoiceService';
import {
  CombinedAdvanceLedgerRow,
  CustomerSummaryMetrics,
  extractDateOnly,
  PartyFullLedgerResult,
  SupplierSummaryMetrics,
} from './partyLedgerEngine';

function deriveSaleStatusLabel(sale: Sale): string {
  if (sale.status === 'refunded') return 'Refunded';
  if ((sale.dueAmount || 0) > 0.0001) {
    return (sale.paidAmount || 0) > 0 ? 'Partial' : 'Due';
  }
  return 'Paid';
}

function derivePurchaseStatusLabel(po: PurchaseOrder): string {
  if (po.paymentStatus === 'paid') return 'Paid';
  if (po.paymentStatus === 'partial') return 'Partial';
  return 'Unpaid';
}

function sanitizeFileSlug(raw: string): string {
  return (raw || 'party')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'party';
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openExternalLinkSafely(url: string): boolean {
  if (typeof document === 'undefined') return false;
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return true;
}

// =========================================================
// INDIVIDUAL CUSTOMER PDF & EXCEL
// =========================================================

export function buildCustomerPdfOptions(params: {
  customer: Customer;
  summary: CustomerSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): ReportPdfOptions {
  const { customer, summary, ledger, periodLabel, settings } = params;
  const ledgerRows = [
    {
      date: ledger.entries[0]?.date || '-',
      type: 'Opening Balance',
      reference: '-',
      method: '-',
      amount: '-',
      dueChange: '-',
      advChange: '-',
      runningDue: formatBHD(ledger.openingDueBalance),
      runningAdv: formatBHD(ledger.openingAdvanceBalance),
      notes: 'Brought forward balance',
      _isSubtotal: true,
    },
    ...ledger.entries.map((e) => ({
      date: e.date || '-',
      type: e.typeLabel + (e.statusTag ? ` [${e.statusTag}]` : ''),
      reference: e.reference || '-',
      method: (e.paymentMethod || '-').toUpperCase(),
      amount: formatBHD(e.amount),
      dueChange: e.dueDelta === 0 ? '-' : `${e.dueDelta > 0 ? '+' : ''}${e.dueDelta.toFixed(3)}`,
      advChange: e.advanceDelta === 0 ? '-' : `${e.advanceDelta > 0 ? '+' : ''}${e.advanceDelta.toFixed(3)}`,
      runningDue: formatBHD(e.runningDueBalance),
      runningAdv: formatBHD(e.runningAdvanceBalance),
      notes: e.notes || '',
    })),
    {
      date: '-',
      type: 'Closing Balance',
      reference: '-',
      method: '-',
      amount: '-',
      dueChange: '-',
      advChange: '-',
      runningDue: formatBHD(ledger.closingDueBalance),
      runningAdv: formatBHD(ledger.closingAdvanceBalance),
      notes: 'Ending period balance',
      _isTotal: true,
    },
  ];

  const invoiceRows = ledger.sales.map((s) => ({
    date: extractDateOnly(s.date || s.createdAt) || '-',
    invoice: s.invoiceNumber,
    items: (s.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
    subtotal: formatBHD(s.subtotal || 0),
    discount: formatBHD(s.discount || 0),
    vat: formatBHD(s.taxAmount || 0),
    total: formatBHD(s.grandTotal || 0),
    paid: formatBHD(s.paidAmount || 0),
    due: formatBHD(s.dueAmount || 0),
    status: deriveSaleStatusLabel(s),
  }));

  const itemRows = ledger.sales.flatMap((s) =>
    (s.items || []).map((it) => ({
      date: extractDateOnly(s.date || s.createdAt) || '-',
      invoice: s.invoiceNumber,
      product: it.productName + (it.imei ? ` [IMEI: ${it.imei}]` : ''),
      qty: it.quantity || 0,
      unitPrice: formatBHD(it.unitPrice || it.sellingPrice || 0),
      discount: formatBHD(it.discount || 0),
      total: formatBHD(it.total || 0),
      warranty: it.warranty || '-',
    }))
  );

  const returnRows = ledger.returnsAndCreditNotes.map((r) => ({
    date: r.date || '-',
    reference: r.reference,
    kind: r.kind,
    linked: r.linkedInvoice || '-',
    amount: formatBHD(r.amount),
    notes: r.notes || '',
  }));

  const advanceRows = ledger.advances.map((a) => ({
    date: extractDateOnly(a.date || a.createdAt) || '-',
    type: a.type.toUpperCase() + (a.isReversal ? ' (REV)' : ''),
    status: (a.status || 'active').toUpperCase(),
    method: (a.paymentMethod || '-').toUpperCase(),
    reference: ('invoiceNumber' in a && a.invoiceNumber) || ('purchaseNumber' in a && a.purchaseNumber) || a.reference || '-',
    amount: formatBHD(a.amount || 0),
    prevBal: formatBHD(a.previousBalance || 0),
    afterBal: formatBHD(a.balanceAfter || 0),
    notes: a.auditReason ? `${a.notes || ''} | Reason: ${a.auditReason}` : a.notes || '',
  }));

  const detailsParts = [
    `Customer: ${customer.name}`,
    customer.phone ? `Mobile: ${customer.phone}` : null,
    customer.cprNumber ? `CPR: ${customer.cprNumber}` : null,
    customer.address ? `Address: ${customer.address}` : null,
    customer.email ? `Email: ${customer.email}` : null,
  ].filter(Boolean);

  return {
    title: `Customer Full History & Statement — ${customer.name}`,
    subtitle: `Official Account Statement • ${customer.status === 'archived' ? 'ARCHIVED ACCOUNT' : 'ACTIVE ACCOUNT'}`,
    periodLabel,
    settings,
    orientation: 'landscape',
    infoBanner: detailsParts.join('  |  '),
    fileName: `Customer_History_${sanitizeFileSlug(customer.name)}.pdf`,
    summaryCards: [
      { label: 'Total Invoices / Pcs', value: `${summary.salesCount} (${summary.totalPiecesBought} pcs)`, tone: 'blue' },
      { label: 'Total Purchased', value: formatBHD(summary.totalPurchased), tone: 'slate' },
      { label: 'Total Paid', value: formatBHD(summary.totalPaid), tone: 'emerald' },
      { label: 'Current Due', value: formatBHD(ledger.closingDueBalance), tone: ledger.closingDueBalance > 0 ? 'rose' : 'slate' },
      { label: 'Available Advance', value: formatBHD(ledger.closingAdvanceBalance), tone: ledger.closingAdvanceBalance > 0 ? 'indigo' : 'slate' },
    ],
    sections: [
      {
        title: '1. Chronological Running Balance Ledger',
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'type', label: 'Transaction', widthRatio: 1.5, bold: true },
          { key: 'reference', label: 'Reference', widthRatio: 1.3 },
          { key: 'method', label: 'Method', widthRatio: 0.85 },
          { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.9 },
          { key: 'dueChange', label: 'Due +/-', align: 'right', widthRatio: 0.8 },
          { key: 'advChange', label: 'Adv +/-', align: 'right', widthRatio: 0.8 },
          { key: 'runningDue', label: 'Run. Due', align: 'right', widthRatio: 0.95, bold: true },
          { key: 'runningAdv', label: 'Run. Adv', align: 'right', widthRatio: 0.95, bold: true },
          { key: 'notes', label: 'Notes', widthRatio: 1.4 },
        ],
        rows: ledgerRows,
      },
      {
        title: `2. Sales Invoices (${invoiceRows.length})`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'invoice', label: 'Invoice #', widthRatio: 1.3, bold: true },
          { key: 'items', label: 'Qty', align: 'right', widthRatio: 0.6 },
          { key: 'subtotal', label: 'Subtotal', align: 'right', widthRatio: 0.95 },
          { key: 'discount', label: 'Discount', align: 'right', widthRatio: 0.9 },
          { key: 'vat', label: 'VAT', align: 'right', widthRatio: 0.85 },
          { key: 'total', label: 'Total', align: 'right', widthRatio: 1.0, bold: true },
          { key: 'paid', label: 'Paid', align: 'right', widthRatio: 0.95 },
          { key: 'due', label: 'Due', align: 'right', widthRatio: 0.95 },
          { key: 'status', label: 'Status', widthRatio: 0.8 },
        ],
        rows: invoiceRows,
        emptyMessage: 'No sales invoices in this period.',
      },
      {
        title: `3. Item-Wise Purchase History (${itemRows.length} lines)`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'invoice', label: 'Invoice #', widthRatio: 1.2 },
          { key: 'product', label: 'Product / IMEI', widthRatio: 2.3, bold: true },
          { key: 'qty', label: 'Qty', align: 'right', widthRatio: 0.6 },
          { key: 'unitPrice', label: 'Unit Price', align: 'right', widthRatio: 0.95 },
          { key: 'discount', label: 'Disc.', align: 'right', widthRatio: 0.8 },
          { key: 'total', label: 'Line Total', align: 'right', widthRatio: 1.0, bold: true },
          { key: 'warranty', label: 'Warranty', widthRatio: 1.0 },
        ],
        rows: itemRows,
        emptyMessage: 'No purchased item lines in this period.',
      },
      {
        title: `4. Sales Returns & Credit Notes (${returnRows.length})`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'reference', label: 'Reference', widthRatio: 1.3, bold: true },
          { key: 'kind', label: 'Type', widthRatio: 1.2 },
          { key: 'linked', label: 'Linked Invoice', widthRatio: 1.2 },
          { key: 'amount', label: 'Credit Amount', align: 'right', widthRatio: 1.0 },
          { key: 'notes', label: 'Reason / Notes', widthRatio: 2.2 },
        ],
        rows: returnRows,
        emptyMessage: 'No returns or credit notes recorded.',
      },
      {
        title: `5. Advance Ledger History (${advanceRows.length})`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'type', label: 'Type', widthRatio: 1.2, bold: true },
          { key: 'status', label: 'Status', widthRatio: 0.8 },
          { key: 'method', label: 'Method', widthRatio: 0.9 },
          { key: 'reference', label: 'Ref / Invoice', widthRatio: 1.2 },
          { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.95 },
          { key: 'prevBal', label: 'Prev Bal', align: 'right', widthRatio: 0.95 },
          { key: 'afterBal', label: 'Bal After', align: 'right', widthRatio: 0.95 },
          { key: 'notes', label: 'Notes / Audit Reason', widthRatio: 1.9 },
        ],
        rows: advanceRows,
        emptyMessage: 'No advance deposit transactions recorded.',
      },
    ],
  };
}

export async function buildCustomerFullHistoryPdfBlob(params: {
  customer: Customer;
  summary: CustomerSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): Promise<Blob> {
  return generateReportPdfBlob(buildCustomerPdfOptions(params));
}

export async function downloadCustomerFullHistoryPdf(params: {
  customer: Customer;
  summary: CustomerSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): Promise<void> {
  await downloadReportPdf(buildCustomerPdfOptions(params));
}

export function buildCustomerFullHistoryExcelOptions(params: {
  customer: Customer;
  summary: CustomerSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): ReportExcelOptions {
  const { customer, summary, ledger, periodLabel, settings } = params;
  return {
    fileName: `Customer_History_${sanitizeFileSlug(customer.name)}.xlsx`,
    reportTitle: `Customer Full History & Statement — ${customer.name}`,
    shopName: settings?.shopName || settings?.storeName || 'QUICK BILL',
    shopAddress: settings?.address || settings?.location,
    shopPhone: settings?.phone,
    shopCr: settings?.crNumber,
    shopVat: settings?.vatNumber,
    periodLabel,
    summaryRows: [
      { label: 'Customer Name', value: customer.name },
      { label: 'Mobile Number', value: customer.phone || '-' },
      { label: 'CPR Number', value: customer.cprNumber || '-' },
      { label: 'Address', value: customer.address || '-' },
      { label: 'Email', value: customer.email || '-' },
      { label: 'Account Status', value: (customer.status || 'active').toUpperCase() },
      { label: 'Total Invoices', value: summary.salesCount },
      { label: 'Total Pieces Bought', value: summary.totalPiecesBought },
      { label: 'Total Purchased (BHD)', value: summary.totalPurchased },
      { label: 'Total Paid (BHD)', value: summary.totalPaid },
      { label: 'Opening Due Balance (BHD)', value: ledger.openingDueBalance },
      { label: 'Closing Due Balance (BHD)', value: ledger.closingDueBalance },
      { label: 'Opening Advance Balance (BHD)', value: ledger.openingAdvanceBalance },
      { label: 'Closing Advance Balance (BHD)', value: ledger.closingAdvanceBalance },
      { label: 'Returns & Credit Notes Total (BHD)', value: summary.totalReturned },
    ],
    sheets: [
      {
        sheetName: 'Complete Ledger',
        title: `Complete Chronological Ledger — ${customer.name}`,
        headers: [
          'Date',
          'Date/Time',
          'Transaction Type',
          'Reference',
          'Payment Method',
          'Amount (BHD)',
          'Due Delta (BHD)',
          'Advance Delta (BHD)',
          'Running Due (BHD)',
          'Running Advance (BHD)',
          'Status',
          'Notes / Audit Reason',
        ],
        rows: [
          ['-', '-', 'Opening Balance', '-', '-', 0, 0, 0, ledger.openingDueBalance, ledger.openingAdvanceBalance, 'OPENING', 'Brought forward'],
          ...ledger.entries.map((e) => [
            e.date,
            e.dateTime,
            e.typeLabel,
            e.reference,
            e.paymentMethod || '',
            e.amount,
            e.dueDelta,
            e.advanceDelta,
            e.runningDueBalance,
            e.runningAdvanceBalance,
            e.statusTag || 'Active',
            e.auditReason ? `${e.notes || ''} | Reason: ${e.auditReason}` : e.notes || '',
          ]),
          ['-', '-', 'Closing Balance', '-', '-', 0, 0, 0, ledger.closingDueBalance, ledger.closingAdvanceBalance, 'CLOSING', 'Ending period balance'],
        ],
      },
      {
        sheetName: 'Sales Invoices',
        title: `Sales Invoices — ${customer.name}`,
        headers: ['Date', 'Invoice Number', 'Qty', 'Subtotal', 'Discount', 'VAT', 'Grand Total', 'Paid Amount', 'Advance Used', 'Due Amount', 'Payment Method', 'Status', 'Notes'],
        rows: ledger.sales.map((s) => [
          extractDateOnly(s.date || s.createdAt),
          s.invoiceNumber,
          (s.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
          s.subtotal || 0,
          s.discount || 0,
          s.taxAmount || 0,
          s.grandTotal || 0,
          s.paidAmount || 0,
          s.advanceAmountUsed || 0,
          s.dueAmount || 0,
          s.paymentMethod,
          deriveSaleStatusLabel(s),
          s.notes || '',
        ]),
      },
      {
        sheetName: 'Sales Items',
        title: `Item-Wise Sales History — ${customer.name}`,
        headers: ['Date', 'Invoice Number', 'Product Name', 'SKU / Barcode', 'IMEI / Serial', 'Quantity', 'Unit Price', 'Discount', 'VAT', 'Line Total', 'Warranty'],
        rows: ledger.sales.flatMap((s) =>
          (s.items || []).map((it) => [
            extractDateOnly(s.date || s.createdAt),
            s.invoiceNumber,
            it.productName,
            it.sku || it.barcode || '',
            it.imei || (it.imeiNumbers || []).join(', '),
            it.quantity || 0,
            it.unitPrice || it.sellingPrice || 0,
            it.discount || 0,
            it.taxAmount || 0,
            it.total || 0,
            it.warranty || '',
          ])
        ),
      },
      {
        sheetName: 'Sales Returns',
        title: `Sales Returns & Credit Notes — ${customer.name}`,
        headers: ['Date', 'Reference', 'Type', 'Linked Invoice', 'Amount (BHD)', 'Notes'],
        rows: ledger.returnsAndCreditNotes.map((r) => [
          r.date,
          r.reference,
          r.kind,
          r.linkedInvoice || '',
          r.amount,
          r.notes || '',
        ]),
      },
      {
        sheetName: 'Payments',
        title: `Customer Payments & Refunds — ${customer.name}`,
        headers: ['Date', 'Voucher No', 'Type', 'Reference Type', 'Invoice Ref', 'Method', 'Amount (BHD)', 'Processed By', 'Notes'],
        rows: ledger.payments.map((p) => [
          extractDateOnly(p.date || p.createdAt),
          p.voucherNo,
          p.type,
          p.referenceType || '',
          p.referenceInvoice || '',
          p.paymentMethod,
          p.amount,
          p.processedBy || '',
          p.notes || '',
        ]),
      },
      {
        sheetName: 'Advances',
        title: `Customer Advance Ledger — ${customer.name}`,
        headers: ['Date', 'Type', 'Status', 'Is Reversal', 'Payment Method', 'Reference / Invoice', 'Amount (BHD)', 'Prev Balance', 'Balance After', 'Cashier', 'Audit Reason', 'Notes'],
        rows: ledger.advances.map((a) => [
          extractDateOnly(a.date || a.createdAt),
          a.type,
          a.status || 'active',
          a.isReversal ? 'Yes' : 'No',
          a.paymentMethod || '',
          ('invoiceNumber' in a && a.invoiceNumber) || ('purchaseNumber' in a && a.purchaseNumber) || a.reference || '',
          a.amount,
          a.previousBalance,
          a.balanceAfter,
          (a as any).cashierName || '',
          a.auditReason || '',
          a.notes || '',
        ]),
      },
    ],
  };
}

export function exportCustomerFullHistoryExcel(params: {
  customer: Customer;
  summary: CustomerSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): void {
  exportReportToExcel(buildCustomerFullHistoryExcelOptions(params));
}

// =========================================================
// INDIVIDUAL SUPPLIER PDF & EXCEL
// =========================================================

export function buildSupplierPdfOptions(params: {
  supplier: Supplier;
  summary: SupplierSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): ReportPdfOptions {
  const { supplier, summary, ledger, periodLabel, settings } = params;
  const partyTitle = supplier.companyName || supplier.name || 'Supplier';

  const ledgerRows = [
    {
      date: ledger.entries[0]?.date || '-',
      type: 'Opening Balance',
      reference: '-',
      method: '-',
      amount: '-',
      dueChange: '-',
      advChange: '-',
      runningDue: formatBHD(ledger.openingDueBalance),
      runningAdv: formatBHD(ledger.openingAdvanceBalance),
      notes: 'Brought forward balance',
      _isSubtotal: true,
    },
    ...ledger.entries.map((e) => ({
      date: e.date || '-',
      type: e.typeLabel + (e.statusTag ? ` [${e.statusTag}]` : ''),
      reference: e.reference || '-',
      method: (e.paymentMethod || '-').toUpperCase(),
      amount: formatBHD(e.amount),
      dueChange: e.dueDelta === 0 ? '-' : `${e.dueDelta > 0 ? '+' : ''}${e.dueDelta.toFixed(3)}`,
      advChange: e.advanceDelta === 0 ? '-' : `${e.advanceDelta > 0 ? '+' : ''}${e.advanceDelta.toFixed(3)}`,
      runningDue: formatBHD(e.runningDueBalance),
      runningAdv: formatBHD(e.runningAdvanceBalance),
      notes: e.notes || '',
    })),
    {
      date: '-',
      type: 'Closing Balance',
      reference: '-',
      method: '-',
      amount: '-',
      dueChange: '-',
      advChange: '-',
      runningDue: formatBHD(ledger.closingDueBalance),
      runningAdv: formatBHD(ledger.closingAdvanceBalance),
      notes: 'Ending period balance',
      _isTotal: true,
    },
  ];

  const purchaseRows = ledger.purchases.map((po) => ({
    date: extractDateOnly(po.date || po.createdAt) || '-',
    poNumber: po.purchaseNumber,
    billNo: po.supplierInvoiceNo || '-',
    items: (po.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
    subtotal: formatBHD(po.subtotal || 0),
    vat: formatBHD(po.taxAmount || 0),
    total: formatBHD(po.grandTotal || 0),
    paid: formatBHD(po.paidAmount || 0),
    due: formatBHD(po.dueAmount || 0),
    status: derivePurchaseStatusLabel(po),
  }));

  const itemRows = ledger.purchases.flatMap((po) =>
    (po.items || []).map((it) => ({
      date: extractDateOnly(po.date || po.createdAt) || '-',
      poNumber: po.purchaseNumber,
      product: (it.productName || it.name || 'Item') + (it.imeis?.length ? ` [IMEIs: ${it.imeis.join(', ')}]` : ''),
      qty: it.quantity || 0,
      unitCost: formatBHD(it.costPrice || it.unitPrice || it.purchasePrice || 0),
      total: formatBHD(it.total || 0),
      warranty: it.warranty || '-',
    }))
  );

  const returnRows = ledger.returnsAndCreditNotes.map((r) => ({
    date: r.date || '-',
    reference: r.reference,
    kind: r.kind,
    amount: formatBHD(r.amount),
    notes: r.notes || '',
  }));

  const advanceRows = ledger.advances.map((a) => ({
    date: extractDateOnly(a.date || a.createdAt) || '-',
    type: a.type.toUpperCase() + (a.isReversal ? ' (REV)' : ''),
    status: (a.status || 'active').toUpperCase(),
    method: (a.paymentMethod || '-').toUpperCase(),
    reference: (a as any).purchaseNumber || a.reference || '-',
    amount: formatBHD(a.amount || 0),
    prevBal: formatBHD(a.previousBalance || 0),
    afterBal: formatBHD(a.balanceAfter || 0),
    notes: a.auditReason ? `${a.notes || ''} | Reason: ${a.auditReason}` : a.notes || '',
  }));

  const detailsParts = [
    `Supplier / Party: ${partyTitle}`,
    supplier.partyType ? `Category: ${supplier.partyType.toUpperCase()}` : null,
    supplier.contactPerson ? `Contact: ${supplier.contactPerson}` : null,
    supplier.phone ? `Mobile: ${supplier.phone}` : null,
    supplier.crNumber ? `CR: ${supplier.crNumber}` : null,
    supplier.vatNumber ? `VAT TRN: ${supplier.vatNumber}` : null,
    supplier.address ? `Address: ${supplier.address}` : null,
  ].filter(Boolean);

  return {
    title: `Supplier / Party Full History — ${partyTitle}`,
    subtitle: `Official Vendor Ledger Statement • ${supplier.status === 'archived' ? 'ARCHIVED SUPPLIER' : 'ACTIVE SUPPLIER'}`,
    periodLabel,
    settings,
    orientation: 'landscape',
    infoBanner: detailsParts.join('  |  '),
    fileName: `Supplier_History_${sanitizeFileSlug(partyTitle)}.pdf`,
    summaryCards: [
      { label: 'Total Purchase Bills', value: `${summary.purchasesCount} (${summary.totalPiecesPurchased} pcs)`, tone: 'blue' },
      { label: 'Total Purchased', value: formatBHD(summary.totalPurchased), tone: 'slate' },
      { label: 'Total Paid', value: formatBHD(summary.totalPaid), tone: 'emerald' },
      { label: 'Payable Due', value: formatBHD(ledger.closingDueBalance), tone: ledger.closingDueBalance > 0 ? 'amber' : 'slate' },
      { label: 'Advance Paid (Held)', value: formatBHD(ledger.closingAdvanceBalance), tone: ledger.closingAdvanceBalance > 0 ? 'indigo' : 'slate' },
    ],
    sections: [
      {
        title: '1. Chronological Running Payable & Advance Ledger',
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'type', label: 'Transaction', widthRatio: 1.5, bold: true },
          { key: 'reference', label: 'Reference', widthRatio: 1.3 },
          { key: 'method', label: 'Method', widthRatio: 0.85 },
          { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.9 },
          { key: 'dueChange', label: 'Payable +/-', align: 'right', widthRatio: 0.8 },
          { key: 'advChange', label: 'Adv +/-', align: 'right', widthRatio: 0.8 },
          { key: 'runningDue', label: 'Run. Payable', align: 'right', widthRatio: 0.95, bold: true },
          { key: 'runningAdv', label: 'Run. Adv', align: 'right', widthRatio: 0.95, bold: true },
          { key: 'notes', label: 'Notes', widthRatio: 1.4 },
        ],
        rows: ledgerRows,
      },
      {
        title: `2. Purchase Orders / Bills (${purchaseRows.length})`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'poNumber', label: 'PO #', widthRatio: 1.2, bold: true },
          { key: 'billNo', label: 'Supplier Bill #', widthRatio: 1.2 },
          { key: 'items', label: 'Qty', align: 'right', widthRatio: 0.6 },
          { key: 'subtotal', label: 'Subtotal', align: 'right', widthRatio: 0.95 },
          { key: 'vat', label: 'Input VAT', align: 'right', widthRatio: 0.9 },
          { key: 'total', label: 'Grand Total', align: 'right', widthRatio: 1.0, bold: true },
          { key: 'paid', label: 'Paid', align: 'right', widthRatio: 0.95 },
          { key: 'due', label: 'Due', align: 'right', widthRatio: 0.95 },
          { key: 'status', label: 'Status', widthRatio: 0.8 },
        ],
        rows: purchaseRows,
        emptyMessage: 'No purchase orders in this period.',
      },
      {
        title: `3. Item-Wise Purchase History (${itemRows.length} lines)`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'poNumber', label: 'PO #', widthRatio: 1.2 },
          { key: 'product', label: 'Product / IMEIs', widthRatio: 2.4, bold: true },
          { key: 'qty', label: 'Qty', align: 'right', widthRatio: 0.6 },
          { key: 'unitCost', label: 'Unit Cost', align: 'right', widthRatio: 1.0 },
          { key: 'total', label: 'Line Total', align: 'right', widthRatio: 1.0, bold: true },
          { key: 'warranty', label: 'Warranty', widthRatio: 1.0 },
        ],
        rows: itemRows,
        emptyMessage: 'No purchase items in this period.',
      },
      {
        title: `4. Purchase Returns (${returnRows.length})`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'reference', label: 'Reference', widthRatio: 1.3, bold: true },
          { key: 'kind', label: 'Type', widthRatio: 1.2 },
          { key: 'amount', label: 'Return Value', align: 'right', widthRatio: 1.0 },
          { key: 'notes', label: 'Reason / Notes', widthRatio: 2.5 },
        ],
        rows: returnRows,
        emptyMessage: 'No purchase returns recorded.',
      },
      {
        title: `5. Supplier Advance Ledger (${advanceRows.length})`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'type', label: 'Type', widthRatio: 1.2, bold: true },
          { key: 'status', label: 'Status', widthRatio: 0.8 },
          { key: 'method', label: 'Method', widthRatio: 0.9 },
          { key: 'reference', label: 'Ref / PO', widthRatio: 1.2 },
          { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.95 },
          { key: 'prevBal', label: 'Prev Bal', align: 'right', widthRatio: 0.95 },
          { key: 'afterBal', label: 'Bal After', align: 'right', widthRatio: 0.95 },
          { key: 'notes', label: 'Notes / Audit Reason', widthRatio: 1.9 },
        ],
        rows: advanceRows,
        emptyMessage: 'No supplier advance payments recorded.',
      },
    ],
  };
}

export async function buildSupplierFullHistoryPdfBlob(params: {
  supplier: Supplier;
  summary: SupplierSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): Promise<Blob> {
  return generateReportPdfBlob(buildSupplierPdfOptions(params));
}

export async function downloadSupplierFullHistoryPdf(params: {
  supplier: Supplier;
  summary: SupplierSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): Promise<void> {
  await downloadReportPdf(buildSupplierPdfOptions(params));
}

export function buildSupplierFullHistoryExcelOptions(params: {
  supplier: Supplier;
  summary: SupplierSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): ReportExcelOptions {
  const { supplier, summary, ledger, periodLabel, settings } = params;
  const partyTitle = supplier.companyName || supplier.name || 'Supplier';
  return {
    fileName: `Supplier_History_${sanitizeFileSlug(partyTitle)}.xlsx`,
    reportTitle: `Supplier / Party Full History — ${partyTitle}`,
    shopName: settings?.shopName || settings?.storeName || 'QUICK BILL',
    shopAddress: settings?.address || settings?.location,
    shopPhone: settings?.phone,
    shopCr: settings?.crNumber,
    shopVat: settings?.vatNumber,
    periodLabel,
    summaryRows: [
      { label: 'Company / Party Name', value: partyTitle },
      { label: 'Category', value: (supplier.partyType || 'supplier').toUpperCase() },
      { label: 'Contact Person', value: supplier.contactPerson || '-' },
      { label: 'Mobile Number', value: supplier.phone || '-' },
      { label: 'CR Number', value: supplier.crNumber || '-' },
      { label: 'CPR Number', value: supplier.cprNumber || '-' },
      { label: 'VAT TRN', value: supplier.vatNumber || '-' },
      { label: 'Payment Terms', value: supplier.paymentTerms || '-' },
      { label: 'Address', value: supplier.address || '-' },
      { label: 'Total Purchase Bills', value: summary.purchasesCount },
      { label: 'Total Pieces Purchased', value: summary.totalPiecesPurchased },
      { label: 'Total Purchased (BHD)', value: summary.totalPurchased },
      { label: 'Total Paid (BHD)', value: summary.totalPaid },
      { label: 'Opening Payable Balance (BHD)', value: ledger.openingDueBalance },
      { label: 'Closing Payable Balance (BHD)', value: ledger.closingDueBalance },
      { label: 'Opening Advance Balance (BHD)', value: ledger.openingAdvanceBalance },
      { label: 'Closing Advance Balance (BHD)', value: ledger.closingAdvanceBalance },
    ],
    sheets: [
      {
        sheetName: 'Complete Ledger',
        title: `Complete Chronological Ledger — ${partyTitle}`,
        headers: [
          'Date',
          'Date/Time',
          'Transaction Type',
          'Reference',
          'Payment Method',
          'Amount (BHD)',
          'Payable Delta (BHD)',
          'Advance Delta (BHD)',
          'Running Payable (BHD)',
          'Running Advance (BHD)',
          'Status',
          'Notes / Audit Reason',
        ],
        rows: [
          ['-', '-', 'Opening Balance', '-', '-', 0, 0, 0, ledger.openingDueBalance, ledger.openingAdvanceBalance, 'OPENING', 'Brought forward'],
          ...ledger.entries.map((e) => [
            e.date,
            e.dateTime,
            e.typeLabel,
            e.reference,
            e.paymentMethod || '',
            e.amount,
            e.dueDelta,
            e.advanceDelta,
            e.runningDueBalance,
            e.runningAdvanceBalance,
            e.statusTag || 'Active',
            e.auditReason ? `${e.notes || ''} | Reason: ${e.auditReason}` : e.notes || '',
          ]),
          ['-', '-', 'Closing Balance', '-', '-', 0, 0, 0, ledger.closingDueBalance, ledger.closingAdvanceBalance, 'CLOSING', 'Ending period balance'],
        ],
      },
      {
        sheetName: 'Purchase Invoices',
        title: `Purchase Orders & Bills — ${partyTitle}`,
        headers: ['Date', 'PO Number', 'Supplier Bill No', 'Qty', 'Subtotal', 'VAT', 'Grand Total', 'Paid Amount', 'Due Amount', 'Payment Method', 'Status', 'Notes'],
        rows: ledger.purchases.map((po) => [
          extractDateOnly(po.date || po.createdAt),
          po.purchaseNumber,
          po.supplierInvoiceNo || '',
          (po.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
          po.subtotal || 0,
          po.taxAmount || 0,
          po.grandTotal || 0,
          po.paidAmount || 0,
          po.dueAmount || 0,
          po.paymentMethod,
          derivePurchaseStatusLabel(po),
          po.notes || '',
        ]),
      },
      {
        sheetName: 'Purchase Items',
        title: `Item-Wise Purchase History — ${partyTitle}`,
        headers: ['Date', 'PO Number', 'Product Name', 'SKU / Barcode', 'IMEIs', 'Quantity', 'Unit Cost', 'Line Discount', 'Line Total', 'Warranty'],
        rows: ledger.purchases.flatMap((po) =>
          (po.items || []).map((it) => [
            extractDateOnly(po.date || po.createdAt),
            po.purchaseNumber,
            it.productName || it.name || '',
            it.sku || it.barcode || '',
            (it.imeis || []).join(', '),
            it.quantity || 0,
            it.costPrice || it.unitPrice || it.purchasePrice || 0,
            it.lineDiscount || 0,
            it.total || 0,
            it.warranty || '',
          ])
        ),
      },
      {
        sheetName: 'Purchase Returns',
        title: `Purchase Returns — ${partyTitle}`,
        headers: ['Date', 'Reference', 'Type', 'Amount (BHD)', 'Notes'],
        rows: ledger.returnsAndCreditNotes.map((r) => [r.date, r.reference, r.kind, r.amount, r.notes || '']),
      },
      {
        sheetName: 'Payments',
        title: `Supplier Payments — ${partyTitle}`,
        headers: ['Date', 'Voucher No', 'Type', 'Reference Type', 'PO Ref', 'Method', 'Amount (BHD)', 'Processed By', 'Notes'],
        rows: ledger.payments.map((p) => [
          extractDateOnly(p.date || p.createdAt),
          p.voucherNo,
          p.type,
          p.referenceType || '',
          p.referenceInvoice || '',
          p.paymentMethod,
          p.amount,
          p.processedBy || '',
          p.notes || '',
        ]),
      },
      {
        sheetName: 'Advances',
        title: `Supplier Advance Ledger — ${partyTitle}`,
        headers: ['Date', 'Type', 'Status', 'Is Reversal', 'Payment Method', 'Reference / PO', 'Amount (BHD)', 'Prev Balance', 'Balance After', 'Processed By', 'Audit Reason', 'Notes'],
        rows: ledger.advances.map((a) => [
          extractDateOnly(a.date || a.createdAt),
          a.type,
          a.status || 'active',
          a.isReversal ? 'Yes' : 'No',
          a.paymentMethod || '',
          (a as any).purchaseNumber || a.reference || '',
          a.amount,
          a.previousBalance,
          a.balanceAfter,
          (a as any).processedByName || '',
          a.auditReason || '',
          a.notes || '',
        ]),
      },
    ],
  };
}

export function exportSupplierFullHistoryExcel(params: {
  supplier: Supplier;
  summary: SupplierSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): void {
  exportReportToExcel(buildSupplierFullHistoryExcelOptions(params));
}

// =========================================================
// BULK EXPORTS (ALL / FILTERED CUSTOMERS, SUPPLIERS, ADVANCES)
// =========================================================

export async function downloadAllCustomersPdf(params: {
  items: CustomerSummaryMetrics[];
  totalCustomersCount: number;
  filterLabel: string;
  settings?: Partial<StoreSettings>;
}): Promise<void> {
  const { items, totalCustomersCount, filterLabel, settings } = params;
  const totalReceivable = items.reduce((s, it) => s + it.dueBalance, 0);
  const totalAdvance = items.reduce((s, it) => s + it.advanceBalance, 0);
  const totalSales = items.reduce((s, it) => s + it.totalPurchased, 0);
  const scopeLabel =
    items.length === totalCustomersCount
      ? `All Records (${items.length})`
      : `Filtered Records (${items.length} of ${totalCustomersCount})`;

  await downloadReportPdf({
    title: 'Customers Directory & Balances Summary',
    subtitle: `${scopeLabel} • Filter: ${filterLabel}`,
    periodLabel: scopeLabel,
    settings,
    orientation: 'landscape',
    fileName: `Customers_Summary_${new Date().toISOString().slice(0, 10)}.pdf`,
    summaryCards: [
      { label: 'Exported Customers', value: `${items.length}`, tone: 'blue' },
      { label: 'Total Sales Volume', value: formatBHD(totalSales), tone: 'slate' },
      { label: 'Total Customer Due', value: formatBHD(totalReceivable), tone: totalReceivable > 0 ? 'rose' : 'slate' },
      { label: 'Total Customer Advance', value: formatBHD(totalAdvance), tone: totalAdvance > 0 ? 'emerald' : 'slate' },
    ],
    sections: [
      {
        title: `Customer Accounts (${scopeLabel})`,
        columns: [
          { key: 'name', label: 'Customer Name', widthRatio: 1.5, bold: true },
          { key: 'phone', label: 'Mobile', widthRatio: 1.1 },
          { key: 'cpr', label: 'CPR', widthRatio: 0.9 },
          { key: 'invoices', label: 'Inv / Pcs', align: 'right', widthRatio: 0.9 },
          { key: 'purchased', label: 'Total Sales', align: 'right', widthRatio: 1.0 },
          { key: 'paid', label: 'Total Paid', align: 'right', widthRatio: 1.0 },
          { key: 'due', label: 'Due Balance', align: 'right', widthRatio: 1.0 },
          { key: 'advance', label: 'Advance Bal.', align: 'right', widthRatio: 1.0 },
          { key: 'status', label: 'Status', widthRatio: 0.8 },
        ],
        rows: [
          ...items.map((it) => ({
            name: it.customer.name,
            phone: it.customer.phone || '-',
            cpr: it.customer.cprNumber || '-',
            invoices: `${it.salesCount} (${it.totalPiecesBought})`,
            purchased: formatBHD(it.totalPurchased),
            paid: formatBHD(it.totalPaid),
            due: formatBHD(it.dueBalance),
            advance: formatBHD(it.advanceBalance),
            status: it.statusCategory.toUpperCase(),
          })),
          {
            name: `TOTAL (${items.length} Customers)`,
            phone: '',
            cpr: '',
            invoices: `${items.reduce((s, it) => s + it.salesCount, 0)}`,
            purchased: formatBHD(totalSales),
            paid: formatBHD(items.reduce((s, it) => s + it.totalPaid, 0)),
            due: formatBHD(totalReceivable),
            advance: formatBHD(totalAdvance),
            status: '',
            _isTotal: true,
          },
        ],
      },
    ],
  });
}

export function exportAllCustomersExcel(params: {
  items: CustomerSummaryMetrics[];
  totalCustomersCount: number;
  filterLabel: string;
  settings?: Partial<StoreSettings>;
}): void {
  const { items, totalCustomersCount, filterLabel, settings } = params;
  const scopeLabel =
    items.length === totalCustomersCount
      ? `All Records (${items.length})`
      : `Filtered Records (${items.length} of ${totalCustomersCount})`;
  exportReportToExcel({
    fileName: `Customers_Directory_${new Date().toISOString().slice(0, 10)}.xlsx`,
    reportTitle: `Customers Directory & Balances — ${scopeLabel}`,
    shopName: settings?.shopName || settings?.storeName || 'QUICK BILL',
    shopAddress: settings?.address || settings?.location,
    shopPhone: settings?.phone,
    shopCr: settings?.crNumber,
    shopVat: settings?.vatNumber,
    periodLabel: `${scopeLabel} (${filterLabel})`,
    summaryRows: [
      { label: 'Export Scope', value: scopeLabel },
      { label: 'Active Filter', value: filterLabel },
      { label: 'Total Customers Exported', value: items.length },
      { label: 'Total Sales Volume (BHD)', value: items.reduce((s, i) => s + i.totalPurchased, 0) },
      { label: 'Total Receivables / Due (BHD)', value: items.reduce((s, i) => s + i.dueBalance, 0) },
      { label: 'Total Customer Advances Held (BHD)', value: items.reduce((s, i) => s + i.advanceBalance, 0) },
    ],
    sheets: [
      {
        sheetName: 'Customers List',
        title: `Customers (${scopeLabel})`,
        headers: ['Customer Name', 'Mobile', 'CPR', 'Email', 'Address', 'Status', 'Invoices', 'Pieces Bought', 'Returns/Credits', 'Total Purchased', 'Total Paid', 'Due Balance', 'Advance Balance', 'Last Visit', 'Remarks'],
        rows: items.map((it) => [
          it.customer.name,
          it.customer.phone || '',
          it.customer.cprNumber || '',
          it.customer.email || '',
          it.customer.address || '',
          it.statusCategory.toUpperCase(),
          it.salesCount,
          it.totalPiecesBought,
          it.returnsCount,
          it.totalPurchased,
          it.totalPaid,
          it.dueBalance,
          it.advanceBalance,
          it.lastVisit || '',
          it.customer.notes || '',
        ]),
      },
    ],
  });
}

export async function downloadAllSuppliersPdf(params: {
  items: SupplierSummaryMetrics[];
  totalSuppliersCount: number;
  filterLabel: string;
  settings?: Partial<StoreSettings>;
}): Promise<void> {
  const { items, totalSuppliersCount, filterLabel, settings } = params;
  const totalPayable = items.reduce((s, it) => s + it.payableBalance, 0);
  const totalAdvance = items.reduce((s, it) => s + it.advanceBalance, 0);
  const totalPurchased = items.reduce((s, it) => s + it.totalPurchased, 0);
  const scopeLabel =
    items.length === totalSuppliersCount
      ? `All Records (${items.length})`
      : `Filtered Records (${items.length} of ${totalSuppliersCount})`;

  await downloadReportPdf({
    title: 'Suppliers & Wholesale Parties Directory Summary',
    subtitle: `${scopeLabel} • Filter: ${filterLabel}`,
    periodLabel: scopeLabel,
    settings,
    orientation: 'landscape',
    fileName: `Suppliers_Summary_${new Date().toISOString().slice(0, 10)}.pdf`,
    summaryCards: [
      { label: 'Exported Suppliers', value: `${items.length}`, tone: 'blue' },
      { label: 'Total Purchases', value: formatBHD(totalPurchased), tone: 'slate' },
      { label: 'Total Payables Due', value: formatBHD(totalPayable), tone: totalPayable > 0 ? 'amber' : 'slate' },
      { label: 'Total Advance Paid', value: formatBHD(totalAdvance), tone: totalAdvance > 0 ? 'emerald' : 'slate' },
    ],
    sections: [
      {
        title: `Suppliers & Parties (${scopeLabel})`,
        columns: [
          { key: 'name', label: 'Company / Party', widthRatio: 1.5, bold: true },
          { key: 'category', label: 'Category', widthRatio: 0.85 },
          { key: 'contact', label: 'Contact', widthRatio: 1.0 },
          { key: 'phone', label: 'Mobile', widthRatio: 1.0 },
          { key: 'vat', label: 'VAT TRN', widthRatio: 1.0 },
          { key: 'pos', label: 'POs / Pcs', align: 'right', widthRatio: 0.85 },
          { key: 'purchased', label: 'Purchased', align: 'right', widthRatio: 1.0 },
          { key: 'payable', label: 'Payable Due', align: 'right', widthRatio: 1.0 },
          { key: 'advance', label: 'Adv. Paid', align: 'right', widthRatio: 1.0 },
          { key: 'status', label: 'Status', widthRatio: 0.75 },
        ],
        rows: [
          ...items.map((it) => ({
            name: it.supplier.companyName || it.supplier.name || '-',
            category: (it.supplier.partyType || 'supplier').toUpperCase(),
            contact: it.supplier.contactPerson || '-',
            phone: it.supplier.phone || '-',
            vat: it.supplier.vatNumber || '-',
            pos: `${it.purchasesCount} (${it.totalPiecesPurchased})`,
            purchased: formatBHD(it.totalPurchased),
            payable: formatBHD(it.payableBalance),
            advance: formatBHD(it.advanceBalance),
            status: it.statusCategory.toUpperCase(),
          })),
          {
            name: `TOTAL (${items.length} Suppliers)`,
            category: '',
            contact: '',
            phone: '',
            vat: '',
            pos: `${items.reduce((s, it) => s + it.purchasesCount, 0)}`,
            purchased: formatBHD(totalPurchased),
            payable: formatBHD(totalPayable),
            advance: formatBHD(totalAdvance),
            status: '',
            _isTotal: true,
          },
        ],
      },
    ],
  });
}

export function exportAllSuppliersExcel(params: {
  items: SupplierSummaryMetrics[];
  totalSuppliersCount: number;
  filterLabel: string;
  settings?: Partial<StoreSettings>;
}): void {
  const { items, totalSuppliersCount, filterLabel, settings } = params;
  const scopeLabel =
    items.length === totalSuppliersCount
      ? `All Records (${items.length})`
      : `Filtered Records (${items.length} of ${totalSuppliersCount})`;
  exportReportToExcel({
    fileName: `Suppliers_Directory_${new Date().toISOString().slice(0, 10)}.xlsx`,
    reportTitle: `Suppliers & Parties Directory — ${scopeLabel}`,
    shopName: settings?.shopName || settings?.storeName || 'QUICK BILL',
    shopAddress: settings?.address || settings?.location,
    shopPhone: settings?.phone,
    shopCr: settings?.crNumber,
    shopVat: settings?.vatNumber,
    periodLabel: `${scopeLabel} (${filterLabel})`,
    summaryRows: [
      { label: 'Export Scope', value: scopeLabel },
      { label: 'Active Filter', value: filterLabel },
      { label: 'Total Suppliers Exported', value: items.length },
      { label: 'Total Purchases (BHD)', value: items.reduce((s, i) => s + i.totalPurchased, 0) },
      { label: 'Total Payables Due (BHD)', value: items.reduce((s, i) => s + i.payableBalance, 0) },
      { label: 'Total Advance Paid (BHD)', value: items.reduce((s, i) => s + i.advanceBalance, 0) },
    ],
    sheets: [
      {
        sheetName: 'Suppliers List',
        title: `Suppliers & Wholesale Parties (${scopeLabel})`,
        headers: ['Company / Party Name', 'Category', 'Contact Person', 'Mobile', 'CR Number', 'CPR', 'VAT TRN', 'Payment Terms', 'Email', 'Address', 'Status', 'PO Count', 'Pieces Purchased', 'Returns', 'Total Purchased', 'Total Paid', 'Payable Due', 'Advance Paid', 'Last Purchase', 'Notes'],
        rows: items.map((it) => [
          it.supplier.companyName || it.supplier.name || '',
          (it.supplier.partyType || 'supplier').toUpperCase(),
          it.supplier.contactPerson || '',
          it.supplier.phone || '',
          it.supplier.crNumber || '',
          it.supplier.cprNumber || '',
          it.supplier.vatNumber || '',
          it.supplier.paymentTerms || '',
          it.supplier.email || '',
          it.supplier.address || '',
          it.statusCategory.toUpperCase(),
          it.purchasesCount,
          it.totalPiecesPurchased,
          it.returnsCount,
          it.totalPurchased,
          it.totalPaid,
          it.payableBalance,
          it.advanceBalance,
          it.lastPurchaseDate || '',
          it.supplier.notes || '',
        ]),
      },
    ],
  });
}

export async function downloadAdvancesLedgerPdf(params: {
  rows: CombinedAdvanceLedgerRow[];
  totalCustomerHeld: number;
  totalSupplierPaid: number;
  totalUsed: number;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): Promise<void> {
  const { rows, totalCustomerHeld, totalSupplierPaid, totalUsed, periodLabel, settings } = params;
  await downloadReportPdf({
    title: 'Ledger & Advances Audit Report',
    subtitle: `Customer & Supplier Advance Transactions (${rows.length} Entries)`,
    periodLabel,
    settings,
    orientation: 'landscape',
    fileName: `Advances_Ledger_${new Date().toISOString().slice(0, 10)}.pdf`,
    summaryCards: [
      { label: 'Customer Advances Held', value: formatBHD(totalCustomerHeld), tone: 'emerald' },
      { label: 'Supplier Advances Paid', value: formatBHD(totalSupplierPaid), tone: 'indigo' },
      { label: 'Total Advance Used', value: formatBHD(totalUsed), tone: 'blue' },
      { label: 'Matching Entries', value: `${rows.length}`, tone: 'slate' },
    ],
    sections: [
      {
        title: `Advance Ledger Transactions (${rows.length})`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.9 },
          { key: 'kind', label: 'Party Type', widthRatio: 0.8 },
          { key: 'party', label: 'Party Name', widthRatio: 1.4, bold: true },
          { key: 'type', label: 'Transaction', widthRatio: 1.4 },
          { key: 'status', label: 'Status', widthRatio: 0.75 },
          { key: 'method', label: 'Method', widthRatio: 0.85 },
          { key: 'ref', label: 'Ref / Inv / PO', widthRatio: 1.1 },
          { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.95, bold: true },
          { key: 'after', label: 'Bal After', align: 'right', widthRatio: 0.95 },
          { key: 'notes', label: 'Notes / Audit Reason', widthRatio: 1.7 },
        ],
        rows: rows.map((r) => ({
          date: r.date || '-',
          kind: r.partyKind === 'customer' ? 'CUSTOMER' : 'SUPPLIER',
          party: r.partyName,
          type: r.typeLabel,
          status: r.status.toUpperCase() + (r.isReversal ? ' (REV)' : ''),
          method: (r.paymentMethod || '-').toUpperCase(),
          ref: r.reference || '-',
          amount: formatBHD(r.amount),
          after: formatBHD(r.balanceAfter),
          notes: r.auditReason ? `${r.notes || ''} | Reason: ${r.auditReason}` : r.notes || '',
        })),
        emptyMessage: 'No advance entries match the active filters.',
      },
    ],
  });
}

export function exportAdvancesLedgerExcel(params: {
  rows: CombinedAdvanceLedgerRow[];
  totalCustomerHeld: number;
  totalSupplierPaid: number;
  totalUsed: number;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): void {
  const { rows, totalCustomerHeld, totalSupplierPaid, totalUsed, periodLabel, settings } = params;
  exportReportToExcel({
    fileName: `Advances_Ledger_${new Date().toISOString().slice(0, 10)}.xlsx`,
    reportTitle: 'Ledger & Advances Complete Audit Trail',
    shopName: settings?.shopName || settings?.storeName || 'QUICK BILL',
    shopAddress: settings?.address || settings?.location,
    shopPhone: settings?.phone,
    shopCr: settings?.crNumber,
    shopVat: settings?.vatNumber,
    periodLabel,
    summaryRows: [
      { label: 'Customer Advances Held (BHD)', value: totalCustomerHeld },
      { label: 'Supplier Advances Paid (BHD)', value: totalSupplierPaid },
      { label: 'Total Advance Applied (BHD)', value: totalUsed },
      { label: 'Exported Entries', value: rows.length },
    ],
    sheets: [
      {
        sheetName: 'Advances Ledger',
        title: `Customer & Supplier Advance Transactions (${rows.length})`,
        headers: ['Date', 'Date/Time', 'Party Type', 'Party Name', 'Mobile', 'Transaction Type', 'Raw Type', 'Status', 'Is Reversal', 'Method', 'Reference', 'Amount (BHD)', 'Prev Balance', 'Balance After', 'Processed By', 'Audit Reason', 'Notes'],
        rows: rows.map((r) => [
          r.date,
          r.dateTime,
          r.partyKind.toUpperCase(),
          r.partyName,
          r.partyPhone || '',
          r.typeLabel,
          r.type,
          r.status.toUpperCase(),
          r.isReversal ? 'Yes' : 'No',
          r.paymentMethod || '',
          r.reference || '',
          r.amount,
          r.previousBalance,
          r.balanceAfter,
          r.processedBy || '',
          r.auditReason || '',
          r.notes || '',
        ]),
      },
    ],
  });
}

// =========================================================
// WHATSAPP SHARE (COMPACT BUTTON BESIDE NAME)
// =========================================================

export interface PartyWhatsAppShareResult {
  status: 'shared_with_file' | 'opened_wa_with_download' | 'missing_phone';
  message: string;
  fileName?: string;
}

export async function shareCustomerFullHistoryOnWhatsApp(params: {
  customer: Customer;
  summary: CustomerSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): Promise<PartyWhatsAppShareResult> {
  const { customer, summary, ledger, periodLabel, settings } = params;
  const phoneCheck = normalizeWhatsAppNumber(customer.phone);
  if (!phoneCheck.isValid) {
    return {
      status: 'missing_phone',
      message: phoneCheck.errorMessage || 'Please enter a valid WhatsApp phone number.',
    };
  }

  const shopName = settings?.shopName || settings?.storeName || 'QUICK BILL';
  const pdfBlob = await buildCustomerFullHistoryPdfBlob(params);
  const fileName = `Statement_${sanitizeFileSlug(customer.name)}.pdf`;

  const lines = [
    `*${shopName}*`,
    `Account Statement — *${customer.name}*`,
    `Period: ${periodLabel}`,
    `──────────────────`,
    `Invoices: ${summary.salesCount} (${summary.totalPiecesBought} pcs)`,
    `Total Billed: ${formatBHD(summary.totalPurchased)}`,
    `Total Paid: ${formatBHD(summary.totalPaid)}`,
    `Current Due: ${formatBHD(ledger.closingDueBalance)}`,
    `Available Advance: ${formatBHD(ledger.closingAdvanceBalance)}`,
    `──────────────────`,
    `Please find your attached statement PDF.`,
  ];
  const summaryText = lines.join('\n');

  try {
    if (typeof navigator !== 'undefined' && typeof File !== 'undefined') {
      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
      const navAny = navigator as any;
      if (typeof navAny.share === 'function' && (!navAny.canShare || navAny.canShare({ files: [pdfFile] }))) {
        await navAny.share({
          files: [pdfFile],
          title: `${shopName} — ${customer.name} Statement`,
          text: summaryText,
        });
        return {
          status: 'shared_with_file',
          fileName,
          message: `Share sheet opened with ${fileName}. Confirm send in WhatsApp.`,
        };
      }
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return {
        status: 'opened_wa_with_download',
        fileName,
        message: 'Native share dismissed.',
      };
    }
  }

  triggerBlobDownload(pdfBlob, fileName);
  try {
    await navigator.clipboard?.writeText(summaryText);
  } catch {
    // ignore clipboard permission error
  }
  const waUrl = `https://wa.me/${phoneCheck.normalizedPhone}?text=${encodeURIComponent(summaryText)}`;
  openExternalLinkSafely(waUrl);

  return {
    status: 'opened_wa_with_download',
    fileName,
    message: `Downloaded ${fileName}, copied statement summary, and opened WhatsApp chat for ${phoneCheck.displayPhone}. Attach the downloaded PDF in WhatsApp and tap Send.`,
  };
}

export async function shareSupplierFullHistoryOnWhatsApp(params: {
  supplier: Supplier;
  summary: SupplierSummaryMetrics;
  ledger: PartyFullLedgerResult;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
}): Promise<PartyWhatsAppShareResult> {
  const { supplier, summary, ledger, periodLabel, settings } = params;
  const partyTitle = supplier.companyName || supplier.name || 'Supplier';
  const phoneCheck = normalizeWhatsAppNumber(supplier.phone);
  if (!phoneCheck.isValid) {
    return {
      status: 'missing_phone',
      message: phoneCheck.errorMessage || 'Please enter a valid WhatsApp phone number.',
    };
  }

  const shopName = settings?.shopName || settings?.storeName || 'QUICK BILL';
  const pdfBlob = await buildSupplierFullHistoryPdfBlob(params);
  const fileName = `Vendor_Statement_${sanitizeFileSlug(partyTitle)}.pdf`;

  const lines = [
    `*${shopName}*`,
    `Supplier Statement — *${partyTitle}*`,
    `Period: ${periodLabel}`,
    `──────────────────`,
    `Purchase Bills: ${summary.purchasesCount} (${summary.totalPiecesPurchased} pcs)`,
    `Total Purchased: ${formatBHD(summary.totalPurchased)}`,
    `Total Paid: ${formatBHD(summary.totalPaid)}`,
    `Payable Due: ${formatBHD(ledger.closingDueBalance)}`,
    `Advance Paid (Held): ${formatBHD(ledger.closingAdvanceBalance)}`,
    `──────────────────`,
    `Please find the attached vendor statement PDF.`,
  ];
  const summaryText = lines.join('\n');

  try {
    if (typeof navigator !== 'undefined' && typeof File !== 'undefined') {
      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
      const navAny = navigator as any;
      if (typeof navAny.share === 'function' && (!navAny.canShare || navAny.canShare({ files: [pdfFile] }))) {
        await navAny.share({
          files: [pdfFile],
          title: `${shopName} — ${partyTitle} Statement`,
          text: summaryText,
        });
        return {
          status: 'shared_with_file',
          fileName,
          message: `Share sheet opened with ${fileName}. Confirm send in WhatsApp.`,
        };
      }
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return {
        status: 'opened_wa_with_download',
        fileName,
        message: 'Native share dismissed.',
      };
    }
  }

  triggerBlobDownload(pdfBlob, fileName);
  try {
    await navigator.clipboard?.writeText(summaryText);
  } catch {
    // ignore clipboard permission error
  }
  const waUrl = `https://wa.me/${phoneCheck.normalizedPhone}?text=${encodeURIComponent(summaryText)}`;
  openExternalLinkSafely(waUrl);

  return {
    status: 'opened_wa_with_download',
    fileName,
    message: `Downloaded ${fileName}, copied statement summary, and opened WhatsApp chat for ${phoneCheck.displayPhone}. Attach the downloaded PDF in WhatsApp and tap Send.`,
  };
}

export { buildExcelWorkbookBuffer };
