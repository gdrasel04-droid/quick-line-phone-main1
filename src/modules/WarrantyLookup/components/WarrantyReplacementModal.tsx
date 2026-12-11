import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  RefreshCw,
  AlertTriangle,
  Printer,
  Download,
  MessageCircle,
  Copy,
  Check,
  Package,
  Smartphone,
  History,
  CheckCircle2,
  Lock,
  Phone,
} from 'lucide-react';
import {
  DefectiveUnitDisposition,
  Product,
  ProductIMEI,
  Sale,
  SaleItem,
  StoreSettings,
  WarrantyReplacementRecord,
} from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import {
  formatDateTime12h,
  getBahrainNowDate,
  splitDateTime12h,
} from '../../../utils/dateUtils';
import {
  buildWarrantyReplacementWhatsAppText,
  calculateOriginalWarrantySchedule,
  formatDisplayDateDMY,
  formatReplacementPriceBHD,
  getReplacementOrdinalLabel,
  resolveOriginalSalePrice,
} from '../../../utils/warrantyReplacementService';
import {
  generateWarrantyReplacementPdfBlob,
  getThermalLogoDimensions,
  openExternalUrlSafely,
  triggerBlobDownload,
} from '../../../utils/invoicePdfGenerator';
import {
  executeOneClickWhatsAppSend,
  normalizeWhatsAppNumber,
} from '../../../utils/whatsappInvoiceService';
import { emitWhatsAppToast } from '../../../utils/whatsappToast';
import {
  DEFAULT_A4_PRINTER,
  executeThermal80mmPrint,
  getSavedThermalPrinter,
  getThermalDarknessConfig,
} from '../../../utils/thermalPrintService';

interface WarrantyReplacementModalProps {
  mode: 'process' | 'document';
  sale: Sale;
  saleItem: SaleItem;
  saleItemIndex: number;
  initialRecord?: WarrantyReplacementRecord | null;
  onClose: () => void;
  onSuccess?: (record: WarrantyReplacementRecord) => void;
}

export const WarrantyReplacementModal: React.FC<WarrantyReplacementModalProps> = ({
  mode: initialMode,
  sale,
  saleItem,
  saleItemIndex,
  initialRecord = null,
  onClose,
  onSuccess,
}) => {
  const { state, storage } = useStorage();
  const activeUser = storage.getActiveUser();
  const perms = storage.getUserPermissions(activeUser);
  const shopId = sale.shopId || storage.getActiveShopId();
  const settings: StoreSettings = storage.getShopSettings(shopId);

  const canOverrideExpired =
    perms.isSuperAdmin ||
    perms.isAdmin ||
    storage.hasFeatureAccess('action.warranty_expired_override', shopId);

  const existingReplacementsForItem = useMemo(() => {
    return storage.getWarrantyReplacementsForItem(sale.id, saleItemIndex);
  }, [sale.id, saleItemIndex, state.warranty_replacements, storage]);

  const [viewMode, setViewMode] = useState<'process' | 'document'>(initialMode);
  const [activeDocRecord, setActiveDocRecord] = useState<WarrantyReplacementRecord | null>(
    initialRecord
  );

  // Process form states
  const itemImeis = useMemo(() => {
    const base = saleItem.imeiNumbers || (saleItem.imei ? [saleItem.imei] : []);
    return base.map((s) => s.trim()).filter(Boolean);
  }, [saleItem]);

  const shopProducts = useMemo(() => {
    return (state.products || []).filter(
      (p) => (p.shopId || 'branch_1') === shopId && p.status !== 'archived'
    );
  }, [state.products, shopId]);

  const originalProduct = useMemo(() => {
    return shopProducts.find(
      (p) =>
        p.id === saleItem.productId ||
        (saleItem.sku && p.sku && p.sku.toLowerCase() === saleItem.sku.toLowerCase()) ||
        p.name.toLowerCase() === saleItem.productName.toLowerCase()
    );
  }, [shopProducts, saleItem]);

  const linkedCustomer = useMemo(() => {
    return (
      (state.customers || []).find(
        (c) =>
          (sale.customerId && c.id === sale.customerId) ||
          (sale.customerPhone && c.phone === sale.customerPhone) ||
          (sale.customerName && c.name?.toLowerCase() === sale.customerName.toLowerCase())
      ) || null
    );
  }, [state.customers, sale]);

  const initialPhoneValue = (
    initialRecord?.customerPhone ||
    sale.customerPhone ||
    linkedCustomer?.phone ||
    ''
  ).trim();

  const [replacementDate, setReplacementDate] = useState<string>(getBahrainNowDate());
  const [customerPhone, setCustomerPhone] = useState<string>(initialPhoneValue);
  const [quickSendAfterConfirm, setQuickSendAfterConfirm] = useState<boolean>(
    Boolean(initialPhoneValue)
  );
  const [newProductId, setNewProductId] = useState<string>(
    originalProduct?.id || saleItem.productId || ''
  );
  const [replacedQuantity, setReplacedQuantity] = useState<number>(1);
  const [oldSerialImei, setOldSerialImei] = useState<string>(itemImeis[0] || '');
  const [newSerialImei, setNewSerialImei] = useState<string>('');
  const [defectiveDisposition, setDefectiveDisposition] =
    useState<DefectiveUnitDisposition>('damaged_defective');
  const [replacementNotes, setReplacementNotes] = useState<string>('');
  const [isAuthorizedException, setIsAuthorizedException] = useState<boolean>(false);
  const [exceptionReason, setExceptionReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState<boolean>(false);

  // Unique idempotency token per form session to prevent duplicate click creation
  const requestIdRef = useRef<string>(
    `wrp_req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );

  // Document preview states
  const [docFormat, setDocFormat] = useState<'a4' | 'thermal'>('a4');
  const [thermalRoll, setThermalRoll] = useState<'80mm' | '58mm'>('80mm');
  const [logoLoadFailed, setLogoLoadFailed] = useState<boolean>(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [copiedText, setCopiedText] = useState<boolean>(false);
  const [docNotice, setDocNotice] = useState<string | null>(null);

  const rawWarranty = saleItem.warranty?.trim() || sale.warrantyGranted?.trim() || '';
  const schedule = useMemo(() => {
    return calculateOriginalWarrantySchedule(
      rawWarranty,
      sale.date || sale.createdAt,
      replacementDate
    );
  }, [rawWarranty, sale.date, sale.createdAt, replacementDate]);

  const selectedReplacementProduct = useMemo(() => {
    return shopProducts.find((p) => p.id === newProductId) || originalProduct;
  }, [shopProducts, newProductId, originalProduct]);

  const availableImeisForSelectedProduct = useMemo(() => {
    return (state.product_imei || []).filter(
      (pi: ProductIMEI) =>
        (pi.shopId || 'branch_1') === shopId &&
        pi.status === 'in_stock' &&
        (!selectedReplacementProduct ||
          !pi.productId ||
          pi.productId === selectedReplacementProduct.id ||
          (pi.brand &&
            selectedReplacementProduct.name
              .toLowerCase()
              .includes(pi.model.toLowerCase())))
    );
  }, [state.product_imei, shopId, selectedReplacementProduct]);

  const sendReplacementWhatsApp = async (
    record: WarrantyReplacementRecord,
    overridePhone?: string
  ) => {
    if (isSendingWhatsApp) return;
    const targetPhone = (overridePhone ?? record.customerPhone ?? customerPhone ?? '').trim();
    const normalized = normalizeWhatsAppNumber(targetPhone);
    if (!normalized.isValid) {
      const msg =
        normalized.errorMessage || 'Please enter a valid customer WhatsApp phone (+973).';
      setDocNotice(msg);
      emitWhatsAppToast('error', msg);
      return;
    }

    setIsSendingWhatsApp(true);
    try {
      const historyForItem = storage.getWarrantyReplacementsForItem(
        record.originalSaleId,
        record.saleItemIndex
      );
      const message = buildWarrantyReplacementWhatsAppText({
        record,
        allReplacementsForItem: historyForItem.length > 0 ? historyForItem : [record],
        originalSale: sale,
        fallbackSaleItem: saleItem,
        settings,
      });

      const rawDt = record.createdAt || record.replacementDate || new Date().toISOString();
      const splitDt = splitDateTime12h(rawDt);

      const res = await executeOneClickWhatsAppSend({
        overridePhone: targetPhone,
        settings,
        customerInfo: linkedCustomer,
        customersList: state.customers,
        format: 'a4',
        invoiceDateTime: {
          date: splitDt.date || record.replacementDate,
          time: splitDt.time || '',
          full: formatDateTime12h(rawDt),
        },
        paymentInfo: { label: 'WARRANTY REPLACEMENT', short: 'REPLACEMENT', arabic: '' },
        shopId,
        silentBackgroundOnly: false,
        requireBackendSend: true,
        customCaption: message,
        reminderStatement: {
          docNumber: record.replacementDocumentNumber,
          title: 'WARRANTY REPLACEMENT TOKEN',
          customerName: record.customerName,
          customerPhone: targetPhone,
          messageText: message,
          outstandingDue: 0,
          warrantyPeriod: record.originalWarrantyDuration,
        },
      });

      if (res.status === 'sent') {
        setDocNotice(`Replacement token sent via WhatsApp to ${normalized.displayPhone}`);
        emitWhatsAppToast('success', 'Replacement Token Sent to WhatsApp');
      } else {
        const errTxt = res.errorMessage || 'WhatsApp Send Failed';
        setDocNotice(errTxt);
        emitWhatsAppToast('error', errTxt);
      }
      setTimeout(() => setDocNotice(null), 4000);
    } catch {
      setDocNotice('WhatsApp Send Failed');
      emitWhatsAppToast('error', 'WhatsApp Send Failed');
    } finally {
      setIsSendingWhatsApp(false);
    }
  };

  const processFormRef = useRef<HTMLFormElement>(null);

  const handleSubmitReplacement = (e?: React.FormEvent, forceQuickSend = false) => {
    if (e) e.preventDefault();
    if (!e && processFormRef.current && !processFormRef.current.reportValidity()) {
      return;
    }
    if (isSubmitting) return;
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const cleanPhone = customerPhone.trim();
      const res = storage.processWarrantyReplacement({
        saleId: sale.id,
        saleItemIndex,
        replacementDate,
        replacedQuantity,
        newProductId: selectedReplacementProduct?.id,
        oldSerialImei,
        newSerialImei,
        defectiveDisposition,
        replacementNotes,
        customerPhone: cleanPhone || undefined,
        isAuthorizedException,
        exceptionReason,
        clientRequestId: requestIdRef.current,
      });

      if (!res.success || !res.record) {
        setErrorMsg(res.error || 'Could not complete warranty replacement.');
        setIsSubmitting(false);
        return;
      }

      setActiveDocRecord(res.record);
      setViewMode('document');
      if (onSuccess) onSuccess(res.record);

      if (
        (forceQuickSend || quickSendAfterConfirm) &&
        storage.hasFeatureAccess('special.auto_backend_whatsapp', res.record.shopId || sale.shopId || 'branch_1')
      ) {
        void sendReplacementWhatsApp(res.record, cleanPhone || res.record.customerPhone);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unexpected error processing warranty replacement.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const docHistory = useMemo(() => {
    if (!activeDocRecord) return [];
    const list = storage.getWarrantyReplacementsForItem(
      activeDocRecord.originalSaleId,
      activeDocRecord.saleItemIndex
    );
    return list.length > 0 ? list : [activeDocRecord];
  }, [activeDocRecord, state.warranty_replacements, storage]);

  const currency = (settings.currency || 'BHD').trim() || 'BHD';
  const shopName = (settings.shopName || settings.storeName || 'QUICK BILL').trim();
  const shopLogo = (settings.logoUrl || settings.logo || '').trim();
  const showShopLogo = Boolean(shopLogo && !logoLoadFailed);
  const is58mmRoll = thermalRoll === '58mm';
  const thermalLogoDims = useMemo(
    () => getThermalLogoDimensions(settings, is58mmRoll),
    [settings, is58mmRoll]
  );
  const savedThermalPrinter = useMemo(() => getSavedThermalPrinter(settings), [settings]);
  const savedA4Printer = settings.a4PrinterName || DEFAULT_A4_PRINTER;
  const thermalDarkness = useMemo(() => getThermalDarknessConfig(settings), [settings]);

  useEffect(() => {
    setLogoLoadFailed(false);
  }, [shopLogo, activeDocRecord?.id]);

  const docOriginalPrice = useMemo(() => {
    if (!activeDocRecord) return null;
    return resolveOriginalSalePrice(activeDocRecord, sale, saleItem);
  }, [activeDocRecord, sale, saleItem]);

  const docSchedule = useMemo(() => {
    if (!activeDocRecord) return null;
    return calculateOriginalWarrantySchedule(
      activeDocRecord.originalWarrantyDuration,
      activeDocRecord.originalSaleDate,
      activeDocRecord.replacementDate
    );
  }, [activeDocRecord]);

  // Isolate document portal during print when viewing Customer Replacement Document
  useEffect(() => {
    if (viewMode !== 'document' || !activeDocRecord) return;
    document.body.classList.add('has-active-print-modal');
    return () => {
      const remainingPortals = document.querySelectorAll('.print-portal-root');
      if (remainingPortals.length <= 1) {
        document.body.classList.remove('has-active-print-modal');
      }
    };
  }, [viewMode, activeDocRecord]);

  const dynamicPrintStyles = useMemo(() => {
    if (docFormat === 'thermal') {
      const rollMm = is58mmRoll ? '48mm' : '72mm';
      const safeWarrantyMm = is58mmRoll ? '45mm' : '68mm';
      const warrantyRollCls = is58mmRoll ? '.roll-58mm' : '.roll-80mm';
      return `
        @media print {
          @page {
            size: ${rollMm} 297mm !important;
            margin: 0mm !important;
          }
          html, body {
            width: 100% !important;
            max-width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            margin: 0mm !important;
            padding: 0mm !important;
            overflow: visible !important;
            background: #ffffff !important;
          }
          #printable-receipt.thermal-format,
          #printable-receipt.thermal-format${warrantyRollCls} {
            width: ${safeWarrantyMm} !important;
            max-width: ${safeWarrantyMm} !important;
            min-width: ${safeWarrantyMm} !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            margin: 0 auto !important;
            padding: 1mm 1mm !important;
            box-sizing: border-box !important;
            overflow: hidden !important;
          }
          #printable-receipt.thermal-format,
          #printable-receipt.thermal-format * {
            color: ${thermalDarkness.textColor} !important;
            -webkit-text-fill-color: ${thermalDarkness.textColor} !important;
            border-color: #000000 !important;
            background-color: transparent !important;
            font-weight: ${thermalDarkness.textWeight} !important;
            -webkit-text-stroke: ${thermalDarkness.textStroke} !important;
            text-shadow: ${thermalDarkness.textShadow} !important;
          }
          #printable-receipt.thermal-format img.thermal-shop-logo {
            height: ${Math.min(thermalLogoDims.printMaxHeightMm, is58mmRoll ? 11 : 14)}mm !important;
            max-height: ${Math.min(thermalLogoDims.printMaxHeightMm, is58mmRoll ? 11 : 14)}mm !important;
            max-width: ${Math.min(thermalLogoDims.printMaxWidthMm, is58mmRoll ? 42 : 58)}mm !important;
            width: auto !important;
            object-fit: contain !important;
            filter: ${thermalDarkness.logoFilter} !important;
          }
          #printable-receipt.thermal-format .thermal-banner {
            background-color: #000000 !important;
            color: #ffffff !important;
            -webkit-text-fill-color: #ffffff !important;
            -webkit-text-stroke: 0px transparent !important;
          }
          #printable-receipt.thermal-format strong,
          #printable-receipt.thermal-format b,
          #printable-receipt.thermal-format .font-black,
          #printable-receipt.thermal-format .font-extrabold {
            font-weight: ${thermalDarkness.boldWeight} !important;
            -webkit-text-stroke: ${thermalDarkness.boldStroke} !important;
          }
        }
      `;
    }
    return `
      @media print {
        @page {
          size: A4 portrait;
          margin: 8mm;
        }
      }
    `;
  }, [
    docFormat,
    is58mmRoll,
    thermalDarkness,
    thermalLogoDims.printMaxHeightMm,
    thermalLogoDims.printMaxWidthMm,
  ]);

  const handleDownloadReplacementPdf = async () => {
    if (!activeDocRecord || isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    try {
      const blob = await generateWarrantyReplacementPdfBlob({
        record: activeDocRecord,
        allReplacementsForItem: docHistory,
        originalSale: sale,
        fallbackSaleItem: saleItem,
        settings,
        format: docFormat,
        thermalRollWidth: thermalRoll,
      });
      const suffix = docFormat === 'thermal' ? `_${thermalRoll}` : '_A4';
      const filename = `Warranty_Replacement_${activeDocRecord.replacementDocumentNumber}${suffix}.pdf`;
      triggerBlobDownload(blob, filename);
      setDocNotice(`Downloaded ${filename}`);
      setTimeout(() => setDocNotice(null), 3500);
    } catch (err) {
      console.error('Failed generating replacement PDF', err);
      setDocNotice('Failed generating PDF. Please try Print.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handlePrintDocument = async (
    targetFormat: 'a4' | 'thermal' = docFormat,
    targetRoll: '80mm' | '58mm' = thermalRoll
  ) => {
    if (!activeDocRecord || typeof window === 'undefined') return;
    if (docFormat !== targetFormat || thermalRoll !== targetRoll) {
      try {
        flushSync(() => {
          setDocFormat(targetFormat);
          setThermalRoll(targetRoll);
        });
      } catch {
        setDocFormat(targetFormat);
        setThermalRoll(targetRoll);
      }
    }

    if (targetFormat === 'thermal') {
      const res = await executeThermal80mmPrint({
        docNumber: activeDocRecord.replacementDocumentNumber,
        shopName,
        settings,
        paperWidth: targetRoll,
        trigger: 'button',
      });
      setDocNotice(`${targetRoll} Thermal Replacement Slip sent to "${res.printerName}"`);
      setTimeout(() => setDocNotice(null), 4000);
      return;
    }

    const origTitle = document.title;
    document.title = `A4_Warranty_Replacement_${activeDocRecord.replacementDocumentNumber}`.replace(
      /[\s/\\:]+/g,
      '_'
    );
    window.focus();
    window.print();
    setTimeout(() => {
      document.title = origTitle;
    }, 1000);
    setDocNotice(`A4 Warranty Replacement Document sent to "${savedA4Printer}"`);
    setTimeout(() => setDocNotice(null), 4000);
  };

  // Route Ctrl+P cleanly to the active A4 / Thermal print handler when viewing document
  useEffect(() => {
    if (viewMode !== 'document' || !activeDocRecord) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        void handlePrintDocument(docFormat, thermalRoll);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, activeDocRecord, docFormat, thermalRoll]);

  const handleCopyDocText = async () => {
    if (!activeDocRecord) return;
    const text = buildWarrantyReplacementWhatsAppText({
      record: activeDocRecord,
      allReplacementsForItem: docHistory,
      originalSale: sale,
      fallbackSaleItem: saleItem,
      settings,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      setDocNotice('Replacement document summary copied to clipboard.');
      setTimeout(() => {
        setCopiedText(false);
        setDocNotice(null);
      }, 3000);
    } catch {
      setDocNotice('Clipboard permission denied by browser.');
    }
  };

  const handleWhatsAppShare = async () => {
    if (!activeDocRecord) return;
    await sendReplacementWhatsApp(activeDocRecord, activeDocRecord.customerPhone);
  };

  const nextOrdinalNumber = existingReplacementsForItem.length + 1;

  const modalContent = (
    <div
      className={
        viewMode === 'document'
          ? 'print-modal-overlay fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in print:static print:block print:p-0 print:m-0 print:overflow-visible print:bg-transparent print:h-auto print:max-h-none print:w-full'
          : 'fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in'
      }
    >
      {viewMode === 'document' && <style dangerouslySetInnerHTML={{ __html: dynamicPrintStyles }} />}
      <div
        className={
          viewMode === 'document'
            ? 'print-modal-container bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden my-6 print:static print:block print:p-0 print:m-0 print:overflow-visible print:border-none print:shadow-none print:rounded-none print:w-full print:max-w-none print:h-auto print:max-h-none'
            : 'bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden my-6'
        }
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-violet-950 via-indigo-950 to-slate-900 text-white flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-violet-500/20 border border-violet-400/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-violet-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black tracking-tight text-white truncate">
                {viewMode === 'process'
                  ? `Process Warranty Replacement (#${nextOrdinalNumber})`
                  : `WARRANTY REPLACEMENT – NO NEW SALE`}
              </h2>
              <p className="text-xs text-violet-200 truncate">
                Original Invoice: <strong className="font-mono text-white">{sale.invoiceNumber}</strong> • Customer:{' '}
                <strong className="text-white">{sale.customerName}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {viewMode === 'process' ? (
          <form ref={processFormRef} onSubmit={(e) => handleSubmitReplacement(e, false)} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
            {/* Immutable Original Warranty Summary */}
            <div className="p-4 rounded-xl border border-violet-200 bg-violet-50/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-violet-950 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-violet-700" />
                  Locked Original Sale &amp; Warranty Dates (Never Overwritten)
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    !schedule.hasWarranty
                      ? 'bg-slate-200 text-slate-700 border-slate-300'
                      : schedule.isExpired
                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                      : schedule.isExpiringSoon
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  }`}
                >
                  {!schedule.hasWarranty ? (
                    <ShieldX className="w-3 h-3" />
                  ) : schedule.isExpired ? (
                    <ShieldX className="w-3 h-3" />
                  ) : schedule.isExpiringSoon ? (
                    <ShieldAlert className="w-3 h-3" />
                  ) : (
                    <ShieldCheck className="w-3 h-3" />
                  )}
                  {!schedule.hasWarranty
                    ? 'No Warranty'
                    : schedule.isExpired
                    ? `Expired (${schedule.remainingLabel})`
                    : schedule.remainingLabel}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white p-3 rounded-xl border border-violet-100">
                <div>
                  <span className="text-[11px] text-slate-400 block">Original Sale Date</span>
                  <strong className="font-mono text-slate-900">
                    {formatDisplayDateDMY(sale.date || sale.createdAt)}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Original Duration</span>
                  <strong className="text-slate-900">{schedule.durationLabel}</strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Warranty Start Date</span>
                  <strong className="font-mono text-slate-900">
                    {formatDisplayDateDMY(schedule.startDateStr)}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Original Expiry Date</span>
                  <strong className="font-mono text-violet-900">
                    {schedule.expiryDateStr ? formatDisplayDateDMY(schedule.expiryDateStr) : 'N/A'}
                  </strong>
                </div>
                <div className="col-span-2">
                  <span className="text-[11px] text-slate-400 block">Original Product</span>
                  <strong className="text-slate-900">{saleItem.productName}</strong>
                  <span className="text-[11px] text-slate-500 ml-1">(Qty: {saleItem.quantity})</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Previous Replacements</span>
                  <strong className="text-violet-900">
                    {existingReplacementsForItem.length}{' '}
                    {existingReplacementsForItem.length === 1 ? 'Time' : 'Times'}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">New Entry Number</span>
                  <strong className="text-indigo-700">
                    {getReplacementOrdinalLabel(nextOrdinalNumber)} Replacement
                  </strong>
                </div>
              </div>

              <p className="text-[11px] font-semibold text-violet-900">
                Replacement item receives ONLY the remaining original warranty up to{' '}
                <strong className="font-mono">
                  {schedule.expiryDateStr ? formatDisplayDateDMY(schedule.expiryDateStr) : 'N/A'}
                </strong>
                . No new sale, charge, payment, or warranty extension applies.
              </p>
            </div>

            {/* Expired / No-Warranty Guard */}
            {(!schedule.hasWarranty || schedule.isExpired) && (
              <div className="p-4 rounded-xl border border-rose-300 bg-rose-50 space-y-2.5">
                <div className="flex items-start gap-2.5 text-rose-900 text-xs">
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-black text-sm">
                      {!schedule.hasWarranty
                        ? 'Item Sold Without Warranty'
                        : `Original Warranty Expired on ${formatDisplayDateDMY(schedule.expiryDateStr)}`}
                    </div>
                    <p className="text-xs text-rose-800 mt-0.5">
                      Normal warranty replacement is blocked for expired or non-warranty items.
                      {canOverrideExpired
                        ? ' As an authorized Admin, you may record an explicit exception with a mandatory audit reason (original warranty dates remain unchanged).'
                        : ' Contact an authorized Shop Admin or Super Admin if an exception override is required.'}
                    </p>
                  </div>
                </div>

                {canOverrideExpired && (
                  <div className="pt-2 border-t border-rose-200 space-y-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-rose-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isAuthorizedException}
                        onChange={(e) => setIsAuthorizedException(e.target.checked)}
                        className="rounded border-rose-400 text-rose-600 focus:ring-rose-500"
                      />
                      <span>Approve Authorized Exception Replacement (Audit Logged)</span>
                    </label>
                    {isAuthorizedException && (
                      <input
                        type="text"
                        required
                        value={exceptionReason}
                        onChange={(e) => setExceptionReason(e.target.value)}
                        placeholder="Mandatory admin audit reason for expired/non-warranty exception..."
                        className="w-full px-3 py-2 text-xs bg-white border border-rose-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Replacement Form Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Replacement Date
                </label>
                <input
                  type="date"
                  required
                  value={replacementDate}
                  onChange={(e) => setReplacementDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-violet-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Quantity to Replace (Max: {saleItem.quantity})
                </label>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, saleItem.quantity)}
                  required
                  value={replacedQuantity}
                  onChange={(e) =>
                    setReplacedQuantity(
                      Math.min(
                        Math.max(1, saleItem.quantity),
                        Math.max(1, parseInt(e.target.value || '1', 10))
                      )
                    )
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-violet-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  Customer WhatsApp (+973)
                </label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomerPhone(val);
                    if (val.trim().length >= 6 && !quickSendAfterConfirm) {
                      setQuickSendAfterConfirm(true);
                    }
                  }}
                  placeholder="+973 36XX XXXX"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-hidden"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-slate-500" />
                  Replacement Stock Item to Issue (Deducted from Sellable Inventory at Zero Sale Charge)
                </label>
                <select
                  value={newProductId}
                  onChange={(e) => setNewProductId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-violet-500 focus:outline-hidden"
                >
                  {shopProducts.map((p: Product) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.sku ? `[${p.sku}]` : ''} — Available Stock: {p.stock}
                    </option>
                  ))}
                  {!shopProducts.some((p) => p.id === saleItem.productId) && (
                    <option value={saleItem.productId}>
                      {saleItem.productName} (Original Item Ref)
                    </option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-slate-500" />
                  Old Defective Serial / IMEI
                </label>
                <input
                  type="text"
                  list="old-imei-suggestions"
                  value={oldSerialImei}
                  onChange={(e) => setOldSerialImei(e.target.value)}
                  placeholder="Enter or pick returned defective IMEI/Serial..."
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-violet-500 focus:outline-hidden"
                />
                <datalist id="old-imei-suggestions">
                  {itemImeis.map((im) => (
                    <option key={im} value={im} />
                  ))}
                  {existingReplacementsForItem
                    .map((r) => r.newSerialImei)
                    .filter(Boolean)
                    .map((im) => (
                      <option key={im} value={im!} />
                    ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-violet-600" />
                  New Replacement Serial / IMEI
                </label>
                <input
                  type="text"
                  list="new-imei-stock-suggestions"
                  value={newSerialImei}
                  onChange={(e) => setNewSerialImei(e.target.value)}
                  placeholder="Select available stock IMEI or enter serial..."
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-violet-500 focus:outline-hidden"
                />
                <datalist id="new-imei-stock-suggestions">
                  {availableImeisForSelectedProduct.map((pi) => (
                    <option key={pi.id} value={pi.imei1 || pi.serialNumber || ''}>
                      {pi.brand} {pi.model} ({pi.storage || 'Std'})
                    </option>
                  ))}
                </datalist>
                {availableImeisForSelectedProduct.length > 0 && (
                  <p className="text-[10px] text-slate-500 mt-1">
                    {availableImeisForSelectedProduct.length} in-stock IMEI/Serial(s) available to select.
                  </p>
                )}
              </div>
            </div>

            {/* Defective Returned Unit Handling */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="text-xs font-bold text-slate-800">
                Defective Returned Item Stock Handling
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {[
                  {
                    id: 'damaged_defective' as DefectiveUnitDisposition,
                    title: 'Defective / Damaged Quarantine',
                    desc: 'Excluded from sellable stock',
                  },
                  {
                    id: 'vendor_claim' as DefectiveUnitDisposition,
                    title: 'Supplier Warranty Claim',
                    desc: 'Excluded from sellable stock',
                  },
                  {
                    id: 'restock_sellable' as DefectiveUnitDisposition,
                    title: 'Return to Sellable Stock',
                    desc: 'Adds back to sellable stock',
                  },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-start gap-2 ${
                      defectiveDisposition === opt.id
                        ? 'bg-violet-50 border-violet-400 text-violet-950 ring-1 ring-violet-300'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="defectiveDisposition"
                      checked={defectiveDisposition === opt.id}
                      onChange={() => setDefectiveDisposition(opt.id)}
                      className="mt-0.5 text-violet-600 focus:ring-violet-500"
                    />
                    <div>
                      <div className="font-bold leading-tight">{opt.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Replacement Reason / Notes */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Replacement Notes / Defect Reason
              </label>
              <textarea
                rows={2}
                required
                value={replacementNotes}
                onChange={(e) => setReplacementNotes(e.target.value)}
                placeholder="e.g. Display dead pixel within warranty, battery swelling, speaker fault..."
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-violet-500 focus:outline-hidden"
              />
            </div>

            {/* Prior Replacement History Preview (if any) */}
            {existingReplacementsForItem.length > 0 && (
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-violet-600" />
                  Existing Replacement History ({existingReplacementsForItem.length} Prior)
                </div>
                <div className="space-y-1 text-[11px] text-slate-600">
                  {existingReplacementsForItem.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        • <strong>{getReplacementOrdinalLabel(r.replacementNumber)} Replacement:</strong>{' '}
                        {formatDisplayDateDMY(r.replacementDate)} ({r.replacementDocumentNumber})
                      </span>
                      <span className="font-mono text-[10px]">
                        {r.oldSerialImei || '-'} → {r.newSerialImei || '-'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
              {storage.hasFeatureAccess('special.auto_backend_whatsapp', sale.shopId || state.activeShopId || 'branch_1') && (
                <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={quickSendAfterConfirm}
                    onChange={(e) => setQuickSendAfterConfirm(e.target.checked)}
                    className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                  />
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Auto Quick Send Replacement Token to WhatsApp</span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
                {storage.hasFeatureAccess('special.auto_backend_whatsapp', sale.shopId || state.activeShopId || 'branch_1') && (
                  <button
                    type="button"
                    onClick={() => handleSubmitReplacement(undefined, true)}
                    disabled={
                      isSubmitting ||
                      ((!schedule.hasWarranty || schedule.isExpired) &&
                        (!canOverrideExpired || !isAuthorizedException))
                    }
                    className="px-4 py-2 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Confirm &amp; Quick Send</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    ((!schedule.hasWarranty || schedule.isExpired) &&
                      (!canOverrideExpired || !isAuthorizedException))
                  }
                  className="px-5 py-2 text-xs font-black text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSubmitting ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Confirm &amp; Issue Replacement Document</span>
                </button>
              </div>
            </div>
          </form>
        ) : (
          /* DOCUMENT PREVIEW / PRINT / PDF / WHATSAPP MODE */
          activeDocRecord && (
            <div className="print-modal-scroll p-5 space-y-4 max-h-[82vh] overflow-y-auto print:p-0 print:m-0 print:max-h-none print:overflow-visible print:space-y-0">
              {/* Top Controls Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 print:hidden">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDocFormat('a4')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      docFormat === 'a4'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    A4 Document
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDocFormat('thermal');
                      setThermalRoll('80mm');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      docFormat === 'thermal' && thermalRoll === '80mm'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Thermal 80mm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDocFormat('thermal');
                      setThermalRoll('58mm');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      docFormat === 'thermal' && thermalRoll === '58mm'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Thermal 58mm
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyDocText}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedText ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy Text</span>
                  </button>

                  <button
                    type="button"
                    disabled={isGeneratingPdf}
                    onClick={handleDownloadReplacementPdf}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-600" />
                    <span>Download PDF</span>
                  </button>

                  {storage.hasFeatureAccess('special.auto_backend_whatsapp', activeDocRecord.shopId || sale.shopId || state.activeShopId || 'branch_1') && (
                    <button
                      type="button"
                      disabled={isSendingWhatsApp}
                      onClick={() => void handleWhatsAppShare()}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{isSendingWhatsApp ? 'Sending...' : 'Quick Send WhatsApp'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handlePrintDocument(docFormat, thermalRoll)}
                    className="px-3 py-1.5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    title={
                      docFormat === 'thermal'
                        ? `Print ${thermalRoll} Thermal Slip to ${savedThermalPrinter}`
                        : `Print A4 Document to ${savedA4Printer}`
                    }
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>
                      {docFormat === 'thermal' ? `Print ${thermalRoll}` : 'Print A4'}
                    </span>
                  </button>
                </div>
              </div>

              {docNotice && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 print:hidden">
                  {docNotice}
                </div>
              )}

              {/* Printable Customer Replacement Document Surface */}
              {docFormat === 'thermal' ? (
                <div
                  id="printable-receipt"
                  data-paper-width={thermalRoll}
                  style={
                    {
                      '--thermal-logo-filter': thermalDarkness.logoFilter,
                      '--thermal-text-color': thermalDarkness.textColor,
                      '--thermal-text-weight': String(thermalDarkness.textWeight),
                      '--thermal-bold-weight': String(thermalDarkness.boldWeight),
                      '--thermal-text-stroke': thermalDarkness.textStroke,
                      '--thermal-bold-stroke': thermalDarkness.boldStroke,
                      '--thermal-text-shadow': thermalDarkness.textShadow,
                    } as React.CSSProperties
                  }
                  className={`thermal-format ${
                    is58mmRoll
                      ? 'roll-58mm w-[58mm] max-w-[58mm] min-w-[58mm] px-1.5 py-1 text-[9.5px]'
                      : 'roll-80mm w-[80mm] max-w-[80mm] min-w-[80mm] px-2 py-1.5 text-[10.5px]'
                  } mx-auto bg-white border border-slate-300 shadow-xs text-black h-auto min-h-0 overflow-x-hidden overflow-y-visible box-border leading-[1.18] space-y-1.5 print:border-none print:shadow-none print:rounded-none print:m-0`}
                >
                  {/* Thermal Shop Logo & Header */}
                  <div className="text-center border-b border-dashed border-black pb-1 space-y-0.5 print-avoid-break">
                    {showShopLogo && (
                      <div className="flex justify-center mb-0.5">
                        <img
                          src={shopLogo}
                          alt={shopName}
                          onError={() => setLogoLoadFailed(true)}
                          className="thermal-shop-logo object-contain mx-auto"
                          style={{
                            height: `${Math.min(
                              thermalLogoDims.screenHeightPx,
                              is58mmRoll ? 36 : 44
                            )}px`,
                            maxHeight: `${Math.min(
                              thermalLogoDims.screenHeightPx,
                              is58mmRoll ? 36 : 44
                            )}px`,
                            maxWidth: `${Math.min(
                              thermalLogoDims.screenMaxWidthPx,
                              is58mmRoll ? 140 : 200
                            )}px`,
                            width: 'auto',
                            filter: thermalDarkness.logoFilter,
                          }}
                        />
                      </div>
                    )}
                    <div
                      className={`font-black uppercase tracking-tight text-black leading-[1.1] break-words [overflow-wrap:anywhere] ${
                        is58mmRoll ? 'text-[11.5px]' : 'text-[13px]'
                      }`}
                    >
                      {shopName}
                    </div>
                    {(settings.address || settings.phone || settings.crNumber) && (
                      <div className="text-[8.5px] text-black leading-[1.15] break-words [overflow-wrap:anywhere]">
                        {[
                          settings.address,
                          settings.phone ? `Tel: ${settings.phone}` : '',
                          settings.crNumber ? `CR: ${settings.crNumber}` : '',
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </div>
                    )}
                    <div
                      className={`thermal-banner mt-0.5 px-1.5 py-0.5 bg-slate-900 text-white font-black tracking-wide uppercase leading-tight ${
                        is58mmRoll ? 'text-[8.5px]' : 'text-[9.5px]'
                      }`}
                    >
                      WARRANTY REPLACEMENT – NO NEW SALE
                    </div>
                    <div className="font-mono font-bold text-[9.5px] pt-0.5 leading-tight break-all">
                      Doc No: {activeDocRecord.replacementDocumentNumber}
                    </div>
                  </div>

                  {/* Thermal Original Invoice & Price Reference */}
                  <div className="border-b border-dashed border-black pb-1 space-y-0.5 print-avoid-break">
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Customer:</span>
                      <strong className="text-right break-words [overflow-wrap:anywhere] min-w-0">
                        {activeDocRecord.customerName}
                      </strong>
                    </div>
                    {activeDocRecord.customerPhone && (
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-black shrink-0">Phone:</span>
                        <strong className="font-mono text-right break-all min-w-0">
                          {activeDocRecord.customerPhone}
                        </strong>
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Original Invoice:</span>
                      <strong className="font-mono text-right break-all min-w-0">
                        {activeDocRecord.originalInvoiceNumber}
                      </strong>
                    </div>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Original Sale Date:</span>
                      <strong className="font-mono text-right shrink-0">
                        {formatDisplayDateDMY(activeDocRecord.originalSaleDate)}
                      </strong>
                    </div>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Original Product:</span>
                      <strong className="text-right break-words [overflow-wrap:anywhere] min-w-0">
                        {activeDocRecord.originalProductName}
                        {(docOriginalPrice?.originalQuantity || activeDocRecord.originalQuantity) > 1
                          ? ` (x${docOriginalPrice?.originalQuantity || activeDocRecord.originalQuantity})`
                          : ''}
                      </strong>
                    </div>
                    {docOriginalPrice && docOriginalPrice.unitSellingPrice !== null && (
                      <>
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-black shrink-0">
                            {docOriginalPrice.hasMultipleQty
                              ? 'Orig. Sale Price (Unit):'
                              : 'Original Sale Price:'}
                          </span>
                          <strong className="font-mono text-right shrink-0">
                            {formatReplacementPriceBHD(docOriginalPrice.unitSellingPrice, currency)}
                          </strong>
                        </div>
                        {docOriginalPrice.hasMultipleQty &&
                          docOriginalPrice.totalSellingAmount !== null && (
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-black shrink-0">
                                Original Total (x{docOriginalPrice.originalQuantity}):
                              </span>
                              <strong className="font-mono text-right shrink-0">
                                {formatReplacementPriceBHD(
                                  docOriginalPrice.totalSellingAmount,
                                  currency
                                )}
                              </strong>
                            </div>
                          )}
                        <div className="text-[8.5px] text-black text-right leading-[1.1]">
                          (Original Sale Price: Reference Only – No New Charge)
                        </div>
                      </>
                    )}
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Warranty Duration:</span>
                      <strong className="text-right break-words [overflow-wrap:anywhere] min-w-0">
                        {activeDocRecord.originalWarrantyDuration}
                      </strong>
                    </div>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Warranty Start Date:</span>
                      <strong className="font-mono text-right shrink-0">
                        {formatDisplayDateDMY(activeDocRecord.originalWarrantyStartDate)}
                      </strong>
                    </div>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Original Expiry Date:</span>
                      <strong className="font-mono text-right shrink-0">
                        {formatDisplayDateDMY(activeDocRecord.originalWarrantyExpiryDate)}
                      </strong>
                    </div>
                  </div>

                  {/* Thermal Current Replacement Exchange */}
                  <div className="border-b border-dashed border-black pb-1 space-y-0.5 print-avoid-break">
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Replacement Date:</span>
                      <strong className="font-mono text-right shrink-0">
                        {formatDisplayDateDMY(activeDocRecord.replacementDate)}
                      </strong>
                    </div>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Replacement Count:</span>
                      <strong className="text-right break-words min-w-0">
                        {getReplacementOrdinalLabel(activeDocRecord.replacementNumber)} ({docHistory.length}{' '}
                        {docHistory.length === 1 ? 'Time' : 'Times'})
                      </strong>
                    </div>
                    {docSchedule && (
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-black shrink-0">Remaining Warranty:</span>
                        <strong className="text-right break-words [overflow-wrap:anywhere] min-w-0">
                          {docSchedule.isExpired
                            ? 'Expired (Admin Exception)'
                            : docSchedule.remainingLabel}
                        </strong>
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Replacement Item:</span>
                      <strong className="text-right break-words [overflow-wrap:anywhere] min-w-0">
                        {activeDocRecord.newProductName} (x{activeDocRecord.replacedQuantity})
                      </strong>
                    </div>
                    {activeDocRecord.oldSerialImei && (
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-black shrink-0">Old Defective IMEI:</span>
                        <strong className="font-mono text-right break-all min-w-0">
                          {activeDocRecord.oldSerialImei}
                        </strong>
                      </div>
                    )}
                    {activeDocRecord.newSerialImei && (
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-black shrink-0">New Repl. IMEI:</span>
                        <strong className="font-mono text-right break-all min-w-0">
                          {activeDocRecord.newSerialImei}
                        </strong>
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Repl. Charge:</span>
                      <strong className="font-mono text-right break-words min-w-0">
                        0.000 {currency} (NO NEW SALE)
                      </strong>
                    </div>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-black shrink-0">Processed By:</span>
                      <strong className="text-right break-words [overflow-wrap:anywhere] min-w-0">
                        {activeDocRecord.processedByName}
                      </strong>
                    </div>
                    {activeDocRecord.replacementNotes && (
                      <div className="pt-0.5 text-[9px] leading-[1.15]">
                        <span className="text-black">Notes: </span>
                        <strong className="break-words [overflow-wrap:anywhere]">
                          {activeDocRecord.replacementNotes}
                        </strong>
                      </div>
                    )}
                    {activeDocRecord.isAuthorizedException && activeDocRecord.exceptionReason && (
                      <div className="pt-0.5 text-[9px] leading-[1.15]">
                        <span className="text-black">Exception Reason: </span>
                        <strong className="break-words [overflow-wrap:anywhere]">
                          {activeDocRecord.exceptionReason}
                        </strong>
                      </div>
                    )}
                  </div>

                  {/* Thermal Replacement History List */}
                  <div className="border-b border-dashed border-black pb-1 space-y-0.5 print-avoid-break">
                    <div className="font-black uppercase text-[9px]">
                      Replacement History ({docHistory.length})
                    </div>
                    {docHistory.map((h) => (
                      <div key={h.id} className="text-[9px] leading-[1.15]">
                        • <strong>{getReplacementOrdinalLabel(h.replacementNumber)}:</strong>{' '}
                        <span className="font-mono">{formatDisplayDateDMY(h.replacementDate)}</span>
                        {h.oldSerialImei || h.newSerialImei ? (
                          <div className="font-mono text-[8.5px] pl-2 text-black break-all">
                            {h.oldSerialImei || '-'} → {h.newSerialImei || '-'}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>

                  {/* Thermal Clear Notice */}
                  <div className="text-center text-[8.5px] font-bold pb-0.5 leading-[1.18] break-words [overflow-wrap:anywhere]">
                    WARRANTY REPLACEMENT – NO NEW SALE. Original Sale Price is for reference only;
                    customer is NOT charged again. Warranty ends on{' '}
                    <span className="font-mono">
                      {formatDisplayDateDMY(activeDocRecord.originalWarrantyExpiryDate)}
                    </span>
                    .
                  </div>
                </div>
              ) : (
                <div
                  id="printable-receipt"
                  className="a4-format mx-auto bg-white border border-slate-300 rounded-xl shadow-xs p-5 space-y-4 w-full text-xs"
                >
                  <div className="text-center border-b border-slate-300 pb-3 space-y-1">
                    <div className="text-base font-black text-slate-900 uppercase">
                      {shopName}
                    </div>
                    {(settings.address || settings.phone) && (
                      <div className="text-[11px] text-slate-500">
                        {[settings.address, settings.phone ? `Tel: ${settings.phone}` : '']
                          .filter(Boolean)
                          .join(' | ')}
                      </div>
                    )}
                    <div className="inline-block mt-1 px-3 py-1 rounded-lg bg-violet-900 text-white font-black tracking-wide text-xs">
                      WARRANTY REPLACEMENT – NO NEW SALE
                    </div>
                    <div className="font-mono font-bold text-violet-800 text-xs">
                      Document No: {activeDocRecord.replacementDocumentNumber}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                      <div className="font-black text-violet-900 uppercase text-[10.5px]">
                        Customer &amp; Original Invoice
                      </div>
                      <div>Customer: <strong>{activeDocRecord.customerName}</strong></div>
                      {activeDocRecord.customerPhone && (
                        <div>Phone: <strong className="font-mono">{activeDocRecord.customerPhone}</strong></div>
                      )}
                      <div>Original Invoice No: <strong className="font-mono">{activeDocRecord.originalInvoiceNumber}</strong></div>
                      <div>Original Sale Date: <strong className="font-mono">{formatDisplayDateDMY(activeDocRecord.originalSaleDate)}</strong></div>
                      <div>
                        Original Product: <strong>{activeDocRecord.originalProductName}</strong>
                        {(docOriginalPrice?.originalQuantity || activeDocRecord.originalQuantity) > 1 && (
                          <span className="text-slate-500 ml-1">
                            (Qty: {docOriginalPrice?.originalQuantity || activeDocRecord.originalQuantity})
                          </span>
                        )}
                      </div>
                      {docOriginalPrice && docOriginalPrice.unitSellingPrice !== null && (
                        <div className="pt-1 mt-1 border-t border-slate-200 space-y-0.5">
                          <div>
                            {docOriginalPrice.hasMultipleQty
                              ? 'Original Sale Price (Unit): '
                              : 'Original Sale Price: '}
                            <strong className="font-mono text-slate-900">
                              {formatReplacementPriceBHD(docOriginalPrice.unitSellingPrice, currency)}
                            </strong>
                            <span className="ml-1 text-[10px] font-semibold text-emerald-700">
                              (Reference Only – No New Charge)
                            </span>
                          </div>
                          {docOriginalPrice.hasMultipleQty &&
                            docOriginalPrice.totalSellingAmount !== null && (
                              <div>
                                Original Sale Total (Qty {docOriginalPrice.originalQuantity}):{' '}
                                <strong className="font-mono text-slate-900">
                                  {formatReplacementPriceBHD(
                                    docOriginalPrice.totalSellingAmount,
                                    currency
                                  )}
                                </strong>
                              </div>
                            )}
                        </div>
                      )}
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                      <div className="font-black text-violet-900 uppercase text-[10.5px]">
                        Original Warranty &amp; Claim Summary
                      </div>
                      <div>Original Warranty Duration: <strong>{activeDocRecord.originalWarrantyDuration}</strong></div>
                      <div>Warranty Start Date: <strong className="font-mono">{formatDisplayDateDMY(activeDocRecord.originalWarrantyStartDate)}</strong></div>
                      <div>Original Warranty Expiry: <strong className="font-mono text-violet-900">{formatDisplayDateDMY(activeDocRecord.originalWarrantyExpiryDate)}</strong></div>
                      <div>Current Replacement Date: <strong className="font-mono">{formatDisplayDateDMY(activeDocRecord.replacementDate)}</strong></div>
                      <div>
                        Replacement Count:{' '}
                        <strong>
                          {getReplacementOrdinalLabel(activeDocRecord.replacementNumber)} ({docHistory.length}{' '}
                          {docHistory.length === 1 ? 'Time' : 'Times'} Total)
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-indigo-950 uppercase text-[10.5px]">
                        Replacement Unit Issued (0.000 {currency} — NO NEW SALE)
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                        Zero Sale Charge
                      </span>
                    </div>
                    <div>New Replacement Item: <strong>{activeDocRecord.newProductName}</strong> (Qty: {activeDocRecord.replacedQuantity})</div>
                    {activeDocRecord.oldSerialImei && (
                      <div>Old Defective Serial / IMEI: <strong className="font-mono">{activeDocRecord.oldSerialImei}</strong></div>
                    )}
                    {activeDocRecord.newSerialImei && (
                      <div>New Replacement Serial / IMEI: <strong className="font-mono text-indigo-900">{activeDocRecord.newSerialImei}</strong></div>
                    )}
                    {activeDocRecord.replacementNotes && (
                      <div>Replacement Notes: <strong>{activeDocRecord.replacementNotes}</strong></div>
                    )}
                    {activeDocRecord.isAuthorizedException && activeDocRecord.exceptionReason && (
                      <div className="text-amber-800 font-bold">
                        Authorized Exception Reason: {activeDocRecord.exceptionReason}
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl border border-slate-200 space-y-1.5">
                    <div className="font-black text-slate-800 uppercase text-[10.5px]">
                      Complete Replacement Dates History ({docHistory.length})
                    </div>
                    <div className="space-y-1">
                      {docHistory.map((h) => (
                        <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] border-b last:border-b-0 border-slate-100 pb-1 last:pb-0">
                          <span>
                            • <strong>{getReplacementOrdinalLabel(h.replacementNumber)} Replacement:</strong>{' '}
                            <span className="font-mono">{formatDisplayDateDMY(h.replacementDate)}</span>{' '}
                            <span className="text-slate-500">[{h.replacementDocumentNumber}]</span>
                          </span>
                          {(h.oldSerialImei || h.newSerialImei) && (
                            <span className="font-mono text-[10px] text-slate-600">
                              {h.oldSerialImei || '-'} → {h.newSerialImei || '-'}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-900 text-center">
                    Remaining original warranty continues only until Original Warranty Expiry Date (
                    <strong className="font-mono">{formatDisplayDateDMY(activeDocRecord.originalWarrantyExpiryDate)}</strong>). Original Sale Price is for reference only; replacement does NOT charge the customer again or extend warranty.
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-slate-200 print:hidden">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  Done &amp; Close
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );

  if (viewMode === 'document' && typeof document !== 'undefined') {
    return createPortal(<div className="print-portal-root">{modalContent}</div>, document.body);
  }

  return modalContent;
};
