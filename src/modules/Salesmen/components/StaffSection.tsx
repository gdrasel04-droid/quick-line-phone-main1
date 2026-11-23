import React, { useState, useMemo } from 'react';
import {
  Users,
  Search,
  TrendingUp,
  Coins,
  Wallet,
  Sliders,
  ChevronRight,
  Printer,
  Briefcase,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { Sale, UserStaff } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { downloadStaffDocumentPdf } from '../../../utils/staffCommissionPdfGenerator';

interface StaffSectionProps {
  onOpenStaffProfile: (staff: UserStaff) => void;
  onOpenCommissionSettings: (staff: UserStaff) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const StaffSection: React.FC<StaffSectionProps> = ({
  onOpenStaffProfile,
  onOpenCommissionSettings,
  onNotify,
}) => {
  const { state, storage, activeUser } = useStorage();
  const perms = storage.getUserPermissions(activeUser);
  const canViewProfitAndCost = perms.canViewProfitAndCost;

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [periodPreset, setPeriodPreset] = useState<'all' | 'today' | 'this_month'>('all');
  const [isDownloadingId, setIsDownloadingId] = useState<string | null>(null);

  const staffList = useMemo(() => {
    return storage.getAllShopStaffForManagement();
  }, [state.users, state.activeShopId, storage]);

  const staffCards = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return staffList
      .filter((u) => {
        if (statusFilter === 'active' && u.active === false) return false;
        if (statusFilter === 'inactive' && u.active !== false) return false;
        if (q) {
          return (
            u.name.toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q) ||
            (u.phone || '').toLowerCase().includes(q) ||
            (u.customRoleName || u.role || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .map((u) => ({
        user: u,
        stats: storage.getStaffSalesStats(u.id, { preset: periodPreset }),
      }));
  }, [staffList, searchTerm, statusFilter, periodPreset, state.sales, state.users, storage]);

  const aggregate = useMemo(() => {
    let activeCount = 0;
    let totalInvoices = 0;
    let totalSales = 0;
    let grossProfit = 0;
    let earnedCommission = 0;
    let totalSalaries = 0;

    staffCards.forEach(({ user, stats }) => {
      if (user.active !== false) activeCount += 1;
      totalInvoices += stats.totalInvoices;
      totalSales += stats.netSales;
      grossProfit += stats.grossProfit;
      earnedCommission += stats.earnedCommission;
      totalSalaries += stats.monthlySalary;
    });

    return {
      totalStaff: staffCards.length,
      activeCount,
      totalInvoices,
      totalSales: Number(totalSales.toFixed(3)),
      grossProfit: Number(grossProfit.toFixed(3)),
      earnedCommission: Number(earnedCommission.toFixed(3)),
      totalSalaries: Number(totalSalaries.toFixed(3)),
    };
  }, [staffCards]);

  const handleToggleFieldAgentLink = (u: UserStaff) => {
    const nextEnable = !u.alsoEnableAsFieldAgent;
    storage.linkStaffToFieldAgent(u.id, nextEnable);
    onNotify(
      'success',
      nextEnable
        ? `"${u.name}" is now also enabled as a Field Sales Agent (Hand Cash ledger linked).`
        : `Disabled Field Sales Agent link for "${u.name}". Future sales route strictly to Main Shop Cash Drawer.`
    );
  };

  const handleQuickPdf = async (u: UserStaff) => {
    try {
      setIsDownloadingId(u.id);
      const stats = storage.getStaffSalesStats(u.id, { preset: periodPreset });
      const sid = u.shopId || storage.getActiveShopId();
      const settings = storage.getShopSettings(sid);
      const branch = storage.getAllShopsRaw().find((b) => b.id === sid);

      const now = new Date();
      const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const periodBounds = storage.getPeriodBounds({ preset: periodPreset });

      const allEmpPayments = storage
        .getStaffCommissionPayments(
          undefined,
          periodPreset === 'this_month' ? currentMonthStr : undefined
        )
        .filter(
          (p) =>
            p.staffUserId === u.id ||
            p.salesmanId === `staff:${u.id}` ||
            p.salesmanId === u.id ||
            (u.linkedSalesmanId && p.salesmanId === u.linkedSalesmanId)
        );
      const periodPayments =
        periodPreset === 'today'
          ? allEmpPayments.filter((p) => periodBounds.matchesDateFilter(p.paymentDate || p.createdAt))
          : allEmpPayments;

      const allEmpAdjustments = storage
        .getStaffCommissionAdjustments(
          undefined,
          periodPreset === 'this_month' ? currentMonthStr : undefined
        )
        .filter(
          (a) =>
            a.employeeKey === `staff:${u.id}` ||
            a.employeeId === u.id ||
            a.linkedUserId === u.id ||
            (u.linkedSalesmanId &&
              (a.employeeId === u.linkedSalesmanId || a.linkedSalesmanId === u.linkedSalesmanId))
        );
      const periodAdjustments =
        periodPreset === 'today'
          ? allEmpAdjustments.filter((a) => periodBounds.matchesDateFilter(a.date || a.createdAt))
          : allEmpAdjustments;

      const salaryPaid = Number(
        periodPayments
          .filter((p) => p.paymentCategory === 'salary')
          .reduce((sum, p) => sum + (p.amount || 0), 0)
          .toFixed(3)
      );
      const commissionPaid = Number(
        periodPayments
          .filter((p) => p.paymentCategory !== 'salary')
          .reduce((sum, p) => sum + (p.amount || 0), 0)
          .toFixed(3)
      );
      const netAdjustments = Number(
        periodAdjustments
          .reduce(
            (sum, a) => sum + (a.adjustmentType === 'deduction' ? -(a.amount || 0) : (a.amount || 0)),
            0
          )
          .toFixed(3)
      );
      const currentHandCash =
        u.alsoEnableAsFieldAgent && u.linkedSalesmanId
          ? storage.getSalesmanStats(u.linkedSalesmanId).currentHandCash
          : undefined;

      await downloadStaffDocumentPdf({
        shopName: settings?.storeName || settings?.shopName || branch?.name || 'QUICK BILL',
        shopLocation: settings?.address || settings?.location || branch?.location || '',
        shopPhone: settings?.phone || branch?.phone || '',
        shopEmail: settings?.email || branch?.email || '',
        shopTagline: settings?.tagline || '',
        shopCr: settings?.crNumber || branch?.crNumber || '',
        shopVatNumber: settings?.vatNumber || branch?.vatNumber || '',
        logoUrl: settings?.logoUrl || settings?.logo,
        staff: u,
        employeeId: u.id,
        roleLabel: u.customRoleName || u.role,
        reportType: periodPreset === 'this_month' ? 'monthly_sales' : 'complete_sales',
        sales: stats.sales,
        refundedSales: stats.refundedSales,
        dateRangeLabel:
          periodPreset === 'today'
            ? 'Today'
            : periodPreset === 'this_month'
            ? 'This Month'
            : 'All Time',
        monthLabel: periodPreset === 'this_month' ? currentMonthStr : undefined,
        monthlySalary: stats.monthlySalary,
        earnedCommission: stats.earnedCommission,
        salaryPaid,
        commissionPaid,
        netAdjustments,
        payments: periodPayments,
        adjustments: periodAdjustments,
        rule: stats.commissionInfo,
        isFieldAgent: Boolean(u.alsoEnableAsFieldAgent),
        currentHandCash,
        generatedByName: activeUser?.name || 'Shop Admin',
      });
      onNotify('success', `Downloaded Sales & Commission PDF for ${u.name}.`);
    } catch (err: any) {
      onNotify('error', err?.message || 'PDF download failed.');
    } finally {
      setIsDownloadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cash Drawer Policy Banner — Strictly NO Hand Cash / NO Handover */}
      <div className="bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900 text-white rounded-3xl p-5 shadow-md border border-emerald-900 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 border border-emerald-400/30 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              Main Shop Cash Drawer Routing
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-black tracking-tight">
            Shop Staff Sales, Commission &amp; Salary Directory
          </h2>
          <p className="text-xs text-emerald-100/80 max-w-2xl">
            Regular Staff sales go directly into the Main Shop Cash Drawer or selected payment method. Staff have no Hand Cash balance or Cash Handover requirements unless explicitly linked as a Field Agent.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="bg-white/10 p-3 rounded-2xl border border-white/10">
            <div className="text-[10px] uppercase font-bold text-emerald-200">Shop Staff</div>
            <div className="text-lg font-black font-mono mt-0.5">
              {aggregate.activeCount}/{aggregate.totalStaff}
            </div>
          </div>
          <div className="bg-white/10 p-3 rounded-2xl border border-white/10">
            <div className="text-[10px] uppercase font-bold text-emerald-200">Staff Sales</div>
            <div className="text-lg font-black font-mono text-cyan-200 mt-0.5">
              {formatBHD(aggregate.totalSales)}
            </div>
          </div>
          <div className="bg-white/10 p-3 rounded-2xl border border-white/10">
            <div className="text-[10px] uppercase font-bold text-emerald-200">Commission</div>
            <div className="text-lg font-black font-mono text-amber-300 mt-0.5">
              {formatBHD(aggregate.earnedCommission)}
            </div>
          </div>
          <div className="bg-white/10 p-3 rounded-2xl border border-white/10">
            <div className="text-[10px] uppercase font-bold text-emerald-200">Salaries</div>
            <div className="text-lg font-black font-mono text-emerald-300 mt-0.5">
              {formatBHD(aggregate.totalSalaries)}
            </div>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search staff by name, role, email, or phone..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 rounded-xl text-xs">
            {(
              [
                ['all', 'All Time'],
                ['today', 'Today'],
                ['this_month', 'This Month'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPeriodPreset(k)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  periodPreset === k ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="inline-flex p-1 bg-slate-100 rounded-xl text-xs">
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg font-bold capitalize cursor-pointer ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Staff Cards Grid */}
      {staffCards.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-dashed border-slate-300">
          <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800">No Shop Staff Found</h3>
          <p className="text-xs text-slate-500 mt-1">
            Add staff accounts in Users &amp; Staff Management to track their sales, invoices, commissions, and salaries here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {staffCards.map(({ user, stats }) => (
            <div
              key={user.id}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md transition-shadow overflow-hidden flex flex-col justify-between"
            >
              <div className="p-4 border-b border-slate-100 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl ${
                        user.avatarColor || 'bg-emerald-600'
                      } text-white flex items-center justify-center font-black text-sm shrink-0`}
                    >
                      {user.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-slate-900 text-sm truncate">
                        {user.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      user.active !== false
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border border-slate-200'
                    }`}
                  >
                    {user.active !== false ? 'Active' : 'Inactive'}
                  </span>
                </div>

                <div className="flex items-center flex-wrap gap-1.5 pt-1">
                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold capitalize">
                    {user.customRoleName || user.role}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                    Main Shop Cash Drawer
                  </span>
                  {user.alsoEnableAsFieldAgent && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                      + Field Agent
                    </span>
                  )}
                </div>

                <div className="flex items-center flex-wrap gap-1.5 pt-1 text-[10.5px]">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                    <Wallet className="w-3 h-3 text-indigo-600" />
                    Salary: {formatBHD(stats.monthlySalary)}/mo
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-semibold">
                    <Coins className="w-3 h-3 text-amber-600" />
                    {stats.commissionInfo.description}
                  </span>
                </div>
              </div>

              {/* Financial Stats — Strictly ZERO Hand Cash / Handover */}
              <div className="p-4 bg-slate-50/60 space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Invoices
                    </span>
                    <span className="text-base font-black font-mono text-slate-900">
                      {stats.totalInvoices}
                    </span>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Net Sales
                    </span>
                    <span className="text-base font-black font-mono text-blue-700">
                      {formatBHD(stats.netSales)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1 pt-1 text-[11px]">
                  <div className="flex justify-between text-slate-600">
                    <span>Paid / Collected:</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {formatBHD(stats.paidCollected)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Customer Due:</span>
                    <span className="font-mono font-bold text-rose-700">
                      {formatBHD(stats.dueBalance)}
                    </span>
                  </div>
                  {canViewProfitAndCost && (
                    <div className="flex justify-between text-emerald-800 font-semibold">
                      <span>Gross Profit:</span>
                      <span className="font-mono font-bold">{formatBHD(stats.grossProfit)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-amber-900 font-bold pt-1 border-t border-slate-200">
                    <span>Earned Commission:</span>
                    <span className="font-mono">{formatBHD(stats.earnedCommission)}</span>
                  </div>
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="p-3 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onOpenCommissionSettings(user)}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1 cursor-pointer"
                    title="Configure Salary & Commission"
                  >
                    <Sliders className="w-3 h-3 text-indigo-600" />
                    <span>Rule</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleFieldAgentLink(user)}
                    className={`px-2 py-1.5 rounded-lg text-[10.5px] font-bold border cursor-pointer flex items-center gap-1 ${
                      user.alsoEnableAsFieldAgent
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                    }`}
                    title="Toggle dual Field Sales Agent mode"
                  >
                    {user.alsoEnableAsFieldAgent ? (
                      <CheckCircle2 className="w-3 h-3 text-amber-600" />
                    ) : (
                      <Briefcase className="w-3 h-3" />
                    )}
                    <span>Field Mode</span>
                  </button>
                  <button
                    type="button"
                    disabled={isDownloadingId === user.id}
                    onClick={() => handleQuickPdf(user)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                    title="Quick Download PDF"
                  >
                    <Printer className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenStaffProfile(user)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  <span>Profile &amp; History</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
