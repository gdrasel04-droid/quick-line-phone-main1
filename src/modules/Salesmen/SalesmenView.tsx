import React, { useState, useMemo } from 'react';
import {
  Briefcase,
  Plus,
  Search,
  Filter,
  Phone,
  Mail,
  DollarSign,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  X,
  Edit2,
  Trash2,
  Printer,
  FileText,
  UserCheck,
  UserX,
  ArrowDownLeft,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  ArrowUpRight,
  Calendar,
  Layers,
  Banknote,
  Clock,
  RotateCcw,
  Coins,
  Percent,
  Award,
  Wallet,
  Download,
  ChevronLeft,
  Receipt,
  CalendarDays,
  Check,
} from 'lucide-react';
import { Salesman, Sale, CashHandover, StaffCommissionType, StaffCommissionPayment } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import {
  calculateStaffProfitCommission,
  formatBHD,
  getSaleCost,
  getSaleProfit,
} from '../../services/storage';
import { formatDateTime12h } from '../../utils/dateUtils';
import {
  downloadStaffCommissionPdf,
  downloadStaffSalesHistoryPdf,
} from '../../utils/staffCommissionPdfGenerator';
import { ConfirmDeleteModal } from '../../components/common/ConfirmDeleteModal';

interface SalesmenViewProps {
  onPrintSale?: (sale: Sale) => void;
  onOpenNewSale?: () => void;
}

export const SalesmenView: React.FC<SalesmenViewProps> = ({ onPrintSale, onOpenNewSale }) => {
  const { state, storage, activeUser } = useStorage();

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modals state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingSalesman, setEditingSalesman] = useState<Salesman | null>(null);
  const [selectedSalesmanForHistory, setSelectedSalesmanForHistory] = useState<Salesman | null>(null);
  const [historyActiveTab, setHistoryActiveTab] = useState<'sales' | 'handovers'>('sales');
  const [historyDatePreset, setHistoryDatePreset] = useState<
    'all' | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year' | 'custom'
  >('all');
  const [historyStartDate, setHistoryStartDate] = useState('');
  const [historyEndDate, setHistoryEndDate] = useState('');
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const [historyPaymentFilter, setHistoryPaymentFilter] = useState<
    'all' | 'paid' | 'due' | 'partial' | 'cash' | 'benefit_pay' | 'card' | 'customer_credit' | 'split'
  >('all');
  const [isGeneratingHistoryPdf, setIsGeneratingHistoryPdf] = useState(false);

  // Handover creation modal state
  const [handoverModalSalesman, setHandoverModalSalesman] = useState<Salesman | null>(null);
  const [handoverAmount, setHandoverAmount] = useState('');
  const [handoverDate, setHandoverDate] = useState('');
  const [handoverReceivedBy, setHandoverReceivedBy] = useState(activeUser?.name || 'Shop Admin');
  const [handoverNotes, setHandoverNotes] = useState('');

  // Handover editing modal state (Admin only)
  const [editingHandoverSalesmanId, setEditingHandoverSalesmanId] = useState<string | null>(null);
  const [editingHandover, setEditingHandover] = useState<CashHandover | null>(null);
  const [editHandoverAmount, setEditHandoverAmount] = useState('');
  const [editHandoverDate, setEditHandoverDate] = useState('');
  const [editHandoverReceivedBy, setEditHandoverReceivedBy] = useState('');
  const [editHandoverNotes, setEditHandoverNotes] = useState('');
  const [pendingDeleteAction, setPendingDeleteAction] = useState<
    | { type: 'salesman'; salesman: Salesman }
    | { type: 'handover'; salesmanId: string; handover: CashHandover }
    | { type: 'commission_payment'; paymentId: string; amount: number }
    | null
  >(null);
  const [isDeletingRecord, setIsDeletingRecord] = useState(false);
  const deletingRecordRef = React.useRef(false);

  // Salesman Form state
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formNationalId, setFormNationalId] = useState('');
  const [formMonthlySalary, setFormMonthlySalary] = useState('');
  const [formCommissionType, setFormCommissionType] = useState<StaffCommissionType>('none');
  const [formCommissionRate, setFormCommissionRate] = useState('');
  const [formProfitBlockSize, setFormProfitBlockSize] = useState('');
  const [formCommissionPerBlock, setFormCommissionPerBlock] = useState('');
  const [formOpeningBalance, setFormOpeningBalance] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formActive, setFormActive] = useState(true);

  // Main Top-level View Mode: Field Sales Ledger vs Monthly Salary & Commission Report
  const canSalesmenCommissions = storage.hasFeatureAccess('special.salesmen_commissions');
  const [activeMainTab, setActiveMainTab] = useState<'field_sales' | 'salary_commission'>('field_sales');
  const effectiveMainTab = canSalesmenCommissions ? activeMainTab : 'field_sales';

  // Monthly Salary + Commission Report States
  const currentMonthStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [reportStaffFilter, setReportStaffFilter] = useState<string>('all');
  const [reportSearchTerm, setReportSearchTerm] = useState('');

  // Settle / Pay Commission Modal State
  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [settleSalesman, setSettleSalesman] = useState<Salesman | null>(null);
  const [settleMonth, setSettleMonth] = useState('');
  const [settleEarnedAmount, setSettleEarnedAmount] = useState(0);
  const [settlePaidAmount, setSettlePaidAmount] = useState(0);
  const [settleUnpaidAmount, setSettleUnpaidAmount] = useState(0);
  const [settlePayAmount, setSettlePayAmount] = useState('');
  const [settlePaymentDate, setSettlePaymentDate] = useState('');
  const [settleNotes, setSettleNotes] = useState('');

  // Payment History Modal State
  const [paymentHistoryModalOpen, setPaymentHistoryModalOpen] = useState(false);
  const [paymentHistorySalesman, setPaymentHistorySalesman] = useState<Salesman | null>(null);
  const [paymentHistoryMonth, setPaymentHistoryMonth] = useState('');

  // PDF Generation State
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Notification / Toast
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 4000);
  };

  const handlePrevMonth = () => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const permissions = storage.getUserPermissions(activeUser);
  const canEditHandovers =
    !activeUser || permissions.isSuperAdmin || permissions.isAdmin || permissions.actions.edit;
  const canDeleteHandover =
    !activeUser ||
    permissions.isSuperAdmin ||
    permissions.isAdmin ||
    permissions.canDeleteRecords;
  const canViewProfitAndCost = permissions.canViewProfitAndCost;

  const salesmenList = state.salesmen || [];

  // Filtered salesmen
  const filteredSalesmen = useMemo(() => {
    return salesmenList.filter((sm) => {
      const matchQuery =
        !searchTerm.trim() ||
        sm.name.toLowerCase().includes(searchTerm.toLowerCase().trim()) ||
        (sm.phone && sm.phone.includes(searchTerm.trim())) ||
        (sm.nationalId && sm.nationalId.includes(searchTerm.trim()));

      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && sm.active) ||
        (statusFilter === 'inactive' && !sm.active);

      return matchQuery && matchStatus;
    });
  }, [salesmenList, searchTerm, statusFilter]);

  // Overall Field Sales Metrics
  const aggregateMetrics = useMemo(() => {
    let totalInvoices = 0;
    let totalSales = 0;
    let totalCashCollected = 0;
    let totalHandovers = 0;
    let totalCurrentHandCash = 0;
    let totalGrossProfit = 0;
    let totalEarnedCommission = 0;

    salesmenList.forEach((sm) => {
      const stats = storage.getSalesmanStats(sm.id);
      totalInvoices += stats.totalInvoices;
      totalSales += stats.totalSales;
      totalCashCollected += stats.cashCollected;
      totalHandovers += stats.totalHandovers;
      totalCurrentHandCash += stats.currentHandCash;
      totalGrossProfit += stats.grossProfit;
      totalEarnedCommission += stats.earnedCommission;
    });

    return {
      totalSalesmen: salesmenList.length,
      activeSalesmen: salesmenList.filter((s) => s.active).length,
      totalInvoices,
      totalSales: Number(totalSales.toFixed(3)),
      totalCashCollected: Number(totalCashCollected.toFixed(3)),
      totalHandovers: Number(totalHandovers.toFixed(3)),
      totalCurrentHandCash: Number(totalCurrentHandCash.toFixed(3)),
      totalGrossProfit: Number(totalGrossProfit.toFixed(3)),
      totalEarnedCommission: Number(totalEarnedCommission.toFixed(3)),
    };
  }, [salesmenList, state.sales, state.payments, storage]);

  // Main Shop Cash & System Cash synchronization
  const shopCashData = useMemo(() => {
    return storage.getMainShopCash();
  }, [
    state.sales,
    state.salesmen,
    state.payments,
    state.expenses,
    state.purchases,
    state.business_payments,
    state.repairs,
    state.cashOpeningBalance,
    state.branches,
    state.settings,
    storage,
  ]);

  // Monthly Salary + Commission Report Data
  const monthlyReportData = useMemo(() => {
    return storage.getStaffMonthlyCommissionReport(
      selectedMonth,
      reportStaffFilter === 'all' ? undefined : reportStaffFilter
    );
  }, [selectedMonth, reportStaffFilter, state.salesmen, state.sales, state.payments, state.staff_commission_payments, storage]);

  const filteredMonthlyReportData = useMemo(() => {
    if (!reportSearchTerm.trim()) return monthlyReportData;
    const q = reportSearchTerm.toLowerCase().trim();
    return monthlyReportData.filter((row) =>
      row.salesman.name.toLowerCase().includes(q) ||
      (row.salesman.phone && row.salesman.phone.includes(q)) ||
      (row.salesman.nationalId && row.salesman.nationalId.includes(q))
    );
  }, [monthlyReportData, reportSearchTerm]);

  const monthlyReportTotals = useMemo(() => {
    let totalSalary = 0;
    let totalEarnedCommission = 0;
    let totalCommissionPaid = 0;
    let totalCommissionUnpaid = 0;
    let totalCombined = 0;

    filteredMonthlyReportData.forEach((row) => {
      totalSalary += row.monthlySalary;
      totalEarnedCommission += row.earnedCommission;
      totalCommissionPaid += row.commissionPaid;
      totalCommissionUnpaid += row.commissionUnpaid;
      totalCombined += row.totalSalaryPlusEarnedCommission;
    });

    return {
      totalSalary: Number(totalSalary.toFixed(3)),
      totalEarnedCommission: Number(totalEarnedCommission.toFixed(3)),
      totalCommissionPaid: Number(totalCommissionPaid.toFixed(3)),
      totalCommissionUnpaid: Number(totalCommissionUnpaid.toFixed(3)),
      totalCombined: Number(totalCombined.toFixed(3)),
    };
  }, [filteredMonthlyReportData]);

  // Settle / Pay Commission Handlers
  const handleOpenSettleModal = (row: typeof monthlyReportData[0]) => {
    setSettleSalesman(row.salesman);
    setSettleMonth(selectedMonth);
    setSettleEarnedAmount(row.earnedCommission);
    setSettlePaidAmount(row.commissionPaid);
    setSettleUnpaidAmount(row.commissionUnpaid);
    const localTodayStr = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    setSettlePayAmount(row.commissionUnpaid > 0 ? String(row.commissionUnpaid.toFixed(3)) : '');
    setSettlePaymentDate(localTodayStr);
    setSettleNotes('');
    setSettleModalOpen(true);
  };

  const handleSaveCommissionPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleSalesman) return;
    const amt = parseFloat(settlePayAmount);
    if (isNaN(amt) || amt <= 0) {
      showFeedback('error', 'Please enter a valid payment amount greater than 0.');
      return;
    }

    const localTodayStr = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    storage.addStaffCommissionPayment({
      shopId: settleSalesman.shopId || storage.getActiveShopId(),
      salesmanId: settleSalesman.id,
      salesmanName: settleSalesman.name,
      month: settleMonth || selectedMonth,
      amount: amt,
      paymentDate: settlePaymentDate || localTodayStr,
      notes: settleNotes.trim() || undefined,
    });

    showFeedback(
      'success',
      `Commission payment of ${formatBHD(amt)} for ${settleSalesman.name} (${settleMonth || selectedMonth}) successfully recorded.`
    );
    setSettleModalOpen(false);
  };

  // Payment History Handlers
  const handleOpenPaymentHistory = (row: typeof monthlyReportData[0]) => {
    setPaymentHistorySalesman(row.salesman);
    setPaymentHistoryMonth(selectedMonth);
    setPaymentHistoryModalOpen(true);
  };

  const handleDeleteCommissionPayment = (paymentId: string, amount: number) => {
    setPendingDeleteAction({ type: 'commission_payment', paymentId, amount });
  };

  const handleExportReportCsv = () => {
    const headers = [
      'Staff Name',
      'Phone',
      'CPR / ID',
      'Month',
      'Monthly Salary (BHD)',
      'Earned Commission (BHD)',
      'Commission Paid (BHD)',
      'Commission Unpaid (BHD)',
      'Total Salary + Earned Commission (BHD)',
      'Commission Model'
    ];

    const rows = filteredMonthlyReportData.map((row) => [
      `"${row.salesman.name.replace(/"/g, '""')}"`,
      `"${(row.salesman.phone || '').replace(/"/g, '""')}"`,
      `"${(row.salesman.nationalId || '').replace(/"/g, '""')}"`,
      `"${selectedMonth}"`,
      row.monthlySalary.toFixed(3),
      row.earnedCommission.toFixed(3),
      row.commissionPaid.toFixed(3),
      row.commissionUnpaid.toFixed(3),
      row.totalSalaryPlusEarnedCommission.toFixed(3),
      `"${row.commissionInfo.description.replace(/"/g, '""')}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `staff_salary_commission_report_${selectedMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const getResolvedShopPdfMeta = (targetShopId?: string) => {
    const activeShopId = targetShopId || storage.getActiveShopId();
    const shopSettings = storage.getShopSettings(activeShopId);
    const allShops = storage.getAllShopsRaw();
    const currentShop = allShops.find((s) => s.id === activeShopId);

    return {
      shopName:
        shopSettings?.storeName || shopSettings?.shopName || currentShop?.name || '',
      shopLocation:
        shopSettings?.address || shopSettings?.location || currentShop?.location || '',
      shopPhone: shopSettings?.phone || currentShop?.phone || '',
      shopCr: shopSettings?.crNumber || currentShop?.crNumber || '',
      shopVatNumber: shopSettings?.vatNumber || currentShop?.vatNumber || '',
      logoUrl: shopSettings?.logoUrl || shopSettings?.logo,
    };
  };

  const getSelectedMonthBounds = () => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const year = parseInt(yearStr, 10) || new Date().getFullYear();
    const mon = parseInt(monthStr, 10) || new Date().getMonth() + 1;
    const startDate = `${year}-${String(mon).padStart(2, '0')}-01`;
    const lastDay = new Date(year, mon, 0).getDate();
    const endDate = `${year}-${String(mon).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { startDate, endDate };
  };

  const handleDownloadReportPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      const shopMeta = getResolvedShopPdfMeta();
      const { startDate, endDate } = getSelectedMonthBounds();

      // Get all commission payments in this month
      const allPaymentsInMonth = storage.getStaffCommissionPayments(undefined, selectedMonth);

      await downloadStaffCommissionPdf({
        ...shopMeta,
        month: selectedMonth,
        startDate,
        endDate,
        generatedByName: activeUser?.name || 'Shop Administrator',
        reportRows: filteredMonthlyReportData,
        allPaymentsInMonth,
        totals: monthlyReportTotals,
      });

      showFeedback(
        'success',
        `Staff Monthly Salary & Commission Report PDF for ${selectedMonth} downloaded successfully.`
      );
    } catch (err) {
      console.error('Failed to generate PDF', err);
      showFeedback('error', 'Failed to generate PDF. Please try again.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadSingleStaffReportPdf = async (row: typeof monthlyReportData[0]) => {
    try {
      setIsGeneratingPdf(true);
      const shopMeta = getResolvedShopPdfMeta(row.salesman.shopId);
      const { startDate, endDate } = getSelectedMonthBounds();
      const safeStaff = row.salesman.name.replace(/[\s/\\:]+/g, '_');

      await downloadStaffCommissionPdf(
        {
          ...shopMeta,
          month: selectedMonth,
          startDate,
          endDate,
          generatedByName: activeUser?.name || 'Shop Administrator',
          reportRows: [row],
          allPaymentsInMonth: row.payments,
          totals: {
            totalSalary: row.monthlySalary,
            totalEarnedCommission: row.earnedCommission,
            totalCommissionPaid: row.commissionPaid,
            totalCommissionUnpaid: row.commissionUnpaid,
            totalCombined: row.totalSalaryPlusEarnedCommission,
          },
        },
        `Staff_Salary_Commission_${safeStaff}_${selectedMonth}.pdf`
      );

      showFeedback(
        'success',
        `Monthly Salary & Commission PDF for ${row.salesman.name} (${selectedMonth}) downloaded successfully.`
      );
    } catch (err) {
      console.error('Failed to generate single staff PDF', err);
      showFeedback('error', 'Failed to generate staff PDF. Please try again.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const openAddModal = () => {
    setEditingSalesman(null);
    setFormName('');
    setFormPhone('');
    setFormEmail('');
    setFormNationalId('');
    setFormMonthlySalary('');
    setFormCommissionType('none');
    setFormCommissionRate('');
    setFormProfitBlockSize('');
    setFormCommissionPerBlock('');
    setFormOpeningBalance('');
    setFormNotes('');
    setFormActive(true);
    setAddModalOpen(true);
  };

  const openEditModal = (sm: Salesman) => {
    setEditingSalesman(sm);
    setFormName(sm.name);
    setFormPhone(sm.phone || '');
    setFormEmail(sm.email || '');
    setFormNationalId(sm.nationalId || '');
    setFormMonthlySalary(sm.monthlySalary !== undefined && sm.monthlySalary > 0 ? String(sm.monthlySalary) : '');

    const resolvedType: StaffCommissionType =
      sm.commissionType || (sm.commissionRate && sm.commissionRate > 0 ? 'percentage' : 'none');
    setFormCommissionType(resolvedType);
    setFormCommissionRate(sm.commissionRate !== undefined ? String(sm.commissionRate) : '');
    setFormProfitBlockSize(sm.profitBlockSize !== undefined ? String(sm.profitBlockSize) : '');
    setFormCommissionPerBlock(sm.commissionPerBlock !== undefined ? String(sm.commissionPerBlock) : '');

    setFormOpeningBalance(sm.openingBalance !== undefined ? String(sm.openingBalance) : '');
    setFormNotes(sm.notes || '');
    setFormActive(sm.active);
    setAddModalOpen(true);
  };

  const handleSaveSalesman = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      showFeedback('error', 'Salesman name is required.');
      return;
    }
    if (!formPhone.trim()) {
      showFeedback('error', 'Salesman phone number is required.');
      return;
    }

    const openingBal = Math.max(0, parseFloat(formOpeningBalance) || 0);
    const salaryVal = formMonthlySalary.trim() ? parseFloat(formMonthlySalary) : undefined;
    const monthlySalary = typeof salaryVal === 'number' && !isNaN(salaryVal) && salaryVal >= 0 ? salaryVal : undefined;

    let commType: StaffCommissionType = formCommissionType;
    let commRate: number | undefined = undefined;
    let blockSize: number | undefined = undefined;
    let perBlock: number | undefined = undefined;

    if (commType === 'percentage') {
      const parsedRate = formCommissionRate.trim() ? parseFloat(formCommissionRate) : undefined;
      if (typeof parsedRate === 'number' && !isNaN(parsedRate) && parsedRate > 0) {
        commRate = parsedRate;
      } else {
        commType = 'none';
      }
    } else if (commType === 'fixed_block') {
      const parsedBlockSize = formProfitBlockSize.trim() ? parseFloat(formProfitBlockSize) : undefined;
      const parsedPerBlock = formCommissionPerBlock.trim() ? parseFloat(formCommissionPerBlock) : undefined;
      if (
        typeof parsedBlockSize === 'number' &&
        !isNaN(parsedBlockSize) &&
        parsedBlockSize > 0 &&
        typeof parsedPerBlock === 'number' &&
        !isNaN(parsedPerBlock) &&
        parsedPerBlock > 0
      ) {
        blockSize = parsedBlockSize;
        perBlock = parsedPerBlock;
      } else {
        commType = 'none';
      }
    }

    const payload = {
      name: formName.trim(),
      phone: formPhone.trim(),
      email: formEmail.trim() || undefined,
      nationalId: formNationalId.trim() || undefined,
      monthlySalary,
      commissionType: commType,
      commissionRate: commRate,
      profitBlockSize: blockSize,
      commissionPerBlock: perBlock,
      openingBalance: openingBal,
      notes: formNotes.trim() || undefined,
      active: formActive,
    };

    if (editingSalesman) {
      storage.updateSalesman(editingSalesman.id, payload);
      showFeedback('success', `Staff member "${formName.trim()}" updated successfully.`);
    } else {
      const created = storage.addSalesman(payload);
      showFeedback('success', `New Field Staff "${created.name}" registered successfully.`);
    }

    setAddModalOpen(false);
  };

  const handleToggleStatus = (sm: Salesman) => {
    const updated = storage.toggleSalesmanStatus(sm.id);
    showFeedback(
      'success',
      `Salesman "${updated.name}" is now ${updated.active ? 'Active' : 'Inactive'}.`
    );
  };

  const handleDeleteSalesman = (sm: Salesman) => {
    setPendingDeleteAction({ type: 'salesman', salesman: sm });
  };

  const handleConfirmPendingDeleteAction = () => {
    if (!pendingDeleteAction || isDeletingRecord || deletingRecordRef.current) return;
    deletingRecordRef.current = true;
    setIsDeletingRecord(true);
    try {
      if (pendingDeleteAction.type === 'salesman') {
        const sm = pendingDeleteAction.salesman;
        const res = storage.deleteSalesman(sm.id);
        if (!res.success) {
          showFeedback('error', res.error || 'Cannot delete salesman.');
        } else {
          showFeedback('success', `Salesman "${sm.name}" removed successfully.`);
          if (selectedSalesmanForHistory?.id === sm.id) {
            setSelectedSalesmanForHistory(null);
          }
        }
      } else if (pendingDeleteAction.type === 'handover') {
        const { salesmanId, handover } = pendingDeleteAction;
        storage.deleteCashHandover(salesmanId, handover.id);
        showFeedback(
          'success',
          `Handover record deleted. ${formatBHD(handover.amount)} restored to Salesman Hand Cash.`
        );
      } else if (pendingDeleteAction.type === 'commission_payment') {
        const { paymentId, amount } = pendingDeleteAction;
        const res = storage.deleteStaffCommissionPayment(paymentId);
        if (res.success) {
          showFeedback(
            'success',
            `Commission payment of ${formatBHD(amount)} deleted. Unpaid balance restored.`
          );
        } else {
          showFeedback('error', res.error || 'Failed to delete payment');
        }
      }
      setPendingDeleteAction(null);
    } finally {
      deletingRecordRef.current = false;
      setIsDeletingRecord(false);
    }
  };

  // Open Handover creation modal
  const openHandoverModal = (sm: Salesman) => {
    const stats = storage.getSalesmanStats(sm.id);
    setHandoverModalSalesman(sm);
    setHandoverAmount(stats.currentHandCash > 0 ? stats.currentHandCash.toFixed(3) : '');
    const now = new Date();
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setHandoverDate(localIso);
    setHandoverReceivedBy(activeUser?.name || 'Shop Admin');
    setHandoverNotes('');
  };

  // Submit Handover creation
  const handleSaveHandover = (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverModalSalesman) return;
    const amountNum = parseFloat(handoverAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      showFeedback('error', 'Enter a valid handover amount.');
      return;
    }

    const availableHandCash = storage.getSalesmanStats(handoverModalSalesman.id).currentHandCash;
    if (amountNum > availableHandCash + 0.0005) {
      showFeedback(
        'error',
        `Handover amount (${formatBHD(amountNum)}) cannot exceed ${handoverModalSalesman.name}'s current hand cash (${formatBHD(availableHandCash)}).`
      );
      return;
    }

    const formattedDate = handoverDate ? handoverDate.replace('T', ' ') : undefined;

    try {
      storage.addCashHandover(handoverModalSalesman.id, {
        amount: amountNum,
        date: formattedDate,
        receivedBy: handoverReceivedBy.trim() || 'Shop Admin',
        notes: handoverNotes.trim() || undefined,
      });

      showFeedback(
        'success',
        `Recorded cash handover of ${formatBHD(amountNum)} from ${handoverModalSalesman.name}. Main Shop Cash increased by ${formatBHD(amountNum)}.`
      );
      setHandoverModalSalesman(null);
    } catch (err: any) {
      showFeedback('error', err?.message || 'Failed to record cash handover.');
    }
  };

  // Open Handover edit modal
  const openEditHandoverModal = (salesmanId: string, handover: CashHandover) => {
    if (!canEditHandovers) {
      showFeedback('error', 'Permission Denied: Your role cannot edit Cash Handover records.');
      return;
    }
    setEditingHandoverSalesmanId(salesmanId);
    setEditingHandover(handover);
    setEditHandoverAmount(handover.amount.toFixed(3));
    setEditHandoverDate(handover.date.replace(' ', 'T').slice(0, 16));
    setEditHandoverReceivedBy(handover.receivedBy);
    setEditHandoverNotes(handover.notes || '');
  };

  // Submit Handover correction (Admin only)
  const handleSaveEditedHandover = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHandoverSalesmanId || !editingHandover) return;
    const amountNum = parseFloat(editHandoverAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      showFeedback('error', 'Enter a valid handover amount.');
      return;
    }

    const stats = storage.getSalesmanStats(editingHandoverSalesmanId);
    const maxAllowed = Number((stats.currentHandCash + (editingHandover.amount || 0)).toFixed(3));
    if (amountNum > maxAllowed + 0.0005) {
      showFeedback(
        'error',
        `Corrected handover amount (${formatBHD(amountNum)}) cannot exceed available hand cash (${formatBHD(maxAllowed)}).`
      );
      return;
    }

    const formattedDate = editHandoverDate ? editHandoverDate.replace('T', ' ') : undefined;

    try {
      storage.updateCashHandover(editingHandoverSalesmanId, editingHandover.id, {
        amount: amountNum,
        date: formattedDate,
        receivedBy: editHandoverReceivedBy.trim() || 'Shop Admin',
        notes: editHandoverNotes.trim() || undefined,
      });

      showFeedback(
        'success',
        `Handover record corrected to ${formatBHD(amountNum)}. Main Shop Cash and Salesman Hand Cash updated.`
      );
      setEditingHandover(null);
      setEditingHandoverSalesmanId(null);
    } catch (err: any) {
      showFeedback('error', err?.message || 'Failed to update cash handover.');
    }
  };

  // Delete Handover record
  const handleDeleteHandover = (salesmanId: string, handover: CashHandover) => {
    if (!canDeleteHandover) {
      showFeedback('error', 'Permission Denied: Your role cannot delete Cash Handover records.');
      return;
    }
    setPendingDeleteAction({ type: 'handover', salesmanId, handover });
  };

  const openSalesmanHistoryModal = (sm: Salesman, initialTab: 'sales' | 'handovers') => {
    setSelectedSalesmanForHistory(sm);
    setHistoryActiveTab(initialTab);
    setHistoryDatePreset('all');
    setHistoryStartDate('');
    setHistoryEndDate('');
    setHistorySearchTerm('');
    setHistoryPaymentFilter('all');
  };

  // Selected salesman details for history drilldown (respects selected date range)
  const activeSalesmanStats = useMemo(() => {
    if (!selectedSalesmanForHistory) return null;
    return storage.getSalesmanStats(selectedSalesmanForHistory.id, {
      preset: historyDatePreset,
      startDate: historyStartDate || undefined,
      endDate: historyEndDate || undefined,
    });
  }, [
    selectedSalesmanForHistory,
    historyDatePreset,
    historyStartDate,
    historyEndDate,
    state.sales,
    state.salesmen,
    state.payments,
    storage,
  ]);

  const filteredHistorySales = useMemo(() => {
    if (!activeSalesmanStats) return [] as Sale[];
    const q = historySearchTerm.trim().toLowerCase();

    return activeSalesmanStats.sales.filter((s) => {
      if (q) {
        const matchInv = (s.invoiceNumber || '').toLowerCase().includes(q);
        const matchCust = (s.customerName || '').toLowerCase().includes(q);
        const matchPhone = (s.customerPhone || '').toLowerCase().includes(q);
        const matchItem = (s.items || []).some((it) =>
          (it.productName || '').toLowerCase().includes(q)
        );
        if (!matchInv && !matchCust && !matchPhone && !matchItem) return false;
      }

      if (historyPaymentFilter === 'paid') {
        if ((s.dueAmount || 0) > 0.0001) return false;
      } else if (historyPaymentFilter === 'due') {
        if (!((s.dueAmount || 0) > 0.0001 && (s.paidAmount || 0) <= 0.0001)) return false;
      } else if (historyPaymentFilter === 'partial') {
        if (!((s.dueAmount || 0) > 0.0001 && (s.paidAmount || 0) > 0.0001)) return false;
      } else if (historyPaymentFilter !== 'all') {
        if (s.paymentMethod !== historyPaymentFilter) return false;
      }

      return true;
    });
  }, [activeSalesmanStats, historySearchTerm, historyPaymentFilter]);

  const filteredHistoryMetrics = useMemo(() => {
    if (!selectedSalesmanForHistory || !activeSalesmanStats) {
      return {
        totalInvoices: 0,
        totalSales: 0,
        grossProfit: 0,
        earnedCommission: 0,
        commissionDescription: '',
      };
    }

    const totalSales = Number(
      filteredHistorySales.reduce((sum, s) => sum + (s.grandTotal || 0), 0).toFixed(3)
    );
    const grossProfit = Number(
      filteredHistorySales.reduce((sum, s) => sum + getSaleProfit(s), 0).toFixed(3)
    );
    const commInfo = calculateStaffProfitCommission(selectedSalesmanForHistory, grossProfit);

    return {
      totalInvoices: filteredHistorySales.length,
      totalSales,
      grossProfit,
      earnedCommission: commInfo.earnedCommission,
      commissionDescription: commInfo.description,
    };
  }, [selectedSalesmanForHistory, activeSalesmanStats, filteredHistorySales]);

  const getHistoryDateRangeLabel = () => {
    switch (historyDatePreset) {
      case 'today':
        return 'Today';
      case 'yesterday':
        return 'Yesterday';
      case 'this_week':
        return 'This Week';
      case 'this_month':
        return 'This Month';
      case 'this_year':
        return 'This Year';
      case 'custom':
        if (historyStartDate || historyEndDate) {
          return `${historyStartDate || '...'} to ${historyEndDate || '...'}`;
        }
        return 'Custom Range';
      default:
        return 'All Time';
    }
  };

  const handleDownloadSalesHistoryPdf = async () => {
    if (!selectedSalesmanForHistory || !activeSalesmanStats) return;
    try {
      setIsGeneratingHistoryPdf(true);
      const shopMeta = getResolvedShopPdfMeta(selectedSalesmanForHistory.shopId);
      const filterParts: string[] = [];
      if (historySearchTerm.trim()) {
        filterParts.push(`Search: "${historySearchTerm.trim()}"`);
      }
      if (historyPaymentFilter !== 'all') {
        filterParts.push(`Payment: ${historyPaymentFilter.replace('_', ' ').toUpperCase()}`);
      }

      await downloadStaffSalesHistoryPdf({
        ...shopMeta,
        salesman: selectedSalesmanForHistory,
        sales: filteredHistorySales,
        dateRangeLabel: getHistoryDateRangeLabel(),
        filterSummary: filterParts.length > 0 ? filterParts.join(' | ') : undefined,
        currentHandCash: activeSalesmanStats.currentHandCash,
        generatedByName: activeUser?.name || 'Shop Administrator',
      });

      showFeedback(
        'success',
        `Sales History PDF for ${selectedSalesmanForHistory.name} (${getHistoryDateRangeLabel()}) downloaded successfully.`
      );
    } catch (err) {
      console.error('Failed to generate staff sales history PDF', err);
      showFeedback('error', 'Failed to generate Sales History PDF. Please try again.');
    } finally {
      setIsGeneratingHistoryPdf(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Alert */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between shadow-md animate-in fade-in slide-in-from-top-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
              : 'bg-rose-50 text-rose-900 border-rose-300'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-700 p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-xs">
              <Briefcase className="w-5 h-5" />
            </div>
            <h1 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
              Field Sales &amp; Cash Handover Ledger
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time tracking of Field Salesmen Hand Cash, Collections, and Main Shop Cash Handovers
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onOpenNewSale && (
            <button
              type="button"
              id="btn-salesmen-new-sale"
              onClick={onOpenNewSale}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4 text-indigo-600" />
              <span>New Sale / POS</span>
            </button>
          )}

          <button
            type="button"
            id="btn-add-salesman-trigger"
            onClick={openAddModal}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Salesman</span>
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            id="tab-field-sales-ledger"
            onClick={() => setActiveMainTab('field_sales')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              effectiveMainTab === 'field_sales'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            <span>Field Sales &amp; Hand Cash Ledger</span>
          </button>

          {canSalesmenCommissions && (
            <button
              type="button"
              id="tab-salary-commission-report"
              onClick={() => setActiveMainTab('salary_commission')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                effectiveMainTab === 'salary_commission'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Coins className="w-4 h-4" />
              <span>Monthly Salary &amp; Commission Report</span>
            </button>
          )}
        </div>

        {effectiveMainTab === 'salary_commission' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              id="btn-download-staff-report-pdf"
              onClick={handleDownloadReportPdf}
              disabled={isGeneratingPdf}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
              title="Download professional A4 PDF statement"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isGeneratingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              id="btn-export-staff-report-csv"
              onClick={handleExportReportCsv}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-indigo-600" />
              <span>Export CSV</span>
            </button>
          </div>
        )}
      </div>

      {effectiveMainTab === 'field_sales' ? (
        <>
          {/* Cash Synchronization Banner: Main Shop Cash vs Salesmen Hand Cash */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-5 shadow-lg border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                Cash Balances Synchronized
              </span>
              <span className="text-xs text-slate-400">Real-time ledger audit</span>
            </div>
            <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
              Main Shop Cash &amp; Field Salesmen Hand Cash
            </h2>
            <p className="text-xs text-slate-300 max-w-xl">
              Salesmen collect cash on the road. When handed over to the shop, Hand Cash decreases and Main Shop Cash increases without creating duplicate sales or profit.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Main Shop Cash */}
            <div className="bg-white/10 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-300">
                1. Main Shop Cash
              </div>
              <div className="text-xl font-black font-mono text-emerald-300 mt-1">
                {formatBHD(shopCashData.mainShopCash)}
              </div>
              <div className="text-[10px] text-slate-300 mt-0.5">
                Includes {formatBHD(shopCashData.handoversReceived)} from handovers
              </div>
            </div>

            {/* Total Salesmen Hand Cash */}
            <div className="bg-white/10 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-300">
                2. Field Salesmen Hand Cash
              </div>
              <div className="text-xl font-black font-mono text-amber-300 mt-1">
                {formatBHD(shopCashData.totalSalesmenHandCash)}
              </div>
              <div className="text-[10px] text-slate-300 mt-0.5">
                Held by {salesmenList.filter((s) => s.active).length} active agent(s)
              </div>
            </div>

            {/* Total System Cash */}
            <div className="bg-white/10 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
              <div className="text-[10px] uppercase font-bold text-slate-300">
                Total System Cash
              </div>
              <div className="text-xl font-black font-mono text-cyan-300 mt-1">
                {formatBHD(shopCashData.totalSystemCash)}
              </div>
              <div className="text-[10px] text-slate-300 mt-0.5">
                Shop Cash + Agent Hand Cash
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Salesmen */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Field Agents
            </span>
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Briefcase className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-slate-900">
              {aggregateMetrics.activeSalesmen}
              <span className="text-xs font-normal text-slate-400 ml-1">/ {aggregateMetrics.totalSalesmen} total</span>
            </div>
            <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">
              {aggregateMetrics.activeSalesmen} Active on Duty
            </div>
          </div>
        </div>

        {/* Total Field Sales */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Field Sales
            </span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-blue-700 font-mono">
              {formatBHD(aggregateMetrics.totalSales)}
            </div>
            <div className="text-[11px] text-slate-500 font-medium mt-0.5">
              Across {aggregateMetrics.totalInvoices} Invoices
            </div>
          </div>
        </div>

        {/* Cash Collected */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Cash Collected
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Banknote className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-emerald-700 font-mono">
              {formatBHD(aggregateMetrics.totalCashCollected)}
            </div>
            <div className="text-[11px] text-slate-500 font-medium mt-0.5">
              Total Handovers: {formatBHD(aggregateMetrics.totalHandovers)}
            </div>
          </div>
        </div>

        {/* Current Hand Cash */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Hand Cash Held
            </span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-amber-700 font-mono">
              {formatBHD(aggregateMetrics.totalCurrentHandCash)}
            </div>
            <div className="text-[11px] text-amber-700 font-medium mt-0.5">
              Available with field salesmen
            </div>
          </div>
        </div>
      </div>

      {/* Search & Status Filters */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            id="salesmen-search-input"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by salesman name, phone or CPR..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex items-center gap-1.5 self-end sm:self-auto">
          <Filter className="w-3.5 h-3.5 text-slate-400 ml-1" />
          <div className="inline-flex p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({salesmenList.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                statusFilter === 'active'
                  ? 'bg-white text-emerald-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('inactive')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                statusFilter === 'inactive'
                  ? 'bg-white text-slate-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Inactive
            </button>
          </div>
        </div>
      </div>

      {/* Salesmen Cards List */}
      {filteredSalesmen.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-dashed border-slate-300">
          <Briefcase className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800">
            {salesmenList.length === 0 ? 'No Salesmen Registered Yet' : 'No Salesmen Match Your Filter'}
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {salesmenList.length === 0
              ? 'Add your first field sales representative to track road sales, customer dues, and cash collections.'
              : 'Try clearing your search query or switching status filters.'}
          </p>
          {salesmenList.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add First Salesman</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSalesmen.map((sm) => {
            const stats = storage.getSalesmanStats(sm.id);

            return (
              <div
                key={sm.id}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md transition-shadow overflow-hidden flex flex-col justify-between"
              >
                {/* Top Salesman Info: Name & Current Hand Cash Beside Name (Requirement 9) */}
                <div className="p-4 border-b border-slate-100">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="font-extrabold text-slate-900 text-base">
                          {sm.name}
                        </span>

                        {/* Hand Cash Badge beside name */}
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono font-black px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300">
                          Hand Cash: {formatBHD(stats.currentHandCash)}
                        </span>

                        {sm.active ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">
                            Inactive
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col gap-0.5 mt-2 text-xs text-slate-500">
                        <div className="flex items-center gap-1.5 font-mono text-[11px]">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{sm.phone}</span>
                        </div>
                        {sm.email && (
                          <div className="flex items-center gap-1.5 text-[11px] truncate">
                            <Mail className="w-3 h-3 text-slate-400" />
                            <span>{sm.email}</span>
                          </div>
                        )}
                        {sm.nationalId && (
                          <div className="text-[11px] text-slate-400 font-mono">
                            CPR: {sm.nationalId}
                          </div>
                        )}

                        {/* Staff Compensation & Commission Badges */}
                        <div className="flex items-center flex-wrap gap-1 mt-1 pt-1.5 border-t border-slate-100">
                          {sm.monthlySalary && sm.monthlySalary > 0 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <Wallet className="w-2.5 h-2.5 text-indigo-500" />
                              Salary: {formatBHD(sm.monthlySalary)}/mo
                            </span>
                          ) : null}

                          {sm.commissionType === 'fixed_block' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              <Coins className="w-2.5 h-2.5 text-amber-600" />
                              Every {formatBHD(sm.profitBlockSize || 5)} Profit = {formatBHD(sm.commissionPerBlock || 0.5)}
                            </span>
                          ) : sm.commissionType === 'percentage' || (sm.commissionRate && sm.commissionRate > 0) ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <Percent className="w-2.5 h-2.5 text-emerald-600" />
                              {sm.commissionRate}% Profit Comm.
                            </span>
                          ) : !sm.monthlySalary ? (
                            <span className="text-[10px] text-slate-400">No salary / commission</span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(sm)}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                        title="Edit Salesman"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(sm)}
                        className={`p-1.5 rounded-lg cursor-pointer ${
                          sm.active
                            ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                            : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50'
                        }`}
                        title={sm.active ? 'Deactivate Salesman' : 'Activate Salesman'}
                      >
                        {sm.active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSalesman(sm)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Delete (Safe check)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Performance & Financial Figures */}
                <div className="p-4 bg-slate-50/60 space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-white p-2 rounded-xl border border-slate-200">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Total Invoices
                      </span>
                      <span className="text-base font-black text-slate-900 font-mono">
                        {stats.totalInvoices}
                      </span>
                    </div>

                    <div className="bg-white p-2 rounded-xl border border-slate-200">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Total Sales
                      </span>
                      <span className="text-base font-black text-blue-700 font-mono">
                        {formatBHD(stats.totalSales)}
                      </span>
                    </div>
                  </div>

                  {/* Cash Sales, Due Sales, Partial Sales */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Cash Sales:</span>
                      <span className="font-mono font-bold text-slate-900">{formatBHD(stats.cashSales)}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Due Sales (Credit):</span>
                      <span className="font-mono font-bold text-rose-700">{formatBHD(stats.dueSales)}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Partial Sales:</span>
                      <span className="font-mono font-bold text-amber-700">{formatBHD(stats.partialSales)}</span>
                    </div>
                    <div className="flex items-center justify-between text-emerald-800 font-medium pt-1 border-t border-slate-200">
                      <span>Cash Collected:</span>
                      <span className="font-mono font-bold">{formatBHD(stats.cashCollected)}</span>
                    </div>
                  </div>

                  {/* Profit & Commission Performance (Strictly from actual profit, never sales) */}
                  <div className="p-2.5 rounded-xl border bg-gradient-to-r from-emerald-50/70 to-teal-50/70 border-emerald-200/90 space-y-1">
                    {canViewProfitAndCost && (
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-950 flex items-center gap-1">
                          <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                          Actual Gross Profit:
                        </span>
                        <span className="font-mono font-black text-emerald-800 text-xs">
                          {formatBHD(stats.grossProfit)}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 border-t border-emerald-200/60">
                      <span className="text-[11px] font-bold text-teal-950 flex items-center gap-1">
                        <Coins className="w-3.5 h-3.5 text-teal-600" />
                        Earned Commission:
                      </span>
                      <span className="font-mono font-black text-teal-800 text-xs">
                        {formatBHD(stats.earnedCommission)}
                      </span>
                    </div>

                    <div className="text-[9.5px] text-emerald-700/80 italic pt-0.5">
                      {stats.commissionInfo.description}
                    </div>
                  </div>

                  {/* Hand Cash Box & Handover Trigger (Requirements 1, 5, 7) */}
                  <div className="p-3 rounded-xl border bg-amber-50/90 border-amber-300 text-amber-950 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase font-bold tracking-wider block text-amber-800">
                        Current Hand Cash
                      </span>
                      <span className="text-base font-black font-mono">
                        {formatBHD(stats.currentHandCash)}
                      </span>
                      <span className="text-[10px] text-amber-700 block mt-0.5">
                        Handovers: {formatBHD(stats.totalHandovers)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openHandoverModal(sm)}
                      className="px-3 py-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl transition-colors cursor-pointer shadow-xs"
                      title="Record Cash Handover to Shop"
                    >
                      Cash Handover
                    </button>
                  </div>
                </div>

                {/* Footer Drilldown Button */}
                <div className="p-3 bg-white border-t border-slate-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => openSalesmanHistoryModal(sm, 'handovers')}
                    className="text-xs font-semibold text-slate-600 hover:text-indigo-600 transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5 text-slate-400" />
                    <span>Handovers ({stats.handovers.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openSalesmanHistoryModal(sm, 'sales')}
                    className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
                  >
                    <span>Sales History ({stats.totalInvoices})</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      ) : (
        <div className="space-y-6">
          {/* Month Selection & Filters */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              {/* Month Selector */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-indigo-600" />
                  Reporting Month:
                </span>
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    title="Previous Month"
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="month"
                    id="staff-report-month-input"
                    value={selectedMonth}
                    onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                    className="px-2.5 py-1 text-xs font-bold text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    title="Next Month"
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                {selectedMonth === currentMonthStr && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Current Month
                  </span>
                )}
              </div>

              {/* Filters: Staff & Search */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative min-w-[200px]">
                  <Filter className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <select
                    id="staff-report-member-filter"
                    value={reportStaffFilter}
                    onChange={(e) => setReportStaffFilter(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-700 cursor-pointer"
                  >
                    <option value="all">All Staff Members ({salesmenList.length})</option>
                    {salesmenList.map((sm) => (
                      <option key={sm.id} value={sm.id}>
                        {sm.name} {sm.phone ? `(${sm.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative min-w-[220px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    id="staff-report-search-input"
                    value={reportSearchTerm}
                    onChange={(e) => setReportSearchTerm(e.target.value)}
                    placeholder="Search staff name, phone or CPR..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800"
                  />
                </div>
              </div>
            </div>

            {/* Formula & Policy banner */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5 text-xs text-slate-600">
              <Award className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-bold text-slate-800">Formula &amp; Ledger Rules:</span>{' '}
                <span className="font-semibold text-indigo-700">Total Payable = Monthly Salary + Earned Commission</span>.{' '}
                Commission is strictly calculated from the staff member&apos;s actual monthly gross profit (Sales − Cost), never total sales.{' '}
                Unconfigured salary or commission defaults to 0.000 BHD. Commission settlements are maintained separately without altering shop sales, profit, cash, bank, or inventory accounts.
              </div>
            </div>
          </div>

          {/* 5 Executive Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
            {/* Total Monthly Salary */}
            <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  1. Monthly Salary
                </span>
                <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Wallet className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2">
                <div className="text-xl sm:text-2xl font-black text-indigo-700 font-mono">
                  {formatBHD(monthlyReportTotals.totalSalary)}
                </div>
                <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                  Fixed base salary
                </div>
              </div>
            </div>

            {/* Total Earned Commission */}
            <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  2. Earned Commission
                </span>
                <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Coins className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2">
                <div className="text-xl sm:text-2xl font-black text-amber-700 font-mono">
                  {formatBHD(monthlyReportTotals.totalEarnedCommission)}
                </div>
                <div className="text-[11px] text-amber-600 font-medium mt-0.5">
                  From actual profit
                </div>
              </div>
            </div>

            {/* Total Commission Paid */}
            <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  3. Commission Paid
                </span>
                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2">
                <div className="text-xl sm:text-2xl font-black text-emerald-700 font-mono">
                  {formatBHD(monthlyReportTotals.totalCommissionPaid)}
                </div>
                <div className="text-[11px] text-emerald-600 font-medium mt-0.5">
                  Settled this month
                </div>
              </div>
            </div>

            {/* Total Commission Unpaid */}
            <div className="p-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  4. Commission Unpaid
                </span>
                <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                  <AlertCircle className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2">
                <div className="text-xl sm:text-2xl font-black text-rose-700 font-mono">
                  {formatBHD(monthlyReportTotals.totalCommissionUnpaid)}
                </div>
                <div className="text-[11px] text-rose-600 font-medium mt-0.5">
                  Pending settlement
                </div>
              </div>
            </div>

            {/* Total Salary + Earned Commission */}
            <div className="p-4 bg-gradient-to-br from-indigo-900 via-slate-900 to-indigo-950 text-white rounded-2xl shadow-md border border-indigo-950 flex flex-col justify-between col-span-2 md:col-span-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                  5. Total (Salary + Comm)
                </span>
                <div className="w-7 h-7 rounded-lg bg-white/10 text-emerald-400 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2">
                <div className="text-xl sm:text-2xl font-black text-emerald-300 font-mono">
                  {formatBHD(monthlyReportTotals.totalCombined)}
                </div>
                <div className="text-[10px] text-indigo-200 font-medium mt-0.5">
                  Salary + Earned Commission
                </div>
              </div>
            </div>
          </div>

          {/* Detailed Table */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-indigo-600" />
                  Staff Monthly Salary &amp; Commission Breakdown ({selectedMonth})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Transparent itemization of monthly salary, profit-based commission, settled payments, and outstanding balances
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  id="btn-download-staff-report-pdf-table"
                  onClick={handleDownloadReportPdf}
                  disabled={isGeneratingPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                  title="Download professional A4 PDF statement"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isGeneratingPdf ? 'Generating PDF...' : 'Download A4 PDF'}</span>
                </button>
                <div className="text-xs text-slate-500 font-mono">
                  Showing {filteredMonthlyReportData.length} staff member(s)
                </div>
              </div>
            </div>

            {filteredMonthlyReportData.length === 0 ? (
              <div className="p-12 text-center">
                <Coins className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <h3 className="text-sm font-bold text-slate-800">No Staff Records Match Filter</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  {salesmenList.length === 0
                    ? 'No staff members have been added to this shop yet.'
                    : 'Try clearing your search query or selecting All Staff Members.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Staff Member</th>
                      <th className="py-3 px-4 text-right">Monthly Salary</th>
                      <th className="py-3 px-4">Commission Model</th>
                      <th className="py-3 px-4 text-right">Month Sales &amp; Profit</th>
                      <th className="py-3 px-4 text-right">Earned Commission</th>
                      <th className="py-3 px-4 text-right">Paid</th>
                      <th className="py-3 px-4 text-right">Unpaid</th>
                      <th className="py-3 px-4 text-right bg-indigo-50/50">Total (Salary + Comm)</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMonthlyReportData.map((row) => (
                      <tr key={row.salesman.id} className="hover:bg-slate-50/80 transition-colors">
                        {/* Staff Member */}
                        <td className="py-3.5 px-4">
                          <div className="font-extrabold text-slate-900 text-sm">
                            {row.salesman.name}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 font-mono">
                            {row.salesman.phone && <span>{row.salesman.phone}</span>}
                            {row.salesman.nationalId && <span>• CPR: {row.salesman.nationalId}</span>}
                          </div>
                        </td>

                        {/* Monthly Salary */}
                        <td className="py-3.5 px-4 text-right">
                          {row.monthlySalary > 0 ? (
                            <span className="font-mono font-bold text-indigo-700 text-sm">
                              {formatBHD(row.monthlySalary)}
                            </span>
                          ) : (
                            <span className="font-mono text-slate-400 text-xs">0.000 BD</span>
                          )}
                        </td>

                        {/* Commission Model */}
                        <td className="py-3.5 px-4">
                          {row.salesman.commissionType === 'fixed_block' ? (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md text-[11px]">
                              <Coins className="w-3 h-3 text-amber-600" />
                              Every {formatBHD(row.salesman.profitBlockSize || 5)} Profit = {formatBHD(row.salesman.commissionPerBlock || 0.5)}
                            </span>
                          ) : row.salesman.commissionType === 'percentage' || (row.salesman.commissionRate && row.salesman.commissionRate > 0) ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md text-[11px]">
                              <Percent className="w-3 h-3 text-emerald-600" />
                              {row.salesman.commissionRate}% of Profit
                            </span>
                          ) : (
                            <span className="text-slate-400 text-xs italic">Unconfigured (0.000 BD)</span>
                          )}
                        </td>

                        {/* Month Sales & Profit */}
                        <td className="py-3.5 px-4 text-right font-mono">
                          <div className="text-slate-800 font-semibold">
                            Sales: {formatBHD(row.stats.totalSales)}
                          </div>
                          {canViewProfitAndCost && (
                            <div className="text-emerald-700 font-bold text-[11px]">
                              Profit: {formatBHD(row.stats.grossProfit)}
                            </div>
                          )}
                        </td>

                        {/* Earned Commission */}
                        <td className="py-3.5 px-4 text-right">
                          {row.earnedCommission > 0 ? (
                            <span className="font-mono font-black text-amber-800 text-sm">
                              {formatBHD(row.earnedCommission)}
                            </span>
                          ) : (
                            <span className="font-mono text-slate-400 text-xs">0.000 BD</span>
                          )}
                        </td>

                        {/* Commission Paid */}
                        <td className="py-3.5 px-4 text-right">
                          {row.commissionPaid > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleOpenPaymentHistory(row)}
                              className="font-mono font-bold text-emerald-700 hover:text-emerald-900 underline cursor-pointer text-xs"
                              title="Click to view payment history"
                            >
                              {formatBHD(row.commissionPaid)}
                            </button>
                          ) : (
                            <span className="font-mono text-slate-400 text-xs">0.000 BD</span>
                          )}
                        </td>

                        {/* Commission Unpaid */}
                        <td className="py-3.5 px-4 text-right">
                          {row.commissionUnpaid > 0 ? (
                            <span className="inline-flex items-center gap-1 font-mono font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-lg text-xs">
                              {formatBHD(row.commissionUnpaid)}
                            </span>
                          ) : (
                            <span className="font-mono text-slate-400 text-xs">0.000 BD</span>
                          )}
                        </td>

                        {/* Total (Salary + Earned Commission) */}
                        <td className="py-3.5 px-4 text-right bg-indigo-50/50">
                          <div className="font-mono font-black text-indigo-950 text-sm">
                            {formatBHD(row.totalSalaryPlusEarnedCommission)}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                            {formatBHD(row.monthlySalary)} + {formatBHD(row.earnedCommission)}
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenSettleModal(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition-colors cursor-pointer"
                            >
                              <Coins className="w-3.5 h-3.5" />
                              <span>Settle / Pay</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDownloadSingleStaffReportPdf(row)}
                              disabled={isGeneratingPdf}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                              title={`Download ${row.salesman.name}'s Monthly Salary & Item-Wise Commission PDF`}
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenPaymentHistory(row)}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                              title="Payment History"
                            >
                              <Receipt className="w-3.5 h-3.5" />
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

      {/* DETAILED SALESMAN HISTORY MODAL (Requirements 10 & 11) */}
      {selectedSalesmanForHistory && activeSalesmanStats && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
            {/* Modal Header: Salesman name with Current Hand Cash beside name */}
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-xs">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center flex-wrap gap-2">
                    <h2 className="text-lg font-black text-slate-900">
                      {selectedSalesmanForHistory.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 text-xs font-mono font-black px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300">
                      Current Hand Cash: {formatBHD(activeSalesmanStats.currentHandCash)}
                    </span>
                    {selectedSalesmanForHistory.active ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        Active Field Agent
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                        Inactive
                      </span>
                    )}
                  </div>
                  <div className="flex items-center flex-wrap gap-2 text-xs text-slate-500 mt-1">
                    <span>Phone: {selectedSalesmanForHistory.phone}</span>
                    {selectedSalesmanForHistory.nationalId && (
                      <span>• CPR: {selectedSalesmanForHistory.nationalId}</span>
                    )}
                    {selectedSalesmanForHistory.monthlySalary && selectedSalesmanForHistory.monthlySalary > 0 ? (
                      <span className="inline-flex items-center gap-1 font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md text-[11px]">
                        <Wallet className="w-3 h-3 text-indigo-500" />
                        Salary: {formatBHD(selectedSalesmanForHistory.monthlySalary)}/mo
                      </span>
                    ) : null}
                    {selectedSalesmanForHistory.commissionType === 'fixed_block' ? (
                      <span className="inline-flex items-center gap-1 font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md text-[11px]">
                        <Coins className="w-3 h-3 text-amber-600" />
                        Every {formatBHD(selectedSalesmanForHistory.profitBlockSize || 5)} Profit = {formatBHD(selectedSalesmanForHistory.commissionPerBlock || 0.5)}
                      </span>
                    ) : selectedSalesmanForHistory.commissionType === 'percentage' || (selectedSalesmanForHistory.commissionRate && selectedSalesmanForHistory.commissionRate > 0) ? (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md text-[11px]">
                        <Percent className="w-3 h-3 text-emerald-600" />
                        {selectedSalesmanForHistory.commissionRate}% Profit Commission
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">• No commission configured</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  id="btn-download-staff-sales-history-pdf"
                  onClick={handleDownloadSalesHistoryPdf}
                  disabled={isGeneratingHistoryPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  title="Download complete item-wise sales history PDF (respecting active date range and filters)"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isGeneratingHistoryPdf ? 'Generating...' : 'Download PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openHandoverModal(selectedSalesmanForHistory)}
                  className="px-3 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  Record Handover
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSalesmanForHistory(null)}
                  className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200/60 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Core Hand Cash & Performance Summary Cards (Requirement 10) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 p-4 bg-slate-100/70 border-b border-slate-200 text-xs">
              {/* 1. Opening / Previous Hand Cash */}
              <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Opening Hand Cash
                </span>
                <span className="text-sm font-black text-slate-800 font-mono mt-0.5 block">
                  {formatBHD(activeSalesmanStats.openingHandCash)}
                </span>
                <span className="text-[10px] text-slate-400 mt-0.5 block">Carried forward</span>
              </div>

              {/* 2. Cash Collected */}
              <div className="bg-white p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/20 shadow-2xs">
                <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                  Cash Collected (+)
                </span>
                <span className="text-sm font-black text-emerald-700 font-mono mt-0.5 block">
                  {formatBHD(activeSalesmanStats.cashCollected)}
                </span>
                <span className="text-[10px] text-emerald-600 mt-0.5 block">{getHistoryDateRangeLabel()}</span>
              </div>

              {/* 3. Total Handovers */}
              <div className="bg-white p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/20 shadow-2xs">
                <span className="text-[10px] font-bold text-indigo-800 uppercase tracking-wider block">
                  Handovers (-)
                </span>
                <span className="text-sm font-black text-indigo-700 font-mono mt-0.5 block">
                  {formatBHD(activeSalesmanStats.totalHandovers)}
                </span>
                <span className="text-[10px] text-indigo-600 mt-0.5 block">Transferred to shop</span>
              </div>

              {/* 4. Current Hand Cash */}
              <div className="bg-white p-2.5 rounded-xl border border-amber-300 bg-amber-50/40 shadow-2xs">
                <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider block">
                  Current Hand Cash
                </span>
                <span className="text-sm font-black text-amber-800 font-mono mt-0.5 block">
                  {formatBHD(activeSalesmanStats.currentHandCash)}
                </span>
                <span className="text-[10px] text-amber-700 mt-0.5 block">Held in hand</span>
              </div>

              {/* 5. Actual Gross Profit */}
              {canViewProfitAndCost && (
                <div className="bg-white p-2.5 rounded-xl border border-teal-200 bg-teal-50/20 shadow-2xs">
                  <span className="text-[10px] font-bold text-teal-800 uppercase tracking-wider block">
                    Actual Gross Profit
                  </span>
                  <span className="text-sm font-black text-teal-700 font-mono mt-0.5 block">
                    {formatBHD(filteredHistoryMetrics.grossProfit)}
                  </span>
                  <span className="text-[10px] text-teal-600 mt-0.5 block">Sales − COGS</span>
                </div>
              )}

              {/* 6. Earned Profit Commission */}
              <div className="bg-white p-2.5 rounded-xl border border-purple-200 bg-purple-50/20 shadow-2xs">
                <span className="text-[10px] font-bold text-purple-800 uppercase tracking-wider block">
                  Earned Commission
                </span>
                <span className="text-sm font-black text-purple-700 font-mono mt-0.5 block">
                  {formatBHD(filteredHistoryMetrics.earnedCommission)}
                </span>
                <span className="text-[10px] text-purple-600 mt-0.5 block truncate" title={filteredHistoryMetrics.commissionDescription}>
                  {filteredHistoryMetrics.commissionDescription}
                </span>
              </div>
            </div>

            {/* Date Range & Search/Payment Filters inside History Modal */}
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  <select
                    id="history-date-preset-select"
                    value={historyDatePreset}
                    onChange={(e) => setHistoryDatePreset(e.target.value as any)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="all">All Time</option>
                    <option value="today">Today</option>
                    <option value="yesterday">Yesterday</option>
                    <option value="this_week">This Week</option>
                    <option value="this_month">This Month</option>
                    <option value="this_year">This Year</option>
                    <option value="custom">Custom Date Range</option>
                  </select>
                </div>

                {historyDatePreset === 'custom' && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      id="history-start-date-input"
                      value={historyStartDate}
                      onChange={(e) => setHistoryStartDate(e.target.value)}
                      className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-700"
                    />
                    <span className="text-slate-400">to</span>
                    <input
                      type="date"
                      id="history-end-date-input"
                      value={historyEndDate}
                      onChange={(e) => setHistoryEndDate(e.target.value)}
                      className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-700"
                    />
                  </div>
                )}

                <div className="relative min-w-[190px]">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    id="history-search-input"
                    value={historySearchTerm}
                    onChange={(e) => setHistorySearchTerm(e.target.value)}
                    placeholder="Filter invoice, customer, item..."
                    className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <select
                  id="history-payment-filter-select"
                  value={historyPaymentFilter}
                  onChange={(e) => setHistoryPaymentFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="all">All Payment Types</option>
                  <option value="paid">Fully Paid</option>
                  <option value="partial">Partial Due</option>
                  <option value="due">Unpaid Due</option>
                  <option value="cash">Cash Only</option>
                  <option value="benefit_pay">BenefitPay</option>
                  <option value="card">Card POS</option>
                  <option value="customer_credit">Customer Credit</option>
                  <option value="split">Split</option>
                </select>
              </div>

              {(historyDatePreset !== 'all' || historySearchTerm || historyPaymentFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoryDatePreset('all');
                    setHistoryStartDate('');
                    setHistoryEndDate('');
                    setHistorySearchTerm('');
                    setHistoryPaymentFilter('all');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:text-indigo-700 hover:bg-white rounded-lg border border-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Filters</span>
                </button>
              )}
            </div>

            {/* Navigation Tabs inside Salesman */}
            <div className="px-5 pt-3 border-b border-slate-200 bg-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHistoryActiveTab('sales')}
                  className={`px-4 py-2 border-b-2 text-xs font-bold transition-all cursor-pointer ${
                    historyActiveTab === 'sales'
                      ? 'border-indigo-600 text-indigo-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Sales Invoices ({filteredHistorySales.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryActiveTab('handovers')}
                  className={`px-4 py-2 border-b-2 text-xs font-bold transition-all cursor-pointer ${
                    historyActiveTab === 'handovers'
                      ? 'border-amber-600 text-amber-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Cash Handover History ({activeSalesmanStats.handovers.length})
                </button>
              </div>

              <div className="text-[11px] text-slate-400">
                {canEditHandovers || canDeleteHandover ? (
                  <span className="text-emerald-700 font-semibold flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Authorized Editing Allowed
                  </span>
                ) : (
                  <span className="text-slate-400">View Only</span>
                )}
              </div>
            </div>

            {/* History Table Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* TAB 1: SALES INVOICE HISTORY */}
              {historyActiveTab === 'sales' && (
                <div>
                  {filteredHistorySales.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                      <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs font-bold text-slate-700">No sales recorded under this salesman yet.</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Select this salesman during POS checkout or Field Sale creation.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                          <tr>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Invoice #</th>
                            <th className="py-2.5 px-3">Customer</th>
                            <th className="py-2.5 px-3">Items Sold</th>
                            <th className="py-2.5 px-3 text-right">Total Sale</th>
                            <th className="py-2.5 px-3 text-right">Paid</th>
                            <th className="py-2.5 px-3 text-right">Due</th>
                            {canViewProfitAndCost && <th className="py-2.5 px-3 text-right">Cost (COGS)</th>}
                            {canViewProfitAndCost && <th className="py-2.5 px-3 text-right">Gross Profit</th>}
                            <th className="py-2.5 px-3 text-center">Payment</th>
                            <th className="py-2.5 px-3 text-center">Receipt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-normal">
                          {filteredHistorySales.map((sale) => {
                            const cost = getSaleCost(sale);
                            const profit = getSaleProfit(sale);

                            return (
                              <tr key={sale.id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap font-mono text-[11px]">
                                  {formatDateTime12h(sale.date || sale.createdAt)}
                                </td>
                                <td className="py-2.5 px-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                                  {sale.invoiceNumber}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="font-semibold text-slate-900 block truncate max-w-[140px]">
                                    {sale.customerName}
                                  </span>
                                  {sale.customerPhone && (
                                    <span className="text-[10px] text-slate-400 font-mono block">
                                      {sale.customerPhone}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 max-w-[200px]">
                                  <div className="truncate text-slate-700 font-medium">
                                    {sale.items.map((it) => `${it.quantity}x ${it.productName}`).join(', ')}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                  {formatBHD(sale.grandTotal)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-semibold whitespace-nowrap">
                                  {formatBHD(sale.paidAmount)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap">
                                  {sale.dueAmount > 0 ? (
                                    <span className="text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                      {formatBHD(sale.dueAmount)}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">0.000 BD</span>
                                  )}
                                </td>
                                {canViewProfitAndCost && (
                                  <td className="py-2.5 px-3 text-right font-mono text-slate-600 whitespace-nowrap">
                                    {formatBHD(cost)}
                                  </td>
                                )}
                                {canViewProfitAndCost && (
                                  <td className="py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap">
                                    <span className={profit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                                      {formatBHD(profit)}
                                    </span>
                                  </td>
                                )}
                                <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                  <span className="text-[10px] uppercase font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                                    {sale.paymentMethod}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                  {onPrintSale && (
                                    <button
                                      type="button"
                                      onClick={() => onPrintSale(sale)}
                                      className="p-1.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-lg cursor-pointer"
                                      title="Print Invoice Receipt"
                                    >
                                      <Printer className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: CASH HANDOVER HISTORY (Requirements 6, 10, 11) */}
              {historyActiveTab === 'handovers' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Cash Handover Records
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Handovers transfer money from Salesman Hand Cash into Main Shop Cash. Never affects sales revenue or profit.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => openHandoverModal(selectedSalesmanForHistory)}
                      className="px-3 py-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
                    >
                      + Record New Handover
                    </button>
                  </div>

                  {activeSalesmanStats.handovers.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                      <Banknote className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs font-bold text-slate-700">No cash handovers recorded yet.</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        When this agent deposits cash at the counter, click "Record Handover".
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                          <tr>
                            <th className="py-2.5 px-3">Date &amp; Time</th>
                            <th className="py-2.5 px-3 text-right">Handover Amount</th>
                            <th className="py-2.5 px-3">Received By (Staff)</th>
                            <th className="py-2.5 px-3">Notes / Reference</th>
                            {(canEditHandovers || canDeleteHandover) && (
                              <th className="py-2.5 px-3 text-center">Correction</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-normal">
                          {activeSalesmanStats.handovers.map((handover) => (
                            <tr key={handover.id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-2.5 px-3 text-slate-700 font-mono text-[11px] whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                                  <span>{formatDateTime12h(handover.date || handover.createdAt)}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-black text-amber-800 text-sm whitespace-nowrap">
                                {formatBHD(handover.amount)}
                              </td>
                              <td className="py-2.5 px-3 text-slate-900 font-semibold whitespace-nowrap">
                                {handover.receivedBy}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 max-w-[250px]">
                                {handover.notes || <span className="text-slate-300 italic">No notes</span>}
                                {handover.updatedAt && (
                                  <span className="block text-[10px] text-slate-400 italic">
                                    Corrected at {formatDateTime12h(handover.updatedAt)}
                                  </span>
                                )}
                              </td>
                              {(canEditHandovers || canDeleteHandover) && (
                                <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                  <div className="flex items-center justify-center gap-1.5">
                                    {canEditHandovers && (
                                      <button
                                        type="button"
                                        onClick={() => openEditHandoverModal(selectedSalesmanForHistory.id, handover)}
                                        className="p-1.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-lg cursor-pointer"
                                        title="Edit/Correct Handover Record"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {canDeleteHandover && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteHandover(selectedSalesmanForHistory.id, handover)}
                                        className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                                        title="Delete Handover Record"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT SALESMAN MODAL */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  {editingSalesman ? 'Edit Field Salesman' : 'Add New Field Salesman'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSalesman} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Salesman Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  id="salesman-form-name"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Husain Jaffar"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Phone / WhatsApp <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    id="salesman-form-phone"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+973 3611 2233"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">CPR / National ID</label>
                  <input
                    type="text"
                    id="salesman-form-cpr"
                    value={formNationalId}
                    onChange={(e) => setFormNationalId(e.target.value)}
                    placeholder="e.g. 920512345"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Opening / Previous Hand Cash (BHD)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    id="salesman-form-opening-balance"
                    value={formOpeningBalance}
                    onChange={(e) => setFormOpeningBalance(e.target.value)}
                    placeholder="0.000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono font-bold text-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Cash balance held prior to recording
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Email Address (Optional)</label>
                  <input
                    type="email"
                    id="salesman-form-email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="salesman@example.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Optional contact email
                  </span>
                </div>
              </div>

              {/* Staff Compensation & Profit Commission Settings (Optional) */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-100 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                    <Coins className="w-4 h-4 text-indigo-600" />
                    <span>Compensation &amp; Profit Commission</span>
                    <span className="text-[10px] font-medium text-indigo-600 bg-indigo-100/70 px-2 py-0.5 rounded-full">
                      Optional
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500">Not required to create staff</span>
                </div>

                {/* 1. Monthly Salary (Optional) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="salesman-form-salary" className="block font-bold text-slate-700 text-xs">
                      Monthly Salary (BHD) <span className="font-normal text-slate-400">— Optional</span>
                    </label>
                    <span className="text-[10px] text-slate-400 font-medium">Basic monthly pay</span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      id="salesman-form-salary"
                      value={formMonthlySalary}
                      onChange={(e) => setFormMonthlySalary(e.target.value)}
                      placeholder="e.g. 250.000 (leave blank if no fixed salary)"
                      className="w-full px-3 py-2 pr-12 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-slate-900 bg-white"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold font-mono text-slate-400 pointer-events-none">
                      BHD
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    Staff can be added with only Name and Phone. Salary can be added, updated, or removed anytime.
                  </span>
                </div>

                {/* 2. Profit Commission Model */}
                <div className="pt-2 border-t border-indigo-100">
                  <label className="block font-bold text-slate-700 text-xs mb-1.5">
                    Profit Commission Model <span className="font-normal text-slate-400">— Optional</span>
                  </label>

                  {/* 3 Model Options */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormCommissionType('none')}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        formCommissionType === 'none'
                          ? 'bg-white border-indigo-500 ring-2 ring-indigo-200 shadow-xs'
                          : 'bg-white/70 border-slate-200 hover:bg-white text-slate-600'
                      }`}
                    >
                      <span className="block font-bold text-xs text-slate-900">No Commission</span>
                      <span className="block text-[10px] text-slate-500 mt-0.5">Salary-only or standard</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFormCommissionType('fixed_block')}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        formCommissionType === 'fixed_block'
                          ? 'bg-white border-amber-500 ring-2 ring-amber-200 shadow-xs'
                          : 'bg-white/70 border-slate-200 hover:bg-white text-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="block font-bold text-xs text-amber-950">Fixed Block</span>
                        <Coins className="w-3.5 h-3.5 text-amber-600" />
                      </div>
                      <span className="block text-[10px] text-slate-500 mt-0.5">Per profit step (e.g. 5 BD)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFormCommissionType('percentage')}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        formCommissionType === 'percentage'
                          ? 'bg-white border-emerald-500 ring-2 ring-emerald-200 shadow-xs'
                          : 'bg-white/70 border-slate-200 hover:bg-white text-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="block font-bold text-xs text-emerald-950">Profit %</span>
                        <Percent className="w-3.5 h-3.5 text-emerald-600" />
                      </div>
                      <span className="block text-[10px] text-slate-500 mt-0.5">% of actual gross profit</span>
                    </button>
                  </div>

                  {/* Sub-inputs based on commission type */}
                  {formCommissionType === 'fixed_block' && (
                    <div className="mt-3 p-3 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-amber-900 mb-1">
                            Every Profit Block (BHD) <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="any"
                              min="0.001"
                              id="salesman-form-profit-block-size"
                              value={formProfitBlockSize}
                              onChange={(e) => setFormProfitBlockSize(e.target.value)}
                              placeholder="5.000"
                              className="w-full px-3 py-1.5 pr-10 border border-amber-300 rounded-lg bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-amber-700 pointer-events-none">
                              BHD
                            </span>
                          </div>
                          <span className="text-[10px] text-amber-800/80 mt-0.5 block">e.g. 5, 10, or custom BHD profit</span>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-amber-900 mb-1">
                            Earned Commission (BHD) <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="any"
                              min="0.001"
                              id="salesman-form-commission-per-block"
                              value={formCommissionPerBlock}
                              onChange={(e) => setFormCommissionPerBlock(e.target.value)}
                              placeholder="0.250"
                              className="w-full px-3 py-1.5 pr-10 border border-amber-300 rounded-lg bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-amber-700 pointer-events-none">
                              BHD
                            </span>
                          </div>
                          <span className="text-[10px] text-amber-800/80 mt-0.5 block">e.g. 0.250, 0.300, 0.100, 0.750 BHD</span>
                        </div>
                      </div>

                      <div className="p-2 rounded-lg bg-amber-100/70 text-[11px] text-amber-900 flex items-start gap-1.5">
                        <Award className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                        <div className="leading-relaxed">
                          <strong>Proportional Calculation Rule:</strong> For every{' '}
                          <span className="font-mono font-bold">{formProfitBlockSize || '5'} BHD</span> of actual gross profit, staff earns{' '}
                          <span className="font-mono font-bold">{formCommissionPerBlock || '0.250'} BHD</span> commission.{' '}
                          <span className="text-amber-800">
                            (Custom decimal values supported: 5 = 0.250, 5 = 0.300, 5 = 0.100, 10 = 0.750 BHD; calculated proportionally for partial blocks).
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {formCommissionType === 'percentage' && (
                    <div className="mt-3 p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-2">
                      <div>
                        <label className="block text-[11px] font-bold text-emerald-900 mb-1">
                          Percentage of Actual Profit (%)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="0.1"
                            min="0.1"
                            max="100"
                            id="salesman-form-commission-rate"
                            value={formCommissionRate}
                            onChange={(e) => setFormCommissionRate(e.target.value)}
                            placeholder="e.g. 10.0"
                            className="w-full px-3 py-1.5 pr-8 border border-emerald-300 rounded-lg bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-700 pointer-events-none">
                            %
                          </span>
                        </div>
                        <span className="text-[10px] text-emerald-800/80 mt-0.5 block">
                          Calculated strictly from staff's gross profit (Total Sale − Cost of Goods)
                        </span>
                      </div>

                      <div className="p-2 rounded-lg bg-emerald-100/70 text-[11px] text-emerald-900 flex items-start gap-1.5">
                        <Award className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                        <span>
                          <strong>Calculation Rule:</strong> Staff earns{' '}
                          <span className="font-mono font-bold">{formCommissionRate || '0'}%</span> of actual gross profit generated.
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Crucial requirement: Commission never from total sales */}
                  <div className="mt-2 text-[10px] text-slate-500 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                    <span>Commission is calculated only from actual staff profit, never total sales.</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Notes / Sales Route / Area</label>
                <textarea
                  rows={2}
                  id="salesman-form-notes"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="e.g. Assigned to Sitra Industrial Area & Riffa mobile shops"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="salesman-form-active"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 cursor-pointer"
                />
                <label htmlFor="salesman-form-active" className="text-xs font-semibold text-slate-700 cursor-pointer">
                  Active (Allowed to be selected on new sales)
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-save-salesman-submit"
                  className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  {editingSalesman ? 'Update Salesman' : 'Save Salesman'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RECORD CASH HANDOVER MODAL (Requirements 5, 6, 7, 8) */}
      {handoverModalSalesman && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-4 border-b border-slate-200 bg-amber-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-amber-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Record Cash Handover to Main Shop
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Agent: <strong className="text-slate-800">{handoverModalSalesman.name}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHandoverModalSalesman(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveHandover} className="p-5 space-y-3.5 text-xs">
              {/* Hand Cash Overview */}
              <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-amber-800 block">
                    Current Hand Cash
                  </span>
                  <span className="font-mono font-black text-amber-900 text-base">
                    {formatBHD(storage.getSalesmanStats(handoverModalSalesman.id).currentHandCash)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Estimated Remaining
                  </span>
                  <span className="font-mono font-bold text-slate-700 text-sm">
                    {formatBHD(
                      Math.max(
                        0,
                        storage.getSalesmanStats(handoverModalSalesman.id).currentHandCash -
                          (parseFloat(handoverAmount) || 0)
                      )
                    )}
                  </span>
                </div>
              </div>

              {/* Handover Amount with Quick Buttons */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    Handover Amount (BHD) <span className="text-rose-500">*</span>
                  </label>
                  {storage.getSalesmanStats(handoverModalSalesman.id).currentHandCash > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setHandoverAmount(
                          storage.getSalesmanStats(handoverModalSalesman.id).currentHandCash.toFixed(3)
                        )
                      }
                      className="text-[10px] text-indigo-600 font-bold hover:underline"
                    >
                      All (
                      {formatBHD(
                        storage.getSalesmanStats(handoverModalSalesman.id).currentHandCash
                      )}
                      )
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  id="handover-amount-input"
                  value={handoverAmount}
                  onChange={(e) => setHandoverAmount(e.target.value)}
                  placeholder="0.000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono text-base font-bold text-slate-900"
                />
              </div>

              {/* Date & Time */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    Date and Time <span className="text-rose-500">*</span>
                  </label>
                  {handoverDate && (
                    <span className="text-[10px] font-mono font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                      {formatDateTime12h(handoverDate)}
                    </span>
                  )}
                </div>
                <input
                  type="datetime-local"
                  required
                  id="handover-date-input"
                  value={handoverDate}
                  onChange={(e) => setHandoverDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 font-mono"
                />
              </div>

              {/* Received By */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Received by (Shop Staff / Cashier) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  id="handover-received-by-input"
                  value={handoverReceivedBy}
                  onChange={(e) => setHandoverReceivedBy(e.target.value)}
                  placeholder="Cashier Name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900"
                />
              </div>

              {/* Note / Reference */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Note / Reference</label>
                <input
                  type="text"
                  id="handover-notes-input"
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  placeholder="e.g. Mid-day till settlement, Sitra route cash"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setHandoverModalSalesman(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-confirm-handover-submit"
                  className="px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  Confirm Handover
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN EDIT / CORRECT HANDOVER MODAL (Requirement 11) */}
      {editingHandover && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-4 border-b border-slate-200 bg-indigo-50/80 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Admin: Correct Handover Record
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Adjust handover details and recalculate balances
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingHandover(null);
                  setEditingHandoverSalesmanId(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedHandover} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Corrected Amount (BHD) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  id="edit-handover-amount-input"
                  value={editHandoverAmount}
                  onChange={(e) => setEditHandoverAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-base font-bold text-slate-900"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    Date and Time <span className="text-rose-500">*</span>
                  </label>
                  {editHandoverDate && (
                    <span className="text-[10px] font-mono font-bold text-indigo-800 bg-indigo-100 px-1.5 py-0.5 rounded">
                      {formatDateTime12h(editHandoverDate)}
                    </span>
                  )}
                </div>
                <input
                  type="datetime-local"
                  required
                  id="edit-handover-date-input"
                  value={editHandoverDate}
                  onChange={(e) => setEditHandoverDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Received by (Shop Staff / Cashier) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  id="edit-handover-received-by-input"
                  value={editHandoverReceivedBy}
                  onChange={(e) => setEditHandoverReceivedBy(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Note / Audit Correction Reason</label>
                <input
                  type="text"
                  id="edit-handover-notes-input"
                  value={editHandoverNotes}
                  onChange={(e) => setEditHandoverNotes(e.target.value)}
                  placeholder="e.g. Audit correction after register recount"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingHandover(null);
                    setEditingHandoverSalesmanId(null);
                  }}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-save-edited-handover-submit"
                  className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  Save Correction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SETTLE / PAY COMMISSION MODAL */}
      {settleModalOpen && settleSalesman && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Coins className="w-5 h-5 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Settle / Pay Staff Commission
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSettleModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCommissionPayment} className="p-5 space-y-4 text-xs">
              <div className="bg-indigo-50/70 p-3.5 rounded-2xl border border-indigo-100 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">Staff Member:</span>
                  <span className="font-extrabold text-indigo-950">{settleSalesman.name}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Reporting Month:</span>
                  <span className="font-mono font-bold text-slate-800">{settleMonth}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-indigo-200/60 text-center font-mono">
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-sans">Earned</span>
                    <span className="font-bold text-amber-800">{formatBHD(settleEarnedAmount)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-sans">Paid</span>
                    <span className="font-bold text-emerald-700">{formatBHD(settlePaidAmount)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-sans">Unpaid</span>
                    <span className="font-bold text-rose-700">{formatBHD(settleUnpaidAmount)}</span>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    Payment Amount (BHD) <span className="text-rose-500">*</span>
                  </label>
                  {settleUnpaidAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => setSettlePayAmount(String(settleUnpaidAmount.toFixed(3)))}
                      className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                    >
                      Pay Full Unpaid ({formatBHD(settleUnpaidAmount)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  id="settle-pay-amount-input"
                  value={settlePayAmount}
                  onChange={(e) => setSettlePayAmount(e.target.value)}
                  placeholder="0.000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-base font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Payment Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  id="settle-payment-date-input"
                  value={settlePaymentDate}
                  onChange={(e) => setSettlePaymentDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Payment Method / Notes</label>
                <input
                  type="text"
                  id="settle-notes-input"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  placeholder="e.g. Cash payment, BenefitPay, Bank transfer, etc."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 leading-relaxed">
                Recording this commission payment updates the staff member&apos;s paid and unpaid commission balance without altering shop sales, profit, cash, bank, or inventory accounts.
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSettleModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-submit-commission-settle"
                  className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>Record Payment</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PAYMENT HISTORY MODAL */}
      {paymentHistoryModalOpen && paymentHistorySalesman && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-indigo-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Commission Payment History - {paymentHistorySalesman.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Month: {paymentHistoryMonth || 'All Months'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaymentHistoryModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {(() => {
                const payments = storage.getStaffCommissionPayments(
                  paymentHistorySalesman.id,
                  paymentHistoryMonth || undefined
                );

                if (payments.length === 0) {
                  return (
                    <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                      <Coins className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs font-bold text-slate-700">No Commission Payments Recorded</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        No commission payouts have been logged for this period yet.
                      </p>
                    </div>
                  );
                }

                const totalPaid = payments.reduce((acc, p) => acc + (p.amount || 0), 0);

                return (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between px-3 py-2 bg-emerald-50 rounded-xl border border-emerald-200 text-xs font-bold text-emerald-900">
                      <span>Total Commission Paid in Period:</span>
                      <span className="font-mono text-sm">{formatBHD(totalPaid)}</span>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase text-[10px]">
                          <tr>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Month</th>
                            <th className="py-2.5 px-3 text-right">Amount (BHD)</th>
                            <th className="py-2.5 px-3">Paid By</th>
                            <th className="py-2.5 px-3">Notes</th>
                            <th className="py-2.5 px-3 text-center">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {payments.map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50/80">
                              <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">
                                {p.paymentDate}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-600">
                                {p.month}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                                {formatBHD(p.amount)}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">
                                {p.paidByName || 'Shop Admin'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 italic">
                                {p.notes || '-'}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCommissionPayment(p.id, p.amount)}
                                  className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                                  title="Delete payment & restore unpaid balance"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

              <div className="pt-3 border-t border-slate-200 flex justify-end">
                <button
                  type="button"
                  onClick={() => setPaymentHistoryModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(pendingDeleteAction)}
        title={
          pendingDeleteAction?.type === 'salesman'
            ? 'Delete Salesman?'
            : pendingDeleteAction?.type === 'handover'
            ? 'Delete Cash Handover?'
            : 'Delete Commission Payment?'
        }
        itemName={
          pendingDeleteAction?.type === 'salesman'
            ? pendingDeleteAction.salesman.name
            : pendingDeleteAction?.type === 'handover'
            ? `${formatBHD(pendingDeleteAction.handover.amount)} (${formatDateTime12h(pendingDeleteAction.handover.date)})`
            : pendingDeleteAction?.type === 'commission_payment'
            ? formatBHD(pendingDeleteAction.amount)
            : undefined
        }
        details={
          pendingDeleteAction?.type === 'handover'
            ? `This will return ${formatBHD(pendingDeleteAction.handover.amount)} back to the salesman's hand cash.`
            : pendingDeleteAction?.type === 'commission_payment'
            ? 'The unpaid commission balance will be restored.'
            : undefined
        }
        isDeleting={isDeletingRecord}
        onCancel={() => setPendingDeleteAction(null)}
        onConfirm={handleConfirmPendingDeleteAction}
      />
    </div>
  );
};
