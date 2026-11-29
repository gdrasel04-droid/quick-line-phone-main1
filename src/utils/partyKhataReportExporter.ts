import { Customer, StoreSettings, Supplier } from '../types';
import { DatabaseState, formatBHD } from '../services/storage';
import {
  buildCustomerFullLedger,
  buildSupplierFullLedger,
  computeCustomerSummary,
  computeSupplierSummary,
  extractDateOnly,
  PartyFullLedgerResult,
  PartyLedgerItemLine,
} from './partyLedgerEngine';
import { roundBHD } from './consignmentVat';
import {
  downloadReportPdf,
  exportReportToExcel,
  ReportPdfOptions,
} from './universalReportExporter';

export type KhataSectionCategory = 'customers' | 'parties' | 'suppliers';

export function isWholesalePartyRecord(supplier: Supplier): boolean {
  return supplier.partyType === 'wholesale';
}

export function isPeriodDateWithin(
  dateStr: string | undefined,
  startDate?: string,
  endDate?: string
): boolean {
  const d = extractDateOnly(dateStr);
  if (!startDate && !endDate) return true;
  if (!d) return false;
  if (startDate && d < startDate) return false;
  if (endDate && d > endDate) return false;
  return true;
}

export function formatItemsCompactSummary(items?: PartyLedgerItemLine[]): string {
  if (!items || items.length === 0) return '-';
  return items
    .map((it) => `${it.productName} (${it.quantity} x ${it.unitPrice.toFixed(3)} = ${it.total.toFixed(3)})`)
    .join('; ');
}

export function filterLedgerSubCollectionsByPeriod(
  ledger: PartyFullLedgerResult,
  startDate?: string,
  endDate?: string
): {
  returnsAndCreditNotes: PartyFullLedgerResult['returnsAndCreditNotes'];
  payments: PartyFullLedgerResult['payments'];
  advances: PartyFullLedgerResult['advances'];
} {
  return {
    returnsAndCreditNotes: ledger.returnsAndCreditNotes.filter((r) =>
      isPeriodDateWithin(r.date, startDate, endDate)
    ),
    payments: ledger.payments.filter((p) =>
      isPeriodDateWithin(p.date || p.createdAt, startDate, endDate)
    ),
    advances: ledger.advances.filter((a) =>
      isPeriodDateWithin(a.date || a.createdAt, startDate, endDate)
    ),
  };
}

function sanitizeSlug(raw: string): string {
  return (
    (raw || 'khata')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'khata'
  );
}

// =========================================================
// INDIVIDUAL KHATA STATEMENT PDF & EXCEL
// =========================================================

export function buildIndividualKhataPdfOptions(params: {
  category: KhataSectionCategory;
  customer?: Customer;
  supplier?: Supplier;
  state: Readonly<DatabaseState>;
  shopId?: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
  shopName?: string;
}): ReportPdfOptions | null {
  const { category, customer, supplier, state, shopId, startDate, endDate, periodLabel, settings, shopName } = params;

  if (category === 'customers' && customer) {
    const summary = computeCustomerSummary(customer, state, shopId);
    const ledger = buildCustomerFullLedger(customer, state, {
      startDate,
      endDate,
      shopId,
    });
    const scoped = filterLedgerSubCollectionsByPeriod(ledger, startDate, endDate);

    const ledgerRows = [
      {
        date: startDate || ledger.entries[0]?.date || '-',
        type: 'Opening Balance',
        reference: '-',
        items: '-',
        amount: '-',
        dueChange: '-',
        runningDue: formatBHD(ledger.openingDueBalance),
        runningAdv: formatBHD(ledger.openingAdvanceBalance),
        _isSubtotal: true,
      },
      ...ledger.entries.map((e) => ({
        date: e.date || '-',
        type: e.typeLabel + (e.statusTag ? ` [${e.statusTag}]` : ''),
        reference: e.reference || '-',
        items: formatItemsCompactSummary(e.items),
        amount: formatBHD(e.amount),
        dueChange: e.dueDelta === 0 ? '-' : `${e.dueDelta > 0 ? '+' : ''}${e.dueDelta.toFixed(3)}`,
        runningDue: formatBHD(e.runningDueBalance),
        runningAdv: formatBHD(e.runningAdvanceBalance),
      })),
      {
        date: endDate || '-',
        type: 'Closing Balance',
        reference: '-',
        items: '-',
        amount: '-',
        dueChange: '-',
        runningDue: formatBHD(ledger.closingDueBalance),
        runningAdv: formatBHD(ledger.closingAdvanceBalance),
        _isTotal: true,
      },
    ];

    const invoiceRows = ledger.sales.map((s) => ({
      date: extractDateOnly(s.date || s.createdAt) || '-',
      invoice: s.invoiceNumber,
      items: (s.items || [])
        .map((it) => `${it.productName} (${it.quantity} x ${(it.unitPrice || it.sellingPrice || 0).toFixed(3)} = ${(it.total || 0).toFixed(3)})`)
        .join('; ') || '-',
      qty: (s.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
      total: formatBHD(s.grandTotal || 0),
      paid: formatBHD(s.paidAmount || 0),
      advUsed: formatBHD(s.advanceAmountUsed || 0),
      due: formatBHD(s.dueAmount || 0),
      status:
        s.status === 'refunded'
          ? 'Refunded'
          : (s.dueAmount || 0) > 0.0001
          ? (s.paidAmount || 0) > 0
            ? 'Partial'
            : 'Due'
          : 'Paid',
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
      }))
    );

    const returnRows = scoped.returnsAndCreditNotes.map((r) => ({
      date: r.date || '-',
      reference: r.reference,
      kind: r.kind,
      linked: r.linkedInvoice || '-',
      amount: formatBHD(r.amount),
      notes: r.notes || '',
    }));

    const paymentAndAdvRows = [
      ...scoped.payments
        .filter((p) => p.referenceType !== 'advance_deposit' && p.referenceType !== 'advance_refund' && p.referenceType !== 'advance_reversal')
        .map((p) => ({
          date: extractDateOnly(p.date || p.createdAt) || '-',
          kind: p.type === 'refund' ? 'Refund Payout' : 'Payment Received',
          ref: p.voucherNo + (p.referenceInvoice ? ` (${p.referenceInvoice})` : ''),
          method: (p.paymentMethod || '-').toUpperCase(),
          amount: formatBHD(p.amount || 0),
          notes: p.notes || '',
        })),
      ...scoped.advances.map((a) => ({
        date: extractDateOnly(a.date || a.createdAt) || '-',
        kind: `Advance ${a.type.toUpperCase()}${a.isReversal ? ' (REV)' : ''}`,
        ref: ('invoiceNumber' in a ? a.invoiceNumber : undefined) || a.reference || '-',
        method: (a.paymentMethod || '-').toUpperCase(),
        amount: formatBHD(a.amount || 0),
        notes: a.notes || '',
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    return {
      fileName: `Customer_Khata_${sanitizeSlug(customer.name)}.pdf`,
      title: `PARTY LEDGER STATEMENT (CUSTOMER KHATA) — ${customer.name}`,
      subtitle: `Customer Account • ${customer.phone || 'No Phone'}${customer.cprNumber ? ` • CPR: ${customer.cprNumber}` : ''}`,
      periodLabel,
      settings,
      shopName,
      orientation: 'landscape',
      infoBanner: [
        `Customer: ${customer.name}`,
        customer.phone ? `Mobile: ${customer.phone}` : null,
        customer.address ? `Address: ${customer.address}` : null,
        `Opening Due: ${formatBHD(ledger.openingDueBalance)}`,
        `Closing Due: ${formatBHD(ledger.closingDueBalance)}`,
        `Advance Balance: ${formatBHD(ledger.closingAdvanceBalance)}`,
      ]
        .filter(Boolean)
        .join('  |  '),
      summaryCards: [
        { label: 'Sales / Purchases', value: formatBHD(ledger.periodBilledTotal), sublabel: `${ledger.totalSalesOrPurchasesCount} inv • ${ledger.totalPiecesCount} pcs`, tone: 'blue' },
        { label: 'Returns & Credits', value: formatBHD(ledger.periodReturnsTotal), tone: 'amber' },
        { label: 'Payments Received', value: formatBHD(ledger.periodPaymentsTotal), tone: 'emerald' },
        { label: 'Advance (Bal / Used)', value: `${formatBHD(ledger.closingAdvanceBalance)} / ${formatBHD(ledger.periodAdvanceUsedTotal)}`, tone: 'indigo' },
        { label: 'Due / Outstanding', value: formatBHD(ledger.closingDueBalance), sublabel: `All-time billed: ${formatBHD(summary.totalPurchased)}`, tone: ledger.closingDueBalance > 0 ? 'rose' : 'slate' },
      ],
      sections: [
        {
          title: `1. Chronological Khata Running Balance (${ledger.entries.length} Transactions)`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.85 },
            { key: 'type', label: 'Transaction', widthRatio: 1.35, bold: true },
            { key: 'reference', label: 'Invoice / Ref #', widthRatio: 1.2 },
            { key: 'items', label: 'Items (Name, Qty, Rate, Amt)', widthRatio: 2.2 },
            { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.85 },
            { key: 'dueChange', label: 'Due +/-', align: 'right', widthRatio: 0.8 },
            { key: 'runningDue', label: 'Running Due', align: 'right', widthRatio: 0.95, bold: true },
            { key: 'runningAdv', label: 'Running Adv', align: 'right', widthRatio: 0.9 },
          ],
          rows: ledgerRows,
        },
        {
          title: `2. Invoice-Wise History with Items (${invoiceRows.length} Invoices)`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.85 },
            { key: 'invoice', label: 'Invoice #', widthRatio: 1.15, bold: true },
            { key: 'items', label: 'Items (Name, Qty & Amount)', widthRatio: 2.5 },
            { key: 'qty', label: 'Qty', align: 'right', widthRatio: 0.55 },
            { key: 'total', label: 'Total', align: 'right', widthRatio: 0.9, bold: true },
            { key: 'paid', label: 'Paid', align: 'right', widthRatio: 0.85 },
            { key: 'advUsed', label: 'Adv Used', align: 'right', widthRatio: 0.8 },
            { key: 'due', label: 'Due', align: 'right', widthRatio: 0.85 },
            { key: 'status', label: 'Status', widthRatio: 0.7 },
          ],
          rows: invoiceRows,
          emptyMessage: 'No sales invoices in this period.',
        },
        {
          title: `3. Item-Wise Breakdown (${itemRows.length} Lines)`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.85 },
            { key: 'invoice', label: 'Invoice #', widthRatio: 1.15 },
            { key: 'product', label: 'Item / Product', widthRatio: 2.4, bold: true },
            { key: 'qty', label: 'Qty', align: 'right', widthRatio: 0.6 },
            { key: 'unitPrice', label: 'Unit Price', align: 'right', widthRatio: 0.9 },
            { key: 'discount', label: 'Discount', align: 'right', widthRatio: 0.8 },
            { key: 'total', label: 'Line Amount', align: 'right', widthRatio: 0.95, bold: true },
          ],
          rows: itemRows,
          emptyMessage: 'No item lines in this period.',
        },
        {
          title: `4. Returns & Credit Notes (${returnRows.length})`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.9 },
            { key: 'reference', label: 'Reference', widthRatio: 1.25, bold: true },
            { key: 'kind', label: 'Type', widthRatio: 1.15 },
            { key: 'linked', label: 'Linked Invoice', widthRatio: 1.15 },
            { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.95 },
            { key: 'notes', label: 'Notes', widthRatio: 2.2 },
          ],
          rows: returnRows,
          emptyMessage: 'No returns or credit notes in this period.',
        },
        {
          title: `5. Payments & Advances (${paymentAndAdvRows.length})`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.9 },
            { key: 'kind', label: 'Entry Type', widthRatio: 1.3, bold: true },
            { key: 'ref', label: 'Voucher / Invoice Ref', widthRatio: 1.35 },
            { key: 'method', label: 'Method', widthRatio: 0.9 },
            { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.95, bold: true },
            { key: 'notes', label: 'Notes', widthRatio: 2.1 },
          ],
          rows: paymentAndAdvRows,
          emptyMessage: 'No payment or advance transactions in this period.',
        },
      ],
    };
  }

  if ((category === 'parties' || category === 'suppliers') && supplier) {
    const summary = computeSupplierSummary(supplier, state, shopId);
    const ledger = buildSupplierFullLedger(supplier, state, {
      startDate,
      endDate,
      shopId,
    });
    const scoped = filterLedgerSubCollectionsByPeriod(ledger, startDate, endDate);
    const partyTitle = supplier.companyName || supplier.name || 'Supplier';
    const roleHeading = category === 'parties' ? 'PARTY KHATA' : 'SUPPLIER KHATA';

    const ledgerRows = [
      {
        date: startDate || ledger.entries[0]?.date || '-',
        type: 'Opening Balance',
        reference: '-',
        items: '-',
        amount: '-',
        dueChange: '-',
        runningDue: formatBHD(ledger.openingDueBalance),
        runningAdv: formatBHD(ledger.openingAdvanceBalance),
        _isSubtotal: true,
      },
      ...ledger.entries.map((e) => ({
        date: e.date || '-',
        type: e.typeLabel + (e.statusTag ? ` [${e.statusTag}]` : ''),
        reference: e.reference || '-',
        items: formatItemsCompactSummary(e.items),
        amount: formatBHD(e.amount),
        dueChange: e.dueDelta === 0 ? '-' : `${e.dueDelta > 0 ? '+' : ''}${e.dueDelta.toFixed(3)}`,
        runningDue: formatBHD(e.runningDueBalance),
        runningAdv: formatBHD(e.runningAdvanceBalance),
      })),
      {
        date: endDate || '-',
        type: 'Closing Balance',
        reference: '-',
        items: '-',
        amount: '-',
        dueChange: '-',
        runningDue: formatBHD(ledger.closingDueBalance),
        runningAdv: formatBHD(ledger.closingAdvanceBalance),
        _isTotal: true,
      },
    ];

    const poRows = ledger.purchases.map((po) => ({
      date: extractDateOnly(po.date || po.createdAt) || '-',
      poNumber: po.purchaseNumber + (po.supplierInvoiceNo ? ` / ${po.supplierInvoiceNo}` : ''),
      items: (po.items || [])
        .map(
          (it) =>
            `${it.productName || it.name || 'Item'} (${it.quantity} x ${(it.costPrice || it.unitPrice || it.purchasePrice || 0).toFixed(3)} = ${(it.total || 0).toFixed(3)})`
        )
        .join('; ') || '-',
      qty: (po.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
      total: formatBHD(po.grandTotal || 0),
      paid: formatBHD(po.paidAmount || 0),
      due: formatBHD(po.dueAmount || 0),
      status: po.paymentStatus === 'paid' ? 'Paid' : po.paymentStatus === 'partial' ? 'Partial' : 'Unpaid',
    }));

    const itemRows = ledger.purchases.flatMap((po) =>
      (po.items || []).map((it) => ({
        date: extractDateOnly(po.date || po.createdAt) || '-',
        poNumber: po.purchaseNumber,
        product: (it.productName || it.name || 'Item') + (it.imeis?.length ? ` [IMEI: ${it.imeis.join(', ')}]` : ''),
        qty: it.quantity || 0,
        unitCost: formatBHD(it.costPrice || it.unitPrice || it.purchasePrice || 0),
        total: formatBHD(it.total || 0),
      }))
    );

    const returnRows = scoped.returnsAndCreditNotes.map((r) => ({
      date: r.date || '-',
      reference: r.reference,
      kind: r.kind,
      amount: formatBHD(r.amount),
      notes: r.notes || '',
    }));

    const paymentAndAdvRows = [
      ...scoped.payments
        .filter((p) => p.referenceType !== 'supplier_advance_deposit' && p.referenceType !== 'supplier_advance_refund' && p.referenceType !== 'advance_reversal')
        .map((p) => ({
          date: extractDateOnly(p.date || p.createdAt) || '-',
          kind: 'Supplier Payment',
          ref: p.voucherNo + (p.referenceInvoice ? ` (${p.referenceInvoice})` : ''),
          method: (p.paymentMethod || '-').toUpperCase(),
          amount: formatBHD(p.amount || 0),
          notes: p.notes || '',
        })),
      ...scoped.advances.map((a) => ({
        date: extractDateOnly(a.date || a.createdAt) || '-',
        kind: `Advance ${a.type.toUpperCase()}${a.isReversal ? ' (REV)' : ''}`,
        ref: ('purchaseNumber' in a ? a.purchaseNumber : undefined) || a.reference || '-',
        method: (a.paymentMethod || '-').toUpperCase(),
        amount: formatBHD(a.amount || 0),
        notes: a.notes || '',
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    return {
      fileName: `${category === 'parties' ? 'Party' : 'Supplier'}_Khata_${sanitizeSlug(partyTitle)}.pdf`,
      title: `PARTY LEDGER STATEMENT (${roleHeading}) — ${partyTitle}`,
      subtitle: `${(supplier.partyType || 'supplier').toUpperCase()} • ${supplier.phone || 'No Phone'}${supplier.vatNumber ? ` • VAT TRN: ${supplier.vatNumber}` : ''}`,
      periodLabel,
      settings,
      shopName,
      orientation: 'landscape',
      infoBanner: [
        `Account: ${partyTitle}`,
        supplier.contactPerson ? `Contact: ${supplier.contactPerson}` : null,
        supplier.phone ? `Mobile: ${supplier.phone}` : null,
        `Opening Payable: ${formatBHD(ledger.openingDueBalance)}`,
        `Closing Payable Due: ${formatBHD(ledger.closingDueBalance)}`,
        `Advance Held: ${formatBHD(ledger.closingAdvanceBalance)}`,
      ]
        .filter(Boolean)
        .join('  |  '),
      summaryCards: [
        { label: 'Total Purchases', value: formatBHD(ledger.periodBilledTotal), sublabel: `${ledger.totalSalesOrPurchasesCount} bills • ${ledger.totalPiecesCount} pcs`, tone: 'blue' },
        { label: 'Purchase Returns', value: formatBHD(ledger.periodReturnsTotal), tone: 'amber' },
        { label: 'Payments Made', value: formatBHD(ledger.periodPaymentsTotal), tone: 'emerald' },
        { label: 'Advance (Bal / Used)', value: `${formatBHD(ledger.closingAdvanceBalance)} / ${formatBHD(ledger.periodAdvanceUsedTotal)}`, tone: 'indigo' },
        { label: 'Payable / Due Balance', value: formatBHD(ledger.closingDueBalance), sublabel: `All-time billed: ${formatBHD(summary.totalPurchased)}`, tone: ledger.closingDueBalance > 0 ? 'rose' : 'slate' },
      ],
      sections: [
        {
          title: `1. Chronological Khata Running Balance (${ledger.entries.length} Transactions)`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.85 },
            { key: 'type', label: 'Transaction', widthRatio: 1.35, bold: true },
            { key: 'reference', label: 'Bill / PO #', widthRatio: 1.2 },
            { key: 'items', label: 'Items (Name, Qty, Cost, Amt)', widthRatio: 2.2 },
            { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.85 },
            { key: 'dueChange', label: 'Payable +/-', align: 'right', widthRatio: 0.8 },
            { key: 'runningDue', label: 'Running Payable', align: 'right', widthRatio: 0.95, bold: true },
            { key: 'runningAdv', label: 'Running Adv', align: 'right', widthRatio: 0.9 },
          ],
          rows: ledgerRows,
        },
        {
          title: `2. Purchase Bills / POs with Items (${poRows.length} Bills)`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.85 },
            { key: 'poNumber', label: 'PO / Bill #', widthRatio: 1.25, bold: true },
            { key: 'items', label: 'Items (Name, Qty & Amount)', widthRatio: 2.5 },
            { key: 'qty', label: 'Qty', align: 'right', widthRatio: 0.55 },
            { key: 'total', label: 'Total', align: 'right', widthRatio: 0.9, bold: true },
            { key: 'paid', label: 'Paid', align: 'right', widthRatio: 0.85 },
            { key: 'due', label: 'Due', align: 'right', widthRatio: 0.85 },
            { key: 'status', label: 'Status', widthRatio: 0.7 },
          ],
          rows: poRows,
          emptyMessage: 'No purchase bills in this period.',
        },
        {
          title: `3. Item-Wise Purchase Lines (${itemRows.length} Lines)`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.85 },
            { key: 'poNumber', label: 'PO #', widthRatio: 1.15 },
            { key: 'product', label: 'Item / Product', widthRatio: 2.6, bold: true },
            { key: 'qty', label: 'Qty', align: 'right', widthRatio: 0.6 },
            { key: 'unitCost', label: 'Unit Cost', align: 'right', widthRatio: 0.95 },
            { key: 'total', label: 'Line Amount', align: 'right', widthRatio: 0.95, bold: true },
          ],
          rows: itemRows,
          emptyMessage: 'No item lines in this period.',
        },
        {
          title: `4. Purchase Returns (${returnRows.length})`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.9 },
            { key: 'reference', label: 'Reference', widthRatio: 1.3, bold: true },
            { key: 'kind', label: 'Type', widthRatio: 1.2 },
            { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.95 },
            { key: 'notes', label: 'Notes', widthRatio: 2.4 },
          ],
          rows: returnRows,
          emptyMessage: 'No purchase returns in this period.',
        },
        {
          title: `5. Payments & Advances (${paymentAndAdvRows.length})`,
          columns: [
            { key: 'date', label: 'Date', widthRatio: 0.9 },
            { key: 'kind', label: 'Entry Type', widthRatio: 1.3, bold: true },
            { key: 'ref', label: 'Voucher / PO Ref', widthRatio: 1.35 },
            { key: 'method', label: 'Method', widthRatio: 0.9 },
            { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.95, bold: true },
            { key: 'notes', label: 'Notes', widthRatio: 2.1 },
          ],
          rows: paymentAndAdvRows,
          emptyMessage: 'No payment or advance transactions in this period.',
        },
      ],
    };
  }

  return null;
}

export async function downloadIndividualKhataPdf(params: {
  category: KhataSectionCategory;
  customer?: Customer;
  supplier?: Supplier;
  state: Readonly<DatabaseState>;
  shopId?: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
  shopName?: string;
}): Promise<void> {
  const opts = buildIndividualKhataPdfOptions(params);
  if (!opts) return;
  await downloadReportPdf(opts);
}

export function exportIndividualKhataExcel(params: {
  category: KhataSectionCategory;
  customer?: Customer;
  supplier?: Supplier;
  state: Readonly<DatabaseState>;
  shopId?: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
  shopName?: string;
}): void {
  const { category, customer, supplier, state, shopId, startDate, endDate, periodLabel, settings, shopName } = params;
  const resolvedShopName = shopName || settings?.shopName || settings?.storeName || 'QUICK BILL';

  if (category === 'customers' && customer) {
    const summary = computeCustomerSummary(customer, state, shopId);
    const ledger = buildCustomerFullLedger(customer, state, { startDate, endDate, shopId });
    const scoped = filterLedgerSubCollectionsByPeriod(ledger, startDate, endDate);

    exportReportToExcel({
      fileName: `Customer_Khata_${sanitizeSlug(customer.name)}.xlsx`,
      reportTitle: `CUSTOMER KHATA STATEMENT — ${customer.name}`,
      shopName: resolvedShopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel,
      summaryRows: [
        { label: 'Customer Name', value: customer.name },
        { label: 'Mobile Number', value: customer.phone || '-' },
        { label: 'CPR Number', value: customer.cprNumber || '-' },
        { label: 'Period Sales / Purchases (BHD)', value: ledger.periodBilledTotal },
        { label: 'Period Returns / Credits (BHD)', value: ledger.periodReturnsTotal },
        { label: 'Period Payments Received (BHD)', value: ledger.periodPaymentsTotal },
        { label: 'Period Advances Used (BHD)', value: ledger.periodAdvanceUsedTotal },
        { label: 'Opening Due Balance (BHD)', value: ledger.openingDueBalance },
        { label: 'Closing Due / Outstanding (BHD)', value: ledger.closingDueBalance },
        { label: 'Closing Advance Balance (BHD)', value: ledger.closingAdvanceBalance },
        { label: 'All-Time Total Purchases (BHD)', value: summary.totalPurchased },
      ],
      sheets: [
        {
          sheetName: 'Khata Running Ledger',
          title: `Chronological Customer Khata — ${customer.name}`,
          headers: [
            'Date',
            'Date/Time',
            'Customer Name',
            'Transaction Type',
            'Invoice / Ref #',
            'Items Summary',
            'Payment Method',
            'Amount (BHD)',
            'Due Change (+/-)',
            'Advance Change (+/-)',
            'Running Due Balance',
            'Running Advance Balance',
            'Status',
            'Notes',
          ],
          rows: [
            [
              startDate || '-',
              '-',
              customer.name,
              'Opening Balance',
              '-',
              '-',
              '-',
              0,
              0,
              0,
              ledger.openingDueBalance,
              ledger.openingAdvanceBalance,
              'OPENING',
              'Brought forward',
            ],
            ...ledger.entries.map((e) => [
              e.date,
              e.dateTime,
              customer.name,
              e.typeLabel,
              e.reference,
              formatItemsCompactSummary(e.items),
              e.paymentMethod || '',
              e.amount,
              e.dueDelta,
              e.advanceDelta,
              e.runningDueBalance,
              e.runningAdvanceBalance,
              e.statusTag || 'Active',
              e.notes || '',
            ]),
            [
              endDate || '-',
              '-',
              customer.name,
              'Closing Balance',
              '-',
              '-',
              '-',
              0,
              0,
              0,
              ledger.closingDueBalance,
              ledger.closingAdvanceBalance,
              'CLOSING',
              'Ending balance',
            ],
          ],
        },
        {
          sheetName: 'Invoices',
          title: `Invoice-Wise History — ${customer.name}`,
          headers: ['Date', 'Invoice #', 'Customer Name', 'Items Summary', 'Qty', 'Subtotal', 'Discount', 'VAT', 'Grand Total', 'Paid', 'Advance Used', 'Due', 'Method', 'Status'],
          rows: ledger.sales.map((s) => [
            extractDateOnly(s.date || s.createdAt),
            s.invoiceNumber,
            customer.name,
            (s.items || [])
              .map((it) => `${it.productName} (${it.quantity} x ${(it.unitPrice || it.sellingPrice || 0).toFixed(3)})`)
              .join('; '),
            (s.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
            s.subtotal || 0,
            s.discount || 0,
            s.taxAmount || 0,
            s.grandTotal || 0,
            s.paidAmount || 0,
            s.advanceAmountUsed || 0,
            s.dueAmount || 0,
            s.paymentMethod,
            s.status === 'refunded' ? 'Refunded' : (s.dueAmount || 0) > 0.0001 ? 'Due' : 'Paid',
          ]),
        },
        {
          sheetName: 'Invoice Items',
          title: `Item-Wise Details — ${customer.name}`,
          headers: ['Date', 'Invoice #', 'Customer Name', 'Item Name', 'SKU', 'IMEI', 'Quantity', 'Unit Price', 'Discount', 'Line Amount'],
          rows: ledger.sales.flatMap((s) =>
            (s.items || []).map((it) => [
              extractDateOnly(s.date || s.createdAt),
              s.invoiceNumber,
              customer.name,
              it.productName,
              it.sku || it.barcode || '',
              it.imei || (it.imeiNumbers || []).join(', '),
              it.quantity || 0,
              it.unitPrice || it.sellingPrice || 0,
              it.discount || 0,
              it.total || 0,
            ])
          ),
        },
        {
          sheetName: 'Returns & Credits',
          title: `Returns & Credit Notes — ${customer.name}`,
          headers: ['Date', 'Reference', 'Type', 'Linked Invoice', 'Amount (BHD)', 'Notes'],
          rows: scoped.returnsAndCreditNotes.map((r) => [
            r.date,
            r.reference,
            r.kind,
            r.linkedInvoice || '',
            r.amount,
            r.notes || '',
          ]),
        },
        {
          sheetName: 'Payments & Advances',
          title: `Payments & Advances — ${customer.name}`,
          headers: ['Date', 'Entry Type', 'Voucher / Ref', 'Method', 'Amount (BHD)', 'Notes'],
          rows: [
            ...scoped.payments
              .filter((p) => p.referenceType !== 'advance_deposit' && p.referenceType !== 'advance_refund' && p.referenceType !== 'advance_reversal')
              .map((p) => [
                extractDateOnly(p.date || p.createdAt),
                p.type === 'refund' ? 'Refund Payout' : 'Payment Received',
                p.voucherNo + (p.referenceInvoice ? ` (${p.referenceInvoice})` : ''),
                p.paymentMethod,
                p.amount,
                p.notes || '',
              ]),
            ...scoped.advances.map((a) => [
              extractDateOnly(a.date || a.createdAt),
              `Advance ${a.type}`,
              ('invoiceNumber' in a ? a.invoiceNumber : undefined) || a.reference || '',
              a.paymentMethod || '',
              a.amount,
              a.notes || '',
            ]),
          ],
        },
      ],
    });
    return;
  }

  if ((category === 'parties' || category === 'suppliers') && supplier) {
    const summary = computeSupplierSummary(supplier, state, shopId);
    const ledger = buildSupplierFullLedger(supplier, state, { startDate, endDate, shopId });
    const scoped = filterLedgerSubCollectionsByPeriod(ledger, startDate, endDate);
    const partyTitle = supplier.companyName || supplier.name || 'Supplier';
    const labelPrefix = category === 'parties' ? 'Party' : 'Supplier';

    exportReportToExcel({
      fileName: `${labelPrefix}_Khata_${sanitizeSlug(partyTitle)}.xlsx`,
      reportTitle: `${labelPrefix.toUpperCase()} KHATA STATEMENT — ${partyTitle}`,
      shopName: resolvedShopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel,
      summaryRows: [
        { label: `${labelPrefix} Name`, value: partyTitle },
        { label: 'Category', value: (supplier.partyType || 'supplier').toUpperCase() },
        { label: 'Mobile Number', value: supplier.phone || '-' },
        { label: 'VAT TRN', value: supplier.vatNumber || '-' },
        { label: 'Period Purchases (BHD)', value: ledger.periodBilledTotal },
        { label: 'Period Purchase Returns (BHD)', value: ledger.periodReturnsTotal },
        { label: 'Period Payments Made (BHD)', value: ledger.periodPaymentsTotal },
        { label: 'Period Advances Applied (BHD)', value: ledger.periodAdvanceUsedTotal },
        { label: 'Opening Payable Balance (BHD)', value: ledger.openingDueBalance },
        { label: 'Closing Payable / Due (BHD)', value: ledger.closingDueBalance },
        { label: 'Closing Advance Balance (BHD)', value: ledger.closingAdvanceBalance },
        { label: 'All-Time Total Purchased (BHD)', value: summary.totalPurchased },
      ],
      sheets: [
        {
          sheetName: 'Khata Running Ledger',
          title: `Chronological ${labelPrefix} Khata — ${partyTitle}`,
          headers: [
            'Date',
            'Date/Time',
            `${labelPrefix} Name`,
            'Transaction Type',
            'PO / Bill Ref #',
            'Items Summary',
            'Payment Method',
            'Amount (BHD)',
            'Payable Change (+/-)',
            'Advance Change (+/-)',
            'Running Payable Balance',
            'Running Advance Balance',
            'Status',
            'Notes',
          ],
          rows: [
            [
              startDate || '-',
              '-',
              partyTitle,
              'Opening Balance',
              '-',
              '-',
              '-',
              0,
              0,
              0,
              ledger.openingDueBalance,
              ledger.openingAdvanceBalance,
              'OPENING',
              'Brought forward',
            ],
            ...ledger.entries.map((e) => [
              e.date,
              e.dateTime,
              partyTitle,
              e.typeLabel,
              e.reference,
              formatItemsCompactSummary(e.items),
              e.paymentMethod || '',
              e.amount,
              e.dueDelta,
              e.advanceDelta,
              e.runningDueBalance,
              e.runningAdvanceBalance,
              e.statusTag || 'Active',
              e.notes || '',
            ]),
            [
              endDate || '-',
              '-',
              partyTitle,
              'Closing Balance',
              '-',
              '-',
              '-',
              0,
              0,
              0,
              ledger.closingDueBalance,
              ledger.closingAdvanceBalance,
              'CLOSING',
              'Ending balance',
            ],
          ],
        },
        {
          sheetName: 'Purchase Bills',
          title: `Purchase Bills — ${partyTitle}`,
          headers: ['Date', 'PO #', 'Supplier Bill #', `${labelPrefix} Name`, 'Items Summary', 'Qty', 'Subtotal', 'VAT', 'Grand Total', 'Paid', 'Due', 'Method', 'Status'],
          rows: ledger.purchases.map((po) => [
            extractDateOnly(po.date || po.createdAt),
            po.purchaseNumber,
            po.supplierInvoiceNo || '',
            partyTitle,
            (po.items || [])
              .map((it) => `${it.productName || it.name || 'Item'} (${it.quantity} x ${(it.costPrice || it.unitPrice || it.purchasePrice || 0).toFixed(3)})`)
              .join('; '),
            (po.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
            po.subtotal || 0,
            po.taxAmount || 0,
            po.grandTotal || 0,
            po.paidAmount || 0,
            po.dueAmount || 0,
            po.paymentMethod,
            po.paymentStatus,
          ]),
        },
        {
          sheetName: 'Purchase Items',
          title: `Item-Wise Purchase Details — ${partyTitle}`,
          headers: ['Date', 'PO #', `${labelPrefix} Name`, 'Item Name', 'SKU', 'IMEIs', 'Quantity', 'Unit Cost', 'Discount', 'Line Amount'],
          rows: ledger.purchases.flatMap((po) =>
            (po.items || []).map((it) => [
              extractDateOnly(po.date || po.createdAt),
              po.purchaseNumber,
              partyTitle,
              it.productName || it.name || '',
              it.sku || it.barcode || '',
              (it.imeis || []).join(', '),
              it.quantity || 0,
              it.costPrice || it.unitPrice || it.purchasePrice || 0,
              it.lineDiscount || 0,
              it.total || 0,
            ])
          ),
        },
        {
          sheetName: 'Returns',
          title: `Purchase Returns — ${partyTitle}`,
          headers: ['Date', 'Reference', 'Type', 'Amount (BHD)', 'Notes'],
          rows: scoped.returnsAndCreditNotes.map((r) => [r.date, r.reference, r.kind, r.amount, r.notes || '']),
        },
        {
          sheetName: 'Payments & Advances',
          title: `Payments & Advances — ${partyTitle}`,
          headers: ['Date', 'Entry Type', 'Voucher / PO Ref', 'Method', 'Amount (BHD)', 'Notes'],
          rows: [
            ...scoped.payments
              .filter((p) => p.referenceType !== 'supplier_advance_deposit' && p.referenceType !== 'supplier_advance_refund' && p.referenceType !== 'advance_reversal')
              .map((p) => [
                extractDateOnly(p.date || p.createdAt),
                'Supplier Payment',
                p.voucherNo + (p.referenceInvoice ? ` (${p.referenceInvoice})` : ''),
                p.paymentMethod,
                p.amount,
                p.notes || '',
              ]),
            ...scoped.advances.map((a) => [
              extractDateOnly(a.date || a.createdAt),
              `Advance ${a.type}`,
              ('purchaseNumber' in a ? a.purchaseNumber : undefined) || a.reference || '',
              a.paymentMethod || '',
              a.amount,
              a.notes || '',
            ]),
          ],
        },
      ],
    });
  }
}

// =========================================================
// COMBINED EXPORTS: ALL CUSTOMERS / ALL PARTIES / ALL SUPPLIERS
// Every export includes complete transaction details, names, invoice numbers, dates, and items.
// =========================================================

export function buildCombinedCustomersKhataData(params: {
  customers: Customer[];
  state: Readonly<DatabaseState>;
  shopId?: string;
  startDate?: string;
  endDate?: string;
}) {
  const { customers, state, shopId, startDate, endDate } = params;
  const accountSummaries: Array<{
    customer: Customer;
    salesCount: number;
    billed: number;
    returns: number;
    payments: number;
    advancesUsed: number;
    openingDue: number;
    closingDue: number;
    closingAdvance: number;
  }> = [];

  const allLedgerRows: Array<{
    customerName: string;
    customerPhone: string;
    date: string;
    dateTime: string;
    typeLabel: string;
    reference: string;
    itemsSummary: string;
    paymentMethod: string;
    amount: number;
    dueDelta: number;
    advanceDelta: number;
    runningDue: number;
    runningAdvance: number;
    notes: string;
  }> = [];

  const allInvoiceRows: Array<{
    customerName: string;
    date: string;
    invoiceNumber: string;
    itemsSummary: string;
    qty: number;
    subtotal: number;
    discount: number;
    vat: number;
    grandTotal: number;
    paidAmount: number;
    advanceUsed: number;
    dueAmount: number;
    status: string;
  }> = [];

  const allItemRows: Array<{
    customerName: string;
    date: string;
    invoiceNumber: string;
    productName: string;
    sku: string;
    imei: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    total: number;
  }> = [];

  const allReturnsRows: Array<{
    customerName: string;
    date: string;
    reference: string;
    kind: string;
    linkedInvoice: string;
    amount: number;
    notes: string;
  }> = [];

  const allPaymentsAndAdvRows: Array<{
    customerName: string;
    date: string;
    entryType: string;
    reference: string;
    method: string;
    amount: number;
    notes: string;
  }> = [];

  customers.forEach((c) => {
    const ledger = buildCustomerFullLedger(c, state, { startDate, endDate, shopId });
    const scoped = filterLedgerSubCollectionsByPeriod(ledger, startDate, endDate);

    accountSummaries.push({
      customer: c,
      salesCount: ledger.totalSalesOrPurchasesCount,
      billed: ledger.periodBilledTotal,
      returns: ledger.periodReturnsTotal,
      payments: ledger.periodPaymentsTotal,
      advancesUsed: ledger.periodAdvanceUsedTotal,
      openingDue: ledger.openingDueBalance,
      closingDue: ledger.closingDueBalance,
      closingAdvance: ledger.closingAdvanceBalance,
    });

    ledger.entries.forEach((e) => {
      allLedgerRows.push({
        customerName: c.name,
        customerPhone: c.phone || '',
        date: e.date,
        dateTime: e.dateTime,
        typeLabel: e.typeLabel + (e.statusTag ? ` [${e.statusTag}]` : ''),
        reference: e.reference,
        itemsSummary: formatItemsCompactSummary(e.items),
        paymentMethod: e.paymentMethod || '',
        amount: e.amount,
        dueDelta: e.dueDelta,
        advanceDelta: e.advanceDelta,
        runningDue: e.runningDueBalance,
        runningAdvance: e.runningAdvanceBalance,
        notes: e.notes || '',
      });
    });

    ledger.sales.forEach((s) => {
      allInvoiceRows.push({
        customerName: c.name,
        date: extractDateOnly(s.date || s.createdAt),
        invoiceNumber: s.invoiceNumber,
        itemsSummary: (s.items || [])
          .map((it) => `${it.productName} (${it.quantity} x ${(it.unitPrice || it.sellingPrice || 0).toFixed(3)})`)
          .join('; '),
        qty: (s.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
        subtotal: s.subtotal || 0,
        discount: s.discount || 0,
        vat: s.taxAmount || 0,
        grandTotal: s.grandTotal || 0,
        paidAmount: s.paidAmount || 0,
        advanceUsed: s.advanceAmountUsed || 0,
        dueAmount: s.dueAmount || 0,
        status: s.status === 'refunded' ? 'Refunded' : (s.dueAmount || 0) > 0.0001 ? 'Due' : 'Paid',
      });

      (s.items || []).forEach((it) => {
        allItemRows.push({
          customerName: c.name,
          date: extractDateOnly(s.date || s.createdAt),
          invoiceNumber: s.invoiceNumber,
          productName: it.productName || 'Item',
          sku: it.sku || it.barcode || '',
          imei: it.imei || (it.imeiNumbers || []).join(', '),
          quantity: it.quantity || 0,
          unitPrice: roundBHD(it.unitPrice || it.sellingPrice || 0),
          discount: roundBHD(it.discount || 0),
          total: roundBHD(it.total || 0),
        });
      });
    });

    scoped.returnsAndCreditNotes.forEach((r) => {
      allReturnsRows.push({
        customerName: c.name,
        date: r.date,
        reference: r.reference,
        kind: r.kind,
        linkedInvoice: r.linkedInvoice || '',
        amount: r.amount,
        notes: r.notes || '',
      });
    });

    scoped.payments
      .filter((p) => p.referenceType !== 'advance_deposit' && p.referenceType !== 'advance_refund' && p.referenceType !== 'advance_reversal')
      .forEach((p) => {
        allPaymentsAndAdvRows.push({
          customerName: c.name,
          date: extractDateOnly(p.date || p.createdAt),
          entryType: p.type === 'refund' ? 'Refund Payout' : 'Payment Received',
          reference: p.voucherNo + (p.referenceInvoice ? ` (${p.referenceInvoice})` : ''),
          method: p.paymentMethod || '',
          amount: roundBHD(p.amount || 0),
          notes: p.notes || '',
        });
      });

    scoped.advances.forEach((a) => {
      allPaymentsAndAdvRows.push({
        customerName: c.name,
        date: extractDateOnly(a.date || a.createdAt),
        entryType: `Advance ${a.type.toUpperCase()}${a.isReversal ? ' (REV)' : ''}`,
        reference: ('invoiceNumber' in a ? a.invoiceNumber : undefined) || a.reference || '',
        method: a.paymentMethod || '',
        amount: roundBHD(a.amount || 0),
        notes: a.notes || '',
      });
    });
  });

  allLedgerRows.sort((a, b) => a.date.localeCompare(b.date) || a.customerName.localeCompare(b.customerName));
  allInvoiceRows.sort((a, b) => a.date.localeCompare(b.date) || a.customerName.localeCompare(b.customerName));
  allItemRows.sort((a, b) => a.date.localeCompare(b.date) || a.customerName.localeCompare(b.customerName));
  allReturnsRows.sort((a, b) => a.date.localeCompare(b.date));
  allPaymentsAndAdvRows.sort((a, b) => a.date.localeCompare(b.date));

  return {
    accountSummaries,
    allLedgerRows,
    allInvoiceRows,
    allItemRows,
    allReturnsRows,
    allPaymentsAndAdvRows,
    totals: {
      count: accountSummaries.length,
      billed: roundBHD(accountSummaries.reduce((s, a) => s + a.billed, 0)),
      returns: roundBHD(accountSummaries.reduce((s, a) => s + a.returns, 0)),
      payments: roundBHD(accountSummaries.reduce((s, a) => s + a.payments, 0)),
      closingDue: roundBHD(accountSummaries.reduce((s, a) => s + a.closingDue, 0)),
      closingAdvance: roundBHD(accountSummaries.reduce((s, a) => s + a.closingAdvance, 0)),
    },
  };
}

export async function downloadAllCustomersKhataPdf(params: {
  customers: Customer[];
  state: Readonly<DatabaseState>;
  shopId?: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
  shopName?: string;
}): Promise<void> {
  const data = buildCombinedCustomersKhataData(params);
  await downloadReportPdf({
    fileName: `All_Customers_Khata_Combined_${new Date().toISOString().slice(0, 10)}.pdf`,
    title: 'COMBINED CUSTOMERS KHATA & COMPLETE LEDGER STATEMENT',
    subtitle: `All Customers (${data.totals.count} Accounts • ${data.allLedgerRows.length} Ledger Transactions • ${data.allInvoiceRows.length} Invoices)`,
    periodLabel: params.periodLabel,
    settings: params.settings,
    shopName: params.shopName,
    orientation: 'landscape',
    summaryCards: [
      { label: 'Total Customers', value: String(data.totals.count), tone: 'blue' },
      { label: 'Total Sales Billed', value: formatBHD(data.totals.billed), tone: 'slate' },
      { label: 'Returns & Credits', value: formatBHD(data.totals.returns), tone: 'amber' },
      { label: 'Payments Collected', value: formatBHD(data.totals.payments), tone: 'emerald' },
      { label: 'Total Due / Outstanding', value: formatBHD(data.totals.closingDue), tone: data.totals.closingDue > 0 ? 'rose' : 'slate' },
    ],
    sections: [
      {
        title: `1. Customers Account Summary (${data.accountSummaries.length})`,
        columns: [
          { key: 'name', label: 'Customer Name', widthRatio: 1.5, bold: true },
          { key: 'phone', label: 'Mobile', widthRatio: 1.0 },
          { key: 'inv', label: 'Inv', align: 'right', widthRatio: 0.5 },
          { key: 'billed', label: 'Total Sales', align: 'right', widthRatio: 0.95 },
          { key: 'returns', label: 'Returns', align: 'right', widthRatio: 0.85 },
          { key: 'payments', label: 'Payments', align: 'right', widthRatio: 0.95 },
          { key: 'openDue', label: 'Open Due', align: 'right', widthRatio: 0.9 },
          { key: 'closeDue', label: 'Closing Due', align: 'right', widthRatio: 1.0, bold: true },
          { key: 'closeAdv', label: 'Advance Bal', align: 'right', widthRatio: 0.95 },
        ],
        rows: [
          ...data.accountSummaries.map((a) => ({
            name: a.customer.name,
            phone: a.customer.phone || '-',
            inv: String(a.salesCount),
            billed: formatBHD(a.billed),
            returns: formatBHD(a.returns),
            payments: formatBHD(a.payments),
            openDue: formatBHD(a.openingDue),
            closeDue: formatBHD(a.closingDue),
            closeAdv: formatBHD(a.closingAdvance),
          })),
          {
            name: `TOTAL (${data.totals.count} Customers)`,
            phone: '',
            inv: String(data.accountSummaries.reduce((s, a) => s + a.salesCount, 0)),
            billed: formatBHD(data.totals.billed),
            returns: formatBHD(data.totals.returns),
            payments: formatBHD(data.totals.payments),
            openDue: formatBHD(data.accountSummaries.reduce((s, a) => s + a.openingDue, 0)),
            closeDue: formatBHD(data.totals.closingDue),
            closeAdv: formatBHD(data.totals.closingAdvance),
            _isTotal: true,
          },
        ],
      },
      {
        title: `2. Complete Khata Transaction Ledger — All Customers (${data.allLedgerRows.length} Entries)`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.85 },
          { key: 'cust', label: 'Customer Name', widthRatio: 1.3, bold: true },
          { key: 'type', label: 'Transaction', widthRatio: 1.2 },
          { key: 'ref', label: 'Invoice / Ref #', widthRatio: 1.15 },
          { key: 'items', label: 'Items / Details', widthRatio: 2.0 },
          { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.85 },
          { key: 'dueDelta', label: 'Due +/-', align: 'right', widthRatio: 0.75 },
          { key: 'runDue', label: 'Running Due', align: 'right', widthRatio: 0.9, bold: true },
        ],
        rows: data.allLedgerRows.map((r) => ({
          date: r.date || '-',
          cust: r.customerName,
          type: r.typeLabel,
          ref: r.reference || '-',
          items: r.itemsSummary !== '-' ? r.itemsSummary : r.notes || '-',
          amount: formatBHD(r.amount),
          dueDelta: r.dueDelta === 0 ? '-' : `${r.dueDelta > 0 ? '+' : ''}${r.dueDelta.toFixed(3)}`,
          runDue: formatBHD(r.runningDue),
        })),
        emptyMessage: 'No customer ledger transactions in this period.',
      },
      {
        title: `3. All Customer Invoices & Line Items (${data.allItemRows.length} Item Lines across ${data.allInvoiceRows.length} Invoices)`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.85 },
          { key: 'cust', label: 'Customer Name', widthRatio: 1.3, bold: true },
          { key: 'inv', label: 'Invoice #', widthRatio: 1.1 },
          { key: 'item', label: 'Item Name', widthRatio: 2.0 },
          { key: 'qty', label: 'Qty', align: 'right', widthRatio: 0.55 },
          { key: 'rate', label: 'Unit Price', align: 'right', widthRatio: 0.85 },
          { key: 'disc', label: 'Disc.', align: 'right', widthRatio: 0.75 },
          { key: 'total', label: 'Line Amt', align: 'right', widthRatio: 0.9, bold: true },
        ],
        rows: data.allItemRows.map((it) => ({
          date: it.date || '-',
          cust: it.customerName,
          inv: it.invoiceNumber,
          item: it.productName + (it.imei ? ` [${it.imei}]` : ''),
          qty: String(it.quantity),
          rate: formatBHD(it.unitPrice),
          disc: formatBHD(it.discount),
          total: formatBHD(it.total),
        })),
        emptyMessage: 'No customer invoice items in this period.',
      },
      {
        title: `4. All Customer Returns, Payments & Advances (${data.allReturnsRows.length + data.allPaymentsAndAdvRows.length} Records)`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.85 },
          { key: 'cust', label: 'Customer Name', widthRatio: 1.35, bold: true },
          { key: 'kind', label: 'Record Type', widthRatio: 1.3 },
          { key: 'ref', label: 'Ref / Invoice #', widthRatio: 1.2 },
          { key: 'method', label: 'Method', widthRatio: 0.8 },
          { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.9, bold: true },
          { key: 'notes', label: 'Notes', widthRatio: 1.8 },
        ],
        rows: [
          ...data.allReturnsRows.map((r) => ({
            date: r.date || '-',
            cust: r.customerName,
            kind: r.kind,
            ref: `${r.reference}${r.linkedInvoice ? ` (${r.linkedInvoice})` : ''}`,
            method: '-',
            amount: formatBHD(r.amount),
            notes: r.notes || '-',
          })),
          ...data.allPaymentsAndAdvRows.map((p) => ({
            date: p.date || '-',
            cust: p.customerName,
            kind: p.entryType,
            ref: p.reference || '-',
            method: (p.method || '-').toUpperCase(),
            amount: formatBHD(p.amount),
            notes: p.notes || '-',
          })),
        ],
        emptyMessage: 'No customer returns, payments, or advances in this period.',
      },
    ],
  });
}

export function exportAllCustomersKhataExcel(params: {
  customers: Customer[];
  state: Readonly<DatabaseState>;
  shopId?: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
  shopName?: string;
}): void {
  const data = buildCombinedCustomersKhataData(params);
  exportReportToExcel({
    fileName: `All_Customers_Khata_Combined_${new Date().toISOString().slice(0, 10)}.xlsx`,
    reportTitle: 'COMBINED CUSTOMERS KHATA & COMPLETE TRANSACTION LEDGER',
    shopName: params.shopName || params.settings?.shopName || params.settings?.storeName || 'QUICK BILL',
    shopAddress: params.settings?.address || params.settings?.location,
    shopPhone: params.settings?.phone,
    shopCr: params.settings?.crNumber,
    shopVat: params.settings?.vatNumber,
    periodLabel: params.periodLabel,
    summaryRows: [
      { label: 'Total Customers', value: data.totals.count },
      { label: 'Total Period Sales (BHD)', value: data.totals.billed },
      { label: 'Total Returns / Credits (BHD)', value: data.totals.returns },
      { label: 'Total Payments Collected (BHD)', value: data.totals.payments },
      { label: 'Total Closing Due Balance (BHD)', value: data.totals.closingDue },
      { label: 'Total Closing Advance Balance (BHD)', value: data.totals.closingAdvance },
      { label: 'Total Khata Entries Exported', value: data.allLedgerRows.length },
    ],
    sheets: [
      {
        sheetName: 'All Customers Summary',
        title: `All Customers Balances (${data.accountSummaries.length})`,
        headers: ['Customer Name', 'Mobile', 'CPR', 'Invoices', 'Total Sales (BHD)', 'Returns (BHD)', 'Payments (BHD)', 'Advances Used (BHD)', 'Opening Due', 'Closing Due', 'Closing Advance'],
        rows: data.accountSummaries.map((a) => [
          a.customer.name,
          a.customer.phone || '',
          a.customer.cprNumber || '',
          a.salesCount,
          a.billed,
          a.returns,
          a.payments,
          a.advancesUsed,
          a.openingDue,
          a.closingDue,
          a.closingAdvance,
        ]),
      },
      {
        sheetName: 'Complete Khata Ledger',
        title: `All Customers Chronological Transactions (${data.allLedgerRows.length})`,
        headers: ['Date', 'Date/Time', 'Customer Name', 'Mobile', 'Transaction Type', 'Invoice / Ref #', 'Items Summary', 'Method', 'Amount (BHD)', 'Due Change (+/-)', 'Advance Change (+/-)', 'Running Due Balance', 'Running Advance Balance', 'Notes'],
        rows: data.allLedgerRows.map((r) => [
          r.date,
          r.dateTime,
          r.customerName,
          r.customerPhone,
          r.typeLabel,
          r.reference,
          r.itemsSummary,
          r.paymentMethod,
          r.amount,
          r.dueDelta,
          r.advanceDelta,
          r.runningDue,
          r.runningAdvance,
          r.notes,
        ]),
      },
      {
        sheetName: 'All Invoices',
        title: `All Customer Invoices (${data.allInvoiceRows.length})`,
        headers: ['Date', 'Customer Name', 'Invoice #', 'Items Summary', 'Qty', 'Subtotal', 'Discount', 'VAT', 'Grand Total', 'Paid', 'Advance Used', 'Due', 'Status'],
        rows: data.allInvoiceRows.map((inv) => [
          inv.date,
          inv.customerName,
          inv.invoiceNumber,
          inv.itemsSummary,
          inv.qty,
          inv.subtotal,
          inv.discount,
          inv.vat,
          inv.grandTotal,
          inv.paidAmount,
          inv.advanceUsed,
          inv.dueAmount,
          inv.status,
        ]),
      },
      {
        sheetName: 'All Invoice Items',
        title: `All Customer Item Lines (${data.allItemRows.length})`,
        headers: ['Date', 'Customer Name', 'Invoice #', 'Item Name', 'SKU', 'IMEI', 'Quantity', 'Unit Price', 'Discount', 'Line Amount'],
        rows: data.allItemRows.map((it) => [
          it.date,
          it.customerName,
          it.invoiceNumber,
          it.productName,
          it.sku,
          it.imei,
          it.quantity,
          it.unitPrice,
          it.discount,
          it.total,
        ]),
      },
      {
        sheetName: 'Returns & Credits',
        title: `All Customer Returns & Credit Notes (${data.allReturnsRows.length})`,
        headers: ['Date', 'Customer Name', 'Reference', 'Type', 'Linked Invoice', 'Amount (BHD)', 'Notes'],
        rows: data.allReturnsRows.map((r) => [
          r.date,
          r.customerName,
          r.reference,
          r.kind,
          r.linkedInvoice,
          r.amount,
          r.notes,
        ]),
      },
      {
        sheetName: 'Payments & Advances',
        title: `All Customer Payments & Advances (${data.allPaymentsAndAdvRows.length})`,
        headers: ['Date', 'Customer Name', 'Entry Type', 'Reference', 'Method', 'Amount (BHD)', 'Notes'],
        rows: data.allPaymentsAndAdvRows.map((p) => [
          p.date,
          p.customerName,
          p.entryType,
          p.reference,
          p.method,
          p.amount,
          p.notes,
        ]),
      },
    ],
  });
}

// =========================================================
// COMBINED PARTIES / COMBINED SUPPLIERS KHATA DATA & EXPORTS
// =========================================================

export function buildCombinedVendorsKhataData(params: {
  suppliers: Supplier[];
  state: Readonly<DatabaseState>;
  shopId?: string;
  startDate?: string;
  endDate?: string;
}) {
  const { suppliers, state, shopId, startDate, endDate } = params;

  const accountSummaries: Array<{
    supplier: Supplier;
    partyTitle: string;
    purchasesCount: number;
    billed: number;
    returns: number;
    payments: number;
    advancesUsed: number;
    openingPayable: number;
    closingPayable: number;
    closingAdvance: number;
  }> = [];

  const allLedgerRows: Array<{
    partyTitle: string;
    partyPhone: string;
    partyTypeLabel: string;
    date: string;
    dateTime: string;
    typeLabel: string;
    reference: string;
    itemsSummary: string;
    paymentMethod: string;
    amount: number;
    dueDelta: number;
    advanceDelta: number;
    runningPayable: number;
    runningAdvance: number;
    notes: string;
  }> = [];

  const allBillRows: Array<{
    partyTitle: string;
    date: string;
    poNumber: string;
    supplierInvoiceNo: string;
    itemsSummary: string;
    qty: number;
    subtotal: number;
    vat: number;
    grandTotal: number;
    paidAmount: number;
    dueAmount: number;
    status: string;
  }> = [];

  const allItemRows: Array<{
    partyTitle: string;
    date: string;
    poNumber: string;
    productName: string;
    sku: string;
    imeis: string;
    quantity: number;
    unitCost: number;
    discount: number;
    total: number;
  }> = [];

  const allReturnsRows: Array<{
    partyTitle: string;
    date: string;
    reference: string;
    kind: string;
    amount: number;
    notes: string;
  }> = [];

  const allPaymentsAndAdvRows: Array<{
    partyTitle: string;
    date: string;
    entryType: string;
    reference: string;
    method: string;
    amount: number;
    notes: string;
  }> = [];

  suppliers.forEach((sup) => {
    const partyTitle = sup.companyName || sup.name || 'Supplier';
    const partyTypeLabel = sup.partyType === 'wholesale' ? 'Wholesale Party' : sup.partyType === 'distributor' ? 'Distributor' : 'Supplier';
    const ledger = buildSupplierFullLedger(sup, state, { startDate, endDate, shopId });
    const scoped = filterLedgerSubCollectionsByPeriod(ledger, startDate, endDate);

    accountSummaries.push({
      supplier: sup,
      partyTitle,
      purchasesCount: ledger.totalSalesOrPurchasesCount,
      billed: ledger.periodBilledTotal,
      returns: ledger.periodReturnsTotal,
      payments: ledger.periodPaymentsTotal,
      advancesUsed: ledger.periodAdvanceUsedTotal,
      openingPayable: ledger.openingDueBalance,
      closingPayable: ledger.closingDueBalance,
      closingAdvance: ledger.closingAdvanceBalance,
    });

    ledger.entries.forEach((e) => {
      allLedgerRows.push({
        partyTitle,
        partyPhone: sup.phone || '',
        partyTypeLabel,
        date: e.date,
        dateTime: e.dateTime,
        typeLabel: e.typeLabel + (e.statusTag ? ` [${e.statusTag}]` : ''),
        reference: e.reference,
        itemsSummary: formatItemsCompactSummary(e.items),
        paymentMethod: e.paymentMethod || '',
        amount: e.amount,
        dueDelta: e.dueDelta,
        advanceDelta: e.advanceDelta,
        runningPayable: e.runningDueBalance,
        runningAdvance: e.runningAdvanceBalance,
        notes: e.notes || '',
      });
    });

    ledger.purchases.forEach((po) => {
      allBillRows.push({
        partyTitle,
        date: extractDateOnly(po.date || po.createdAt),
        poNumber: po.purchaseNumber,
        supplierInvoiceNo: po.supplierInvoiceNo || '',
        itemsSummary: (po.items || [])
          .map((it) => `${it.productName || it.name || 'Item'} (${it.quantity} x ${(it.costPrice || it.unitPrice || it.purchasePrice || 0).toFixed(3)})`)
          .join('; '),
        qty: (po.items || []).reduce((q, it) => q + (it.quantity || 0), 0),
        subtotal: po.subtotal || 0,
        vat: po.taxAmount || 0,
        grandTotal: po.grandTotal || 0,
        paidAmount: po.paidAmount || 0,
        dueAmount: po.dueAmount || 0,
        status: po.paymentStatus,
      });

      (po.items || []).forEach((it) => {
        allItemRows.push({
          partyTitle,
          date: extractDateOnly(po.date || po.createdAt),
          poNumber: po.purchaseNumber,
          productName: it.productName || it.name || 'Item',
          sku: it.sku || it.barcode || '',
          imeis: (it.imeis || []).join(', '),
          quantity: it.quantity || 0,
          unitCost: roundBHD(it.costPrice || it.unitPrice || it.purchasePrice || 0),
          discount: roundBHD(it.lineDiscount || 0),
          total: roundBHD(it.total || 0),
        });
      });
    });

    scoped.returnsAndCreditNotes.forEach((r) => {
      allReturnsRows.push({
        partyTitle,
        date: r.date,
        reference: r.reference,
        kind: r.kind,
        amount: r.amount,
        notes: r.notes || '',
      });
    });

    scoped.payments
      .filter((p) => p.referenceType !== 'supplier_advance_deposit' && p.referenceType !== 'supplier_advance_refund' && p.referenceType !== 'advance_reversal')
      .forEach((p) => {
        allPaymentsAndAdvRows.push({
          partyTitle,
          date: extractDateOnly(p.date || p.createdAt),
          entryType: 'Supplier Payment',
          reference: p.voucherNo + (p.referenceInvoice ? ` (${p.referenceInvoice})` : ''),
          method: p.paymentMethod || '',
          amount: roundBHD(p.amount || 0),
          notes: p.notes || '',
        });
      });

    scoped.advances.forEach((a) => {
      allPaymentsAndAdvRows.push({
        partyTitle,
        date: extractDateOnly(a.date || a.createdAt),
        entryType: `Advance ${a.type.toUpperCase()}${a.isReversal ? ' (REV)' : ''}`,
        reference: ('purchaseNumber' in a ? a.purchaseNumber : undefined) || a.reference || '',
        method: a.paymentMethod || '',
        amount: roundBHD(a.amount || 0),
        notes: a.notes || '',
      });
    });
  });

  allLedgerRows.sort((a, b) => a.date.localeCompare(b.date) || a.partyTitle.localeCompare(b.partyTitle));
  allBillRows.sort((a, b) => a.date.localeCompare(b.date) || a.partyTitle.localeCompare(b.partyTitle));
  allItemRows.sort((a, b) => a.date.localeCompare(b.date) || a.partyTitle.localeCompare(b.partyTitle));
  allReturnsRows.sort((a, b) => a.date.localeCompare(b.date));
  allPaymentsAndAdvRows.sort((a, b) => a.date.localeCompare(b.date));

  return {
    accountSummaries,
    allLedgerRows,
    allBillRows,
    allItemRows,
    allReturnsRows,
    allPaymentsAndAdvRows,
    totals: {
      count: accountSummaries.length,
      billed: roundBHD(accountSummaries.reduce((s, a) => s + a.billed, 0)),
      returns: roundBHD(accountSummaries.reduce((s, a) => s + a.returns, 0)),
      payments: roundBHD(accountSummaries.reduce((s, a) => s + a.payments, 0)),
      closingPayable: roundBHD(accountSummaries.reduce((s, a) => s + a.closingPayable, 0)),
      closingAdvance: roundBHD(accountSummaries.reduce((s, a) => s + a.closingAdvance, 0)),
    },
  };
}

export async function downloadAllVendorsKhataPdf(params: {
  groupKind: 'parties' | 'suppliers';
  suppliers: Supplier[];
  state: Readonly<DatabaseState>;
  shopId?: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
  shopName?: string;
}): Promise<void> {
  const isParties = params.groupKind === 'parties';
  const groupPlural = isParties ? 'Parties' : 'Suppliers';
  const groupSingular = isParties ? 'Party' : 'Supplier';
  const data = buildCombinedVendorsKhataData(params);

  await downloadReportPdf({
    fileName: `All_${groupPlural}_Khata_Combined_${new Date().toISOString().slice(0, 10)}.pdf`,
    title: `COMBINED ${groupPlural.toUpperCase()} KHATA & COMPLETE LEDGER STATEMENT`,
    subtitle: `All ${groupPlural} (${data.totals.count} Accounts • ${data.allLedgerRows.length} Ledger Transactions • ${data.allBillRows.length} Purchase Bills)`,
    periodLabel: params.periodLabel,
    settings: params.settings,
    shopName: params.shopName,
    orientation: 'landscape',
    summaryCards: [
      { label: `Total ${groupPlural}`, value: String(data.totals.count), tone: 'blue' },
      { label: 'Total Purchases', value: formatBHD(data.totals.billed), tone: 'slate' },
      { label: 'Purchase Returns', value: formatBHD(data.totals.returns), tone: 'amber' },
      { label: 'Payments Made', value: formatBHD(data.totals.payments), tone: 'emerald' },
      { label: 'Total Payable / Due', value: formatBHD(data.totals.closingPayable), tone: data.totals.closingPayable > 0 ? 'rose' : 'slate' },
    ],
    sections: [
      {
        title: `1. ${groupPlural} Account Summary (${data.accountSummaries.length})`,
        columns: [
          { key: 'name', label: `${groupSingular} / Company`, widthRatio: 1.5, bold: true },
          { key: 'phone', label: 'Mobile', widthRatio: 1.0 },
          { key: 'pos', label: 'POs', align: 'right', widthRatio: 0.5 },
          { key: 'billed', label: 'Purchases', align: 'right', widthRatio: 0.95 },
          { key: 'returns', label: 'Returns', align: 'right', widthRatio: 0.85 },
          { key: 'payments', label: 'Payments', align: 'right', widthRatio: 0.95 },
          { key: 'openDue', label: 'Open Due', align: 'right', widthRatio: 0.9 },
          { key: 'closeDue', label: 'Closing Payable', align: 'right', widthRatio: 1.0, bold: true },
          { key: 'closeAdv', label: 'Advance Bal', align: 'right', widthRatio: 0.95 },
        ],
        rows: [
          ...data.accountSummaries.map((a) => ({
            name: a.partyTitle,
            phone: a.supplier.phone || '-',
            pos: String(a.purchasesCount),
            billed: formatBHD(a.billed),
            returns: formatBHD(a.returns),
            payments: formatBHD(a.payments),
            openDue: formatBHD(a.openingPayable),
            closeDue: formatBHD(a.closingPayable),
            closeAdv: formatBHD(a.closingAdvance),
          })),
          {
            name: `TOTAL (${data.totals.count} ${groupPlural})`,
            phone: '',
            pos: String(data.accountSummaries.reduce((s, a) => s + a.purchasesCount, 0)),
            billed: formatBHD(data.totals.billed),
            returns: formatBHD(data.totals.returns),
            payments: formatBHD(data.totals.payments),
            openDue: formatBHD(data.accountSummaries.reduce((s, a) => s + a.openingPayable, 0)),
            closeDue: formatBHD(data.totals.closingPayable),
            closeAdv: formatBHD(data.totals.closingAdvance),
            _isTotal: true,
          },
        ],
      },
      {
        title: `2. Complete Khata Transaction Ledger — All ${groupPlural} (${data.allLedgerRows.length} Entries)`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.85 },
          { key: 'party', label: `${groupSingular} Name`, widthRatio: 1.3, bold: true },
          { key: 'type', label: 'Transaction', widthRatio: 1.2 },
          { key: 'ref', label: 'PO / Bill #', widthRatio: 1.15 },
          { key: 'items', label: 'Items / Details', widthRatio: 2.0 },
          { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.85 },
          { key: 'dueDelta', label: 'Payable +/-', align: 'right', widthRatio: 0.75 },
          { key: 'runDue', label: 'Running Payable', align: 'right', widthRatio: 0.95, bold: true },
        ],
        rows: data.allLedgerRows.map((r) => ({
          date: r.date || '-',
          party: r.partyTitle,
          type: r.typeLabel,
          ref: r.reference || '-',
          items: r.itemsSummary !== '-' ? r.itemsSummary : r.notes || '-',
          amount: formatBHD(r.amount),
          dueDelta: r.dueDelta === 0 ? '-' : `${r.dueDelta > 0 ? '+' : ''}${r.dueDelta.toFixed(3)}`,
          runDue: formatBHD(r.runningPayable),
        })),
        emptyMessage: `No ${groupSingular.toLowerCase()} transactions in this period.`,
      },
      {
        title: `3. All ${groupSingular} Bills & Item Lines (${data.allItemRows.length} Item Lines across ${data.allBillRows.length} Bills)`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.85 },
          { key: 'party', label: `${groupSingular} Name`, widthRatio: 1.3, bold: true },
          { key: 'po', label: 'PO / Bill #', widthRatio: 1.1 },
          { key: 'item', label: 'Item Name', widthRatio: 2.1 },
          { key: 'qty', label: 'Qty', align: 'right', widthRatio: 0.55 },
          { key: 'cost', label: 'Unit Cost', align: 'right', widthRatio: 0.9 },
          { key: 'total', label: 'Line Amt', align: 'right', widthRatio: 0.95, bold: true },
        ],
        rows: data.allItemRows.map((it) => ({
          date: it.date || '-',
          party: it.partyTitle,
          po: it.poNumber,
          item: it.productName + (it.imeis ? ` [${it.imeis}]` : ''),
          qty: String(it.quantity),
          cost: formatBHD(it.unitCost),
          total: formatBHD(it.total),
        })),
        emptyMessage: `No ${groupSingular.toLowerCase()} item lines in this period.`,
      },
      {
        title: `4. All ${groupSingular} Returns, Payments & Advances (${data.allReturnsRows.length + data.allPaymentsAndAdvRows.length} Records)`,
        columns: [
          { key: 'date', label: 'Date', widthRatio: 0.85 },
          { key: 'party', label: `${groupSingular} Name`, widthRatio: 1.35, bold: true },
          { key: 'kind', label: 'Record Type', widthRatio: 1.3 },
          { key: 'ref', label: 'Ref / PO #', widthRatio: 1.2 },
          { key: 'method', label: 'Method', widthRatio: 0.8 },
          { key: 'amount', label: 'Amount', align: 'right', widthRatio: 0.9, bold: true },
          { key: 'notes', label: 'Notes', widthRatio: 1.8 },
        ],
        rows: [
          ...data.allReturnsRows.map((r) => ({
            date: r.date || '-',
            party: r.partyTitle,
            kind: r.kind,
            ref: r.reference,
            method: '-',
            amount: formatBHD(r.amount),
            notes: r.notes || '-',
          })),
          ...data.allPaymentsAndAdvRows.map((p) => ({
            date: p.date || '-',
            party: p.partyTitle,
            kind: p.entryType,
            ref: p.reference || '-',
            method: (p.method || '-').toUpperCase(),
            amount: formatBHD(p.amount),
            notes: p.notes || '-',
          })),
        ],
        emptyMessage: `No ${groupSingular.toLowerCase()} returns, payments, or advances in this period.`,
      },
    ],
  });
}

export function exportAllVendorsKhataExcel(params: {
  groupKind: 'parties' | 'suppliers';
  suppliers: Supplier[];
  state: Readonly<DatabaseState>;
  shopId?: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
  shopName?: string;
}): void {
  const isParties = params.groupKind === 'parties';
  const groupPlural = isParties ? 'Parties' : 'Suppliers';
  const groupSingular = isParties ? 'Party' : 'Supplier';
  const data = buildCombinedVendorsKhataData(params);

  exportReportToExcel({
    fileName: `All_${groupPlural}_Khata_Combined_${new Date().toISOString().slice(0, 10)}.xlsx`,
    reportTitle: `COMBINED ${groupPlural.toUpperCase()} KHATA & COMPLETE TRANSACTION LEDGER`,
    shopName: params.shopName || params.settings?.shopName || params.settings?.storeName || 'QUICK BILL',
    shopAddress: params.settings?.address || params.settings?.location,
    shopPhone: params.settings?.phone,
    shopCr: params.settings?.crNumber,
    shopVat: params.settings?.vatNumber,
    periodLabel: params.periodLabel,
    summaryRows: [
      { label: `Total ${groupPlural}`, value: data.totals.count },
      { label: 'Total Period Purchases (BHD)', value: data.totals.billed },
      { label: 'Total Purchase Returns (BHD)', value: data.totals.returns },
      { label: 'Total Payments Made (BHD)', value: data.totals.payments },
      { label: 'Total Closing Payable Due (BHD)', value: data.totals.closingPayable },
      { label: 'Total Closing Advance Held (BHD)', value: data.totals.closingAdvance },
      { label: 'Total Khata Entries Exported', value: data.allLedgerRows.length },
    ],
    sheets: [
      {
        sheetName: `All ${groupPlural} Summary`,
        title: `All ${groupPlural} Balances (${data.accountSummaries.length})`,
        headers: [`${groupSingular} Name`, 'Category', 'Mobile', 'VAT TRN', 'Purchase Bills', 'Total Purchases (BHD)', 'Returns (BHD)', 'Payments (BHD)', 'Advances Used (BHD)', 'Opening Payable', 'Closing Payable', 'Closing Advance'],
        rows: data.accountSummaries.map((a) => [
          a.partyTitle,
          (a.supplier.partyType || 'supplier').toUpperCase(),
          a.supplier.phone || '',
          a.supplier.vatNumber || '',
          a.purchasesCount,
          a.billed,
          a.returns,
          a.payments,
          a.advancesUsed,
          a.openingPayable,
          a.closingPayable,
          a.closingAdvance,
        ]),
      },
      {
        sheetName: 'Complete Khata Ledger',
        title: `All ${groupPlural} Chronological Transactions (${data.allLedgerRows.length})`,
        headers: ['Date', 'Date/Time', `${groupSingular} Name`, 'Mobile', 'Category', 'Transaction Type', 'PO / Bill Ref #', 'Items Summary', 'Method', 'Amount (BHD)', 'Payable Change (+/-)', 'Advance Change (+/-)', 'Running Payable', 'Running Advance', 'Notes'],
        rows: data.allLedgerRows.map((r) => [
          r.date,
          r.dateTime,
          r.partyTitle,
          r.partyPhone,
          r.partyTypeLabel,
          r.typeLabel,
          r.reference,
          r.itemsSummary,
          r.paymentMethod,
          r.amount,
          r.dueDelta,
          r.advanceDelta,
          r.runningPayable,
          r.runningAdvance,
          r.notes,
        ]),
      },
      {
        sheetName: 'All Purchase Bills',
        title: `All ${groupSingular} Bills (${data.allBillRows.length})`,
        headers: ['Date', `${groupSingular} Name`, 'PO #', 'Supplier Bill #', 'Items Summary', 'Qty', 'Subtotal', 'VAT', 'Grand Total', 'Paid', 'Due', 'Status'],
        rows: data.allBillRows.map((po) => [
          po.date,
          po.partyTitle,
          po.poNumber,
          po.supplierInvoiceNo,
          po.itemsSummary,
          po.qty,
          po.subtotal,
          po.vat,
          po.grandTotal,
          po.paidAmount,
          po.dueAmount,
          po.status,
        ]),
      },
      {
        sheetName: 'All Purchase Items',
        title: `All ${groupSingular} Item Lines (${data.allItemRows.length})`,
        headers: ['Date', `${groupSingular} Name`, 'PO #', 'Item Name', 'SKU', 'IMEIs', 'Quantity', 'Unit Cost', 'Discount', 'Line Amount'],
        rows: data.allItemRows.map((it) => [
          it.date,
          it.partyTitle,
          it.poNumber,
          it.productName,
          it.sku,
          it.imeis,
          it.quantity,
          it.unitCost,
          it.discount,
          it.total,
        ]),
      },
      {
        sheetName: 'Returns',
        title: `All ${groupSingular} Returns (${data.allReturnsRows.length})`,
        headers: ['Date', `${groupSingular} Name`, 'Reference', 'Type', 'Amount (BHD)', 'Notes'],
        rows: data.allReturnsRows.map((r) => [r.date, r.partyTitle, r.reference, r.kind, r.amount, r.notes]),
      },
      {
        sheetName: 'Payments & Advances',
        title: `All ${groupSingular} Payments & Advances (${data.allPaymentsAndAdvRows.length})`,
        headers: ['Date', `${groupSingular} Name`, 'Entry Type', 'Reference', 'Method', 'Amount (BHD)', 'Notes'],
        rows: data.allPaymentsAndAdvRows.map((p) => [
          p.date,
          p.partyTitle,
          p.entryType,
          p.reference,
          p.method,
          p.amount,
          p.notes,
        ]),
      },
    ],
  });
}
