import React, { useState, useMemo } from 'react';
import {
  Printer,
  X,
  Download,
  Calendar,
  Phone,
  FileText,
  CreditCard,
  DollarSign,
  Building,
  Share2,
  ChevronDown,
  ChevronUp,
  Package,
  Layers,
  CheckCircle2,
  Clock,
  Sparkles,
  Info,
  RotateCcw,
} from 'lucide-react';
import { Customer, Sale, PaymentTransaction, RepairTicket, CustomerAdvanceTransaction } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';
import { downloadCustomerStatementPdf } from '../../../utils/statementPdfGenerator';
import {
  generateCustomerStatementImageBlob,
  copyImageBlobToClipboard,
  downloadImageBlob,
  sanitizePhoneForWhatsApp,
} from '../../../utils/statementImageGenerator';

interface CustomerStatementModalProps {
  customer: Customer;
  onClose: () => void;
}

type DatePreset = 'all' | 'this_month' | 'last_month' | 'this_year' | 'custom';

export const CustomerStatementModal: React.FC<CustomerStatementModalProps> = ({
  customer,
  onClose,
}) => {
  const { state, storage } = useStorage();
  const [paperFormat, setPaperFormat] = useState<'a4' | 'compact'>('a4');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [expandedSaleIds, setExpandedSaleIds] = useState<Record<string, boolean>>({});
  const [expandAllItems, setExpandAllItems] = useState<boolean>(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [isSharingImage, setIsSharingImage] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string>('');

  const shopName = state.settings.storeName || state.settings.shopName || '';
  const shopPhone = state.settings.phone || '';
  const shopAddress = state.settings.address || state.settings.location || '';
  const shopCr = state.settings.crNumber || '';
  const shopVatNumber = state.settings.vatNumber || '';
  const shopLogo = state.settings.logo || '';

  const activeUser = state.currentUser?.name || 'Authorized Staff';

  // Current verified customer ledger standing (strictly isolated, source of truth)
  const currentOutstandingDue = customer.balanceDue ?? customer.dueBalance ?? 0;
  const currentAdvanceBalance = customer.advanceBalance || 0;

  // Base raw records for this customer
  const allCustomerSales: Sale[] = useMemo(() => {
    return state.sales.filter(
      (s) => s.customerId === customer.id || (s.customerPhone && s.customerPhone === customer.phone)
    );
  }, [state.sales, customer.id, customer.phone]);

  const allCustomerPayments: PaymentTransaction[] = useMemo(() => {
    return state.payments.filter((p) => p.partyId === customer.id);
  }, [state.payments, customer.id]);

  const allCustomerAdvances: CustomerAdvanceTransaction[] = useMemo(() => {
    return storage.getCustomerAdvanceHistory(customer.id);
  }, [storage, customer.id]);

  // Preset Filters
  const applyPreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const now = new Date();
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'this_month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      const today = now.toISOString().slice(0, 10);
      setStartDate(firstDay);
      setEndDate(today);
    } else if (preset === 'last_month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 10);
      const lastDay = new Date(now.getFullYear(), now.getMonth(), 0).toISOString().slice(0, 10);
      setStartDate(firstDay);
      setEndDate(lastDay);
    } else if (preset === 'this_year') {
      const firstDay = new Date(now.getFullYear(), 0, 1).toISOString().slice(0, 10);
      const today = now.toISOString().slice(0, 10);
      setStartDate(firstDay);
      setEndDate(today);
    }
  };

  const isWithinDateRange = (dateStr?: string): boolean => {
    if (!dateStr) return true;
    const cleanDate = dateStr.slice(0, 10);
    if (startDate && cleanDate < startDate) return false;
    if (endDate && cleanDate > endDate) return false;
    return true;
  };

  // Filtered Transaction Lists
  const filteredSales = useMemo(() => {
    return allCustomerSales.filter((s) => isWithinDateRange(s.date || s.createdAt));
  }, [allCustomerSales, startDate, endDate]);

  const filteredPayments = useMemo(() => {
    return allCustomerPayments.filter((p) => isWithinDateRange(p.date));
  }, [allCustomerPayments, startDate, endDate]);

  const filteredAdvances = useMemo(() => {
    return allCustomerAdvances.filter((a) => isWithinDateRange(a.date || a.createdAt));
  }, [allCustomerAdvances, startDate, endDate]);

  // ==========================================
  // MATHEMATICALLY VERIFIED ACCOUNTING METRICS
  // ==========================================

  // 1. Segregate Active Sales vs Refunded Sales
  const activeSales = useMemo(() => {
    return filteredSales.filter((s) => s.status !== 'refunded');
  }, [filteredSales]);

  const refundedSales = useMemo(() => {
    return filteredSales.filter((s) => s.status === 'refunded');
  }, [filteredSales]);

  // 2. Total Invoiced Purchases (Gross active non-refunded purchases)
  const totalInvoicedSales = useMemo(() => {
    return activeSales.reduce((acc, s) => acc + (s.grandTotal || 0), 0);
  }, [activeSales]);

  // 3. Total Refunds (Kept separate; never counted as sales payments)
  const totalRefundedSalesAmount = useMemo(() => {
    return refundedSales.reduce((acc, s) => acc + (s.grandTotal || 0), 0);
  }, [refundedSales]);

  // 4. Advance Applied on Active Sales
  const totalAdvanceApplied = useMemo(() => {
    return activeSales.reduce((acc, s) => acc + (s.advanceAmountUsed || 0), 0);
  }, [activeSales]);

  // 5. Total Sales Paid (Direct payments + Advance applied on invoices)
  const totalSalesPaid = useMemo(() => {
    return activeSales.reduce((acc, s) => acc + (s.paidAmount || 0), 0);
  }, [activeSales]);

  // 6. Direct Sales Payments (Cash, BenefitPay, Card excluding advance deductions)
  const totalDirectSalesPaid = useMemo(() => {
    return Math.max(0, Number((totalSalesPaid - totalAdvanceApplied).toFixed(3)));
  }, [totalSalesPaid, totalAdvanceApplied]);

  // 7. Total Due on Period Invoices (Invoiced - Paid)
  const totalInvoiceDue = useMemo(() => {
    return activeSales.reduce((acc, s) => acc + (s.dueAmount || 0), 0);
  }, [activeSales]);

  // 8. Advance Transaction Totals (Deposits held separate from sales payments)
  const advanceDepositsTotal = useMemo(() => {
    return filteredAdvances
      .filter((a) => a.type === 'deposit')
      .reduce((acc, a) => acc + (a.amount || 0), 0);
  }, [filteredAdvances]);

  const advanceAppliedFromHistoryTotal = useMemo(() => {
    return filteredAdvances
      .filter((a) => a.type === 'deduction')
      .reduce((acc, a) => acc + (a.amount || 0), 0);
  }, [filteredAdvances]);

  // 9. Payment Receipts (Excluding refund vouchers to avoid double-counting or corrupting cash receipts)
  const directPaymentReceipts = useMemo(() => {
    return filteredPayments.filter((p) => p.type !== 'refund');
  }, [filteredPayments]);

  const refundPaymentVouchers = useMemo(() => {
    return filteredPayments.filter((p) => p.type === 'refund');
  }, [filteredPayments]);

  const totalRefundVouchersAmount = useMemo(() => {
    return refundPaymentVouchers.reduce((acc, p) => acc + (p.amount || 0), 0);
  }, [refundPaymentVouchers]);

  const toggleSaleExpand = (saleId: string) => {
    setExpandedSaleIds((prev) => ({
      ...prev,
      [saleId]: prev[saleId] === undefined ? !expandAllItems : !prev[saleId],
    }));
  };

  const isSaleExpanded = (saleId: string) => {
    if (expandedSaleIds[saleId] !== undefined) {
      return expandedSaleIds[saleId];
    }
    return expandAllItems;
  };

  // PDF Generation & Download
  const handleDownloadPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      const periodLabel =
        startDate && endDate
          ? `${startDate} to ${endDate}`
          : startDate
          ? `From ${startDate}`
          : endDate
          ? `Up to ${endDate}`
          : 'All Historical Records';

      await downloadCustomerStatementPdf({
        shopName,
        shopLocation: shopAddress,
        shopPhone,
        shopCr,
        shopVatNumber,
        logoUrl: shopLogo,
        customer,
        fromDate: startDate || undefined,
        toDate: endDate || undefined,
        periodLabel,
        generatedByName: activeUser,
        sales: filteredSales,
        payments: directPaymentReceipts,
        advances: filteredAdvances,
        totals: {
          totalSales: totalInvoicedSales,
          totalPaid: totalSalesPaid,
          advanceBalance: currentAdvanceBalance,
          outstandingDue: currentOutstandingDue,
          advanceApplied: totalAdvanceApplied,
          totalRefunded: totalRefundedSalesAmount,
        },
      });

      setStatusNotice('A4 Statement PDF downloaded successfully!');
      setTimeout(() => setStatusNotice(''), 4000);
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      setStatusNotice('Error generating PDF statement. Please try again.');
      setTimeout(() => setStatusNotice(''), 4000);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // WhatsApp PNG Sharing & Clipboard Copy
  const handleShareWhatsAppPng = async () => {
    try {
      setIsSharingImage(true);
      const periodLabel =
        startDate && endDate
          ? `${startDate} to ${endDate}`
          : startDate
          ? `From ${startDate}`
          : endDate
          ? `Up to ${endDate}`
          : 'All Historical Records';

      const blob = await generateCustomerStatementImageBlob({
        shopName,
        shopPhone,
        shopAddress,
        shopCr,
        shopVat: shopVatNumber,
        customer,
        periodLabel,
        sales: filteredSales,
        payments: directPaymentReceipts,
        advances: filteredAdvances,
        totals: {
          totalSales: totalInvoicedSales,
          totalPaid: totalSalesPaid,
          advanceBalance: currentAdvanceBalance,
          outstandingDue: currentOutstandingDue,
          advanceApplied: totalAdvanceApplied,
          totalRefunded: totalRefundedSalesAmount,
        },
      });

      const copied = await copyImageBlobToClipboard(blob);
      const safeName = `Customer_Statement_${(customer.name || 'Account').replace(/[\s/\\:]+/g, '_')}_${new Date().toISOString().slice(0, 10)}.png`;
      downloadImageBlob(blob, safeName);

      const cleanPhone = sanitizePhoneForWhatsApp(customer.phone);
      const messageLines = [
        `*STATEMENT OF ACCOUNT — ${shopName}*`,
        `Customer: *${customer.name}*`,
        `Phone: ${customer.phone}`,
        `Period: ${periodLabel}`,
        `--------------------------------`,
        `*Total Invoiced Purchases:* ${formatBHD(totalInvoicedSales)}`,
        `*Total Payments Received:* ${formatBHD(totalSalesPaid)}`,
        totalAdvanceApplied > 0 ? `*Advance Applied on Invoices:* ${formatBHD(totalAdvanceApplied)}` : '',
        totalRefundedSalesAmount > 0 ? `*Total Refunded Sales:* ${formatBHD(totalRefundedSalesAmount)}` : '',
        `*Customer Advance Balance:* ${formatBHD(currentAdvanceBalance)}`,
        `*Current Outstanding Due:* *${formatBHD(currentOutstandingDue)}*`,
        `--------------------------------`,
        `Attached is your certified statement of account. Thank you for doing business with us!`,
      ].filter(Boolean);

      const encodedMsg = encodeURIComponent(messageLines.join('\n'));
      const waUrl = cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${encodedMsg}`
        : `https://wa.me/?text=${encodedMsg}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      if (copied) {
        setStatusNotice(
          'Statement image COPIED to clipboard and downloaded! WhatsApp chat opened. Press Ctrl+V in WhatsApp.'
        );
      } else {
        setStatusNotice(
          'Statement image downloaded! WhatsApp chat opened. Please attach the downloaded PNG in chat.'
        );
      }
      setTimeout(() => setStatusNotice(''), 7000);
    } catch (err) {
      console.error('Failed to generate image:', err);
      setStatusNotice('Error generating statement image. Please try again.');
      setTimeout(() => setStatusNotice(''), 4000);
    } finally {
      setIsSharingImage(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/75 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white">
      <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 my-2 print:my-0 print:border-none print:shadow-none">
        {/* Top Action Header (Hidden on print) */}
        <div className="bg-slate-900 text-white p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-blue-400 shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-sm sm:text-base tracking-tight">Customer Statement</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-[10px] font-bold uppercase tracking-wider border border-blue-400/30">
                  Verified Ledger
                </span>
              </div>
              <div className="text-xs text-slate-400 font-medium">
                {customer.name} &bull; <span className="font-mono">{customer.phone}</span>
                {customer.cprNumber && <span> &bull; CPR: {customer.cprNumber}</span>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Format toggle */}
            <div className="bg-slate-800 p-0.5 rounded-lg flex items-center text-xs">
              <button
                type="button"
                onClick={() => setPaperFormat('a4')}
                className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                  paperFormat === 'a4'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                A4 Page
              </button>
              <button
                type="button"
                onClick={() => setPaperFormat('compact')}
                className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                  paperFormat === 'compact'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Compact
              </button>
            </div>

            {/* WhatsApp PNG Share Button */}
            <button
              type="button"
              disabled={isSharingImage}
              onClick={handleShareWhatsAppPng}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer"
              title="Generate PNG image, copy to clipboard, and open WhatsApp chat"
            >
              <Share2 className="w-4 h-4" />
              <span>{isSharingImage ? 'Preparing...' : 'WhatsApp PNG'}</span>
            </button>

            {/* Download PDF Button */}
            <button
              type="button"
              disabled={isGeneratingPdf}
              onClick={handleDownloadPdf}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-xs transition-colors shadow-xs cursor-pointer"
              title="Download professional A4 PDF statement"
            >
              <Download className="w-4 h-4" />
              <span>{isGeneratingPdf ? 'Generating...' : 'Download PDF'}</span>
            </button>

            {/* Print Button */}
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold text-xs transition-colors shadow-xs cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Date Filter Bar & Status Banner (Hidden on print) */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 print:hidden">
          {statusNotice && (
            <div className="mb-2.5 p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-xs font-semibold text-emerald-900 flex items-center justify-between animate-in fade-in">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{statusNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusNotice('')}
                className="text-emerald-700 hover:text-emerald-950 font-bold ml-2"
              >
                ✕
              </button>
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            {/* Filter Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-slate-600 flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                <span>Date Filter:</span>
              </span>
              {(
                [
                  { id: 'all', label: 'All Time' },
                  { id: 'this_month', label: 'This Month' },
                  { id: 'last_month', label: 'Last Month' },
                  { id: 'this_year', label: 'This Year' },
                  { id: 'custom', label: 'Custom' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    datePreset === preset.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Custom Date Pickers */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-semibold text-slate-500">From:</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setDatePreset('custom');
                  }}
                  className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-semibold text-slate-500">To:</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setDatePreset('custom');
                  }}
                  className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              {(startDate || endDate) && (
                <button
                  type="button"
                  onClick={() => applyPreset('all')}
                  className="text-xs text-rose-600 hover:text-rose-800 font-semibold underline cursor-pointer ml-1"
                >
                  Reset
                </button>
              )}
            </div>

            {/* Item Details Expansion Toggle */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextState = !expandAllItems;
                  setExpandAllItems(nextState);
                  const resetMap: Record<string, boolean> = {};
                  filteredSales.forEach((s) => {
                    resetMap[s.id] = nextState;
                  });
                  setExpandedSaleIds(resetMap);
                }}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg font-semibold text-slate-700 flex items-center gap-1 cursor-pointer transition-colors"
                title="Toggle itemized line items on invoices"
              >
                <Package className="w-3.5 h-3.5 text-blue-600" />
                <span>{expandAllItems ? 'Collapse Items' : 'Expand All Items'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Paper Canvas (Printable & Screen) */}
        <div className="p-3 sm:p-6 bg-slate-100/90 flex justify-center max-h-[80vh] overflow-y-auto print:max-h-none print:p-0 print:overflow-visible print:bg-white">
          <div
            id="printable-statement"
            className={`bg-white shadow-md rounded-2xl p-6 sm:p-8 font-sans text-slate-800 print:shadow-none print:p-0 print:rounded-none ${
              paperFormat === 'compact' ? 'w-[720px] text-xs' : 'w-full max-w-4xl text-xs sm:text-sm'
            }`}
          >
            {/* Header / Shop Details */}
            <div className="border-b-2 border-slate-900 pb-5 mb-5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    {shopLogo ? (
                      <img
                        src={shopLogo}
                        alt="Logo"
                        className="w-10 h-10 object-contain rounded-lg border border-slate-200"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black text-sm">
                        QB
                      </div>
                    )}
                    <div>
                      {shopName && (
                        <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 uppercase">
                          {shopName}
                        </h1>
                      )}
                      {state.settings.tagline && (
                        <div className="text-[11px] text-slate-500 font-medium">
                          {state.settings.tagline}
                        </div>
                      )}
                    </div>
                  </div>

                  {shopAddress && (
                    <div className="text-xs text-slate-600 pt-1">
                      {shopAddress}
                    </div>
                  )}
                  {(shopPhone || shopCr || shopVatNumber) && (
                    <div className="text-xs text-slate-600 font-mono flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      {shopPhone && <span>Tel: {shopPhone}</span>}
                      {shopCr && <span>CR No: {shopCr}</span>}
                      {shopVatNumber && <span>VAT TRN: {shopVatNumber}</span>}
                    </div>
                  )}
                </div>

                <div className="text-left sm:text-right bg-slate-50 p-3 sm:p-3.5 rounded-xl border border-slate-200 shrink-0">
                  <div className="text-xs font-black text-blue-900 tracking-wider uppercase">
                    Customer Account Statement
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium">Certified Transaction Ledger</div>
                  <div className="mt-2 text-xs">
                    <span className="text-slate-500">Period: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {startDate && endDate
                        ? `${startDate} to ${endDate}`
                        : startDate
                        ? `From ${startDate}`
                        : endDate
                        ? `Up to ${endDate}`
                        : 'All Historical Records'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                    Statement Date: {new Date().toISOString().slice(0, 10)}
                  </div>
                </div>
              </div>
            </div>

            {/* Customer Information Block */}
            <div className="mb-5 bg-slate-50/80 rounded-xl p-4 border border-slate-200">
              <div className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                <span>Customer Profile &amp; Account Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 block text-[11px]">Customer Name</span>
                  <span className="font-bold text-slate-900 text-sm">{customer.name}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Phone Number</span>
                  <span className="font-mono font-bold text-slate-800">{customer.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">CPR / Identification</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {customer.cprNumber || 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Address</span>
                  <span className="font-medium text-slate-700">
                    {customer.address || 'N/A'}
                  </span>
                </div>
              </div>
            </div>

            {/* 4 Financial Summary KPI Cards (Strictly Verified Calculations) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              {/* Total Invoiced Sales */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-left">
                <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  Invoiced Purchases
                </div>
                <div className="text-base sm:text-lg font-black text-slate-900 font-mono mt-1">
                  {formatBHD(totalInvoicedSales)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {activeSales.length} active invoice(s)
                  {refundedSales.length > 0 && (
                    <span className="text-rose-600 ml-1">({refundedSales.length} refunded)</span>
                  )}
                </div>
              </div>

              {/* Total Paid on Invoices */}
              <div className="bg-emerald-50/80 p-3.5 rounded-xl border border-emerald-200 text-left">
                <div className="text-[10px] text-emerald-800 font-bold uppercase tracking-wider">
                  Total Sales Paid
                </div>
                <div className="text-base sm:text-lg font-black text-emerald-800 font-mono mt-1">
                  {formatBHD(totalSalesPaid)}
                </div>
                <div className="text-[10px] text-emerald-700 mt-0.5">
                  Direct: {formatBHD(totalDirectSalesPaid)}
                  {totalAdvanceApplied > 0 && <span> &bull; Adv: {formatBHD(totalAdvanceApplied)}</span>}
                </div>
              </div>

              {/* Available Advance Balance */}
              <div className="bg-blue-50/80 p-3.5 rounded-xl border border-blue-200 text-left">
                <div className="text-[10px] text-blue-800 font-bold uppercase tracking-wider">
                  Advance Balance
                </div>
                <div className="text-base sm:text-lg font-black text-blue-900 font-mono mt-1">
                  {formatBHD(currentAdvanceBalance)}
                </div>
                <div className="text-[10px] text-blue-600 mt-0.5">Available customer deposit</div>
              </div>

              {/* Outstanding Due Balance */}
              <div className="bg-rose-50/80 p-3.5 rounded-xl border border-rose-200 text-left">
                <div className="text-[10px] text-rose-800 font-bold uppercase tracking-wider">
                  Outstanding Due
                </div>
                <div className="text-base sm:text-lg font-black text-rose-900 font-mono mt-1">
                  {formatBHD(currentOutstandingDue)}
                </div>
                <div className="text-[10px] text-rose-600 mt-0.5">
                  {currentOutstandingDue > 0 ? 'Verified payable balance' : 'Fully Settled (Nil)'}
                </div>
              </div>
            </div>

            {/* Invoices with Itemized Line Items */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-blue-600" />
                  <span>Sales Invoices with Item Breakdown ({filteredSales.length})</span>
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  Items, Quantities &amp; Rates
                </span>
              </div>

              {filteredSales.length > 0 ? (
                <div className="space-y-3">
                  {filteredSales.map((sale) => {
                    const expanded = isSaleExpanded(sale.id);
                    const isRefunded = sale.status === 'refunded';
                    const isDue = sale.dueAmount > 0 && !isRefunded;
                    return (
                      <div
                        key={sale.id}
                        className={`border rounded-xl overflow-hidden bg-white shadow-2xs ${
                          isRefunded ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200'
                        }`}
                      >
                        {/* Invoice Summary Row */}
                        <div
                          onClick={() => toggleSaleExpand(sale.id)}
                          className={`p-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors border-b ${
                            isRefunded
                              ? 'bg-rose-50/60 border-rose-200 hover:bg-rose-100/50'
                              : 'bg-slate-50/80 border-slate-200 hover:bg-slate-100/80'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              className="text-slate-400 hover:text-slate-700 print:hidden"
                              title="Toggle Items"
                            >
                              {expanded ? (
                                <ChevronUp className="w-4 h-4 text-blue-600" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-500" />
                              )}
                            </button>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-blue-800 text-xs">
                                  {sale.invoiceNumber}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    isRefunded
                                      ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                      : isDue
                                      ? sale.paidAmount > 0
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-rose-100 text-rose-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {isRefunded
                                    ? 'Refunded / Returned'
                                    : isDue
                                    ? sale.paidAmount > 0
                                      ? 'Partial Due'
                                      : 'Unpaid Due'
                                    : 'Paid'}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                Date: {formatDateTime12h(sale.date || sale.createdAt)} &bull; Cashier:{' '}
                                {sale.cashierName || 'Staff'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 text-xs">
                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 block uppercase">
                                Invoice Total
                              </span>
                              <span
                                className={`font-mono font-bold ${
                                  isRefunded ? 'line-through text-slate-400' : 'text-slate-900'
                                }`}
                              >
                                {formatBHD(sale.grandTotal)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 block uppercase">Paid</span>
                              <span
                                className={`font-mono font-bold ${
                                  isRefunded ? 'text-slate-400' : 'text-emerald-700'
                                }`}
                              >
                                {formatBHD(sale.paidAmount)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 block uppercase">Due</span>
                              <span
                                className={`font-mono font-bold ${
                                  isDue ? 'text-rose-700' : 'text-slate-400'
                                }`}
                              >
                                {formatBHD(isRefunded ? 0 : sale.dueAmount)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Itemized Line Items */}
                        <div className={expanded ? 'block' : 'hidden print:block'}>
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-100/60 text-slate-600 font-semibold border-b border-slate-200 text-[10px] uppercase tracking-wider">
                                <th className="py-1.5 px-3 w-8">#</th>
                                <th className="py-1.5 px-3">Item Description / Product</th>
                                <th className="py-1.5 px-3 text-center w-16">Qty</th>
                                <th className="py-1.5 px-3 text-right w-24">Rate (BHD)</th>
                                <th className="py-1.5 px-3 text-right w-24">Total (BHD)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-slate-700 text-[11px]">
                              {sale.items && sale.items.length > 0 ? (
                                sale.items.map((it, idx) => (
                                  <tr key={idx} className="hover:bg-slate-50/50">
                                    <td className="py-1.5 px-3 text-slate-400 font-mono">{idx + 1}</td>
                                    <td className="py-1.5 px-3">
                                      <span className="font-semibold text-slate-800">
                                        {it.productName || 'Product'}
                                      </span>
                                      {it.imei && (
                                        <span className="text-[10px] text-blue-700 font-mono block">
                                          IMEI/SN: {it.imei}
                                        </span>
                                      )}
                                      {it.warranty && (
                                        <span className="text-[10px] text-slate-400 block">
                                          Warranty: {it.warranty}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1.5 px-3 text-center font-mono font-bold">
                                      {it.quantity}
                                    </td>
                                    <td className="py-1.5 px-3 text-right font-mono text-slate-700">
                                      {formatBHD(it.unitPrice || 0)}
                                    </td>
                                    <td className="py-1.5 px-3 text-right font-mono font-bold text-slate-900">
                                      {formatBHD(it.total || (it.quantity || 1) * (it.unitPrice || 0))}
                                    </td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={5} className="py-2 px-3 text-center text-slate-400 italic">
                                    No item records found for this invoice.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>

                          {/* Invoice Footer Breakdown */}
                          <div className="bg-slate-50/60 p-2.5 px-3 border-t border-slate-200 flex flex-wrap items-center justify-between text-[11px] text-slate-600">
                            <div className="flex items-center gap-3">
                              <span>
                                Payment Method:{' '}
                                <strong className="capitalize text-slate-800 font-medium">
                                  {sale.paymentMethod ? sale.paymentMethod.replace('_', ' ') : 'N/A'}
                                </strong>
                              </span>
                              {sale.advanceAmountUsed && sale.advanceAmountUsed > 0 && (
                                <span className="text-blue-700 font-semibold bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                                  Advance Applied: {formatBHD(sale.advanceAmountUsed)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-4 font-mono">
                              <span>Subtotal: {formatBHD(sale.subtotal)}</span>
                              {sale.discount > 0 && <span>Discount: -{formatBHD(sale.discount)}</span>}
                              {sale.taxAmount > 0 && <span>VAT (10%): +{formatBHD(sale.taxAmount)}</span>}
                              <span className="font-bold text-slate-900">
                                Grand Total: {formatBHD(sale.grandTotal)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-center text-slate-400 italic text-xs">
                  No sales invoices found for this customer within the selected period.
                </div>
              )}
            </div>

            {/* Direct Payment Receipts Log */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Payment Receipts &amp; Settlement Vouchers ({directPaymentReceipts.length})</span>
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  Cash &bull; BenefitPay &bull; Card Payouts
                </span>
              </div>

              {directPaymentReceipts.length > 0 ? (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[10px] uppercase">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Receipt / Voucher #</th>
                        <th className="py-2 px-3">Payment Method</th>
                        <th className="py-2 px-3">Notes / Reference</th>
                        <th className="py-2 px-3 text-right">Amount Received</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 text-[11px]">
                      {directPaymentReceipts.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {formatDateTime12h(p.date)}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-blue-800 whitespace-nowrap">
                            {p.voucherNo || `RCPT-${p.id.slice(-6).toUpperCase()}`}
                          </td>
                          <td className="py-2 px-3 capitalize font-semibold text-slate-700 whitespace-nowrap">
                            {p.paymentMethod ? p.paymentMethod.replace('_', ' ') : 'Cash/Bank'}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{p.notes || '-'}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-800 whitespace-nowrap">
                            +{formatBHD(p.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center text-slate-400 italic text-xs">
                  No separate settlement vouchers recorded in this period.
                </div>
              )}
            </div>

            {/* Refunds Section (Segregated cleanly if any exist) */}
            {refundedSales.length > 0 && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold text-xs uppercase tracking-wider text-rose-800 flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                    <span>Refunded &amp; Cancelled Transactions ({refundedSales.length})</span>
                  </h3>
                  <span className="text-[11px] text-rose-600 font-mono">
                    Excluded from Normal Sales Totals
                  </span>
                </div>

                <div className="border border-rose-200 rounded-xl overflow-hidden bg-rose-50/30">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-rose-100/60 text-rose-900 font-bold border-b border-rose-200 text-[10px] uppercase">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Invoice #</th>
                        <th className="py-2 px-3">Reason / Details</th>
                        <th className="py-2 px-3 text-right">Refunded Amount</th>
                        <th className="py-2 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rose-100 text-slate-700 text-[11px]">
                      {refundedSales.map((s) => (
                        <tr key={s.id} className="hover:bg-rose-50/50">
                          <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {formatDateTime12h(s.date || s.createdAt)}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-rose-800 whitespace-nowrap">
                            {s.invoiceNumber}
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            {s.items?.length || 0} item(s) returned to stock
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-rose-700 whitespace-nowrap">
                            -{formatBHD(s.grandTotal)}
                          </td>
                          <td className="py-2 px-3 text-center whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-200 text-rose-800">
                              Refunded
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Advance Adjustments (Deposits & Deductions) */}
            {filteredAdvances.length > 0 && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold text-xs uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5 text-blue-600" />
                    <span>Advance Deposit Adjustments ({filteredAdvances.length})</span>
                  </h3>
                  <span className="text-[11px] text-slate-400 font-mono">
                    Held Strictly Separate from Sales Payments
                  </span>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[10px] uppercase">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Reference / Slip #</th>
                        <th className="py-2 px-3">Action Type</th>
                        <th className="py-2 px-3">Applied Invoice / Remarks</th>
                        <th className="py-2 px-3 text-right">Adjustment Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 text-[11px]">
                      {filteredAdvances.map((adv) => (
                        <tr key={adv.id} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {formatDateTime12h(adv.date || adv.createdAt)}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-blue-800 whitespace-nowrap">
                            {adv.type === 'deposit'
                              ? `ADV-${adv.id.slice(-6).toUpperCase()}`
                              : adv.invoiceNumber || `ADV-${adv.id.slice(-6).toUpperCase()}`}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                adv.type === 'deposit'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : adv.type === 'deduction'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : adv.type === 'refund'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-purple-100 text-purple-800'
                              }`}
                            >
                              {adv.type === 'deposit'
                                ? 'Advance Deposit'
                                : adv.type === 'deduction'
                                ? 'Applied to Invoice'
                                : adv.type === 'refund'
                                ? 'Advance Refund'
                                : 'Audit Adjustment'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            {adv.invoiceNumber ? (
                              <span>
                                Applied to Invoice{' '}
                                <strong className="text-slate-800">{adv.invoiceNumber}</strong>
                              </span>
                            ) : (
                              adv.notes || '-'
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold whitespace-nowrap">
                            <span
                              className={
                                adv.type === 'deposit'
                                  ? 'text-emerald-700'
                                  : adv.type === 'refund'
                                  ? 'text-rose-700'
                                  : 'text-indigo-700'
                              }
                            >
                              {adv.type === 'deposit' ? '+' : '-'}
                              {formatBHD(adv.amount)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Reconciliation Summary Block (Strictly Balanced & Transparent) */}
            <div className="bg-slate-50 rounded-xl p-4 sm:p-5 border border-slate-200 mb-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-1.5 text-xs text-slate-700 flex-1">
                  <div className="font-bold text-slate-900 uppercase tracking-wider text-xs flex items-center gap-2">
                    <span>Reconciliation Summary &amp; Ledger Audit</span>
                    <span className="text-[10px] font-normal text-slate-500 bg-slate-200 px-2 py-0.5 rounded">
                      Exact Ledger Balance
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 font-mono text-[11px] pt-1">
                    <div>
                      (+) Invoiced Purchases: <strong>{formatBHD(totalInvoicedSales)}</strong>
                    </div>
                    <div>
                      (-) Direct Payments: <strong className="text-emerald-700">-{formatBHD(totalDirectSalesPaid)}</strong>
                    </div>
                    <div>
                      (-) Advance Applied: <strong className="text-blue-700">-{formatBHD(totalAdvanceApplied)}</strong>
                    </div>
                    <div>
                      (=) Period Net Due: <strong className="text-rose-700">{formatBHD(totalInvoiceDue)}</strong>
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-500 pt-1">
                    * Advance deposits ({formatBHD(advanceDepositsTotal)}) are kept strictly separate from sales payments. Refunded sales ({formatBHD(totalRefundedSalesAmount)}) are excluded from receivables.
                  </div>
                </div>

                <div className="bg-slate-900 text-white p-4 px-6 rounded-xl text-center sm:text-right shrink-0 shadow-xs">
                  <div className="text-[10px] uppercase tracking-wider text-amber-400 font-bold">
                    Actual Ledger Outstanding Due
                  </div>
                  <div className="text-xl sm:text-2xl font-black font-mono mt-1 text-white">
                    {formatBHD(currentOutstandingDue)}
                  </div>
                  <div className="text-[11px] text-emerald-400 font-mono mt-0.5">
                    Available Advance Balance: {formatBHD(currentAdvanceBalance)}
                  </div>
                </div>
              </div>
            </div>

            {/* Official Signatures & Stamp */}
            <div className="pt-6 border-t-2 border-slate-200 text-xs text-slate-500">
              <div className="grid grid-cols-2 gap-8 pt-4 pb-4">
                <div className="border-t border-slate-400 pt-2 text-left">
                  <div className="font-bold text-slate-800">PREPARED BY (Store Staff / Cashier):</div>
                  <div className="text-[11px] text-slate-600 mt-1">
                    Name: {activeUser} &bull; Date: {new Date().toISOString().slice(0, 10)}
                  </div>
                </div>
                <div className="border-t border-slate-400 pt-2 text-right">
                  <div className="font-bold text-slate-800">CUSTOMER ACKNOWLEDGEMENT &amp; SIGNATURE:</div>
                  <div className="text-[11px] text-slate-600 mt-1">
                    Customer: {customer.name} &bull; Date: ____________
                  </div>
                </div>
              </div>

              <div className="text-center text-[10px] text-slate-400 mt-4 border-t border-slate-100 pt-3">
                This document is a certified statement of customer account generated by QUICK BILL POS.
                {shopPhone ? ` For inquiries or clarifications, contact ${shopPhone}.` : ''}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
