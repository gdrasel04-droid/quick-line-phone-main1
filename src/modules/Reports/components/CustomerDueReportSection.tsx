import React, { useState, useMemo } from 'react';
import {
  Users,
  AlertCircle,
  CheckCircle2,
  Clock,
  Search,
  Receipt,
  Phone,
  Calendar,
  CreditCard,
  ArrowUpRight,
} from 'lucide-react';
import { Customer, Sale } from '../../../types';

interface CustomerDueReportSectionProps {
  customers: Customer[];
  sales: Sale[];
  periodLabel: string;
  isDateInPeriod: (dateStr: string) => boolean;
  formatBHD: (val: number) => string;
}

export const CustomerDueReportSection: React.FC<CustomerDueReportSectionProps> = ({
  customers,
  sales,
  periodLabel,
  isDateInPeriod,
  formatBHD,
}) => {
  const [filterMode, setFilterMode] = useState<'due_only' | 'all'>('due_only');
  const [searchTerm, setSearchTerm] = useState('');

  // 1. Cross-reference customers with sales to extract related due invoices & dates
  const customerDueDetails = useMemo(() => {
    return customers.map((c) => {
      // Find all sales for this customer
      const custSales = sales.filter(
        (s) =>
          (s.customerId && s.customerId === c.id) ||
          (s.customerName && s.customerName.toLowerCase() === c.name.toLowerCase())
      );

      // Invoices with outstanding due
      const dueSales = custSales.filter((s) => (s.dueAmount || 0) > 0);
      const relatedInvoiceNos = dueSales.map((s) => s.invoiceNumber).filter(Boolean);
      const allInvoiceNos = custSales.map((s) => s.invoiceNumber).filter(Boolean);

      // Due transaction dates
      const dueDates = dueSales.map((s) => (s.date ? s.date.split(' ')[0] : ''));

      // Total purchased & paid
      const currentDue = c.dueBalance ?? c.balanceDue ?? 0;
      const totalPurchases = c.totalPurchases || custSales.reduce((sum, s) => sum + s.grandTotal, 0);
      const totalPaid =
        c.totalPaid !== undefined
          ? c.totalPaid
          : Math.max(0, totalPurchases - currentDue);

      // Status
      let paymentStatus: 'paid' | 'partial' | 'due' = 'paid';
      if (currentDue > 0) {
        paymentStatus = totalPaid > 0 ? 'partial' : 'due';
      }

      // Period activity check
      const periodSales = custSales.filter((s) => isDateInPeriod(s.date));
      const hasPeriodActivity = periodSales.length > 0;

      return {
        ...c,
        currentDue,
        totalPurchases,
        totalPaid,
        paymentStatus,
        relatedInvoiceNos: relatedInvoiceNos.length > 0 ? relatedInvoiceNos : allInvoiceNos,
        dueSales,
        dueDates,
        hasPeriodActivity,
      };
    });
  }, [customers, sales, isDateInPeriod]);

  // Total Outstanding Customer Due across shop
  const totalCustomerDue = useMemo(() => {
    return customers.reduce((sum, c) => sum + (c.dueBalance ?? c.balanceDue ?? 0), 0);
  }, [customers]);

  const customersWithDue = useMemo(() => {
    return customerDueDetails.filter((c) => c.currentDue > 0);
  }, [customerDueDetails]);

  const totalReceivablePurchases = useMemo(() => {
    return customersWithDue.reduce((sum, c) => sum + c.totalPurchases, 0);
  }, [customersWithDue]);

  const totalReceivablePaid = useMemo(() => {
    return customersWithDue.reduce((sum, c) => sum + c.totalPaid, 0);
  }, [customersWithDue]);

  // Filtered rows for table
  const filteredCustomers = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();

    return customerDueDetails.filter((c) => {
      if (filterMode === 'due_only' && c.currentDue <= 0) return false;

      if (q) {
        const matchName = c.name && c.name.toLowerCase().includes(q);
        const matchPhone = c.phone && c.phone.toLowerCase().includes(q);
        const matchCpr = c.cprNumber && c.cprNumber.toLowerCase().includes(q);
        const matchInvoice = c.relatedInvoiceNos && c.relatedInvoiceNos.some((inv) => inv && inv.toLowerCase().includes(q));
        return matchName || matchPhone || matchCpr || matchInvoice;
      }

      return true;
    }).sort((a, b) => b.currentDue - a.currentDue);
  }, [customerDueDetails, filterMode, searchTerm]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total Outstanding Customer Due */}
        <div className="bg-white p-4 rounded-2xl border border-rose-200 bg-rose-50/20 shadow-xs">
          <div className="text-xs font-bold text-rose-800 uppercase tracking-wider flex items-center justify-between">
            <span>Total Customer Due</span>
            <AlertCircle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-rose-700 font-mono mt-1">
            {formatBHD(totalCustomerDue)}
          </div>
          <div className="text-[11px] text-rose-800 mt-1">
            Total active receivables across {customersWithDue.length} customer account{customersWithDue.length === 1 ? '' : 's'}
          </div>
        </div>

        {/* Total Purchases on Due Accounts */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Purchases on Accounts</span>
            <Receipt className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {formatBHD(totalReceivablePurchases)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Gross lifetime orders by customers with open balances
          </div>
        </div>

        {/* Total Amount Collected */}
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
          <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center justify-between">
            <span>Amount Collected</span>
            <CreditCard className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
            {formatBHD(totalReceivablePaid)}
          </div>
          <div className="text-[11px] text-emerald-800 mt-1">
            Settled via Cash, BenefitPay &amp; POS
          </div>
        </div>

        {/* Collection Health Ratio */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Account Status</span>
            <Users className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-black text-slate-800 font-mono mt-1">
            {customersWithDue.length} <span className="text-xs font-sans text-slate-500 font-semibold">of {customers.length} Accounts</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {customers.length - customersWithDue.length} customers are 100% settled
          </div>
        </div>
      </div>

      {/* 2. Customer Due Breakdown Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              <span>Customer-Wise Outstanding Balances</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Itemized ledger of customer debt, related sales invoices and due transaction dates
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
                    ? 'bg-rose-600 text-white font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Due Only ({customersWithDue.length})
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
                All Accounts ({customers.length})
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search customer, phone, invoice..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white placeholder:text-slate-400 focus:ring-1 focus:ring-blue-500 focus:outline-none w-52"
              />
            </div>
          </div>
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            {searchTerm
              ? 'No customer accounts matched your search criteria.'
              : 'There are currently no customer accounts with outstanding dues.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3">Customer Details</th>
                  <th className="p-3">Phone Number</th>
                  <th className="p-3 text-right">Total Purchases</th>
                  <th className="p-3 text-right">Total Paid</th>
                  <th className="p-3 text-right font-bold text-rose-700">Current Due</th>
                  <th className="p-3">Related Invoices</th>
                  <th className="p-3">Due Transaction Dates</th>
                  <th className="p-3 text-center">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCustomers.map((cust) => {
                  const sharePct =
                    totalCustomerDue > 0
                      ? ((cust.currentDue / totalCustomerDue) * 100).toFixed(1)
                      : '0';

                  const statusBadge =
                    cust.currentDue <= 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Settled</span>
                      </span>
                    ) : cust.totalPaid > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        <Clock className="w-3 h-3" />
                        <span>Partial Due</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <AlertCircle className="w-3 h-3" />
                        <span>Full Due</span>
                      </span>
                    );

                  return (
                    <tr key={cust.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3 font-medium text-slate-900">
                        <div className="font-bold text-slate-900">{cust.name}</div>
                        {cust.cprNumber && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            CPR: {cust.cprNumber}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{cust.phone || '—'}</span>
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono text-slate-800 whitespace-nowrap">
                        {formatBHD(cust.totalPurchases)}
                      </td>
                      <td className="p-3 text-right font-mono text-emerald-700 whitespace-nowrap">
                        {formatBHD(cust.totalPaid)}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="font-mono font-black text-rose-700 text-sm">
                          {formatBHD(cust.currentDue)}
                        </div>
                        {cust.currentDue > 0 && totalCustomerDue > 0 && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            {sharePct}% of total due
                          </div>
                        )}
                      </td>
                      <td className="p-3 max-w-[220px]">
                        {cust.relatedInvoiceNos.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {cust.relatedInvoiceNos.slice(0, 2).map((inv) => (
                              <span
                                key={inv}
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-blue-50 text-blue-700 border border-blue-100 font-bold"
                              >
                                {inv}
                              </span>
                            ))}
                            {cust.relatedInvoiceNos.length > 2 && (
                              <span className="text-[10px] text-slate-400">
                                +{cust.relatedInvoiceNos.length - 2} more
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap text-[11px]">
                        {cust.dueDates.length > 0 ? (
                          <div className="flex items-center gap-1 text-slate-600">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{cust.dueDates.join(', ')}</span>
                          </div>
                        ) : (
                          cust.lastVisit || '—'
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
