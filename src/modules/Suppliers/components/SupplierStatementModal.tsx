import React, { useState, useMemo } from 'react';
import {
  Printer,
  X,
  Download,
  Calendar,
  Building2,
  FileText,
  CreditCard,
  DollarSign,
  Share2,
  ChevronDown,
  ChevronUp,
  Package,
  Layers,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Supplier, Purchase, PaymentTransaction } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';
import { downloadSupplierStatementPdf } from '../../../utils/statementPdfGenerator';
import {
  generateSupplierStatementImageBlob,
  copyImageBlobToClipboard,
  downloadImageBlob,
  sanitizePhoneForWhatsApp,
} from '../../../utils/statementImageGenerator';

interface SupplierStatementModalProps {
  supplier: Supplier;
  onClose: () => void;
}

type DatePreset = 'all' | 'this_month' | 'last_month' | 'this_year' | 'custom';

export const SupplierStatementModal: React.FC<SupplierStatementModalProps> = ({
  supplier,
  onClose,
}) => {
  const { state, storage } = useStorage();
  const [paperFormat, setPaperFormat] = useState<'a4' | 'compact'>('a4');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [expandedPoIds, setExpandedPoIds] = useState<Record<string, boolean>>({});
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
  const compLower = (supplier.companyName || supplier.name || '').trim().toLowerCase();

  // Current balance due to this supplier
  const currentOutstandingDue = Number(supplier.balanceDue ?? supplier.dueBalance ?? 0);

  // All Purchases linked to this supplier
  const allSupplierPurchases: Purchase[] = useMemo(() => {
    return state.purchases.filter(
      (p) =>
        p.supplierId === supplier.id ||
        (compLower && (p.supplierName || p.supplier || '').trim().toLowerCase() === compLower)
    );
  }, [state.purchases, supplier.id, compLower]);

  // All Payments made to this supplier
  const allSupplierPayments: PaymentTransaction[] = useMemo(() => {
    return state.payments.filter(
      (p) =>
        p.partyId === supplier.id ||
        (compLower && (p.partyName || '').trim().toLowerCase() === compLower)
    );
  }, [state.payments, supplier.id, compLower]);

  // Handle Preset Changes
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

  // Date Filtering Helper
  const isWithinDateRange = (dateStr?: string): boolean => {
    if (!dateStr) return true;
    const cleanDate = dateStr.slice(0, 10);
    if (startDate && cleanDate < startDate) return false;
    if (endDate && cleanDate > endDate) return false;
    return true;
  };

  // Filtered Purchases & Payments
  const filteredPurchases = useMemo(() => {
    return allSupplierPurchases.filter((p) => isWithinDateRange(p.date || p.createdAt));
  }, [allSupplierPurchases, startDate, endDate]);

  const filteredPayments = useMemo(() => {
    return allSupplierPayments.filter((p) => isWithinDateRange(p.date));
  }, [allSupplierPayments, startDate, endDate]);

  // Calculated Period Totals
  const periodPurchasesTotal = useMemo(() => {
    return filteredPurchases.reduce((acc, p) => acc + (p.grandTotal || 0), 0);
  }, [filteredPurchases]);

  const periodPaidOnBills = useMemo(() => {
    return filteredPurchases.reduce((acc, p) => acc + (p.paidAmount || 0), 0);
  }, [filteredPurchases]);

  const periodPaymentsTotal = useMemo(() => {
    return filteredPayments.reduce((acc, p) => acc + (p.amount || 0), 0);
  }, [filteredPayments]);

  const periodTotalPaidCombined = useMemo(() => {
    return periodPaidOnBills + periodPaymentsTotal;
  }, [periodPaidOnBills, periodPaymentsTotal]);

  const togglePoExpand = (poId: string) => {
    setExpandedPoIds((prev) => ({
      ...prev,
      [poId]: prev[poId] === undefined ? !expandAllItems : !prev[poId],
    }));
  };

  const isPoExpanded = (poId: string) => {
    if (expandedPoIds[poId] !== undefined) {
      return expandedPoIds[poId];
    }
    return expandAllItems;
  };

  // Download PDF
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

      await downloadSupplierStatementPdf({
        shopName,
        shopLocation: shopAddress,
        shopPhone,
        shopCr,
        shopVatNumber,
        logoUrl: shopLogo,
        supplier,
        fromDate: startDate || undefined,
        toDate: endDate || undefined,
        periodLabel,
        generatedByName: activeUser,
        purchases: filteredPurchases,
        payments: filteredPayments,
        totals: {
          totalPurchases: periodPurchasesTotal,
          totalPaid: periodTotalPaidCombined,
          outstandingDue: currentOutstandingDue,
        },
      });

      setStatusNotice('A4 Supplier Statement PDF downloaded successfully!');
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

      // 1. Generate High-DPI PNG Blob
      const blob = await generateSupplierStatementImageBlob({
        shopName,
        shopPhone,
        shopAddress,
        shopCr,
        shopVat: shopVatNumber,
        supplier,
        periodLabel,
        purchases: filteredPurchases,
        payments: filteredPayments,
        totals: {
          totalPurchases: periodPurchasesTotal,
          totalPaid: periodTotalPaidCombined,
          outstandingDue: currentOutstandingDue,
        },
      });

      // 2. Copy to clipboard
      const copied = await copyImageBlobToClipboard(blob);

      // 3. Download file backup
      const safeName = `Supplier_Statement_${(supplier.companyName || supplier.name || 'Vendor').replace(/[\s/\\:]+/g, '_')}_${new Date().toISOString().slice(0, 10)}.png`;
      downloadImageBlob(blob, safeName);

      // 4. Formatted message
      const cleanPhone = sanitizePhoneForWhatsApp(supplier.phone);
      const messageLines = [
        `*STATEMENT OF ACCOUNT (SUPPLIER LEDGER) — ${shopName}*`,
        `Vendor / Wholesaler: *${supplier.companyName || supplier.name}*`,
        `Contact Person: ${supplier.contactPerson || 'Vendor'} (${supplier.phone})`,
        `Period: ${periodLabel}`,
        `--------------------------------`,
        `*Total Invoiced Purchases:* ${formatBHD(periodPurchasesTotal)}`,
        `*Total Paid Receipts:* ${formatBHD(periodTotalPaidCombined)}`,
        `*Current Outstanding Balance Due:* *${formatBHD(currentOutstandingDue)}*`,
        `--------------------------------`,
        `Attached is the verified statement of account image with complete itemized purchase order history.`,
        `Thank you for your partnership and cooperation!`,
      ];
      const encodedMsg = encodeURIComponent(messageLines.join('\n'));

      // 5. Open WhatsApp
      const waUrl = cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${encodedMsg}`
        : `https://wa.me/?text=${encodedMsg}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      if (copied) {
        setStatusNotice(
          'Supplier statement image COPIED to clipboard and downloaded! WhatsApp chat opened. Press Ctrl+V (or attach the downloaded PNG) in WhatsApp.'
        );
      } else {
        setStatusNotice(
          'Supplier statement image downloaded! WhatsApp chat opened. Please attach the downloaded PNG in chat.'
        );
      }
      setTimeout(() => setStatusNotice(''), 7000);
    } catch (err) {
      console.error('Failed to generate image:', err);
      setStatusNotice('Error generating supplier statement image. Please try again.');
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
            <div className="w-9 h-9 rounded-xl bg-purple-600/30 border border-purple-400/30 flex items-center justify-center text-purple-300 shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-sm sm:text-base tracking-tight">
                  Supplier Account Statement
                </span>
                <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-[10px] font-bold uppercase tracking-wider border border-purple-400/30">
                  Vendor Ledger
                </span>
              </div>
              <div className="text-xs text-slate-400 font-medium">
                {supplier.companyName || supplier.name} &bull;{' '}
                <span className="font-mono">{supplier.phone}</span>
                {supplier.contactPerson && <span> &bull; Attn: {supplier.contactPerson}</span>}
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
              <span>{isSharingImage ? 'Preparing Image...' : 'WhatsApp PNG'}</span>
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
                  filteredPurchases.forEach((p) => {
                    resetMap[p.id] = nextState;
                  });
                  setExpandedPoIds(resetMap);
                }}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg font-semibold text-slate-700 flex items-center gap-1 cursor-pointer transition-colors"
                title="Toggle itemized line items on purchase bills"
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
            id="printable-supplier-statement"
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
                  <div className="text-xs font-black text-purple-900 tracking-wider uppercase">
                    Supplier Account Statement
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium">كشف حساب ومعاملات المورد</div>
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

            {/* Supplier Information Block */}
            <div className="mb-5 bg-slate-50/80 rounded-xl p-4 border border-slate-200">
              <div className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-purple-600" />
                <span>Supplier / Wholesaler Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 block text-[11px]">Vendor / Company</span>
                  <span className="font-bold text-slate-900 text-sm">
                    {supplier.companyName || supplier.name}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Contact Person &amp; Phone</span>
                  <div className="font-semibold text-slate-800">
                    {supplier.contactPerson || supplier.companyName}
                  </div>
                  <span className="font-mono text-slate-600 block text-[11px]">{supplier.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Commercial Reg (CR) / CPR</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {supplier.crNumber || supplier.cprNumber || 'N/A'}
                  </span>
                  {supplier.vatNumber && (
                    <span className="text-[10px] text-blue-700 block font-mono">
                      VAT: {supplier.vatNumber}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Office Address</span>
                  <span className="font-medium text-slate-700">
                    {supplier.address || 'N/A'}
                  </span>
                </div>
              </div>
            </div>

            {/* Financial Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-left">
                <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  Total Stock Purchases
                </div>
                <div className="text-base sm:text-lg font-black text-slate-900 font-mono mt-1">
                  {formatBHD(periodPurchasesTotal)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {filteredPurchases.length} purchase bill(s) in period
                </div>
              </div>

              <div className="bg-emerald-50/80 p-3.5 rounded-xl border border-emerald-200 text-left">
                <div className="text-[10px] text-emerald-800 font-bold uppercase tracking-wider">
                  Total Disbursed / Paid
                </div>
                <div className="text-base sm:text-lg font-black text-emerald-800 font-mono mt-1">
                  {formatBHD(periodTotalPaidCombined)}
                </div>
                <div className="text-[10px] text-emerald-600 mt-0.5">
                  Direct bill settlements &amp; vouchers
                </div>
              </div>

              <div className="bg-rose-50/80 p-3.5 rounded-xl border border-rose-200 text-left">
                <div className="text-[10px] text-rose-800 font-bold uppercase tracking-wider">
                  Outstanding Balance Due
                </div>
                <div className="text-base sm:text-lg font-black text-rose-900 font-mono mt-1">
                  {formatBHD(currentOutstandingDue)}
                </div>
                <div className="text-[10px] text-rose-600 mt-0.5">Payable balance to supplier</div>
              </div>
            </div>

            {/* Purchase Bills with Itemized Line Items */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-purple-600" />
                  <span>Purchase Bills with Item Breakdown ({filteredPurchases.length})</span>
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  Items, Quantities &amp; Purchase Rates
                </span>
              </div>

              {filteredPurchases.length > 0 ? (
                <div className="space-y-3">
                  {filteredPurchases.map((purchase) => {
                    const expanded = isPoExpanded(purchase.id);
                    const isDue = purchase.dueAmount > 0;
                    return (
                      <div
                        key={purchase.id}
                        className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs"
                      >
                        {/* PO Summary Header Row */}
                        <div
                          onClick={() => togglePoExpand(purchase.id)}
                          className="bg-slate-50/80 p-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-slate-100/80 transition-colors border-b border-slate-200"
                        >
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              className="text-slate-400 hover:text-slate-700 print:hidden"
                              title="Toggle Items"
                            >
                              {expanded ? (
                                <ChevronUp className="w-4 h-4 text-purple-600" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-500" />
                              )}
                            </button>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-purple-800 text-xs">
                                  {purchase.purchaseNumber}
                                </span>
                                {purchase.supplierInvoiceNo && (
                                  <span className="text-[11px] font-mono text-slate-600 bg-slate-200/80 px-1.5 py-0.5 rounded">
                                    Ref: {purchase.supplierInvoiceNo}
                                  </span>
                                )}
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    isDue
                                      ? purchase.paidAmount > 0
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-rose-100 text-rose-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {isDue
                                    ? purchase.paidAmount > 0
                                      ? 'Partial'
                                      : 'Unpaid Due'
                                    : 'Paid'}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                Date: {formatDateTime12h(purchase.date || purchase.createdAt)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 text-xs">
                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 block uppercase">
                                Bill Total
                              </span>
                              <span className="font-mono font-bold text-slate-900">
                                {formatBHD(purchase.grandTotal)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 block uppercase">Paid</span>
                              <span className="font-mono font-bold text-emerald-700">
                                {formatBHD(purchase.paidAmount)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 block uppercase">Due</span>
                              <span
                                className={`font-mono font-bold ${
                                  isDue ? 'text-rose-700' : 'text-slate-400'
                                }`}
                              >
                                {formatBHD(purchase.dueAmount)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Itemized Line Items (Visible when expanded or printing) */}
                        <div className={expanded ? 'block' : 'hidden print:block'}>
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-100/60 text-slate-600 font-semibold border-b border-slate-200 text-[10px] uppercase tracking-wider">
                                <th className="py-1.5 px-3 w-8">#</th>
                                <th className="py-1.5 px-3">Product / Stock Item</th>
                                <th className="py-1.5 px-3 text-center w-16">Qty</th>
                                <th className="py-1.5 px-3 text-right w-24">Cost Rate (BHD)</th>
                                <th className="py-1.5 px-3 text-right w-24">Total (BHD)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-slate-700 text-[11px]">
                              {purchase.items && purchase.items.length > 0 ? (
                                purchase.items.map((it, idx) => (
                                  <tr key={idx} className="hover:bg-slate-50/50">
                                    <td className="py-1.5 px-3 text-slate-400 font-mono">{idx + 1}</td>
                                    <td className="py-1.5 px-3">
                                      <span className="font-semibold text-slate-800">
                                        {it.productName || it.name || 'Stock Item'}
                                      </span>
                                      {it.model && (
                                        <span className="text-[10px] text-slate-500 font-mono block">
                                          Model: {it.model}
                                        </span>
                                      )}
                                      {it.imeis && it.imeis.length > 0 && (
                                        <span className="text-[10px] text-blue-700 font-mono block truncate max-w-md">
                                          IMEI: {it.imeis.join(', ')}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1.5 px-3 text-center font-mono font-bold">
                                      {it.quantity}
                                    </td>
                                    <td className="py-1.5 px-3 text-right font-mono text-slate-700">
                                      {formatBHD(it.costPrice || it.unitPrice || it.purchasePrice || 0)}
                                    </td>
                                    <td className="py-1.5 px-3 text-right font-mono font-bold text-slate-900">
                                      {formatBHD(
                                        it.total ||
                                          (it.quantity || 1) *
                                            (it.costPrice || it.unitPrice || it.purchasePrice || 0)
                                      )}
                                    </td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={5} className="py-2 px-3 text-center text-slate-400 italic">
                                    No item lines recorded for this purchase bill.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>

                          {/* PO Footer Breakdown */}
                          <div className="bg-slate-50/60 p-2.5 px-3 border-t border-slate-200 flex flex-wrap items-center justify-between text-[11px] text-slate-600">
                            <div>
                              <span>
                                Payment Method:{' '}
                                <strong className="capitalize text-slate-800 font-medium">
                                  {purchase.paymentMethod
                                    ? purchase.paymentMethod.replace('_', ' ')
                                    : 'N/A'}
                                </strong>
                              </span>
                              {purchase.notes && (
                                <span className="ml-3 text-slate-500">Note: {purchase.notes}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-4 font-mono">
                              <span>Subtotal: {formatBHD(purchase.subtotal)}</span>
                              {purchase.taxAmount > 0 && (
                                <span>VAT (10%): +{formatBHD(purchase.taxAmount)}</span>
                              )}
                              <span className="font-bold text-slate-900">
                                Grand Total: {formatBHD(purchase.grandTotal)}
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
                  No purchase bills found for this supplier within the selected period.
                </div>
              )}
            </div>

            {/* Supplier Disbursed Payments / Settlement Receipts */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Supplier Settlement Payments ({filteredPayments.length})</span>
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  Disbursed Bank &amp; Cash Vouchers
                </span>
              </div>

              {filteredPayments.length > 0 ? (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[10px] uppercase">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Payment Voucher #</th>
                        <th className="py-2 px-3">Payment Method</th>
                        <th className="py-2 px-3">Remarks / Particulars</th>
                        <th className="py-2 px-3 text-right">Amount Disbursed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 text-[11px]">
                      {filteredPayments.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {formatDateTime12h(p.date)}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-purple-800 whitespace-nowrap">
                            {p.voucherNo || `VCHR-${p.id.slice(-6).toUpperCase()}`}
                          </td>
                          <td className="py-2 px-3 capitalize font-semibold text-slate-700 whitespace-nowrap">
                            {p.paymentMethod ? p.paymentMethod.replace('_', ' ') : 'Bank Transfer'}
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
                  No separate supplier payment vouchers recorded in this period.
                </div>
              )}
            </div>

            {/* Reconciliation Summary Block */}
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 mb-6">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="space-y-1 text-xs text-slate-600">
                  <div className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                    Reconciliation Account Standing
                  </div>
                  <div className="flex items-center gap-4 font-mono text-[11px]">
                    <span>
                      (+) Total Invoiced Purchases: <strong>{formatBHD(periodPurchasesTotal)}</strong>
                    </span>
                    <span>
                      (-) Total Disbursed &amp; Paid:{' '}
                      <strong className="text-emerald-700">{formatBHD(periodTotalPaidCombined)}</strong>
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {supplier.shopId
                      ? `* Audited & verified under shopId: ${supplier.shopId}`
                      : '* Audited & verified ledger statement'}
                  </div>
                </div>

                <div className="bg-slate-900 text-white p-3 px-5 rounded-xl text-center sm:text-right shrink-0">
                  <div className="text-[10px] uppercase tracking-wider text-amber-400 font-bold">
                    Net Outstanding Vendor Due
                  </div>
                  <div className="text-lg sm:text-xl font-black font-mono mt-0.5 text-white">
                    {formatBHD(currentOutstandingDue)}
                  </div>
                  <div className="text-[10px] text-slate-400">Payable to {supplier.companyName || supplier.name}</div>
                </div>
              </div>
            </div>

            {/* Official Signatures & Stamp */}
            <div className="pt-6 border-t-2 border-slate-200 text-xs text-slate-500">
              <div className="grid grid-cols-2 gap-8 pt-4 pb-4">
                <div className="border-t border-slate-400 pt-2 text-left">
                  <div className="font-bold text-slate-800">PREPARED BY (Shop Accountant / Staff):</div>
                  <div className="text-[11px] text-slate-600 mt-1">
                    Name: {activeUser} &bull; Date: {new Date().toISOString().slice(0, 10)}
                  </div>
                </div>
                <div className="border-t border-slate-400 pt-2 text-right">
                  <div className="font-bold text-slate-800">SUPPLIER AUTHORIZATION &amp; STAMP:</div>
                  <div className="text-[11px] text-slate-600 mt-1">
                    Vendor: {supplier.companyName || supplier.name} &bull; Date: ____________
                  </div>
                </div>
              </div>

              <div className="text-center text-[10px] text-slate-400 mt-4 border-t border-slate-100 pt-3">
                This document is a certified supplier statement generated by QUICK BILL POS.
                For discrepancies or queries, contact {shopPhone}.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
