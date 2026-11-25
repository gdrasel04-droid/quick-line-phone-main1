import React, { useState, useMemo } from 'react';
import {
  Coins,
  Wallet,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Search,
  Filter,
  Printer,
  Download,
  Plus,
  X,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
} from 'lucide-react';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { exportReportToExcel } from '../../../utils/universalReportExporter';
import {
  downloadStaffDocumentPdf,
  downloadStaffSalesHistoryPdf,
  downloadUnifiedMonthlyPayrollPdf,
  exportUnifiedPayrollCsv,
} from '../../../utils/staffCommissionPdfGenerator';
import { UserStaff } from '../../../types';

interface UnifiedPayrollReportTabProps {
  onOpenStaffProfile: (staff: UserStaff) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const UnifiedPayrollReportTab: React.FC<UnifiedPayrollReportTabProps> = ({
  onOpenStaffProfile,
  onNotify,
}) => {
  const { state, storage, activeUser } = useStorage();
  const perms = storage.getUserPermissions(activeUser);
  const canViewProfitAndCost = perms.canViewProfitAndCost;

  const currentMonthStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [typeFilter, setTypeFilter] = useState<'all' | 'staff' | 'field_agent' | 'linked'>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

  // Payout modal state (separating Salary vs Commission)
  const [payoutModal, setPayoutModal] = useState<{
    employeeKey: string;
    name: string;
    userId?: string;
    salesmanId?: string;
    shopId: string;
    category: 'salary' | 'commission';
    defaultAmount: number;
  } | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutDate, setPayoutDate] = useState(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  );
  const [payoutMethod, setPayoutMethod] = useState<'Cash' | 'Bank Transfer' | 'BenefitPay'>('Cash');
  const [payoutNotes, setPayoutNotes] = useState('');

  // Manual Bonus / Deduction modal
  const [adjustModal, setAdjustModal] = useState<{
    employeeKey: string;
    employeeType: 'staff' | 'field_agent';
    employeeId: string;
    employeeName: string;
    linkedSalesmanId?: string;
    linkedUserId?: string;
    shopId: string;
  } | null>(null);
  const [adjType, setAdjType] = useState<'bonus' | 'deduction'>('bonus');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const allRows = useMemo(() => {
    return storage.getUnifiedMonthlyPayrollReport(selectedMonth);
  }, [
    selectedMonth,
    state.sales,
    state.users,
    state.salesmen,
    state.staff_commission_payments,
    state.staff_commission_adjustments,
    storage,
  ]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allRows.filter((r) => {
      if (typeFilter !== 'all' && r.employeeType !== typeFilter) return false;
      if (q) {
        return (
          r.name.toLowerCase().includes(q) ||
          r.roleLabel.toLowerCase().includes(q) ||
          (r.phone && r.phone.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [allRows, typeFilter, searchTerm]);

  const totals = useMemo(() => {
    return filteredRows.reduce(
      (acc, r) => ({
        salary: Number((acc.salary + r.monthlySalary).toFixed(3)),
        salaryPaid: Number((acc.salaryPaid + r.salaryPaid).toFixed(3)),
        remainingSalary: Number((acc.remainingSalary + r.remainingSalary).toFixed(3)),
        earnedCommission: Number((acc.earnedCommission + r.earnedCommission).toFixed(3)),
        netAdjustments: Number((acc.netAdjustments + r.netAdjustments).toFixed(3)),
        commissionPaid: Number((acc.commissionPaid + r.commissionPaid).toFixed(3)),
        remainingCommission: Number((acc.remainingCommission + r.remainingCommission).toFixed(3)),
        totalRemaining: Number((acc.totalRemaining + r.totalRemaining).toFixed(3)),
      }),
      {
        salary: 0,
        salaryPaid: 0,
        remainingSalary: 0,
        earnedCommission: 0,
        netAdjustments: 0,
        commissionPaid: 0,
        remainingCommission: 0,
        totalRemaining: 0,
      }
    );
  }, [filteredRows]);

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const resolveShopMeta = (targetShopId?: string) => {
    const sid = targetShopId || storage.getActiveShopId();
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

  const getRowRefundedSales = (row: (typeof allRows)[number]) => {
    if (row.user) {
      return storage.getStaffSalesStats(row.user.id, {
        preset: 'custom',
        startDate: row.startDate,
        endDate: row.endDate,
      }).refundedSales;
    }
    if (row.salesman) {
      const sm = row.salesman;
      const smShopId = sm.shopId || 'branch_1';
      const nameLower = sm.name.trim().toLowerCase();
      const { matchesDateFilter } = storage.getPeriodBounds({
        preset: 'custom',
        startDate: row.startDate,
        endDate: row.endDate,
      });
      return (state.sales || []).filter(
        (s) =>
          s.status === 'refunded' &&
          s.assignmentMode !== 'staff' &&
          matchesDateFilter(s.date || s.createdAt) &&
          (s.salesmanId === sm.id ||
            (sm.linkedUserId &&
              s.assignedStaffId === sm.linkedUserId &&
              s.assignmentMode === 'field_agent') ||
            (!s.salesmanId &&
              !s.assignedStaffId &&
              (s.shopId || 'branch_1') === smShopId &&
              s.salesmanName &&
              !['not assigned', 'owner / admin', 'owner', 'admin'].includes(
                s.salesmanName.trim().toLowerCase()
              ) &&
              s.salesmanName.trim().toLowerCase() === nameLower))
      );
    }
    return [];
  };

  const enrichPayrollRow = (row: (typeof allRows)[number]) => {
    const currentHandCash =
      (row.employeeType === 'field_agent' || row.employeeType === 'linked') && row.salesman
        ? storage.getSalesmanStats(row.salesman.id).currentHandCash
        : undefined;
    return {
      ...row,
      employeeId: row.salesman?.nationalId || row.user?.id || row.salesman?.id || row.employeeKey,
      refundedSales: getRowRefundedSales(row),
      currentHandCash,
    };
  };

  const handleDownloadUnifiedPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      const periodRows = allRows
        .filter((r) => typeFilter === 'all' || r.employeeType === typeFilter)
        .map(enrichPayrollRow);
      await downloadUnifiedMonthlyPayrollPdf({
        ...resolveShopMeta(),
        month: selectedMonth,
        generatedByName: activeUser?.name || 'Shop Admin',
        rows: periodRows,
      });
      onNotify('success', `Monthly Salary & Commission PDF (${selectedMonth}) downloaded.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to generate unified payroll PDF.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadRowPdf = async (row: (typeof allRows)[number]) => {
    try {
      setIsGeneratingPdf(true);
      const enriched = enrichPayrollRow(row);
      const shopMeta = resolveShopMeta(row.shopId);

      if (row.user) {
        await downloadStaffDocumentPdf(
          {
            ...shopMeta,
            reportType: 'monthly_salary_commission',
            staff: row.user,
            employeeId: enriched.employeeId,
            roleLabel: row.roleLabel,
            dateRangeLabel: `Month ${selectedMonth}`,
            monthLabel: selectedMonth,
            sales: row.sales,
            refundedSales: enriched.refundedSales,
            earnedCommission: row.earnedCommission,
            monthlySalary: row.monthlySalary,
            salaryPaid: row.salaryPaid,
            commissionPaid: row.commissionPaid,
            netAdjustments: row.netAdjustments,
            payments: row.payments,
            adjustments: row.adjustments,
            rule: row.rule,
            isFieldAgent: row.employeeType === 'linked',
            currentHandCash: enriched.currentHandCash,
            generatedByName: activeUser?.name || 'Shop Admin',
          },
          `Monthly_Statement_${row.name.replace(/[\s/\\:]+/g, '_')}_${selectedMonth}.pdf`
        );
      } else if (row.salesman) {
        await downloadStaffSalesHistoryPdf(
          {
            ...shopMeta,
            salesman: row.salesman,
            employeeId: enriched.employeeId,
            roleLabel: row.roleLabel,
            sales: row.sales,
            refundedSales: enriched.refundedSales,
            dateRangeLabel: `${row.startDate} to ${row.endDate}`,
            monthLabel: selectedMonth,
            currentHandCash: enriched.currentHandCash,
            monthlySalary: row.monthlySalary,
            salaryPaid: row.salaryPaid,
            commissionPaid: row.commissionPaid,
            netAdjustments: row.netAdjustments,
            payments: row.payments,
            adjustments: row.adjustments,
            generatedByName: activeUser?.name || 'Shop Admin',
          },
          `Monthly_Statement_${row.name.replace(/[\s/\\:]+/g, '_')}_${selectedMonth}.pdf`
        );
      }
      onNotify('success', `Downloaded complete monthly statement PDF for ${row.name}.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to download employee PDF statement.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleSubmitPayout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutModal) return;
    const amt = parseFloat(payoutAmount);
    if (isNaN(amt) || amt <= 0) {
      onNotify('error', 'Enter a valid amount greater than 0.000 BHD.');
      return;
    }

    storage.addStaffCommissionPayment({
      shopId: payoutModal.shopId,
      salesmanId: payoutModal.salesmanId || payoutModal.employeeKey,
      staffUserId: payoutModal.userId,
      employeeType: payoutModal.userId ? 'staff' : 'field_agent',
      salesmanName: payoutModal.name,
      paymentCategory: payoutModal.category,
      month: selectedMonth,
      amount: amt,
      paymentDate: payoutDate,
      paymentMethod: payoutMethod,
      notes: payoutNotes.trim() || `${payoutModal.category === 'salary' ? 'Salary' : 'Commission'} payout (${payoutMethod})`,
    });

    onNotify(
      'success',
      `${payoutModal.category === 'salary' ? 'Salary' : 'Commission'} payment of ${formatBHD(amt)} saved for ${payoutModal.name}.`
    );
    setPayoutModal(null);
    setPayoutAmount('');
    setPayoutNotes('');
  };

  const handleSubmitAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModal) return;
    const amt = parseFloat(adjAmount);
    if (isNaN(amt) || amt <= 0) {
      onNotify('error', 'Adjustment amount must be greater than 0.000 BHD.');
      return;
    }
    if (!adjReason.trim()) {
      onNotify('error', 'Reason is required for the audit log.');
      return;
    }

    storage.addStaffCommissionAdjustment({
      employeeKey: adjustModal.employeeKey,
      employeeType: adjustModal.employeeType,
      employeeId: adjustModal.employeeId,
      employeeName: adjustModal.employeeName,
      linkedSalesmanId: adjustModal.linkedSalesmanId,
      linkedUserId: adjustModal.linkedUserId,
      month: selectedMonth,
      adjustmentType: adjType,
      amount: amt,
      reason: adjReason.trim(),
      shopId: adjustModal.shopId,
    });

    onNotify(
      'success',
      `Recorded ${adjType} of ${formatBHD(amt)} for ${adjustModal.employeeName}.`
    );
    setAdjustModal(null);
    setAdjAmount('');
    setAdjReason('');
  };

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-indigo-600" />
            <span className="text-xs font-bold text-slate-700">Reporting Month:</span>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-1 text-slate-600 hover:bg-white rounded-lg cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-1 text-slate-600 hover:bg-white rounded-lg cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Filter className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-700"
              >
                <option value="all">All Employees ({allRows.length})</option>
                <option value="staff">Shop Staff Only</option>
                <option value="field_agent">Field Agents Only</option>
                <option value="linked">Linked Dual-Role</option>
              </select>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search employee or role..."
                className="pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>

            <button
              type="button"
              disabled={isGeneratingPdf}
              onClick={handleDownloadUnifiedPdf}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isGeneratingPdf ? 'Generating...' : 'Download PDF (A4)'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const meta = resolveShopMeta();
                exportReportToExcel({
                  fileName: `Monthly_Payroll_${selectedMonth}.xlsx`,
                  reportTitle: 'MONTHLY STAFF & FIELD AGENT PAYROLL STATEMENT',
                  shopName: meta.shopName,
                  shopAddress: meta.shopLocation,
                  shopPhone: meta.shopPhone,
                  shopCr: meta.shopCr,
                  shopVat: meta.shopVatNumber,
                  periodLabel: `Month ${selectedMonth}`,
                  summaryRows: [
                    { label: 'Total Base Salaries (BHD)', value: totals.salary },
                    { label: 'Total Earned Commission (BHD)', value: totals.earnedCommission },
                    { label: 'Total Remaining Payable (BHD)', value: totals.totalRemaining },
                  ],
                  sheets: [
                    {
                      sheetName: 'Payroll Statement',
                      title: `All Matching Employees (${filteredRows.length})`,
                      headers: ['Employee Name', 'Role / Type', 'Invoices', 'Eligible Sales', 'Basic Salary', 'Salary Paid', 'Rem. Salary', 'Earned Comm.', 'Adjustments', 'Comm. Paid', 'Rem. Comm.', 'Total Remaining'],
                      rows: filteredRows.map((r) => [
                        r.name,
                        r.roleLabel,
                        r.invoiceCount,
                        r.totalEligibleSales,
                        r.monthlySalary,
                        r.salaryPaid,
                        r.remainingSalary,
                        r.earnedCommission,
                        r.netAdjustments,
                        r.commissionPaid,
                        r.remainingCommission,
                        r.totalRemaining,
                      ]),
                    },
                  ],
                });
              }}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={() => exportUnifiedPayrollCsv(selectedMonth, filteredRows)}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-500">
          Unified Payroll merges linked Staff &amp; Field Agent profiles into one deduplicated statement and tracks Salary vs Commission payouts separately without double-counting.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="p-3.5 bg-white rounded-2xl border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-500">Base Salaries</span>
          <div className="text-lg font-black font-mono text-indigo-700 mt-1">
            {formatBHD(totals.salary)}
          </div>
          <div className="text-[10.5px] font-mono text-emerald-700">
            Paid: {formatBHD(totals.salaryPaid)}
          </div>
        </div>

        <div className="p-3.5 bg-white rounded-2xl border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-500">Earned Commission</span>
          <div className="text-lg font-black font-mono text-amber-700 mt-1">
            {formatBHD(totals.earnedCommission)}
          </div>
          <div className="text-[10.5px] font-mono text-slate-600">
            Adj: {totals.netAdjustments >= 0 ? '+' : ''}
            {formatBHD(totals.netAdjustments)}
          </div>
        </div>

        <div className="p-3.5 bg-white rounded-2xl border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-500">Commission Paid</span>
          <div className="text-lg font-black font-mono text-emerald-700 mt-1">
            {formatBHD(totals.commissionPaid)}
          </div>
          <div className="text-[10.5px] font-mono text-rose-600">
            Rem: {formatBHD(totals.remainingCommission)}
          </div>
        </div>

        <div className="p-3.5 bg-white rounded-2xl border border-slate-200">
          <span className="text-[10px] font-bold uppercase text-slate-500">Salary Remaining</span>
          <div className="text-lg font-black font-mono text-rose-700 mt-1">
            {formatBHD(totals.remainingSalary)}
          </div>
          <div className="text-[10.5px] text-slate-400">Pending salary balance</div>
        </div>

        <div className="p-3.5 bg-slate-900 text-white rounded-2xl border border-slate-800 col-span-2 md:col-span-1">
          <span className="text-[10px] font-bold uppercase text-slate-300">Total Remaining Due</span>
          <div className="text-lg font-black font-mono text-emerald-300 mt-1">
            {formatBHD(totals.totalRemaining)}
          </div>
          <div className="text-[10.5px] text-slate-300">Salary + Comm. Remaining</div>
        </div>
      </div>

      {/* Unified Payroll Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-600">
              <tr>
                <th className="py-3 px-3.5">Employee &amp; Role</th>
                <th className="py-3 px-3 text-right">Sales &amp; Profit</th>
                <th className="py-3 px-3 text-right">Salary (Paid / Rem)</th>
                <th className="py-3 px-3 text-right">Commission + Adj</th>
                <th className="py-3 px-3 text-right">Comm (Paid / Rem)</th>
                <th className="py-3 px-3 text-right bg-indigo-50/50">Total Rem.</th>
                <th className="py-3 px-3.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-xs text-slate-400">
                    No staff or field agent payroll records match this filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.employeeKey} className="hover:bg-slate-50/80">
                    <td className="py-3 px-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-slate-900 text-sm">{row.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${
                            row.employeeType === 'linked'
                              ? 'bg-purple-50 text-purple-800 border-purple-200'
                              : row.employeeType === 'field_agent'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          {row.employeeType === 'linked'
                            ? 'Staff + Field Agent'
                            : row.employeeType === 'field_agent'
                            ? 'Field Agent'
                            : 'Staff'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {row.roleLabel} • {row.rule.description}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono">
                      <div className="font-bold text-slate-800">{formatBHD(row.totalSales)}</div>
                      <div className="text-[10.5px] text-slate-500">{row.totalInvoices} inv</div>
                      {canViewProfitAndCost && (
                        <div className="text-[10.5px] text-emerald-700 font-bold">
                          Prof: {formatBHD(row.grossProfit)}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono">
                      <div className="font-bold text-indigo-900">{formatBHD(row.monthlySalary)}</div>
                      <div className="text-[10.5px] text-emerald-700">Paid: {formatBHD(row.salaryPaid)}</div>
                      <div className="text-[10.5px] text-rose-700 font-bold">
                        Rem: {formatBHD(row.remainingSalary)}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono">
                      <div className="font-bold text-amber-800">{formatBHD(row.earnedCommission)}</div>
                      {row.netAdjustments !== 0 && (
                        <div className="text-[10.5px] text-slate-600">
                          Adj: {row.netAdjustments >= 0 ? '+' : ''}
                          {formatBHD(row.netAdjustments)}
                        </div>
                      )}
                      <div className="text-[10.5px] font-bold text-slate-900">
                        Net: {formatBHD(row.adjustedCommission)}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono">
                      <div className="text-emerald-700 font-bold">Paid: {formatBHD(row.commissionPaid)}</div>
                      <div className="text-rose-700 font-bold">Rem: {formatBHD(row.remainingCommission)}</div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono bg-indigo-50/40">
                      <div className="font-black text-indigo-950 text-sm">
                        {formatBHD(row.totalRemaining)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        of {formatBHD(row.totalMonthlyPayable)}
                      </div>
                    </td>

                    <td className="py-3 px-3.5 text-center">
                      <div className="inline-flex flex-wrap items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPayoutModal({
                              employeeKey: row.employeeKey,
                              name: row.name,
                              userId: row.user?.id,
                              salesmanId: row.salesman?.id,
                              shopId: row.shopId,
                              category: 'salary',
                              defaultAmount: row.remainingSalary,
                            });
                            setPayoutAmount(
                              row.remainingSalary > 0 ? row.remainingSalary.toFixed(3) : ''
                            );
                          }}
                          className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10.5px] cursor-pointer"
                        >
                          Pay Salary
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayoutModal({
                              employeeKey: row.employeeKey,
                              name: row.name,
                              userId: row.user?.id,
                              salesmanId: row.salesman?.id,
                              shopId: row.shopId,
                              category: 'commission',
                              defaultAmount: row.remainingCommission,
                            });
                            setPayoutAmount(
                              row.remainingCommission > 0 ? row.remainingCommission.toFixed(3) : ''
                            );
                          }}
                          className="px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10.5px] cursor-pointer"
                        >
                          Pay Comm.
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAdjustModal({
                              employeeKey: row.employeeKey,
                              employeeType: row.user ? 'staff' : 'field_agent',
                              employeeId: row.user?.id || row.salesman?.id || row.employeeKey,
                              employeeName: row.name,
                              linkedSalesmanId: row.salesman?.id,
                              linkedUserId: row.user?.id,
                              shopId: row.shopId,
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10.5px] cursor-pointer"
                        >
                          Adjust
                        </button>
                        <button
                          type="button"
                          disabled={isGeneratingPdf}
                          onClick={() => handleDownloadRowPdf(row)}
                          className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[10.5px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title={`Download complete A4 statement PDF for ${row.name}`}
                        >
                          <Printer className="w-3 h-3" />
                          <span>PDF</span>
                        </button>
                        {row.user && (
                          <button
                            type="button"
                            onClick={() => onOpenStaffProfile(row.user!)}
                            className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[10.5px] cursor-pointer"
                          >
                            Profile
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payout Modal */}
      {payoutModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="font-bold text-sm text-slate-900">
                Record {payoutModal.category === 'salary' ? 'Salary' : 'Commission'} Payment —{' '}
                {payoutModal.name}
              </div>
              <button
                type="button"
                onClick={() => setPayoutModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitPayout} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Amount (BHD)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-base"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Date</label>
                  <input
                    type="date"
                    required
                    value={payoutDate}
                    onChange={(e) => setPayoutDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Method</label>
                  <select
                    value={payoutMethod}
                    onChange={(e) => setPayoutMethod(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="BenefitPay">BenefitPay</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={payoutNotes}
                  onChange={(e) => setPayoutNotes(e.target.value)}
                  placeholder="Optional reference..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPayoutModal(null)}
                  className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                >
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Adjustment Modal */}
      {adjustModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-4 border-b border-slate-200 bg-amber-50 flex items-center justify-between">
              <div className="font-bold text-sm text-amber-950">
                Manual Commission Adjustment — {adjustModal.employeeName}
              </div>
              <button
                type="button"
                onClick={() => setAdjustModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitAdjustment} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Adjustment Type</label>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold"
                >
                  <option value="bonus">+ Bonus</option>
                  <option value="deduction">- Deduction</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Amount (BHD)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-base"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason (Audit Log) *</label>
                <input
                  type="text"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Enter mandatory reason..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustModal(null)}
                  className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl font-bold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                >
                  Save Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
