import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Printer,
  X,
  Download,
  Share2,
  FileText,
  AlertCircle,
  Check,
  Send,
  SlidersHorizontal,
  CheckSquare,
  Square,
  Eye,
  MessageCircle,
  Loader2,
} from 'lucide-react';
import { Sale, CreditNote } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD, getSaleRevenue, getSaleCost } from '../../../services/storage';
import { getCurrentTime12h } from '../../../utils/dateUtils';
import { executeInvoiceListQuickSend } from '../../../utils/whatsappInvoiceService';
import { emitWhatsAppToast } from '../../../utils/whatsappToast';
import {
  generateDetailedReportPdfBlob,
  triggerBlobDownload,
  DetailedPdfFieldKey,
  DetailedPdfFieldSelection,
  DETAILED_PDF_FIELD_DEFINITIONS,
  loadSavedDetailedPdfFields,
  saveDetailedPdfFields,
  createAllSelectedDetailedPdfFields,
  createAllClearedDetailedPdfFields,
  buildDetailedReportFileName,
  extractSavedInvoiceDateTime,
  resolveDetailedInvoiceCustomer,
  resolveDetailedInvoiceItemMetadata,
  resolveInvoiceStaffName,
} from '../../../utils/invoicePdfGenerator';

interface DetailedInvoiceReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  periodLabel: string;
  dateFilter: string;
  customStartDate?: string;
  customEndDate?: string;
  sales: Sale[];
  creditNotes?: CreditNote[];
}

export const DetailedInvoiceReportModal: React.FC<DetailedInvoiceReportModalProps> = ({
  isOpen,
  onClose,
  periodLabel,
  dateFilter,
  customStartDate,
  customEndDate,
  sales,
  creditNotes = [],
}) => {
  const { state, storage } = useStorage();
  const canViewProfitAndCost = storage.hasSpecialPermission('viewProfitAndCost');
  const shopSettings = storage.getShopSettings();

  // Persisted field selection (Requirement 6: Remember user's last selected fields for next PDF download)
  const [selectedFields, setSelectedFields] = useState<DetailedPdfFieldSelection>(() =>
    loadSavedDetailedPdfFields()
  );
  // Requirement 2: When user clicks "Download Detailed PDF", first open a selection popup
  const [activeView, setActiveView] = useState<'selection' | 'preview'>('selection');
  const [showPdfHint, setShowPdfHint] = useState<boolean>(false);
  const [shareSuccessNotice, setShareSuccessNotice] = useState<string | null>(null);
  const [validationWarning, setValidationWarning] = useState<string | null>(null);
  const [reportSearchQuery, setReportSearchQuery] = useState<string>('');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [quickSendModalOpen, setQuickSendModalOpen] = useState<boolean>(false);
  const [quickSendPhone, setQuickSendPhone] = useState<string>('');
  const [quickSendError, setQuickSendError] = useState<string>('');
  const [isQuickSending, setIsQuickSending] = useState<boolean>(false);

  const effectiveSelectedFields = useMemo<DetailedPdfFieldSelection>(() => {
    if (canViewProfitAndCost) return selectedFields;
    return {
      ...selectedFields,
      purchaseCostPrice: false,
      cogs: false,
      profit: false,
    };
  }, [selectedFields, canViewProfitAndCost]);

  // Reload saved fields and start on the selection popup whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setSelectedFields(loadSavedDetailedPdfFields());
    setActiveView('selection');
    setValidationWarning(null);
    document.body.classList.add('has-print-portal');
    return () => {
      document.body.classList.remove('has-print-portal');
    };
  }, [isOpen]);

  // Toggle a single field and persist immediately
  const handleToggleField = (key: DetailedPdfFieldKey) => {
    setValidationWarning(null);
    setSelectedFields((prev) => {
      const updated = { ...prev, [key]: !prev[key] };
      saveDetailedPdfFields(updated);
      return updated;
    });
  };

  // Select All (Requirement 5)
  const handleSelectAll = () => {
    setValidationWarning(null);
    const allSelected = createAllSelectedDetailedPdfFields();
    if (!canViewProfitAndCost) {
      allSelected.purchaseCostPrice = false;
      allSelected.cogs = false;
      allSelected.profit = false;
    }
    setSelectedFields(allSelected);
    saveDetailedPdfFields(allSelected);
  };

  // Clear All (Requirement 5)
  const handleClearAll = () => {
    const allCleared = createAllClearedDetailedPdfFields();
    setSelectedFields(allCleared);
    saveDetailedPdfFields(allCleared);
  };

  const isVatEnabled =
    shopSettings.vatEnabled !== false && shopSettings.enableVat !== false;

  const isFieldVisible = (key: DetailedPdfFieldKey) => {
    if (!isVatEnabled && key === 'vat') return false;
    if (!canViewProfitAndCost && (key === 'purchaseCostPrice' || key === 'cogs' || key === 'profit')) {
      return false;
    }
    return true;
  };

  const selectedCount = useMemo(() => {
    return DETAILED_PDF_FIELD_DEFINITIONS.filter(
      (def) => isFieldVisible(def.key) && effectiveSelectedFields[def.key]
    ).length;
  }, [effectiveSelectedFields, isVatEnabled, canViewProfitAndCost]);

  // Filtered sales inside modal if search query applied
  const filteredSales = useMemo(() => {
    if (!reportSearchQuery.trim()) return sales;
    const q = reportSearchQuery.toLowerCase().trim();
    return sales.filter(
      (s) =>
        (s.invoiceNumber && s.invoiceNumber.toLowerCase().includes(q)) ||
        (s.customerName && s.customerName.toLowerCase().includes(q)) ||
        (s.customerPhone && s.customerPhone.includes(q)) ||
        resolveInvoiceStaffName(s, state.salesmen).toLowerCase().includes(q) ||
        s.items?.some(
          (item) =>
            (item.productName && item.productName.toLowerCase().includes(q)) ||
            (item.sku && item.sku.toLowerCase().includes(q))
        )
    );
  }, [sales, reportSearchQuery, state.salesmen]);

  // Filtered credit notes inside modal if search query applied
  const filteredCreditNotes = useMemo(() => {
    const list = creditNotes || [];
    if (!reportSearchQuery.trim()) return list;
    const q = reportSearchQuery.toLowerCase().trim();
    return list.filter(
      (cn) =>
        (cn.creditNoteNumber && cn.creditNoteNumber.toLowerCase().includes(q)) ||
        (cn.customerName && cn.customerName.toLowerCase().includes(q)) ||
        (cn.customerPhone && cn.customerPhone.includes(q)) ||
        (cn.invoiceNumber && cn.invoiceNumber.toLowerCase().includes(q)) ||
        (cn.reason && cn.reason.toLowerCase().includes(q)) ||
        (cn.notes && cn.notes.toLowerCase().includes(q))
    );
  }, [creditNotes, reportSearchQuery]);

  // Financial Summary Metrics (Requirement 12: Total Invoices, Sales, Credit Notes, COGS, Gross Profit, Paid and Due)
  const summary = useMemo(() => {
    const validSales = filteredSales.filter((s) => s.status !== 'refunded');

    const totalInvoices = filteredSales.length;
    const grossSalesBeforeCredits = Number(
      validSales.reduce((sum, s) => sum + getSaleRevenue(s), 0).toFixed(3)
    );
    const creditNotesCount = filteredCreditNotes.length;
    const creditNotesAmount = Number(
      filteredCreditNotes.reduce((sum, cn) => sum + (Number(cn.amount) || 0), 0).toFixed(3)
    );
    const totalSales = Number(
      Math.max(0, grossSalesBeforeCredits - creditNotesAmount).toFixed(3)
    );
    const totalCOGS = validSales.reduce((sum, s) => sum + getSaleCost(s), 0);
    const grossProfit = Number((totalSales - totalCOGS).toFixed(3));
    const grossMargin = totalSales > 0 ? (grossProfit / totalSales) * 100 : 0;
    const totalPaid = validSales.reduce((sum, s) => sum + (s.paidAmount || 0), 0);
    const totalDue = validSales.reduce((sum, s) => sum + (s.dueAmount || 0), 0);
    const totalDiscount = validSales.reduce((sum, s) => sum + (s.discount || 0), 0);
    const totalVAT = validSales.reduce((sum, s) => sum + (s.taxAmount || 0), 0);

    const totalItemsCount = validSales.reduce((acc, s) => {
      return acc + (s.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    }, 0);

    return {
      totalInvoices,
      grossSalesBeforeCredits,
      creditNotesAmount,
      creditNotesCount,
      totalSales,
      totalCOGS,
      grossProfit,
      grossMargin,
      totalPaid,
      totalDue,
      totalDiscount,
      totalVAT,
      totalItemsCount,
    };
  }, [filteredSales, filteredCreditNotes]);

  // Target PDF File Name including selected date range (Requirement 16)
  const targetFileName = useMemo(() => {
    return buildDetailedReportFileName({
      dateFilter,
      customStartDate,
      customEndDate,
      sales: filteredSales,
    });
  }, [dateFilter, customStartDate, customEndDate, filteredSales]);

  // Check if any item-level table column is selected
  const hasAnyItemColumnSelected = useMemo(() => {
    return Boolean(
      effectiveSelectedFields.itemName ||
        effectiveSelectedFields.itemCodeSku ||
        effectiveSelectedFields.barcode ||
        effectiveSelectedFields.imei ||
        effectiveSelectedFields.description ||
        effectiveSelectedFields.returnRefundStatus ||
        effectiveSelectedFields.quantity ||
        effectiveSelectedFields.purchaseCostPrice ||
        effectiveSelectedFields.saleUnitPrice ||
        effectiveSelectedFields.discount ||
        effectiveSelectedFields.vat ||
        effectiveSelectedFields.lineTotal ||
        effectiveSelectedFields.cogs ||
        effectiveSelectedFields.profit
    );
  }, [effectiveSelectedFields]);

  // Early return ONLY after all hooks have been unconditionally called
  if (!isOpen) return null;

  // Metadata & Shop Information from saved Settings (Requirement 13)
  const storeName = shopSettings.shopName || shopSettings.storeName || '';
  const shopLogo = shopSettings.logoUrl || shopSettings.logo || '';
  const crNumber = shopSettings.crNumber || '';
  const vatNumber = isVatEnabled ? shopSettings.vatNumber || '' : '';
  const address = shopSettings.address || shopSettings.location || '';
  const phone = shopSettings.phone || '';
  const email = shopSettings.email || '';

  const now = new Date();
  const printTimestamp =
    now.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }) +
    ' ' +
    getCurrentTime12h();

  const reportDocNumber = `INV-REP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;

  // Print Handler
  const handlePrint = () => {
    if (selectedCount === 0) {
      setValidationWarning('Please select at least one invoice detail field before printing.');
      return;
    }
    window.print();
  };

  // Download PDF Handler (Generates real A4 multi-page PDF file with ONLY checked fields)
  const handleSavePdf = async () => {
    if (isGeneratingPdf) return;
    if (selectedCount === 0) {
      setValidationWarning('Please select at least one invoice detail field to include in the PDF.');
      return;
    }
    setValidationWarning(null);
    saveDetailedPdfFields(selectedFields);
    setIsGeneratingPdf(true);
    try {
      const pdfBlob = await generateDetailedReportPdfBlob({
        sales: filteredSales,
        creditNotes: filteredCreditNotes,
        periodLabel,
        settings: shopSettings,
        reportDocNumber,
        printTimestamp,
        summary,
        selectedFields: effectiveSelectedFields,
        customers: state.customers,
        products: state.products,
        salesmen: state.salesmen,
        imeiPhones: state.imeiPhones,
        payments: state.payments,
      });
      triggerBlobDownload(pdfBlob, targetFileName);
      setShareSuccessNotice(`Downloaded ${targetFileName} (${selectedCount} selected fields)`);
      setTimeout(() => setShareSuccessNotice(null), 4500);
    } catch (err) {
      console.error('Report PDF generation error:', err);
      setShowPdfHint(true);
      window.print();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Format summary text for sharing / clipboard
  const generateShareText = () => {
    return (
      `📄 ${storeName} - Detailed Sales Invoices Report\n` +
      `📅 Period: ${periodLabel}\n` +
      `🧾 Total Invoices: ${summary.totalInvoices}\n` +
      (summary.creditNotesAmount > 0
        ? `💵 Gross Invoices Total: ${formatBHD(summary.grossSalesBeforeCredits)}\n` +
          `➖ Credit Notes Deducted (${summary.creditNotesCount}): -${formatBHD(summary.creditNotesAmount)}\n`
        : '') +
      `💰 Net Invoice Total: ${formatBHD(summary.totalSales)}\n` +
      (canViewProfitAndCost
        ? `📦 Total COGS: ${formatBHD(summary.totalCOGS)}\n` +
          `📈 Gross Profit: ${formatBHD(summary.grossProfit)} (${summary.grossMargin.toFixed(1)}%)\n`
        : '') +
      `✅ Total Paid: ${formatBHD(summary.totalPaid)}\n` +
      `⏳ Total Due: ${formatBHD(summary.totalDue)}\n` +
      `🕒 Generated: ${printTimestamp}`
    );
  };

  // Share Handler
  const handleShare = async () => {
    if (selectedCount === 0) {
      setValidationWarning('Please select at least one field before sharing the PDF.');
      return;
    }
    const text = generateShareText();
    try {
      const pdfBlob = await generateDetailedReportPdfBlob({
        sales: filteredSales,
        creditNotes: filteredCreditNotes,
        periodLabel,
        settings: shopSettings,
        reportDocNumber,
        printTimestamp,
        summary,
        selectedFields,
        customers: state.customers,
        products: state.products,
        salesmen: state.salesmen,
        imeiPhones: state.imeiPhones,
        payments: state.payments,
      });
      const pdfFile = new File([pdfBlob], targetFileName, { type: 'application/pdf' });

      if (navigator.share) {
        if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
          await navigator.share({
            title: `${storeName} - Sales Invoices Report`,
            text,
            files: [pdfFile],
          });
          setShareSuccessNotice('Report PDF shared successfully!');
          setTimeout(() => setShareSuccessNotice(null), 3000);
          return;
        }
        await navigator.share({
          title: `${storeName} - Sales Invoices Report`,
          text,
        });
        setShareSuccessNotice('Report shared successfully!');
        setTimeout(() => setShareSuccessNotice(null), 3000);
        return;
      }

      triggerBlobDownload(pdfBlob, targetFileName);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    }
    setShareSuccessNotice(`Downloaded ${targetFileName} & copied summary to clipboard!`);
    setTimeout(() => {
      setShareSuccessNotice(null);
    }, 3500);
  };

  // Quick Sent button in Detailed Report header: ALWAYS opens fresh phone number prompt
  const handleOpenQuickSend = () => {
    if (selectedCount === 0) {
      setValidationWarning('Please select at least one field before sending the report.');
      return;
    }
    setQuickSendPhone('');
    setQuickSendError('');
    setQuickSendModalOpen(true);
  };

  const handleConfirmQuickSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isQuickSending) return;
    setQuickSendError('');
    setIsQuickSending(true);
    try {
      const resolvedShopId = state.activeShopId && state.activeShopId !== 'all' ? state.activeShopId : 'branch_1';
      const res = await executeInvoiceListQuickSend({
        overridePhone: quickSendPhone,
        periodLabel,
        dateFilter,
        customStartDate,
        customEndDate,
        sales: filteredSales,
        creditNotes: filteredCreditNotes,
        summary,
        selectedFields: effectiveSelectedFields,
        settings: shopSettings,
        customers: state.customers,
        products: state.products,
        salesmen: state.salesmen,
        imeiPhones: state.imeiPhones,
        payments: state.payments,
        shopId: resolvedShopId,
        canViewProfitAndCost,
      });
      if (res.status === 'sent') {
        emitWhatsAppToast('success', 'WhatsApp Sent Successfully');
        setShareSuccessNotice(`Report sent to ${quickSendPhone.trim()} successfully!`);
        setQuickSendModalOpen(false);
        setQuickSendPhone('');
        setTimeout(() => setShareSuccessNotice(null), 4500);
      } else {
        setQuickSendError(res.errorMessage || 'Failed to send report via WhatsApp.');
      }
    } catch (err: any) {
      setQuickSendError(err?.message || 'Failed to send report via WhatsApp.');
    } finally {
      setIsQuickSending(false);
    }
  };

  const invoiceCustomerFields = DETAILED_PDF_FIELD_DEFINITIONS.filter(
    (d) => d.group === 'invoice_customer'
  );
  const itemDetailFields = DETAILED_PDF_FIELD_DEFINITIONS.filter(
    (d) => d.group === 'item_details' && isFieldVisible(d.key)
  );
  const financialFields = DETAILED_PDF_FIELD_DEFINITIONS.filter(
    (d) => d.group === 'financials' && isFieldVisible(d.key)
  );

  return createPortal(
    <div className="print-portal-root">
      <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print:p-0 print:bg-white print:static print:inset-auto print:overflow-visible">
        {/* Container Modal */}
        <div className="bg-slate-100 rounded-3xl shadow-2xl border border-slate-300 w-full max-w-6xl max-h-[96vh] flex flex-col overflow-hidden print:border-none print:shadow-none print:max-w-none print:max-h-none print:w-full print:bg-white print:rounded-none print:overflow-visible">
          {/* Modal Controls Header - NO PRINT */}
          <div className="bg-white px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>Download Detailed Invoices PDF</span>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800">
                    {selectedCount} of {DETAILED_PDF_FIELD_DEFINITIONS.length} Fields Selected
                  </span>
                </h2>
                <p className="text-xs text-slate-500">
                  Period: <strong className="text-slate-800">{periodLabel}</strong> •{' '}
                  {summary.totalInvoices} Invoice(s) • File:{' '}
                  <span className="font-mono text-blue-700 font-semibold">{targetFileName}</span>
                </p>
              </div>
            </div>

            {/* View Switcher & Action Buttons */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setActiveView('selection')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeView === 'selection'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Select PDF Fields</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('preview')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeView === 'preview'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>A4 Report Preview</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleSavePdf}
                disabled={isGeneratingPdf}
                className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                title={`Download ${targetFileName}`}
              >
                <Download className="w-4 h-4" />
                <span>{isGeneratingPdf ? 'Generating PDF...' : 'Download Detailed PDF'}</span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                title="Send directly to A4 printer"
              >
                <Printer className="w-4 h-4" />
                <span>Print A4</span>
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                title="Share report PDF & summary"
              >
                <Share2 className="w-4 h-4 text-slate-600" />
                <span>Share</span>
              </button>

              <button
                type="button"
                onClick={handleOpenQuickSend}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors shadow-xs cursor-pointer"
                title="Quick Sent Invoice Report via WhatsApp (prompts for phone number)"
              >
                <MessageCircle className="w-3.5 h-3.5 fill-current" />
                <span>Quick Sent</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer ml-1"
                title="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Validation Warning Banner - NO PRINT */}
          {validationWarning && (
            <div className="bg-amber-600 text-white px-6 py-2 text-xs flex items-center justify-between gap-2 animate-in fade-in print:hidden">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{validationWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => setValidationWarning(null)}
                className="text-amber-100 hover:text-white text-xs font-bold"
              >
                ✕
              </button>
            </div>
          )}

          {/* Share / Download Toast Banner - NO PRINT */}
          {shareSuccessNotice && (
            <div className="bg-emerald-600 text-white px-6 py-2 text-xs flex items-center justify-between gap-2 animate-in fade-in print:hidden">
              <div className="flex items-center gap-2 font-semibold">
                <Check className="w-4 h-4" />
                <span>{shareSuccessNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setShareSuccessNotice(null)}
                className="text-emerald-200 hover:text-white text-xs font-bold"
              >
                ✕
              </button>
            </div>
          )}

          {/* PDF Hint Banner - NO PRINT */}
          {showPdfHint && (
            <div className="bg-blue-600 text-white px-6 py-2.5 text-xs flex items-center justify-between gap-3 animate-in fade-in duration-150 print:hidden">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-blue-200 shrink-0" />
                <span>
                  <strong>Tip for Saving as PDF:</strong> In the browser print dialog, choose
                  Destination &ldquo;<strong>Save as PDF</strong>&rdquo;, Paper size &ldquo;
                  <strong>A4</strong>&rdquo;, and check &ldquo;
                  <strong>Background graphics</strong>&rdquo;.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowPdfHint(false)}
                className="text-blue-200 hover:text-white text-xs underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* =========================================================================
              STEP 1: FIELD SELECTION POPUP PANEL (Requirements 2, 3, 4, 5, 6)
              Shown first when user clicks "Download Detailed PDF"
              ========================================================================= */}
          {activeView === 'selection' && (
            <div className="overflow-y-auto p-5 sm:p-6 bg-slate-50 space-y-5 print:hidden">
              {/* Top Period Summary Strip */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                      Selected Period Summary ({periodLabel})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Only invoices within the active date range are included in this report.
                    </p>
                  </div>
                  <span className="text-[11px] font-mono bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-lg font-bold">
                    File: {targetFileName}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Total Invoices
                    </div>
                    <div className="text-sm font-black font-mono text-slate-900 mt-0.5">
                      {summary.totalInvoices}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200">
                    <div className="text-[10px] font-bold uppercase text-blue-700">
                      {summary.creditNotesAmount > 0 ? 'Net Sales' : 'Total Sales'}
                    </div>
                    <div className="text-sm font-black font-mono text-blue-900 mt-0.5">
                      {formatBHD(summary.totalSales)}
                    </div>
                    {summary.creditNotesAmount > 0 && (
                      <div className="text-[9.5px] font-mono text-rose-700 font-semibold mt-0.5">
                        Gross {formatBHD(summary.grossSalesBeforeCredits)} • CN -{formatBHD(summary.creditNotesAmount)}
                      </div>
                    )}
                  </div>
                  {canViewProfitAndCost && (
                    <>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-bold uppercase text-slate-500">Total COGS</div>
                        <div className="text-sm font-black font-mono text-slate-800 mt-0.5">
                          {formatBHD(summary.totalCOGS)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                        <div className="text-[10px] font-bold uppercase text-emerald-800">
                          Gross Profit
                        </div>
                        <div className="text-sm font-black font-mono text-emerald-900 mt-0.5">
                          {formatBHD(summary.grossProfit)}
                        </div>
                      </div>
                    </>
                  )}
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Total Paid</div>
                    <div className="text-sm font-black font-mono text-emerald-700 mt-0.5">
                      {formatBHD(summary.totalPaid)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
                    <div className="text-[10px] font-bold uppercase text-amber-800">Total Due</div>
                    <div className="text-sm font-black font-mono text-amber-900 mt-0.5">
                      {formatBHD(summary.totalDue)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Field Checkboxes Selection Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                      <span>Choose Invoice Details to Appear in the PDF</span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Only checked fields will appear in the generated A4 PDF. Your selection is
                      automatically remembered for your next download.
                    </p>
                  </div>

                  {/* Requirement 5: Select All and Clear All */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>Select All</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Clear All</span>
                    </button>
                  </div>
                </div>

                {/* Group 1: Invoice & Customer Information */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    1. Invoice &amp; Customer Information
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                    {invoiceCustomerFields.map((field) => {
                      const isChecked = Boolean(selectedFields[field.key]);
                      return (
                        <label
                          key={field.key}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer select-none ${
                            isChecked
                              ? 'bg-blue-50/70 border-blue-300 text-blue-950 shadow-2xs'
                              : 'bg-slate-50/60 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleField(field.key)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                          <span className="truncate">{field.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Group 2: Line Item & Product Details */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    2. Line Item &amp; Product Details
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                    {itemDetailFields.map((field) => {
                      const isChecked = Boolean(selectedFields[field.key]);
                      return (
                        <label
                          key={field.key}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer select-none ${
                            isChecked
                              ? 'bg-blue-50/70 border-blue-300 text-blue-950 shadow-2xs'
                              : 'bg-slate-50/60 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleField(field.key)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                          <span className="truncate">{field.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Group 3: Financials, Payment & Profitability */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    3. Financials, Payment &amp; Profitability
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                    {financialFields.map((field) => {
                      const isChecked = Boolean(selectedFields[field.key]);
                      return (
                        <label
                          key={field.key}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer select-none ${
                            isChecked
                              ? 'bg-blue-50/70 border-blue-300 text-blue-950 shadow-2xs'
                              : 'bg-slate-50/60 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleField(field.key)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                          <span className="truncate">{field.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Popup Footer CTA Bar */}
                <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-500">
                    <strong>{selectedCount}</strong> of{' '}
                    <strong>{DETAILED_PDF_FIELD_DEFINITIONS.length}</strong> fields selected •
                    Saved automatically for future downloads
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveView('preview')}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Eye className="w-4 h-4 text-blue-600" />
                      <span>Preview A4 Report</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSavePdf}
                      disabled={isGeneratingPdf}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-black flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {isGeneratingPdf
                          ? 'Generating A4 PDF...'
                          : `Download Detailed PDF (${targetFileName})`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Search Bar & Period Filter Info in Preview Mode - NO PRINT */}
          {activeView === 'preview' && (
            <div className="bg-slate-50 px-5 sm:px-6 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs print:hidden">
              <div className="flex items-center gap-2 flex-1 max-w-md">
                <span className="text-slate-400 font-bold uppercase text-[10px] shrink-0">
                  Filter Report:
                </span>
                <input
                  type="text"
                  value={reportSearchQuery}
                  onChange={(e) => setReportSearchQuery(e.target.value)}
                  placeholder="Filter by invoice #, customer name, phone, or item..."
                  className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:outline-blue-500"
                />
                {reportSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setReportSearchQuery('')}
                    className="text-slate-400 hover:text-slate-600 font-bold"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 text-slate-600 text-xs font-mono">
                <button
                  type="button"
                  onClick={() => setActiveView('selection')}
                  className="text-blue-700 hover:text-blue-900 font-sans font-bold underline cursor-pointer"
                >
                  Change Selected Fields ({selectedCount}/{DETAILED_PDF_FIELD_DEFINITIONS.length})
                </button>
                <span>•</span>
                <span>
                  Total Revenue:{' '}
                  <strong className="text-blue-700">{formatBHD(summary.totalSales)}</strong>
                </span>
                {canViewProfitAndCost && (
                  <>
                    <span>•</span>
                    <span>
                      Gross Profit:{' '}
                      <strong className="text-emerald-700">{formatBHD(summary.grossProfit)}</strong>
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* =========================================================================
              PRINTABLE A4 DOCUMENT CANVAS
              Uses id="printable-invoice-report" with automatic page breaks and repeat table headers.
              Hidden on screen while in 'selection' view, but always visible when printing or in 'preview' view.
              ========================================================================= */}
          <div
            className={`${
              activeView === 'preview' ? 'flex' : 'hidden print:block'
            } overflow-y-auto p-4 sm:p-8 justify-center bg-slate-200/80 print:p-0 print:bg-white print:overflow-visible`}
          >
            <div
              id="printable-invoice-report"
              className="bg-white text-slate-900 w-full max-w-[210mm] min-h-[297mm] p-6 sm:p-8 shadow-lg border border-slate-300 print:shadow-none print:border-none print:p-0 print:m-0 print:w-full print:max-w-none print:min-h-0 text-xs"
              style={{ fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif" }}
            >
              {/* Inline Print Styles for strict A4 pagination and header repetition */}
              <style
                dangerouslySetInnerHTML={{
                  __html: `
                  @page {
                    size: A4 portrait;
                    margin: 8mm 6mm;
                  }
                  @media print {
                    body, html {
                      margin: 0 !important;
                      padding: 0 !important;
                      background: #ffffff !important;
                    }
                    #printable-invoice-report {
                      width: 100% !important;
                      max-width: none !important;
                      min-height: 0 !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      box-shadow: none !important;
                      border: none !important;
                    }
                    .invoice-block {
                      page-break-inside: auto !important;
                      break-inside: auto !important;
                    }
                    table {
                      page-break-inside: auto !important;
                      width: 100% !important;
                    }
                    thead {
                      display: table-header-group !important;
                    }
                    tfoot {
                      display: table-footer-group !important;
                    }
                    tr {
                      page-break-inside: avoid !important;
                      break-inside: avoid !important;
                    }
                  }
                `,
                }}
              />

              {/* ===================================================================
                  1. SHOP HEADER & REPORT METADATA (Requirement 13)
                  =================================================================== */}
              <div className="border-b-2 border-slate-900 pb-4 mb-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-3">
                      {shopLogo ? (
                        <img
                          src={shopLogo}
                          alt={storeName}
                          className="h-12 w-auto max-w-[140px] object-contain rounded p-0.5 border border-slate-200 shrink-0"
                        />
                      ) : (
                        <span className="w-3 h-8 bg-blue-600 rounded-xs inline-block shrink-0"></span>
                      )}
                      <div className="min-w-0">
                        <h1 className="text-xl font-black tracking-tight text-slate-900 uppercase break-words [overflow-wrap:anywhere]">
                          {storeName}
                        </h1>
                        <p className="text-[11px] text-slate-600 font-semibold break-words">
                          Retail POS Sales &amp; Invoices Accounting Ledger
                        </p>
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1.5 max-w-md leading-relaxed break-words [overflow-wrap:anywhere]">
                      {address} {phone && `• Tel: ${phone}`} {email && `• Email: ${email}`}
                    </p>
                    <div className="flex items-center gap-3 mt-1 text-[10px] font-mono text-slate-600 flex-wrap">
                      <span>
                        CR: <strong>{crNumber}</strong>
                      </span>
                      {isVatEnabled && vatNumber && (
                        <>
                          <span>•</span>
                          <span>
                            VAT ID: <strong>{vatNumber}</strong>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <div className="inline-block bg-slate-900 text-white font-extrabold px-3 py-1 rounded text-xs uppercase tracking-wider mb-1">
                      Sales Invoices Report
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 space-y-0.5">
                      <div>
                        Doc Ref: <strong className="text-slate-800">{reportDocNumber}</strong>
                      </div>
                      <div>
                        Generated: <strong className="text-slate-800">{printTimestamp}</strong>
                      </div>
                      <div>
                        Period: <strong className="text-blue-700 font-bold">{periodLabel}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* ===================================================================
                  2. EXECUTIVE FINANCIAL SUMMARY BOX (Requirement 12)
                  =================================================================== */}
              <div className="mb-5 bg-slate-50 border border-slate-300 rounded-xl p-3.5 print:border-slate-400">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-2 flex items-center justify-between border-b border-slate-200 pb-1.5">
                  <span>Executive Summary • Period: {periodLabel}</span>
                  <span>
                    {canViewProfitAndCost
                      ? 'Accounting Base: Sales − COGS = Gross Profit'
                      : 'Sales & Payment Summary'}
                  </span>
                </div>

                <div className={`grid grid-cols-2 ${canViewProfitAndCost ? 'sm:grid-cols-6' : 'sm:grid-cols-4'} gap-2.5`}>
                  {/* 1. Total Invoices */}
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 text-center">
                    <div className="text-[9.5px] uppercase font-bold text-slate-400">
                      Total Invoices
                    </div>
                    <div className="text-base font-black font-mono text-slate-900 mt-0.5">
                      {summary.totalInvoices}
                    </div>
                    <div className="text-[8.5px] text-slate-400">
                      {summary.totalItemsCount} total items
                    </div>
                  </div>

                  {/* 2. Total / Net Sales */}
                  <div className="p-2.5 bg-blue-50/60 rounded-lg border border-blue-200 text-center">
                    <div className="text-[9.5px] uppercase font-bold text-blue-700">
                      {summary.creditNotesAmount > 0 ? 'Net Sales' : 'Total Sales'}
                    </div>
                    <div className="text-base font-black font-mono text-blue-900 mt-0.5">
                      {formatBHD(summary.totalSales)}
                    </div>
                    <div className={`text-[8.5px] ${summary.creditNotesAmount > 0 ? 'text-rose-700 font-semibold' : 'text-blue-600'}`}>
                      {summary.creditNotesAmount > 0
                        ? `Gross ${formatBHD(summary.grossSalesBeforeCredits)} • CN -${formatBHD(summary.creditNotesAmount)}`
                        : 'Total revenue'}
                    </div>
                  </div>

                  {canViewProfitAndCost && (
                    <>
                      {/* 3. Total COGS */}
                      <div className="p-2.5 bg-white rounded-lg border border-slate-200 text-center">
                        <div className="text-[9.5px] uppercase font-bold text-slate-500">Total COGS</div>
                        <div className="text-base font-black font-mono text-slate-800 mt-0.5">
                          {formatBHD(summary.totalCOGS)}
                        </div>
                        <div className="text-[8.5px] text-slate-400">Cost of goods sold</div>
                      </div>

                      {/* 4. Gross Profit */}
                      <div className="p-2.5 bg-emerald-50/60 rounded-lg border border-emerald-200 text-center">
                        <div className="text-[9.5px] uppercase font-bold text-emerald-800">
                          Gross Profit
                        </div>
                        <div className="text-base font-black font-mono text-emerald-900 mt-0.5">
                          {formatBHD(summary.grossProfit)}
                        </div>
                        <div className="text-[8.5px] text-emerald-700 font-semibold">
                          {summary.grossMargin.toFixed(1)}% margin
                        </div>
                      </div>
                    </>
                  )}

                  {/* 5. Total Paid */}
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 text-center">
                    <div className="text-[9.5px] uppercase font-bold text-slate-500">Total Paid</div>
                    <div className="text-base font-black font-mono text-emerald-700 mt-0.5">
                      {formatBHD(summary.totalPaid)}
                    </div>
                    <div className="text-[8.5px] text-slate-400">Collected</div>
                  </div>

                  {/* 6. Total Due */}
                  <div className="p-2.5 bg-amber-50/60 rounded-lg border border-amber-200 text-center">
                    <div className="text-[9.5px] uppercase font-bold text-amber-800">Total Due</div>
                    <div className="text-base font-black font-mono text-amber-900 mt-0.5">
                      {formatBHD(summary.totalDue)}
                    </div>
                    <div className="text-[8.5px] text-amber-700 font-semibold">Outstanding</div>
                  </div>
                </div>
              </div>

              {/* ===================================================================
                  3. DETAILED INVOICES & MULTI-ITEM BREAKDOWN (Requirements 7, 9, 10, 11)
                  Strictly renders ONLY the checked fields
                  =================================================================== */}
              <div className="space-y-4">
                <div className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1 flex items-center justify-between">
                  <span>Detailed Invoices Ledger ({filteredSales.length} Invoices)</span>
                  <span className="text-[10px] font-mono text-slate-500 font-normal">
                    All monetary values in Bahraini Dinar (BHD)
                  </span>
                </div>

                {filteredSales.length === 0 ? (
                  <div className="py-8 text-center text-slate-400 italic">
                    No invoices recorded in this period.
                  </div>
                ) : (
                  filteredSales.map((sale, saleIndex) => {
                    const saleCost = getSaleCost(sale);
                    const saleProfit = sale.grandTotal - saleCost;
                    const { dateStr, timeStr } = extractSavedInvoiceDateTime(sale);
                    const cust = resolveDetailedInvoiceCustomer(sale, state.customers);
                    const hasFooterFields = Boolean(
                      effectiveSelectedFields.discount ||
                        effectiveSelectedFields.vat ||
                        effectiveSelectedFields.cogs ||
                        effectiveSelectedFields.profit ||
                        effectiveSelectedFields.invoiceTotal ||
                        effectiveSelectedFields.paid ||
                        effectiveSelectedFields.due
                    );

                    return (
                      <div
                        key={sale.id}
                        className="invoice-block border border-slate-300 rounded-lg overflow-hidden bg-white print:border-slate-400 print:mb-3"
                      >
                        {/* Invoice Meta Top Bar (Only checked header fields) */}
                        <div className="bg-slate-100/90 px-3 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-mono font-black text-xs text-blue-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                              #{saleIndex + 1}
                              {selectedFields.invoiceNumber ? ` • ${sale.invoiceNumber}` : ''}
                            </span>
                            {sale.invoiceType === 'repair' && (
                              <span className="font-mono font-bold text-[10px] text-purple-900 bg-purple-100 px-2 py-0.5 rounded border border-purple-300 uppercase">
                                REPAIR{sale.repairTicketNumber ? ` • ${sale.repairTicketNumber}` : ''}
                              </span>
                            )}
                            {selectedFields.date && (
                              <span className="text-slate-700 font-mono">
                                <strong>Date:</strong> {dateStr}
                                {sale.paymentMethod === 'card' && sale.settlementDate && (
                                  <span className="ml-1 text-[9px] text-indigo-700 font-bold bg-indigo-50 px-1 py-0.2 rounded border border-indigo-200">
                                    Settled: {sale.settlementDate}
                                  </span>
                                )}
                              </span>
                            )}
                            {selectedFields.time && (
                              <span className="text-slate-700 font-mono">
                                <strong>Time:</strong> {timeStr}
                              </span>
                            )}
                            {selectedFields.customerName && (
                              <span className="font-bold text-slate-800">
                                <strong>Customer:</strong> {cust.name}
                              </span>
                            )}
                            {selectedFields.customerPhone && (
                              <span className="font-mono text-slate-600">
                                <strong>Phone:</strong> {cust.phone}
                              </span>
                            )}
                            {selectedFields.customerAddress && (
                              <span className="text-slate-600">
                                <strong>Address:</strong> {cust.address}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {selectedFields.salesman && (
                              <span className="bg-violet-50 text-violet-800 border border-violet-200 px-2 py-0.5 rounded font-medium">
                                Staff / Salesman: {resolveInvoiceStaffName(sale, state.salesmen)}
                              </span>
                            )}
                            {selectedFields.paymentMethod && (
                              <span className="uppercase bg-white text-slate-700 border border-slate-200 px-2 py-0.5 rounded font-mono font-semibold">
                                Pay: {(sale.paymentMethod || 'cash').replace(/_/g, ' ')}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Items Sub-Table (Only rendered if at least one item-level field is checked) */}
                        {hasAnyItemColumnSelected && (
                          <div className="overflow-x-auto print:overflow-visible">
                            <table className="w-full text-left border-collapse text-[9.5px]">
                              <thead>
                                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[8.5px]">
                                  <th className="py-1.5 px-2 w-6 text-center">#</th>
                                  {selectedFields.itemName && (
                                    <th className="py-1.5 px-2">Item Name</th>
                                  )}
                                  {selectedFields.itemCodeSku && (
                                    <th className="py-1.5 px-2">Code/SKU</th>
                                  )}
                                  {selectedFields.barcode && (
                                    <th className="py-1.5 px-2">Barcode</th>
                                  )}
                                  {selectedFields.imei && <th className="py-1.5 px-2">IMEI</th>}
                                  {selectedFields.description && (
                                    <th className="py-1.5 px-2">Description</th>
                                  )}
                                  {selectedFields.returnRefundStatus && (
                                    <th className="py-1.5 px-2 text-center text-rose-700">
                                      Return / Refund
                                    </th>
                                  )}
                                  {selectedFields.quantity && (
                                    <th className="py-1.5 px-2 text-center">Qty</th>
                                  )}
                                  {effectiveSelectedFields.purchaseCostPrice && (
                                    <th className="py-1.5 px-2 text-right">Cost Price</th>
                                  )}
                                  {effectiveSelectedFields.saleUnitPrice && (
                                    <th className="py-1.5 px-2 text-right">Unit Price</th>
                                  )}
                                  {effectiveSelectedFields.discount && (
                                    <th className="py-1.5 px-2 text-right">Discount</th>
                                  )}
                                  {effectiveSelectedFields.vat && (
                                    <th className="py-1.5 px-2 text-right">VAT</th>
                                  )}
                                  {effectiveSelectedFields.lineTotal && (
                                    <th className="py-1.5 px-2 text-right font-black">
                                      Line Total
                                    </th>
                                  )}
                                  {effectiveSelectedFields.cogs && (
                                    <th className="py-1.5 px-2 text-right text-slate-500">COGS</th>
                                  )}
                                  {effectiveSelectedFields.profit && (
                                    <th className="py-1.5 px-2 text-right font-bold text-emerald-800">
                                      Profit
                                    </th>
                                  )}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {sale.items && sale.items.length > 0 ? (
                                  sale.items.map((item, itemIdx) => {
                                    const meta = resolveDetailedInvoiceItemMetadata(
                                      item,
                                      sale,
                                      state.products,
                                      state.imeiPhones,
                                      state.payments
                                    );

                                    return (
                                      <tr key={itemIdx} className="hover:bg-slate-50/50">
                                        <td className="py-1.5 px-2 text-center text-slate-400 font-mono">
                                          {itemIdx + 1}
                                        </td>
                                        {selectedFields.itemName && (
                                          <td className="py-1.5 px-2 font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                                            {meta.itemName}
                                          </td>
                                        )}
                                        {selectedFields.itemCodeSku && (
                                          <td className="py-1.5 px-2 font-mono text-slate-600 break-words [overflow-wrap:anywhere]">
                                            {meta.sku}
                                          </td>
                                        )}
                                        {selectedFields.barcode && (
                                          <td className="py-1.5 px-2 font-mono text-slate-600 break-words [overflow-wrap:anywhere]">
                                            {meta.barcode}
                                          </td>
                                        )}
                                        {selectedFields.imei && (
                                          <td className="py-1.5 px-2 font-mono text-slate-600 break-words [overflow-wrap:anywhere]">
                                            {meta.imei}
                                          </td>
                                        )}
                                        {selectedFields.description && (
                                          <td className="py-1.5 px-2 text-slate-600 break-words [overflow-wrap:anywhere]">
                                            {meta.description}
                                          </td>
                                        )}
                                        {selectedFields.returnRefundStatus && (
                                          <td className="py-1.5 px-2 text-center whitespace-nowrap">
                                            {meta.returnRefundStatus === 'RETURNED' ? (
                                              <span className="font-bold text-rose-600">
                                                RETURNED
                                              </span>
                                            ) : meta.returnRefundStatus === 'REFUNDED' ? (
                                              <span className="font-bold text-rose-600">
                                                REFUNDED{meta.refundDate ? ` (${meta.refundDate})` : ''}
                                              </span>
                                            ) : (
                                              <span className="text-slate-300 font-mono text-[9px]">—</span>
                                            )}
                                          </td>
                                        )}
                                        {selectedFields.quantity && (
                                          <td className="py-1.5 px-2 text-center font-mono font-bold text-slate-800 whitespace-nowrap">
                                            {meta.quantity}
                                          </td>
                                        )}
                                        {effectiveSelectedFields.purchaseCostPrice && (
                                          <td className="py-1.5 px-2 text-right font-mono text-slate-600 whitespace-nowrap">
                                            {formatBHD(meta.unitCost)}
                                          </td>
                                        )}
                                        {effectiveSelectedFields.saleUnitPrice && (
                                          <td className="py-1.5 px-2 text-right font-mono text-slate-700 whitespace-nowrap">
                                            {formatBHD(meta.unitPrice)}
                                          </td>
                                        )}
                                        {effectiveSelectedFields.discount && (
                                          <td className="py-1.5 px-2 text-right font-mono text-slate-500 whitespace-nowrap">
                                            {formatBHD(meta.itemDiscount)}
                                          </td>
                                        )}
                                        {effectiveSelectedFields.vat && (
                                          <td className="py-1.5 px-2 text-right font-mono text-slate-500 whitespace-nowrap">
                                            {formatBHD(meta.itemVAT)}
                                          </td>
                                        )}
                                        {effectiveSelectedFields.lineTotal && (
                                          <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                            {formatBHD(meta.lineTotal)}
                                          </td>
                                        )}
                                        {effectiveSelectedFields.cogs && (
                                          <td className="py-1.5 px-2 text-right font-mono text-slate-500 whitespace-nowrap">
                                            {formatBHD(meta.itemCOGS)}
                                          </td>
                                        )}
                                        {effectiveSelectedFields.profit && (
                                          <td
                                            className={`py-1.5 px-2 text-right font-mono font-bold whitespace-nowrap ${
                                              meta.itemProfit >= 0
                                                ? 'text-emerald-700'
                                                : 'text-rose-700'
                                            }`}
                                          >
                                            {formatBHD(meta.itemProfit)}
                                          </td>
                                        )}
                                      </tr>
                                    );
                                  })
                                ) : (
                                  <tr>
                                    <td
                                      colSpan={15}
                                      className="py-2 text-center text-slate-400 italic"
                                    >
                                      No line items recorded for this invoice.
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* Invoice Summary Totals Bar (Only checked financial fields) */}
                        {hasFooterFields && (
                          <div className="bg-slate-50 px-3 py-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                            <div className="flex items-center gap-3 text-slate-600 flex-wrap">
                              {selectedFields.discount && (
                                <span>
                                  Discount:{' '}
                                  <strong className="text-slate-800">
                                    {formatBHD(sale.discount || 0)}
                                  </strong>
                                </span>
                              )}
                              {selectedFields.vat && (
                                <span>
                                  VAT:{' '}
                                  <strong className="text-slate-800">
                                    {formatBHD(sale.taxAmount || 0)}
                                  </strong>
                                </span>
                              )}
                              {effectiveSelectedFields.cogs && (
                                <span>
                                  COGS:{' '}
                                  <strong className="text-slate-800">{formatBHD(saleCost)}</strong>
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-3 font-bold flex-wrap">
                              {effectiveSelectedFields.profit && (
                                <span>
                                  Profit:{' '}
                                  <strong className="text-emerald-800">
                                    {formatBHD(saleProfit)}
                                  </strong>
                                </span>
                              )}
                              {selectedFields.invoiceTotal && (
                                <span>
                                  Invoice Total:{' '}
                                  <strong className="text-slate-950 font-black">
                                    {formatBHD(sale.grandTotal)}
                                  </strong>
                                </span>
                              )}
                              {selectedFields.paid && (
                                <span>
                                  Paid:{' '}
                                  <strong className="text-emerald-700">
                                    {formatBHD(sale.paidAmount)}
                                  </strong>
                                </span>
                              )}
                              {selectedFields.due && (
                                <span>
                                  Due:{' '}
                                  <strong
                                    className={
                                      sale.dueAmount > 0
                                        ? 'text-amber-800 bg-amber-100 px-1 py-0.2 rounded'
                                        : 'text-slate-700'
                                    }
                                  >
                                    {formatBHD(sale.dueAmount)}
                                  </strong>
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* ===================================================================
                  3B. CREDIT NOTES DEDUCTED AT BOTTOM OF INVOICE LIST + NET RECONCILIATION
                  =================================================================== */}
              {(filteredCreditNotes.length > 0 || filteredSales.length > 0) && (
                <div className="mt-6 space-y-3 invoice-block">
                  {filteredCreditNotes.length > 0 && (
                    <div className="border border-rose-200 rounded-xl overflow-hidden bg-rose-50/30">
                      <div className="bg-rose-50 px-3 py-2 border-b border-rose-200 flex items-center justify-between text-[10px]">
                        <span className="font-black uppercase tracking-wider text-rose-800">
                          Credit Notes Deducted for Period ({filteredCreditNotes.length})
                        </span>
                        <span className="font-mono font-black text-rose-700">
                          Total Credit: -{formatBHD(summary.creditNotesAmount)}
                        </span>
                      </div>
                      <table className="w-full text-left border-collapse text-[9.5px]">
                        <thead>
                          <tr className="bg-rose-100/70 border-b border-rose-200 text-rose-900 font-bold uppercase text-[8.5px]">
                            <th className="py-1.5 px-2.5">CN #</th>
                            <th className="py-1.5 px-2.5">Date</th>
                            <th className="py-1.5 px-2.5">Customer</th>
                            <th className="py-1.5 px-2.5">Ref Invoice</th>
                            <th className="py-1.5 px-2.5">Reason / Notes</th>
                            <th className="py-1.5 px-2.5 text-right">Amount (-)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rose-100 bg-white">
                          {filteredCreditNotes.map((cn) => {
                            const cnDate = String(cn.date || cn.createdAt || '')
                              .trim()
                              .split('T')[0]
                              .split(' ')[0]
                              .slice(0, 10);
                            return (
                              <tr key={cn.id}>
                                <td className="py-1.5 px-2.5 font-mono font-bold text-rose-700 whitespace-nowrap">
                                  {cn.creditNoteNumber}
                                </td>
                                <td className="py-1.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                                  {cnDate}
                                </td>
                                <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                                  {cn.customerName || 'Walk-in / Shop Credit'}
                                </td>
                                <td className="py-1.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                                  {cn.invoiceNumber || '—'}
                                </td>
                                <td className="py-1.5 px-2.5 text-slate-600">
                                  {cn.reason}
                                  {cn.notes ? ` — ${cn.notes}` : ''}
                                </td>
                                <td className="py-1.5 px-2.5 text-right font-mono font-black text-rose-700 whitespace-nowrap">
                                  -{formatBHD(Number(cn.amount) || 0)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Net Invoice Total Reconciliation Strip */}
                  <div className="bg-slate-900 text-white rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono">
                    <div className="flex items-center gap-4 flex-wrap">
                      <span>
                        Gross Invoices Total:{' '}
                        <strong className="text-blue-200">
                          {formatBHD(summary.grossSalesBeforeCredits)}
                        </strong>
                      </span>
                      {summary.creditNotesAmount > 0 && (
                        <span>
                          Less Credit Notes:{' '}
                          <strong className="text-rose-300">
                            -{formatBHD(summary.creditNotesAmount)}
                          </strong>
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-black text-emerald-300">
                      Net Invoice Total: {formatBHD(summary.totalSales)}
                    </div>
                  </div>
                </div>
              )}

              {/* ===================================================================
                  4. REPORT FOOTER & LEGAL DECLARATION
                  =================================================================== */}
              <div className="mt-8 pt-4 border-t border-slate-300 text-[10px] text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2 print:mt-6">
                <div>
                  <p className="font-semibold text-slate-700">
                    {storeName} • Commercial Registration #{crNumber} • Bahrain VAT #{vatNumber}
                  </p>
                  <p className="text-[9px] text-slate-400">
                    This detailed accounting ledger report reflects real sales transactions and is
                    auto-generated by the ERP system.
                  </p>
                </div>
                <div className="text-right font-mono text-[9px]">
                  <div>Report Ref: {reportDocNumber}</div>
                  <div>Printed: {printTimestamp}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Fresh Phone Number Entry Modal for Invoice List Quick Sent */}
      {quickSendModalOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
          <form
            onSubmit={handleConfirmQuickSend}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Quick Sent Invoice Report</h3>
                  <p className="text-[11px] text-slate-500">
                    Period: <strong className="text-slate-700">{periodLabel}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuickSendModalOpen(false);
                  setQuickSendPhone('');
                  setQuickSendError('');
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1 font-mono">
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Invoices Included:</span>
                <strong className="text-slate-900">{summary.totalInvoices}</strong>
              </div>
              {summary.creditNotesAmount > 0 && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-sans">Gross Invoices Total:</span>
                    <strong className="text-slate-800">
                      {formatBHD(summary.grossSalesBeforeCredits)}
                    </strong>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span className="font-sans">Credit Notes ({summary.creditNotesCount}):</span>
                    <strong>-{formatBHD(summary.creditNotesAmount)}</strong>
                  </div>
                </>
              )}
              <div className="flex justify-between pt-1 border-t border-slate-200 text-emerald-800">
                <span className="font-sans font-bold">Net Invoice Total:</span>
                <strong>{formatBHD(summary.totalSales)}</strong>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Enter Recipient WhatsApp Number *
              </label>
              <input
                type="tel"
                value={quickSendPhone}
                onChange={(e) => {
                  setQuickSendPhone(e.target.value);
                  if (quickSendError) setQuickSendError('');
                }}
                placeholder="e.g. +973 3456 7890 or 34567890"
                autoFocus
                required
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:outline-none"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Prompts cleanly on every click without affecting saved customer invoice numbers.
              </p>
            </div>

            {quickSendError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{quickSendError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setQuickSendModalOpen(false);
                  setQuickSendPhone('');
                  setQuickSendError('');
                }}
                disabled={isQuickSending}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isQuickSending}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {isQuickSending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Report Now</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>,
    document.body
  );
};
