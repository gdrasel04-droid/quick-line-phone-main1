import React, { useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Mail,
  MapPin,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { PublicInvoiceReceipt } from '../../types';
import { fetchPublicInvoice } from '../../services/publicInvoiceReader';

interface PublicInvoiceViewProps {
  publicInvoiceId: string;
  accessToken: string;
}

function formatMoney(amount: unknown, currency: string = 'BHD'): string {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  return `${safe.toFixed(3)} ${currency}`;
}

export const PublicInvoiceView: React.FC<PublicInvoiceViewProps> = ({
  publicInvoiceId,
  accessToken,
}) => {
  const [status, setStatus] = useState<'loading' | 'found' | 'not_found' | 'invalid_link' | 'error'>(
    'loading'
  );
  const [invoice, setInvoice] = useState<PublicInvoiceReceipt | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus('loading');

    fetchPublicInvoice(publicInvoiceId, accessToken)
      .then((res) => {
        if (!active) return;
        if (res.status === 'found' && res.invoice) {
          setInvoice(res.invoice);
          setStatus('found');
        } else {
          setInvoice(null);
          setStatus(res.status);
        }
      })
      .catch(() => {
        if (!active) return;
        setInvoice(null);
        setStatus('error');
      });

    return () => {
      active = false;
    };
  }, [publicInvoiceId, accessToken, reloadNonce]);

  useEffect(() => {
    if (status === 'found' && invoice) {
      const prevTitle = document.title;
      document.title = `Invoice #${invoice.invoiceNumber} — ${invoice.sellerName}`;
      return () => {
        document.title = prevTitle;
      };
    }
  }, [status, invoice]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-11 h-11 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mb-4" />
        <h1 className="text-base font-bold text-slate-900">Loading Tax Invoice</h1>
        <p className="text-xs text-slate-500 mt-1 max-w-xs">
          Retrieving your verified invoice details...
        </p>
      </div>
    );
  }

  if (status !== 'found' || !invoice) {
    const isInvalid = status === 'invalid_link';
    const isError = status === 'error';
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold text-slate-900">
              {isInvalid
                ? 'Invalid Invoice Verification Link'
                : isError
                ? 'Unable to Load Invoice Right Now'
                : 'Invoice Not Found'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {isInvalid
                ? 'This QR link does not match a valid invoice verification record. Please re-scan the full QR code printed on your invoice.'
                : isError
                ? 'Please check your internet connection and tap Retry below to reload this invoice.'
                : 'This invoice has not finished syncing or is no longer available. Please try again in a few moments or ask the store for an updated copy.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const currency = invoice.currency || 'BHD';
  const hasVat = invoice.vatNumber.trim().length > 0 || invoice.vatAmount > 0;
  const dueAmt = Number(invoice.dueAmount || 0);
  const paidAmt = Number(invoice.paidAmount || 0);
  const isSettled = dueAmt <= 0.0001 && invoice.status !== 'refunded';

  return (
    <div className="min-h-screen bg-slate-100 py-4 px-3 sm:py-8 sm:px-6 print:bg-white print:p-0 antialiased">
      <div className="max-w-2xl mx-auto space-y-4 print:max-w-none print:space-y-2">
        {/* Top Action Bar (Hidden in Print) */}
        <div className="flex items-center justify-between gap-3 px-1 print:hidden">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-700">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Verified Digital Invoice Copy</span>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 text-xs font-bold shadow-2xs hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save Copy
          </button>
        </div>

        {/* Main Tax Invoice Card */}
        <article className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden print:border-slate-300 print:shadow-none print:rounded-none">
          {/* Seller Header */}
          <header className="p-5 sm:p-7 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white print:bg-white print:text-slate-900 print:border-b print:border-slate-300">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                {invoice.sellerLogoUrl ? (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-white p-1.5 shrink-0 flex items-center justify-center border border-white/20 shadow-xs print:border-slate-200">
                    <img
                      src={invoice.sellerLogoUrl}
                      alt={`${invoice.sellerName} Logo`}
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-white/10 border border-white/15 shrink-0 flex items-center justify-center print:bg-slate-100 print:text-slate-800">
                    <Building2 className="w-7 h-7" />
                  </div>
                )}

                <div className="min-w-0 space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 text-[10px] font-bold uppercase tracking-wider print:bg-slate-100 print:text-slate-800 print:border-slate-300">
                    <Receipt className="w-3 h-3" />
                    {hasVat ? 'Simplified Tax Invoice' : 'Sales Invoice'}
                  </div>
                  <h1 className="text-lg sm:text-xl font-extrabold tracking-tight break-words">
                    {invoice.sellerName}
                  </h1>
                  {invoice.sellerTagline && (
                    <p className="text-xs text-slate-300 print:text-slate-600 break-words">
                      {invoice.sellerTagline}
                    </p>
                  )}
                </div>
              </div>

              {/* Status Badge */}
              <div className="shrink-0 flex sm:flex-col items-center sm:items-end gap-2">
                {invoice.status === 'refunded' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-100 border border-rose-400/30 text-xs font-bold uppercase">
                    Refunded
                  </span>
                ) : isSettled ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-100 border border-emerald-400/30 text-xs font-bold uppercase print:bg-emerald-50 print:text-emerald-800 print:border-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Paid in Full
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-100 border border-amber-400/30 text-xs font-bold uppercase print:bg-amber-50 print:text-amber-800 print:border-amber-200">
                    <Clock className="w-3.5 h-3.5" />
                    Balance Due
                  </span>
                )}
                <div className="text-right font-mono text-xs sm:text-sm font-bold text-slate-200 print:text-slate-800">
                  #{invoice.invoiceNumber}
                </div>
              </div>
            </div>

            {/* Business Registration & Contact Bar */}
            <div className="mt-4 pt-3.5 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-200 print:text-slate-700 print:border-slate-200">
              {invoice.vatNumber && (
                <div className="flex items-center gap-2 font-mono">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 print:text-emerald-700" />
                  <span>
                    <strong className="text-white print:text-slate-900">VAT TRN:</strong>{' '}
                    {invoice.vatNumber}
                  </span>
                </div>
              )}
              {invoice.crNumber && (
                <div className="flex items-center gap-2 font-mono">
                  <FileText className="w-3.5 h-3.5 text-slate-300 shrink-0 print:text-slate-600" />
                  <span>
                    <strong className="text-white print:text-slate-900">CR No:</strong>{' '}
                    {invoice.crNumber}
                  </span>
                </div>
              )}
              {invoice.sellerAddress && (
                <div className="flex items-start gap-2 sm:col-span-2">
                  <MapPin className="w-3.5 h-3.5 text-slate-300 shrink-0 mt-0.5 print:text-slate-600" />
                  <span className="break-words">{invoice.sellerAddress}</span>
                </div>
              )}
              {invoice.sellerPhone && (
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-slate-300 shrink-0 print:text-slate-600" />
                  <span>{invoice.sellerPhone}</span>
                </div>
              )}
              {invoice.sellerEmail && (
                <div className="flex items-center gap-2 min-w-0">
                  <Mail className="w-3.5 h-3.5 text-slate-300 shrink-0 print:text-slate-600" />
                  <span className="truncate">{invoice.sellerEmail}</span>
                </div>
              )}
            </div>
          </header>

          {/* Invoice Metadata */}
          <section className="p-5 sm:px-7 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-slate-700">
              <FileText className="w-4 h-4 text-slate-400 shrink-0" />
              <div>
                <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                  Invoice Number
                </div>
                <div className="font-mono font-bold text-slate-900 text-sm">
                  {invoice.invoiceNumber}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 text-slate-700">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <div>
                <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                  Date &amp; Time
                </div>
                <div className="font-semibold text-slate-900">{invoice.invoiceDateTime}</div>
              </div>
            </div>

            {invoice.paymentMethod && (
              <div className="flex items-center gap-2.5 text-slate-700">
                <CreditCard className="w-4 h-4 text-slate-400 shrink-0" />
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                    Payment Method
                  </div>
                  <div className="font-semibold text-slate-900">{invoice.paymentMethod}</div>
                </div>
              </div>
            )}
          </section>

          {/* Line Items Section */}
          <section className="p-5 sm:px-7">
            <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-3">
              Items ({invoice.items?.length || 0})
            </h2>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3 font-bold">#</th>
                    <th className="py-2.5 px-3 font-bold">Item Description</th>
                    <th className="py-2.5 px-3 font-bold text-center">Qty</th>
                    <th className="py-2.5 px-3 font-bold text-right">Unit Price</th>
                    <th className="py-2.5 px-3 font-bold text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(invoice.items || []).map((item, idx) => (
                    <tr key={`${idx}_${item.name}`} className="hover:bg-slate-50/50">
                      <td className="py-2.5 px-3 text-slate-400 font-mono align-top">{idx + 1}</td>
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-semibold text-slate-900 break-words">{item.name}</div>
                        {item.imeiSummary && (
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5 break-all">
                            IMEI/SN: {item.imeiSummary}
                          </div>
                        )}
                        {item.warranty && (
                          <div className="text-[10px] text-emerald-700 font-medium mt-0.5">
                            Warranty: {item.warranty}
                          </div>
                        )}
                        {Number(item.discount || 0) > 0 && (
                          <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                            Line Discount: -{formatMoney(item.discount, currency)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-800 align-top">
                        {item.quantity}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700 align-top whitespace-nowrap">
                        {formatMoney(item.unitPrice, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 align-top whitespace-nowrap">
                        {formatMoney(item.total, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Rows (Zero Horizontal Overflow on Narrow Screens) */}
            <div className="sm:hidden divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {(invoice.items || []).map((item, idx) => (
                <div key={`m_${idx}_${item.name}`} className="p-3.5 bg-white space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-slate-900 break-words">
                      <span className="text-slate-400 font-mono mr-1.5">{idx + 1}.</span>
                      {item.name}
                    </div>
                    <div className="font-mono font-extrabold text-slate-900 whitespace-nowrap">
                      {formatMoney(item.total, currency)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono">
                    <span>
                      Qty: <strong>{item.quantity}</strong> × {formatMoney(item.unitPrice, currency)}
                    </span>
                    {Number(item.discount || 0) > 0 && (
                      <span className="text-amber-700">
                        -{formatMoney(item.discount, currency)}
                      </span>
                    )}
                  </div>
                  {item.imeiSummary && (
                    <div className="text-[10px] text-slate-500 font-mono break-all">
                      IMEI/SN: {item.imeiSummary}
                    </div>
                  )}
                  {item.warranty && (
                    <div className="text-[10px] text-emerald-700 font-medium">
                      Warranty: {item.warranty}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Financial Summary Section */}
          <section className="px-5 pb-5 sm:px-7 sm:pb-7 space-y-4">
            <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs sm:text-sm">
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono font-semibold text-slate-900">
                  {formatMoney(invoice.subtotal, currency)}
                </span>
              </div>

              {Number(invoice.discount || 0) > 0 && (
                <div className="flex items-center justify-between text-amber-700">
                  <span>Discount</span>
                  <span className="font-mono font-semibold">
                    -{formatMoney(invoice.discount, currency)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-slate-600">
                <span>VAT ({invoice.vatRate}%)</span>
                <span className="font-mono font-semibold text-slate-900">
                  {formatMoney(invoice.vatAmount, currency)}
                </span>
              </div>

              <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between text-sm sm:text-base font-extrabold text-slate-900">
                <span>Grand Total</span>
                <span className="font-mono text-slate-900">
                  {formatMoney(invoice.grandTotal, currency)}
                </span>
              </div>

              <div className="pt-2 border-t border-dashed border-slate-200 space-y-1.5 text-xs sm:text-sm">
                <div className="flex items-center justify-between text-emerald-700 font-semibold">
                  <span>Paid Amount</span>
                  <span className="font-mono">{formatMoney(paidAmt, currency)}</span>
                </div>
                <div
                  className={`flex items-center justify-between font-bold ${
                    dueAmt > 0.0001 ? 'text-amber-700' : 'text-slate-700'
                  }`}
                >
                  <span>Remaining Balance</span>
                  <span className="font-mono">
                    {formatMoney(dueAmt, currency)}
                    {dueAmt <= 0.0001 ? ' (Settled)' : ''}
                  </span>
                </div>
              </div>
            </div>

            {(invoice.termsText || invoice.footerText) && (
              <div className="pt-2 border-t border-slate-200 space-y-2 text-[11px] text-slate-600">
                {invoice.termsText && (
                  <div>
                    <div className="font-bold text-slate-800 uppercase tracking-wide text-[10px]">
                      Terms &amp; Conditions
                    </div>
                    <p className="whitespace-pre-line break-words mt-0.5">{invoice.termsText}</p>
                  </div>
                )}
                {invoice.footerText && (
                  <div>
                    <div className="font-bold text-slate-800 uppercase tracking-wide text-[10px]">
                      Exchange &amp; Warranty Policy
                    </div>
                    <p className="whitespace-pre-line break-words mt-0.5">{invoice.footerText}</p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Footer Verification Note */}
          <footer className="px-5 py-3.5 sm:px-7 bg-slate-50 border-t border-slate-200 text-center space-y-1">
            <div className="text-[11px] font-semibold text-slate-700">
              Read-only digital invoice issued by {invoice.sellerName}
              {invoice.vatNumber ? ` • VAT TRN: ${invoice.vatNumber}` : ''}
            </div>
            <div className="text-[10px] text-slate-500">
              Thank you for shopping with us! • شكراً لتسوقكم معنا
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
};
