import React, { useEffect, useMemo, useState } from 'react';
import {
  Customer,
  CustomerAdvanceTransaction,
  ModuleId,
  Supplier,
  SupplierAdvanceTransaction,
} from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD, isTabAllowedForUser } from '../../services/storage';
import {
  belongsToPartyShop,
  buildAllAdvancesLedger,
  buildCustomerFullLedger,
  buildSupplierFullLedger,
  computeCustomerSummary,
  computeSupplierSummary,
  CustomerSummaryMetrics,
  LedgerDatePreset,
  resolveLedgerDateRange,
  SupplierSummaryMetrics,
} from '../../utils/partyLedgerEngine';
import {
  downloadAdvancesLedgerPdf,
  downloadAllCustomersPdf,
  downloadAllSuppliersPdf,
  downloadCustomerFullHistoryPdf,
  downloadSupplierFullHistoryPdf,
  exportAdvancesLedgerExcel,
  exportAllCustomersExcel,
  exportAllSuppliersExcel,
  exportCustomerFullHistoryExcel,
  exportSupplierFullHistoryExcel,
  shareCustomerFullHistoryOnWhatsApp,
  shareSupplierFullHistoryOnWhatsApp,
} from '../../utils/partyExportAndShare';
import { CollectDueModal } from '../PaymentsDue/CollectDueModal';
import { PartyFormModal, PartyFormSuccessMeta } from './PartyFormModal';
import { PartyAdvanceModal } from './PartyAdvanceModal';
import { PartyFullHistoryModal } from './PartyFullHistoryModal';
import { SupplierPayDueModal } from './SupplierPayDueModal';
import { QuickPhoneModal } from './QuickPhoneModal';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Filter,
  MessageCircle,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  Users,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';

type ActiveTab = 'customers' | 'suppliers' | 'ledger_advances';
type PartyBalanceFilter = 'all_active' | 'with_balance' | 'due_only' | 'with_advance' | 'settled' | 'archived';

interface CustomersPartiesViewProps {
  onOpenNewSale?: () => void;
  onNavigate?: (module: ModuleId, tabOrId?: string) => void;
  onShowToast?: (message: string) => void;
}

export const CustomersPartiesView: React.FC<CustomersPartiesViewProps> = ({
  onOpenNewSale,
  onNavigate,
  onShowToast,
}) => {
  const { state, storage, activeUser } = useStorage();
  const activeShopId = storage.getActiveShopId() || state.activeShopId || 'branch_1';
  const activeShopSettings = storage.getShopSettings(activeShopId);
  const activePermissions = storage.getUserPermissions(activeUser);
  const canDeleteAdvanceEntry =
    activePermissions.isSuperAdmin ||
    activePermissions.isAdmin ||
    activePermissions.canDeleteRecords;

  const allowedTabs = useMemo(() => {
    const all: ActiveTab[] = ['customers', 'suppliers', 'ledger_advances'];
    const permitted = all.filter((t) => isTabAllowedForUser(activeUser, 'customers_parties', t));
    return permitted.length > 0 ? permitted : all;
  }, [activeUser]);

  const [selectedTab, setSelectedTab] = useState<ActiveTab>(() => allowedTabs[0]);
  const activeTab: ActiveTab = allowedTabs.includes(selectedTab) ? selectedTab : allowedTabs[0];

  // Search & Filters for Customers / Suppliers
  const [searchQuery, setSearchQuery] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<PartyBalanceFilter>('all_active');

  // Ledger & Advances tab filters
  const [advPartyFilter, setAdvPartyFilter] = useState<'all' | 'customer' | 'supplier'>('all');
  const [advTxTypeFilter, setAdvTxTypeFilter] = useState<'all' | 'deposit' | 'deduction' | 'refund' | 'correction'>('all');
  const [advStatusFilter, setAdvStatusFilter] = useState<'all' | 'active' | 'edited' | 'reversed'>('all');
  const [advDatePreset, setAdvDatePreset] = useState<LedgerDatePreset>('all');
  const [advCustomStart, setAdvCustomStart] = useState('');
  const [advCustomEnd, setAdvCustomEnd] = useState('');
  const [advSearchQuery, setAdvSearchQuery] = useState('');

  // Inline feedback banner & newly created card highlight
  const [bannerMsg, setBannerMsg] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [highlightedPartyId, setHighlightedPartyId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedPartyId) return;
    const timer = window.setTimeout(() => setHighlightedPartyId(null), 4500);
    return () => window.clearTimeout(timer);
  }, [highlightedPartyId]);

  // Modals
  const [partyFormState, setPartyFormState] = useState<{
    mode: 'customer' | 'supplier';
    editingCustomer?: Customer | null;
    editingSupplier?: Supplier | null;
  } | null>(null);

  const [advanceModalState, setAdvanceModalState] = useState<{
    partyKind: 'customer' | 'supplier';
    initialCustomer?: Customer | null;
    initialSupplier?: Supplier | null;
    editingTransaction?: {
      partyKind: 'customer' | 'supplier';
      tx: CustomerAdvanceTransaction | SupplierAdvanceTransaction;
      mode: 'edit' | 'reverse';
    } | null;
  } | null>(null);

  const [historyModalState, setHistoryModalState] = useState<{
    partyKind: 'customer' | 'supplier';
    customer?: Customer | null;
    supplier?: Supplier | null;
  } | null>(null);

  const [collectDueCustomer, setCollectDueCustomer] = useState<Customer | null>(null);
  const [payDueSupplier, setPayDueSupplier] = useState<Supplier | null>(null);

  const [quickPhoneTarget, setQuickPhoneTarget] = useState<{
    partyKind: 'customer' | 'supplier';
    customer?: Customer;
    supplier?: Supplier;
  } | null>(null);

  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    partyKind: 'customer' | 'supplier';
    id: string;
    name: string;
  } | null>(null);

  const [deletingAdvanceRow, setDeletingAdvanceRow] = useState<{
    id: string;
    partyKind: 'customer' | 'supplier';
    partyName: string;
    typeLabel: string;
    amount: number;
    date: string;
    reference?: string;
    status: string;
  } | null>(null);

  const notify = (text: string, tone: 'success' | 'info' | 'error' = 'success') => {
    setBannerMsg({ tone, text });
    if (onShowToast && tone !== 'error') {
      onShowToast(text);
    }
  };

  // =========================================================
  // COMPUTE STRICTLY SEPARATED CUSTOMER & SUPPLIER SUMMARIES
  // =========================================================
  const customerSummaries = useMemo<CustomerSummaryMetrics[]>(() => {
    return (state.customers || [])
      .filter((c) => belongsToPartyShop(c.shopId, activeShopId))
      .map((c) => computeCustomerSummary(c, state, activeShopId))
      .sort((a, b) => {
        if (a.statusCategory === 'archived' && b.statusCategory !== 'archived') return 1;
        if (a.statusCategory !== 'archived' && b.statusCategory === 'archived') return -1;
        if (highlightedPartyId) {
          if (a.customer.id === highlightedPartyId && b.customer.id !== highlightedPartyId) return -1;
          if (b.customer.id === highlightedPartyId && a.customer.id !== highlightedPartyId) return 1;
        }
        const scoreDiff =
          (b.dueBalance + b.advanceBalance + b.totalPurchased) -
          (a.dueBalance + a.advanceBalance + a.totalPurchased);
        if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;
        return (b.customer.createdAt || '').localeCompare(a.customer.createdAt || '');
      });
  }, [state, activeShopId, highlightedPartyId]);

  const supplierSummaries = useMemo<SupplierSummaryMetrics[]>(() => {
    return (state.suppliers || [])
      .filter((s) => belongsToPartyShop(s.shopId, activeShopId))
      .map((s) => computeSupplierSummary(s, state, activeShopId))
      .sort((a, b) => {
        if (a.statusCategory === 'archived' && b.statusCategory !== 'archived') return 1;
        if (a.statusCategory !== 'archived' && b.statusCategory === 'archived') return -1;
        if (highlightedPartyId) {
          if (a.supplier.id === highlightedPartyId && b.supplier.id !== highlightedPartyId) return -1;
          if (b.supplier.id === highlightedPartyId && a.supplier.id !== highlightedPartyId) return 1;
        }
        const scoreDiff =
          (b.payableBalance + b.advanceBalance + b.totalPurchased) -
          (a.payableBalance + a.advanceBalance + a.totalPurchased);
        if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;
        return (b.supplier.createdAt || '').localeCompare(a.supplier.createdAt || '');
      });
  }, [state, activeShopId, highlightedPartyId]);

  const activeCustomerSummaries = useMemo(
    () => customerSummaries.filter((c) => c.statusCategory !== 'archived'),
    [customerSummaries]
  );
  const activeSupplierSummaries = useMemo(
    () => supplierSummaries.filter((s) => s.statusCategory !== 'archived'),
    [supplierSummaries]
  );

  // Filtered lists
  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customerSummaries.filter((item) => {
      if (balanceFilter === 'all_active' && item.statusCategory === 'archived') return false;
      if (balanceFilter === 'archived' && item.statusCategory !== 'archived') return false;
      if (balanceFilter === 'with_balance' && (!item.hasBalance || item.statusCategory === 'archived')) return false;
      if (balanceFilter === 'due_only' && (item.dueBalance <= 0.0001 || item.statusCategory === 'archived')) return false;
      if (balanceFilter === 'with_advance' && (item.advanceBalance <= 0.0001 || item.statusCategory === 'archived')) return false;
      if (balanceFilter === 'settled' && (item.statusCategory !== 'settled')) return false;

      if (q) {
        const hay = `${item.customer.name} ${item.customer.phone || ''} ${item.customer.cprNumber || ''} ${item.customer.address || ''} ${item.customer.email || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [customerSummaries, balanceFilter, searchQuery]);

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return supplierSummaries.filter((item) => {
      if (balanceFilter === 'all_active' && item.statusCategory === 'archived') return false;
      if (balanceFilter === 'archived' && item.statusCategory !== 'archived') return false;
      if (balanceFilter === 'with_balance' && (!item.hasBalance || item.statusCategory === 'archived')) return false;
      if (balanceFilter === 'due_only' && (item.payableBalance <= 0.0001 || item.statusCategory === 'archived')) return false;
      if (balanceFilter === 'with_advance' && (item.advanceBalance <= 0.0001 || item.statusCategory === 'archived')) return false;
      if (balanceFilter === 'settled' && (item.statusCategory !== 'settled')) return false;

      if (q) {
        const hay = `${item.supplier.companyName || ''} ${item.supplier.name || ''} ${item.supplier.phone || ''} ${item.supplier.contactPerson || ''} ${item.supplier.crNumber || ''} ${item.supplier.vatNumber || ''} ${item.supplier.address || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [supplierSummaries, balanceFilter, searchQuery]);

  // Advances Ledger Data
  const advDateRange = useMemo(
    () => resolveLedgerDateRange(advDatePreset, advCustomStart, advCustomEnd),
    [advDatePreset, advCustomStart, advCustomEnd]
  );

  const advancesLedgerData = useMemo(() => {
    return buildAllAdvancesLedger(state, {
      partyKindFilter: advPartyFilter,
      txTypeFilter: advTxTypeFilter,
      statusFilter: advStatusFilter,
      startDate: advDateRange.startDate,
      endDate: advDateRange.endDate,
      searchQuery: advSearchQuery,
      shopId: activeShopId,
    });
  }, [state, advPartyFilter, advTxTypeFilter, advStatusFilter, advDateRange, advSearchQuery, activeShopId]);

  const totalAdvancesBadgeCount = useMemo(() => {
    return buildAllAdvancesLedger(state, { shopId: activeShopId }).rows.length;
  }, [state, activeShopId]);

  // KPI Aggregates per Tab
  const customerKpis = useMemo(() => {
    const totalReceivables = activeCustomerSummaries.reduce((s, c) => s + c.dueBalance, 0);
    const totalAdvancesHeld = activeCustomerSummaries.reduce((s, c) => s + c.advanceBalance, 0);
    const withAdvanceCount = activeCustomerSummaries.filter((c) => c.advanceBalance > 0.0001).length;
    const totalSalesVolume = activeCustomerSummaries.reduce((s, c) => s + c.totalPurchased, 0);
    const totalInvoices = activeCustomerSummaries.reduce((s, c) => s + c.salesCount, 0);
    return {
      count: activeCustomerSummaries.length,
      totalReceivables,
      totalAdvancesHeld,
      withAdvanceCount,
      totalSalesVolume,
      totalInvoices,
    };
  }, [activeCustomerSummaries]);

  const supplierKpis = useMemo(() => {
    const totalPayables = activeSupplierSummaries.reduce((s, x) => s + x.payableBalance, 0);
    const totalAdvancesPaid = activeSupplierSummaries.reduce((s, x) => s + x.advanceBalance, 0);
    const withAdvanceCount = activeSupplierSummaries.filter((x) => x.advanceBalance > 0.0001).length;
    const totalPurchaseVolume = activeSupplierSummaries.reduce((s, x) => s + x.totalPurchased, 0);
    const totalBills = activeSupplierSummaries.reduce((s, x) => s + x.purchasesCount, 0);
    return {
      count: activeSupplierSummaries.length,
      totalPayables,
      totalAdvancesPaid,
      withAdvanceCount,
      totalPurchaseVolume,
      totalBills,
    };
  }, [activeSupplierSummaries]);

  const filterLabelMap: Record<PartyBalanceFilter, string> = {
    all_active: 'All Active',
    with_balance: 'With Balance',
    due_only: activeTab === 'suppliers' ? 'Payable Only' : 'Due Only',
    with_advance: 'With Advance',
    settled: 'Settled',
    archived: 'Archived',
  };

  // =========================================================
  // EXPORT & WHATSAPP SHARE HANDLERS
  // =========================================================
  const handleCustomerPdf = async (summary: CustomerSummaryMetrics) => {
    setBusyId(summary.customer.id);
    try {
      const ledger = buildCustomerFullLedger(summary.customer, state, { shopId: activeShopId });
      await downloadCustomerFullHistoryPdf({
        customer: summary.customer,
        summary,
        ledger,
        periodLabel: 'All Time',
        settings: activeShopSettings,
      });
      notify(`Downloaded PDF statement for ${summary.customer.name}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCustomerExcel = (summary: CustomerSummaryMetrics) => {
    const ledger = buildCustomerFullLedger(summary.customer, state, { shopId: activeShopId });
    exportCustomerFullHistoryExcel({
      customer: summary.customer,
      summary,
      ledger,
      periodLabel: 'All Time',
      settings: activeShopSettings,
    });
    notify(`Exported 7-sheet Excel workbook for ${summary.customer.name}.`);
  };

  const handleSupplierPdf = async (summary: SupplierSummaryMetrics) => {
    setBusyId(summary.supplier.id);
    try {
      const ledger = buildSupplierFullLedger(summary.supplier, state, { shopId: activeShopId });
      await downloadSupplierFullHistoryPdf({
        supplier: summary.supplier,
        summary,
        ledger,
        periodLabel: 'All Time',
        settings: activeShopSettings,
      });
      notify(`Downloaded PDF statement for ${summary.supplier.companyName || summary.supplier.name}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSupplierExcel = (summary: SupplierSummaryMetrics) => {
    const ledger = buildSupplierFullLedger(summary.supplier, state, { shopId: activeShopId });
    exportSupplierFullHistoryExcel({
      supplier: summary.supplier,
      summary,
      ledger,
      periodLabel: 'All Time',
      settings: activeShopSettings,
    });
    notify(`Exported 7-sheet Excel workbook for ${summary.supplier.companyName || summary.supplier.name}.`);
  };

  const triggerCustomerWhatsApp = async (customer: Customer) => {
    setBusyId(`wa_${customer.id}`);
    try {
      const summary = computeCustomerSummary(customer, state, activeShopId);
      const ledger = buildCustomerFullLedger(customer, state, { shopId: activeShopId });
      const res = await shareCustomerFullHistoryOnWhatsApp({
        customer,
        summary,
        ledger,
        periodLabel: 'All Time',
        settings: activeShopSettings,
      });
      if (res.status === 'missing_phone') {
        setQuickPhoneTarget({ partyKind: 'customer', customer });
        return;
      }
      notify(res.message, 'info');
    } finally {
      setBusyId(null);
    }
  };

  const triggerSupplierWhatsApp = async (supplier: Supplier) => {
    setBusyId(`wa_${supplier.id}`);
    try {
      const summary = computeSupplierSummary(supplier, state, activeShopId);
      const ledger = buildSupplierFullLedger(supplier, state, { shopId: activeShopId });
      const res = await shareSupplierFullHistoryOnWhatsApp({
        supplier,
        summary,
        ledger,
        periodLabel: 'All Time',
        settings: activeShopSettings,
      });
      if (res.status === 'missing_phone') {
        setQuickPhoneTarget({ partyKind: 'supplier', supplier });
        return;
      }
      notify(res.message, 'info');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveQuickPhoneAndShare = async (normalizedDisplayPhone: string) => {
    if (!quickPhoneTarget) return;
    if (quickPhoneTarget.partyKind === 'customer' && quickPhoneTarget.customer) {
      const target = quickPhoneTarget.customer;
      storage.updateCustomer(target.id, { phone: normalizedDisplayPhone });
      setQuickPhoneTarget(null);
      await triggerCustomerWhatsApp({ ...target, phone: normalizedDisplayPhone });
    } else if (quickPhoneTarget.partyKind === 'supplier' && quickPhoneTarget.supplier) {
      const target = quickPhoneTarget.supplier;
      storage.updateSupplier(target.id, { phone: normalizedDisplayPhone });
      setQuickPhoneTarget(null);
      await triggerSupplierWhatsApp({ ...target, phone: normalizedDisplayPhone });
    }
  };

  const cardDeleteEligibility = useMemo(() => {
    if (!deleteConfirmTarget) return null;
    return deleteConfirmTarget.partyKind === 'customer'
      ? storage.getCustomerDeletionEligibility(deleteConfirmTarget.id)
      : storage.getSupplierDeletionEligibility(deleteConfirmTarget.id);
  }, [deleteConfirmTarget, storage]);

  const handleConfirmDeleteOrArchive = () => {
    if (!deleteConfirmTarget || !cardDeleteEligibility) return;
    const res =
      deleteConfirmTarget.partyKind === 'customer'
        ? cardDeleteEligibility.canDeletePermanently
          ? storage.deleteCustomerPermanently(deleteConfirmTarget.id)
          : storage.archiveCustomer(deleteConfirmTarget.id)
        : cardDeleteEligibility.canDeletePermanently
        ? storage.deleteSupplierPermanently(deleteConfirmTarget.id)
        : storage.archiveSupplier(deleteConfirmTarget.id);
    setDeleteConfirmTarget(null);
    notify(res.message, res.success ? 'info' : 'error');
  };

  const handleForceDeleteCustomer = () => {
    if (!deleteConfirmTarget || deleteConfirmTarget.partyKind !== 'customer') return;
    const res = storage.forceDeleteCustomerAndBalances(deleteConfirmTarget.id);
    setDeleteConfirmTarget(null);
    notify(res.message, res.success ? 'info' : 'error');
  };

  const handleBulkExportPdf = async () => {
    if (activeTab === 'customers') {
      await downloadAllCustomersPdf({
        items: filteredCustomers,
        totalCustomersCount: activeCustomerSummaries.length,
        filterLabel: searchQuery.trim()
          ? `${filterLabelMap[balanceFilter]} • "${searchQuery.trim()}"`
          : filterLabelMap[balanceFilter],
        settings: activeShopSettings,
      });
      notify(`Downloaded Customers PDF (${filteredCustomers.length} records).`);
    } else if (activeTab === 'suppliers') {
      await downloadAllSuppliersPdf({
        items: filteredSuppliers,
        totalSuppliersCount: activeSupplierSummaries.length,
        filterLabel: searchQuery.trim()
          ? `${filterLabelMap[balanceFilter]} • "${searchQuery.trim()}"`
          : filterLabelMap[balanceFilter],
        settings: activeShopSettings,
      });
      notify(`Downloaded Suppliers PDF (${filteredSuppliers.length} records).`);
    } else {
      await downloadAdvancesLedgerPdf({
        rows: advancesLedgerData.rows,
        totalCustomerHeld: advancesLedgerData.totalCustomerAdvancesHeld,
        totalSupplierPaid: advancesLedgerData.totalSupplierAdvancesPaid,
        totalUsed: advancesLedgerData.totalAdvanceUsed,
        periodLabel: advDateRange.label,
        settings: activeShopSettings,
      });
      notify(`Downloaded Advance Ledger PDF (${advancesLedgerData.rows.length} entries).`);
    }
  };

  const handleBulkExportExcel = () => {
    if (activeTab === 'customers') {
      exportAllCustomersExcel({
        items: filteredCustomers,
        totalCustomersCount: activeCustomerSummaries.length,
        filterLabel: searchQuery.trim()
          ? `${filterLabelMap[balanceFilter]} • "${searchQuery.trim()}"`
          : filterLabelMap[balanceFilter],
        settings: activeShopSettings,
      });
      notify(`Exported Customers Excel (${filteredCustomers.length} records).`);
    } else if (activeTab === 'suppliers') {
      exportAllSuppliersExcel({
        items: filteredSuppliers,
        totalSuppliersCount: activeSupplierSummaries.length,
        filterLabel: searchQuery.trim()
          ? `${filterLabelMap[balanceFilter]} • "${searchQuery.trim()}"`
          : filterLabelMap[balanceFilter],
        settings: activeShopSettings,
      });
      notify(`Exported Suppliers Excel (${filteredSuppliers.length} records).`);
    } else {
      exportAdvancesLedgerExcel({
        rows: advancesLedgerData.rows,
        totalCustomerHeld: advancesLedgerData.totalCustomerAdvancesHeld,
        totalSupplierPaid: advancesLedgerData.totalSupplierAdvancesPaid,
        totalUsed: advancesLedgerData.totalAdvanceUsed,
        periodLabel: advDateRange.label,
        settings: activeShopSettings,
      });
      notify(`Exported Advance Ledger Excel (${advancesLedgerData.rows.length} entries).`);
    }
  };

  return (
    <div className="space-y-5">
      {/* =======================================================
          DARK-NAVY HERO HEADER & DYNAMIC TAB KPI CARDS
         ======================================================= */}
      <div className="bg-gradient-to-br from-[#0A1120] via-[#0F172A] to-[#0A101E] border border-slate-800 rounded-2xl p-5 sm:p-6 text-white shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 text-[11px] font-bold tracking-wide">
                CRM & Directory
              </span>
              <span className="text-xs text-slate-400 font-medium">
                {activeShopSettings.shopName || activeShopSettings.storeName || 'Official Bahrain Directory'}
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <UsersRound className="w-7 h-7 text-cyan-400 shrink-0" />
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                {activeTab === 'customers'
                  ? 'Customers & Wholesale Parties'
                  : activeTab === 'suppliers'
                  ? 'Suppliers & Wholesale Parties'
                  : 'Party Advance Ledger & Audit'}
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              {activeTab === 'customers'
                ? 'Manage retail customer accounts, receivables, advance deposits, and complete running statements separately from suppliers.'
                : activeTab === 'suppliers'
                ? 'Manage wholesale vendors, distributors, payables due, VAT TRN credentials, and supplier advances.'
                : 'Audit-protected Customer & Supplier advance deposits, invoice/PO deductions, refunds, and non-destructive reversals.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeTab !== 'suppliers' && (
              <button
                type="button"
                onClick={() => setAdvanceModalState({ partyKind: 'customer' })}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-lg shadow-emerald-950/40 transition-colors"
              >
                <Wallet className="w-4 h-4" />
                + Receive Customer Advance
              </button>
            )}
            {activeTab !== 'customers' && (
              <button
                type="button"
                onClick={() => setAdvanceModalState({ partyKind: 'supplier' })}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-lg shadow-emerald-950/40 transition-colors"
              >
                <Wallet className="w-4 h-4" />
                + Pay Supplier Advance
              </button>
            )}
            <button
              type="button"
              onClick={() => setPartyFormState({ mode: 'customer' })}
              className="px-3.5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-lg shadow-cyan-950/40 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add Customer
            </button>
            <button
              type="button"
              onClick={() => setPartyFormState({ mode: 'supplier' })}
              className="px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-lg shadow-indigo-950/40 transition-colors"
            >
              <Building2 className="w-4 h-4" />
              + Add Wholesale Party
            </button>
          </div>
        </div>

        {/* 4 Tab-Relevant KPI Boxes */}
        {activeTab === 'customers' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mt-5">
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Total Customers</div>
                <div className="text-2xl font-extrabold text-white mt-1 font-mono">{customerKpis.count}</div>
                <div className="text-[11px] text-cyan-400 mt-1">{customerKpis.count} Registered</div>
              </div>
              <Users className="w-4 h-4 text-cyan-400 mt-0.5" />
            </div>
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Customer Receivables</div>
                <div className="text-2xl font-extrabold text-rose-400 mt-1 font-mono">
                  {formatBHD(customerKpis.totalReceivables)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Outstanding due to collect</div>
              </div>
              <ArrowDownLeft className="w-4 h-4 text-rose-400 mt-0.5" />
            </div>
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Customer Advances Held</div>
                <div className="text-2xl font-extrabold text-emerald-400 mt-1 font-mono">
                  {formatBHD(customerKpis.totalAdvancesHeld)}
                </div>
                <div className="text-[11px] text-emerald-400/90 mt-1">
                  {customerKpis.withAdvanceCount} With advance balance
                </div>
              </div>
              <Wallet className="w-4 h-4 text-emerald-400 mt-0.5" />
            </div>
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Total Sales Volume</div>
                <div className="text-2xl font-extrabold text-amber-300 mt-1 font-mono">
                  {formatBHD(customerKpis.totalSalesVolume)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">{customerKpis.totalInvoices} Customer invoices</div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-amber-300 mt-0.5" />
            </div>
          </div>
        )}

        {activeTab === 'suppliers' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mt-5">
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Wholesale & Suppliers</div>
                <div className="text-2xl font-extrabold text-white mt-1 font-mono">{supplierKpis.count}</div>
                <div className="text-[11px] text-indigo-400 mt-1">{supplierKpis.count} Registered vendors</div>
              </div>
              <Building2 className="w-4 h-4 text-indigo-400 mt-0.5" />
            </div>
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Party Payables Due</div>
                <div className="text-2xl font-extrabold text-amber-400 mt-1 font-mono">
                  {formatBHD(supplierKpis.totalPayables)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Due payable to suppliers</div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-amber-400 mt-0.5" />
            </div>
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Supplier Advances Paid</div>
                <div className="text-2xl font-extrabold text-emerald-400 mt-1 font-mono">
                  {formatBHD(supplierKpis.totalAdvancesPaid)}
                </div>
                <div className="text-[11px] text-emerald-400/90 mt-1">
                  {supplierKpis.withAdvanceCount} Prepaid credit accounts
                </div>
              </div>
              <Wallet className="w-4 h-4 text-emerald-400 mt-0.5" />
            </div>
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Total Purchase Volume</div>
                <div className="text-2xl font-extrabold text-cyan-300 mt-1 font-mono">
                  {formatBHD(supplierKpis.totalPurchaseVolume)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">{supplierKpis.totalBills} Purchase bills</div>
              </div>
              <Truck className="w-4 h-4 text-cyan-300 mt-0.5" />
            </div>
          </div>
        )}

        {activeTab === 'ledger_advances' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mt-5">
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Customer Advances Held</div>
                <div className="text-2xl font-extrabold text-emerald-400 mt-1 font-mono">
                  {formatBHD(advancesLedgerData.totalCustomerAdvancesHeld)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Liability held for customers</div>
              </div>
              <Wallet className="w-4 h-4 text-emerald-400 mt-0.5" />
            </div>
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Supplier Advances Paid</div>
                <div className="text-2xl font-extrabold text-indigo-400 mt-1 font-mono">
                  {formatBHD(advancesLedgerData.totalSupplierAdvancesPaid)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Prepaid vendor credit</div>
              </div>
              <Building2 className="w-4 h-4 text-indigo-400 mt-0.5" />
            </div>
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Total Advance Applied</div>
                <div className="text-2xl font-extrabold text-cyan-300 mt-1 font-mono">
                  {formatBHD(advancesLedgerData.totalAdvanceUsed)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Settled against invoices & POs</div>
              </div>
              <BookOpen className="w-4 h-4 text-cyan-300 mt-0.5" />
            </div>
            <div className="bg-[#111A2E] border border-slate-800/90 rounded-xl p-4 flex items-start justify-between">
              <div>
                <div className="text-xs text-slate-400 font-medium">Matching Ledger Entries</div>
                <div className="text-2xl font-extrabold text-white mt-1 font-mono">
                  {advancesLedgerData.rows.length}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Immutable audit records</div>
              </div>
              <CheckCircle2 className="w-4 h-4 text-slate-300 mt-0.5" />
            </div>
          </div>
        )}
      </div>

      {/* Inline Banner Notification */}
      {bannerMsg && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold shadow-sm ${
            bannerMsg.tone === 'error'
              ? 'bg-rose-950/90 border-rose-500/50 text-rose-200'
              : bannerMsg.tone === 'info'
              ? 'bg-slate-900 border-cyan-500/50 text-cyan-200'
              : 'bg-slate-900 border-emerald-500/50 text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{bannerMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* =======================================================
          DARK-NAVY TAB SWITCHER + SEARCH + FILTER BAR
         ======================================================= */}
      <div className="bg-[#121A2F] border border-slate-800 rounded-2xl p-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-md text-white">
        <div className="flex flex-wrap items-center gap-1.5 bg-[#090F1D] p-1 rounded-xl border border-slate-800/80">
          {allowedTabs.includes('customers') && (
            <button
              type="button"
              onClick={() => {
                setSelectedTab('customers');
                setBalanceFilter('all_active');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all ${
                activeTab === 'customers'
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Customers ({activeCustomerSummaries.length})</span>
            </button>
          )}
          {allowedTabs.includes('suppliers') && (
            <button
              type="button"
              onClick={() => {
                setSelectedTab('suppliers');
                setBalanceFilter('all_active');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all ${
                activeTab === 'suppliers'
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Suppliers & Parties ({activeSupplierSummaries.length})</span>
            </button>
          )}
          {allowedTabs.includes('ledger_advances') && (
            <button
              type="button"
              onClick={() => setSelectedTab('ledger_advances')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all ${
                activeTab === 'ledger_advances'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Ledger & Advances ({totalAdvancesBadgeCount})</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 lg:flex-initial justify-end">
          {activeTab !== 'ledger_advances' && (
            <>
              <div className="relative flex-1 sm:w-64 lg:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === 'customers'
                      ? 'Search customers by name, mobile, CPR, address...'
                      : 'Search suppliers by company, phone, CR, VAT TRN...'
                  }
                  className="w-full pl-8 pr-3 py-2 bg-[#090F1D] border border-slate-700/80 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="relative flex items-center">
                <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <select
                  value={balanceFilter}
                  onChange={(e) => setBalanceFilter(e.target.value as PartyBalanceFilter)}
                  className="pl-8 pr-3 py-2 bg-[#090F1D] border border-slate-700/80 rounded-xl text-xs font-semibold text-slate-200 focus:outline-none focus:border-cyan-500"
                >
                  <option value="all_active">All Active</option>
                  <option value="with_balance">With Balance</option>
                  <option value="due_only">{activeTab === 'suppliers' ? 'Payable Only' : 'Due Only'}</option>
                  <option value="with_advance">With Advance</option>
                  <option value="settled">Settled</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={handleBulkExportPdf}
            title="Download filtered view as PDF"
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={handleBulkExportExcel}
            title="Export filtered view to Excel"
            className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </div>

      {/* =======================================================
          TAB 1: CUSTOMERS (3-COLUMN DARK-NAVY CARD GRID)
         ======================================================= */}
      {activeTab === 'customers' && (
        <div>
          {filteredCustomers.length === 0 ? (
            <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
              <Users className="w-10 h-10 mx-auto text-slate-600 mb-3" />
              <div className="text-sm font-bold text-slate-200">No customers match your search or filter</div>
              <p className="text-xs text-slate-400 mt-1">
                Try clearing your filter or add a new customer using the button above.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredCustomers.map((item) => {
                const { customer } = item;
                const isArchived = item.statusCategory === 'archived';
                const isHighlighted = highlightedPartyId === customer.id;
                return (
                  <div
                    key={customer.id}
                    className={`bg-[#0F172A] border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3.5 shadow-lg transition-all ${
                      isArchived
                        ? 'border-slate-800/60 opacity-80'
                        : isHighlighted
                        ? 'border-cyan-400/80 ring-2 ring-cyan-400/50'
                        : 'border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {/* Card Top Header */}
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-base font-extrabold text-cyan-300 truncate max-w-[180px]" title={customer.name}>
                              {customer.name}
                            </h3>
                            <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-bold">
                              Retail
                            </span>
                            {item.returnsCount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/35 text-amber-300 text-[10px] font-bold">
                                {item.returnsCount} Returned
                              </span>
                            )}
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                            <span className="flex items-center gap-1 font-mono text-slate-300">
                              <Phone className="w-3 h-3 text-slate-500" />
                              {customer.phone || 'No mobile'}
                            </span>
                            <span className="font-mono text-[11px] text-slate-300">
                              CPR: {customer.cprNumber || '—'}
                            </span>
                            {customer.address && (
                              <span className="text-[11px] text-slate-400 truncate max-w-[180px]">{customer.address}</span>
                            )}
                          </div>
                        </div>

                        {/* Top-Right Status Badge */}
                        <div className="text-right shrink-0">
                          {isArchived ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold">
                              Archived
                            </span>
                          ) : item.dueBalance > 0.0001 ? (
                            <div>
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] font-bold font-mono">
                                {formatBHD(item.dueBalance)} Due
                              </span>
                              {item.advanceBalance > 0.0001 && (
                                <div className="text-[10px] font-mono font-bold text-emerald-400 mt-0.5">
                                  + {formatBHD(item.advanceBalance)} Adv
                                </div>
                              )}
                            </div>
                          ) : item.advanceBalance > 0.0001 ? (
                            <div>
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold font-mono">
                                + {formatBHD(item.advanceBalance)}
                              </span>
                              <div className="text-[10px] font-semibold text-emerald-400 mt-0.5">
                                Advance Balance
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Settled
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Customer Financial Metrics Grid */}
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        <div className="bg-[#090F1D] border border-slate-800/90 rounded-xl py-2 px-2 text-center">
                          <div className="text-[10px] text-slate-400">Total Sales</div>
                          <div className="text-xs sm:text-sm font-extrabold text-white mt-0.5 font-mono truncate">
                            {formatBHD(item.totalPurchased)}
                          </div>
                          <div className="text-[9px] text-slate-500 font-mono">
                            {item.salesCount} inv • {item.totalPiecesBought} pcs
                          </div>
                        </div>
                        <div className="bg-[#090F1D] border border-slate-800/90 rounded-xl py-2 px-2 text-center">
                          <div className="text-[10px] text-slate-400">Total Returns</div>
                          <div className={`text-xs sm:text-sm font-extrabold mt-0.5 font-mono truncate ${item.totalReturned > 0.0001 ? 'text-amber-300' : 'text-slate-300'}`}>
                            {formatBHD(item.totalReturned)}
                          </div>
                          <div className="text-[9px] text-slate-500 font-mono">
                            {item.returnsCount} ret
                          </div>
                        </div>
                        <div className="bg-[#090F1D] border border-slate-800/90 rounded-xl py-2 px-2 text-center">
                          <div className="text-[10px] text-slate-400">Total Paid</div>
                          <div className="text-xs sm:text-sm font-extrabold text-cyan-300 mt-0.5 font-mono truncate">
                            {formatBHD(item.totalPaid)}
                          </div>
                          <div className="text-[9px] text-slate-500 font-mono">Received</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className={`bg-[#090F1D] border rounded-xl py-2 px-2.5 flex items-center justify-between gap-2 ${item.dueBalance > 0.0001 ? 'border-rose-500/40' : 'border-slate-800/90'}`}>
                          <span className="text-[10px] text-slate-400 font-medium">Current Due</span>
                          <span className={`text-xs font-extrabold font-mono ${item.dueBalance > 0.0001 ? 'text-rose-400' : 'text-slate-300'}`}>
                            {formatBHD(item.dueBalance)}
                          </span>
                        </div>
                        <div className={`bg-[#090F1D] border rounded-xl py-2 px-2.5 flex items-center justify-between gap-2 ${item.advanceBalance > 0.0001 ? 'border-emerald-500/40' : 'border-slate-800/90'}`}>
                          <span className="text-[10px] text-slate-400 font-medium">Available Advance</span>
                          <span className={`text-xs font-extrabold font-mono ${item.advanceBalance > 0.0001 ? 'text-emerald-400' : 'text-slate-300'}`}>
                            {formatBHD(item.advanceBalance)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Primary Action Row */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHistoryModalState({ partyKind: 'customer', customer })}
                        className="flex-1 min-w-[110px] py-2 px-3 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-500/40 text-indigo-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Full History
                      </button>
                      {item.dueBalance > 0.0001 && !isArchived && (
                        <button
                          type="button"
                          onClick={() => setCollectDueCustomer(customer)}
                          className="py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          Collect Due
                        </button>
                      )}
                    </div>

                    {/* Bottom Utility Row */}
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenNewSale) onOpenNewSale();
                            else if (onNavigate) onNavigate('pos');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/35 text-cyan-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <ShoppingCart className="w-3 h-3" />
                          POS
                        </button>
                        {!isArchived && (
                          <button
                            type="button"
                            onClick={() =>
                              setAdvanceModalState({ partyKind: 'customer', initialCustomer: customer })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Wallet className="w-3 h-3" />
                            + Advance
                          </button>
                        )}
                      </div>

                      <PortalActionMenu
                        dark
                        buttonTitle="Customer Actions (Share, PDF, Excel, Edit, Delete/Archive)"
                        header={{
                          title: customer.name,
                          badge: isArchived ? 'Archived' : item.dueBalance > 0.0001 ? `${formatBHD(item.dueBalance)} Due` : 'Active',
                        }}
                        items={[
                          {
                            id: 'share_whatsapp',
                            label: 'Share Statement on WhatsApp',
                            sublabel: 'Send full history PDF',
                            icon: <MessageCircle className="w-3.5 h-3.5" />,
                            tone: 'emerald',
                            disabled: busyId === `wa_${customer.id}`,
                            onClick: () => triggerCustomerWhatsApp(customer),
                          },
                          {
                            id: 'pdf',
                            label: 'Download History PDF',
                            icon: <Download className="w-3.5 h-3.5" />,
                            tone: 'blue',
                            disabled: busyId === customer.id,
                            onClick: () => handleCustomerPdf(item),
                          },
                          {
                            id: 'excel',
                            label: 'Export Statement Excel',
                            icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
                            tone: 'emerald',
                            onClick: () => handleCustomerExcel(item),
                          },
                          {
                            id: 'edit',
                            label: 'Edit Customer',
                            icon: <Edit3 className="w-3.5 h-3.5" />,
                            tone: 'amber',
                            dividerBefore: true,
                            onClick: () =>
                              setPartyFormState({ mode: 'customer', editingCustomer: customer }),
                          },
                          {
                            id: 'restore',
                            label: 'Restore Customer',
                            icon: <RotateCcw className="w-3.5 h-3.5" />,
                            tone: 'emerald',
                            hidden: !isArchived,
                            onClick: () => {
                              storage.restoreCustomer(customer.id);
                              notify(`Restored customer "${customer.name}".`);
                            },
                          },
                          {
                            id: 'delete_archive',
                            label: isArchived ? 'Delete Customer Permanently' : 'Delete / Archive Customer',
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            tone: 'rose',
                            onClick: () =>
                              setDeleteConfirmTarget({
                                partyKind: 'customer',
                                id: customer.id,
                                name: customer.name,
                              }),
                          },
                        ]}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =======================================================
          TAB 2: SUPPLIERS & PARTIES (3-COLUMN DARK-NAVY CARD GRID)
         ======================================================= */}
      {activeTab === 'suppliers' && (
        <div>
          {filteredSuppliers.length === 0 ? (
            <div className="bg-[#0F172A] border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
              <Building2 className="w-10 h-10 mx-auto text-slate-600 mb-3" />
              <div className="text-sm font-bold text-slate-200">No suppliers or wholesale parties match your filter</div>
              <p className="text-xs text-slate-400 mt-1">
                Suppliers and wholesale vendors remain strictly separate from customer records.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredSuppliers.map((item) => {
                const { supplier } = item;
                const partyTitle = supplier.companyName || supplier.name || 'Supplier';
                const isArchived = item.statusCategory === 'archived';
                const isHighlighted = highlightedPartyId === supplier.id;
                const catLabel =
                  supplier.partyType === 'wholesale'
                    ? 'Wholesale'
                    : supplier.partyType === 'distributor'
                    ? 'Distributor'
                    : 'Supplier';

                return (
                  <div
                    key={supplier.id}
                    className={`bg-[#0F172A] border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3.5 shadow-lg transition-all ${
                      isArchived
                        ? 'border-slate-800/60 opacity-80'
                        : isHighlighted
                        ? 'border-indigo-400/80 ring-2 ring-indigo-400/50'
                        : 'border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-base font-extrabold text-indigo-300 truncate max-w-[180px]" title={partyTitle}>
                              {partyTitle}
                            </h3>
                            <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/35 text-indigo-300 text-[10px] font-bold">
                              {catLabel}
                            </span>
                            {item.returnsCount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/35 text-amber-300 text-[10px] font-bold">
                                {item.returnsCount} Returned
                              </span>
                            )}
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                            <span className="flex items-center gap-1 font-mono text-slate-300">
                              <Phone className="w-3 h-3 text-slate-500" />
                              {supplier.phone || 'No mobile'}
                            </span>
                            {supplier.contactPerson && supplier.contactPerson !== partyTitle && (
                              <span className="text-[11px] text-slate-400 truncate max-w-[140px]">
                                {supplier.contactPerson}
                              </span>
                            )}
                            {supplier.vatNumber && (
                              <span className="font-mono text-[11px] text-slate-400">TRN: {supplier.vatNumber}</span>
                            )}
                          </div>
                        </div>

                        {/* Top-Right Status Badge */}
                        <div className="text-right shrink-0">
                          {isArchived ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold">
                              Archived
                            </span>
                          ) : item.payableBalance > 0.0001 ? (
                            <div>
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold font-mono">
                                {formatBHD(item.payableBalance)} Payable
                              </span>
                              {item.advanceBalance > 0.0001 && (
                                <div className="text-[10px] font-mono font-bold text-emerald-400 mt-0.5">
                                  + {formatBHD(item.advanceBalance)} Adv
                                </div>
                              )}
                            </div>
                          ) : item.advanceBalance > 0.0001 ? (
                            <div>
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold font-mono">
                                + {formatBHD(item.advanceBalance)}
                              </span>
                              <div className="text-[10px] font-semibold text-emerald-400 mt-0.5">
                                Advance Paid
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Settled
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 3 Inset Stat Boxes */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="bg-[#090F1D] border border-slate-800/90 rounded-xl py-2.5 px-2 text-center">
                        <div className="text-[10px] text-slate-400">Purchase Bills</div>
                        <div className="text-sm font-extrabold text-white mt-0.5 font-mono">
                          {item.purchasesCount}
                        </div>
                      </div>
                      <div className="bg-[#090F1D] border border-slate-800/90 rounded-xl py-2.5 px-2 text-center">
                        <div className="text-[10px] text-slate-400">Pcs Supplied</div>
                        <div className="text-sm font-extrabold text-indigo-300 mt-0.5 font-mono">
                          {item.totalPiecesPurchased} pcs
                        </div>
                      </div>
                      <div className="bg-[#090F1D] border border-slate-800/90 rounded-xl py-2.5 px-2 text-center">
                        <div className="text-[10px] text-slate-400">Total Purchased</div>
                        <div className="text-xs sm:text-sm font-extrabold text-emerald-400 mt-0.5 font-mono truncate">
                          {formatBHD(item.totalPurchased)}
                        </div>
                      </div>
                    </div>

                    {/* Primary Action Row */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHistoryModalState({ partyKind: 'supplier', supplier })}
                        className="flex-1 min-w-[110px] py-2 px-3 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-500/40 text-indigo-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Full History
                      </button>
                      {item.payableBalance > 0.0001 && !isArchived && (
                        <button
                          type="button"
                          onClick={() => setPayDueSupplier(supplier)}
                          className="py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          Pay Due
                        </button>
                      )}
                    </div>

                    {/* Bottom Utility Row */}
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {onNavigate && (
                          <button
                            type="button"
                            onClick={() => onNavigate('purchases')}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 border border-indigo-500/35 text-indigo-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Truck className="w-3 h-3" />
                            Purchase &amp; PO
                          </button>
                        )}
                        {!isArchived && (
                          <button
                            type="button"
                            onClick={() =>
                              setAdvanceModalState({ partyKind: 'supplier', initialSupplier: supplier })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Wallet className="w-3 h-3" />
                            + Advance
                          </button>
                        )}
                      </div>

                      <PortalActionMenu
                        dark
                        buttonTitle="Supplier Actions (Share, PDF, Excel, Edit, Delete/Archive)"
                        header={{
                          title: partyTitle,
                          badge: isArchived ? 'Archived' : item.payableBalance > 0.0001 ? `${formatBHD(item.payableBalance)} Due` : 'Active',
                        }}
                        items={[
                          {
                            id: 'share_whatsapp',
                            label: 'Share Statement on WhatsApp',
                            sublabel: 'Send vendor statement PDF',
                            icon: <MessageCircle className="w-3.5 h-3.5" />,
                            tone: 'emerald',
                            disabled: busyId === `wa_${supplier.id}`,
                            onClick: () => triggerSupplierWhatsApp(supplier),
                          },
                          {
                            id: 'pdf',
                            label: 'Download Statement PDF',
                            icon: <Download className="w-3.5 h-3.5" />,
                            tone: 'blue',
                            disabled: busyId === supplier.id,
                            onClick: () => handleSupplierPdf(item),
                          },
                          {
                            id: 'excel',
                            label: 'Export Statement Excel',
                            icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
                            tone: 'emerald',
                            onClick: () => handleSupplierExcel(item),
                          },
                          {
                            id: 'edit',
                            label: 'Edit Supplier',
                            icon: <Edit3 className="w-3.5 h-3.5" />,
                            tone: 'amber',
                            dividerBefore: true,
                            onClick: () =>
                              setPartyFormState({ mode: 'supplier', editingSupplier: supplier }),
                          },
                          {
                            id: 'restore',
                            label: 'Restore Supplier',
                            icon: <RotateCcw className="w-3.5 h-3.5" />,
                            tone: 'emerald',
                            hidden: !isArchived,
                            onClick: () => {
                              storage.restoreSupplier(supplier.id);
                              notify(`Restored supplier "${partyTitle}".`);
                            },
                          },
                          {
                            id: 'delete_archive',
                            label: 'Delete / Archive Supplier',
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            tone: 'rose',
                            hidden: isArchived,
                            onClick: () =>
                              setDeleteConfirmTarget({
                                partyKind: 'supplier',
                                id: supplier.id,
                                name: partyTitle,
                              }),
                          },
                        ]}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =======================================================
          TAB 3: LEDGER & ADVANCES (WITH NON-DESTRUCTIVE AUDIT EDIT/REVERSAL)
         ======================================================= */}
      {activeTab === 'ledger_advances' && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-2xl overflow-hidden shadow-lg text-slate-100">
          {/* Sub-filters */}
          <div className="p-4 bg-[#0B1222] border-b border-slate-800 space-y-3">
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
                    onClick={() => setAdvDatePreset(id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      advDatePreset === id
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
                {advDatePreset === 'custom' && (
                  <div className="flex items-center gap-1.5 ml-1">
                    <input
                      type="date"
                      value={advCustomStart}
                      onChange={(e) => setAdvCustomStart(e.target.value)}
                      className="px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                    />
                    <span className="text-xs text-slate-500">to</span>
                    <input
                      type="date"
                      value={advCustomEnd}
                      onChange={(e) => setAdvCustomEnd(e.target.value)}
                      className="px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={advSearchQuery}
                    onChange={(e) => setAdvSearchQuery(e.target.value)}
                    placeholder="Search party, ref, notes..."
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <select
                  value={advPartyFilter}
                  onChange={(e) => setAdvPartyFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                >
                  <option value="all">All Parties</option>
                  <option value="customer">Customers Only</option>
                  <option value="supplier">Suppliers Only</option>
                </select>
                <select
                  value={advTxTypeFilter}
                  onChange={(e) => setAdvTxTypeFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                >
                  <option value="all">All Types</option>
                  <option value="deposit">Deposits</option>
                  <option value="deduction">Applied / Used</option>
                  <option value="refund">Refunds / Restorations</option>
                  <option value="correction">Adjustments</option>
                </select>
                <select
                  value={advStatusFilter}
                  onChange={(e) => setAdvStatusFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="edited">Edited</option>
                  <option value="reversed">Reversed</option>
                </select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#090F1D] text-slate-400 border-b border-slate-800">
                  <th className="py-3 px-3 font-semibold">Date</th>
                  <th className="py-3 px-3 font-semibold">Party Type</th>
                  <th className="py-3 px-3 font-semibold">Party Name</th>
                  <th className="py-3 px-3 font-semibold">Transaction</th>
                  <th className="py-3 px-3 font-semibold">Status</th>
                  <th className="py-3 px-3 font-semibold">Method</th>
                  <th className="py-3 px-3 font-semibold">Ref / Doc</th>
                  <th className="py-3 px-3 font-semibold text-right">Amount</th>
                  <th className="py-3 px-3 font-semibold text-right">Bal After</th>
                  <th className="py-3 px-3 font-semibold">Notes & Audit Reason</th>
                  <th className="py-3 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {advancesLedgerData.rows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-12 text-center text-slate-400">
                      No advance transactions match the active filters.
                    </td>
                  </tr>
                ) : (
                  advancesLedgerData.rows.map((row) => {
                    const rawTx = row.raw;
                    const isEditable =
                      (row.type === 'deposit' || row.type === 'refund') &&
                      !row.isReversal &&
                      row.status === 'active' &&
                      row.paymentMethod !== 'customer_advance';

                    return (
                      <tr
                        key={row.id}
                        className={`hover:bg-slate-800/40 transition-colors ${
                          row.status !== 'active' ? 'opacity-65' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap text-slate-300">
                          {row.date || '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              row.partyKind === 'customer'
                                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                                : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                            }`}
                          >
                            {row.partyKind}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-white">
                          <button
                            type="button"
                            onClick={() => {
                              if (row.partyKind === 'customer') {
                                const c = state.customers.find((x) => x.id === row.partyId);
                                if (c) setHistoryModalState({ partyKind: 'customer', customer: c });
                              } else {
                                const s = state.suppliers.find((x) => x.id === row.partyId);
                                if (s) setHistoryModalState({ partyKind: 'supplier', supplier: s });
                              }
                            }}
                            className="hover:text-cyan-300 underline decoration-slate-600 underline-offset-2 text-left"
                          >
                            {row.partyName}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-200">
                          <span className={row.status !== 'active' ? 'line-through' : ''}>
                            {row.typeLabel}
                          </span>
                          {row.isReversal && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">
                              REV
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                              row.status === 'reversed'
                                ? 'bg-rose-500/20 text-rose-300'
                                : row.status === 'edited'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 uppercase text-slate-300">
                          {row.paymentMethod || '-'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-cyan-300">
                          {row.reference || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-white">
                          {formatBHD(row.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-300">
                          {formatBHD(row.balanceAfter)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 max-w-xs">
                          <div className="truncate" title={row.notes || ''}>
                            {row.notes || '-'}
                          </div>
                          {row.auditReason && (
                            <div className="text-[10px] text-amber-300">
                              Reason: {row.auditReason}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            {isEditable ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAdvanceModalState({
                                      partyKind: row.partyKind,
                                      editingTransaction: {
                                        partyKind: row.partyKind,
                                        tx: rawTx,
                                        mode: 'edit',
                                      },
                                    })
                                  }
                                  className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAdvanceModalState({
                                      partyKind: row.partyKind,
                                      editingTransaction: {
                                        partyKind: row.partyKind,
                                        tx: rawTx,
                                        mode: 'reverse',
                                      },
                                    })
                                  }
                                  className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" /> Reverse
                                </button>
                              </>
                            ) : (
                              <span className="text-[10px] text-slate-500 mr-1">Audited</span>
                            )}
                            {canDeleteAdvanceEntry && (
                              <button
                                type="button"
                                title="Permanently delete this advance entry"
                                onClick={() =>
                                  setDeletingAdvanceRow({
                                    id: row.id,
                                    partyKind: row.partyKind,
                                    partyName: row.partyName,
                                    typeLabel: row.typeLabel,
                                    amount: row.amount,
                                    date: row.date,
                                    reference: row.reference,
                                    status: row.status,
                                  })
                                }
                                className="px-2 py-1 rounded bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 border border-rose-500/30 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" /> Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =======================================================
          MODALS & DIALOGS
         ======================================================= */}
      {partyFormState && (
        <PartyFormModal
          mode={partyFormState.mode}
          editingCustomer={partyFormState.editingCustomer}
          editingSupplier={partyFormState.editingSupplier}
          onClose={() => setPartyFormState(null)}
          onSuccess={(msg, meta?: PartyFormSuccessMeta) => {
            if (meta) {
              setSelectedTab(meta.mode === 'customer' ? 'customers' : 'suppliers');
              setBalanceFilter('all_active');
              if (
                searchQuery.trim() &&
                !meta.partyName.toLowerCase().includes(searchQuery.trim().toLowerCase())
              ) {
                setSearchQuery('');
              }
              setHighlightedPartyId(meta.partyId);
            }
            notify(msg);
          }}
        />
      )}

      {advanceModalState && (
        <PartyAdvanceModal
          partyKind={advanceModalState.partyKind}
          initialCustomer={advanceModalState.initialCustomer}
          initialSupplier={advanceModalState.initialSupplier}
          editingTransaction={advanceModalState.editingTransaction}
          onClose={() => setAdvanceModalState(null)}
          onSuccess={(msg) => notify(msg)}
        />
      )}

      {historyModalState && (
        <PartyFullHistoryModal
          partyKind={historyModalState.partyKind}
          customer={historyModalState.customer}
          supplier={historyModalState.supplier}
          onClose={() => setHistoryModalState(null)}
          onWhatsAppShare={() => {
            if (historyModalState.partyKind === 'customer' && historyModalState.customer) {
              const latest =
                state.customers.find((c) => c.id === historyModalState.customer!.id) ||
                historyModalState.customer;
              triggerCustomerWhatsApp(latest);
            } else if (historyModalState.partyKind === 'supplier' && historyModalState.supplier) {
              const latest =
                state.suppliers.find((s) => s.id === historyModalState.supplier!.id) ||
                historyModalState.supplier;
              triggerSupplierWhatsApp(latest);
            }
          }}
          onEditAdvanceTx={(tx, mode) =>
            setAdvanceModalState({
              partyKind: historyModalState.partyKind,
              editingTransaction: {
                partyKind: historyModalState.partyKind,
                tx,
                mode,
              },
            })
          }
          onPartyActionComplete={(result) => notify(result.message, result.tone || 'info')}
        />
      )}

      {collectDueCustomer && (
        <CollectDueModal
          customer={collectDueCustomer}
          onClose={() => setCollectDueCustomer(null)}
          onSuccess={() => {
            notify(`Collected due payment for ${collectDueCustomer.name}.`);
            setCollectDueCustomer(null);
          }}
        />
      )}

      {payDueSupplier && (
        <SupplierPayDueModal
          supplier={payDueSupplier}
          onClose={() => setPayDueSupplier(null)}
          onSuccess={(msg) => notify(msg)}
        />
      )}

      {quickPhoneTarget && (
        <QuickPhoneModal
          partyKind={quickPhoneTarget.partyKind}
          partyName={
            quickPhoneTarget.partyKind === 'customer'
              ? quickPhoneTarget.customer?.name || 'Customer'
              : quickPhoneTarget.supplier?.companyName || quickPhoneTarget.supplier?.name || 'Supplier'
          }
          initialPhone={
            quickPhoneTarget.partyKind === 'customer'
              ? quickPhoneTarget.customer?.phone
              : quickPhoneTarget.supplier?.phone
          }
          onClose={() => setQuickPhoneTarget(null)}
          onSaveAndShare={handleSaveQuickPhoneAndShare}
        />
      )}

      {deleteConfirmTarget && cardDeleteEligibility && (() => {
        const canForceClearCustomer =
          deleteConfirmTarget.partyKind === 'customer' &&
          !cardDeleteEligibility.canDeletePermanently &&
          cardDeleteEligibility.counts.sales === 0 &&
          cardDeleteEligibility.counts.invoices === 0 &&
          cardDeleteEligibility.counts.repairs === 0 &&
          cardDeleteEligibility.counts.creditNotes === 0 &&
          cardDeleteEligibility.counts.cheques === 0 &&
          cardDeleteEligibility.dueBalance <= 0.0001;
        return (
          <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-slate-100 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    cardDeleteEligibility.canDeletePermanently || canForceClearCustomer
                      ? 'bg-rose-500/20 text-rose-400'
                      : 'bg-amber-500/20 text-amber-400'
                  }`}
                >
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {cardDeleteEligibility.canDeletePermanently
                      ? `Permanently Delete ${deleteConfirmTarget.partyKind === 'customer' ? 'Customer' : 'Supplier'}?`
                      : canForceClearCustomer
                      ? 'Archive or Permanently Delete Customer'
                      : 'Permanent Delete Blocked — Safe Archive'}
                  </h3>
                  {cardDeleteEligibility.canDeletePermanently ? (
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      <strong>{deleteConfirmTarget.name}</strong> has no transaction history (no invoices, purchases, payments, returns, or advances). It will be permanently deleted.
                    </p>
                  ) : (
                    <div className="text-xs text-slate-300 mt-1 space-y-1.5 leading-relaxed">
                      <p>
                        <strong>{deleteConfirmTarget.name}</strong> has leftover history/balances:
                      </p>
                      <ul className="list-disc pl-4 text-amber-300 space-y-0.5">
                        {cardDeleteEligibility.reasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                      <p className="text-slate-400">
                        {canForceClearCustomer
                          ? 'No invoices or repairs remain. You can safely Archive OR permanently delete the customer and clear their remaining advance/orphan payment entries.'
                          : 'Safely archiving keeps all old invoices, reports, and ledger entries intact.'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700"
                >
                  Cancel
                </button>
                {canForceClearCustomer && (
                  <button
                    type="button"
                    onClick={handleForceDeleteCustomer}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 cursor-pointer"
                  >
                    Delete Permanently &amp; Clear
                  </button>
                )}
                {(!cardDeleteEligibility.isArchived || cardDeleteEligibility.canDeletePermanently) && (
                  <button
                    type="button"
                    onClick={handleConfirmDeleteOrArchive}
                    className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      cardDeleteEligibility.canDeletePermanently
                        ? 'text-white bg-rose-600 hover:bg-rose-500'
                        : 'text-slate-950 bg-amber-400 hover:bg-amber-300'
                    }`}
                  >
                    {cardDeleteEligibility.canDeletePermanently
                      ? 'Delete Permanently'
                      : canForceClearCustomer
                      ? 'Archive Only'
                      : 'Archive / Deactivate'}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {deletingAdvanceRow && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-slate-100 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-rose-500/20 text-rose-400">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-white">
                  Permanently Delete Advance Entry?
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  You are about to permanently remove this{' '}
                  <strong className="text-white">{deletingAdvanceRow.typeLabel}</strong> entry for{' '}
                  <strong className="text-white">{deletingAdvanceRow.partyName}</strong>:
                </p>
                <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Amount:</span>
                    <span className="font-mono font-bold text-rose-300">
                      {formatBHD(deletingAdvanceRow.amount)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Date:</span>
                    <span className="font-mono text-slate-200">{deletingAdvanceRow.date || '-'}</span>
                  </div>
                  {deletingAdvanceRow.reference && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">Reference:</span>
                      <span className="font-mono text-cyan-300">{deletingAdvanceRow.reference}</span>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-amber-300/90 leading-relaxed">
                  This will permanently delete the record locally and in Firebase, remove any linked Cash/Bank voucher, and recalculate the party advance balance.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingAdvanceRow(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deletingAdvanceRow;
                  const res =
                    target.partyKind === 'customer'
                      ? storage.deleteCustomerAdvanceTransaction(target.id)
                      : storage.deleteSupplierAdvanceTransaction(target.id);
                  setDeletingAdvanceRow(null);
                  if (!res.success) {
                    notify(res.error || 'Failed to delete advance transaction.', 'error');
                  } else {
                    notify(
                      `Permanently deleted ${target.typeLabel} (${formatBHD(target.amount)}) for ${target.partyName}${
                        res.removedPaymentVoucher ? ` and linked voucher ${res.removedPaymentVoucher}` : ''
                      }.`,
                      'success'
                    );
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
