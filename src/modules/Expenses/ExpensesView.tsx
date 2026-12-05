import React, { useState, useMemo } from 'react';
import {
  DollarSign,
  Plus,
  Search,
  Calendar,
  CreditCard,
  Banknote,
  Receipt,
  Tag,
  Trash2,
  Edit2,
  PieChart,
  Printer,
  FileSpreadsheet,
  Download,
} from 'lucide-react';
import { ExpenseItem, ExpenseCategory, PaymentMethod } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { formatDateTime12h } from '../../utils/dateUtils';
import { downloadReportPdf, exportReportToExcel } from '../../utils/universalReportExporter';
import { PrintExpenseVoucherModal, categoryDisplayNames } from './components/PrintExpenseVoucherModal';
import { PrintExpenseStatementModal } from './components/PrintExpenseStatementModal';
import { ConfirmDeleteModal } from '../../components/common/ConfirmDeleteModal';
import { PortalActionMenu } from '../../components/common/PortalActionMenu';

export type PeriodFilter = 'all' | 'today' | 'this_week' | 'this_month' | 'custom';

export const ExpensesView: React.FC = () => {
  const { state, storage, activeUser } = useStorage();
  const permissions = storage.getUserPermissions(activeUser);
  const canCreateExpense =
    permissions.isSuperAdmin || permissions.isAdmin || permissions.actions.create;
  const canEditExpense =
    permissions.isSuperAdmin || permissions.isAdmin || permissions.actions.edit;
  const canDeleteExpense =
    permissions.isSuperAdmin || permissions.isAdmin || permissions.canDeleteRecords;

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);

  // Form (Add)
  const [category, setCategory] = useState<ExpenseCategory>('utilities');
  const [title, setTitle] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('benefit_pay');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [vatApplicable, setVatApplicable] = useState(false);
  const [vatRate, setVatRate] = useState('10');
  const [vatAmount, setVatAmount] = useState('');
  const [isRecoverableVat, setIsRecoverableVat] = useState(true);
  const [supplierTrn, setSupplierTrn] = useState('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Form (Edit)
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [editCategory, setEditCategory] = useState<ExpenseCategory>('utilities');
  const [editTitle, setEditTitle] = useState('');
  const [editPaidTo, setEditPaidTo] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState<PaymentMethod>('benefit_pay');
  const [editReceiptNumber, setEditReceiptNumber] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editVatApplicable, setEditVatApplicable] = useState(false);
  const [editVatRate, setEditVatRate] = useState('10');
  const [editVatAmount, setEditVatAmount] = useState('');
  const [editIsRecoverableVat, setEditIsRecoverableVat] = useState(true);
  const [editSupplierTrn, setEditSupplierTrn] = useState('');

  // Print & Delete Modals
  const [voucherExpense, setVoucherExpense] = useState<ExpenseItem | null>(null);
  const [printStatementOpen, setPrintStatementOpen] = useState(false);
  const [expenseToDelete, setExpenseToDelete] = useState<ExpenseItem | null>(null);
  const [isDeletingExpense, setIsDeletingExpense] = useState(false);
  const deletingExpenseRef = React.useRef(false);

  const handleConfirmDeleteExpense = () => {
    if (!canDeleteExpense) return;
    if (!expenseToDelete || isDeletingExpense || deletingExpenseRef.current) return;
    deletingExpenseRef.current = true;
    setIsDeletingExpense(true);
    try {
      storage.deleteExpense(expenseToDelete.id);
      setExpenseToDelete(null);
    } finally {
      deletingExpenseRef.current = false;
      setIsDeletingExpense(false);
    }
  };

  const filteredExpenses = useMemo(() => {
    const now = new Date();
    const formatLocalDate = (d: Date): string => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const todayStr = formatLocalDate(now);
    const thisMonthStr = todayStr.slice(0, 7);

    // Week calculation: Start of week (Sunday) to end of week (Saturday)
    const startOfWeekDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const startOfWeekStr = formatLocalDate(startOfWeekDate);
    const endOfWeekDate = new Date(startOfWeekDate.getFullYear(), startOfWeekDate.getMonth(), startOfWeekDate.getDate() + 6);
    const endOfWeekStr = formatLocalDate(endOfWeekDate);

    return state.expenses.filter((exp) => {
      // 1. Category Filter
      const matchCat = categoryFilter === 'all' || exp.category === categoryFilter;

      // 2. Search Filter
      const query = searchTerm.toLowerCase();
      const matchSearch =
        !query ||
        exp.title.toLowerCase().includes(query) ||
        (exp.paidTo && exp.paidTo.toLowerCase().includes(query)) ||
        (exp.receiptNumber && exp.receiptNumber.toLowerCase().includes(query)) ||
        (exp.notes && exp.notes.toLowerCase().includes(query));

      // 3. Date & Period Filter
      let matchDate = true;
      const expDate = (exp.date || '').split('T')[0].split(' ')[0];

      if (periodFilter === 'today') {
        matchDate = expDate === todayStr;
      } else if (periodFilter === 'this_week') {
        matchDate = expDate >= startOfWeekStr && expDate <= endOfWeekStr;
      } else if (periodFilter === 'this_month') {
        matchDate = expDate.startsWith(thisMonthStr);
      } else if (periodFilter === 'custom') {
        if (customStartDate && expDate < customStartDate) {
          matchDate = false;
        }
        if (customEndDate && expDate > customEndDate) {
          matchDate = false;
        }
      }

      return matchCat && matchSearch && matchDate;
    });
  }, [state.expenses, categoryFilter, searchTerm, periodFilter, customStartDate, customEndDate]);

  const totalExpenseSum = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);

  // Dynamic labels for statement printout
  const periodLabel = useMemo(() => {
    const now = new Date();
    const formatLocalDate = (d: Date): string => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };
    const todayStr = formatLocalDate(now);
    const thisMonthStr = todayStr.slice(0, 7);
    const startOfWeekDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const startOfWeekStr = formatLocalDate(startOfWeekDate);
    const endOfWeekDate = new Date(startOfWeekDate.getFullYear(), startOfWeekDate.getMonth(), startOfWeekDate.getDate() + 6);
    const endOfWeekStr = formatLocalDate(endOfWeekDate);

    if (periodFilter === 'today') return `Today (${todayStr})`;
    if (periodFilter === 'this_week') return `This Week (${startOfWeekStr} to ${endOfWeekStr})`;
    if (periodFilter === 'this_month') return `This Month (${thisMonthStr})`;
    if (periodFilter === 'custom') {
      if (customStartDate && customEndDate) return `${customStartDate} to ${customEndDate}`;
      if (customStartDate) return `From ${customStartDate}`;
      if (customEndDate) return `Up to ${customEndDate}`;
      return 'Custom Date Range';
    }
    return 'All Time';
  }, [periodFilter, customStartDate, customEndDate]);

  const categoryFilterLabel = useMemo(() => {
    if (categoryFilter === 'all') return 'All Expense Categories';
    return categoryDisplayNames[categoryFilter] || categoryFilter.replace(/_/g, ' ');
  }, [categoryFilter]);

  // Category Breakdown respecting active date, search, and category filters
  const categoryBreakdown = useMemo(() => {
    const categoryDisplayNames: Record<ExpenseCategory, string> = {
      rent: 'Shop Rent',
      electricity_water: 'Electricity & Water (EWA)',
      utilities: 'Utilities (Internet & Phone)',
      salaries: 'Staff Salaries',
      shop_supplies: 'Shop Consumables',
      supplies: 'Shop Supplies & Tools',
      hospitality: 'Hospitality',
      tea_hospitality: 'Tea & Hospitality',
      cr_fees: 'CR & Gov Fees',
      tools_equipment: 'Tools & Equipment',
      marketing: 'Marketing',
      maintenance: 'Maintenance',
      other: 'Other',
    };

    const map = new Map<ExpenseCategory, { total: number; count: number }>();

    filteredExpenses.forEach((exp) => {
      const current = map.get(exp.category) || { total: 0, count: 0 };
      map.set(exp.category, {
        total: current.total + exp.amount,
        count: current.count + 1,
      });
    });

    return Array.from(map.entries())
      .map(([category, { total, count }]) => {
        const percentage = totalExpenseSum > 0 ? (total / totalExpenseSum) * 100 : 0;
        return {
          category,
          name: categoryDisplayNames[category] || category.replace(/_/g, ' '),
          total,
          count,
          percentage,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [filteredExpenses, totalExpenseSum]);

  const calcInclusiveVat = (grossStr: string, rateStr: string): string => {
    const gross = parseFloat(grossStr) || 0;
    const rate = parseFloat(rateStr) || 0;
    if (gross <= 0 || rate <= 0) return '0.000';
    return ((gross * rate) / (100 + rate)).toFixed(3);
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateExpense) return;
    if (!title.trim()) return;

    const amountNum = parseFloat(amount) || 0;
    if (amountNum <= 0) return;

    const rateNum = vatApplicable ? parseFloat(vatRate) || 10 : 0;
    const vatNum = vatApplicable
      ? Number((parseFloat(vatAmount || calcInclusiveVat(amount, vatRate)) || 0).toFixed(3))
      : 0;

    storage.addExpense({
      category,
      title: title.trim(),
      amount: amountNum,
      date,
      paymentMethod,
      paidTo: paidTo.trim() || undefined,
      receiptNumber: receiptNumber.trim() || undefined,
      notes: notes.trim() || undefined,
      vatApplicable,
      vatRate: vatApplicable ? rateNum : 0,
      vatAmount: vatNum,
      isRecoverableVat: vatApplicable ? isRecoverableVat : false,
      supplierName: paidTo.trim() || undefined,
      supplierTrn: vatApplicable && supplierTrn.trim() ? supplierTrn.trim() : undefined,
      recordedBy: activeUser.name,
    });

    setAddModalOpen(false);
    setTitle('');
    setAmount('');
    setPaidTo('');
    setReceiptNumber('');
    setNotes('');
    setVatApplicable(false);
    setVatRate('10');
    setVatAmount('');
    setIsRecoverableVat(true);
    setSupplierTrn('');
  };

  const handleOpenEditModal = (expense: ExpenseItem) => {
    if (!canEditExpense) return;
    setEditingExpense(expense);
    setEditCategory(expense.category);
    setEditTitle(expense.title);
    setEditPaidTo(expense.paidTo || expense.supplierName || '');
    setEditAmount((expense.amount ?? 0).toString());
    setEditDate(expense.date);
    setEditPaymentMethod(expense.paymentMethod);
    setEditReceiptNumber(expense.receiptNumber || '');
    setEditNotes(expense.notes || '');
    setEditVatApplicable(Boolean(expense.vatApplicable));
    setEditVatRate(String(expense.vatRate ?? 10));
    setEditVatAmount(expense.vatAmount !== undefined ? expense.vatAmount.toFixed(3) : '');
    setEditIsRecoverableVat(expense.isRecoverableVat !== false);
    setEditSupplierTrn(expense.supplierTrn || '');
  };

  const handleSaveEditExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditExpense) return;
    if (!editingExpense) return;
    if (!editTitle.trim()) return;

    const amountNum = parseFloat(editAmount) || 0;
    if (amountNum <= 0) return;

    const rateNum = editVatApplicable ? parseFloat(editVatRate) || 10 : 0;
    const vatNum = editVatApplicable
      ? Number((parseFloat(editVatAmount || calcInclusiveVat(editAmount, editVatRate)) || 0).toFixed(3))
      : 0;

    storage.updateExpense(editingExpense.id, {
      category: editCategory,
      title: editTitle.trim(),
      amount: amountNum,
      date: editDate,
      paidTo: editPaidTo.trim() || undefined,
      paymentMethod: editPaymentMethod,
      receiptNumber: editReceiptNumber.trim() || undefined,
      notes: editNotes.trim() || undefined,
      vatApplicable: editVatApplicable,
      vatRate: editVatApplicable ? rateNum : 0,
      vatAmount: vatNum,
      isRecoverableVat: editVatApplicable ? editIsRecoverableVat : false,
      supplierName: editPaidTo.trim() || undefined,
      supplierTrn: editVatApplicable && editSupplierTrn.trim() ? editSupplierTrn.trim() : undefined,
    });

    setEditingExpense(null);
  };

  const shopSettings = useMemo(() => storage.getShopSettings(), [storage, state.settings]);
  const shopName = shopSettings?.storeName || shopSettings?.shopName || 'Phone POS & Repair';

  const handleDownloadExpensesPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const totalVat = filteredExpenses.reduce(
        (s, exp) => s + (exp.vatApplicable && (exp.vatAmount || 0) > 0 ? exp.vatAmount || 0 : 0),
        0
      );
      await downloadReportPdf({
        fileName: `Expenses_Statement_${new Date().toISOString().slice(0, 10)}.pdf`,
        title: 'SHOP EXPENSES STATEMENT',
        subtitle: `${filteredExpenses.length} Expense Record(s) • Filter: ${categoryFilterLabel}`,
        periodLabel,
        settings: shopSettings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Total Expenses', value: formatBHD(totalExpenseSum), tone: 'rose' },
          { label: 'Claimable Input VAT', value: formatBHD(totalVat), tone: 'emerald' },
          { label: 'Records Count', value: String(filteredExpenses.length), tone: 'slate' },
        ],
        sections: [
          {
            title: `Expense Ledger (${filteredExpenses.length})`,
            columns: [
              { key: 'date', label: 'Date', widthRatio: 0.9 },
              { key: 'title', label: 'Expense Title', widthRatio: 1.8, bold: true },
              { key: 'vendor', label: 'Vendor / Paid To', widthRatio: 1.2 },
              { key: 'cat', label: 'Category', widthRatio: 1.0 },
              { key: 'pm', label: 'Method', widthRatio: 0.85 },
              { key: 'ref', label: 'Receipt #', widthRatio: 0.9 },
              { key: 'vat', label: 'Input VAT', align: 'right', widthRatio: 0.8 },
              { key: 'amt', label: 'Amount (BHD)', align: 'right', widthRatio: 0.95, bold: true },
            ],
            rows: filteredExpenses.map((exp) => ({
              date: (exp.date || '').slice(0, 10),
              title: exp.title,
              vendor: exp.paidTo || exp.supplierName || '-',
              cat: categoryDisplayNames[exp.category] || exp.category.replace(/_/g, ' '),
              pm: exp.paymentMethod.replace('_', ' '),
              ref: exp.receiptNumber || exp.referenceNo || '-',
              vat: exp.vatApplicable && (exp.vatAmount || 0) > 0 ? (exp.vatAmount || 0).toFixed(3) : '0.000',
              amt: exp.amount.toFixed(3),
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadExpensesExcel = () => {
    exportReportToExcel({
      fileName: `Expenses_Statement_${new Date().toISOString().slice(0, 10)}.xlsx`,
      reportTitle: 'SHOP EXPENSES & OVERHEAD STATEMENT',
      shopName,
      shopAddress: shopSettings?.address || shopSettings?.location,
      shopPhone: shopSettings?.phone,
      shopCr: shopSettings?.crNumber,
      shopVat: shopSettings?.vatNumber,
      periodLabel,
      summaryRows: [
        { label: 'Total Filtered Expenses (BHD)', value: totalExpenseSum },
        { label: 'Total Matching Records', value: filteredExpenses.length },
      ],
      sheets: [
        {
          sheetName: 'Expenses',
          title: `All Matching Expenses (${filteredExpenses.length} Records)`,
          headers: ['Date', 'Title', 'Category', 'Paid To / Vendor', 'Supplier TRN', 'Payment Method', 'Receipt #', 'Amount (BHD)', 'VAT Applicable', 'VAT Rate (%)', 'VAT Amount (BHD)', 'Recoverable VAT', 'Notes'],
          rows: filteredExpenses.map((exp) => [
            exp.date,
            exp.title,
            categoryDisplayNames[exp.category] || exp.category.replace(/_/g, ' '),
            exp.paidTo || exp.supplierName || '',
            exp.supplierTrn || '',
            exp.paymentMethod,
            exp.receiptNumber || exp.referenceNo || '',
            exp.amount,
            exp.vatApplicable ? 'Yes' : 'No',
            exp.vatRate || 0,
            exp.vatAmount || 0,
            exp.vatApplicable && exp.isRecoverableVat !== false ? 'Yes' : 'No',
            exp.notes || '',
          ]),
        },
      ],
    });
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Shop Expenses &amp; Overhead Costs
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Record shop rent, electricity (EWA), staff salaries, utilities and consumables
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadExpensesPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadExpensesExcel}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => setPrintStatementOpen(true)}
            className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs shadow-xs transition-all cursor-pointer"
            title="Print preview statement of currently filtered expenses"
          >
            <Printer className="w-4 h-4 text-rose-600" />
            <span>Print Statement</span>
          </button>

          {canCreateExpense && (
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Record Expense</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Total Expenses Recorded</div>
          <div className="text-lg font-bold text-rose-700 font-mono mt-1">
            {formatBHD(totalExpenseSum)}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Expense Entries</div>
          <div className="text-lg font-bold text-slate-900 font-mono mt-1">
            {filteredExpenses.length} Records
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Paid via BenefitPay</div>
          <div className="text-lg font-bold text-rose-800 font-mono mt-1">
            {formatBHD(
              filteredExpenses
                .filter((e) => e.paymentMethod === 'benefit_pay')
                .reduce((s, e) => s + e.amount, 0)
            )}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-slate-400 text-xs font-semibold">Paid in Cash</div>
          <div className="text-lg font-bold text-emerald-800 font-mono mt-1">
            {formatBHD(
              filteredExpenses
                .filter((e) => e.paymentMethod === 'cash')
                .reduce((s, e) => s + e.amount, 0)
            )}
          </div>
        </div>
      </div>

      {/* Filter and Table */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search expense description, receipt #, or notes..."
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-rose-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            {/* Period Filter */}
            <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 border border-slate-300 rounded-xl">
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <select
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value as PeriodFilter)}
                className="bg-transparent border-none text-xs text-slate-700 font-semibold focus:outline-none cursor-pointer pr-1"
              >
                <option value="all">All Time</option>
                <option value="today">Today</option>
                <option value="this_week">This Week</option>
                <option value="this_month">This Month</option>
                <option value="custom">Custom Date Range</option>
              </select>
            </div>

            {/* Category Filter */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold focus:outline-none w-full sm:w-auto"
            >
              <option value="all">All Expense Categories</option>
              <option value="rent">Shop Rent</option>
              <option value="electricity_water">Electricity &amp; Water (EWA)</option>
              <option value="utilities">Utilities (Internet &amp; Phone)</option>
              <option value="salaries">Staff Salaries</option>
              <option value="supplies">Shop Supplies &amp; Tools</option>
              <option value="shop_supplies">Shop Consumables</option>
              <option value="cr_fees">CR &amp; Gov Fees</option>
              <option value="maintenance">Maintenance</option>
              <option value="tea_hospitality">Tea &amp; Hospitality</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        {/* Custom Date Range Picker */}
        {periodFilter === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs animate-in fade-in duration-150">
            <div className="flex items-center gap-1.5 font-semibold text-slate-700">
              <Calendar className="w-3.5 h-3.5 text-rose-600" />
              <span>Custom Date Range:</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-500 font-medium">From:</label>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white font-mono focus:ring-1 focus:ring-rose-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-500 font-medium">To:</label>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white font-mono focus:ring-1 focus:ring-rose-500 focus:outline-none"
              />
            </div>
            {(customStartDate || customEndDate) && (
              <button
                type="button"
                onClick={() => {
                  setCustomStartDate('');
                  setCustomEndDate('');
                }}
                className="text-[11px] text-rose-600 hover:text-rose-800 font-semibold underline ml-auto"
              >
                Clear Range
              </button>
            )}
          </div>
        )}

        {/* Category Spending Breakdown */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="font-bold text-xs text-slate-800">
                Expense Category Breakdown
              </span>
              <span className="text-[11px] text-slate-400 font-medium">
                ({categoryBreakdown.length} {categoryBreakdown.length === 1 ? 'category' : 'categories'})
              </span>
            </div>
            {totalExpenseSum > 0 && (
              <span className="text-[11px] font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-md">
                Filtered Total: {formatBHD(totalExpenseSum)}
              </span>
            )}
          </div>

          {categoryBreakdown.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {categoryBreakdown.map((item) => (
                <div
                  key={item.category}
                  className="p-3 bg-slate-50/80 rounded-xl border border-slate-200/80 hover:bg-slate-50 transition-all flex flex-col justify-between"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-slate-800 truncate" title={item.name}>
                        {item.name}
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium mt-0.5">
                        {item.count} {item.count === 1 ? 'entry' : 'entries'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-bold text-xs text-slate-900">
                        {formatBHD(item.total)}
                      </div>
                      <span className="inline-block font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 mt-0.5">
                        {item.percentage.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  {/* Visual Proportion Bar */}
                  <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-rose-600 h-1.5 rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.max(item.percentage > 0 ? 3 : 0, item.percentage))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-4 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400 text-xs">
              No expense breakdown available for the selected filters.
            </div>
          )}
        </div>

        {/* Expenses Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3">Date</th>
                <th className="p-3">Expense Title</th>
                <th className="p-3">Paid To / Vendor</th>
                <th className="p-3">Category</th>
                <th className="p-3">Payment Method</th>
                <th className="p-3">Receipt / Ref</th>
                <th className="p-3 text-right">Amount (BHD)</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredExpenses.map((expense) => (
                <tr key={expense.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3 font-mono text-slate-500 text-[11px]">{formatDateTime12h(expense.date)}</td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{expense.title}</div>
                    {expense.notes && (
                      <div className="text-[11px] text-slate-400">{expense.notes}</div>
                    )}
                  </td>
                  <td className="p-3 text-slate-700 font-medium">
                    {expense.paidTo && expense.paidTo.trim() ? (
                      expense.paidTo
                    ) : (
                      <span className="text-slate-400 italic">-</span>
                    )}
                  </td>
                  <td className="p-3">
                    <span className="capitalize px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                      {expense.category.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="p-3 capitalize font-medium text-slate-600">
                    {expense.paymentMethod.replace('_', ' ')}
                  </td>
                  <td className="p-3 font-mono text-slate-500 text-[11px]">
                    {expense.receiptNumber || '-'}
                  </td>
                  <td className="p-3 text-right font-mono font-bold text-rose-700">
                    <div>{formatBHD(expense.amount)}</div>
                    {expense.vatApplicable && (expense.vatAmount || 0) > 0 && (
                      <div className="text-[10px] font-mono font-semibold text-emerald-700">
                        VAT: {formatBHD(expense.vatAmount || 0)}
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex items-center justify-end">
                      <PortalActionMenu
                        buttonTitle="Expense Actions (Print Voucher, Edit, Delete)"
                        header={{
                          title: expense.receiptNumber || expense.title,
                          badge: formatBHD(expense.amount),
                        }}
                        items={[
                          {
                            id: 'print_voucher',
                            label: 'Print Voucher',
                            icon: <Printer className="w-3.5 h-3.5" />,
                            tone: 'emerald',
                            onClick: () => setVoucherExpense(expense),
                          },
                          {
                            id: 'edit',
                            label: 'Edit Expense',
                            icon: <Edit2 className="w-3.5 h-3.5" />,
                            tone: 'blue',
                            hidden: !canEditExpense,
                            onClick: () => handleOpenEditModal(expense),
                          },
                          {
                            id: 'delete',
                            label: 'Delete Expense',
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            tone: 'rose',
                            dividerBefore: true,
                            hidden: !canDeleteExpense,
                            onClick: () => setExpenseToDelete(expense),
                          },
                        ]}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredExpenses.length === 0 && (
            <div className="text-center py-12 text-slate-400 text-xs">
              No expenses recorded under this criteria.
            </div>
          )}
        </div>
      </div>

      {/* Modal: Add Expense */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-slate-900">Record Shop Expense</h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddExpense} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                  >
                    <option value="rent">Shop Rent</option>
                    <option value="utilities">Utilities (EWA / Internet)</option>
                    <option value="salaries">Staff Salary / Allowance</option>
                    <option value="supplies">Repair Tools / Supplies</option>
                    <option value="maintenance">Shop Maintenance</option>
                    <option value="tea_hospitality">Tea &amp; Hospitality</option>
                    <option value="other">Other Expense</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Expense Description *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Batelco Fiber Internet 500Mbps / Soldering flux wire"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Paid To / Vendor (Optional)
                </label>
                <input
                  type="text"
                  value={paidTo}
                  onChange={(e) => setPaidTo(e.target.value)}
                  placeholder="e.g. Batelco, Landlord, Bahrain Wholesale, Al Hilal"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Amount Paid (BHD) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={amount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAmount(val);
                      if (vatApplicable) setVatAmount(calcInclusiveVat(val, vatRate));
                    }}
                    placeholder="25.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-rose-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                  >
                    <option value="benefit_pay">BenefitPay</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Bill / Voucher Receipt Number
                </label>
                <input
                  type="text"
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                  placeholder="e.g. EWA-092188"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              {/* Optional Input VAT Details */}
              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-bold text-emerald-900">Includes Claimable Bahrain VAT</span>
                  <input
                    type="checkbox"
                    checked={vatApplicable}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setVatApplicable(checked);
                      if (checked && !vatAmount && amount) {
                        setVatAmount(calcInclusiveVat(amount, vatRate));
                      }
                    }}
                    className="w-4 h-4 accent-emerald-600"
                  />
                </label>
                {vatApplicable && (
                  <div className="space-y-2 pt-1 border-t border-emerald-200">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-900 mb-0.5">VAT Rate (%)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={vatRate}
                          onChange={(e) => {
                            setVatRate(e.target.value);
                            if (amount) setVatAmount(calcInclusiveVat(amount, e.target.value));
                          }}
                          className="w-full px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-900 mb-0.5">VAT Amount (BHD)</label>
                        <input
                          type="number"
                          step="0.001"
                          value={vatAmount}
                          onChange={(e) => setVatAmount(e.target.value)}
                          placeholder="0.000"
                          className="w-full px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white font-mono font-bold text-emerald-800"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 items-center">
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-900 mb-0.5">Supplier VAT TRN (Opt.)</label>
                        <input
                          type="text"
                          value={supplierTrn}
                          onChange={(e) => setSupplierTrn(e.target.value)}
                          placeholder="2000..."
                          className="w-full px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-900 pt-4 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isRecoverableVat}
                          onChange={(e) => setIsRecoverableVat(e.target.checked)}
                          className="w-3.5 h-3.5 accent-emerald-600"
                        />
                        <span>Recoverable in VAT Return</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Paid by shop manager"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs"
                >
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal: Edit Expense */}
      {editingExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center font-bold">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Edit Shop Expense</h3>
                  <p className="text-[11px] text-slate-400 font-mono">ID: {editingExpense.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingExpense(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditExpense} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category *</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="rent">Shop Rent</option>
                    <option value="electricity_water">Electricity &amp; Water (EWA)</option>
                    <option value="utilities">Utilities (Internet &amp; Phone)</option>
                    <option value="salaries">Staff Salary / Allowance</option>
                    <option value="supplies">Repair Tools &amp; Supplies</option>
                    <option value="shop_supplies">Shop Consumables</option>
                    <option value="cr_fees">CR &amp; Gov Fees</option>
                    <option value="maintenance">Shop Maintenance</option>
                    <option value="tea_hospitality">Tea &amp; Hospitality</option>
                    <option value="other">Other Expense</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Expense Description / Title *
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="e.g. Batelco Fiber Internet 500Mbps"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Paid To / Vendor (Optional)
                </label>
                <input
                  type="text"
                  value={editPaidTo}
                  onChange={(e) => setEditPaidTo(e.target.value)}
                  placeholder="e.g. Batelco, Landlord, Bahrain Wholesale, Al Hilal"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Amount Paid (BHD) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    required
                    value={editAmount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditAmount(val);
                      if (editVatApplicable) setEditVatAmount(calcInclusiveVat(val, editVatRate));
                    }}
                    placeholder="25.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-rose-700 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={editPaymentMethod}
                    onChange={(e) => setEditPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="benefit_pay">BenefitPay</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Bill / Voucher Receipt Number
                </label>
                <input
                  type="text"
                  value={editReceiptNumber}
                  onChange={(e) => setEditReceiptNumber(e.target.value)}
                  placeholder="e.g. EWA-092188"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              {/* Optional Input VAT Details */}
              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-bold text-emerald-900">Includes Claimable Bahrain VAT</span>
                  <input
                    type="checkbox"
                    checked={editVatApplicable}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setEditVatApplicable(checked);
                      if (checked && (!editVatAmount || parseFloat(editVatAmount) === 0) && editAmount) {
                        setEditVatAmount(calcInclusiveVat(editAmount, editVatRate));
                      }
                    }}
                    className="w-4 h-4 accent-emerald-600"
                  />
                </label>
                {editVatApplicable && (
                  <div className="space-y-2 pt-1 border-t border-emerald-200">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-900 mb-0.5">VAT Rate (%)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={editVatRate}
                          onChange={(e) => {
                            setEditVatRate(e.target.value);
                            if (editAmount) setEditVatAmount(calcInclusiveVat(editAmount, e.target.value));
                          }}
                          className="w-full px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-900 mb-0.5">VAT Amount (BHD)</label>
                        <input
                          type="number"
                          step="0.001"
                          value={editVatAmount}
                          onChange={(e) => setEditVatAmount(e.target.value)}
                          placeholder="0.000"
                          className="w-full px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white font-mono font-bold text-emerald-800"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 items-center">
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-900 mb-0.5">Supplier VAT TRN (Opt.)</label>
                        <input
                          type="text"
                          value={editSupplierTrn}
                          onChange={(e) => setEditSupplierTrn(e.target.value)}
                          placeholder="2000..."
                          className="w-full px-2.5 py-1.5 border border-emerald-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-900 pt-4 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editIsRecoverableVat}
                          onChange={(e) => setEditIsRecoverableVat(e.target.checked)}
                          className="w-3.5 h-3.5 accent-emerald-600"
                        />
                        <span>Recoverable in VAT Return</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Additional details or remarks..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingExpense(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-xs transition-colors"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Print Expense Voucher */}
      {voucherExpense && (
        <PrintExpenseVoucherModal
          expense={voucherExpense}
          onClose={() => setVoucherExpense(null)}
        />
      )}

      {/* Modal: Print Expense Statement */}
      {printStatementOpen && (
        <PrintExpenseStatementModal
          expenses={filteredExpenses}
          periodLabel={periodLabel}
          categoryFilterLabel={categoryFilterLabel}
          searchQuery={searchTerm.trim() || undefined}
          onClose={() => setPrintStatementOpen(false)}
        />
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(expenseToDelete)}
        title="Delete Expense?"
        itemName={expenseToDelete?.title}
        details={expenseToDelete ? `Amount: ${formatBHD(expenseToDelete.amount)}` : undefined}
        isDeleting={isDeletingExpense}
        onCancel={() => setExpenseToDelete(null)}
        onConfirm={handleConfirmDeleteExpense}
      />
    </div>
  );
};
