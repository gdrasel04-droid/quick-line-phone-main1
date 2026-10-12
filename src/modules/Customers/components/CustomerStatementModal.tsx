import React, { useState } from 'react';
import {
  Printer,
  X,
  Download,
  Calendar,
  Phone,
  FileText,
  CreditCard,
  Wrench,
  DollarSign,
  Building,
} from 'lucide-react';
import { Customer, Sale, PaymentTransaction, RepairTicket } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';

interface CustomerStatementModalProps {
  customer: Customer;
  onClose: () => void;
}

export const CustomerStatementModal: React.FC<CustomerStatementModalProps> = ({
  customer,
  onClose,
}) => {
  const { state, storage } = useStorage();
  const [paperFormat, setPaperFormat] = useState<'a4' | 'compact'>('a4');

  const shopName = state.settings.storeName || state.settings.shopName || 'Phone POS & Repair';
  const totalPaid = storage.getCustomerTotalPaid(customer);
  const outstandingDue = customer.balanceDue ?? customer.dueBalance ?? 0;
  const statementDate = new Date().toISOString().split('T')[0];
  const statementFormattedDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  // Customer sales
  const customerSales: Sale[] = state.sales.filter(
    (s) => s.customerId === customer.id || (s.customerPhone && s.customerPhone === customer.phone)
  );

  // Customer payments / settlements
  const customerPayments: PaymentTransaction[] = state.payments.filter(
    (p) => p.partyId === customer.id
  );

  // Customer repair tickets
  const customerRepairs: RepairTicket[] = state.repairs.filter(
    (r) => r.customerId === customer.id || (r.customerPhone && r.customerPhone === customer.phone)
  );

  // Merged transaction history sorted by date
  interface UnifiedTransaction {
    id: string;
    date: string;
    docNumber: string;
    type: 'Sale Invoice' | 'Payment Receipt';
    amount: number;
    paidAmount: number;
    dueAmount: number;
    paymentMethod: string;
    paymentStatus: string;
    notes?: string;
  }

  const transactions: UnifiedTransaction[] = [
    ...customerSales.map((s) => {
      let statusLabel = 'Paid';
      if (s.status === 'refunded') {
        statusLabel = 'Refunded';
      } else if (s.dueAmount > 0) {
        statusLabel = s.paidAmount > 0 ? 'Partial' : 'Unpaid / Due';
      }

      const isPartial = s.dueAmount > 0 && s.paidAmount > 0;
      const baseMethod = s.paymentMethod ? s.paymentMethod.replace('_', ' ') : 'N/A';

      return {
        id: `sale_${s.id}`,
        date: s.date || s.createdAt || '',
        docNumber: s.invoiceNumber,
        type: 'Sale Invoice' as const,
        amount: s.grandTotal,
        paidAmount: s.paidAmount,
        dueAmount: s.dueAmount,
        paymentMethod: isPartial ? `Partial (${baseMethod})` : baseMethod,
        paymentStatus: statusLabel,
        notes: s.items && s.items.length > 0 ? `${s.items.length} item(s)` : undefined,
      };
    }),
    ...customerPayments.map((p) => ({
      id: `pay_${p.id}`,
      date: p.date,
      docNumber: p.voucherNo,
      type: 'Payment Receipt' as const,
      amount: p.amount,
      paidAmount: p.amount,
      dueAmount: 0,
      paymentMethod: p.paymentMethod ? p.paymentMethod.replace('_', ' ') : 'N/A',
      paymentStatus: 'Settled',
      notes: p.notes,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 my-4">
        {/* Action Header / Controls (hidden on print) */}
        <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <Printer className="w-5 h-5 text-blue-400" />
            <div>
              <div className="font-bold text-sm">Customer Statement Preview</div>
              <div className="text-[11px] text-slate-400">
                {customer.name} &bull; {customer.phone}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Format toggle */}
            <div className="bg-slate-800 p-1 rounded-lg flex items-center text-xs">
              <button
                type="button"
                onClick={() => setPaperFormat('a4')}
                className={`px-3 py-1 rounded-md font-medium transition-all ${
                  paperFormat === 'a4'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Standard (A4)
              </button>
              <button
                type="button"
                onClick={() => setPaperFormat('compact')}
                className={`px-3 py-1 rounded-md font-medium transition-all ${
                  paperFormat === 'compact'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Compact
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-colors shadow-xs"
              title="Save or export statement as PDF via browser print dialog"
            >
              <Download className="w-4 h-4" />
              <span>Save as PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>Print Statement</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Paper Canvas */}
        <div className="p-4 sm:p-6 bg-slate-100 flex justify-center max-h-[82vh] overflow-y-auto">
          <div
            id="printable-statement"
            className={`bg-white shadow-md rounded-xl p-6 sm:p-8 font-sans text-slate-800 ${
              paperFormat === 'compact' ? 'w-[680px] text-xs' : 'w-full max-w-3xl text-sm'
            }`}
          >
            {/* Shop Header */}
            <div className="border-b-2 border-slate-800 pb-5 mb-5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Building className="w-5 h-5 text-blue-600 print:text-slate-900" />
                    <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                      {shopName}
                    </h1>
                  </div>
                  {state.settings.tagline && (
                    <div className="text-xs text-slate-500 font-medium">
                      {state.settings.tagline}
                    </div>
                  )}
                  <div className="text-xs text-slate-600">
                    {state.settings.address || 'Sitra, Kingdom of Bahrain'}
                  </div>
                  <div className="text-xs text-slate-600 font-mono flex items-center gap-3">
                    <span>Tel: {state.settings.phone || '+973 1700 0000'}</span>
                    {state.settings.email && <span>Email: {state.settings.email}</span>}
                  </div>
                  {(state.settings.crNumber || state.settings.vatNumber) && (
                    <div className="text-[11px] text-slate-500 font-mono pt-0.5">
                      {state.settings.crNumber && <span>CR No: {state.settings.crNumber}</span>}
                      {state.settings.crNumber && state.settings.vatNumber && <span> | </span>}
                      {state.settings.vatNumber && <span>VAT TRN: {state.settings.vatNumber}</span>}
                    </div>
                  )}
                </div>

                <div className="text-left sm:text-right bg-slate-50 p-3 sm:p-3.5 rounded-xl border border-slate-200">
                  <div className="text-[11px] font-bold text-blue-800 tracking-wider uppercase">
                    Customer Statement
                  </div>
                  <div className="text-[10px] text-slate-500 font-medium">كشف حساب عميل</div>
                  <div className="mt-2 text-xs">
                    <span className="text-slate-500">Statement Date: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {statementFormattedDate}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                    Ref Date: {statementDate}
                  </div>
                </div>
              </div>
            </div>

            {/* Customer Details Block */}
            <div className="mb-5 bg-slate-50/80 rounded-xl p-4 border border-slate-200">
              <div className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                <span>Customer Information / معلومات العميل</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 block text-[11px]">Customer Name</span>
                  <span className="font-bold text-slate-900 text-sm">{customer.name}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Phone Number</span>
                  <span className="font-mono font-bold text-slate-800">{customer.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">CPR Number</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {customer.cprNumber || 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Address</span>
                  <span className="font-medium text-slate-700">
                    {customer.address || 'Sitra, Bahrain'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Account ID</span>
                  <span className="font-mono text-slate-600 text-[11px]">{customer.id}</span>
                </div>
                {customer.email && (
                  <div>
                    <span className="text-slate-400 block text-[11px]">Email</span>
                    <span className="text-slate-700 text-[11px]">{customer.email}</span>
                  </div>
                )}
              </div>
              {customer.notes && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/60 text-xs">
                  <span className="text-slate-400 text-[11px] font-medium mr-1.5">Remarks / Notes:</span>
                  <span className="text-slate-700">{customer.notes}</span>
                </div>
              )}
            </div>

            {/* Financial Summary Cards */}
            <div className="grid grid-cols-3 gap-3 mb-6">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-center sm:text-left">
                <div className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">
                  Total Purchases
                </div>
                <div className="text-base sm:text-lg font-extrabold text-slate-900 font-mono mt-1">
                  {formatBHD(customer.totalPurchases)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Total invoiced sales</div>
              </div>

              <div className="bg-emerald-50/70 p-3.5 rounded-xl border border-emerald-200 text-center sm:text-left">
                <div className="text-[11px] text-emerald-800 font-semibold uppercase tracking-wider">
                  Total Paid
                </div>
                <div className="text-base sm:text-lg font-extrabold text-emerald-800 font-mono mt-1">
                  {formatBHD(totalPaid)}
                </div>
                <div className="text-[10px] text-emerald-600 mt-0.5">Total collected receipts</div>
              </div>

              <div className="bg-amber-50/70 p-3.5 rounded-xl border border-amber-200 text-center sm:text-left">
                <div className="text-[11px] text-amber-900 font-semibold uppercase tracking-wider">
                  Outstanding Due
                </div>
                <div className="text-base sm:text-lg font-extrabold text-amber-900 font-mono mt-1">
                  {formatBHD(outstandingDue)}
                </div>
                <div className="text-[10px] text-amber-700 mt-0.5">Current balance payable</div>
              </div>
            </div>

            {/* Transaction History Section */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                  <span>Sales &amp; Payment Transaction History / كشف الفواتير وسندات القبض</span>
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  {transactions.length} record(s)
                </span>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Invoice / Receipt #</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Payment Method</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                      <th className="py-2.5 px-3 text-right">Payment Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    {transactions.length > 0 ? (
                      transactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                            {formatDateTime12h(tx.date)}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-blue-800 whitespace-nowrap">
                            {tx.docNumber}
                            {tx.notes && (
                              <span className="text-[10px] text-slate-400 font-sans block">
                                {tx.notes}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                tx.type === 'Sale Invoice'
                                  ? 'bg-blue-50 text-blue-700'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {tx.type}
                            </span>
                          </td>
                          <td className="py-2 px-3 capitalize text-[11px] text-slate-600 whitespace-nowrap">
                            {tx.paymentMethod}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            <div>
                              {tx.type === 'Payment Receipt' ? '+' : ''}
                              {formatBHD(tx.amount)}
                            </div>
                            {tx.type === 'Sale Invoice' && tx.dueAmount > 0 && (
                              <div className="text-[10px] font-normal text-slate-500">
                                Paid: {formatBHD(tx.paidAmount)} • Due: {formatBHD(tx.dueAmount)}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                tx.paymentStatus === 'Paid' || tx.paymentStatus === 'Settled'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : tx.paymentStatus === 'Partial'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {tx.paymentStatus}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-4 px-3 text-center text-slate-400 italic text-xs"
                        >
                          No sales or payment transactions found for this customer.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Repair History Section (if available) */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-purple-600" />
                  <span>Repair History / سجل الصيانة</span>
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  {customerRepairs.length} ticket(s)
                </span>
              </div>

              {customerRepairs.length > 0 ? (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Ticket #</th>
                        <th className="py-2.5 px-3">Device &amp; Model</th>
                        <th className="py-2.5 px-3">Issue / Service</th>
                        <th className="py-2.5 px-3">Job Status</th>
                        <th className="py-2.5 px-3 text-right">Cost</th>
                        <th className="py-2.5 px-3 text-right">Payment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-700">
                      {customerRepairs.map((r) => {
                        const totalJobCost = r.finalCost || r.estimatedCost || 0;
                        const repairPaid = r.balanceDue === 0;
                        return (
                          <tr key={r.id} className="hover:bg-slate-50/50">
                            <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                              {formatDateTime12h(r.receivedDate || r.createdAt)}
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-purple-800 whitespace-nowrap">
                              {r.ticketNumber}
                            </td>
                            <td className="py-2 px-3 font-medium whitespace-nowrap">
                              {r.deviceBrand} {r.deviceModel}
                            </td>
                            <td className="py-2 px-3 text-[11px] text-slate-600 max-w-xs truncate">
                              {r.issueDescription || 'Repair inspection'}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                                {r.status}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                              {formatBHD(totalJobCost)}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  repairPaid
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {repairPaid ? 'Paid' : `Due ${formatBHD(r.balanceDue)}`}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-400 italic">
                  No repair jobs recorded under this customer.
                </div>
              )}
            </div>

            {/* Statement Footer */}
            <div className="pt-6 border-t-2 border-slate-200 text-xs text-slate-500">
              <div className="grid grid-cols-2 gap-8 pt-4 pb-4">
                <div className="border-t border-slate-400 pt-2 text-center sm:text-left">
                  <div className="font-semibold text-slate-700">Authorized Signatory &amp; Stamp</div>
                  <div className="text-[11px] text-slate-400 mt-1">{shopName}</div>
                </div>
                <div className="border-t border-slate-400 pt-2 text-center sm:text-right">
                  <div className="font-semibold text-slate-700">Customer Signature</div>
                  <div className="text-[11px] text-slate-400 mt-1">{customer.name}</div>
                </div>
              </div>

              <div className="text-center text-[11px] text-slate-400 mt-4 border-t border-slate-100 pt-3">
                This document is a certified statement of customer ledger account. For any billing
                discrepancies, please contact {state.settings.phone || 'our support desk'}.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
