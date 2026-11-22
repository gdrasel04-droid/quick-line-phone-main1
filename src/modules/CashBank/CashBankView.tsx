import React, { useState, useMemo } from 'react';
import {
  Landmark,
  Banknote,
  Coins,
  Briefcase,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Filter,
  Calendar,
  Clock,
  Printer,
  ShieldCheck,
  ShieldAlert,
  Edit2,
  RefreshCw,
  X,
  ChevronDown,
  Info,
  CheckCircle2,
  FileSpreadsheet,
  Layers,
  TrendingUp,
  CreditCard,
  Building2,
  Receipt,
  UserCheck,
  Trash2,
  AlertTriangle,
  Check,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { CashBankTransaction, CashBankSource, CashBankDirection } from '../../types';

interface CashBankViewProps {
  onNavigateModule?: (moduleId: string) => void;
}

export const CashBankView: React.FC<CashBankViewProps> = ({ onNavigateModule }) => {
  const { storage, state, activeUser } = useStorage();

  const summary = useMemo(() => storage.getCashAndBankSummary(), [storage, state]);
  const allTransactions = useMemo(() => storage.getCashAndBankTransactions(), [storage, state]);
  const salesmen = storage.getSalesmen();

  // Filters
  const [sourceFilter, setSourceFilter] = useState<CashBankSource | 'all'>('all');
  const [directionFilter, setDirectionFilter] = useState<CashBankDirection | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [dateRange, setDateRange] = useState<'all' | 'today' | 'this_week' | 'this_month' | 'custom'>('all');
  const [customDate, setCustomDate] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Modals
  const [openingBalanceModalOpen, setOpeningBalanceModalOpen] = useState<boolean>(false);
  const [inputCashOpening, setInputCashOpening] = useState<string>(String(summary.cashOpeningBalance || '0'));
  const [inputBankOpening, setInputBankOpening] = useState<string>(String(summary.bankOpeningBalance || '0'));
  const [openingBalanceSuccess, setOpeningBalanceSuccess] = useState<string>('');
  const [openingBalanceError, setOpeningBalanceError] = useState<string>('');

  // Detail Modal
  const [selectedTx, setSelectedTx] = useState<CashBankTransaction | null>(null);

  // Admin-Only Edit Transaction State
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [txToEdit, setTxToEdit] = useState<CashBankTransaction | null>(null);
  const [editAmount, setEditAmount] = useState<string>('');
  const [editSource, setEditSource] = useState<CashBankSource>('cash');
  const [editMethod, setEditMethod] = useState<string>('cash');
  const [editDate, setEditDate] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editParty, setEditParty] = useState<string>('');
  const [editError, setEditError] = useState<string>('');

  // Admin-Only Delete Confirmation Modal State
  const [deleteModalOpen, setDeleteModalOpen] = useState<boolean>(false);
  const [txToDelete, setTxToDelete] = useState<CashBankTransaction | null>(null);
  const [deleteError, setDeleteError] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // User Notifications
  const [actionSuccessNotice, setActionSuccessNotice] = useState<string>('');
  const [permissionNotice, setPermissionNotice] = useState<string>('');

  const permissions = storage.getUserPermissions(activeUser);
  const canEditCashBank = permissions.isSuperAdmin || permissions.isAdmin || permissions.actions.edit;
  const canDeleteCashBank = permissions.isSuperAdmin || permissions.isAdmin || permissions.canDeleteRecords;
  const canEditOpeningBalances =
    permissions.isSuperAdmin ||
    permissions.isAdmin ||
    permissions.canManageSettings ||
    permissions.actions.edit;

  // Open Edit Modal
  const handleOpenEdit = (tx: CashBankTransaction, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!canEditCashBank) {
      setPermissionNotice('Access Denied: Your assigned role does not have permission to edit Cash & Bank transactions.');
      setTimeout(() => setPermissionNotice(''), 4000);
      return;
    }
    setTxToEdit(tx);
    setEditAmount(String(tx.amount));
    setEditSource(tx.source);
    setEditMethod(tx.paymentMethod);
    setEditDate(tx.date);
    setEditNotes(tx.notes || '');
    setEditParty(tx.partyName || '');
    setEditError('');
    setEditModalOpen(true);
  };

  // Save Edit Transaction
  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCashBank) {
      setEditError('Access Denied: Your assigned role does not have permission to edit Cash & Bank transactions.');
      return;
    }
    if (!txToEdit) return;

    const val = parseFloat(editAmount);
    if (isNaN(val) || val <= 0) {
      setEditError('Please enter a valid positive transaction amount in BHD.');
      return;
    }

    const res = storage.editCashBankTransaction(txToEdit.id, {
      amount: val,
      source: editSource,
      paymentMethod: editMethod,
      date: editDate,
      notes: editNotes,
      partyName: editParty,
    });

    if (res.success) {
      setActionSuccessNotice(res.message);
      setEditModalOpen(false);
      setTxToEdit(null);
      if (selectedTx?.id === txToEdit.id) {
        setSelectedTx(null);
      }
      setTimeout(() => setActionSuccessNotice(''), 4500);
    } else {
      setEditError(res.message || 'Failed to update transaction.');
    }
  };

  // Open Delete Confirmation Modal
  const handleOpenDelete = (tx: CashBankTransaction, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!canDeleteCashBank) {
      setPermissionNotice('Access Denied: Your assigned role does not have permission to delete Cash & Bank transactions.');
      setTimeout(() => setPermissionNotice(''), 4000);
      return;
    }
    setTxToDelete(tx);
    setDeleteError('');
    setDeleteModalOpen(true);
  };

  // Confirm Delete Transaction
  const handleConfirmDelete = () => {
    if (!canDeleteCashBank) {
      setDeleteError('Access Denied: Your assigned role does not have permission to delete Cash & Bank transactions.');
      return;
    }
    if (!txToDelete) return;

    setIsDeleting(true);
    const res = storage.deleteCashBankTransaction(txToDelete.id);
    setIsDeleting(false);

    if (res.success) {
      setActionSuccessNotice(res.message);
      setDeleteModalOpen(false);
      if (selectedTx?.id === txToDelete.id) {
        setSelectedTx(null);
      }
      setTxToDelete(null);
      setTimeout(() => setActionSuccessNotice(''), 5000);
    } else {
      setDeleteError(res.message || 'Failed to delete and reverse transaction.');
    }
  };

  // Open opening balance modal
  const handleOpenOpeningModal = () => {
    setInputCashOpening(String(summary.cashOpeningBalance || 0));
    setInputBankOpening(String(summary.bankOpeningBalance || 0));
    setOpeningBalanceError('');
    setOpeningBalanceSuccess('');
    setOpeningBalanceModalOpen(true);
  };

  // Save opening balances
  const handleSaveOpeningBalances = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditOpeningBalances) {
      setOpeningBalanceError('Access Denied: Your assigned role cannot modify Opening Balances.');
      return;
    }

    const cashVal = parseFloat(inputCashOpening);
    const bankVal = parseFloat(inputBankOpening);

    if (isNaN(cashVal) || cashVal < 0) {
      setOpeningBalanceError('Please enter a valid Cash Opening Balance.');
      return;
    }
    if (isNaN(bankVal) || bankVal < 0) {
      setOpeningBalanceError('Please enter a valid Bank Opening Balance.');
      return;
    }

    storage.setOpeningBalances(cashVal, bankVal, activeUser?.name || 'Administrator');
    setOpeningBalanceSuccess('Cash and Bank Opening Balances updated successfully!');
    setTimeout(() => {
      setOpeningBalanceModalOpen(false);
      setOpeningBalanceSuccess('');
    }, 1200);
  };

  // Filtered transactions
  const filteredTransactions = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const now = new Date();

    return allTransactions.filter((tx) => {
      // Source filter
      if (sourceFilter !== 'all' && tx.source !== sourceFilter) return false;

      // Direction filter
      if (directionFilter !== 'all' && tx.direction !== directionFilter) return false;

      // Type filter
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;

      // Date filter
      if (dateRange === 'today') {
        if (tx.date !== todayStr) return false;
      } else if (dateRange === 'this_week') {
        const txDate = new Date(tx.date);
        const diffDays = (now.getTime() - txDate.getTime()) / (1000 * 3600 * 24);
        if (diffDays > 7 || diffDays < 0) return false;
      } else if (dateRange === 'this_month') {
        const currentMonth = todayStr.slice(0, 7);
        if (!tx.date.startsWith(currentMonth)) return false;
      } else if (dateRange === 'custom') {
        if (customDate && tx.date !== customDate) return false;
      }

      // Search term
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesRef = tx.reference?.toLowerCase().includes(q);
        const matchesParty = tx.partyName?.toLowerCase().includes(q);
        const matchesNotes = tx.notes?.toLowerCase().includes(q);
        const matchesType = tx.typeLabel?.toLowerCase().includes(q);
        const matchesMethod = tx.paymentMethod?.toLowerCase().includes(q);
        const matchesAmount = tx.amount.toFixed(3).includes(q);
        if (!matchesRef && !matchesParty && !matchesNotes && !matchesType && !matchesMethod && !matchesAmount) {
          return false;
        }
      }

      return true;
    });
  }, [allTransactions, sourceFilter, directionFilter, typeFilter, dateRange, customDate, searchTerm]);

  // Printable Report Trigger
  const handlePrintLedger = () => {
    window.print();
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Dynamic Feedback Banners */}
      {actionSuccessNotice && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-semibold flex items-center justify-between shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{actionSuccessNotice}</span>
          </div>
          <button
            onClick={() => setActionSuccessNotice('')}
            className="text-emerald-600 hover:text-emerald-800 p-1 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {permissionNotice && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 font-semibold flex items-center justify-between shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
            <span>{permissionNotice}</span>
          </div>
          <button
            onClick={() => setPermissionNotice('')}
            className="text-amber-600 hover:text-amber-800 p-1 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Bar */}
      <div className="bg-white rounded-xl shadow-xs border border-gray-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-lg border border-emerald-100">
              <Landmark className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900 tracking-tight flex items-center gap-2">
                Cash & Bank Management
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  Live Liquidity
                </span>
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Real-time tracking of Main Shop Cash Drawer, Corporate Bank Accounts & Salesman Transit Balances
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleOpenOpeningModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition shadow-xs"
            title={canEditOpeningBalances ? 'Configure Cash & Bank Opening Balances' : 'Edit permission required'}
          >
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Set Opening Balances</span>
          </button>

          <button
            onClick={handlePrintLedger}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition shadow-xs"
          >
            <Printer className="w-4 h-4 text-gray-500" />
            <span>Print Ledger</span>
          </button>
        </div>
      </div>

      {/* Primary Liquidity KPI Cards (Requirement 2) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Main Shop Cash Balance */}
        <div className="bg-white rounded-xl p-5 border border-emerald-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                Main Shop Cash
              </span>
              <div className="text-2xl font-black text-gray-900 mt-2 tracking-tight">
                {formatBHD(summary.mainShopCashBalance)}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">Physical Counter Till Balance</div>
            </div>
            <div className="p-3 bg-emerald-100/70 text-emerald-700 rounded-xl">
              <Banknote className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 text-xs space-y-1">
            <div className="flex justify-between text-gray-600">
              <span className="flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" /> Cash Inflows:
              </span>
              <span className="font-semibold text-emerald-600">+{formatBHD(summary.totalCashIn)}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span className="flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" /> Cash Outflows:
              </span>
              <span className="font-semibold text-rose-500">-{formatBHD(summary.totalCashOut)}</span>
            </div>
            {summary.cashOpeningBalance > 0 && (
              <div className="flex justify-between text-gray-400 text-[11px] pt-0.5">
                <span>Opening Float:</span>
                <span>{formatBHD(summary.cashOpeningBalance)}</span>
              </div>
            )}
          </div>
        </div>

        {/* 2. Bank Balance */}
        <div className="bg-white rounded-xl p-5 border border-blue-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                Bank & BenefitPay
              </span>
              <div className="text-2xl font-black text-gray-900 mt-2 tracking-tight">
                {formatBHD(summary.bankBalance)}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">Card POS & Bank Accounts</div>
            </div>
            <div className="p-3 bg-blue-100/70 text-blue-700 rounded-xl">
              <Building2 className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 text-xs space-y-1">
            <div className="flex justify-between text-gray-600">
              <span className="flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600" /> Bank Inflows:
              </span>
              <span className="font-semibold text-blue-600">+{formatBHD(summary.totalBankIn)}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span className="flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" /> Bank Outflows:
              </span>
              <span className="font-semibold text-rose-500">-{formatBHD(summary.totalBankOut)}</span>
            </div>
            {summary.bankOpeningBalance > 0 && (
              <div className="flex justify-between text-gray-400 text-[11px] pt-0.5">
                <span>Opening Bank:</span>
                <span>{formatBHD(summary.bankOpeningBalance)}</span>
              </div>
            )}
          </div>
        </div>

        {/* 3. Salesman Hand Cash Total */}
        <div className="bg-white rounded-xl p-5 border border-amber-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-medium text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-100">
                Salesman Hand Cash
              </span>
              <div className="text-2xl font-black text-gray-900 mt-2 tracking-tight">
                {formatBHD(summary.salesmanHandCashTotal)}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">Field Agents Cash in Transit</div>
            </div>
            <div className="p-3 bg-amber-100/70 text-amber-700 rounded-xl">
              <Briefcase className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 text-xs space-y-1">
            <div className="flex justify-between text-gray-600">
              <span>Active Field Salesmen:</span>
              <span className="font-semibold text-gray-800">{salesmen.length} Agents</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Total Handovers to Till:</span>
              <span className="font-semibold text-emerald-600">{formatBHD(summary.salesmanHandoversIn)}</span>
            </div>
            {onNavigateModule && (
              <button
                onClick={() => onNavigateModule('salesmen')}
                className="text-amber-700 font-semibold hover:underline text-[11px] inline-flex items-center gap-1 pt-0.5"
              >
                View Salesmen Ledger &rarr;
              </button>
            )}
          </div>
        </div>

        {/* 4. Total Cash Available */}
        <div className="bg-gradient-to-br from-gray-900 to-gray-800 rounded-xl p-5 text-white shadow-md relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-medium text-emerald-300 bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-800">
                Total Available Liquidity
              </span>
              <div className="text-2xl font-black text-white mt-2 tracking-tight">
                {formatBHD(summary.totalCashAvailable)}
              </div>
              <div className="text-xs text-gray-300 mt-0.5">Till + Bank + Field Hand Cash</div>
            </div>
            <div className="p-3 bg-white/10 text-emerald-400 rounded-xl backdrop-blur-xs">
              <Wallet className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 text-xs space-y-1 text-gray-300">
            <div className="flex justify-between">
              <span>Shop Till Cash:</span>
              <span className="font-semibold text-white">{formatBHD(summary.mainShopCashBalance)}</span>
            </div>
            <div className="flex justify-between">
              <span>Bank Balance:</span>
              <span className="font-semibold text-white">{formatBHD(summary.bankBalance)}</span>
            </div>
            <div className="flex justify-between">
              <span>Field Hand Cash:</span>
              <span className="font-semibold text-white">{formatBHD(summary.salesmanHandCashTotal)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Real-time Category Breakdown Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Main Shop Cash Flow Summary */}
        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-xs">
          <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Banknote className="w-4 h-4 text-emerald-600" />
              Main Shop Cash Inflows & Outflows
            </span>
            <span className="font-mono text-emerald-600 font-bold">{formatBHD(summary.mainShopCashBalance)}</span>
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-emerald-50/50 p-2.5 rounded-lg border border-emerald-100 space-y-1">
              <span className="font-semibold text-emerald-800 block text-[11px]">CASH INFLOWS</span>
              <div className="flex justify-between text-gray-600">
                <span>Cash Sales:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.cashSalesIn)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Due Collections:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.customerDueCashIn)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Salesman Handovers:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.salesmanHandoversIn)}</span>
              </div>
              {summary.repairCashIn > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Repair Cash:</span>
                  <span className="font-medium text-gray-900">{formatBHD(summary.repairCashIn)}</span>
                </div>
              )}
            </div>

            <div className="bg-rose-50/50 p-2.5 rounded-lg border border-rose-100 space-y-1">
              <span className="font-semibold text-rose-800 block text-[11px]">CASH OUTFLOWS</span>
              <div className="flex justify-between text-gray-600">
                <span>Cash Purchases:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.cashPurchasesOut)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Cash Expenses:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.cashExpensesOut)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Supplier Payments:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.supplierDueCashOut)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bank & BenefitPay Flow Summary */}
        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-xs">
          <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-blue-600" />
              Bank & BenefitPay Inflows & Outflows
            </span>
            <span className="font-mono text-blue-600 font-bold">{formatBHD(summary.bankBalance)}</span>
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-blue-50/50 p-2.5 rounded-lg border border-blue-100 space-y-1">
              <span className="font-semibold text-blue-800 block text-[11px]">BANK INFLOWS</span>
              <div className="flex justify-between text-gray-600">
                <span>Card & Benefit Sales:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.bankSalesIn)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Due Collections:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.customerDueBankIn)}</span>
              </div>
              {summary.repairBankIn > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Repair Bank:</span>
                  <span className="font-medium text-gray-900">{formatBHD(summary.repairBankIn)}</span>
                </div>
              )}
            </div>

            <div className="bg-rose-50/50 p-2.5 rounded-lg border border-rose-100 space-y-1">
              <span className="font-semibold text-rose-800 block text-[11px]">BANK OUTFLOWS</span>
              <div className="flex justify-between text-gray-600">
                <span>Bank Purchases:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.bankPurchasesOut)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Bank Expenses:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.bankExpensesOut)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Supplier Wire Payments:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.supplierDueBankOut)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Source Tabs */}
          <div className="inline-flex p-1 bg-gray-100 rounded-lg text-xs font-semibold">
            <button
              onClick={() => setSourceFilter('all')}
              className={`px-3 py-1.5 rounded-md transition ${
                sourceFilter === 'all' ? 'bg-white text-gray-900 shadow-xs font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              All Funds ({allTransactions.length})
            </button>
            <button
              onClick={() => setSourceFilter('cash')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1 ${
                sourceFilter === 'cash' ? 'bg-white text-emerald-700 shadow-xs font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              Main Shop Cash
            </button>
            <button
              onClick={() => setSourceFilter('bank')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1 ${
                sourceFilter === 'bank' ? 'bg-white text-blue-700 shadow-xs font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Bank & BenefitPay
            </button>
          </div>

          {/* Direction Tabs */}
          <div className="inline-flex p-1 bg-gray-100 rounded-lg text-xs font-semibold">
            <button
              onClick={() => setDirectionFilter('all')}
              className={`px-3 py-1.5 rounded-md transition ${
                directionFilter === 'all' ? 'bg-white text-gray-900 shadow-xs font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              All Movements
            </button>
            <button
              onClick={() => setDirectionFilter('in')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1 ${
                directionFilter === 'in' ? 'bg-emerald-600 text-white shadow-xs font-bold' : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              Inflows (IN)
            </button>
            <button
              onClick={() => setDirectionFilter('out')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1 ${
                directionFilter === 'out' ? 'bg-rose-600 text-white shadow-xs font-bold' : 'text-rose-700 hover:bg-rose-50'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Outflows (OUT)
            </button>
          </div>
        </div>

        {/* Secondary Filters Bar */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-gray-100">
          {/* Search box */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search reference, invoice, party, or notes..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-200 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-gray-50 focus:bg-white"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="text-xs rounded-lg border border-gray-200 py-1.5 px-3 bg-white text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
          >
            <option value="all">All Transaction Types</option>
            <option value="cash_sale">Cash Sales (POS)</option>
            <option value="bank_sale">Bank / BenefitPay Sales</option>
            <option value="customer_due_collection">Customer Due Collections</option>
            <option value="salesman_handover">Salesman Handovers</option>
            <option value="cash_purchase">Cash Purchases</option>
            <option value="bank_purchase">Bank Purchases</option>
            <option value="cash_expense">Cash Expenses</option>
            <option value="bank_expense">Bank Expenses</option>
            <option value="supplier_due_payment">Supplier Due Payments</option>
            <option value="repair_payment">Repair Payments</option>
            <option value="opening_balance">Opening Balances</option>
          </select>

          {/* Date Filter */}
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as any)}
            className="text-xs rounded-lg border border-gray-200 py-1.5 px-3 bg-white text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="this_week">Past 7 Days</option>
            <option value="this_month">This Month</option>
            <option value="custom">Specific Date</option>
          </select>

          {dateRange === 'custom' && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="text-xs rounded-lg border border-gray-200 py-1.5 px-3 bg-white text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
          )}

          {(searchTerm || sourceFilter !== 'all' || directionFilter !== 'all' || typeFilter !== 'all' || dateRange !== 'all') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setSourceFilter('all');
                setDirectionFilter('all');
                setTypeFilter('all');
                setDateRange('all');
                setCustomDate('');
              }}
              className="text-xs text-gray-500 hover:text-gray-800 font-medium px-2 py-1 underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Transaction History Log (Requirement 9) */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-gray-900">Transaction History Log</h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">
              {filteredTransactions.length} records
            </span>
          </div>
          <span className="text-xs text-gray-500">Sorted by Date & Time (Latest First)</span>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center mx-auto mb-3">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-gray-800">No Transactions Found</h3>
            <p className="text-xs text-gray-500 max-w-sm mx-auto mt-1">
              There are no cash or bank transactions matching your current search criteria and filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Source</th>
                  <th className="py-3 px-3">Reference</th>
                  <th className="py-3 px-3">Party</th>
                  <th className="py-3 px-3">Payment Method</th>
                  <th className="py-3 px-4 text-right">Amount (BHD)</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredTransactions.map((tx) => {
                  const isIn = tx.direction === 'in';
                  const isCash = tx.source === 'cash';

                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedTx(tx)}
                      className="hover:bg-gray-50/80 cursor-pointer transition group"
                    >
                      {/* Date & Time */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-gray-900">{tx.date}</div>
                        <div className="text-[11px] text-gray-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {tx.time}
                        </div>
                      </td>

                      {/* Type */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold">
                          {isIn ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-100 font-medium">
                              <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
                              {tx.typeLabel}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-100 font-medium">
                              <ArrowUpRight className="w-3 h-3 text-rose-600" />
                              {tx.typeLabel}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Source */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        {isCash ? (
                          <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50/70 border border-emerald-200/60 px-2 py-0.5 rounded text-[11px] font-medium">
                            <Banknote className="w-3 h-3" />
                            Main Shop Cash
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-blue-800 bg-blue-50/70 border border-blue-200/60 px-2 py-0.5 rounded text-[11px] font-medium">
                            <Building2 className="w-3 h-3" />
                            Bank Account
                          </span>
                        )}
                      </td>

                      {/* Reference */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="font-mono font-semibold text-gray-800 bg-gray-100 px-1.5 py-0.5 rounded text-[11px]">
                          {tx.reference || '—'}
                        </span>
                      </td>

                      {/* Party */}
                      <td className="py-3 px-3 whitespace-nowrap text-gray-700">
                        <div className="font-medium text-gray-900 truncate max-w-[150px]" title={tx.partyName}>
                          {tx.partyName || '—'}
                        </div>
                      </td>

                      {/* Payment Method */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="capitalize text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded text-[11px]">
                          {tx.paymentMethod.replace('_', ' ')}
                        </span>
                      </td>

                      {/* Amount */}
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div
                          className={`font-mono text-xs font-bold ${
                            isIn ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isIn ? `+${formatBHD(tx.amount)}` : `-${formatBHD(tx.amount)}`}
                        </div>
                      </td>

                      {/* Notes */}
                      <td className="py-3 px-4 text-gray-500 max-w-[200px] truncate" title={tx.notes}>
                        {tx.notes || '—'}
                      </td>

                      {/* Admin-only Actions (Requirement 1 & 2) */}
                      <td
                        className="py-3 px-4 whitespace-nowrap text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => handleOpenEdit(tx, e)}
                            title={canEditCashBank ? 'Edit transaction details & balances' : 'Edit permission required'}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                              canEditCashBank
                                ? 'bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-900 border border-blue-200/80 shadow-2xs'
                                : 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed opacity-60'
                            }`}
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleOpenDelete(tx, e)}
                            title={canDeleteCashBank ? 'Delete & reverse transaction' : 'Delete permission required'}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                              canDeleteCashBank
                                ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-900 border border-rose-200/80 shadow-2xs'
                                : 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed opacity-60'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Opening Balance Modal (Requirement 10) */}
      {openingBalanceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative animate-in fade-in zoom-in duration-150">
            <button
              onClick={() => setOpeningBalanceModalOpen(false)}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-100">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Set Opening Balances</h3>
                <p className="text-xs text-gray-500">Admin-authorized starting float for Cash & Bank</p>
              </div>
            </div>

            {!canEditOpeningBalances && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Permission Required: Your assigned role does not allow setting or altering Opening Balances.
                </span>
              </div>
            )}

            {openingBalanceError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {openingBalanceError}
              </div>
            )}

            {openingBalanceSuccess && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {openingBalanceSuccess}
              </div>
            )}

            <form onSubmit={handleSaveOpeningBalances} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Main Shop Cash Opening Float (BHD)
                </label>
                <div className="relative">
                  <Banknote className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    disabled={!canEditOpeningBalances}
                    value={inputCashOpening}
                    onChange={(e) => setInputCashOpening(e.target.value)}
                    placeholder="0.000"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 font-mono font-bold text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-1">Starting cash float in counter drawer.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Bank Opening Balance (BHD)
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    disabled={!canEditOpeningBalances}
                    value={inputBankOpening}
                    onChange={(e) => setInputBankOpening(e.target.value)}
                    placeholder="0.000"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 font-mono font-bold text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-1">Starting balance in corporate bank statement.</p>
              </div>

              <div className="p-3 bg-gray-50 rounded-lg text-[11px] text-gray-600 border border-gray-200">
                <div className="flex justify-between">
                  <span>Authorized By:</span>
                  <span className="font-semibold text-gray-900">{activeUser?.name || 'Admin'} ({activeUser?.role || 'admin'})</span>
                </div>
                <div className="flex justify-between mt-1">
                  <span>Current Date:</span>
                  <span>{new Date().toISOString().slice(0, 10)}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpeningBalanceModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canEditOpeningBalances}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Save Opening Balances
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transaction Detail Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative animate-in fade-in zoom-in duration-150">
            <button
              onClick={() => setSelectedTx(null)}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div
                className={`p-2.5 rounded-xl border ${
                  selectedTx.direction === 'in'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                    : 'bg-rose-50 text-rose-700 border-rose-100'
                }`}
              >
                {selectedTx.direction === 'in' ? (
                  <ArrowDownLeft className="w-6 h-6" />
                ) : (
                  <ArrowUpRight className="w-6 h-6" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">{selectedTx.typeLabel}</h3>
                <p className="text-xs text-gray-500">
                  {selectedTx.source === 'cash' ? 'Main Shop Cash Drawer' : 'Corporate Bank Account'}
                </p>
              </div>
            </div>

            <div className="p-4 bg-gray-50 rounded-xl mb-4 border border-gray-100 text-center">
              <span className="text-xs text-gray-500 uppercase font-semibold">Transaction Amount</span>
              <div
                className={`text-2xl font-black font-mono mt-1 ${
                  selectedTx.direction === 'in' ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {selectedTx.direction === 'in' ? `+${formatBHD(selectedTx.amount)}` : `-${formatBHD(selectedTx.amount)}`}
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-gray-700 divide-y divide-gray-100">
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Date & Time:</span>
                <span className="font-semibold text-gray-900">
                  {selectedTx.date} {selectedTx.time}
                </span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Reference:</span>
                <span className="font-mono font-semibold text-gray-900">{selectedTx.reference || '—'}</span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Associated Party:</span>
                <span className="font-semibold text-gray-900">{selectedTx.partyName || '—'}</span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Payment Method:</span>
                <span className="capitalize font-semibold text-gray-900">
                  {selectedTx.paymentMethod.replace('_', ' ')}
                </span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Originating Module:</span>
                <span className="capitalize font-semibold text-gray-900">{selectedTx.sourceModule}</span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Notes & Details:</span>
                <span className="font-medium text-gray-800 text-right max-w-[220px]">
                  {selectedTx.notes || '—'}
                </span>
              </div>
            </div>

            <div className="mt-6 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const tx = selectedTx;
                    setSelectedTx(null);
                    handleOpenEdit(tx);
                  }}
                  disabled={!canEditCashBank}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition ${
                    canEditCashBank
                      ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-2xs'
                      : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  }`}
                  title={canEditCashBank ? 'Edit transaction' : 'Edit permission required'}
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Transaction</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tx = selectedTx;
                    setSelectedTx(null);
                    handleOpenDelete(tx);
                  }}
                  disabled={!canDeleteCashBank}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition ${
                    canDeleteCashBank
                      ? 'bg-rose-600 text-white hover:bg-rose-700 shadow-2xs'
                      : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  }`}
                  title={canDeleteCashBank ? 'Delete transaction' : 'Delete permission required'}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Transaction</span>
                </button>
              </div>

              <button
                onClick={() => setSelectedTx(null)}
                className="px-4 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Delete Confirmation Modal (Requirement 4, 5, 6, 7, 8, 9) */}
      {deleteModalOpen && txToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 relative">
            <button
              onClick={() => {
                setDeleteModalOpen(false);
                setTxToDelete(null);
              }}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Modal Header */}
            <div className="flex items-start gap-3.5 mb-4">
              <div className="p-3 bg-rose-100 text-rose-700 rounded-xl border border-rose-200 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Confirm Transaction Deletion</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Admin authorization required. This action will reverse all linked ledger balances.
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {deleteError}
              </div>
            )}

            {/* Transaction Overview Card */}
            <div className="bg-gray-50 rounded-xl p-4 mb-4 border border-gray-200 space-y-2 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-gray-200">
                <span className="text-gray-500">Transaction:</span>
                <span className="font-bold text-gray-900">{txToDelete.typeLabel}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Amount to Reverse:</span>
                <span className="font-mono font-black text-rose-600 text-sm">
                  {formatBHD(txToDelete.amount)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Target Account:</span>
                <span className="font-semibold text-gray-900">
                  {txToDelete.source === 'cash' ? 'Main Shop Cash Drawer' : 'Corporate Bank Account'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Reference:</span>
                <span className="font-mono text-gray-800">{txToDelete.reference || '—'}</span>
              </div>
              {txToDelete.partyName && (
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Associated Party:</span>
                  <span className="font-medium text-gray-800">{txToDelete.partyName}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Date & Time:</span>
                <span className="text-gray-700">{txToDelete.date} {txToDelete.time}</span>
              </div>
            </div>

            {/* Specific Reversal Consequence Notice */}
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl mb-5 text-xs text-amber-900 space-y-1">
              <span className="font-bold flex items-center gap-1.5 text-amber-800">
                <Info className="w-4 h-4 shrink-0 text-amber-600" />
                Ledger Impact & Reversal Breakdown:
              </span>
              <p className="text-[11px] leading-relaxed text-amber-800">
                {txToDelete.sourceModule === 'sales' || txToDelete.type === 'cash_sale' || txToDelete.type === 'bank_sale' ? (
                  <>
                    <strong>Invoice Payment Reversal:</strong> Reversing this will reduce the Paid Amount by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span>, increase Customer Due by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span>, and decrease{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'} balance. Original Sale revenue, items, and profit will remain intact and unchanged.
                  </>
                ) : txToDelete.type === 'customer_due_collection' ? (
                  <>
                    <strong>Customer Due Collection Reversal:</strong> Reversing this will reduce{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'} by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span> and reinstate{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span> onto the Customer Due balance.
                  </>
                ) : txToDelete.type === 'salesman_handover' ? (
                  <>
                    <strong>Salesman Handover Reversal:</strong> Main Shop Cash will decrease by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span> and the Salesman's Hand Cash in transit will increase by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span>. Sales and profit will not change.
                  </>
                ) : txToDelete.sourceModule === 'expenses' || txToDelete.type === 'cash_expense' || txToDelete.type === 'bank_expense' ? (
                  <>
                    <strong>Expense Reversal:</strong> Deleting this expense will restore{' '}
                    <span className="font-mono font-bold">+{formatBHD(txToDelete.amount)}</span> to{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'}. Net Profit will automatically recalculate.
                  </>
                ) : txToDelete.sourceModule === 'purchases' || txToDelete.type === 'cash_purchase' || txToDelete.type === 'bank_purchase' ? (
                  <>
                    <strong>Purchase Payment Reversal:</strong> Deleting this payment will restore{' '}
                    <span className="font-mono font-bold">+{formatBHD(txToDelete.amount)}</span> to{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'} and increase Supplier Due balance.
                  </>
                ) : txToDelete.type === 'supplier_due_payment' ? (
                  <>
                    <strong>Supplier Payment Reversal:</strong> Deleting this payment will restore{' '}
                    <span className="font-mono font-bold">+{formatBHD(txToDelete.amount)}</span> to{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'} and reinstate Supplier Due.
                  </>
                ) : txToDelete.type === 'opening_balance' ? (
                  <>
                    <strong>Opening Balance Reset:</strong> Deleting this entry will reset the starting{' '}
                    {txToDelete.source === 'cash' ? 'Cash float' : 'Bank balance'} to 0.000 BHD.
                  </>
                ) : (
                  <>
                    Deleting this entry will reverse{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span> from{' '}
                    {txToDelete.source === 'cash' ? 'Main Cash' : 'Bank'} balance.
                  </>
                )}
              </p>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => {
                  setDeleteModalOpen(false);
                  setTxToDelete(null);
                }}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting || !canDeleteCashBank}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs transition disabled:opacity-50 flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isDeleting ? 'Reversing...' : 'Confirm Delete & Reverse'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Edit Transaction Modal (Requirement 1, 2, 3) */}
      {editModalOpen && txToEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative">
            <button
              onClick={() => {
                setEditModalOpen(false);
                setTxToEdit(null);
              }}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Modal Header */}
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 bg-blue-50 text-blue-700 rounded-xl border border-blue-100">
                <Edit2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Edit Transaction</h3>
                <p className="text-xs text-gray-500">
                  {txToEdit.typeLabel} ({txToEdit.reference || 'No ref'})
                </p>
              </div>
            </div>

            {editError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              {/* Amount */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Transaction Amount (BHD) *
                </label>
                <div className="relative">
                  <Coins className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 font-mono font-bold text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Original amount: <span className="font-mono">{formatBHD(txToEdit.amount)}</span>. Modifying will update balances automatically.
                </p>
              </div>

              {/* Source Account */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Destination / Source Account
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditSource('cash');
                      if (editMethod !== 'cash') setEditMethod('cash');
                    }}
                    className={`py-2 px-3 rounded-lg border text-left flex items-center gap-2 transition ${
                      editSource === 'cash'
                        ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900 font-bold'
                        : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <Banknote className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Main Shop Cash</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditSource('bank');
                      if (editMethod === 'cash') setEditMethod('benefit_pay');
                    }}
                    className={`py-2 px-3 rounded-lg border text-left flex items-center gap-2 transition ${
                      editSource === 'bank'
                        ? 'border-blue-500 bg-blue-50/70 text-blue-900 font-bold'
                        : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Bank Account</span>
                  </button>
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Payment Method
                </label>
                <select
                  value={editMethod}
                  onChange={(e) => {
                    const m = e.target.value;
                    setEditMethod(m);
                    if (m === 'cash') setEditSource('cash');
                    else setEditSource('bank');
                  }}
                  className="w-full py-2 px-3 rounded-lg border border-gray-300 bg-white text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="cash">Cash (Main Shop Drawer)</option>
                  <option value="benefit_pay">BenefitPay (Bank Account)</option>
                  <option value="card">Card POS (Bank Settlement)</option>
                  <option value="bank_transfer">Bank Wire / Transfer</option>
                </select>
              </div>

              {/* Date */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Transaction Date
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Notes & Details
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Additional transaction context..."
                  className="w-full p-2.5 rounded-lg border border-gray-300 text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-xs"
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    setEditModalOpen(false);
                    setTxToEdit(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canEditCashBank}
                  className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
