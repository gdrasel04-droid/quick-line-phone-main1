import React, { useState, useMemo } from 'react';
import {
  Wrench,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Package,
  UserCheck,
  DollarSign,
  Search,
  Filter,
  Phone,
  Calendar,
  Layers,
  ChevronRight,
} from 'lucide-react';
import { RepairTicket, RepairStatus } from '../../../types';
import { formatDateTime12h } from '../../../utils/dateUtils';
import {
  getRepairFinancials,
  isRepairRevenueRecognized,
  getRepairCompletionDate,
} from '../../../services/storage';
import { useStorage } from '../../../hooks/useStorage';

interface RepairsReportSectionProps {
  repairs: RepairTicket[];
  periodLabel: string;
  isDateInPeriod: (dateStr: string) => boolean;
  formatBHD: (val: number) => string;
}

export const RepairsReportSection: React.FC<RepairsReportSectionProps> = ({
  repairs,
  periodLabel,
  isDateInPeriod,
  formatBHD,
}) => {
  const { storage } = useStorage();
  const canViewCostAndProfit = storage.hasSpecialPermission('viewProfitAndCost');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedTechnician, setSelectedTechnician] = useState<string>('all');

  // Filter repairs by the active period (using completion/handover date for completed repairs, or receivedDate)
  const periodRepairs = useMemo(() => {
    const seen = new Set<string>();
    return repairs.filter((r) => {
      if (!r || !r.id || seen.has(r.id)) return false;
      seen.add(r.id);
      const completionDate = getRepairCompletionDate(r);
      const receivedDate = r.receivedDate || r.createdAt || '';
      return isDateInPeriod(completionDate) || isDateInPeriod(receivedDate);
    });
  }, [repairs, isDateInPeriod]);

  // Status metrics for the active period
  const statusCounts = useMemo(() => {
    const counts: Record<RepairStatus, number> = {
      received: 0,
      diagnosing: 0,
      in_progress: 0,
      waiting_parts: 0,
      ready: 0,
      delivered: 0,
      cancelled: 0,
    };

    periodRepairs.forEach((r) => {
      if (counts[r.status] !== undefined) {
        counts[r.status]++;
      } else {
        counts.received++;
      }
    });

    return counts;
  }, [periodRepairs]);

  // Financial calculations for the active period using synchronized repair financials
  const financialMetrics = useMemo(() => {
    let revenue = 0;
    let partsCost = 0;
    let laborCharges = 0;
    let advanceCollected = 0;
    let balanceDue = 0;

    periodRepairs.forEach((r) => {
      if (r.status === 'cancelled') return;

      const fin = getRepairFinancials(r);
      if (fin.isReceived && isDateInPeriod(getRepairCompletionDate(r))) {
        revenue += fin.repairRevenue;
        partsCost += fin.repairCost;
        laborCharges += fin.laborCost;
      }
      advanceCollected += fin.advancePaid;
      balanceDue += fin.balanceDue;
    });

    const profit = Number((revenue - partsCost).toFixed(3));

    return {
      revenue: Number(revenue.toFixed(3)),
      partsCost: Number(partsCost.toFixed(3)),
      laborCharges: Number(laborCharges.toFixed(3)),
      profit,
      advanceCollected: Number(advanceCollected.toFixed(3)),
      balanceDue: Number(balanceDue.toFixed(3)),
    };
  }, [periodRepairs, isDateInPeriod]);

  // Technician-wise repair summary
  const technicianSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        techName: string;
        totalTickets: number;
        completed: number;
        inProgress: number;
        waitingParts: number;
        revenue: number;
        partsCost: number;
        laborCost: number;
        profit: number;
      }
    >();

    periodRepairs.forEach((r) => {
      const techName = r.technicianName || 'Unassigned';
      const existing = map.get(techName) || {
        techName,
        totalTickets: 0,
        completed: 0,
        inProgress: 0,
        waitingParts: 0,
        revenue: 0,
        partsCost: 0,
        laborCost: 0,
        profit: 0,
      };

      existing.totalTickets++;

      if (r.status === 'delivered' || r.status === 'ready') {
        existing.completed++;
      } else if (r.status === 'in_progress' || r.status === 'diagnosing' || r.status === 'received') {
        existing.inProgress++;
      } else if (r.status === 'waiting_parts') {
        existing.waitingParts++;
      }

      if (r.status !== 'cancelled') {
        const pCost =
          r.partsCost !== undefined
            ? r.partsCost
            : (r.spareParts || []).reduce(
                (sum, sp) => sum + (sp.costPrice || 0) * (sp.quantity || 1),
                0
              );
        const fCost = r.finalCost || r.estimatedCost || 0;
        const lCost =
          r.laborCost !== undefined
            ? r.laborCost
            : Math.max(0, fCost - pCost);

        existing.revenue += fCost;
        existing.partsCost += pCost;
        existing.laborCost += lCost;
        existing.profit += Math.max(0, fCost - pCost);
      }

      map.set(techName, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.totalTickets - a.totalTickets);
  }, [periodRepairs]);

  // Unique list of technicians for filter dropdown
  const technicianOptions = useMemo(() => {
    const set = new Set<string>();
    repairs.forEach((r) => {
      if (r.technicianName) set.add(r.technicianName);
    });
    return Array.from(set);
  }, [repairs]);

  // Filtered tickets for the table
  const filteredTickets = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();

    return periodRepairs.filter((r) => {
      // Status filter
      if (statusFilter !== 'all' && r.status !== statusFilter) {
        return false;
      }

      // Tech filter
      if (selectedTechnician !== 'all' && r.technicianName !== selectedTechnician) {
        return false;
      }

      // Search term
      if (q) {
        const matchTicket = r.ticketNumber && r.ticketNumber.toLowerCase().includes(q);
        const matchCust = r.customerName && r.customerName.toLowerCase().includes(q);
        const matchPhone = r.customerPhone && r.customerPhone.toLowerCase().includes(q);
        const matchBrand = r.deviceBrand && r.deviceBrand.toLowerCase().includes(q);
        const matchModel = r.deviceModel && r.deviceModel.toLowerCase().includes(q);
        const matchImei = r.imeiOrSerial && r.imeiOrSerial.toLowerCase().includes(q);
        const matchIssue = r.issueDescription && r.issueDescription.toLowerCase().includes(q);
        return matchTicket || matchCust || matchPhone || matchBrand || matchModel || matchImei || matchIssue;
      }

      return true;
    });
  }, [periodRepairs, statusFilter, selectedTechnician, searchTerm]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. Primary Financial & Revenue KPIs for the selected period */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${canViewCostAndProfit ? 'lg:grid-cols-4' : 'lg:grid-cols-2'} gap-3`}>
        {/* Repair Revenue */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Repair Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {formatBHD(financialMetrics.revenue)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Total billed for {periodRepairs.length} ticket{periodRepairs.length === 1 ? '' : 's'} ({periodLabel})
          </div>
        </div>

        {/* Spare Parts Cost */}
        {canViewCostAndProfit && (
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
              <span>Spare Parts Cost</span>
              <Package className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black text-amber-700 font-mono mt-1">
              {formatBHD(financialMetrics.partsCost)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Component acquisition cost used in service
            </div>
          </div>
        )}

        {/* Labor Charges */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Labor Charges</span>
            <Wrench className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-blue-700 font-mono mt-1">
            {formatBHD(financialMetrics.laborCost)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Technician workshop service fees
          </div>
        </div>

        {/* Net Repair Profit */}
        {canViewCostAndProfit && (
          <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
            <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center justify-between">
              <span>Repair Profit</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
              {formatBHD(financialMetrics.profit)}
            </div>
            <div className="text-[11px] text-emerald-800 mt-1">
              Revenue minus parts wholesale cost
            </div>
          </div>
        )}
      </div>

      {/* 2. Pipeline Status Distribution (Received, Diagnosing, In Progress, Waiting for Parts, Ready, Delivered, Cancelled) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-blue-600" />
              <span>Repair Pipeline Status ({periodRepairs.length} Total in {periodLabel})</span>
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Click any status pill to filter the records table below
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {/* Received */}
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'received' ? 'all' : 'received')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'received'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-slate-50 border-slate-200 hover:border-slate-300 text-slate-800'
            }`}
          >
            <div className="text-[10px] font-bold uppercase opacity-80">Received</div>
            <div className="text-lg font-black font-mono mt-0.5">{statusCounts.received}</div>
          </button>

          {/* Diagnosing */}
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'diagnosing' ? 'all' : 'diagnosing')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'diagnosing'
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-slate-50 border-slate-200 hover:border-slate-300 text-slate-800'
            }`}
          >
            <div className="text-[10px] font-bold uppercase opacity-80">Diagnosing</div>
            <div className="text-lg font-black font-mono mt-0.5">{statusCounts.diagnosing}</div>
          </button>

          {/* In Progress */}
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'in_progress' ? 'all' : 'in_progress')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'in_progress'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-blue-50/50 border-blue-200 hover:border-blue-300 text-blue-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-blue-700 opacity-90">In Progress</div>
            <div className="text-lg font-black font-mono mt-0.5 text-blue-900">{statusCounts.in_progress}</div>
          </button>

          {/* Waiting for Parts */}
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'waiting_parts' ? 'all' : 'waiting_parts')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'waiting_parts'
                ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                : 'bg-amber-50/50 border-amber-200 hover:border-amber-300 text-amber-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-amber-700 opacity-90">Waiting Parts</div>
            <div className="text-lg font-black font-mono mt-0.5 text-amber-900">{statusCounts.waiting_parts}</div>
          </button>

          {/* Ready for Pickup */}
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'ready' ? 'all' : 'ready')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'ready'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                : 'bg-emerald-50/50 border-emerald-200 hover:border-emerald-300 text-emerald-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-emerald-700 opacity-90">Ready</div>
            <div className="text-lg font-black font-mono mt-0.5 text-emerald-900">{statusCounts.ready}</div>
          </button>

          {/* Delivered */}
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'delivered' ? 'all' : 'delivered')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'delivered'
                ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                : 'bg-teal-50/50 border-teal-200 hover:border-teal-300 text-teal-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-teal-700 opacity-90">Delivered</div>
            <div className="text-lg font-black font-mono mt-0.5 text-teal-900">{statusCounts.delivered}</div>
          </button>

          {/* Cancelled / Unrepairable */}
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'cancelled' ? 'all' : 'cancelled')}
            className={`p-2.5 rounded-xl border text-left transition-all ${
              statusFilter === 'cancelled'
                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                : 'bg-rose-50/50 border-rose-200 hover:border-rose-300 text-rose-950'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-rose-700 opacity-90">Cancelled</div>
            <div className="text-lg font-black font-mono mt-0.5 text-rose-900">{statusCounts.cancelled}</div>
          </button>
        </div>
      </div>

      {/* 3. Technician-Wise Repair Summary */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-600" />
              <span>Technician-Wise Performance Summary</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Assigned jobs, completion rate, parts consumption, and gross repair margin per technician
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {technicianSummary.length} Technician{technicianSummary.length === 1 ? '' : 's'} Active
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3">Technician Name</th>
                <th className="p-3 text-center">Assigned Jobs</th>
                <th className="p-3 text-center">Completed / Ready</th>
                <th className="p-3 text-center">In Progress / Pending</th>
                <th className="p-3 text-right">Revenue Generated</th>
                {canViewCostAndProfit && <th className="p-3 text-right">Parts Cost</th>}
                <th className="p-3 text-right">Labor Charges</th>
                {canViewCostAndProfit && <th className="p-3 text-right font-bold text-emerald-700">Net Profit</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {technicianSummary.length === 0 ? (
                <tr>
                  <td colSpan={canViewCostAndProfit ? 8 : 6} className="p-6 text-center text-slate-400">
                    No repair records found for the selected period.
                  </td>
                </tr>
              ) : (
                technicianSummary.map((tech) => (
                  <tr key={tech.techName} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 font-bold text-slate-900 flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-[10px]">
                        {tech.techName.charAt(0)}
                      </div>
                      <span>{tech.techName}</span>
                    </td>
                    <td className="p-3 text-center font-mono font-bold text-slate-800">
                      {tech.totalTickets}
                    </td>
                    <td className="p-3 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {tech.completed}
                      </span>
                    </td>
                    <td className="p-3 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-amber-50 text-amber-700 border border-amber-200">
                        {tech.inProgress + tech.waitingParts}
                      </span>
                    </td>
                    <td className="p-3 text-right font-mono text-slate-900 font-bold whitespace-nowrap">
                      {formatBHD(tech.revenue)}
                    </td>
                    {canViewCostAndProfit && (
                      <td className="p-3 text-right font-mono text-amber-700 whitespace-nowrap">
                        {formatBHD(tech.partsCost)}
                      </td>
                    )}
                    <td className="p-3 text-right font-mono text-blue-700 whitespace-nowrap">
                      {formatBHD(tech.laborCost)}
                    </td>
                    {canViewCostAndProfit && (
                      <td className="p-3 text-right font-mono font-black text-emerald-700 text-sm whitespace-nowrap">
                        {formatBHD(tech.profit)}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Itemized Repair Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-blue-600" />
              <span>Itemized Repair Tickets ({filteredTickets.length} of {periodRepairs.length})</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Service job status, device details, parts vs labor breakdown, and customer balances
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Technician Filter Dropdown */}
            {technicianOptions.length > 1 && (
              <select
                value={selectedTechnician}
                onChange={(e) => setSelectedTechnician(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="all">All Technicians</option>
                {technicianOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}

            {/* Status Filter Dropdown */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">All Statuses ({periodRepairs.length})</option>
              <option value="received">Received ({statusCounts.received})</option>
              <option value="diagnosing">Diagnosing ({statusCounts.diagnosing})</option>
              <option value="in_progress">In Progress ({statusCounts.in_progress})</option>
              <option value="waiting_parts">Waiting for Parts ({statusCounts.waiting_parts})</option>
              <option value="ready">Ready for Pickup ({statusCounts.ready})</option>
              <option value="delivered">Delivered ({statusCounts.delivered})</option>
              <option value="cancelled">Cancelled / Unrepairable ({statusCounts.cancelled})</option>
            </select>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search ticket, customer, IMEI..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white placeholder:text-slate-400 focus:ring-1 focus:ring-blue-500 focus:outline-none w-52"
              />
            </div>
          </div>
        </div>

        {filteredTickets.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            No repair tickets matched the active filters for this period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3">Ticket / Date</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Device Details</th>
                  <th className="p-3">Issue</th>
                  <th className="p-3">Technician</th>
                  <th className="p-3 text-center">Status</th>
                  {canViewCostAndProfit && <th className="p-3 text-right">Parts Cost</th>}
                  <th className="p-3 text-right">Labor</th>
                  <th className="p-3 text-right font-bold text-slate-900">Total Billed</th>
                  <th className="p-3 text-right text-rose-700">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTickets.map((ticket) => {
                  const pCost =
                    ticket.partsCost !== undefined
                      ? ticket.partsCost
                      : (ticket.spareParts || []).reduce(
                          (sum, sp) => sum + (sp.costPrice || 0) * (sp.quantity || 1),
                          0
                        );
                  const fCost = ticket.finalCost || ticket.estimatedCost || 0;
                  const lCost =
                    ticket.laborCost !== undefined
                      ? ticket.laborCost
                      : Math.max(0, fCost - pCost);

                  let statusBadge = (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                      {ticket.status}
                    </span>
                  );

                  if (ticket.status === 'delivered') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Delivered</span>
                      </span>
                    );
                  } else if (ticket.status === 'ready') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Ready</span>
                      </span>
                    );
                  } else if (ticket.status === 'in_progress') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                        <Clock className="w-3 h-3" />
                        <span>In Progress</span>
                      </span>
                    );
                  } else if (ticket.status === 'waiting_parts') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        <AlertCircle className="w-3 h-3" />
                        <span>Waiting Parts</span>
                      </span>
                    );
                  } else if (ticket.status === 'diagnosing') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        <Clock className="w-3 h-3" />
                        <span>Diagnosing</span>
                      </span>
                    );
                  } else if (ticket.status === 'cancelled') {
                    statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <XCircle className="w-3 h-3" />
                        <span>Cancelled</span>
                      </span>
                    );
                  }

                  return (
                    <tr key={ticket.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3">
                        <div className="font-mono font-bold text-blue-600">
                          {ticket.ticketNumber}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                          <Calendar className="w-2.5 h-2.5" />
                          <span>{formatDateTime12h(ticket.receivedDate || ticket.createdAt)}</span>
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{ticket.customerName}</div>
                        {ticket.customerPhone && (
                          <div className="text-[10px] text-slate-500 font-mono flex items-center gap-1 mt-0.5">
                            <Phone className="w-2.5 h-2.5 text-slate-400" />
                            <span>{ticket.customerPhone}</span>
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">
                          {ticket.deviceBrand} {ticket.deviceModel}
                        </div>
                        {ticket.imeiOrSerial && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            IMEI: {ticket.imeiOrSerial}
                          </div>
                        )}
                      </td>
                      <td className="p-3 max-w-[200px]">
                        <p className="text-[11px] text-slate-600 line-clamp-2" title={ticket.issueDescription}>
                          {ticket.issueDescription}
                        </p>
                      </td>
                      <td className="p-3 font-medium text-slate-700 whitespace-nowrap">
                        {ticket.technicianName}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {statusBadge}
                      </td>
                      {canViewCostAndProfit && (
                        <td className="p-3 text-right font-mono text-amber-700 whitespace-nowrap">
                          {formatBHD(pCost)}
                        </td>
                      )}
                      <td className="p-3 text-right font-mono text-blue-700 whitespace-nowrap">
                        {formatBHD(lCost)}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatBHD(fCost)}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-rose-700 whitespace-nowrap">
                        {formatBHD(ticket.balanceDue || 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
