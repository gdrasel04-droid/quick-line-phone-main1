import React, { useState, useMemo } from 'react';
import {
  ShoppingBag,
  Building2,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  Clock,
  Search,
  Receipt,
} from 'lucide-react';
import { PurchaseOrder } from '../../../types';
import { formatDateTime12h } from '../../../utils/dateUtils';

interface PurchasesReportSectionProps {
  purchases: PurchaseOrder[];
  periodLabel: string;
  allTimeSupplierDue: number;
  formatBHD: (val: number) => string;
}

export const PurchasesReportSection: React.FC<PurchasesReportSectionProps> = ({
  purchases,
  periodLabel,
  allTimeSupplierDue,
  formatBHD,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'due'>('all');

  // Summary calculations for the selected period
  const totalPurchases = useMemo(() => {
    return purchases.reduce((acc, p) => acc + (p.grandTotal || 0), 0);
  }, [purchases]);

  const totalPaid = useMemo(() => {
    return purchases.reduce((acc, p) => acc + (p.paidAmount || 0), 0);
  }, [purchases]);

  const periodSupplierDue = useMemo(() => {
    return purchases.reduce((acc, p) => acc + (p.dueAmount || 0), 0);
  }, [purchases]);

  // Supplier-wise breakdown
  const supplierBreakdown = useMemo(() => {
    const map: Record<
      string,
      { supplierName: string; count: number; total: number; paid: number; due: number }
    > = {};

    purchases.forEach((p) => {
      const name = p.supplierName || p.supplier || 'Direct / General Supplier';
      if (!map[name]) {
        map[name] = { supplierName: name, count: 0, total: 0, paid: 0, due: 0 };
      }
      map[name].count += 1;
      map[name].total += p.grandTotal || 0;
      map[name].paid += p.paidAmount || 0;
      map[name].due += p.dueAmount || 0;
    });

    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [purchases]);

  // Filtered table rows based on local search and status
  const filteredRecords = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return purchases.filter((p) => {
      const matchSearch =
        !q ||
        (p.purchaseNumber && p.purchaseNumber.toLowerCase().includes(q)) ||
        (p.supplierInvoiceNo && p.supplierInvoiceNo.toLowerCase().includes(q)) ||
        (p.supplierName && p.supplierName.toLowerCase().includes(q)) ||
        (p.notes && p.notes.toLowerCase().includes(q));

      const matchStatus = statusFilter === 'all' || p.paymentStatus === statusFilter;

      return matchSearch && matchStatus;
    });
  }, [purchases, searchTerm, statusFilter]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total Purchases */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Total Purchases</span>
            <ShoppingBag className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {formatBHD(totalPurchases)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {purchases.length} purchase order{purchases.length === 1 ? '' : 's'} in selected period
          </div>
        </div>

        {/* Total Orders Count */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Purchase Orders</span>
            <Receipt className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-black text-slate-800 font-mono mt-1">
            {purchases.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Wholesale invoices received &amp; verified
          </div>
        </div>

        {/* Total Paid to Suppliers */}
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
          <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center justify-between">
            <span>Paid to Suppliers</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
            {formatBHD(totalPaid)}
          </div>
          <div className="text-[11px] text-emerald-800 mt-1">
            Settled disbursements in period
          </div>
        </div>

        {/* Outstanding Supplier Due */}
        <div className={`p-4 rounded-2xl border shadow-xs ${
          periodSupplierDue > 0 ? 'bg-amber-50/30 border-amber-200' : 'bg-slate-50 border-slate-200'
        }`}>
          <div className={`text-xs font-bold uppercase tracking-wider flex items-center justify-between ${
            periodSupplierDue > 0 ? 'text-amber-800' : 'text-slate-500'
          }`}>
            <span>Outstanding Supplier Due</span>
            <AlertCircle className={`w-4 h-4 ${periodSupplierDue > 0 ? 'text-amber-600' : 'text-slate-400'}`} />
          </div>
          <div className={`text-2xl font-black font-mono mt-1 ${
            periodSupplierDue > 0 ? 'text-amber-700' : 'text-slate-700'
          }`}>
            {formatBHD(periodSupplierDue)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Period unpaid balance • All-time total due: <strong className="font-mono text-slate-700">{formatBHD(allTimeSupplierDue)}</strong>
          </div>
        </div>
      </div>

      {/* 2. Supplier-Wise Purchase Breakdown */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <span>Supplier-Wise Purchase Totals</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Breakdown of inventory purchases and payment status by wholesale vendor
            </p>
          </div>
          <div className="text-xs font-semibold text-slate-500">
            {supplierBreakdown.length} active vendor{supplierBreakdown.length === 1 ? '' : 's'}
          </div>
        </div>

        {supplierBreakdown.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs">
            No supplier purchases found for {periodLabel}.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {supplierBreakdown.map((sup) => {
              const pct = totalPurchases > 0 ? ((sup.total / totalPurchases) * 100).toFixed(1) : '0';
              return (
                <div key={sup.supplierName} className="py-3 space-y-1.5 first:pt-0 last:pb-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                    <div className="font-bold text-slate-900 flex items-center gap-2">
                      <span>{sup.supplierName}</span>
                      <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                        {sup.count} PO{sup.count === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-slate-600 font-mono text-[11px]">
                      <span>Total: <strong className="text-slate-900">{formatBHD(sup.total)}</strong></span>
                      <span className="text-emerald-700">Paid: {formatBHD(sup.paid)}</span>
                      {sup.due > 0 ? (
                        <span className="text-amber-700 font-bold">Due: {formatBHD(sup.due)}</span>
                      ) : (
                        <span className="text-slate-400">Due: BHD 0.000</span>
                      )}
                      <span className="text-blue-700 font-bold">{pct}%</span>
                    </div>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-blue-600 h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Itemized Purchase Orders Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-purple-600" />
              <span>Purchase Records</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Detailed list of purchase orders matching {periodLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-xl text-xs bg-white font-medium focus:ring-1 focus:ring-blue-500 focus:outline-none"
            >
              <option value="all">All Payment Statuses</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial Due</option>
              <option value="due">Full Due</option>
            </select>

            {/* Local search input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search PO #, supplier, invoice..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white placeholder:text-slate-400 focus:ring-1 focus:ring-blue-500 focus:outline-none w-56"
              />
            </div>
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            No purchase records found matching the active criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">PO Number</th>
                  <th className="p-3">Supplier Invoice</th>
                  <th className="p-3">Supplier</th>
                  <th className="p-3 text-right">Total Amount</th>
                  <th className="p-3 text-right">Amount Paid</th>
                  <th className="p-3 text-right">Due Balance</th>
                  <th className="p-3 text-center">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((po) => {
                  const statusBadge =
                    po.paymentStatus === 'paid' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Paid</span>
                      </span>
                    ) : po.paymentStatus === 'partial' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        <Clock className="w-3 h-3" />
                        <span>Partial</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <AlertCircle className="w-3 h-3" />
                        <span>Due</span>
                      </span>
                    );

                  return (
                    <tr key={po.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap">
                        {formatDateTime12h(po.date || po.createdAt)}
                      </td>
                      <td className="p-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {po.purchaseNumber}
                      </td>
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap">
                        {po.supplierInvoiceNo || '—'}
                      </td>
                      <td className="p-3 font-medium text-slate-900 max-w-[200px] truncate" title={po.supplierName}>
                        {po.supplierName || po.supplier || '—'}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatBHD(po.grandTotal)}
                      </td>
                      <td className="p-3 text-right font-mono text-emerald-700 whitespace-nowrap">
                        {formatBHD(po.paidAmount || 0)}
                      </td>
                      <td className={`p-3 text-right font-mono whitespace-nowrap ${
                        (po.dueAmount || 0) > 0 ? 'text-amber-700 font-bold' : 'text-slate-400'
                      }`}>
                        {formatBHD(po.dueAmount || 0)}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {statusBadge}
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
