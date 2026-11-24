import React, { useState, useMemo } from 'react';
import {
  X,
  UserCheck,
  Receipt,
  Coins,
  Wallet,
  Download,
  Printer,
  Calendar,
  Search,
  Filter,
  Plus,
  Trash2,
  Eye,
  TrendingUp,
  RotateCcw,
  FileSpreadsheet,
  Sliders,
} from 'lucide-react';
import { Sale, UserStaff } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';
import {
  StaffDocumentReportType,
  downloadStaffDocumentPdf,
  exportStaffSalesCsv,
} from '../../../utils/staffCommissionPdfGenerator';
import { downloadEmployeeProfitPdf } from '../../../utils/employeeProfitPdfGenerator';

interface StaffProfileModalProps {
  staff: UserStaff;
  onClose: () => void;
  onPrintSale?: (sale: Sale) => void;
  onViewInvoiceDetails?: (sale: Sale) => void;
  onOpenCommissionSettings: (staff: UserStaff) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const StaffProfileModal: React.FC<StaffProfileModalProps> = ({
  staff,
  onClose,
  onPrintSale,
  onViewInvoiceDetails,
  onOpenCommissionSettings,
  onNotify,
}) => {
  const { state, storage, activeUser } = useStorage();
  const perms = storage.getUserPermissions(activeUser);
  const canViewProfitAndCost = perms.canViewProfitAndCost;

  const liveStaff = useMemo(() => {
    return storage.getAllUsersRaw().find((u) => u.id === staff.id) || staff;
  }, [state.users, staff, storage]);

  const [activeSubTab, setActiveSubTab] = useState<
    'invoices' | 'items' | 'ledger' | 'documents'
  >('invoices');
  const [datePreset, setDatePreset] = useState<
    'all' | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year' | 'custom'
  >('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');

  // Monthly Ledger & Payout states
  const currentMonthStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [payoutCategory, setPayoutCategory] = useState<'salary' | 'commission' | null>(null);
  const [payoutAmount, setPayoutAmount] = useState<string>('');
  const [payoutDate, setPayoutDate] = useState<string>(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  );
  const [payoutMethod, setPayoutMethod] = useState<'Cash' | 'Bank Transfer' | 'BenefitPay'>('Cash');
  const [payoutNotes, setPayoutNotes] = useState<string>('');

  // Bonus / Deduction state
  const [adjFormOpen, setAdjFormOpen] = useState<boolean>(false);
  const [adjType, setAdjType] = useState<'bonus' | 'deduction'>('bonus');
  const [adjAmount, setAdjAmount] = useState<string>('');
  const [adjReason, setAdjReason] = useState<string>('');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

  const staffStats = useMemo(() => {
    return storage.getStaffSalesStats(liveStaff.id, {
      preset: datePreset,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
  }, [
    liveStaff.id,
    datePreset,
    startDate,
    endDate,
    state.sales,
    state.users,
    state.salesmen,
    storage,
  ]);

  const filteredSales = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return staffStats.sales.filter((s) => {
      if (q) {
        const hit =
          (s.invoiceNumber || '').toLowerCase().includes(q) ||
          (s.customerName || '').toLowerCase().includes(q) ||
          (s.customerPhone || '').toLowerCase().includes(q) ||
          (s.items || []).some((it) => (it.productName || '').toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (paymentFilter === 'paid') return (s.dueAmount || 0) <= 0.0001;
      if (paymentFilter === 'due') return (s.dueAmount || 0) > 0.0001 && (s.paidAmount || 0) <= 0.0001;
      if (paymentFilter === 'partial') return (s.dueAmount || 0) > 0.0001 && (s.paidAmount || 0) > 0.0001;
      if (paymentFilter !== 'all') return s.paymentMethod === paymentFilter;
      return true;
    });
  }, [staffStats.sales, searchTerm, paymentFilter]);

  // Unified monthly payroll slice for this staff member
  const monthlyPayrollRow = useMemo(() => {
    const rows = storage.getUnifiedMonthlyPayrollReport(selectedMonth, `staff:${liveStaff.id}`);
    return rows.find((r) => r.user?.id === liveStaff.id || r.employeeKey === `staff:${liveStaff.id}`);
  }, [
    selectedMonth,
    liveStaff.id,
    state.sales,
    state.staff_commission_payments,
    state.staff_commission_adjustments,
    state.users,
    storage,
  ]);

  const dateRangeLabel = useMemo(() => {
    switch (datePreset) {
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
        return startDate || endDate ? `${startDate || '...'} to ${endDate || '...'}` : 'Custom Range';
      default:
        return 'All Time';
    }
  }, [datePreset, startDate, endDate]);

  const resolveShopMeta = () => {
    const sid = liveStaff.shopId || storage.getActiveShopId();
    const settings = storage.getShopSettings(sid);
    const branch = storage.getAllShopsRaw().find((b) => b.id === sid);
    return {
      shopName: settings?.storeName || settings?.shopName || branch?.name || 'QUICK BILL',
      shopLocation: settings?.address || settings?.location || branch?.location || '',
      shopPhone: settings?.phone || branch?.phone || '',
      shopEmail: settings?.email || branch?.email || '',
      shopTagline: settings?.tagline || '',
      shopCr: settings?.crNumber || branch?.crNumber || '',
      shopVatNumber: settings?.vatNumber || branch?.vatNumber || '',
      logoUrl: settings?.logoUrl || settings?.logo,
    };
  };

  const handleDownloadPdf = async (reportType: StaffDocumentReportType) => {
    try {
      setIsGeneratingPdf(true);
      const shopMeta = resolveShopMeta();
      const isMonthly =
        reportType === 'monthly_sales' || reportType === 'monthly_salary_commission';
      const isComplete = reportType === 'complete_sales';

      const [yearStr, monStr] = selectedMonth.split('-');
      const year = parseInt(yearStr, 10) || new Date().getFullYear();
      const mon = parseInt(monStr, 10) || new Date().getMonth() + 1;
      const monthStart = `${year}-${String(mon).padStart(2, '0')}-01`;
      const monthLastDay = new Date(year, mon, 0).getDate();
      const monthEnd = `${year}-${String(mon).padStart(2, '0')}-${String(monthLastDay).padStart(2, '0')}`;

      const targetStats = isMonthly
        ? storage.getStaffSalesStats(liveStaff.id, {
            preset: 'custom',
            startDate: monthStart,
            endDate: monthEnd,
          })
        : isComplete
        ? storage.getStaffSalesStats(liveStaff.id, { preset: 'all' })
        : staffStats;

      const targetSales = isMonthly
        ? monthlyPayrollRow?.sales || targetStats.sales
        : targetStats.sales;
      const targetRefundedSales = targetStats.refundedSales;
      const targetEarnedCommission = isMonthly
        ? monthlyPayrollRow?.earnedCommission ?? targetStats.earnedCommission
        : targetStats.earnedCommission;

      let payments = monthlyPayrollRow?.payments ?? [];
      let adjustments = monthlyPayrollRow?.adjustments ?? [];
      let salaryPaid = monthlyPayrollRow?.salaryPaid ?? 0;
      let commissionPaid = monthlyPayrollRow?.commissionPaid ?? 0;
      let netAdjustments = monthlyPayrollRow?.netAdjustments ?? 0;
      let monthlySalary = monthlyPayrollRow?.monthlySalary ?? (liveStaff.monthlySalary || 0);

      if (!isMonthly) {
        const periodBounds = isComplete
          ? null
          : storage.getPeriodBounds({
              preset: datePreset,
              startDate: startDate || undefined,
              endDate: endDate || undefined,
            });
        const allPayments = storage
          .getStaffCommissionPayments(undefined, undefined)
          .filter(
            (p) =>
              p.staffUserId === liveStaff.id ||
              p.salesmanId === `staff:${liveStaff.id}` ||
              p.salesmanId === liveStaff.id ||
              (liveStaff.linkedSalesmanId && p.salesmanId === liveStaff.linkedSalesmanId)
          );
        const allAdjustments = storage
          .getStaffCommissionAdjustments(undefined, undefined)
          .filter(
            (a) =>
              a.employeeKey === `staff:${liveStaff.id}` ||
              a.employeeId === liveStaff.id ||
              a.linkedUserId === liveStaff.id ||
              (liveStaff.linkedSalesmanId &&
                (a.employeeId === liveStaff.linkedSalesmanId ||
                  a.linkedSalesmanId === liveStaff.linkedSalesmanId))
          );

        payments =
          periodBounds && datePreset !== 'all'
            ? allPayments.filter((p) => periodBounds.matchesDateFilter(p.paymentDate || p.createdAt))
            : allPayments;
        adjustments =
          periodBounds && datePreset !== 'all'
            ? allAdjustments.filter((a) => periodBounds.matchesDateFilter(a.date || a.createdAt))
            : allAdjustments;

        salaryPaid = Number(
          payments
            .filter((p) => p.paymentCategory === 'salary')
            .reduce((sum, p) => sum + (p.amount || 0), 0)
            .toFixed(3)
        );
        commissionPaid = Number(
          payments
            .filter((p) => p.paymentCategory !== 'salary')
            .reduce((sum, p) => sum + (p.amount || 0), 0)
            .toFixed(3)
        );
        netAdjustments = Number(
          adjustments
            .reduce(
              (sum, a) =>
                sum + (a.adjustmentType === 'deduction' ? -(a.amount || 0) : (a.amount || 0)),
              0
            )
            .toFixed(3)
        );
        monthlySalary = targetStats.monthlySalary;
      }

      const currentHandCash =
        liveStaff.alsoEnableAsFieldAgent && liveStaff.linkedSalesmanId
          ? storage.getSalesmanStats(liveStaff.linkedSalesmanId).currentHandCash
          : undefined;

      await downloadStaffDocumentPdf({
        ...shopMeta,
        staff: liveStaff,
        employeeId: liveStaff.id,
        roleLabel: liveStaff.customRoleName || liveStaff.role,
        reportType,
        sales: targetSales,
        refundedSales: targetRefundedSales,
        dateRangeLabel: isMonthly
          ? `Month ${selectedMonth}`
          : isComplete
          ? 'All Time'
          : dateRangeLabel,
        monthLabel: isMonthly ? selectedMonth : undefined,
        earnedCommission: targetEarnedCommission,
        monthlySalary,
        salaryPaid,
        commissionPaid,
        netAdjustments,
        payments,
        adjustments,
        rule: targetStats.commissionInfo,
        isFieldAgent: Boolean(liveStaff.alsoEnableAsFieldAgent),
        currentHandCash,
        generatedByName: activeUser?.name || 'Shop Admin',
      });
      onNotify('success', `Generated PDF report for ${liveStaff.name}.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to generate PDF report.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadProfitPdf = async (mode: 'history' | 'monthly') => {
    if (!canViewProfitAndCost) return;
    try {
      setIsGeneratingPdf(true);
      const shopMeta = resolveShopMeta();
      const profitRes = storage.getStaffProfitReport(
        liveStaff.id,
        mode === 'monthly'
          ? { month: selectedMonth }
          : {
              dateFilter: {
                preset: datePreset,
                startDate: startDate || undefined,
                endDate: endDate || undefined,
              },
            }
      );
      if (!profitRes.report) {
        onNotify('error', 'No profit report data found for this staff member.');
        return;
      }
      await downloadEmployeeProfitPdf({
        ...shopMeta,
        report: profitRes.report,
        periodLabel: profitRes.periodLabel,
        month: mode === 'monthly' ? selectedMonth : undefined,
        reportMode: mode,
        generatedByName: activeUser?.name || 'Shop Admin',
      });
      onNotify(
        'success',
        `Downloaded ${mode === 'monthly' ? 'Monthly' : 'Period'} Profit PDF for ${liveStaff.name}.`
      );
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to generate Staff Profit PDF.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleRecordPayout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutCategory) return;
    const amt = parseFloat(payoutAmount);
    if (isNaN(amt) || amt <= 0) {
      onNotify('error', 'Enter a valid payout amount greater than 0.000 BHD.');
      return;
    }

    storage.addStaffCommissionPayment({
      shopId: liveStaff.shopId || storage.getActiveShopId(),
      salesmanId: liveStaff.linkedSalesmanId || `staff:${liveStaff.id}`,
      staffUserId: liveStaff.id,
      employeeType: 'staff',
      salesmanName: liveStaff.name,
      paymentCategory: payoutCategory,
      month: selectedMonth,
      amount: amt,
      paymentDate: payoutDate,
      paymentMethod: payoutMethod,
      notes: payoutNotes.trim() || `${payoutCategory === 'salary' ? 'Salary' : 'Commission'} payout (${payoutMethod})`,
    });

    onNotify(
      'success',
      `Recorded ${payoutCategory === 'salary' ? 'Salary' : 'Commission'} payment of ${formatBHD(amt)} for ${liveStaff.name}.`
    );
    setPayoutCategory(null);
    setPayoutAmount('');
    setPayoutNotes('');
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(adjAmount);
    if (isNaN(amt) || amt <= 0) {
      onNotify('error', 'Enter a valid adjustment amount.');
      return;
    }
    if (!adjReason.trim()) {
      onNotify('error', 'Reason is required for the audit log.');
      return;
    }
    storage.addStaffCommissionAdjustment({
      employeeKey: `staff:${liveStaff.id}`,
      employeeType: 'staff',
      employeeId: liveStaff.id,
      employeeName: liveStaff.name,
      linkedSalesmanId: liveStaff.linkedSalesmanId,
      linkedUserId: liveStaff.id,
      month: selectedMonth,
      adjustmentType: adjType,
      amount: amt,
      reason: adjReason.trim(),
      shopId: liveStaff.shopId,
    });
    onNotify('success', `${adjType === 'bonus' ? 'Bonus' : 'Deduction'} of ${formatBHD(amt)} recorded.`);
    setAdjFormOpen(false);
    setAdjAmount('');
    setAdjReason('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
        {/* Header — NO Hand Cash / NO Handover metrics anywhere */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-black text-base shadow-xs shrink-0">
              {liveStaff.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {liveStaff.name}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                  {liveStaff.customRoleName || liveStaff.role}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Main Shop Cash Drawer (No Hand Cash)
                </span>
                {liveStaff.alsoEnableAsFieldAgent && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                    Dual-Role: Linked Field Agent
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 flex items-center flex-wrap gap-3">
                <span>{liveStaff.email}</span>
                {liveStaff.phone && <span>• {liveStaff.phone}</span>}
                <span className="font-semibold text-indigo-700">
                  • Rule: {staffStats.commissionInfo.description}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            <button
              type="button"
              onClick={() => onOpenCommissionSettings(liveStaff)}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-indigo-600" />
              <span>Edit Salary &amp; Commission</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Date & Search Filters */}
        <div className="p-3.5 bg-white border-b border-slate-200 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
          <div className="flex items-center flex-wrap gap-1.5">
            {(
              [
                ['all', 'All Time'],
                ['today', 'Today'],
                ['yesterday', 'Yesterday'],
                ['this_week', 'This Week'],
                ['this_month', 'This Month'],
                ['this_year', 'This Year'],
                ['custom', 'Custom'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDatePreset(k)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  datePreset === k
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}

            {datePreset === 'custom' && (
              <div className="flex items-center gap-1.5 ml-1">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2 py-1 border border-slate-300 rounded-lg text-[11px] font-mono"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2 py-1 border border-slate-300 rounded-lg text-[11px] font-mono"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-52">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search invoice, customer, item..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700"
            >
              <option value="all">All Payments</option>
              <option value="paid">Paid</option>
              <option value="due">Due / Credit</option>
              <option value="partial">Partial</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="benefit_pay">BenefitPay</option>
            </select>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="p-3.5 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="bg-white p-2.5 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Invoices</span>
            <span className="text-base font-black text-slate-900 font-mono">
              {staffStats.totalInvoices}
            </span>
            {staffStats.refundedSales.length > 0 && (
              <span className="block text-[10px] text-rose-600 font-semibold">
                +{staffStats.refundedSales.length} Refunded
              </span>
            )}
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Net Sales</span>
            <span className="text-base font-black text-blue-700 font-mono">
              {formatBHD(staffStats.netSales)}
            </span>
            <span className="block text-[10px] text-slate-400">
              Disc: {formatBHD(staffStats.totalDiscounts)}
            </span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Paid / Due</span>
            <span className="text-sm font-black text-emerald-700 font-mono">
              {formatBHD(staffStats.paidCollected)}
            </span>
            <span className="block text-[10px] font-mono text-rose-600 font-bold">
              Due: {formatBHD(staffStats.dueBalance)}
            </span>
          </div>
          {canViewProfitAndCost && (
            <div className="bg-white p-2.5 rounded-xl border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Gross Profit
              </span>
              <span className="text-base font-black text-emerald-700 font-mono">
                {formatBHD(staffStats.grossProfit)}
              </span>
              <span className="block text-[10px] font-mono text-slate-400">
                Cost: {formatBHD(staffStats.totalCost)} •{' '}
                {staffStats.netSales > 0
                  ? `${((staffStats.grossProfit / staffStats.netSales) * 100).toFixed(1)}%`
                  : '0.0%'}
              </span>
            </div>
          )}
          <div className="bg-amber-50/70 p-2.5 rounded-xl border border-amber-200">
            <span className="text-[10px] font-bold uppercase text-amber-800 block">
              Earned Comm.
            </span>
            <span className="text-base font-black text-amber-900 font-mono">
              {formatBHD(staffStats.earnedCommission)}
            </span>
            <span className="block text-[10px] text-amber-700">Snapshot locked</span>
          </div>
          <div className="bg-indigo-50/70 p-2.5 rounded-xl border border-indigo-200">
            <span className="text-[10px] font-bold uppercase text-indigo-800 block">
              Monthly Salary
            </span>
            <span className="text-base font-black text-indigo-950 font-mono">
              {formatBHD(staffStats.monthlySalary)}
            </span>
            <span className="block text-[10px] text-indigo-700">
              {staffStats.staffWorkflowSalesCount} Staff • {staffStats.fieldWorkflowSalesCount} Field
            </span>
          </div>
        </div>

        {/* Modal Internal Tabs */}
        <div className="px-4 pt-2.5 bg-white border-b border-slate-200 flex items-center gap-2 overflow-x-auto">
          {[
            ['invoices', `Invoice History (${filteredSales.length})`, Receipt],
            ['items', `Item-wise Commission (${staffStats.itemBreakdown.length})`, TrendingUp],
            ['ledger', 'Salary & Commission Ledger', Wallet],
            ['documents', canViewProfitAndCost ? '9 PDF Reports & CSV' : '7 PDF Reports & CSV', Download],
          ].map(([id, label, Icon]: any) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSubTab(id)}
              className={`px-3 py-2 rounded-t-xl text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeSubTab === id
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeSubTab === 'invoices' && (
            <div className="space-y-4">
              {filteredSales.length === 0 ? (
                <div className="p-10 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500">
                  No active sales invoices assigned to {liveStaff.name} in "{dateRangeLabel}".
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Invoice #</th>
                        <th className="py-2.5 px-3">Customer</th>
                        <th className="py-2.5 px-3">Workflow</th>
                        <th className="py-2.5 px-3">Payment</th>
                        <th className="py-2.5 px-3 text-right">Net Total</th>
                        <th className="py-2.5 px-3 text-right">Paid / Due</th>
                        {canViewProfitAndCost && <th className="py-2.5 px-3 text-right">Profit</th>}
                        <th className="py-2.5 px-3 text-right">Commission</th>
                        <th className="py-2.5 px-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSales.map((s) => {
                        const isFieldMode = s.assignmentMode === 'field_agent' || s.isFieldSale;
                        const snapComm = s.commissionSnapshot?.earnedCommission ?? 0;
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/80">
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                              {formatDateTime12h(s.date || s.createdAt)}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-indigo-700">
                              {s.invoiceNumber}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-800">
                              {s.customerName || 'Walk-in'}
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  isFieldMode
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                }`}
                              >
                                {isFieldMode ? 'Field Agent' : 'Staff • Main Drawer'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 uppercase font-semibold text-[10.5px] text-slate-600">
                              {String(s.paymentMethod || 'cash').replace(/_/g, ' ')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                              {formatBHD(s.grandTotal || 0)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                              <span className="text-emerald-700 font-bold">
                                {formatBHD(s.paidAmount || 0)}
                              </span>
                              {(s.dueAmount || 0) > 0 && (
                                <span className="block text-rose-600 font-bold">
                                  Due: {formatBHD(s.dueAmount || 0)}
                                </span>
                              )}
                            </td>
                            {canViewProfitAndCost && (
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700">
                                {formatBHD((s.commissionSnapshot?.netSales || s.grandTotal || 0) - (s.commissionSnapshot?.totalCost || 0))}
                              </td>
                            )}
                            <td className="py-2.5 px-3 text-right font-mono font-black text-amber-800">
                              {formatBHD(snapComm)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <div className="inline-flex items-center gap-1">
                                {onViewInvoiceDetails && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onViewInvoiceDetails(s);
                                    }}
                                    className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[10.5px] flex items-center gap-1 cursor-pointer"
                                    title="Open Full Invoice Details"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>View</span>
                                  </button>
                                )}
                                {onPrintSale && (
                                  <button
                                    type="button"
                                    onClick={() => onPrintSale(s)}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                    title="Print Invoice"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Separate Refunded / Cancelled List (0.000 BHD Commission) */}
              {staffStats.refundedSales.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-rose-900">
                    <span className="flex items-center gap-1.5">
                      <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                      <span>Refunded / Cancelled Invoices ({staffStats.refundedSales.length}) — Excluded from Commission</span>
                    </span>
                    <span className="font-mono">0.000 BHD</span>
                  </div>
                  <div className="space-y-1">
                    {staffStats.refundedSales.map((rs) => (
                      <div
                        key={rs.id}
                        className="px-3 py-1.5 bg-white rounded-xl border border-rose-200/80 flex items-center justify-between text-[11px]"
                      >
                        <div>
                          <span className="font-mono font-bold text-rose-800">{rs.invoiceNumber}</span>
                          <span className="mx-2 text-slate-400">•</span>
                          <span className="text-slate-700">{rs.customerName || 'Walk-in'}</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono">
                          <span className="line-through text-slate-400">{formatBHD(rs.grandTotal || 0)}</span>
                          <span className="font-bold text-rose-700">Comm: 0.000 BHD</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeSubTab === 'items' && (
            <div className="overflow-x-auto border border-slate-200 rounded-2xl">
              {staffStats.itemBreakdown.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No sold item rows recorded for "{dateRangeLabel}".
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Invoice #</th>
                      <th className="py-2.5 px-3">Item Name</th>
                      <th className="py-2.5 px-3">Applied Rule</th>
                      <th className="py-2.5 px-3 text-right">Qty</th>
                      <th className="py-2.5 px-3 text-right">Net Sales</th>
                      {canViewProfitAndCost && <th className="py-2.5 px-3 text-right">Profit</th>}
                      <th className="py-2.5 px-3 text-right">Commission</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staffStats.itemBreakdown.map((it, idx) => (
                      <tr key={`${it.invoiceNumber}_${idx}`} className="hover:bg-slate-50/80">
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-600">
                          {it.saleDate}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-indigo-700">
                          {it.invoiceNumber}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          {it.productName}
                          {!it.eligible && (
                            <span className="ml-1.5 text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                              EXCLUDED
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-600">{it.rateLabel}</td>
                        <td className="py-2 px-3 text-right font-mono">{it.quantity}</td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-slate-800">
                          {formatBHD(it.netSales)}
                        </td>
                        {canViewProfitAndCost && (
                          <td className="py-2 px-3 text-right font-mono text-emerald-700 font-semibold">
                            {formatBHD(it.profit)}
                          </td>
                        )}
                        <td className="py-2 px-3 text-right font-mono font-black text-amber-800">
                          {formatBHD(it.commissionAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeSubTab === 'ledger' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-indigo-600" />
                  <span className="text-xs font-bold text-slate-700">Statement Month:</span>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                    className="px-2.5 py-1 border border-slate-300 rounded-lg bg-white text-xs font-mono font-bold"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPayoutCategory('salary');
                      setPayoutAmount(
                        (monthlyPayrollRow?.remainingSalary ?? 0) > 0
                          ? (monthlyPayrollRow?.remainingSalary ?? 0).toFixed(3)
                          : ''
                      );
                    }}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Pay Salary</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPayoutCategory('commission');
                      setPayoutAmount(
                        (monthlyPayrollRow?.remainingCommission ?? 0) > 0
                          ? (monthlyPayrollRow?.remainingCommission ?? 0).toFixed(3)
                          : ''
                      );
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>Pay Commission</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjFormOpen((v) => !v)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Bonus / Deduction</span>
                  </button>
                </div>
              </div>

              {monthlyPayrollRow && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                    <span className="text-[10px] font-bold uppercase text-indigo-700">Monthly Salary</span>
                    <div className="font-mono font-black text-base text-indigo-950">
                      {formatBHD(monthlyPayrollRow.monthlySalary)}
                    </div>
                    <div className="text-[11px] text-emerald-700 font-mono">
                      Paid: {formatBHD(monthlyPayrollRow.salaryPaid)}
                    </div>
                    <div className="text-[11px] text-rose-700 font-mono font-bold">
                      Rem: {formatBHD(monthlyPayrollRow.remainingSalary)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                    <span className="text-[10px] font-bold uppercase text-amber-800">Commission Earned</span>
                    <div className="font-mono font-black text-base text-amber-950">
                      {formatBHD(monthlyPayrollRow.earnedCommission)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600">
                      Adj: {monthlyPayrollRow.netAdjustments >= 0 ? '+' : ''}
                      {formatBHD(monthlyPayrollRow.netAdjustments)}
                    </div>
                    <div className="text-[11px] font-mono font-bold text-amber-900">
                      Net Comm: {formatBHD(monthlyPayrollRow.adjustedCommission)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                    <span className="text-[10px] font-bold uppercase text-emerald-800">Commission Settled</span>
                    <div className="font-mono font-black text-base text-emerald-900">
                      {formatBHD(monthlyPayrollRow.commissionPaid)}
                    </div>
                    <div className="text-[11px] font-mono font-bold text-rose-700">
                      Unpaid Comm: {formatBHD(monthlyPayrollRow.remainingCommission)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 text-white">
                    <span className="text-[10px] font-bold uppercase text-slate-300">
                      Total Remaining Due
                    </span>
                    <div className="font-mono font-black text-base text-emerald-300">
                      {formatBHD(monthlyPayrollRow.totalRemaining)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-300">
                      Combined Payable: {formatBHD(monthlyPayrollRow.totalMonthlyPayable)}
                    </div>
                  </div>
                </div>
              )}

              {/* Separate Pay Salary / Pay Commission Mini Form */}
              {payoutCategory && (
                <form
                  onSubmit={handleRecordPayout}
                  className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-3 text-xs"
                >
                  <div className="font-bold text-indigo-950 flex items-center justify-between">
                    <span>
                      Record {payoutCategory === 'salary' ? 'Monthly Salary' : 'Commission'} Payment ({selectedMonth})
                    </span>
                    <button
                      type="button"
                      onClick={() => setPayoutCategory(null)}
                      className="text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      required
                      value={payoutAmount}
                      onChange={(e) => setPayoutAmount(e.target.value)}
                      placeholder="Amount BHD"
                      className="px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono font-bold"
                    />
                    <input
                      type="date"
                      required
                      value={payoutDate}
                      onChange={(e) => setPayoutDate(e.target.value)}
                      className="px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono"
                    />
                    <select
                      value={payoutMethod}
                      onChange={(e) => setPayoutMethod(e.target.value as any)}
                      className="px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="BenefitPay">BenefitPay</option>
                    </select>
                    <input
                      type="text"
                      value={payoutNotes}
                      onChange={(e) => setPayoutNotes(e.target.value)}
                      placeholder="Notes / Reference..."
                      className="px-3 py-2 border border-slate-300 rounded-xl bg-white"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                    >
                      Save {payoutCategory === 'salary' ? 'Salary' : 'Commission'} Payment
                    </button>
                  </div>
                </form>
              )}

              {/* Bonus / Deduction Form */}
              {adjFormOpen && (
                <form
                  onSubmit={handleSaveAdjustment}
                  className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3 text-xs"
                >
                  <div className="font-bold text-amber-950 flex items-center justify-between">
                    <span>Add Manual Commission Bonus or Deduction ({selectedMonth})</span>
                    <button
                      type="button"
                      onClick={() => setAdjFormOpen(false)}
                      className="text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <select
                      value={adjType}
                      onChange={(e) => setAdjType(e.target.value as any)}
                      className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-xl bg-white font-bold"
                    >
                      <option value="bonus">+ Bonus</option>
                      <option value="deduction">- Deduction</option>
                    </select>
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      required
                      value={adjAmount}
                      onChange={(e) => setAdjAmount(e.target.value)}
                      placeholder="Amount BHD"
                      className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono font-bold"
                    />
                    <input
                      type="text"
                      required
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      placeholder="Mandatory audit reason (e.g. Monthly target bonus)"
                      className="sm:col-span-6 px-3 py-2 border border-slate-300 rounded-xl bg-white"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                    >
                      Save Adjustment
                    </button>
                  </div>
                </form>
              )}

              {/* Payments History & Adjustments Audit Log */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                    Salary &amp; Commission Payments ({monthlyPayrollRow?.payments.length ?? 0})
                  </div>
                  {!monthlyPayrollRow || monthlyPayrollRow.payments.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">No payouts this month.</div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {monthlyPayrollRow.payments.map((p) => (
                        <div key={p.id} className="p-3 flex items-center justify-between text-xs">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase ${
                                  p.paymentCategory === 'salary'
                                    ? 'bg-indigo-100 text-indigo-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {p.paymentCategory === 'salary' ? 'Salary' : 'Commission'}
                              </span>
                              <span className="font-mono font-semibold text-slate-800">{p.paymentDate}</span>
                              {p.paymentMethod && (
                                <span className="text-[10px] text-slate-500">• {p.paymentMethod}</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{p.notes || '-'}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-emerald-700">
                              {formatBHD(p.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => storage.deleteStaffCommissionPayment(p.id)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                              title="Delete payout"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                    Bonus / Deduction Audit Log ({monthlyPayrollRow?.adjustments.length ?? 0})
                  </div>
                  {!monthlyPayrollRow || monthlyPayrollRow.adjustments.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No manual adjustments recorded for {selectedMonth}.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {monthlyPayrollRow.adjustments.map((adj) => (
                        <div key={adj.id} className="p-3 flex items-center justify-between text-xs">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase ${
                                  adj.adjustmentType === 'bonus'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {adj.adjustmentType}
                              </span>
                              <span className="font-mono text-slate-600">{adj.date}</span>
                              {adj.createdByName && (
                                <span className="text-[10px] text-slate-400">by {adj.createdByName}</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-700 mt-0.5 font-medium">{adj.reason}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono font-bold ${
                                adj.adjustmentType === 'deduction' ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {adj.adjustmentType === 'deduction' ? '-' : '+'}
                              {formatBHD(adj.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => storage.deleteStaffCommissionAdjustment(adj.id)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                              title="Delete adjustment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeSubTab === 'documents' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <div>
                  <h4 className="text-xs font-black text-slate-900">
                    Individual Staff Reports &amp; Exports ({liveStaff.name})
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Uses selected date filter ({dateRangeLabel}) or statement month ({selectedMonth}). Strictly zero Hand Cash sections.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => exportStaffSalesCsv(liveStaff, filteredSales)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Export CSV</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(
                  [
                    ['complete_sales', '1. Complete Staff Sales Report', 'Full all-time invoice & profit summary PDF'],
                    ['invoice_wise', '2. Invoice-Wise Sales History', 'Filtered invoice list with workflow & due status'],
                    ['item_wise_sales', '3. Item-Wise Sales Report', 'Every sold product line with sales & profit'],
                    ['monthly_sales', '4. Monthly Sales Statement', `Full sales breakdown for month ${selectedMonth}`],
                    ['item_wise_commission', '5. Item-Wise Commission Breakdown', 'Each item with applied rate rule & commission'],
                    ['monthly_salary_commission', '6. Monthly Salary & Commission Statement', `Payslip-ready salary, bonuses & payouts (${selectedMonth})`],
                    ['date_range_sales', '7. Date-Range Filtered Sales Report', `Report scoped to: ${dateRangeLabel}`],
                  ] as Array<[StaffDocumentReportType, string, string]>
                ).map(([type, title, desc]) => (
                  <button
                    key={type}
                    type="button"
                    disabled={isGeneratingPdf}
                    onClick={() => handleDownloadPdf(type)}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 text-left transition-all cursor-pointer disabled:opacity-50 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-900 flex items-center justify-between gap-2">
                        <span>{title}</span>
                        <Printer className="w-4 h-4 text-indigo-600 shrink-0" />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">{desc}</p>
                    </div>
                    <span className="text-[10.5px] font-bold text-indigo-700">
                      Download A4 PDF →
                    </span>
                  </button>
                ))}

                {canViewProfitAndCost && (
                  <>
                    <button
                      type="button"
                      id="btn-staff-profit-history-pdf"
                      disabled={isGeneratingPdf}
                      onClick={() => handleDownloadProfitPdf('history')}
                      className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/40 hover:border-emerald-400 hover:bg-emerald-50 text-left transition-all cursor-pointer disabled:opacity-50 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-xs text-emerald-950 flex items-center justify-between gap-2">
                          <span>8. Staff Profit History Report (Period)</span>
                          <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0" />
                        </div>
                        <p className="text-[11px] text-emerald-800/80 mt-1">
                          Invoice &amp; item-wise FIFO cost, net sales, and actual profit for {dateRangeLabel}
                        </p>
                      </div>
                      <span className="text-[10.5px] font-bold text-emerald-700">
                        Download Profit A4 PDF →
                      </span>
                    </button>

                    <button
                      type="button"
                      id="btn-staff-monthly-profit-pdf"
                      disabled={isGeneratingPdf}
                      onClick={() => handleDownloadProfitPdf('monthly')}
                      className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/40 hover:border-emerald-400 hover:bg-emerald-50 text-left transition-all cursor-pointer disabled:opacity-50 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-xs text-emerald-950 flex items-center justify-between gap-2">
                          <span>9. Monthly Staff Profit Statement</span>
                          <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0" />
                        </div>
                        <p className="text-[11px] text-emerald-800/80 mt-1">
                          Complete monthly FIFO profit &amp; margin statement for month {selectedMonth}
                        </p>
                      </div>
                      <span className="text-[10.5px] font-bold text-emerald-700">
                        Download Profit A4 PDF →
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
