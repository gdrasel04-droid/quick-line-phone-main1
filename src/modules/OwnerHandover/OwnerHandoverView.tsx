import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  HandCoins,
  Calendar,
  Plus,
  Search,
  Filter,
  Receipt,
  Wallet,
  Calculator,
  Edit2,
  Trash2,
  FileSpreadsheet,
  Printer,
  X,
  AlertCircle,
  Building2,
  Clock,
  ArrowUpDown,
  CheckCircle2,
  Info,
  DollarSign,
  TrendingDown,
  TrendingUp,
  ShoppingBag,
  ExternalLink,
  Download,
  FileText,
  History,
  CheckCheck,
  ShieldCheck,
  ArrowRight,
  Eye,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import {
  OwnerHandoverPurchase,
  OwnerHandoverExpense,
  OwnerHandoverRecord,
  ModuleId,
} from '../../types';
import { formatBHD } from '../../services/storage';
import { downloadOwnerHandoverPdf } from '../../utils/ownerHandoverPdfGenerator';
import { exportReportToExcel } from '../../utils/universalReportExporter';

interface OwnerHandoverViewProps {
  onNavigate?: (module: ModuleId) => void;
}

type TabType = 'overview' | 'purchases' | 'expenses' | 'history';

// Local-timezone-safe Date utility helpers (prevents UTC midnight day-shift in UTC+3 etc.)
const formatLocalYMD = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getTodayStr = () => formatLocalYMD(new Date());

const getFirstDayOfMonthStr = () => {
  const d = new Date();
  return formatLocalYMD(new Date(d.getFullYear(), d.getMonth(), 1));
};

const getYesterdayStr = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatLocalYMD(d);
};

const getFirstDayOfLastMonthStr = () => {
  const d = new Date();
  return formatLocalYMD(new Date(d.getFullYear(), d.getMonth() - 1, 1));
};

const getLastDayOfLastMonthStr = () => {
  const d = new Date();
  return formatLocalYMD(new Date(d.getFullYear(), d.getMonth(), 0));
};

const getFirstDayOfWeekStr = () => {
  const d = new Date();
  const day = d.getDay(); // 0 is Sun
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday start
  const monday = new Date(d.getFullYear(), d.getMonth(), diff);
  return formatLocalYMD(monday);
};

export const OwnerHandoverView: React.FC<OwnerHandoverViewProps> = ({ onNavigate }) => {
  const { state, storage } = useStorage();

  // Active shop context
  const activeShopId = storage.getActiveShopId() || 'branch_1';
  const activeShopInfo = storage.getActiveShop();
  const activeShop = (state.branches || []).find((b) => b.id === activeShopId);
  const shopDisplayName = activeShop ? activeShop.name : activeShopInfo.name;
  const writeShopId = activeShopId === 'all' ? storage.resolveNewItemShopId() : activeShopId;

  // Date Range state - defaults to suggested period or current month
  const suggestedPeriod = useMemo(() => {
    return storage.getNextSuggestedPeriod(activeShopId);
  }, [state.owner_handover_records, activeShopId]);

  const [fromDate, setFromDate] = useState<string>(() => suggestedPeriod.fromDate || getFirstDayOfMonthStr());
  const [toDate, setToDate] = useState<string>(() => suggestedPeriod.toDate || getTodayStr());

  // Keep dates aligned when switching active shop
  useEffect(() => {
    const next = storage.getNextSuggestedPeriod(activeShopId);
    setFromDate(next.fromDate || getFirstDayOfMonthStr());
    setToDate(next.toDate || getTodayStr());
  }, [activeShopId]);

  const canViewProfitAndCost = storage.hasSpecialPermission('viewProfitAndCost');
  const allowedHandoverTabs = useMemo(() => {
    const allTabs: TabType[] = ['overview', 'purchases', 'expenses', 'history'];
    const filtered = allTabs.filter((t) => storage.isTabAllowed('owner_handover', t));
    return filtered.length > 0 ? filtered : (['overview'] as TabType[]);
  }, [storage, state.users, state.custom_roles]);

  // UI state
  const [activeTab, setActiveTab] = useState<TabType>(allowedHandoverTabs[0] || 'overview');
  useEffect(() => {
    if (!allowedHandoverTabs.includes(activeTab)) {
      setActiveTab(allowedHandoverTabs[0]);
    }
  }, [allowedHandoverTabs, activeTab]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // Modals
  const [purchaseModalOpen, setPurchaseModalOpen] = useState<boolean>(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState<boolean>(false);
  const [completeHandoverModalOpen, setCompleteHandoverModalOpen] = useState<boolean>(false);
  const [viewHistoryRecord, setViewHistoryRecord] = useState<OwnerHandoverRecord | null>(null);

  const [editingPurchase, setEditingPurchase] = useState<OwnerHandoverPurchase | null>(null);
  const [editingExpense, setEditingExpense] = useState<OwnerHandoverExpense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'purchase' | 'expense' | 'handover';
    item: OwnerHandoverPurchase | OwnerHandoverExpense | OwnerHandoverRecord;
  } | null>(null);
  const deletingTargetRef = useRef(false);

  // Form states: Manual Purchase
  const [purchaseSupplier, setPurchaseSupplier] = useState<string>('');
  const [purchaseAmount, setPurchaseAmount] = useState<string>('');
  const [purchaseDate, setPurchaseDate] = useState<string>(getTodayStr());
  const [purchaseNotes, setPurchaseNotes] = useState<string>('');
  const [purchaseFormError, setPurchaseFormError] = useState<string>('');

  // Form states: Other Expense
  const [expenseName, setExpenseName] = useState<string>('');
  const [expenseAmount, setExpenseAmount] = useState<string>('');
  const [expenseDate, setExpenseDate] = useState<string>(getTodayStr());
  const [expenseNotes, setExpenseNotes] = useState<string>('');
  const [expenseFormError, setExpenseFormError] = useState<string>('');

  // Handover completion notes
  const [handoverNotes, setHandoverNotes] = useState<string>('');

  // Success flash message
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Preset Date Handlers
  const handleDatePreset = (preset: 'today' | 'yesterday' | 'week' | 'this_month' | 'last_month' | 'suggested' | 'all') => {
    const today = getTodayStr();
    switch (preset) {
      case 'today':
        setFromDate(today);
        setToDate(today);
        break;
      case 'yesterday':
        const yest = getYesterdayStr();
        setFromDate(yest);
        setToDate(yest);
        break;
      case 'week':
        setFromDate(getFirstDayOfWeekStr());
        setToDate(today);
        break;
      case 'this_month':
        setFromDate(getFirstDayOfMonthStr());
        setToDate(today);
        break;
      case 'last_month':
        setFromDate(getFirstDayOfLastMonthStr());
        setToDate(getLastDayOfLastMonthStr());
        break;
      case 'suggested': {
        const next = storage.getNextSuggestedPeriod(activeShopId);
        setFromDate(next.fromDate);
        setToDate(next.toDate);
        break;
      }
      case 'all':
        setFromDate('2020-01-01');
        setToDate(today);
        break;
    }
  };

  // 1. READ EXISTING COMPLETED SALES & ACTUAL PROFIT (Requirement 1 & Critical Separation)
  const salesInRange = useMemo(() => {
    return (state.sales || []).filter((s) => {
      const sShop = (s.shopId || 'branch_1').trim();
      if (sShop !== activeShopId && activeShopId !== 'all') return false;
      const status = s.status as string;
      if (status === 'refunded' || status === 'voided' || status === 'cancelled') return false;
      const saleDate = (s.date || s.createdAt || '').trim().slice(0, 10);
      if (fromDate && saleDate < fromDate) return false;
      if (toDate && saleDate > toDate) return false;
      return true;
    });
  }, [state.sales, activeShopId, fromDate, toDate]);

  const creditNotesInRange = useMemo(() => {
    return storage.getCreditNotes(activeShopId).filter((cn) => {
      const cnDate = (cn.date || cn.createdAt || '').trim().slice(0, 10);
      if (fromDate && cnDate < fromDate) return false;
      if (toDate && cnDate > toDate) return false;
      return true;
    });
  }, [state.credit_notes, activeShopId, fromDate, toDate, storage]);

  const totalCreditNotesAmount = useMemo(() => {
    return Number(creditNotesInRange.reduce((sum, cn) => sum + (Number(cn.amount) || 0), 0).toFixed(3));
  }, [creditNotesInRange]);

  const grossSalesBeforeCredits = useMemo(() => {
    return Number(salesInRange.reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0).toFixed(3));
  }, [salesInRange]);

  const totalSalesAmount = useMemo(() => {
    return Number(Math.max(0, grossSalesBeforeCredits - totalCreditNotesAmount).toFixed(3));
  }, [grossSalesBeforeCredits, totalCreditNotesAmount]);

  const totalGrossProfit = useMemo(() => {
    const rawProfit = salesInRange.reduce((sum, s) => {
      const profit =
        s.grossProfit !== undefined
          ? Number(s.grossProfit)
          : (Number(s.grandTotal) || 0) - (Number(s.totalCost) || 0);
      return sum + (Number(profit) || 0);
    }, 0);
    return Number((rawProfit - totalCreditNotesAmount).toFixed(3));
  }, [salesInRange, totalCreditNotesAmount]);

  // 2. READ MANUAL PURCHASE BILLS & OTHER EXPENSES (ONLY from Owner Handover entries, Requirement 2)
  const allRawPurchases: OwnerHandoverPurchase[] = useMemo(() => {
    return storage.getOwnerHandoverPurchases(activeShopId);
  }, [state.owner_handover_purchases, activeShopId]);

  const allRawExpenses: OwnerHandoverExpense[] = useMemo(() => {
    return storage.getOwnerHandoverExpenses(activeShopId);
  }, [state.owner_handover_expenses, activeShopId]);

  // Official date-filtered items (never altered by table search filter)
  const periodPurchases = useMemo(() => {
    return allRawPurchases
      .filter((p) => {
        const billDate = (p.billDate || '').trim().slice(0, 10);
        if (fromDate && billDate < fromDate) return false;
        if (toDate && billDate > toDate) return false;
        return true;
      })
      .sort((a, b) => {
        const dateA = a.billDate || a.createdAt || '';
        const dateB = b.billDate || b.createdAt || '';
        return sortOrder === 'desc' ? dateB.localeCompare(dateA) : dateA.localeCompare(dateB);
      });
  }, [allRawPurchases, fromDate, toDate, sortOrder]);

  const periodExpenses = useMemo(() => {
    return allRawExpenses
      .filter((e) => {
        const expDate = (e.date || '').trim().slice(0, 10);
        if (fromDate && expDate < fromDate) return false;
        if (toDate && expDate > toDate) return false;
        return true;
      })
      .sort((a, b) => {
        const dateA = a.date || a.createdAt || '';
        const dateB = b.date || b.createdAt || '';
        return sortOrder === 'desc' ? dateB.localeCompare(dateA) : dateA.localeCompare(dateB);
      });
  }, [allRawExpenses, fromDate, toDate, sortOrder]);

  // Table search-filtered items (UI view only)
  const filteredPurchases = useMemo(() => {
    if (!searchQuery.trim()) return periodPurchases;
    const q = searchQuery.toLowerCase().trim();
    return periodPurchases.filter((p) => {
      const billDate = (p.billDate || '').slice(0, 10);
      const matchName = (p.supplierOrShopName || '').toLowerCase().includes(q);
      const matchNotes = (p.notes || '').toLowerCase().includes(q);
      const matchDate = billDate.includes(q);
      const matchAmt = String(p.amount).includes(q);
      return matchName || matchNotes || matchDate || matchAmt;
    });
  }, [periodPurchases, searchQuery]);

  const filteredExpenses = useMemo(() => {
    if (!searchQuery.trim()) return periodExpenses;
    const q = searchQuery.toLowerCase().trim();
    return periodExpenses.filter((e) => {
      const expDate = (e.date || '').slice(0, 10);
      const matchName = (e.expenseName || '').toLowerCase().includes(q);
      const matchNotes = (e.notes || '').toLowerCase().includes(q);
      const matchDate = expDate.includes(q);
      const matchAmt = String(e.amount).includes(q);
      return matchName || matchNotes || matchDate || matchAmt;
    });
  }, [periodExpenses, searchQuery]);

  const totalPurchasesAmount = useMemo(() => {
    return Number(periodPurchases.reduce((sum, p) => sum + (Number(p.amount) || 0), 0).toFixed(3));
  }, [periodPurchases]);

  const totalExpensesAmount = useMemo(() => {
    return Number(periodExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0).toFixed(3));
  }, [periodExpenses]);

  // 3. FORMULA: Final Handover Amount = Total Sales - Owner Handover Manual Purchase Bills - Other Expenses.
  // Profit is displayed separately and must NOT be deducted again.
  const finalHandoverAmount = useMemo(() => {
    return Number((totalSalesAmount - totalPurchasesAmount - totalExpensesAmount).toFixed(3));
  }, [totalSalesAmount, totalPurchasesAmount, totalExpensesAmount]);

  // Handover History
  const handoverHistory: OwnerHandoverRecord[] = useMemo(() => {
    return storage.getOwnerHandovers(activeShopId);
  }, [state.owner_handover_records, activeShopId]);

  // Check if current period already handed over (Requirement 7: Prevent duplicate handovers)
  const existingHandoverForPeriod = useMemo(() => {
    return handoverHistory.find(
      (h) =>
        h.status === 'completed' &&
        h.fromDate === fromDate &&
        h.toDate === toDate &&
        (activeShopId === 'all' ? (h.shopId || 'branch_1') === writeShopId : true)
    );
  }, [handoverHistory, fromDate, toDate, activeShopId, writeShopId]);

  const isPeriodCompleted = Boolean(existingHandoverForPeriod);

  // Combined timeline items for overview
  type UnifiedEntry =
    | { type: 'purchase'; data: OwnerHandoverPurchase; sortDate: string }
    | { type: 'expense'; data: OwnerHandoverExpense; sortDate: string };

  const combinedEntries: UnifiedEntry[] = useMemo(() => {
    const list: UnifiedEntry[] = [
      ...filteredPurchases.map((p) => ({
        type: 'purchase' as const,
        data: p,
        sortDate: p.billDate || p.createdAt || '',
      })),
      ...filteredExpenses.map((e) => ({
        type: 'expense' as const,
        data: e,
        sortDate: e.date || e.createdAt || '',
      })),
    ];
    return list.sort((a, b) =>
      sortOrder === 'desc' ? b.sortDate.localeCompare(a.sortDate) : a.sortDate.localeCompare(b.sortDate)
    );
  }, [filteredPurchases, filteredExpenses, sortOrder]);

  // Form openers
  const openNewPurchaseModal = () => {
    setEditingPurchase(null);
    setPurchaseSupplier('');
    setPurchaseAmount('');
    setPurchaseDate(getTodayStr());
    setPurchaseNotes('');
    setPurchaseFormError('');
    setPurchaseModalOpen(true);
  };

  const openEditPurchaseModal = (item: OwnerHandoverPurchase) => {
    setEditingPurchase(item);
    setPurchaseSupplier(item.supplierOrShopName);
    setPurchaseAmount(String(item.amount));
    setPurchaseDate(item.billDate || getTodayStr());
    setPurchaseNotes(item.notes || '');
    setPurchaseFormError('');
    setPurchaseModalOpen(true);
  };

  const openNewExpenseModal = () => {
    setEditingExpense(null);
    setExpenseName('');
    setExpenseAmount('');
    setExpenseDate(getTodayStr());
    setExpenseNotes('');
    setExpenseFormError('');
    setExpenseModalOpen(true);
  };

  const openEditExpenseModal = (item: OwnerHandoverExpense) => {
    setEditingExpense(item);
    setExpenseName(item.expenseName);
    setExpenseAmount(String(item.amount));
    setExpenseDate(item.date || getTodayStr());
    setExpenseNotes(item.notes || '');
    setExpenseFormError('');
    setExpenseModalOpen(true);
  };

  // Save Manual Purchase
  const handleSavePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSupplier = purchaseSupplier.trim();
    const cleanAmt = parseFloat(purchaseAmount);

    if (!cleanSupplier) {
      setPurchaseFormError('Supplier or Shop Name is required.');
      return;
    }
    if (isNaN(cleanAmt) || cleanAmt <= 0) {
      setPurchaseFormError('Please enter a valid amount greater than 0.');
      return;
    }
    if (!purchaseDate) {
      setPurchaseFormError('Bill date is required.');
      return;
    }

    if (editingPurchase) {
      storage.updateOwnerHandoverPurchase(editingPurchase.id, {
        supplierOrShopName: cleanSupplier,
        amount: Number(cleanAmt.toFixed(3)),
        billDate: purchaseDate,
        notes: purchaseNotes.trim() || undefined,
      });
      showToast(`Updated manual purchase bill: ${cleanSupplier}`);
    } else {
      storage.addOwnerHandoverPurchase({
        shopId: writeShopId,
        supplierOrShopName: cleanSupplier,
        amount: Number(cleanAmt.toFixed(3)),
        billDate: purchaseDate,
        notes: purchaseNotes.trim() || undefined,
      });
      showToast(`Added manual purchase bill: ${formatBHD(cleanAmt)} (${cleanSupplier})`);
    }

    setPurchaseModalOpen(false);
  };

  // Save Other Expense
  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = expenseName.trim();
    const cleanAmt = parseFloat(expenseAmount);

    if (!cleanName) {
      setExpenseFormError('Expense name is required.');
      return;
    }
    if (isNaN(cleanAmt) || cleanAmt <= 0) {
      setExpenseFormError('Please enter a valid amount greater than 0.');
      return;
    }
    if (!expenseDate) {
      setExpenseFormError('Date is required.');
      return;
    }

    if (editingExpense) {
      storage.updateOwnerHandoverExpense(editingExpense.id, {
        expenseName: cleanName,
        amount: Number(cleanAmt.toFixed(3)),
        date: expenseDate,
        notes: expenseNotes.trim() || undefined,
      });
      showToast(`Updated expense: ${cleanName}`);
    } else {
      storage.addOwnerHandoverExpense({
        shopId: writeShopId,
        expenseName: cleanName,
        amount: Number(cleanAmt.toFixed(3)),
        date: expenseDate,
        notes: expenseNotes.trim() || undefined,
      });
      showToast(`Added shop expense: ${formatBHD(cleanAmt)} (${cleanName})`);
    }

    setExpenseModalOpen(false);
  };

  // 4 & 5. COMPLETE HANDOVER ACTION (Requirements 4, 5, 6 & 7)
  const handleOpenCompleteHandover = () => {
    if (fromDate && toDate && fromDate > toDate) {
      showToast('Invalid date range: "From" date cannot be after "To" date.');
      return;
    }
    if (isPeriodCompleted) {
      showToast(`A completed handover (${existingHandoverForPeriod?.handoverNumber}) already exists for this period!`);
      return;
    }
    setHandoverNotes('');
    setCompleteHandoverModalOpen(true);
  };

  const handleConfirmCompleteHandover = () => {
    if (fromDate && toDate && fromDate > toDate) {
      showToast('Invalid date range: "From" date cannot be after "To" date.');
      setCompleteHandoverModalOpen(false);
      return;
    }
    if (isPeriodCompleted) {
      showToast('Cannot save duplicate handover for this period.');
      setCompleteHandoverModalOpen(false);
      return;
    }

    const completed = storage.addOwnerHandover({
      shopId: writeShopId,
      fromDate,
      toDate,
      totalSales: totalSalesAmount,
      totalProfit: totalGrossProfit,
      totalManualPurchases: totalPurchasesAmount,
      totalOtherExpenses: totalExpensesAmount,
      finalHandoverAmount,
      salesCount: salesInRange.length,
      manualPurchasesCount: periodPurchases.length,
      otherExpensesCount: periodExpenses.length,
      manualPurchases: [...periodPurchases],
      otherExpenses: [...periodExpenses],
      notes: handoverNotes.trim() || undefined,
      status: 'completed',
    });

    setCompleteHandoverModalOpen(false);
    showToast(`Handover ${completed.handoverNumber} successfully completed & saved!`);

    // Requirement 6: Suggest the next period starting from the following day
    const nextPeriod = storage.getNextSuggestedPeriod(activeShopId);
    setFromDate(nextPeriod.fromDate);
    setToDate(nextPeriod.toDate);

    // Switch to history tab to show the recorded handover
    setActiveTab('history');
  };

  // PDF Download Handler (Requirements 8 & PDF Spec)
  const handleDownloadPdf = async (record?: OwnerHandoverRecord) => {
    const targetShopId = record?.shopId || activeShopId;
    const targetShop = (state.branches || []).find((b) => b.id === targetShopId);
    const targetShopName = targetShop ? targetShop.name : shopDisplayName;
    const shopSettings = storage.getShopSettings(targetShopId === 'all' ? 'branch_1' : targetShopId);
    const shopLogoUrl =
      targetShop?.logoUrl ||
      targetShop?.logo ||
      shopSettings?.logoUrl ||
      shopSettings?.logo;

    if (record) {
      await downloadOwnerHandoverPdf({
        shopName: targetShopName,
        shopLocation: targetShop?.location,
        shopPhone: targetShop?.phone,
        shopCr: targetShop?.crNumber,
        shopVatNumber: targetShop?.vatNumber,
        logoUrl: shopLogoUrl,
        fromDate: record.fromDate,
        toDate: record.toDate,
        handoverNumber: record.handoverNumber,
        completedAt: record.completedAt,
        completedByName: record.completedByName,
        totalSales: record.totalSales,
        totalProfit: record.totalProfit,
        manualPurchases: record.manualPurchases || [],
        otherExpenses: record.otherExpenses || [],
        totalManualPurchases: record.totalManualPurchases,
        totalOtherExpenses: record.totalOtherExpenses,
        finalHandoverAmount: record.finalHandoverAmount,
        notes: record.notes,
      });
      showToast(`Downloaded A4 PDF Statement (${record.handoverNumber})`);
    } else {
      // Current active period PDF
      await downloadOwnerHandoverPdf({
        shopName: targetShopName,
        shopLocation: targetShop?.location,
        shopPhone: targetShop?.phone,
        shopCr: targetShop?.crNumber,
        shopVatNumber: targetShop?.vatNumber,
        logoUrl: shopLogoUrl,
        fromDate,
        toDate,
        handoverNumber: existingHandoverForPeriod ? existingHandoverForPeriod.handoverNumber : 'CURRENT-STATEMENT',
        completedAt: existingHandoverForPeriod?.completedAt || new Date().toISOString(),
        completedByName: existingHandoverForPeriod?.completedByName || storage.getActiveUser()?.name,
        totalSales: totalSalesAmount,
        totalProfit: totalGrossProfit,
        manualPurchases: periodPurchases,
        otherExpenses: periodExpenses,
        totalManualPurchases: totalPurchasesAmount,
        totalOtherExpenses: totalExpensesAmount,
        finalHandoverAmount,
        notes: existingHandoverForPeriod?.notes,
      });
      showToast(`Downloaded A4 Handover Statement (${fromDate} to ${toDate})`);
    }
  };

  // Delete execution
  const handleConfirmDelete = () => {
    if (!deleteTarget || deletingTargetRef.current) return;
    deletingTargetRef.current = true;
    try {
      if (deleteTarget.type === 'purchase') {
        const p = deleteTarget.item as OwnerHandoverPurchase;
        storage.deleteOwnerHandoverPurchase(p.id);
        showToast(`Deleted purchase bill: ${p.supplierOrShopName}`);
      } else if (deleteTarget.type === 'expense') {
        const ex = deleteTarget.item as OwnerHandoverExpense;
        storage.deleteOwnerHandoverExpense(ex.id);
        showToast(`Deleted expense: ${ex.expenseName}`);
      } else if (deleteTarget.type === 'handover') {
        const h = deleteTarget.item as OwnerHandoverRecord;
        storage.deleteOwnerHandover(h.id);
        showToast(`Deleted handover record: ${h.handoverNumber}`);
      }
      setDeleteTarget(null);
    } finally {
      deletingTargetRef.current = false;
    }
  };

  // Multi-sheet Excel (.xlsx) Export
  const handleExportExcel = () => {
    const targetShop = (state.branches || []).find((b) => b.id === activeShopId);
    const shopSettings = storage.getShopSettings(activeShopId === 'all' ? 'branch_1' : activeShopId);
    exportReportToExcel({
      fileName: `Owner_Handover_${activeShopId}_${fromDate}_to_${toDate}.xlsx`,
      reportTitle: 'STATEMENT OF OWNER HANDOVER ACCOUNT',
      shopName: shopDisplayName,
      shopAddress: targetShop?.location || shopSettings?.address || shopSettings?.location,
      shopPhone: targetShop?.phone || shopSettings?.phone,
      shopCr: targetShop?.crNumber || shopSettings?.crNumber,
      shopVat: targetShop?.vatNumber || shopSettings?.vatNumber,
      periodLabel: `${fromDate} to ${toDate}`,
      summaryRows: [
        { label: 'Total Sales (BHD)', value: totalSalesAmount },
        ...(canViewProfitAndCost ? [{ label: 'Gross Profit (BHD)', value: totalGrossProfit }] : []),
        { label: 'Manual Purchases Deducted (BHD)', value: totalPurchasesAmount },
        { label: 'Other Shop Expenses Deducted (BHD)', value: totalExpensesAmount },
        { label: 'FINAL HANDOVER AMOUNT (BHD)', value: finalHandoverAmount },
      ],
      sheets: [
        {
          sheetName: 'Summary & Ledger',
          title: `Handover Deductions (${periodPurchases.length} Purchases, ${periodExpenses.length} Expenses)`,
          headers: ['Type', 'Particulars / Supplier', 'Date', 'Amount (BHD)', 'Notes'],
          rows: [
            ...periodPurchases.map((p) => ['Manual Purchase', p.supplierOrShopName, p.billDate, p.amount, p.notes || '']),
            ...periodExpenses.map((e) => ['Other Shop Expense', e.expenseName, e.date, e.amount, e.notes || '']),
          ],
        },
        {
          sheetName: 'Sales In Period',
          title: `Completed Sales (${salesInRange.length})`,
          headers: ['Invoice No', 'Date', 'Customer', 'Payment Method', 'Grand Total'],
          rows: salesInRange.map((s) => [s.invoiceNumber, (s.date || s.createdAt || '').slice(0, 10), s.customerName, s.paymentMethod, s.grandTotal]),
        },
      ],
    });
  };

  // CSV Export
  const handleExportCSV = () => {
    const rows = [
      ['STATEMENT OF OWNER HANDOVER ACCOUNT'],
      ['Shop Name', `"${shopDisplayName.replace(/"/g, '""')}"`],
      ['Accounting Period', `"${fromDate} to ${toDate}"`],
      ['Total Sales (Gross)', totalSalesAmount.toFixed(3)],
      ['Gross Profit (Informational)', totalGrossProfit.toFixed(3)],
      ['Owner Handover Manual Purchases', totalPurchasesAmount.toFixed(3)],
      ['Other Shop Expenses', totalExpensesAmount.toFixed(3)],
      ['FINAL HANDOVER AMOUNT', finalHandoverAmount.toFixed(3)],
      [],
      ['Type', 'Name / Particulars', 'Amount (BHD)', 'Date', 'Notes'],
      ...periodPurchases.map((p) => [
        'Manual Purchase',
        `"${p.supplierOrShopName.replace(/"/g, '""')}"`,
        p.amount.toFixed(3),
        p.billDate,
        `"${(p.notes || '').replace(/"/g, '""')}"`,
      ]),
      ...periodExpenses.map((e) => [
        'Other Shop Expense',
        `"${e.expenseName.replace(/"/g, '""')}"`,
        e.amount.toFixed(3),
        e.date,
        `"${(e.notes || '').replace(/"/g, '""')}"`,
      ]),
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `owner_handover_${activeShopId}_${fromDate}_to_${toDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-lg border border-emerald-400/30 text-sm font-medium animate-in fade-in slide-in-from-top-3">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-6 rounded-2xl border border-slate-700/80 shadow-md text-white">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-indigo-600/30 border border-indigo-500/40 text-indigo-400">
              <HandCoins className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">Owner Handover</h1>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                  {shopDisplayName}
                </span>
                {isPeriodCompleted && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center gap-1">
                    <CheckCheck className="w-3 h-3" />
                    Handover Completed ({existingHandoverForPeriod?.handoverNumber})
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-300">
                Automatic sales reading, profit tracking, manual purchase bills, and executive A4 handover statements.
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={openNewPurchaseModal}
            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-md transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>+ Manual Purchase</span>
          </button>

          <button
            onClick={openNewExpenseModal}
            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-md transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>+ Other Expense</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadPdf()}
            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 text-xs sm:text-sm font-semibold rounded-xl shadow-md transition-all active:scale-95 cursor-pointer"
            title="Generate and download official A4 PDF statement"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>Download A4 PDF</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-md transition-all active:scale-95 cursor-pointer"
            title="Download complete Owner Handover statement to Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel (.xlsx)</span>
          </button>

          {/* Complete Handover Button (Requirement 4) */}
          <button
            onClick={handleOpenCompleteHandover}
            disabled={isPeriodCompleted}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl shadow-lg transition-all active:scale-95 ${
              isPeriodCompleted
                ? 'bg-emerald-950/60 text-emerald-300/70 border border-emerald-800/60 cursor-not-allowed'
                : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white ring-2 ring-emerald-400/40'
            }`}
          >
            <CheckCheck className="w-4 h-4" />
            <span>{isPeriodCompleted ? 'Period Handed Over' : 'Complete Handover'}</span>
          </button>
        </div>
      </div>

      {/* Critical Isolation Explanation Callout */}
      <div className="bg-amber-50/80 border border-amber-200/90 rounded-xl p-3.5 flex items-start gap-3 text-xs sm:text-sm text-amber-900 shadow-xs">
        <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <span className="font-semibold text-amber-950">CRITICAL DATA SEPARATION ENFORCED: </span>
          <span className="text-amber-800">
            Sales & profit are read from existing completed sales records. Manual purchases and expenses are read
            <strong> strictly from Owner Handover entries</strong>. They never affect inventory, supplier balances,
            normal purchase orders, or cash/bank registers.
          </span>
        </div>
      </div>

      {/* Date Range & Filter Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Date Pickers */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
              <Calendar className="w-4 h-4 text-slate-500" />
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <span>From:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="bg-transparent border-0 text-slate-900 font-semibold focus:outline-none focus:ring-0 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
              <Calendar className="w-4 h-4 text-slate-500" />
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <span>To:</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="bg-transparent border-0 text-slate-900 font-semibold focus:outline-none focus:ring-0 text-xs"
                />
              </div>
            </div>

            {/* Quick Presets */}
            <div className="flex items-center flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleDatePreset('today')}
                className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => handleDatePreset('week')}
                className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
              >
                This Week
              </button>
              <button
                type="button"
                onClick={() => handleDatePreset('this_month')}
                className="px-2.5 py-1 text-xs font-medium rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => handleDatePreset('last_month')}
                className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
              >
                Last Month
              </button>
              {handoverHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleDatePreset('suggested')}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100 transition-colors flex items-center gap-1"
                >
                  <ArrowRight className="w-3 h-3 text-emerald-600" />
                  Next Period
                </button>
              )}
            </div>
          </div>

          {/* Search & Export Buttons */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-60">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name, notes, date..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              onClick={() => setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc')}
              title={`Sort by date (${sortOrder.toUpperCase()})`}
              className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-600 transition-colors"
            >
              <ArrowUpDown className="w-4 h-4" />
            </button>
            <button
              onClick={handleExportCSV}
              title="Download CSV spreadsheet"
              className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-600 transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-b border-slate-100 pt-2 overflow-x-auto">
          {allowedHandoverTabs.includes('overview') && (
            <button
              onClick={() => setActiveTab('overview')}
              className={`pb-2.5 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'overview'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Calculator className="w-4 h-4" />
              <span>Calculation & Journal</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600 font-mono">
                {combinedEntries.length}
              </span>
            </button>
          )}

          {allowedHandoverTabs.includes('purchases') && (
            <button
              onClick={() => setActiveTab('purchases')}
              className={`pb-2.5 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'purchases'
                  ? 'border-amber-600 text-amber-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Manual Purchase Bills</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-50 text-amber-700 font-mono font-bold">
                {filteredPurchases.length}
              </span>
            </button>
          )}

          {allowedHandoverTabs.includes('expenses') && (
            <button
              onClick={() => setActiveTab('expenses')}
              className={`pb-2.5 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'expenses'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Other Shop Expenses</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-blue-50 text-blue-700 font-mono font-bold">
                {filteredExpenses.length}
              </span>
            </button>
          )}

          {allowedHandoverTabs.includes('history') && (
            <button
              onClick={() => setActiveTab('history')}
              className={`pb-2.5 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'history'
                  ? 'border-emerald-600 text-emerald-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <History className="w-4 h-4" />
              <span>Handover History</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-50 text-emerald-800 font-mono font-bold">
                {handoverHistory.length}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* 5-KPI FINANCIAL SUMMARY CARDS (Requirement 3: Total Sales, Total Profit, Manual Purchases, Other Expenses, Final Handover) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* Metric 1: Total Sales */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
              1. Total Sales
            </span>
            <span className="p-1.5 rounded-lg bg-slate-100 text-slate-700">
              <ShoppingBag className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 space-y-0.5">
            <div className="text-xl font-black text-slate-900 font-mono tracking-tight">
              {formatBHD(totalSalesAmount)}
            </div>
            <p className="text-[11px] text-slate-500">
              {salesInRange.length} sale invoice{salesInRange.length === 1 ? '' : 's'}
              {totalCreditNotesAmount > 0 && (
                <span className="block text-[10px] font-mono text-rose-700 font-semibold">
                  Gross: {formatBHD(grossSalesBeforeCredits)} • Credit: -{formatBHD(totalCreditNotesAmount)} ({creditNotesInRange.length})
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Metric 2: Actual Gross Profit (Separate Informational, NOT deducted again) */}
        {canViewProfitAndCost && (
          <div className="bg-emerald-50/50 p-4 rounded-2xl border border-emerald-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                2. Total Profit
              </span>
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
                <TrendingUp className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2 space-y-0.5">
              <div className="text-xl font-black text-emerald-700 font-mono tracking-tight">
                {formatBHD(totalGrossProfit)}
              </div>
              <p className="text-[11px] text-emerald-700/80 font-medium">
                Informational margin (Not deducted)
              </p>
            </div>
          </div>
        )}

        {/* Metric 3: Owner Handover Manual Purchases */}
        <div className="bg-amber-50/50 p-4 rounded-2xl border border-amber-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
              3. Manual Purchases
            </span>
            <span className="p-1.5 rounded-lg bg-amber-100 text-amber-700">
              <Receipt className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 space-y-0.5">
            <div className="text-xl font-black text-amber-800 font-mono tracking-tight">
              -{formatBHD(totalPurchasesAmount)}
            </div>
            <p className="text-[11px] text-amber-700/80">
              {periodPurchases.length} bill{periodPurchases.length === 1 ? '' : 's'} logged
            </p>
          </div>
        </div>

        {/* Metric 4: Other Shop Expenses */}
        <div className="bg-blue-50/50 p-4 rounded-2xl border border-blue-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">
              4. Other Expenses
            </span>
            <span className="p-1.5 rounded-lg bg-blue-100 text-blue-700">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 space-y-0.5">
            <div className="text-xl font-black text-blue-800 font-mono tracking-tight">
              -{formatBHD(totalExpensesAmount)}
            </div>
            <p className="text-[11px] text-blue-700/80">
              {periodExpenses.length} expense{periodExpenses.length === 1 ? '' : 's'} logged
            </p>
          </div>
        </div>

        {/* Metric 5: Final Available / Handover Amount */}
        <div className="bg-slate-900 text-white p-4 rounded-2xl border border-slate-800 shadow-md flex flex-col justify-between ring-2 ring-indigo-500/20">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
              5. Final Handover
            </span>
            <span className="p-1.5 rounded-lg bg-slate-800 text-white">
              <Calculator className="w-4 h-4 text-amber-400" />
            </span>
          </div>
          <div className="mt-2 space-y-0.5">
            <div className="text-xl font-black text-white font-mono tracking-tight">
              {formatBHD(finalHandoverAmount)}
            </div>
            <p className="text-[11px] text-slate-300">
              Sales - Purchases - Expenses
            </p>
          </div>
        </div>
      </div>

      {/* Formula Explanation Banner */}
      <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-800">Calculation Formula:</span>
          <span className="font-mono text-slate-700">
            {formatBHD(totalSalesAmount)} (Sales) - {formatBHD(totalPurchasesAmount)} (Purchases) - {formatBHD(totalExpensesAmount)} (Expenses) ={' '}
            <strong className="text-indigo-700">{formatBHD(finalHandoverAmount)} BHD</strong>
          </span>
        </div>
        <div className="text-emerald-700 font-semibold flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          <span>Actual Profit: {formatBHD(totalGrossProfit)} (Audited separately, not deducted)</span>
        </div>
      </div>

      {/* TAB CONTENT 1: Overview & All Entries */}
      {activeTab === 'overview' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Period Handover Entries & Timeline</h3>
                <p className="text-xs text-slate-500">
                  Combined manual purchase bills and other shop expenses for {fromDate} to {toDate}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleDownloadPdf()}
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-xl transition-colors"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-500" />
                  <span>Download Statement PDF</span>
                </button>
              </div>
            </div>

            {combinedEntries.length === 0 ? (
              <div className="text-center py-12 px-4 space-y-3">
                <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                  <HandCoins className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-slate-700">No manual entries in this period</div>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Click "+ Manual Purchase" or "+ Other Expense" above to record entries for owner handover.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto -mx-4 sm:mx-0">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50/80 border-y border-slate-200 text-slate-600 text-[11px] font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Supplier / Expense Particulars</th>
                      <th className="py-3 px-4 text-right">Amount (BHD)</th>
                      <th className="py-3 px-4">Notes</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {combinedEntries.map((entry) => {
                      if (entry.type === 'purchase') {
                        const p = entry.data as OwnerHandoverPurchase;
                        return (
                          <tr key={`p-${p.id}`} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3 px-4 font-mono font-medium text-slate-800 whitespace-nowrap">
                              {p.billDate}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                <ShoppingBag className="w-3 h-3 text-amber-600" />
                                Manual Purchase
                              </span>
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-900">{p.supplierOrShopName}</td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-amber-900 whitespace-nowrap">
                              {formatBHD(p.amount)}
                            </td>
                            <td className="py-3 px-4 text-slate-500 max-w-xs truncate text-xs">
                              {p.notes || <span className="text-slate-300 font-mono">—</span>}
                            </td>
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => openEditPurchaseModal(p)}
                                  className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                                  title="Edit"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setDeleteTarget({ type: 'purchase', item: p })}
                                  className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      } else {
                        const ex = entry.data as OwnerHandoverExpense;
                        return (
                          <tr key={`e-${ex.id}`} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3 px-4 font-mono font-medium text-slate-800 whitespace-nowrap">
                              {ex.date}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                                <Wallet className="w-3 h-3 text-blue-600" />
                                Shop Expense
                              </span>
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-900">{ex.expenseName}</td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-blue-900 whitespace-nowrap">
                              {formatBHD(ex.amount)}
                            </td>
                            <td className="py-3 px-4 text-slate-500 max-w-xs truncate text-xs">
                              {ex.notes || <span className="text-slate-300 font-mono">—</span>}
                            </td>
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => openEditExpenseModal(ex)}
                                  className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                                  title="Edit"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setDeleteTarget({ type: 'expense', item: ex })}
                                  className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50/90 font-bold border-t border-slate-200 text-xs text-slate-900">
                    <tr>
                      <td colSpan={3} className="py-3 px-4 text-right">
                        Total Deductions (Purchases + Expenses):
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-rose-700 text-sm">
                        -{formatBHD(totalPurchasesAmount + totalExpensesAmount)}
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                    <tr className="bg-slate-100/80">
                      <td colSpan={3} className="py-3 px-4 text-right font-black text-slate-900">
                        FINAL HANDOVER AMOUNT PAYABLE (Sales - Deductions):
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-700 text-base font-black">
                        {formatBHD(finalHandoverAmount)}
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT 2: Manual Purchases Only */}
      {activeTab === 'purchases' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Manual Purchase Bills</h3>
                <p className="text-xs text-slate-500">
                  Logged exclusively for owner handover; isolated from normal purchases and stock
                </p>
              </div>
              <button
                onClick={openNewPurchaseModal}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Add Bill</span>
              </button>
            </div>

            {filteredPurchases.length === 0 ? (
              <div className="text-center py-10 px-4 space-y-2">
                <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center mx-auto text-amber-500">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-slate-700">No manual purchase bills recorded</div>
                <p className="text-xs text-slate-400">
                  Click "+ Add Bill" to record a supplier purchase bill for this handover period.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto -mx-4 sm:mx-0">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 text-[11px] font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Bill Date</th>
                      <th className="py-3 px-4">Supplier / Shop Name</th>
                      <th className="py-3 px-4 text-right">Amount (BHD)</th>
                      <th className="py-3 px-4">Notes</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPurchases.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium text-slate-800 whitespace-nowrap">
                          {p.billDate}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">{p.supplierOrShopName}</td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-amber-900 whitespace-nowrap">
                          {formatBHD(p.amount)}
                        </td>
                        <td className="py-3 px-4 text-slate-500 text-xs max-w-xs truncate">
                          {p.notes || <span className="text-slate-300 font-mono">—</span>}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => openEditPurchaseModal(p)}
                              className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                              title="Edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setDeleteTarget({ type: 'purchase', item: p })}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 font-bold border-t border-slate-200 text-xs text-slate-900">
                    <tr>
                      <td colSpan={2} className="py-3 px-4 text-right">
                        Total Manual Purchases:
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-amber-900 text-sm">
                        {formatBHD(totalPurchasesAmount)}
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT 3: Other Shop Expenses Only */}
      {activeTab === 'expenses' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Other Shop Expenses</h3>
                <p className="text-xs text-slate-500">
                  Periodic shop expenditures and overheads recorded for owner handover
                </p>
              </div>
              <button
                onClick={openNewExpenseModal}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Add Expense</span>
              </button>
            </div>

            {filteredExpenses.length === 0 ? (
              <div className="text-center py-10 px-4 space-y-2">
                <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center mx-auto text-blue-500">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-slate-700">No other shop expenses recorded</div>
                <p className="text-xs text-slate-400">
                  Click "+ Add Expense" to record rent, cleaning, electricity, or other expenses.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto -mx-4 sm:mx-0">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 text-[11px] font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Expense Name</th>
                      <th className="py-3 px-4 text-right">Amount (BHD)</th>
                      <th className="py-3 px-4">Notes</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredExpenses.map((ex) => (
                      <tr key={ex.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium text-slate-800 whitespace-nowrap">
                          {ex.date}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">{ex.expenseName}</td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-blue-900 whitespace-nowrap">
                          {formatBHD(ex.amount)}
                        </td>
                        <td className="py-3 px-4 text-slate-500 text-xs max-w-xs truncate">
                          {ex.notes || <span className="text-slate-300 font-mono">—</span>}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => openEditExpenseModal(ex)}
                              className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                              title="Edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setDeleteTarget({ type: 'expense', item: ex })}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 font-bold border-t border-slate-200 text-xs text-slate-900">
                    <tr>
                      <td colSpan={2} className="py-3 px-4 text-right">
                        Total Other Expenses:
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-blue-900 text-sm">
                        {formatBHD(totalExpensesAmount)}
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT 4: Handover History (Requirements 7 & 8) */}
      {activeTab === 'history' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Completed Handover Statements History</h3>
                <p className="text-xs text-slate-500">
                  Archived periodic owner handover settlements with permanent records and PDF downloads
                </p>
              </div>
            </div>

            {handoverHistory.length === 0 ? (
              <div className="text-center py-12 px-4 space-y-3">
                <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center mx-auto text-emerald-500">
                  <History className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-slate-700">No completed handovers yet</div>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  When you complete a handover period, its full summary and itemized snapshot will be saved here permanently.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto -mx-4 sm:mx-0">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 text-[11px] font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Handover #</th>
                      <th className="py-3 px-4">Period</th>
                      <th className="py-3 px-4 text-right">Sales (BHD)</th>
                      <th className="py-3 px-4 text-right">Profit (BHD)</th>
                      <th className="py-3 px-4 text-right">Purchases (BHD)</th>
                      <th className="py-3 px-4 text-right">Expenses (BHD)</th>
                      <th className="py-3 px-4 text-right">Final Handover (BHD)</th>
                      <th className="py-3 px-4">Completed On</th>
                      <th className="py-3 px-4 text-center">PDF & Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {handoverHistory.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-indigo-700 whitespace-nowrap">
                          {rec.handoverNumber}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                          {rec.fromDate} <span className="text-slate-400">to</span> {rec.toDate}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                          {formatBHD(rec.totalSales)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-medium text-emerald-600">
                          {formatBHD(rec.totalProfit)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-amber-800">
                          -{formatBHD(rec.totalManualPurchases)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-blue-800">
                          -{formatBHD(rec.totalOtherExpenses)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-black text-slate-900 text-sm">
                          {formatBHD(rec.finalHandoverAmount)}
                        </td>
                        <td className="py-3 px-4 text-slate-500 text-xs whitespace-nowrap">
                          {rec.completedAt ? rec.completedAt.slice(0, 10) : '—'}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleDownloadPdf(rec)}
                              className="flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-xs font-semibold transition-colors"
                              title="Download official A4 PDF"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </button>
                            <button
                              onClick={() => setDeleteTarget({ type: 'handover', item: rec })}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Delete record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Complete Handover Confirmation */}
      {completeHandoverModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-emerald-50 to-teal-50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-600 text-white shadow-xs">
                  <CheckCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Complete Period Handover</h3>
                  <p className="text-xs text-slate-500">
                    Period: {fromDate} to {toDate}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setCompleteHandoverModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-white/80 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Total Sales Revenue ({salesInRange.length} sales):</span>
                  <span className="font-mono font-bold text-slate-900">{formatBHD(totalSalesAmount)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Total Gross Profit (Informational):</span>
                  <span className="font-mono font-bold text-emerald-700">{formatBHD(totalGrossProfit)}</span>
                </div>
                <div className="flex items-center justify-between text-amber-800">
                  <span>(-) Manual Purchase Bills ({periodPurchases.length} bills):</span>
                  <span className="font-mono font-bold">-{formatBHD(totalPurchasesAmount)}</span>
                </div>
                <div className="flex items-center justify-between text-blue-800">
                  <span>(-) Other Shop Expenses ({periodExpenses.length} expenses):</span>
                  <span className="font-mono font-bold">-{formatBHD(totalExpensesAmount)}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-black text-slate-900">
                  <span>FINAL NET HANDOVER PAYABLE:</span>
                  <span className="font-mono text-emerald-700 text-base">{formatBHD(finalHandoverAmount)}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Handover Notes / Settlement Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Handed over via cash/cheque to Owner. All bills audited."
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="p-3 bg-emerald-50/70 border border-emerald-200/60 rounded-xl text-[11px] text-emerald-900 space-y-1">
                <p className="font-bold flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  What happens when you complete:
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-emerald-800">
                  <li>Saves an official handover statement into permanent history with Firebase sync.</li>
                  <li>Prevents duplicate handovers for this period.</li>
                  <li>Automatically suggests the next period starting from the following day.</li>
                </ul>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCompleteHandoverModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCompleteHandover}
                  className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md transition-all active:scale-95"
                >
                  Confirm & Complete Handover
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: Manual Purchase Bill Form */}
      {purchaseModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-amber-50 to-orange-50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500 text-white shadow-xs">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    {editingPurchase ? 'Edit Manual Purchase Bill' : 'New Manual Purchase Bill'}
                  </h3>
                  <p className="text-xs text-slate-500">Shop Owner Handover Account</p>
                </div>
              </div>
              <button
                onClick={() => setPurchaseModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-white/80 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-amber-50/70 border-b border-amber-100 p-3 text-[11px] text-amber-800 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                This purchase bill is saved exclusively for owner handover accounts. It does NOT deduct or add stock
                and does not create supplier dues.
              </span>
            </div>

            <form onSubmit={handleSavePurchase} className="p-5 space-y-4">
              {purchaseFormError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>{purchaseFormError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Supplier / Shop Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Al-Amal Electronics, Dragon City Store"
                  value={purchaseSupplier}
                  onChange={(e) => setPurchaseSupplier(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Amount (BHD) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    placeholder="0.000"
                    value={purchaseAmount}
                    onChange={(e) => setPurchaseAmount(e.target.value)}
                    className="w-full pl-3 pr-14 py-2 border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    BHD
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Bill Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Notes / Invoice Description</label>
                <textarea
                  rows={2}
                  placeholder="Add any specific references, bill numbers or details..."
                  value={purchaseNotes}
                  onChange={(e) => setPurchaseNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPurchaseModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-md transition-all active:scale-95"
                >
                  {editingPurchase ? 'Save Changes' : 'Add Purchase Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Other Shop Expense Form */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-blue-50 to-indigo-50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-600 text-white shadow-xs">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    {editingExpense ? 'Edit Shop Expense' : 'New Other Shop Expense'}
                  </h3>
                  <p className="text-xs text-slate-500">Shop Owner Handover Account</p>
                </div>
              </div>
              <button
                onClick={() => setExpenseModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-white/80 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-blue-50/70 border-b border-blue-100 p-3 text-[11px] text-blue-800 flex items-start gap-2">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                This expense is recorded strictly for owner handover accounting to review periodic shop deductions.
              </span>
            </div>

            <form onSubmit={handleSaveExpense} className="p-5 space-y-4">
              {expenseFormError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>{expenseFormError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Expense Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Shop Rent, Electricity, Cleaner, Municipality"
                  value={expenseName}
                  onChange={(e) => setExpenseName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Amount (BHD) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    placeholder="0.000"
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value)}
                    className="w-full pl-3 pr-14 py-2 border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    BHD
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Notes / Remarks</label>
                <textarea
                  rows={2}
                  placeholder="Optional details or payment notes..."
                  value={expenseNotes}
                  onChange={(e) => setExpenseNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md transition-all active:scale-95"
                >
                  {editingExpense ? 'Save Changes' : 'Add Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-xl bg-rose-100 text-rose-600">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Delete Entry?</h4>
                <p className="text-xs text-slate-500">
                  {deleteTarget.type === 'purchase'
                    ? (deleteTarget.item as OwnerHandoverPurchase).supplierOrShopName
                    : deleteTarget.type === 'expense'
                    ? (deleteTarget.item as OwnerHandoverExpense).expenseName
                    : (deleteTarget.item as OwnerHandoverRecord).handoverNumber}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600">
              Are you sure you want to permanently delete this{' '}
              {deleteTarget.type === 'purchase'
                ? 'purchase bill'
                : deleteTarget.type === 'expense'
                ? 'expense'
                : 'completed handover'}{' '}
              entry? This action cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors shadow-xs"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OwnerHandoverView;
