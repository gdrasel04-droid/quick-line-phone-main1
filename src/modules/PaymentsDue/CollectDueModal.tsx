import React, { useState, useEffect } from 'react';
import { Customer, PaymentMethod } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { formatDateTime12h } from '../../utils/dateUtils';
import {
  Banknote,
  Calendar,
  CreditCard,
  DollarSign,
  FileText,
  Phone,
  Receipt,
  User,
  X,
  CheckCircle2,
} from 'lucide-react';

interface CollectDueModalProps {
  customer: Customer | null;
  initialInvoiceNumber?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const CollectDueModal: React.FC<CollectDueModalProps> = ({
  customer,
  initialInvoiceNumber,
  onClose,
  onSuccess,
}) => {
  const { state, storage } = useStorage();

  // Find all unpaid invoices for this customer by checking both invoices and sales tables
  const customerInvoices = React.useMemo(() => {
    if (!customer) return [];
    const map = new Map<
      string,
      {
        id: string;
        invoiceNumber: string;
        date: string;
        grandTotal: number;
        paidAmount: number;
        dueAmount: number;
      }
    >();

    state.invoices
      .filter(
        (inv) =>
          (inv.customerId === customer.id ||
            (inv.customerName && inv.customerName.toLowerCase() === customer.name.toLowerCase())) &&
          inv.status !== 'refunded' &&
          inv.dueAmount > 0
      )
      .forEach((inv) => {
        map.set(inv.invoiceNumber, {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          date: formatDateTime12h(inv.issueDate || inv.date || inv.createdAt || ''),
          grandTotal: inv.grandTotal,
          paidAmount: inv.paidAmount,
          dueAmount: inv.dueAmount,
        });
      });

    state.sales
      .filter(
        (s) =>
          (s.customerId === customer.id ||
            (s.customerName && s.customerName.toLowerCase() === customer.name.toLowerCase())) &&
          s.status !== 'refunded' &&
          s.dueAmount > 0
      )
      .forEach((s) => {
        if (!map.has(s.invoiceNumber)) {
          map.set(s.invoiceNumber, {
            id: s.id,
            invoiceNumber: s.invoiceNumber,
            date: formatDateTime12h(s.date || s.createdAt || ''),
            grandTotal: s.grandTotal,
            paidAmount: s.paidAmount,
            dueAmount: s.dueAmount,
          });
        }
      });

    // If initialInvoiceNumber is provided, ensure it is in the list
    if (initialInvoiceNumber && !map.has(initialInvoiceNumber)) {
      const inv = state.invoices.find(
        (i) => i.invoiceNumber === initialInvoiceNumber && i.status !== 'refunded' && i.dueAmount > 0
      );
      if (inv) {
        map.set(inv.invoiceNumber, {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          date: formatDateTime12h(inv.issueDate || inv.date || inv.createdAt || ''),
          grandTotal: inv.grandTotal,
          paidAmount: inv.paidAmount,
          dueAmount: inv.dueAmount,
        });
      } else {
        const sale = state.sales.find(
          (s) => s.invoiceNumber === initialInvoiceNumber && s.status !== 'refunded' && s.dueAmount > 0
        );
        if (sale) {
          map.set(sale.invoiceNumber, {
            id: sale.id,
            invoiceNumber: sale.invoiceNumber,
            date: formatDateTime12h(sale.date || sale.createdAt || ''),
            grandTotal: sale.grandTotal,
            paidAmount: sale.paidAmount,
            dueAmount: sale.dueAmount,
          });
        }
      }
    }

    return Array.from(map.values());
  }, [customer, initialInvoiceNumber, state.invoices, state.sales]);

  const [selectedInvoiceNumber, setSelectedInvoiceNumber] = useState<string>('all');
  const [amount, setAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('benefit_pay');
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  // Sync initial selection
  useEffect(() => {
    if (initialInvoiceNumber && customerInvoices.some((inv) => inv.invoiceNumber === initialInvoiceNumber)) {
      setSelectedInvoiceNumber(initialInvoiceNumber);
    } else if (customerInvoices.length === 1) {
      setSelectedInvoiceNumber(customerInvoices[0].invoiceNumber);
    } else {
      setSelectedInvoiceNumber('all');
    }
  }, [customer?.id, initialInvoiceNumber, customerInvoices.length]);

  // Active targeted invoice if selected (or if only 1 invoice exists)
  const targetedInvoice =
    selectedInvoiceNumber !== 'all'
      ? customerInvoices.find((inv) => inv.invoiceNumber === selectedInvoiceNumber) || null
      : customerInvoices.length === 1
      ? customerInvoices[0]
      : null;

  // Max collectable amount (strictly preventing overpayment)
  const maxCollectable = targetedInvoice
    ? targetedInvoice.dueAmount
    : customerInvoices.length > 0
    ? customerInvoices.reduce((sum, inv) => sum + inv.dueAmount, 0)
    : customer
    ? (customer.balanceDue || customer.dueBalance || 0)
    : 0;

  // Initialize or reset amount when customer or targeted invoice changes
  useEffect(() => {
    if (customer) {
      if (targetedInvoice) {
        const invDue = Number(targetedInvoice.dueAmount ?? 0);
        setAmount(invDue > 0 ? invDue.toString() : '');
      } else {
        const bal =
          customerInvoices.length > 0
            ? customerInvoices.reduce((sum, inv) => sum + (Number(inv.dueAmount) || 0), 0)
            : Number(customer.balanceDue || customer.dueBalance || 0);
        setAmount(bal > 0 ? bal.toString() : '');
      }
    }
    setError(null);
  }, [customer, targetedInvoice?.invoiceNumber, selectedInvoiceNumber, customerInvoices.length]);

  if (!customer) return null;

  const invoiceNumberDisplay = targetedInvoice
    ? targetedInvoice.invoiceNumber
    : customerInvoices.length > 0
    ? customerInvoices.map((inv) => inv.invoiceNumber).join(', ')
    : 'Account Credit';

  const invoiceDateDisplay = targetedInvoice
    ? formatDateTime12h(targetedInvoice.date) || 'N/A'
    : customerInvoices.length > 0
    ? customerInvoices.map((inv) => formatDateTime12h(inv.date)).filter(Boolean).join(', ')
    : 'N/A';

  const invoiceTotalSum = targetedInvoice
    ? targetedInvoice.grandTotal
    : customerInvoices.length > 0
    ? customerInvoices.reduce((sum, inv) => sum + inv.grandTotal, 0)
    : customer.totalPurchases || customer.balanceDue;

  const alreadyPaidTotal = targetedInvoice
    ? targetedInvoice.paidAmount
    : customerInvoices.length > 0
    ? customerInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0)
    : Math.max(0, (customer.totalPurchases || 0) - customer.balanceDue);

  const remainingDueDisplay = targetedInvoice
    ? targetedInvoice.dueAmount
    : customer.balanceDue;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const val = parseFloat(amount);
    if (isNaN(val) || val <= 0) {
      setError('Please enter a valid payment amount greater than 0.');
      return;
    }

    if (val > maxCollectable + 0.0001) {
      setError(
        `Cannot collect more than the outstanding balance of ${formatBHD(maxCollectable)}.`
      );
      return;
    }

    // Call storage method
    storage.recordCustomerPayment(customer.id, val, paymentMethod, {
      invoiceNumber: selectedInvoiceNumber !== 'all' ? selectedInvoiceNumber : undefined,
      notes: notes.trim() || undefined,
    });

    if (onSuccess) {
      onSuccess();
    }
    onClose();
  };

  const handleSetQuickAmount = (val: number) => {
    setAmount(val.toFixed(3));
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div
        id="collect-due-modal"
        className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-amber-50/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-200 text-amber-700 flex items-center justify-center">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base tracking-tight">
                Collect Due / Receive Payment
              </h3>
              <p className="text-xs text-slate-500">
                Record customer payment receipt and settle outstanding ledger balances
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content & Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto text-xs">
          {/* Customer & Invoice Info Card */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="grid grid-cols-2 gap-3 pb-3 border-b border-slate-200/80">
              <div>
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Customer Name
                </span>
                <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5 mt-0.5">
                  <User className="w-3.5 h-3.5 text-amber-600" />
                  {customer.name}
                </span>
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Phone Number
                </span>
                <span className="font-mono font-bold text-slate-800 text-sm flex items-center gap-1.5 mt-0.5">
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  {customer.phone || 'N/A'}
                </span>
              </div>
            </div>

            {/* Related Invoices Section (Requirement 3) */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-blue-600" />
                  Related Invoice Details:
                </span>
                {customerInvoices.length > 1 && (
                  <span className="text-[11px] text-slate-500 font-medium">
                    {customerInvoices.length} unpaid invoices linked
                  </span>
                )}
              </div>

              {/* If multiple invoices, show interactive selector */}
              {customerInvoices.length > 1 && (
                <div className="space-y-1.5 bg-white p-2.5 rounded-xl border border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-600 mb-1">
                    Select Invoice to Settle:
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 max-h-36 overflow-y-auto pr-1">
                    <button
                      type="button"
                      onClick={() => setSelectedInvoiceNumber('all')}
                      className={`w-full text-left p-2 rounded-lg border text-xs flex items-center justify-between transition-colors ${
                        selectedInvoiceNumber === 'all'
                          ? 'bg-amber-50 border-amber-400 text-amber-950 font-bold'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                        <span>All Due Invoices Combined</span>
                      </div>
                      <span className="font-mono font-bold text-amber-800">
                        {formatBHD(customer.balanceDue)} Due
                      </span>
                    </button>

                    {customerInvoices.map((inv) => {
                      const isSelected = selectedInvoiceNumber === inv.invoiceNumber;
                      return (
                        <button
                          key={inv.id || inv.invoiceNumber}
                          type="button"
                          onClick={() => setSelectedInvoiceNumber(inv.invoiceNumber)}
                          className={`w-full text-left p-2 rounded-lg border text-xs flex items-center justify-between transition-colors ${
                            isSelected
                              ? 'bg-blue-50 border-blue-400 text-blue-950 font-bold'
                              : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isSelected ? 'bg-blue-600' : 'bg-slate-400'
                              }`}
                            />
                            <span className="font-mono font-bold text-blue-700">{inv.invoiceNumber}</span>
                            <span className="text-[10px] text-slate-500 truncate">({formatDateTime12h(inv.date) || 'N/A'})</span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 text-right">
                            <span className="text-[10px] text-slate-500">
                              Total: {formatBHD(inv.grandTotal)}
                            </span>
                            <span className="font-mono font-bold text-amber-800">
                              Due: {formatBHD(inv.dueAmount)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* The 5 Key Fields Required: Invoice Number, Invoice Date, Total, Paid, and Remaining Due */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                  <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                    Invoice Number
                  </span>
                  <span
                    className="font-mono font-bold text-blue-700 truncate block mt-0.5"
                    title={invoiceNumberDisplay}
                  >
                    {invoiceNumberDisplay}
                  </span>
                </div>

                <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                  <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                    Invoice Date
                  </span>
                  <span
                    className="font-mono font-bold text-slate-700 truncate block mt-0.5 text-[11px]"
                    title={invoiceDateDisplay}
                  >
                    {invoiceDateDisplay}
                  </span>
                </div>

                <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                  <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
                    Total
                  </span>
                  <span className="font-mono font-bold text-slate-900 block mt-0.5">
                    {formatBHD(invoiceTotalSum)}
                  </span>
                </div>

                <div className="bg-emerald-50/70 p-2.5 rounded-lg border border-emerald-200">
                  <span className="text-[10px] text-emerald-700 font-semibold uppercase tracking-wider block">
                    Paid
                  </span>
                  <span className="font-mono font-bold text-emerald-800 block mt-0.5">
                    {formatBHD(alreadyPaidTotal)}
                  </span>
                </div>

                <div className="bg-amber-50 p-2.5 rounded-lg border border-amber-300 col-span-2 sm:col-span-1">
                  <span className="text-[10px] text-amber-800 font-semibold uppercase tracking-wider block">
                    Remaining Due
                  </span>
                  <span className="font-mono font-black text-amber-900 block mt-0.5 text-sm">
                    {formatBHD(remainingDueDisplay)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Amount to Collect */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block font-bold text-slate-800 text-xs">
                Amount to Collect (BHD) *
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSetQuickAmount(maxCollectable)}
                  className="px-2 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-800 font-bold rounded text-[10px] transition-colors"
                >
                  Pay Full ({formatBHD(maxCollectable)})
                </button>
                {maxCollectable > 10 && (
                  <button
                    type="button"
                    onClick={() => handleSetQuickAmount(Math.round(maxCollectable / 2))}
                    className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded text-[10px] transition-colors"
                  >
                    50% Partial
                  </button>
                )}
              </div>
            </div>
            <div className="relative">
              <input
                type="number"
                step="0.001"
                min="0.001"
                max={maxCollectable}
                required
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError(null);
                }}
                placeholder="0.000"
                className="w-full pl-3 pr-16 py-2.5 border border-slate-300 rounded-xl font-mono font-black text-base text-slate-900 focus:ring-2 focus:ring-amber-500 focus:outline-none bg-white"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs pointer-events-none">
                BHD
              </span>
            </div>
            {/* Projected Remaining Balance */}
            {amount && !isNaN(parseFloat(amount)) && (
              <div className="flex items-center justify-between mt-1 px-1 text-[11px]">
                <span className="text-slate-500">Remaining Balance after this payment:</span>
                <span
                  className={`font-mono font-bold ${
                    Math.max(0, maxCollectable - (parseFloat(amount) || 0)) === 0
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {formatBHD(Math.max(0, maxCollectable - (parseFloat(amount) || 0)))}
                  {Math.max(0, maxCollectable - (parseFloat(amount) || 0)) === 0 && (
                    <span className="ml-1 text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-full">
                      Paid/Settled
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Payment Method */}
          <div>
            <label className="block font-bold text-slate-800 text-xs mb-1.5">
              Payment Method *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('benefit_pay')}
                className={`p-2.5 rounded-xl border text-center font-bold text-xs flex flex-col items-center gap-1 transition-all ${
                  paymentMethod === 'benefit_pay'
                    ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20 shadow-xs'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <DollarSign className="w-4 h-4 text-rose-600" />
                <span>BenefitPay</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={`p-2.5 rounded-xl border text-center font-bold text-xs flex flex-col items-center gap-1 transition-all ${
                  paymentMethod === 'cash'
                    ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20 shadow-xs'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Banknote className="w-4 h-4 text-emerald-600" />
                <span>Cash in Store</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('card')}
                className={`p-2.5 rounded-xl border text-center font-bold text-xs flex flex-col items-center gap-1 transition-all ${
                  paymentMethod === 'card'
                    ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20 shadow-xs'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <CreditCard className="w-4 h-4 text-blue-600" />
                <span>Card POS</span>
              </button>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block font-bold text-slate-800 text-xs mb-1">
              Payment Notes &amp; Reference (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. BenefitPay Reference ID, partial installment, or cashier remarks..."
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
          </div>

          {/* Error display */}
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {error}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={maxCollectable <= 0}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-black rounded-xl text-xs shadow-sm transition-all flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Record &amp; Settle Payment</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
