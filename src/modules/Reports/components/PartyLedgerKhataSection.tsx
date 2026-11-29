import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Package,
  Search,
  Truck,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { StoreSettings } from '../../../types';
import { DatabaseState } from '../../../services/storage';
import {
  buildCustomerFullLedger,
  buildSupplierFullLedger,
  computeCustomerSummary,
  computeSupplierSummary,
  extractDateOnly,
} from '../../../utils/partyLedgerEngine';
import {
  downloadAllCustomersKhataPdf,
  downloadAllVendorsKhataPdf,
  downloadIndividualKhataPdf,
  exportAllCustomersKhataExcel,
  exportAllVendorsKhataExcel,
  exportIndividualKhataExcel,
  filterLedgerSubCollectionsByPeriod,
  isWholesalePartyRecord,
  KhataSectionCategory,
} from '../../../utils/partyKhataReportExporter';

interface PartyLedgerKhataSectionProps {
  state: Readonly<DatabaseState>;
  shopId: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  searchFilter?: string;
  settings: Partial<StoreSettings>;
  shopName: string;
  formatBHD: (v?: number) => string;
}

type KhataSubView = 'ledger' | 'invoices' | 'returns_payments';
type TxTypeFilter = 'all' | 'invoices' | 'payments' | 'returns' | 'advances';

export const PartyLedgerKhataSection: React.FC<PartyLedgerKhataSectionProps> = ({
  state,
  shopId,
  startDate,
  endDate,
  periodLabel,
  searchFilter = '',
  settings,
  shopName,
  formatBHD,
}) => {
  const [section, setSection] = useState<KhataSectionCategory>('customers');
  const [accountQuery, setAccountQuery] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [subView, setSubView] = useState<KhataSubView>('ledger');
  const [txTypeFilter, setTxTypeFilter] = useState<TxTypeFilter>('all');
  const [expandedInvoices, setExpandedInvoices] = useState<Record<string, boolean>>({});
  const [expandAllInvoices, setExpandAllInvoices] = useState<boolean>(true);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  const customers = useMemo(
    () =>
      [...(state.customers || [])].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '')
      ),
    [state.customers]
  );

  const wholesaleParties = useMemo(
    () =>
      (state.suppliers || [])
        .filter((s) => isWholesalePartyRecord(s))
        .sort((a, b) =>
          (a.companyName || a.name || '').localeCompare(b.companyName || b.name || '')
        ),
    [state.suppliers]
  );

  const suppliersList = useMemo(
    () =>
      (state.suppliers || [])
        .filter((s) => !isWholesalePartyRecord(s))
        .sort((a, b) =>
          (a.companyName || a.name || '').localeCompare(b.companyName || b.name || '')
        ),
    [state.suppliers]
  );

  const combinedQuery = (accountQuery || searchFilter).trim().toLowerCase();

  const filteredCustomers = useMemo(() => {
    if (!combinedQuery) return customers;
    return customers.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(combinedQuery) ||
        (c.phone || '').toLowerCase().includes(combinedQuery) ||
        (c.cprNumber || '').toLowerCase().includes(combinedQuery)
    );
  }, [customers, combinedQuery]);

  const filteredParties = useMemo(() => {
    if (!combinedQuery) return wholesaleParties;
    return wholesaleParties.filter(
      (s) =>
        (s.companyName || '').toLowerCase().includes(combinedQuery) ||
        (s.name || '').toLowerCase().includes(combinedQuery) ||
        (s.contactPerson || '').toLowerCase().includes(combinedQuery) ||
        (s.phone || '').toLowerCase().includes(combinedQuery)
    );
  }, [wholesaleParties, combinedQuery]);

  const filteredSuppliers = useMemo(() => {
    if (!combinedQuery) return suppliersList;
    return suppliersList.filter(
      (s) =>
        (s.companyName || '').toLowerCase().includes(combinedQuery) ||
        (s.name || '').toLowerCase().includes(combinedQuery) ||
        (s.contactPerson || '').toLowerCase().includes(combinedQuery) ||
        (s.phone || '').toLowerCase().includes(combinedQuery)
    );
  }, [suppliersList, combinedQuery]);

  useEffect(() => {
    if (customers.length > 0 && !customers.some((c) => c.id === selectedCustomerId)) {
      setSelectedCustomerId(customers[0].id);
    } else if (customers.length === 0) {
      setSelectedCustomerId('');
    }
  }, [customers, selectedCustomerId]);

  useEffect(() => {
    if (wholesaleParties.length > 0 && !wholesaleParties.some((p) => p.id === selectedPartyId)) {
      setSelectedPartyId(wholesaleParties[0].id);
    } else if (wholesaleParties.length === 0) {
      setSelectedPartyId('');
    }
  }, [wholesaleParties, selectedPartyId]);

  useEffect(() => {
    if (suppliersList.length > 0 && !suppliersList.some((s) => s.id === selectedSupplierId)) {
      setSelectedSupplierId(suppliersList[0].id);
    } else if (suppliersList.length === 0) {
      setSelectedSupplierId('');
    }
  }, [suppliersList, selectedSupplierId]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId),
    [customers, selectedCustomerId]
  );

  const selectedVendor = useMemo(() => {
    if (section === 'parties') return wholesaleParties.find((s) => s.id === selectedPartyId);
    if (section === 'suppliers') return suppliersList.find((s) => s.id === selectedSupplierId);
    return undefined;
  }, [section, wholesaleParties, suppliersList, selectedPartyId, selectedSupplierId]);

  const activeLedgerData = useMemo(() => {
    if (section === 'customers' && selectedCustomer) {
      const summary = computeCustomerSummary(selectedCustomer, state, shopId);
      const ledger = buildCustomerFullLedger(selectedCustomer, state, {
        startDate,
        endDate,
        shopId,
      });
      const scopedSub = filterLedgerSubCollectionsByPeriod(ledger, startDate, endDate);
      return {
        kind: 'customer' as const,
        accountTitle: selectedCustomer.name,
        accountSubtitle: [
          selectedCustomer.phone ? `Mobile: ${selectedCustomer.phone}` : null,
          selectedCustomer.cprNumber ? `CPR: ${selectedCustomer.cprNumber}` : null,
          selectedCustomer.address || null,
        ]
          .filter(Boolean)
          .join(' · '),
        summary,
        ledger,
        scopedSub,
      };
    }
    if ((section === 'parties' || section === 'suppliers') && selectedVendor) {
      const summary = computeSupplierSummary(selectedVendor, state, shopId);
      const ledger = buildSupplierFullLedger(selectedVendor, state, {
        startDate,
        endDate,
        shopId,
      });
      const scopedSub = filterLedgerSubCollectionsByPeriod(ledger, startDate, endDate);
      const displayName = selectedVendor.companyName || selectedVendor.name;
      return {
        kind: 'vendor' as const,
        accountTitle: displayName,
        accountSubtitle: [
          selectedVendor.contactPerson && selectedVendor.contactPerson !== displayName
            ? `Contact: ${selectedVendor.contactPerson}`
            : null,
          selectedVendor.phone ? `Mobile: ${selectedVendor.phone}` : null,
          selectedVendor.vatNumber ? `VAT TRN: ${selectedVendor.vatNumber}` : null,
          selectedVendor.address || null,
        ]
          .filter(Boolean)
          .join(' · '),
        summary,
        ledger,
        scopedSub,
      };
    }
    return null;
  }, [section, selectedCustomer, selectedVendor, state, shopId, startDate, endDate]);

  const filteredEntries = useMemo(() => {
    if (!activeLedgerData) return [];
    const list = activeLedgerData.ledger.entries;
    if (txTypeFilter === 'all') return list;
    if (txTypeFilter === 'invoices') {
      return list.filter((e) => e.type === 'sale' || e.type === 'purchase' || e.type === 'repair_ticket');
    }
    if (txTypeFilter === 'payments') {
      return list.filter((e) => e.type === 'payment' || e.type === 'refund_payout');
    }
    if (txTypeFilter === 'returns') {
      return list.filter((e) => e.type === 'return_credit_note');
    }
    return list.filter(
      (e) =>
        e.type === 'advance_in' ||
        e.type === 'advance_used' ||
        e.type === 'advance_refund' ||
        e.type === 'advance_reversal' ||
        e.type === 'advance_correction'
    );
  }, [activeLedgerData, txTypeFilter]);

  const handleDownloadIndividualPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadIndividualKhataPdf({
        category: section,
        customer: section === 'customers' ? selectedCustomer : undefined,
        supplier: section !== 'customers' ? selectedVendor : undefined,
        state,
        shopId,
        startDate,
        endDate,
        periodLabel,
        settings,
        shopName,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportIndividualExcel = () => {
    exportIndividualKhataExcel({
      category: section,
      customer: section === 'customers' ? selectedCustomer : undefined,
      supplier: section !== 'customers' ? selectedVendor : undefined,
      state,
      shopId,
      startDate,
      endDate,
      periodLabel,
      settings,
      shopName,
    });
  };

  const handleCombinedPdf = async (target: KhataSectionCategory) => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      if (target === 'customers') {
        await downloadAllCustomersKhataPdf({
          customers,
          state,
          shopId,
          startDate,
          endDate,
          periodLabel,
          settings,
          shopName,
        });
      } else {
        await downloadAllVendorsKhataPdf({
          groupKind: target,
          suppliers: target === 'parties' ? wholesaleParties : suppliersList,
          state,
          shopId,
          startDate,
          endDate,
          periodLabel,
          settings,
          shopName,
        });
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleCombinedExcel = (target: KhataSectionCategory) => {
    if (target === 'customers') {
      exportAllCustomersKhataExcel({
        customers,
        state,
        shopId,
        startDate,
        endDate,
        periodLabel,
        settings,
        shopName,
      });
    } else {
      exportAllVendorsKhataExcel({
        groupKind: target,
        suppliers: target === 'parties' ? wholesaleParties : suppliersList,
        state,
        shopId,
        startDate,
        endDate,
        periodLabel,
        settings,
        shopName,
      });
    }
  };

  const toggleInvoiceRow = (id: string) => {
    setExpandedInvoices((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? expandAllInvoices),
    }));
  };

  const activeList =
    section === 'customers'
      ? filteredCustomers
      : section === 'parties'
      ? filteredParties
      : filteredSuppliers;

  const activeSelectedId =
    section === 'customers'
      ? selectedCustomerId
      : section === 'parties'
      ? selectedPartyId
      : selectedSupplierId;

  const setActiveSelectedId = (id: string) => {
    if (section === 'customers') setSelectedCustomerId(id);
    else if (section === 'parties') setSelectedPartyId(id);
    else setSelectedSupplierId(id);
    setExpandedInvoices({});
  };

  const isVendorSection = section === 'parties' || section === 'suppliers';
  const sectionSingular =
    section === 'customers' ? 'Customer' : section === 'parties' ? 'Party' : 'Supplier';

  return (
    <div className="space-y-4">
      {/* Header & Combined Exports */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Party Ledger Statement (Customer &amp; Supplier Khata)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {periodLabel} · Invoice-wise history, items, returns, payments, advances &amp; running balance
            </p>
          </div>

          {/* Combined Exports Strip (Always Complete) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
              <span className="text-[11px] font-semibold text-slate-600 pr-1">
                All Customers ({customers.length})
              </span>
              <button
                type="button"
                onClick={() => handleCombinedPdf('customers')}
                disabled={isExportingPdf || customers.length === 0}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleCombinedExcel('customers')}
                disabled={customers.length === 0}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3 h-3" />
                <span>Excel</span>
              </button>
            </div>

            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
              <span className="text-[11px] font-semibold text-slate-600 pr-1">
                All Parties ({wholesaleParties.length})
              </span>
              <button
                type="button"
                onClick={() => handleCombinedPdf('parties')}
                disabled={isExportingPdf || wholesaleParties.length === 0}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleCombinedExcel('parties')}
                disabled={wholesaleParties.length === 0}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3 h-3" />
                <span>Excel</span>
              </button>
            </div>

            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
              <span className="text-[11px] font-semibold text-slate-600 pr-1">
                All Suppliers ({suppliersList.length})
              </span>
              <button
                type="button"
                onClick={() => handleCombinedPdf('suppliers')}
                disabled={isExportingPdf || suppliersList.length === 0}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleCombinedExcel('suppliers')}
                disabled={suppliersList.length === 0}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3 h-3" />
                <span>Excel</span>
              </button>
            </div>
          </div>
        </div>

        {/* 3 Separate Sections + Individual Search & Selector */}
        <div className="pt-3 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 w-fit">
            <button
              type="button"
              onClick={() => setSection('customers')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                section === 'customers'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-blue-600" />
              <span>Customers ({customers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('parties')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                section === 'parties'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-indigo-600" />
              <span>Parties ({wholesaleParties.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('suppliers')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                section === 'suppliers'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Truck className="w-3.5 h-3.5 text-amber-600" />
              <span>Suppliers ({suppliersList.length})</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 lg:max-w-2xl justify-end">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={accountQuery}
                onChange={(e) => setAccountQuery(e.target.value)}
                placeholder={`Filter ${sectionSingular.toLowerCase()} by name, company, or phone...`}
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={activeSelectedId}
              onChange={(e) => setActiveSelectedId(e.target.value)}
              aria-label={`Select ${sectionSingular}`}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 bg-white min-w-[230px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {activeList.length === 0 ? (
                <option value="">No matching {section}</option>
              ) : (
                activeList.map((item) => {
                  const title =
                    'companyName' in item && item.companyName
                      ? `${item.companyName}${item.name && item.name !== item.companyName ? ` (${item.name})` : ''}`
                      : item.name;
                  return (
                    <option key={item.id} value={item.id}>
                      {title}
                      {item.phone ? ` — ${item.phone}` : ''}
                    </option>
                  );
                })
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Selected Account Khata Statement */}
      {!activeLedgerData ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
          No {sectionSingular.toLowerCase()} accounts available in the current shop scope.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Individual Header & Downloads */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                <User className="w-4 h-4 text-slate-700" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    {activeLedgerData.accountTitle}
                  </h4>
                  <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                    {sectionSingular} Khata
                  </span>
                </div>
                {activeLedgerData.accountSubtitle && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeLedgerData.accountSubtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadIndividualPdf}
                disabled={isExportingPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExportingPdf ? 'Generating...' : `Download ${sectionSingular} PDF`}</span>
              </button>
              <button
                type="button"
                onClick={handleExportIndividualExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Download {sectionSingular} Excel</span>
              </button>
            </div>
          </div>

          {/* 5 KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {isVendorSection ? 'Total Purchases' : 'Total Sales / Billed'}
              </div>
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-1">
                {formatBHD(activeLedgerData.ledger.periodBilledTotal)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {activeLedgerData.ledger.totalSalesOrPurchasesCount}{' '}
                {isVendorSection ? 'bill(s)' : 'inv.'} · {activeLedgerData.ledger.totalPiecesCount} pcs
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {isVendorSection ? 'Purchase Returns' : 'Returns & Credits'}
              </div>
              <div className="text-lg font-bold text-amber-700 font-mono tabular-nums mt-1">
                {formatBHD(activeLedgerData.ledger.periodReturnsTotal)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {activeLedgerData.scopedSub.returnsAndCreditNotes.length} record(s)
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {isVendorSection ? 'Payments Made' : 'Payments Received'}
              </div>
              <div className="text-lg font-bold text-emerald-700 font-mono tabular-nums mt-1">
                {formatBHD(activeLedgerData.ledger.periodPaymentsTotal)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                Adv Used: {formatBHD(activeLedgerData.ledger.periodAdvanceUsedTotal)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Advances Balance
              </div>
              <div className="text-lg font-bold text-indigo-700 font-mono tabular-nums mt-1">
                {formatBHD(activeLedgerData.ledger.closingAdvanceBalance)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                Opening: {formatBHD(activeLedgerData.ledger.openingAdvanceBalance)}
              </div>
            </div>

            <div
              className={`border rounded-xl p-3.5 ${
                activeLedgerData.ledger.closingDueBalance > 0.0001
                  ? 'bg-rose-50/60 border-rose-200'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                {isVendorSection ? 'Payable / Due Balance' : 'Due / Outstanding'}
              </div>
              <div
                className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                  activeLedgerData.ledger.closingDueBalance > 0.0001
                    ? 'text-rose-700'
                    : 'text-slate-900'
                }`}
              >
                {formatBHD(activeLedgerData.ledger.closingDueBalance)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                Opening: {formatBHD(activeLedgerData.ledger.openingDueBalance)}
              </div>
            </div>
          </div>

          {/* Sub-view Switcher & Transaction Filter */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2 bg-slate-50/70">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSubView('ledger')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    subView === 'ledger'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Chronological Khata ({activeLedgerData.ledger.entries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSubView('invoices')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    subView === 'invoices'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {isVendorSection ? 'Bills & Items' : 'Invoices & Items'} (
                  {isVendorSection
                    ? activeLedgerData.ledger.purchases.length
                    : activeLedgerData.ledger.sales.length}
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setSubView('returns_payments')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    subView === 'returns_payments'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Returns, Payments &amp; Advances (
                  {activeLedgerData.scopedSub.returnsAndCreditNotes.length +
                    activeLedgerData.scopedSub.payments.length +
                    activeLedgerData.scopedSub.advances.length}
                  )
                </button>
              </div>

              {subView === 'ledger' && (
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: 'All Entries' },
                      { id: 'invoices', label: isVendorSection ? 'Bills' : 'Invoices' },
                      { id: 'payments', label: 'Payments' },
                      { id: 'returns', label: 'Returns' },
                      { id: 'advances', label: 'Advances' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTxTypeFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        txTypeFilter === f.id
                          ? 'bg-blue-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              {subView === 'invoices' && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !expandAllInvoices;
                    setExpandAllInvoices(next);
                    setExpandedInvoices({});
                  }}
                  className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer w-fit"
                >
                  {expandAllInvoices ? 'Collapse All Items' : 'Expand All Items'}
                </button>
              )}
            </div>

            {/* 1. Chronological Khata Running Balance Table */}
            {subView === 'ledger' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Transaction</th>
                      <th className="py-2.5 px-3">Invoice / Bill #</th>
                      <th className="py-2.5 px-3">Items (Name, Qty, Rate &amp; Amount)</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                      <th className="py-2.5 px-3 text-right">
                        {isVendorSection ? 'Payable +/-' : 'Due +/-'}
                      </th>
                      <th className="py-2.5 px-3 text-right">
                        {isVendorSection ? 'Running Payable' : 'Running Due'}
                      </th>
                      <th className="py-2.5 px-3 text-right">Running Adv</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {/* Opening Balance Row */}
                    <tr className="bg-slate-50/70 font-semibold text-slate-700">
                      <td className="py-2 px-3 font-mono whitespace-nowrap">
                        {startDate || activeLedgerData.ledger.entries[0]?.date || '-'}
                      </td>
                      <td className="py-2 px-3">Opening Balance</td>
                      <td className="py-2 px-3 font-mono">-</td>
                      <td className="py-2 px-3 text-slate-500">Brought forward</td>
                      <td className="py-2 px-3 text-right font-mono">-</td>
                      <td className="py-2 px-3 text-right font-mono">-</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatBHD(activeLedgerData.ledger.openingDueBalance)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-indigo-700">
                        {formatBHD(activeLedgerData.ledger.openingAdvanceBalance)}
                      </td>
                    </tr>

                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-400">
                          No matching Khata transactions in this period.
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((entry) => (
                        <tr key={entry.id} className="hover:bg-slate-50/70 align-top">
                          <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {entry.date || '-'}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900">{entry.typeLabel}</div>
                            <div className="text-[11px] text-slate-500">
                              {[entry.paymentMethod?.toUpperCase(), entry.statusTag]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                            {entry.reference || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 max-w-md">
                            {entry.items && entry.items.length > 0 ? (
                              <ul className="space-y-0.5">
                                {entry.items.map((it, idx) => (
                                  <li key={idx} className="text-[11px]">
                                    <span className="font-semibold text-slate-800">
                                      {it.productName}
                                    </span>{' '}
                                    <span className="text-slate-500 font-mono tabular-nums">
                                      ({it.quantity} × {it.unitPrice.toFixed(3)} ={' '}
                                      {it.total.toFixed(3)})
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <span className="text-slate-500 text-[11px]">
                                {entry.notes || '-'}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatBHD(entry.amount)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              entry.dueDelta > 0.0001
                                ? 'text-rose-700'
                                : entry.dueDelta < -0.0001
                                ? 'text-emerald-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {entry.dueDelta === 0
                              ? '-'
                              : `${entry.dueDelta > 0 ? '+' : ''}${entry.dueDelta.toFixed(3)}`}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                            {formatBHD(entry.runningDueBalance)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-700 whitespace-nowrap">
                            {formatBHD(entry.runningAdvanceBalance)}
                          </td>
                        </tr>
                      ))
                    )}

                    {/* Closing Balance Row */}
                    <tr className="bg-slate-100/80 border-t-2 border-slate-300 font-bold text-slate-900">
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        {endDate || 'Current'}
                      </td>
                      <td className="py-2.5 px-3">Closing Balance</td>
                      <td className="py-2.5 px-3 font-mono">-</td>
                      <td className="py-2.5 px-3 text-slate-600 font-normal">
                        Net period ending balance
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">-</td>
                      <td className="py-2.5 px-3 text-right font-mono">-</td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          activeLedgerData.ledger.closingDueBalance > 0.0001
                            ? 'text-rose-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {formatBHD(activeLedgerData.ledger.closingDueBalance)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-700">
                        {formatBHD(activeLedgerData.ledger.closingAdvanceBalance)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* 2. Invoice-Wise History with Item Lines */}
            {subView === 'invoices' && (
              <div className="divide-y divide-slate-200">
                {activeLedgerData.kind === 'customer' ? (
                  activeLedgerData.ledger.sales.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No sales invoices recorded in this period.
                    </div>
                  ) : (
                    activeLedgerData.ledger.sales.map((sale) => {
                      const isExpanded = expandedInvoices[sale.id] ?? expandAllInvoices;
                      return (
                        <div key={sale.id} className="bg-white">
                          <button
                            type="button"
                            onClick={() => toggleInvoiceRow(sale.id)}
                            className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-slate-500" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-slate-500" />
                              )}
                              <div>
                                <span className="font-mono font-bold text-xs text-slate-900">
                                  {sale.invoiceNumber}
                                </span>
                                <span className="text-xs text-slate-500 ml-2 font-mono">
                                  {extractDateOnly(sale.date || sale.createdAt)}
                                </span>
                                <span className="text-[11px] text-slate-500 ml-2">
                                  · {(sale.items || []).length} item(s) ·{' '}
                                  {(sale.paymentMethod || '').toUpperCase()}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                              <span>
                                Total:{' '}
                                <strong className="text-slate-900">
                                  {formatBHD(sale.grandTotal)}
                                </strong>
                              </span>
                              <span className="text-emerald-700">
                                Paid: {formatBHD(sale.paidAmount)}
                              </span>
                              {(sale.advanceAmountUsed || 0) > 0 && (
                                <span className="text-indigo-700">
                                  Adv: {formatBHD(sale.advanceAmountUsed)}
                                </span>
                              )}
                              <span
                                className={
                                  (sale.dueAmount || 0) > 0.0001
                                    ? 'text-rose-700 font-bold'
                                    : 'text-slate-500'
                                }
                              >
                                Due: {formatBHD(sale.dueAmount)}
                              </span>
                            </div>
                          </button>

                          {isExpanded && (sale.items || []).length > 0 && (
                            <div className="px-4 pb-3 bg-slate-50/70">
                              <table className="w-full text-left border border-slate-200 rounded-lg overflow-hidden bg-white text-[11px]">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                                    <th className="py-1.5 px-2.5">Item Name</th>
                                    <th className="py-1.5 px-2.5">SKU / IMEI</th>
                                    <th className="py-1.5 px-2.5 text-right">Qty</th>
                                    <th className="py-1.5 px-2.5 text-right">Unit Price</th>
                                    <th className="py-1.5 px-2.5 text-right">Discount</th>
                                    <th className="py-1.5 px-2.5 text-right">Amount</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {(sale.items || []).map((it, idx) => (
                                    <tr key={idx}>
                                      <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                                        {it.productName}
                                      </td>
                                      <td className="py-1.5 px-2.5 font-mono text-slate-500">
                                        {it.imei || it.sku || it.barcode || '-'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                                        {it.quantity}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                                        {formatBHD(it.unitPrice || it.sellingPrice || 0)}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-amber-700">
                                        {formatBHD(it.discount || 0)}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                                        {formatBHD(it.total || 0)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )
                ) : activeLedgerData.ledger.purchases.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    No purchase bills recorded in this period.
                  </div>
                ) : (
                  activeLedgerData.ledger.purchases.map((po) => {
                    const isExpanded = expandedInvoices[po.id] ?? expandAllInvoices;
                    return (
                      <div key={po.id} className="bg-white">
                        <button
                          type="button"
                          onClick={() => toggleInvoiceRow(po.id)}
                          className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-slate-500" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-500" />
                            )}
                            <div>
                              <span className="font-mono font-bold text-xs text-slate-900">
                                {po.purchaseNumber}
                                {po.supplierInvoiceNo ? ` (Bill: ${po.supplierInvoiceNo})` : ''}
                              </span>
                              <span className="text-xs text-slate-500 ml-2 font-mono">
                                {extractDateOnly(po.date || po.createdAt)}
                              </span>
                              <span className="text-[11px] text-slate-500 ml-2">
                                · {(po.items || []).length} item(s) ·{' '}
                                {(po.paymentMethod || '').toUpperCase()}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                            <span>
                              Total:{' '}
                              <strong className="text-slate-900">{formatBHD(po.grandTotal)}</strong>
                            </span>
                            <span className="text-emerald-700">
                              Paid: {formatBHD(po.paidAmount)}
                            </span>
                            <span
                              className={
                                (po.dueAmount || 0) > 0.0001
                                  ? 'text-rose-700 font-bold'
                                  : 'text-slate-500'
                              }
                            >
                              Due: {formatBHD(po.dueAmount)}
                            </span>
                          </div>
                        </button>

                        {isExpanded && (po.items || []).length > 0 && (
                          <div className="px-4 pb-3 bg-slate-50/70">
                            <table className="w-full text-left border border-slate-200 rounded-lg overflow-hidden bg-white text-[11px]">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                                  <th className="py-1.5 px-2.5">Item Name</th>
                                  <th className="py-1.5 px-2.5">SKU / IMEIs</th>
                                  <th className="py-1.5 px-2.5 text-right">Qty</th>
                                  <th className="py-1.5 px-2.5 text-right">Unit Cost</th>
                                  <th className="py-1.5 px-2.5 text-right">Amount</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {(po.items || []).map((it, idx) => (
                                  <tr key={idx}>
                                    <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                                      {it.productName || it.name || 'Item'}
                                    </td>
                                    <td className="py-1.5 px-2.5 font-mono text-slate-500">
                                      {(it.imeis && it.imeis.length > 0
                                        ? it.imeis.join(', ')
                                        : it.sku || it.barcode) || '-'}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                                      {it.quantity}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                                      {formatBHD(it.costPrice || it.unitPrice || it.purchasePrice || 0)}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                                      {formatBHD(it.total || 0)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* 3. Returns, Payments & Advances (Period-Filtered) */}
            {subView === 'returns_payments' && (
              <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Returns & Credit Notes */}
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                    Returns &amp; Credit Notes (
                    {activeLedgerData.scopedSub.returnsAndCreditNotes.length})
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase bg-white">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Reference</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeLedgerData.scopedSub.returnsAndCreditNotes.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-400">
                            No returns or credit notes in this period.
                          </td>
                        </tr>
                      ) : (
                        activeLedgerData.scopedSub.returnsAndCreditNotes.map((r) => (
                          <tr key={r.id}>
                            <td className="py-2 px-3 font-mono text-slate-600">{r.date}</td>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                              {r.reference}
                              {r.linkedInvoice ? ` (${r.linkedInvoice})` : ''}
                            </td>
                            <td className="py-2 px-3 text-slate-700">{r.kind}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-amber-700">
                              {formatBHD(r.amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Payments & Advances */}
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-emerald-700" />
                    <span>
                      Payments &amp; Advances (
                      {activeLedgerData.scopedSub.payments.length +
                        activeLedgerData.scopedSub.advances.length}
                      )
                    </span>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase bg-white">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Entry</th>
                        <th className="py-2 px-3">Voucher / Ref</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeLedgerData.scopedSub.payments.length === 0 &&
                      activeLedgerData.scopedSub.advances.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-400">
                            No payments or advances in this period.
                          </td>
                        </tr>
                      ) : (
                        <>
                          {activeLedgerData.scopedSub.payments.map((p) => (
                            <tr key={`pay_${p.id}`}>
                              <td className="py-2 px-3 font-mono text-slate-600">
                                {extractDateOnly(p.date || p.createdAt)}
                              </td>
                              <td className="py-2 px-3 text-slate-800 font-semibold">
                                {p.type === 'refund' ? 'Refund Payout' : 'Payment'} ·{' '}
                                {(p.paymentMethod || '').toUpperCase()}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-700">
                                {p.voucherNo}
                                {p.referenceInvoice ? ` (${p.referenceInvoice})` : ''}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                                {formatBHD(p.amount)}
                              </td>
                            </tr>
                          ))}
                          {activeLedgerData.scopedSub.advances.map((a) => (
                            <tr key={`adv_${a.id}`}>
                              <td className="py-2 px-3 font-mono text-slate-600">
                                {extractDateOnly(a.date || a.createdAt)}
                              </td>
                              <td className="py-2 px-3 text-indigo-800 font-semibold">
                                Advance {a.type.toUpperCase()}
                                {a.isReversal ? ' (REV)' : ''}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-700">
                                {('invoiceNumber' in a ? a.invoiceNumber : a.purchaseNumber) ||
                                  a.reference ||
                                  '-'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-indigo-700">
                                {formatBHD(a.amount)}
                              </td>
                            </tr>
                          ))}
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
