import React, { useState, useEffect, useMemo } from 'react';
import {
  DollarSign,
  ArrowUpRight,
  ArrowDownLeft,
  Users,
  Building2,
  Search,
  CheckCircle2,
  Calendar,
  AlertCircle,
  CreditCard,
  Banknote,
  Receipt,
  FileText,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { formatDateTime12h } from '../../utils/dateUtils';
import { downloadReportPdf, exportReportToExcel } from '../../utils/universalReportExporter';
import { Customer, Supplier } from '../../types';
import { CollectDueModal } from './CollectDueModal';

export const PaymentsDueView: React.FC = () => {
  const { state, storage } = useStorage();

  const allowedPaymentTabs = useMemo(() => {
    const allTabs: Array<'all' | 'customers' | 'suppliers'> = ['all', 'customers', 'suppliers'];
    const filtered = allTabs.filter((t) => storage.isTabAllowed('payments', t));
    return filtered.length > 0 ? filtered : (['all'] as Array<'all' | 'customers' | 'suppliers'>);
  }, [storage, state.users, state.custom_roles]);

  const [activeTab, setActiveTab] = useState<'all' | 'customers' | 'suppliers'>(allowedPaymentTabs[0] || 'all');

  useEffect(() => {
    if (!allowedPaymentTabs.includes(activeTab)) {
      setActiveTab(allowedPaymentTabs[0]);
    }
  }, [allowedPaymentTabs, activeTab]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Collect Customer Due Modal
  const [selectedCust, setSelectedCust] = useState<Customer | null>(null);
  const [selectedInvoiceNumberForCollect, setSelectedInvoiceNumberForCollect] = useState<string | undefined>(undefined);

  // Pay Supplier Due Modal
  const [selectedSup, setSelectedSup] = useState<Supplier | null>(null);
  const [supAmount, setSupAmount] = useState('');
  const [supMethod, setSupMethod] = useState<'benefit_pay' | 'bank_transfer' | 'cheque' | 'cash'>('benefit_pay');

  // Single source of truth for Customer Dues from real unpaid invoices/sales
  const outstandingDues = storage.getOutstandingCustomerDueRecords();
  const totalCustomerDue = Number(outstandingDues.reduce((sum, r) => sum + r.dueAmount, 0).toFixed(3));
  const uniqueCustomersWithDueCount = new Set(outstandingDues.map((r) => r.customerId)).size;

  const totalSupplierDue = state.suppliers.reduce((sum, s) => sum + (s.dueBalance || s.balanceDue || 0), 0);

  const filteredCustomerDues = outstandingDues.filter((r) => {
    const q = searchTerm.toLowerCase();
    return (
      !q ||
      r.customerName.toLowerCase().includes(q) ||
      r.customerPhone.includes(q) ||
      r.invoiceNumber.toLowerCase().includes(q)
    );
  });

  const supplierDues = state.suppliers
    .filter((s) => (s.dueBalance || s.balanceDue || 0) > 0)
    .filter((s) => {
      const q = searchTerm.toLowerCase();
      return !q || (s.companyName && s.companyName.toLowerCase().includes(q)) || (s.phone && s.phone.includes(q));
    });

  const handleSettleSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSup) return;
    const val = parseFloat(supAmount) || 0;
    if (val <= 0) return;

    storage.recordSupplierPayment(selectedSup.id, val, supMethod);
    setSelectedSup(null);
    setSupAmount('');
  };

  const shopSettings = storage.getShopSettings();
  const shopName = shopSettings?.storeName || shopSettings?.shopName || 'Phone POS & Repair';

  const handleDownloadDuesPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const sections: any[] = [];
      if (activeTab === 'all' || activeTab === 'customers') {
        sections.push({
          title: `Outstanding Customer Receivables (${filteredCustomerDues.length} Invoices)`,
          columns: [
            { key: 'cust', label: 'Customer', widthRatio: 1.5, bold: true },
            { key: 'phone', label: 'Phone', widthRatio: 1.0 },
            { key: 'inv', label: 'Invoice #', widthRatio: 1.1, bold: true },
            { key: 'date', label: 'Date', widthRatio: 0.9 },
            { key: 'total', label: 'Total', align: 'right', widthRatio: 0.85 },
            { key: 'paid', label: 'Paid', align: 'right', widthRatio: 0.85 },
            { key: 'due', label: 'Due (BHD)', align: 'right', widthRatio: 0.9, bold: true },
          ],
          rows: filteredCustomerDues.map((r) => ({
            cust: r.customerName,
            phone: r.customerPhone || '-',
            inv: r.invoiceNumber,
            date: (r.invoiceDate || '').slice(0, 10),
            total: (r.grandTotal || 0).toFixed(3),
            paid: (r.paidAmount || 0).toFixed(3),
            due: (r.dueAmount || 0).toFixed(3),
          })),
        });
      }
      if (activeTab === 'all' || activeTab === 'suppliers') {
        sections.push({
          title: `Outstanding Supplier Payables (${supplierDues.length} Vendors)`,
          columns: [
            { key: 'comp', label: 'Supplier Company', widthRatio: 1.8, bold: true },
            { key: 'contact', label: 'Contact Person', widthRatio: 1.3 },
            { key: 'phone', label: 'Phone', widthRatio: 1.0 },
            { key: 'purch', label: 'Total Purchased', align: 'right', widthRatio: 1.0 },
            { key: 'due', label: 'Due (BHD)', align: 'right', widthRatio: 1.0, bold: true },
          ],
          rows: supplierDues.map((s) => ({
            comp: s.companyName,
            contact: s.contactPerson || '-',
            phone: s.phone || '-',
            purch: (s.totalPurchased || s.totalPurchases || 0).toFixed(3),
            due: (s.dueBalance || s.balanceDue || 0).toFixed(3),
          })),
        });
      }
      await downloadReportPdf({
        fileName: `Payments_Due_Ledger_${new Date().toISOString().slice(0, 10)}.pdf`,
        title: 'PAYMENTS & DUE BALANCES LEDGER',
        subtitle: `Customer Receivables: ${formatBHD(totalCustomerDue)} • Supplier Payables: ${formatBHD(totalSupplierDue)}`,
        periodLabel: `View: ${activeTab.toUpperCase()}`,
        settings: shopSettings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Customer Receivables', value: formatBHD(totalCustomerDue), tone: 'amber' },
          { label: 'Supplier Payables', value: formatBHD(totalSupplierDue), tone: 'rose' },
          { label: 'Net Position', value: formatBHD(Math.abs(totalCustomerDue - totalSupplierDue)), tone: totalCustomerDue >= totalSupplierDue ? 'emerald' : 'slate' },
        ],
        sections,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadDuesExcel = () => {
    exportReportToExcel({
      fileName: `Payments_Due_Ledger_${new Date().toISOString().slice(0, 10)}.xlsx`,
      reportTitle: 'PAYMENTS & DUE BALANCES LEDGER',
      shopName,
      shopAddress: shopSettings?.address || shopSettings?.location,
      shopPhone: shopSettings?.phone,
      shopCr: shopSettings?.crNumber,
      shopVat: shopSettings?.vatNumber,
      periodLabel: `As of ${new Date().toISOString().slice(0, 10)}`,
      summaryRows: [
        { label: 'Total Customer Receivables (BHD)', value: totalCustomerDue },
        { label: 'Total Supplier Payables (BHD)', value: totalSupplierDue },
      ],
      sheets: [
        {
          sheetName: 'Customer Dues',
          title: `Filtered Customer Due Invoices (${filteredCustomerDues.length})`,
          headers: ['Customer Name', 'Phone', 'Invoice #', 'Invoice Date', 'Grand Total', 'Paid', 'Remaining Due'],
          rows: filteredCustomerDues.map((r) => [
            r.customerName,
            r.customerPhone || '',
            r.invoiceNumber,
            r.invoiceDate || '',
            r.grandTotal || 0,
            r.paidAmount || 0,
            r.dueAmount || 0,
          ]),
        },
        {
          sheetName: 'Supplier Dues',
          title: `Filtered Supplier Payables (${supplierDues.length})`,
          headers: ['Supplier Company', 'Contact', 'Phone', 'TRN', 'Total Purchased', 'Due Balance'],
          rows: supplierDues.map((s) => [
            s.companyName,
            s.contactPerson || '',
            s.phone || '',
            s.vatNumber || '',
            s.totalPurchased || s.totalPurchases || 0,
            s.dueBalance || s.balanceDue || 0,
          ]),
        },
      ],
    });
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Payments &amp; Due Balances Ledger
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Centralized control of receivables (customer credits) and payables (supplier dues)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadDuesPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadDuesExcel}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-800 uppercase tracking-wider">
              Customer Receivables (Dues)
            </span>
            <ArrowDownLeft className="w-5 h-5 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-900 font-mono mt-2">
            {formatBHD(totalCustomerDue)}
          </div>
          <div className="text-[11px] text-amber-700 mt-1">
            {outstandingDues.length} outstanding due records ({uniqueCustomersWithDueCount} customers)
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-rose-200 bg-rose-50/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-800 uppercase tracking-wider">
              Supplier Payables (Dues)
            </span>
            <ArrowUpRight className="w-5 h-5 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-rose-900 font-mono mt-2">
            {formatBHD(totalSupplierDue)}
          </div>
          <div className="text-[11px] text-rose-700 mt-1">
            {supplierDues.length} suppliers awaiting settlement
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Net Due Position
          </div>
          <div
            className={`text-2xl font-black font-mono mt-2 ${
              totalCustomerDue >= totalSupplierDue ? 'text-emerald-700' : 'text-slate-900'
            }`}
          >
            {formatBHD(Math.abs(totalCustomerDue - totalSupplierDue))}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {totalCustomerDue >= totalSupplierDue
              ? 'Receivables exceed supplier payables'
              : 'Supplier payables exceed receivables'}
          </div>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
            {allowedPaymentTabs.includes('all') && (
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Dues
              </button>
            )}
            {allowedPaymentTabs.includes('customers') && (
              <button
                type="button"
                onClick={() => setActiveTab('customers')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'customers'
                    ? 'bg-white text-amber-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Customer Dues ({outstandingDues.length})
              </button>
            )}
            {allowedPaymentTabs.includes('suppliers') && (
              <button
                type="button"
                onClick={() => setActiveTab('suppliers')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'suppliers'
                    ? 'bg-white text-rose-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Suppliers ({supplierDues.length})
              </button>
            )}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by customer, phone, or invoice..."
              className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs"
            />
          </div>
        </div>

        {/* Customer Dues Section (Requirement 5 & 6) */}
        {(activeTab === 'all' || activeTab === 'customers') && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800 uppercase tracking-wider">
                <Users className="w-4 h-4" />
                <span>Outstanding Customer Due Records:</span>
              </div>
              <span className="text-[11px] text-slate-500 font-medium">
                {filteredCustomerDues.length} of {outstandingDues.length} due invoices
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-amber-50/70 text-[11px] font-bold text-amber-950 uppercase border-b border-slate-200">
                  <tr>
                    <th className="p-3">Customer Name</th>
                    <th className="p-3">Phone</th>
                    <th className="p-3">Invoice Number</th>
                    <th className="p-3">Invoice Date</th>
                    <th className="p-3 text-right">Invoice Total</th>
                    <th className="p-3 text-right">Paid</th>
                    <th className="p-3 text-right">Remaining Due</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomerDues.map((record) => (
                    <tr
                      key={record.id || record.invoiceNumber}
                      onClick={() => {
                        setSelectedCust(record.customer);
                        setSelectedInvoiceNumberForCollect(record.invoiceNumber);
                      }}
                      className="hover:bg-amber-50/40 cursor-pointer transition-colors"
                    >
                      <td className="p-3 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-xs shrink-0">
                            {record.customerName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-900">{record.customerName}</div>
                            {record.customer.notes && (
                              <div className="text-[10px] text-slate-400 font-normal truncate max-w-xs">{record.customer.notes}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-3 font-mono text-slate-600">
                        <div>{record.customerPhone || '-'}</div>
                        {record.customer.cprNumber && (
                          <div className="text-[10px] text-slate-400">CPR: {record.customer.cprNumber}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 font-mono font-bold text-blue-700 text-xs">
                          <Receipt className="w-3 h-3 text-blue-600" />
                          {record.invoiceNumber}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-slate-600 text-xs whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          <span>{formatDateTime12h(record.invoiceDate)}</span>
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-slate-800">
                        {formatBHD(record.grandTotal)}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-700">
                        {formatBHD(record.paidAmount)}
                      </td>
                      <td className="p-3 text-right">
                        <span className="inline-block px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 font-mono font-extrabold text-amber-900 text-xs">
                          {formatBHD(record.dueAmount)}
                        </span>
                      </td>
                      <td className="p-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCust(record.customer);
                            setSelectedInvoiceNumberForCollect(record.invoiceNumber);
                          }}
                          className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-lg text-xs shadow-xs cursor-pointer inline-flex items-center gap-1 transition-colors"
                          title={`Collect Due for Invoice ${record.invoiceNumber}`}
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          <span>Collect Due</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {filteredCustomerDues.length === 0 && (
                <div className="p-8 text-center text-slate-400 text-xs">
                  {searchTerm
                    ? 'No matching customer dues found for your search query.'
                    : '✓ All customer accounts and invoices are fully settled! Zero outstanding dues.'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Supplier Dues Section */}
        {(activeTab === 'all' || activeTab === 'suppliers') && (
          <div className="space-y-2 pt-3">
            <div className="flex items-center gap-2 text-xs font-bold text-rose-800 uppercase tracking-wider">
              <Building2 className="w-4 h-4" />
              <span>Supplier Accounts with Outstanding Payable:</span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-rose-50/50 text-[11px] font-bold text-rose-950 uppercase border-b border-slate-200">
                  <tr>
                    <th className="p-3">Wholesaler / Supplier</th>
                    <th className="p-3">Contact Person &amp; Phone</th>
                    <th className="p-3">VAT TRN</th>
                    <th className="p-3 text-right">Total Invoiced</th>
                    <th className="p-3 text-right">Payable Balance</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplierDues.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80">
                      <td className="p-3 font-bold text-slate-900">{s.companyName}</td>
                      <td className="p-3">
                        <span className="font-semibold text-slate-800">{s.contactPerson}</span>{' '}
                        <span className="font-mono text-slate-500">({s.phone})</span>
                      </td>
                      <td className="p-3 font-mono text-slate-500">{s.vatNumber || '-'}</td>
                      <td className="p-3 text-right font-mono text-slate-700">
                        {formatBHD(s.totalPurchases ?? s.totalPurchased ?? 0)}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-rose-700">
                        {formatBHD(s.balanceDue ?? s.dueBalance ?? 0)}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const due = Number(s.balanceDue ?? s.dueBalance ?? 0);
                            setSelectedSup(s);
                            setSupAmount(due > 0 ? due.toString() : '');
                          }}
                          className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-[11px] shadow-xs cursor-pointer"
                        >
                          Pay Supplier
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {supplierDues.length === 0 && (
                <div className="p-6 text-center text-slate-400 text-xs">
                  All supplier invoices are fully cleared! No payables due.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Collect Customer Due Modal */}
      {selectedCust && (
        <CollectDueModal
          customer={selectedCust}
          initialInvoiceNumber={selectedInvoiceNumberForCollect}
          onClose={() => {
            setSelectedCust(null);
            setSelectedInvoiceNumberForCollect(undefined);
          }}
        />
      )}

      {/* Settle Supplier Due Modal */}
      {selectedSup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <h3 className="font-bold text-base text-slate-900 mb-1">Pay Supplier Invoice Due</h3>
            <p className="text-xs text-slate-500 mb-3">
              Wholesaler: <strong>{selectedSup.companyName}</strong>
              <br />
              Total Payable: <strong className="text-rose-700">{formatBHD(selectedSup.balanceDue ?? selectedSup.dueBalance ?? 0)}</strong>
            </p>

            <form onSubmit={handleSettleSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Amount Transferred (BHD) *
                </label>
                <input
                  type="number"
                  step="0.001"
                  max={Number(selectedSup.balanceDue ?? selectedSup.dueBalance ?? 0)}
                  required
                  value={supAmount}
                  onChange={(e) => setSupAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Method of Transfer</label>
                <select
                  value={supMethod}
                  onChange={(e) => setSupMethod(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold"
                >
                  <option value="bank_transfer">Bank Transfer (IBAN)</option>
                  <option value="benefit_pay">BenefitPay</option>
                  <option value="cheque">Cheque</option>
                  <option value="cash">Cash</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedSup(null)}
                  className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl"
                >
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
