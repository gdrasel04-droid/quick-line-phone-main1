import React, { useMemo, useState } from 'react';
import {
  Customer,
  CustomerAdvanceTransaction,
  Supplier,
  SupplierAdvanceTransaction,
} from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import {
  buildCustomerFullLedger,
  buildSupplierFullLedger,
  computeCustomerSummary,
  computeSupplierSummary,
  extractDateOnly,
  LedgerDatePreset,
  resolveLedgerDateRange,
} from '../../utils/partyLedgerEngine';
import {
  downloadCustomerFullHistoryPdf,
  downloadSupplierFullHistoryPdf,
  exportCustomerFullHistoryExcel,
  exportSupplierFullHistoryExcel,
} from '../../utils/partyExportAndShare';
import {
  AlertTriangle,
  Archive,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  FileSpreadsheet,
  MessageCircle,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';

interface PartyFullHistoryModalProps {
  partyKind: 'customer' | 'supplier';
  customer?: Customer | null;
  supplier?: Supplier | null;
  onClose: () => void;
  onWhatsAppShare: () => void;
  onEditAdvanceTx: (tx: CustomerAdvanceTransaction | SupplierAdvanceTransaction, mode: 'edit' | 'reverse') => void;
  onPartyActionComplete?: (result: {
    action: 'deleted' | 'archived' | 'restored';
    message: string;
    tone?: 'success' | 'info' | 'error';
  }) => void;
}

type HistorySubTab = 'ledger' | 'docs' | 'items' | 'returns' | 'payments' | 'advances';

export const PartyFullHistoryModal: React.FC<PartyFullHistoryModalProps> = ({
  partyKind,
  customer,
  supplier,
  onClose,
  onWhatsAppShare,
  onEditAdvanceTx,
  onPartyActionComplete,
}) => {
  const { state, storage } = useStorage();
  const [datePreset, setDatePreset] = useState<LedgerDatePreset>('all');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [subTab, setSubTab] = useState<HistorySubTab>('ledger');
  const [expandedEntryIds, setExpandedEntryIds] = useState<Record<string, boolean>>({});
  const [exportingPdf, setExportingPdf] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteDialogError, setDeleteDialogError] = useState<string | null>(null);

  const activeShopSettings = storage.getShopSettings(state.activeShopId || 'branch_1');
  const dateRange = useMemo(
    () => resolveLedgerDateRange(datePreset, customStart, customEnd),
    [datePreset, customStart, customEnd]
  );

  // Pull live record from state so edits/reversals update immediately inside modal
  const liveCustomer = useMemo(
    () => (partyKind === 'customer' && customer ? state.customers.find((c) => c.id === customer.id) || customer : null),
    [partyKind, customer, state.customers]
  );
  const liveSupplier = useMemo(
    () => (partyKind === 'supplier' && supplier ? state.suppliers.find((s) => s.id === supplier.id) || supplier : null),
    [partyKind, supplier, state.suppliers]
  );

  const custSummary = useMemo(
    () => (liveCustomer ? computeCustomerSummary(liveCustomer, state, state.activeShopId) : null),
    [liveCustomer, state]
  );
  const supSummary = useMemo(
    () => (liveSupplier ? computeSupplierSummary(liveSupplier, state, state.activeShopId) : null),
    [liveSupplier, state]
  );

  const ledger = useMemo(() => {
    if (liveCustomer) {
      return buildCustomerFullLedger(liveCustomer, state, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        txTypeFilter,
        searchQuery,
        shopId: state.activeShopId,
      });
    }
    if (liveSupplier) {
      return buildSupplierFullLedger(liveSupplier, state, {
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        txTypeFilter,
        searchQuery,
        shopId: state.activeShopId,
      });
    }
    return null;
  }, [liveCustomer, liveSupplier, state, dateRange, txTypeFilter, searchQuery]);

  if (!ledger || (!liveCustomer && !liveSupplier)) return null;

  const partyTitle = liveCustomer
    ? liveCustomer.name
    : liveSupplier?.companyName || liveSupplier?.name || 'Supplier';
  const partyPhone = liveCustomer ? liveCustomer.phone : liveSupplier?.phone;
  const isArchived =
    (liveCustomer && (liveCustomer.status === 'archived' || liveCustomer.status === 'inactive')) ||
    (liveSupplier && (liveSupplier.status === 'archived' || liveSupplier.status === 'inactive'));

  const deletionEligibility =
    showDeleteDialog && liveCustomer
      ? storage.getCustomerDeletionEligibility(liveCustomer.id)
      : showDeleteDialog && liveSupplier
      ? storage.getSupplierDeletionEligibility(liveSupplier.id)
      : null;

  const handlePermanentDelete = () => {
    setDeleteDialogError(null);
    const res = liveCustomer
      ? storage.deleteCustomerPermanently(liveCustomer.id)
      : liveSupplier
      ? storage.deleteSupplierPermanently(liveSupplier.id)
      : null;
    if (!res) return;
    if (!res.success) {
      setDeleteDialogError(res.message);
      return;
    }
    setShowDeleteDialog(false);
    onPartyActionComplete?.({ action: 'deleted', message: res.message, tone: 'info' });
    onClose();
  };

  const handleSafeArchive = () => {
    setDeleteDialogError(null);
    const res = liveCustomer
      ? storage.archiveCustomer(liveCustomer.id)
      : liveSupplier
      ? storage.archiveSupplier(liveSupplier.id)
      : null;
    if (!res) return;
    if (!res.success) {
      setDeleteDialogError(res.message);
      return;
    }
    setShowDeleteDialog(false);
    onPartyActionComplete?.({ action: 'archived', message: res.message, tone: 'info' });
    onClose();
  };

  const handleRestoreParty = () => {
    if (liveCustomer) {
      storage.restoreCustomer(liveCustomer.id);
      onPartyActionComplete?.({
        action: 'restored',
        message: `Restored customer "${liveCustomer.name}" to Active directory.`,
        tone: 'success',
      });
    } else if (liveSupplier) {
      storage.restoreSupplier(liveSupplier.id);
      onPartyActionComplete?.({
        action: 'restored',
        message: `Restored supplier "${liveSupplier.companyName || liveSupplier.name}" to Active directory.`,
        tone: 'success',
      });
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedEntryIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    try {
      if (liveCustomer && custSummary) {
        await downloadCustomerFullHistoryPdf({
          customer: liveCustomer,
          summary: custSummary,
          ledger,
          periodLabel: dateRange.label,
          settings: activeShopSettings,
        });
      } else if (liveSupplier && supSummary) {
        await downloadSupplierFullHistoryPdf({
          supplier: liveSupplier,
          summary: supSummary,
          ledger,
          periodLabel: dateRange.label,
          settings: activeShopSettings,
        });
      }
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = () => {
    if (liveCustomer && custSummary) {
      exportCustomerFullHistoryExcel({
        customer: liveCustomer,
        summary: custSummary,
        ledger,
        periodLabel: dateRange.label,
        settings: activeShopSettings,
      });
    } else if (liveSupplier && supSummary) {
      exportSupplierFullHistoryExcel({
        supplier: liveSupplier,
        summary: supSummary,
        ledger,
        periodLabel: dateRange.label,
        settings: activeShopSettings,
      });
    }
  };

  const itemLines =
    partyKind === 'customer'
      ? ledger.sales.flatMap((s) =>
          (s.items || []).map((it, idx) => ({
            id: `${s.id}_${idx}`,
            date: extractDateOnly(s.date || s.createdAt),
            ref: s.invoiceNumber,
            name: it.productName,
            imei: it.imei || (it.imeiNumbers || []).join(', '),
            qty: it.quantity,
            rate: it.unitPrice || it.sellingPrice || 0,
            discount: it.discount || 0,
            total: it.total || 0,
            warranty: it.warranty || '-',
          }))
        )
      : ledger.purchases.flatMap((po) =>
          (po.items || []).map((it, idx) => ({
            id: `${po.id}_${idx}`,
            date: extractDateOnly(po.date || po.createdAt),
            ref: po.purchaseNumber,
            name: it.productName || it.name || 'Item',
            imei: (it.imeis || []).join(', '),
            qty: it.quantity,
            rate: it.costPrice || it.unitPrice || it.purchasePrice || 0,
            discount: it.lineDiscount || 0,
            total: it.total || 0,
            warranty: it.warranty || '-',
          }))
        );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-900 border border-slate-700/90 rounded-2xl w-full max-w-6xl h-[92vh] flex flex-col shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-extrabold text-white truncate">{partyTitle}</h2>
              <button
                type="button"
                onClick={onWhatsAppShare}
                title="Share Full History PDF on WhatsApp"
                className="w-7 h-7 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/40 text-emerald-300 flex items-center justify-center transition-colors shrink-0"
              >
                <MessageCircle className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                {partyKind === 'customer' ? 'CUSTOMER STATEMENT' : (liveSupplier?.partyType || 'SUPPLIER').toUpperCase()}
              </span>
              {isArchived && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  ARCHIVED
                </span>
              )}
            </div>
            <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Tel: {partyPhone || 'Not saved'}</span>
              {liveCustomer?.cprNumber && <span>CPR: {liveCustomer.cprNumber}</span>}
              {liveCustomer?.address && <span>{liveCustomer.address}</span>}
              {liveSupplier?.crNumber && <span>CR: {liveSupplier.crNumber}</span>}
              {liveSupplier?.vatNumber && <span>VAT TRN: {liveSupplier.vatNumber}</span>}
              {liveSupplier?.contactPerson && <span>Contact: {liveSupplier.contactPerson}</span>}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={exportingPdf}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingPdf ? 'Generating...' : 'PDF'}
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel (7 Sheets)
            </button>
            {isArchived ? (
              <button
                type="button"
                onClick={handleRestoreParty}
                title={`Restore ${partyKind === 'customer' ? 'Customer' : 'Supplier'} to active list`}
                className="px-2.5 py-2 rounded-xl text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/40 text-emerald-300 flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDeleteDialogError(null);
                  setShowDeleteDialog(true);
                }}
                title={`Delete or Safely Archive ${partyKind === 'customer' ? 'Customer' : 'Supplier'}`}
                className="px-2.5 py-2 rounded-xl text-xs font-bold bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/35 text-rose-300 flex items-center gap-1 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-5 py-3 bg-slate-900/95 border-b border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-2.5 shrink-0">
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">
              {partyKind === 'customer' ? 'Opening / Closing Due' : 'Opening / Closing Payable'}
            </div>
            <div className="text-sm font-extrabold font-mono text-rose-400 mt-0.5">
              {formatBHD(ledger.openingDueBalance)} → {formatBHD(ledger.closingDueBalance)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Opening / Closing Advance</div>
            <div className="text-sm font-extrabold font-mono text-emerald-400 mt-0.5">
              {formatBHD(ledger.openingAdvanceBalance)} → {formatBHD(ledger.closingAdvanceBalance)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">
              {partyKind === 'customer' ? 'Period Sales Billed' : 'Period Purchases Billed'}
            </div>
            <div className="text-sm font-extrabold font-mono text-white mt-0.5">
              {formatBHD(ledger.periodBilledTotal)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Period Payments</div>
            <div className="text-sm font-extrabold font-mono text-cyan-400 mt-0.5">
              {formatBHD(ledger.periodPaymentsTotal)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 col-span-2 sm:col-span-1">
            <div className="text-[11px] text-slate-400">Returns / Credit Notes</div>
            <div className="text-sm font-extrabold font-mono text-amber-400 mt-0.5">
              {formatBHD(ledger.periodReturnsTotal)}
            </div>
          </div>
        </div>

        {/* Filters & Sub-Tabs */}
        <div className="px-5 py-3 bg-slate-950/50 border-b border-slate-800 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400 mr-1" />
              {(
                [
                  ['all', 'All Time'],
                  ['today', 'Today'],
                  ['this_month', 'This Month'],
                  ['last_month', 'Last Month'],
                  ['this_year', 'This Year'],
                  ['custom', 'Custom'],
                ] as Array<[LedgerDatePreset, string]>
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDatePreset(id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    datePreset === id
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              {datePreset === 'custom' && (
                <div className="flex items-center gap-1.5 ml-1">
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                  />
                  <span className="text-xs text-slate-500">to</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search invoice, item, IMEI..."
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <select
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
              >
                <option value="all">All Types</option>
                <option value={partyKind === 'customer' ? 'sales' : 'purchases'}>
                  {partyKind === 'customer' ? 'Sales' : 'Purchases'}
                </option>
                <option value="payments">Payments</option>
                <option value="returns">Returns / Credits</option>
                <option value="advances">Advances</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {(
              [
                ['ledger', `Chronological Ledger (${ledger.entries.length})`],
                ['docs', partyKind === 'customer' ? `Invoices (${ledger.sales.length})` : `Purchase Bills (${ledger.purchases.length})`],
                ['items', `Item Breakdown (${itemLines.length})`],
                ['returns', `Returns & Credits (${ledger.returnsAndCreditNotes.length})`],
                ['payments', `Payments (${ledger.payments.length})`],
                ['advances', `Advances (${ledger.advances.length})`],
              ] as Array<[HistorySubTab, string]>
            ).map(([tId, tLabel]) => (
              <button
                key={tId}
                type="button"
                onClick={() => setSubTab(tId)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  subTab === tId
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {tLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-auto p-5">
          {subTab === 'ledger' && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">Transaction</th>
                    <th className="py-2.5 px-3 font-semibold">Reference</th>
                    <th className="py-2.5 px-3 font-semibold">Method</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      {partyKind === 'customer' ? 'Due +/-' : 'Payable +/-'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">Adv +/-</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      {partyKind === 'customer' ? 'Run. Due' : 'Run. Payable'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">Run. Adv</th>
                    <th className="py-2.5 px-3 font-semibold">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  <tr className="bg-slate-800/40 font-semibold text-slate-200">
                    <td className="py-2 px-3 font-mono">{dateRange.startDate || '-'}</td>
                    <td className="py-2 px-3">Opening Balance</td>
                    <td className="py-2 px-3">-</td>
                    <td className="py-2 px-3">-</td>
                    <td className="py-2 px-3 text-right font-mono">-</td>
                    <td className="py-2 px-3 text-right font-mono">-</td>
                    <td className="py-2 px-3 text-right font-mono">-</td>
                    <td className="py-2 px-3 text-right font-mono text-rose-300">
                      {formatBHD(ledger.openingDueBalance)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-emerald-300">
                      {formatBHD(ledger.openingAdvanceBalance)}
                    </td>
                    <td className="py-2 px-3 text-slate-400">Brought forward</td>
                  </tr>

                  {ledger.entries.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-400">
                        No transactions found in the selected period/filter.
                      </td>
                    </tr>
                  ) : (
                    ledger.entries.map((ev) => {
                      const hasItems = Boolean(ev.items && ev.items.length > 0);
                      const isExpanded = Boolean(expandedEntryIds[ev.id]);
                      return (
                        <React.Fragment key={ev.id}>
                          <tr
                            className={`hover:bg-slate-800/35 transition-colors ${
                              ev.isSuperseded ? 'opacity-65' : ''
                            }`}
                          >
                            <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                              {ev.date || '-'}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-white">
                              <div className="flex items-center gap-1.5">
                                {hasItems && (
                                  <button
                                    type="button"
                                    onClick={() => toggleExpand(ev.id)}
                                    className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-400"
                                    title="Toggle Item Breakdown"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                                <span className={ev.isSuperseded ? 'line-through' : ''}>{ev.typeLabel}</span>
                                {ev.statusTag && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                                    {ev.statusTag}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-cyan-300">{ev.reference}</td>
                            <td className="py-2.5 px-3 text-slate-300 uppercase">
                              {ev.paymentMethod || '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-white">
                              {formatBHD(ev.amount)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono ${
                                ev.dueDelta > 0
                                  ? 'text-rose-400'
                                  : ev.dueDelta < 0
                                  ? 'text-emerald-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {ev.dueDelta === 0
                                ? '-'
                                : `${ev.dueDelta > 0 ? '+' : ''}${ev.dueDelta.toFixed(3)}`}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono ${
                                ev.advanceDelta > 0
                                  ? 'text-emerald-400'
                                  : ev.advanceDelta < 0
                                  ? 'text-amber-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {ev.advanceDelta === 0
                                ? '-'
                                : `${ev.advanceDelta > 0 ? '+' : ''}${ev.advanceDelta.toFixed(3)}`}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-300">
                              {formatBHD(ev.runningDueBalance)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-300">
                              {formatBHD(ev.runningAdvanceBalance)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-300 max-w-xs">
                              <div className="truncate" title={ev.notes}>
                                {ev.notes}
                              </div>
                              {ev.auditReason && (
                                <div className="text-[10px] text-amber-300">Reason: {ev.auditReason}</div>
                              )}
                            </td>
                          </tr>
                          {hasItems && isExpanded && ev.items && (
                            <tr className="bg-slate-950/70">
                              <td colSpan={10} className="p-3">
                                <div className="rounded-lg border border-slate-800 overflow-hidden">
                                  <table className="w-full text-[11px]">
                                    <thead>
                                      <tr className="bg-slate-900 text-slate-400 border-b border-slate-800">
                                        <th className="py-1.5 px-2.5 text-left">Item</th>
                                        <th className="py-1.5 px-2.5 text-left">IMEI / Serial</th>
                                        <th className="py-1.5 px-2.5 text-right">Qty</th>
                                        <th className="py-1.5 px-2.5 text-right">Unit Price/Cost</th>
                                        <th className="py-1.5 px-2.5 text-right">Discount</th>
                                        <th className="py-1.5 px-2.5 text-right">Line Total</th>
                                        <th className="py-1.5 px-2.5 text-left">Warranty</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-800/60">
                                      {ev.items.map((it, iIdx) => (
                                        <tr key={iIdx}>
                                          <td className="py-1.5 px-2.5 font-semibold text-white">{it.productName}</td>
                                          <td className="py-1.5 px-2.5 font-mono text-slate-400">{it.imei || '-'}</td>
                                          <td className="py-1.5 px-2.5 text-right font-mono">{it.quantity}</td>
                                          <td className="py-1.5 px-2.5 text-right font-mono">{formatBHD(it.unitPrice)}</td>
                                          <td className="py-1.5 px-2.5 text-right font-mono">{formatBHD(it.discount)}</td>
                                          <td className="py-1.5 px-2.5 text-right font-mono font-bold text-cyan-300">
                                            {formatBHD(it.total)}
                                          </td>
                                          <td className="py-1.5 px-2.5 text-slate-400">{it.warranty || '-'}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}

                  <tr className="bg-slate-950 font-extrabold text-white border-t-2 border-slate-700">
                    <td className="py-2.5 px-3 font-mono">{dateRange.endDate || 'Present'}</td>
                    <td className="py-2.5 px-3">Closing Balance</td>
                    <td className="py-2 px-3">-</td>
                    <td className="py-2 px-3">-</td>
                    <td className="py-2.5 px-3 text-right font-mono">-</td>
                    <td className="py-2.5 px-3 text-right font-mono">-</td>
                    <td className="py-2.5 px-3 text-right font-mono">-</td>
                    <td className="py-2.5 px-3 text-right font-mono text-rose-400">
                      {formatBHD(ledger.closingDueBalance)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-400">
                      {formatBHD(ledger.closingAdvanceBalance)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">Current closing balance</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {subTab === 'docs' && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">{partyKind === 'customer' ? 'Invoice #' : 'PO #'}</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                    <th className="py-2.5 px-3 text-right">VAT</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3 text-right">Paid</th>
                    <th className="py-2.5 px-3 text-right">Due</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {partyKind === 'customer'
                    ? ledger.sales.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-800/35">
                          <td className="py-2.5 px-3 font-mono">{extractDateOnly(s.date || s.createdAt)}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-cyan-300">{s.invoiceNumber}</td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {(s.items || []).reduce((q, it) => q + (it.quantity || 0), 0)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">{formatBHD(s.subtotal || 0)}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{formatBHD(s.taxAmount || 0)}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold">{formatBHD(s.grandTotal || 0)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-400">{formatBHD(s.paidAmount || 0)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-rose-400">{formatBHD(s.dueAmount || 0)}</td>
                          <td className="py-2.5 px-3 uppercase font-bold">
                            {s.status === 'refunded' ? 'Refunded' : (s.dueAmount || 0) > 0 ? 'Due' : 'Paid'}
                          </td>
                        </tr>
                      ))
                    : ledger.purchases.map((po) => (
                        <tr key={po.id} className="hover:bg-slate-800/35">
                          <td className="py-2.5 px-3 font-mono">{extractDateOnly(po.date || po.createdAt)}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-cyan-300">
                            {po.purchaseNumber}
                            {po.supplierInvoiceNo ? ` (${po.supplierInvoiceNo})` : ''}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {(po.items || []).reduce((q, it) => q + (it.quantity || 0), 0)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">{formatBHD(po.subtotal || 0)}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{formatBHD(po.taxAmount || 0)}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold">{formatBHD(po.grandTotal || 0)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-400">{formatBHD(po.paidAmount || 0)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-400">{formatBHD(po.dueAmount || 0)}</td>
                          <td className="py-2.5 px-3 uppercase font-bold">{po.paymentStatus}</td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          )}

          {subTab === 'items' && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Document #</th>
                    <th className="py-2.5 px-3">Item / Product</th>
                    <th className="py-2.5 px-3">IMEI / Serial</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Rate</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3">Warranty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {itemLines.map((it) => (
                    <tr key={it.id} className="hover:bg-slate-800/35">
                      <td className="py-2 px-3 font-mono">{it.date}</td>
                      <td className="py-2 px-3 font-mono text-cyan-300">{it.ref}</td>
                      <td className="py-2 px-3 font-semibold text-white">{it.name}</td>
                      <td className="py-2 px-3 font-mono text-slate-400">{it.imei || '-'}</td>
                      <td className="py-2 px-3 text-right font-mono">{it.qty}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatBHD(it.rate)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-white">{formatBHD(it.total)}</td>
                      <td className="py-2 px-3 text-slate-400">{it.warranty}</td>
                    </tr>
                  ))}
                  {itemLines.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No items found for this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {subTab === 'returns' && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Reference</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Linked Bill</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {ledger.returnsAndCreditNotes.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-800/35">
                      <td className="py-2.5 px-3 font-mono">{r.date}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-300">{r.reference}</td>
                      <td className="py-2.5 px-3">{r.kind}</td>
                      <td className="py-2.5 px-3 font-mono">{r.linkedInvoice || '-'}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-400">{formatBHD(r.amount)}</td>
                      <td className="py-2.5 px-3 text-slate-300">{r.notes || '-'}</td>
                    </tr>
                  ))}
                  {ledger.returnsAndCreditNotes.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No returns or credit notes recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {subTab === 'payments' && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Voucher #</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Method</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {ledger.payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-800/35">
                      <td className="py-2.5 px-3 font-mono">{extractDateOnly(p.date || p.createdAt)}</td>
                      <td className="py-2.5 px-3 font-mono text-cyan-300">{p.voucherNo}</td>
                      <td className="py-2.5 px-3 uppercase">{p.referenceType || p.type}</td>
                      <td className="py-2.5 px-3 uppercase">{p.paymentMethod}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">
                        {formatBHD(p.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300">{p.notes || '-'}</td>
                    </tr>
                  ))}
                  {ledger.payments.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No payment vouchers found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {subTab === 'advances' && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Method</th>
                    <th className="py-2.5 px-3">Ref / Doc</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3 text-right">Bal After</th>
                    <th className="py-2.5 px-3">Notes / Reason</th>
                    <th className="py-2.5 px-3 text-right">Audit Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {ledger.advances.map((a) => {
                    const isEditable =
                      (a.type === 'deposit' || a.type === 'refund') &&
                      !a.isReversal &&
                      a.status !== 'reversed' &&
                      a.status !== 'edited' &&
                      a.paymentMethod !== 'customer_advance';
                    return (
                      <tr key={a.id} className={`hover:bg-slate-800/35 ${a.status && a.status !== 'active' ? 'opacity-65' : ''}`}>
                        <td className="py-2.5 px-3 font-mono">{extractDateOnly(a.date || a.createdAt)}</td>
                        <td className="py-2.5 px-3 font-bold uppercase">
                          {a.type}
                          {a.isReversal ? ' (REV)' : ''}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                              a.status === 'reversed'
                                ? 'bg-rose-500/20 text-rose-300'
                                : a.status === 'edited'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {a.status || 'active'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 uppercase">{a.paymentMethod || '-'}</td>
                        <td className="py-2.5 px-3 font-mono text-cyan-300">
                          {(a as any).invoiceNumber || (a as any).purchaseNumber || a.reference || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-white">
                          {formatBHD(a.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-300">
                          {formatBHD(a.balanceAfter)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          <div>{a.notes || '-'}</div>
                          {a.auditReason && (
                            <div className="text-[10px] text-amber-300">Audit: {a.auditReason}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {isEditable ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditAdvanceTx(a, 'edit')}
                                title="Edit with audit trail"
                                className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Edit3 className="w-3 h-3" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditAdvanceTx(a, 'reverse')}
                                title="Reverse with audit reason"
                                className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3 h-3" /> Reverse
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-500">Locked / Audited</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {ledger.advances.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        No advance deposit or adjustment records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Safe Delete / Archive Confirmation Dialog inside Party Ledger */}
      {showDeleteDialog && deletionEligibility && (
        <div className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-slate-100 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  deletionEligibility.canDeletePermanently
                    ? 'bg-rose-500/20 text-rose-400'
                    : 'bg-amber-500/20 text-amber-400'
                }`}
              >
                {deletionEligibility.canDeletePermanently ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <ShieldAlert className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-white">
                  {deletionEligibility.canDeletePermanently
                    ? `Permanently Delete ${partyKind === 'customer' ? 'Customer' : 'Supplier'}?`
                    : `Permanent Delete Blocked — Safe Archive Available`}
                </h3>
                {deletionEligibility.canDeletePermanently ? (
                  <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                    <strong>{partyTitle}</strong> has <strong>zero transaction history</strong> (no sales, invoices, payments, returns, repairs, or advances). You can safely delete this record permanently.
                  </p>
                ) : (
                  <div className="text-xs text-slate-300 mt-1.5 space-y-2 leading-relaxed">
                    <p>
                      <strong>{partyTitle}</strong> cannot be permanently deleted because linked financial records exist:
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-amber-300 font-medium">
                      {deletionEligibility.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                    <p className="text-slate-400">
                      To preserve historical invoices, customer reports, and ledger balances without deleting any financial data, you can <strong>Archive / Deactivate</strong> this {partyKind}.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {deleteDialogError && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                {deleteDialogError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowDeleteDialog(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700"
              >
                Cancel
              </button>
              {deletionEligibility.canDeletePermanently ? (
                <button
                  type="button"
                  onClick={handlePermanentDelete}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Permanently
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSafeArchive}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 flex items-center gap-1.5"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Archive / Deactivate
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
