import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Search,
  Filter,
  Printer,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  UserCheck,
  Briefcase,
  Coins,
  Receipt,
} from 'lucide-react';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';
import { exportReportToExcel } from '../../../utils/universalReportExporter';
import {
  downloadCombinedEmployeeProfitPdf,
  downloadEmployeeProfitPdf,
  exportCombinedEmployeeProfitCsv,
} from '../../../utils/employeeProfitPdfGenerator';
import { EmployeeProfitReportEntry, Salesman, UserStaff } from '../../../types';

interface EmployeeProfitReportsTabProps {
  onOpenStaffProfile: (staff: UserStaff) => void;
  onOpenAgentHistory: (salesman: Salesman) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const EmployeeProfitReportsTab: React.FC<EmployeeProfitReportsTabProps> = ({
  onOpenStaffProfile,
  onOpenAgentHistory,
  onNotify,
}) => {
  const { state, storage, activeUser } = useStorage();
  const perms = storage.getUserPermissions(activeUser);
  const canViewProfitAndCost = perms.canViewProfitAndCost;

  const currentMonthStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const [reportMode, setReportMode] = useState<'monthly' | 'range'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [datePreset, setDatePreset] = useState<
    'all' | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year' | 'custom'
  >('this_month');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'staff' | 'field_agent' | 'linked'>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [expandedEmployeeKey, setExpandedEmployeeKey] = useState<string | null>(null);
  const [expandedInvoiceIds, setExpandedInvoiceIds] = useState<Record<string, boolean>>({});
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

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

  const reportOptions = useMemo(() => {
    if (reportMode === 'monthly') {
      return { month: selectedMonth };
    }
    return {
      dateFilter: {
        preset: datePreset,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      },
    };
  }, [reportMode, selectedMonth, datePreset, startDate, endDate]);

  const baseCombined = useMemo(() => {
    return storage.getCombinedEmployeeProfitReport({
      ...reportOptions,
      roleFilter,
      employeeKey: employeeFilter !== 'all' ? employeeFilter : undefined,
    });
  }, [
    reportOptions,
    roleFilter,
    employeeFilter,
    state.sales,
    state.users,
    state.salesmen,
    state.activeShopId,
    storage,
  ]);

  const allEmployeeOptions = useMemo(() => {
    return storage.getCombinedEmployeeProfitReport(reportOptions).rows;
  }, [reportOptions, state.sales, state.users, state.salesmen, state.activeShopId, storage]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return baseCombined.rows;
    return baseCombined.rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.roleLabel.toLowerCase().includes(q) ||
        (r.phone && r.phone.toLowerCase().includes(q)) ||
        r.invoices.some(
          (inv) =>
            inv.invoiceNumber.toLowerCase().includes(q) ||
            inv.customerName.toLowerCase().includes(q)
        )
    );
  }, [baseCombined.rows, searchTerm]);

  const displayedTotals = useMemo(() => {
    const totalInvoices = filteredRows.reduce((s, r) => s + r.totalInvoices, 0);
    const totalItemsSold = Number(
      filteredRows.reduce((s, r) => s + r.totalItemsSold, 0).toFixed(2)
    );
    const grossSales = Number(filteredRows.reduce((s, r) => s + r.grossSales, 0).toFixed(3));
    const totalDiscounts = Number(
      filteredRows.reduce((s, r) => s + r.totalDiscounts, 0).toFixed(3)
    );
    const netSales = Number(filteredRows.reduce((s, r) => s + r.netSales, 0).toFixed(3));
    const totalCost = Number(filteredRows.reduce((s, r) => s + r.totalCost, 0).toFixed(3));
    const totalProfit = Number(filteredRows.reduce((s, r) => s + r.totalProfit, 0).toFixed(3));
    const totalEarnedCommission = Number(
      filteredRows.reduce((s, r) => s + r.earnedCommission, 0).toFixed(3)
    );
    const profitMarginPct =
      netSales > 0 ? Number(((totalProfit / netSales) * 100).toFixed(1)) : 0;

    return {
      totalEmployees: filteredRows.length,
      totalInvoices,
      totalItemsSold,
      grossSales,
      totalDiscounts,
      netSales,
      totalCost,
      totalProfit,
      profitMarginPct,
      totalEarnedCommission,
    };
  }, [filteredRows]);

  const toggleInvoiceExpand = (saleId: string) => {
    setExpandedInvoiceIds((prev) => ({
      ...prev,
      [saleId]: !prev[saleId],
    }));
  };

  const roleFilterLabel =
    roleFilter === 'staff'
      ? 'Shop Staff Only'
      : roleFilter === 'field_agent'
      ? 'Field Agents Only'
      : roleFilter === 'linked'
      ? 'Dual-Role Staff & Agents'
      : 'All Staff & Field Agents (Deduplicated)';

  const handleDownloadCombinedPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      await downloadCombinedEmployeeProfitPdf({
        ...resolveShopMeta(),
        summary: {
          ...baseCombined,
          rows: filteredRows,
          totals: displayedTotals,
        },
        roleFilterLabel,
        generatedByName: activeUser?.name || 'Shop Administrator',
      });
      onNotify(
        'success',
        `Combined Profit Report PDF (${baseCombined.periodLabel}) downloaded.`
      );
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to generate Combined Profit PDF.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadIndividualPdf = async (row: EmployeeProfitReportEntry) => {
    try {
      setIsGeneratingPdf(true);
      await downloadEmployeeProfitPdf({
        ...resolveShopMeta(row.shopId),
        report: row,
        periodLabel: baseCombined.periodLabel,
        month: reportMode === 'monthly' ? selectedMonth : undefined,
        reportMode: reportMode === 'monthly' ? 'monthly' : 'history',
        generatedByName: activeUser?.name || 'Shop Administrator',
      });
      onNotify(
        'success',
        `Profit Report PDF for ${row.name} (${baseCombined.periodLabel}) downloaded.`
      );
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to generate Profit PDF.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  if (!canViewProfitAndCost) {
    return (
      <div className="bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-2 shadow-xs">
        <ShieldAlert className="w-8 h-8 text-rose-500 mx-auto" />
        <h3 className="text-sm font-black text-slate-900">Restricted Financial Section</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Your account role does not have permission to view product FIFO cost or gross profit reports.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-indigo-950 text-white rounded-3xl p-5 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              FIFO Profit Audit
            </span>
            <span className="text-xs text-slate-300">{baseCombined.periodLabel}</span>
          </div>
          <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
            Staff &amp; Field Agent Actual Profit Reports
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Invoice-wise &amp; item-wise FIFO cost, net sales, and actual gross profit per employee. Dual-role records are deduplicated cleanly, and commission is tracked separately.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const meta = resolveShopMeta();
              exportReportToExcel({
                fileName: `Employee_Profit_Report_${new Date().toISOString().slice(0, 10)}.xlsx`,
                reportTitle: 'STAFF & FIELD AGENT PROFITABILITY REPORT',
                shopName: meta.shopName,
                shopAddress: meta.shopLocation,
                shopPhone: meta.shopPhone,
                shopCr: meta.shopCr,
                shopVat: meta.shopVatNumber,
                periodLabel: baseCombined.periodLabel,
                summaryRows: [
                  { label: 'Total Net Sales (BHD)', value: displayedTotals.netSales },
                  { label: 'Total FIFO Cost (BHD)', value: displayedTotals.totalCost },
                  { label: 'Total Gross Profit (BHD)', value: displayedTotals.totalProfit },
                  { label: 'Total Earned Commission (BHD)', value: displayedTotals.totalEarnedCommission },
                ],
                sheets: [
                  {
                    sheetName: 'Employee Profit Summary',
                    title: `Filtered Staff & Agents (${filteredRows.length})`,
                    headers: ['Employee Name', 'Role / Type', 'Invoices', 'Items Sold', 'Gross Sales', 'Discounts', 'Net Sales', 'FIFO Cost', 'Gross Profit', 'Margin (%)', 'Earned Commission'],
                    rows: filteredRows.map((r) => [
                      r.name,
                      r.roleLabel,
                      r.totalInvoices,
                      r.totalItemsSold,
                      r.grossSales,
                      r.totalDiscounts,
                      r.netSales,
                      r.totalCost,
                      r.totalProfit,
                      r.profitMarginPct,
                      r.earnedCommission,
                    ]),
                  },
                ],
              });
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportCombinedEmployeeProfitCsv({
                ...baseCombined,
                rows: filteredRows,
                totals: displayedTotals,
              })
            }
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            id="btn-download-combined-profit-pdf"
            disabled={isGeneratingPdf}
            onClick={handleDownloadCombinedPdf}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>{isGeneratingPdf ? 'Generating...' : 'Download Combined Profit PDF'}</span>
          </button>
        </div>
      </div>

      {/* Filters & Period Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Report Mode Switcher */}
          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              id="btn-profit-mode-monthly"
              onClick={() => setReportMode('monthly')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                reportMode === 'monthly'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly Profit Report
            </button>
            <button
              type="button"
              id="btn-profit-mode-range"
              onClick={() => setReportMode('range')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                reportMode === 'range'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Custom Date-Range / History
            </button>
          </div>

          {reportMode === 'monthly' ? (
            <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-1.5 hover:bg-white rounded-lg text-slate-600 cursor-pointer"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <CalendarDays className="w-4 h-4 text-emerald-600 ml-1" />
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="text-xs font-mono font-bold text-slate-900 bg-transparent focus:outline-none px-1"
              />
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-1.5 hover:bg-white rounded-lg text-slate-600 cursor-pointer"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value as any)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="all">All Time</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="this_week">This Week</option>
                <option value="this_month">This Month</option>
                <option value="this_year">This Year</option>
                <option value="custom">Custom Range</option>
              </select>
              {datePreset === 'custom' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-xl font-mono text-xs"
                  />
                  <span className="text-slate-400">to</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-xl font-mono text-xs"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Second Filter Row: Role, Employee & Search */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100">
          <div className="md:col-span-3 flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              id="profit-role-filter"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as any);
                setEmployeeFilter('all');
              }}
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="all">All Roles (Staff + Field Agents)</option>
              <option value="staff">Shop Staff Only</option>
              <option value="field_agent">Field Agents Only</option>
              <option value="linked">Dual-Role (Staff + Agent)</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              id="profit-employee-filter"
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="all">All Employees ({allEmployeeOptions.length})</option>
              {allEmployeeOptions.map((emp) => (
                <option key={emp.employeeKey} value={emp.employeeKey}>
                  {emp.name} • {emp.roleLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search employee name, phone, invoice #, or customer..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">
            Active Employees
          </span>
          <span className="text-lg font-black text-slate-900 font-mono">
            {displayedTotals.totalEmployees}
          </span>
          <span className="text-[10px] text-slate-500 block">Deduplicated view</span>
        </div>

        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">
            Invoices / Items
          </span>
          <span className="text-lg font-black text-slate-900 font-mono">
            {displayedTotals.totalInvoices}{' '}
            <span className="text-xs font-bold text-slate-500">
              / {displayedTotals.totalItemsSold} qty
            </span>
          </span>
          <span className="text-[10px] text-slate-500 block">Refunds excluded</span>
        </div>

        <div className="bg-white p-3 rounded-2xl border border-blue-200 bg-blue-50/30 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-blue-700 block">Net Sales</span>
          <span className="text-lg font-black text-blue-800 font-mono">
            {formatBHD(displayedTotals.netSales)}
          </span>
          <span className="text-[10px] text-blue-600 block">
            Disc: {formatBHD(displayedTotals.totalDiscounts)}
          </span>
        </div>

        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-500 block">
            FIFO Cost (COGS)
          </span>
          <span className="text-lg font-black text-slate-700 font-mono">
            {formatBHD(displayedTotals.totalCost)}
          </span>
          <span className="text-[10px] text-slate-400 block">Actual purchase cost</span>
        </div>

        <div className="bg-emerald-50/80 p-3 rounded-2xl border border-emerald-300 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-emerald-800 flex items-center gap-1">
            <TrendingUp className="w-3 h-3" />
            <span>Actual Gross Profit</span>
          </span>
          <span
            className={`text-lg font-black font-mono ${
              displayedTotals.totalProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
            }`}
          >
            {formatBHD(displayedTotals.totalProfit)}
          </span>
          <span className="text-[10px] font-bold text-emerald-700 block">
            Margin: {displayedTotals.profitMarginPct.toFixed(1)}%
          </span>
        </div>

        <div className="bg-amber-50/70 p-3 rounded-2xl border border-amber-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-amber-800 flex items-center gap-1">
            <Coins className="w-3 h-3" />
            <span>Comm. (Separate)</span>
          </span>
          <span className="text-lg font-black text-amber-900 font-mono">
            {formatBHD(displayedTotals.totalEarnedCommission)}
          </span>
          <span className="text-[10px] text-amber-700 block">Not mixed with profit</span>
        </div>
      </div>

      {/* Employee Profit Table with Expandable Invoice-Wise & Item-Wise Breakdowns */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        {filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <TrendingUp className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-700">
              No Employee Profit Records Found
            </p>
            <p className="text-[11px] text-slate-400">
              Try changing the period, role filter, or search term.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-white text-[10.5px] uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-3 w-8"></th>
                  <th className="py-3 px-3">Employee &amp; Role</th>
                  <th className="py-3 px-3 text-right">Invoices</th>
                  <th className="py-3 px-3 text-right">Qty</th>
                  <th className="py-3 px-3 text-right">Net Sales</th>
                  <th className="py-3 px-3 text-right">FIFO Cost</th>
                  <th className="py-3 px-3 text-right">Actual Profit</th>
                  <th className="py-3 px-3 text-right">Margin</th>
                  <th className="py-3 px-3 text-right">Comm. (Sep.)</th>
                  <th className="py-3 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRows.map((row) => {
                  const isExpanded = expandedEmployeeKey === row.employeeKey;
                  return (
                    <React.Fragment key={row.employeeKey}>
                      <tr
                        className={`transition-colors ${
                          isExpanded ? 'bg-emerald-50/40' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedEmployeeKey(isExpanded ? null : row.employeeKey)
                            }
                            className="p-1 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                            title={
                              isExpanded
                                ? 'Collapse invoice breakdown'
                                : 'Expand invoice & item profit breakdown'
                            }
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4 text-emerald-700" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                row.employeeType === 'field_agent'
                                  ? 'bg-indigo-100 text-indigo-700'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {row.employeeType === 'field_agent' ? (
                                <Briefcase className="w-3.5 h-3.5" />
                              ) : (
                                <UserCheck className="w-3.5 h-3.5" />
                              )}
                            </span>
                            <div>
                              <div className="font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                                <span>{row.name}</span>
                                {!row.active && (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-200 text-slate-600">
                                    Inactive
                                  </span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-slate-500 font-medium">
                                {row.roleLabel}
                                {row.phone && row.phone !== '-' ? ` • ${row.phone}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-800">
                          {row.totalInvoices}
                          {row.refundedInvoicesCount > 0 && (
                            <span className="block text-[9.5px] text-rose-600 font-semibold">
                              +{row.refundedInvoicesCount} ref (0)
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-mono font-semibold text-slate-700">
                          {row.totalItemsSold}
                        </td>

                        <td className="py-3 px-3 text-right font-mono font-bold text-blue-800 whitespace-nowrap">
                          {formatBHD(row.netSales)}
                        </td>

                        <td className="py-3 px-3 text-right font-mono text-slate-600 whitespace-nowrap">
                          {formatBHD(row.totalCost)}
                        </td>

                        <td
                          className={`py-3 px-3 text-right font-mono font-black whitespace-nowrap ${
                            row.totalProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatBHD(row.totalProfit)}
                        </td>

                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-700 whitespace-nowrap">
                          {row.profitMarginPct.toFixed(1)}%
                        </td>

                        <td className="py-3 px-3 text-right font-mono font-bold text-amber-800 whitespace-nowrap">
                          {formatBHD(row.earnedCommission)}
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              disabled={isGeneratingPdf}
                              onClick={() => handleDownloadIndividualPdf(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10.5px] cursor-pointer disabled:opacity-50"
                              title={`Download Individual Profit PDF for ${row.name}`}
                            >
                              <Printer className="w-3 h-3" />
                              <span>Profit PDF</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (row.user) {
                                  onOpenStaffProfile(row.user);
                                } else if (row.salesman) {
                                  onOpenAgentHistory(row.salesman);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-[10.5px] cursor-pointer"
                            >
                              Details
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Invoice-Wise & Item-Wise FIFO Profit Drilldown */}
                      {isExpanded && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={10} className="p-4 border-t border-b border-emerald-200">
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-xs font-black text-slate-900">
                                  <Receipt className="w-4 h-4 text-emerald-700" />
                                  <span>
                                    {row.name} — Invoice-Wise &amp; Item-Wise Profit Breakdown (
                                    {row.invoices.length} invoices)
                                  </span>
                                </div>
                                <span className="text-[10.5px] font-semibold text-slate-500">
                                  Click any invoice row to inspect line-by-line FIFO cost and profit
                                </span>
                              </div>

                              {row.invoices.length === 0 ? (
                                <div className="p-4 bg-white rounded-xl border border-slate-200 text-center text-[11px] text-slate-500">
                                  No completed invoices recorded for {row.name} in{' '}
                                  {baseCombined.periodLabel}.
                                </div>
                              ) : (
                                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                                  <table className="w-full text-left text-[11px]">
                                    <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                                      <tr>
                                        <th className="py-2 px-3">Date</th>
                                        <th className="py-2 px-3">Invoice #</th>
                                        <th className="py-2 px-3">Customer</th>
                                        <th className="py-2 px-3 text-right">Qty</th>
                                        <th className="py-2 px-3 text-right">Net Sale</th>
                                        <th className="py-2 px-3 text-right">FIFO Cost</th>
                                        <th className="py-2 px-3 text-right">Actual Profit</th>
                                        <th className="py-2 px-3 text-right">Margin</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {row.invoices.map((inv) => {
                                        const invOpen = Boolean(expandedInvoiceIds[inv.saleId]);
                                        return (
                                          <React.Fragment key={inv.saleId}>
                                            <tr
                                              onClick={() => toggleInvoiceExpand(inv.saleId)}
                                              className="hover:bg-emerald-50/40 cursor-pointer"
                                            >
                                              <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                                                {formatDateTime12h(inv.date)}
                                              </td>
                                              <td className="py-2 px-3 font-mono font-bold text-indigo-700 whitespace-nowrap">
                                                {inv.invoiceNumber}
                                                {inv.isReassigned && (
                                                  <span className="ml-1 px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-sans font-bold">
                                                    Reassigned
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2 px-3 text-slate-800 font-medium">
                                                {inv.customerName}
                                              </td>
                                              <td className="py-2 px-3 text-right font-mono">
                                                {inv.totalQty}
                                              </td>
                                              <td className="py-2 px-3 text-right font-mono font-bold text-blue-800">
                                                {formatBHD(inv.netSales)}
                                              </td>
                                              <td className="py-2 px-3 text-right font-mono text-slate-600">
                                                {formatBHD(inv.cost)}
                                              </td>
                                              <td
                                                className={`py-2 px-3 text-right font-mono font-black ${
                                                  inv.profit >= 0
                                                    ? 'text-emerald-700'
                                                    : 'text-rose-700'
                                                }`}
                                              >
                                                {formatBHD(inv.profit)}
                                              </td>
                                              <td className="py-2 px-3 text-right font-mono text-slate-600">
                                                {inv.marginPct.toFixed(1)}%{' '}
                                                {invOpen ? '▲' : '▼'}
                                              </td>
                                            </tr>
                                            {invOpen && (
                                              <tr className="bg-slate-50">
                                                <td colSpan={8} className="px-4 py-2.5">
                                                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                                                    <table className="w-full text-left text-[10.5px]">
                                                      <thead className="bg-slate-800 text-white text-[9.5px] uppercase">
                                                        <tr>
                                                          <th className="py-1.5 px-2.5">
                                                            Product Name
                                                          </th>
                                                          <th className="py-1.5 px-2.5 text-right">
                                                            Qty
                                                          </th>
                                                          <th className="py-1.5 px-2.5 text-right">
                                                            Unit Price
                                                          </th>
                                                          <th className="py-1.5 px-2.5 text-right">
                                                            Net Sale
                                                          </th>
                                                          <th className="py-1.5 px-2.5 text-right">
                                                            FIFO Cost
                                                          </th>
                                                          <th className="py-1.5 px-2.5 text-right">
                                                            Actual Profit
                                                          </th>
                                                          <th className="py-1.5 px-2.5 text-right">
                                                            Margin
                                                          </th>
                                                        </tr>
                                                      </thead>
                                                      <tbody className="divide-y divide-slate-100">
                                                        {inv.items.map((it, idx) => (
                                                          <tr
                                                            key={`${inv.saleId}-${idx}`}
                                                            className={
                                                              it.isReturned
                                                                ? 'bg-rose-50/70 text-rose-700'
                                                                : ''
                                                            }
                                                          >
                                                            <td className="py-1.5 px-2.5 font-semibold">
                                                              {it.productName}
                                                              {it.isReturned && (
                                                                <span className="ml-1.5 px-1.5 py-0.2 bg-rose-200 text-rose-900 rounded text-[9px] font-bold">
                                                                  RETURNED
                                                                </span>
                                                              )}
                                                            </td>
                                                            <td className="py-1.5 px-2.5 text-right font-mono">
                                                              {it.quantity}
                                                            </td>
                                                            <td className="py-1.5 px-2.5 text-right font-mono">
                                                              {formatBHD(it.unitSellingPrice)}
                                                            </td>
                                                            <td className="py-1.5 px-2.5 text-right font-mono font-semibold text-blue-800">
                                                              {formatBHD(it.netRevenue)}
                                                            </td>
                                                            <td className="py-1.5 px-2.5 text-right font-mono text-slate-600">
                                                              {formatBHD(it.cost)}
                                                            </td>
                                                            <td
                                                              className={`py-1.5 px-2.5 text-right font-mono font-bold ${
                                                                it.profit >= 0
                                                                  ? 'text-emerald-700'
                                                                  : 'text-rose-700'
                                                              }`}
                                                            >
                                                              {formatBHD(it.profit)}
                                                            </td>
                                                            <td className="py-1.5 px-2.5 text-right font-mono">
                                                              {it.marginPct.toFixed(1)}%
                                                            </td>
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
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot className="bg-emerald-50 border-t-2 border-emerald-200 font-black text-xs">
                <tr>
                  <td colSpan={2} className="py-3 px-3 text-slate-900">
                    TOTAL ({displayedTotals.totalEmployees} EMPLOYEES)
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-900">
                    {displayedTotals.totalInvoices}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-800">
                    {displayedTotals.totalItemsSold}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-blue-800">
                    {formatBHD(displayedTotals.netSales)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-700">
                    {formatBHD(displayedTotals.totalCost)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-emerald-800">
                    {formatBHD(displayedTotals.totalProfit)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-emerald-800">
                    {displayedTotals.profitMarginPct.toFixed(1)}%
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-amber-900">
                    {formatBHD(displayedTotals.totalEarnedCommission)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
