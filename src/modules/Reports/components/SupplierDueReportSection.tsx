import React, { useState, useMemo } from 'react';
import {
  Truck,
  AlertCircle,
  CheckCircle2,
  Clock,
  Search,
  FileSpreadsheet,
  Phone,
  Calendar,
  CreditCard,
  Building2,
} from 'lucide-react';
import { Supplier, PurchaseOrder } from '../../../types';

interface SupplierDueReportSectionProps {
  suppliers: Supplier[];
  purchases: PurchaseOrder[];
  periodLabel: string;
  isDateInPeriod: (dateStr: string) => boolean;
  formatBHD: (val: number) => string;
}

export const SupplierDueReportSection: React.FC<SupplierDueReportSectionProps> = ({
  suppliers,
  purchases,
  periodLabel,
  isDateInPeriod,
  formatBHD,
}) => {
  const [filterMode, setFilterMode] = useState<'due_only' | 'all'>('due_only');
  const [searchTerm, setSearchTerm] = useState('');

  // 1. Cross-reference suppliers with purchases to extract related due POs & dates
  const supplierDueDetails = useMemo(() => {
    return suppliers.map((sup) => {
      // Find all POs for this supplier
      const supPOs = purchases.filter(
        (p) =>
          (p.supplierId && p.supplierId === sup.id) ||
          (p.supplierName && p.supplierName.toLowerCase() === sup.companyName.toLowerCase())
      );

      // POs with pending due balance
      const duePOs = supPOs.filter((p) => (p.dueAmount || 0) > 0);
      const relatedPONos = duePOs.map((p) => p.purchaseNumber).filter(Boolean);
      const relatedInvoiceNos = duePOs.map((p) => p.supplierInvoiceNo).filter(Boolean);
      const allPONos = supPOs.map((p) => p.purchaseNumber).filter(Boolean);

      // Due transaction dates
      const dueDates = duePOs.map((p) => (p.date ? p.date.split('T')[0] : ''));

      // Total purchased, paid, and current due
      const currentDue = sup.dueBalance ?? sup.balanceDue ?? 0;
      const totalPurchases =
        sup.totalPurchases ||
        sup.totalPurchased ||
        supPOs.reduce((sum, p) => sum + (p.grandTotal || 0), 0);

      const totalPaid = Math.max(
        0,
        supPOs.reduce((sum, p) => sum + (p.paidAmount || 0), 0) || totalPurchases - currentDue
      );

      // Payment status
      let paymentStatus: 'paid' | 'partial' | 'due' = 'paid';
      if (currentDue > 0) {
        paymentStatus = totalPaid > 0 ? 'partial' : 'due';
      }

      // Period activity check
      const periodPOs = supPOs.filter((p) => isDateInPeriod(p.date || p.createdAt || ''));
      const hasPeriodActivity = periodPOs.length > 0;

      return {
        ...sup,
        currentDue,
        totalPurchases,
        totalPaid,
        paymentStatus,
        relatedPONos: relatedPONos.length > 0 ? relatedPONos : allPONos,
        relatedInvoiceNos,
        duePOs,
        dueDates,
        hasPeriodActivity,
      };
    });
  }, [suppliers, purchases, isDateInPeriod]);

  // Total Outstanding Supplier Due across the shop
  const totalSupplierDue = useMemo(() => {
    return suppliers.reduce((sum, s) => sum + (s.dueBalance ?? s.balanceDue ?? 0), 0);
  }, [suppliers]);

  const suppliersWithDue = useMemo(() => {
    return supplierDueDetails.filter((s) => s.currentDue > 0);
  }, [supplierDueDetails]);

  const totalPayablePurchases = useMemo(() => {
    return suppliersWithDue.reduce((sum, s) => sum + s.totalPurchases, 0);
  }, [suppliersWithDue]);

  const totalPayablePaid = useMemo(() => {
    return suppliersWithDue.reduce((sum, s) => sum + s.totalPaid, 0);
  }, [suppliersWithDue]);

  // Filtered rows for table
  const filteredSuppliers = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();

    return supplierDueDetails.filter((s) => {
      if (filterMode === 'due_only' && s.currentDue <= 0) return false;

      if (q) {
        const matchName = s.companyName && s.companyName.toLowerCase().includes(q);
        const matchContact = s.contactPerson && s.contactPerson.toLowerCase().includes(q);
        const matchPhone = s.phone && s.phone.toLowerCase().includes(q);
        const matchPO = s.relatedPONos && s.relatedPONos.some((po) => po && po.toLowerCase().includes(q));
        const matchInv = s.relatedInvoiceNos && s.relatedInvoiceNos.some((inv) => inv && inv.toLowerCase().includes(q));
        return matchName || matchContact || matchPhone || matchPO || matchInv;
      }

      return true;
    }).sort((a, b) => b.currentDue - a.currentDue);
  }, [supplierDueDetails, filterMode, searchTerm]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total Outstanding Supplier Due */}
        <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs">
          <div className="text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center justify-between">
            <span>Total Supplier Due</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-700 font-mono mt-1">
            {formatBHD(totalSupplierDue)}
          </div>
          <div className="text-[11px] text-amber-800 mt-1">
            Payables owed to {suppliersWithDue.length} wholesale vendor{suppliersWithDue.length === 1 ? '' : 's'}
          </div>
        </div>

        {/* Total Purchases on Due Accounts */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Wholesale Orders</span>
            <FileSpreadsheet className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {formatBHD(totalPayablePurchases)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Lifetime orders from suppliers with pending balances
          </div>
        </div>

        {/* Total Amount Paid to Suppliers */}
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
          <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center justify-between">
            <span>Paid to Vendors</span>
            <CreditCard className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
            {formatBHD(totalPayablePaid)}
          </div>
          <div className="text-[11px] text-emerald-800 mt-1">
            Disbursed via Bank Transfer, Cheque &amp; BenefitPay
          </div>
        </div>

        {/* Supplier Settlement Ratio */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Vendor Accounts</span>
            <Building2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-slate-800 font-mono mt-1">
            {suppliersWithDue.length} <span className="text-xs font-sans text-slate-500 font-semibold">of {suppliers.length} Vendors</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {suppliers.length - suppliersWithDue.length} vendor accounts are 100% settled
          </div>
        </div>
      </div>

      {/* 2. Supplier Due Breakdown Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Truck className="w-4 h-4 text-amber-600" />
              <span>Supplier-Wise Outstanding Balances</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Payables ledger, related purchase order numbers, invoice references and due dates
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Filter */}
            <div className="flex items-center bg-white border border-slate-300 rounded-xl p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setFilterMode('due_only')}
                className={`px-3 py-1 rounded-lg transition-colors ${
                  filterMode === 'due_only'
                    ? 'bg-amber-600 text-white font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Due Only ({suppliersWithDue.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1 rounded-lg transition-colors ${
                  filterMode === 'all'
                    ? 'bg-slate-900 text-white font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Suppliers ({suppliers.length})
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search vendor, PO #, contact..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white placeholder:text-slate-400 focus:ring-1 focus:ring-amber-500 focus:outline-none w-52"
              />
            </div>
          </div>
        </div>

        {filteredSuppliers.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            {searchTerm
              ? 'No supplier accounts matched your search criteria.'
              : 'There are currently no supplier accounts with outstanding dues.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3">Supplier Name</th>
                  <th className="p-3">Contact Details</th>
                  <th className="p-3 text-right">Total Purchases</th>
                  <th className="p-3 text-right">Total Paid</th>
                  <th className="p-3 text-right font-bold text-amber-700">Current Due</th>
                  <th className="p-3">Related Purchase/PO #</th>
                  <th className="p-3">Due Transaction Dates</th>
                  <th className="p-3 text-center">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSuppliers.map((sup) => {
                  const sharePct =
                    totalSupplierDue > 0
                      ? ((sup.currentDue / totalSupplierDue) * 100).toFixed(1)
                      : '0';

                  const statusBadge =
                    sup.currentDue <= 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Settled</span>
                      </span>
                    ) : sup.totalPaid > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        <Clock className="w-3 h-3" />
                        <span>Partial Due</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <AlertCircle className="w-3 h-3" />
                        <span>Unpaid</span>
                      </span>
                    );

                  return (
                    <tr key={sup.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3 font-medium text-slate-900">
                        <div className="font-bold text-slate-900">{sup.companyName}</div>
                        {sup.crNumber && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            CR: {sup.crNumber}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-slate-600">
                        <div className="font-medium text-slate-800">{sup.contactPerson || '—'}</div>
                        {sup.phone && (
                          <div className="flex items-center gap-1 text-[11px] text-slate-500 font-mono">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{sup.phone}</span>
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-right font-mono text-slate-800 whitespace-nowrap">
                        {formatBHD(sup.totalPurchases)}
                      </td>
                      <td className="p-3 text-right font-mono text-emerald-700 whitespace-nowrap">
                        {formatBHD(sup.totalPaid)}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="font-mono font-black text-amber-700 text-sm">
                          {formatBHD(sup.currentDue)}
                        </div>
                        {sup.currentDue > 0 && totalSupplierDue > 0 && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            {sharePct}% of total due
                          </div>
                        )}
                      </td>
                      <td className="p-3 max-w-[220px]">
                        {sup.relatedPONos.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {sup.relatedPONos.slice(0, 2).map((po, idx) => {
                              const invNo = sup.relatedInvoiceNos[idx];
                              return (
                                <span
                                  key={po}
                                  className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-50 text-amber-800 border border-amber-200 font-bold"
                                  title={invNo ? `Invoice: ${invNo}` : undefined}
                                >
                                  {po}
                                  {invNo ? ` (${invNo})` : ''}
                                </span>
                              );
                            })}
                            {sup.relatedPONos.length > 2 && (
                              <span className="text-[10px] text-slate-400">
                                +{sup.relatedPONos.length - 2} more
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap text-[11px]">
                        {sup.dueDates.length > 0 ? (
                          <div className="flex items-center gap-1 text-slate-600">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{sup.dueDates.join(', ')}</span>
                          </div>
                        ) : (
                          '—'
                        )}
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
