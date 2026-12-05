import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  Printer,
  X,
  Download,
  Smartphone,
  Share2,
  Copy,
  Check,
  Send,
  ShieldCheck,
  FileText,
  AlertCircle,
  Calendar,
  Clock,
  CheckCircle2,
  Receipt,
  Phone,
  Mail,
  MapPin,
  User,
  MessageSquare,
  MessageCircle,
  Edit3,
  Trash2,
  Plus,
  Search,
} from 'lucide-react';
import { Sale, SaleItem, RepairTicket, Product } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { SendEmailModal } from './SendEmailModal';
import {
  formatBHD,
  formatAmountInWords,
  getRepairFinancials,
  getSaleCost,
  getSaleProfit,
} from '../../services/storage';
import { formatTime12h, getCurrentTime12h, splitDateTime12h, sanitizeCustomerNotes } from '../../utils/dateUtils';
import {
  generateInvoicePdfBlob,
  downloadPdfBlob,
  openExternalUrlSafely,
  resolveInvoiceStaffName,
  getInvoiceThemePalette,
  getThermalLogoDimensions,
  getQrCodeDimensions,
  INVOICE_THEME_PALETTES,
  InvoiceThemeOption,
  ThermalLogoSizeOption,
  QrCodeSizeOption,
} from '../../utils/invoicePdfGenerator';
import {
  getSavedThermalPrinter,
  executeThermal80mmPrint,
  getThermalDarknessConfig,
  DEFAULT_A4_PRINTER,
} from '../../utils/thermalPrintService';
import {
  normalizeWhatsAppNumber,
  resolveCustomerWhatsAppPhone,
  buildWhatsAppInvoiceMessage,
  executeOneClickWhatsAppSend,
  formatStructuredWhatsAppCustomBlock,
  WhatsAppDispatchRecord,
} from '../../utils/whatsappInvoiceService';
import {
  generateVatInvoiceQrResult,
  isVatQrOptionEnabledForShop,
} from '../../utils/vatInvoiceQr';
import {
  getSaleItemDiscountDisplay,
  getInvoiceSummaryMetrics,
  recalculateSaleItemWithDiscount,
  resolveSaleVatPresentation,
  roundBHD,
} from '../../utils/invoiceDiscountSummary';
import {
  computeConsignmentSellingVat,
  normalizeVatRatePercent,
} from '../../utils/consignmentVat';
import {
  buildOriginalInvoiceWarrantyRemarks,
  formatOriginalInvoiceRemarkLines,
} from '../../utils/warrantyReplacementService';
import { publishPublicInvoiceForSale } from '../../services/publicInvoiceService';
import { emitWhatsAppToast } from '../../utils/whatsappToast';

interface PrintInvoiceModalProps {
  sale?: Sale | null;
  repairTicket?: RepairTicket | null;
  autoPrintThermal?: boolean;
  autoSendWhatsApp?: boolean;
  silentExecution?: boolean;
  initialFormat?: 'thermal' | 'a4';
  onClose: () => void;
}

export const PrintInvoiceModal: React.FC<PrintInvoiceModalProps> = ({
  sale: saleProp,
  repairTicket,
  autoPrintThermal = false,
  autoSendWhatsApp = false,
  silentExecution = false,
  initialFormat,
  onClose,
}) => {
  const { state, storage } = useStorage();
  const sale = useMemo(() => {
    if (!saleProp) return null;
    const fromSales = state.sales?.find((s) => s.id === saleProp.id);
    if (fromSales) return fromSales;
    const fromInv = state.invoices?.find(
      (inv) => inv.id === saleProp.id || inv.invoiceNumber === saleProp.invoiceNumber
    );
    if (fromInv) {
      return {
        ...saleProp,
        salesmanId: fromInv.salesmanId !== undefined ? fromInv.salesmanId : saleProp.salesmanId,
        salesmanName: fromInv.salesmanName !== undefined ? fromInv.salesmanName : saleProp.salesmanName,
        isFieldSale: fromInv.isFieldSale !== undefined ? fromInv.isFieldSale : saleProp.isFieldSale,
        cashierName: fromInv.cashierName !== undefined ? fromInv.cashierName : saleProp.cashierName,
      };
    }
    return saleProp;
  }, [saleProp, state.sales, state.invoices]);

  const warrantyReplacementsForSale = useMemo(() => {
    if (!sale) return [];
    return storage.getWarrantyReplacementsForSale(sale.id, sale.invoiceNumber);
  }, [sale, state.warranty_replacements, storage]);

  const warrantyRemarkGroups = useMemo(() => {
    if (!sale) return [];
    return buildOriginalInvoiceWarrantyRemarks(sale, warrantyReplacementsForSale, state.products);
  }, [sale, warrantyReplacementsForSale, state.products]);

  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedItemIndex, setSelectedItemIndex] = useState(0);
  const [addItemSearch, setAddItemSearch] = useState('');
  const [selectedAddProductId, setSelectedAddProductId] = useState('');
  const [addItemQty, setAddItemQty] = useState(1);
  const [itemIndexToRemove, setItemIndexToRemove] = useState<number | null>(null);
  const [isRemovingItem, setIsRemovingItem] = useState(false);
  const removingItemRef = useRef(false);
  const qtyInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const isAdmin = storage.isAdmin();

  // Saved Shop Settings for this Invoice/Receipt (strictly scoped to the transaction's shop branch)
  const invoiceShopId = sale?.shopId || repairTicket?.shopId || state.activeShopId;
  const currentBranch =
    (state.branches || []).find((b) => b.id === invoiceShopId) ||
    storage.getActiveShop();
  const invoiceSettings = storage.getShopSettings(currentBranch?.id || invoiceShopId);
  const isMainShop = currentBranch?.id === 'branch_1';

  // Effective Subscription Plan + Custom Feature Overrides for this shop
  const canSendWhatsApp = storage.hasFeatureAccess('whatsapp.send_invoice', invoiceShopId);
  const canWhatsAppNormalText = storage.hasFeatureAccess('whatsapp.normal_text', invoiceShopId);
  const canCtrlVPng = storage.hasFeatureAccess('whatsapp.ctrl_v_png', invoiceShopId);
  const canPdfImageAttachment = storage.hasFeatureAccess('whatsapp.pdf_image_attachment', invoiceShopId);
  const canCustomTemplates = storage.hasFeatureAccess('whatsapp.custom_templates', invoiceShopId);
  const canCloudApi = storage.hasFeatureAccess('special.whatsapp_cloud_api', invoiceShopId);
  const canPrintThermal80 = storage.hasFeatureAccess('action.invoice_print_thermal', invoiceShopId);
  const canPrintThermal58 = storage.hasFeatureAccess('action.invoice_thermal_58mm', invoiceShopId);
  const canPrintPdf = storage.hasFeatureAccess('action.invoice_print_pdf', invoiceShopId);
  const canEditRefundInvoice = storage.hasFeatureAccess('action.invoice_edit_refund', invoiceShopId);
  const canCustomBranding = storage.hasFeatureAccess('special.premium_invoice_themes', invoiceShopId);

  const availableProductsForEdit = useMemo(() => {
    return (state.products || []).filter((p) => p.status !== 'archived' && (p.stock || 0) > 0);
  }, [state.products]);

  const filteredAddProducts = useMemo(() => {
    const q = addItemSearch.trim().toLowerCase();
    if (!q) return availableProductsForEdit.slice(0, 6);
    return (state.products || [])
      .filter(
        (p) =>
          p.status !== 'archived' &&
          ((p.name && p.name.toLowerCase().includes(q)) ||
            (p.sku && p.sku.toLowerCase().includes(q)) ||
            (p.barcode && p.barcode.toLowerCase().includes(q)) ||
            (p.brand && p.brand.toLowerCase().includes(q)) ||
            (p.model && p.model.toLowerCase().includes(q)))
      )
      .slice(0, 8);
  }, [addItemSearch, availableProductsForEdit, state.products]);
  const [format, setFormat] = useState<'thermal' | 'a4'>(() => {
    if (initialFormat) return initialFormat;
    if (autoPrintThermal) return 'thermal';
    return invoiceSettings.thermalWidth === 'a4' ? 'a4' : 'thermal';
  });
  const [thermalRollWidth, setThermalRollWidth] = useState<'80mm' | '58mm'>(() => {
    if (autoPrintThermal) return '80mm';
    return invoiceSettings.thermalWidth === '58mm' ? '58mm' : '80mm';
  });
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showPdfHint, setShowPdfHint] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState(false);
  const [showWhatsAppPhonePrompt, setShowWhatsAppPhonePrompt] = useState(false);
  const [missingPhoneWarning, setMissingPhoneWarning] = useState<string | null>(null);
  const [manualPhoneInput, setManualPhoneInput] = useState('');
  const [savePhoneToCustomer, setSavePhoneToCustomer] = useState(true);
  const [shareSuccessNotice, setShareSuccessNotice] = useState<string | null>(null);
  const [lastWhatsAppDispatch, setLastWhatsAppDispatch] = useState<WhatsAppDispatchRecord | null>(null);
  const [preparedPdfBlob, setPreparedPdfBlob] = useState<Blob | null>(null);
  const [preparedImageBlob, setPreparedImageBlob] = useState<Blob | null>(null);
  const [preparedImageUrl, setPreparedImageUrl] = useState<string | null>(null);
  const [showWhatsAppApiModal, setShowWhatsAppApiModal] = useState(false);
  const [waApiEnabledInput, setWaApiEnabledInput] = useState<boolean>(
    Boolean(invoiceSettings.whatsappApiEnabled)
  );
  const [waPhoneIdInput, setWaPhoneIdInput] = useState<string>(
    invoiceSettings.whatsappPhoneNumberId || ''
  );
  const [waTokenInput, setWaTokenInput] = useState<string>(
    invoiceSettings.whatsappAccessToken || ''
  );
  const autoPrintTriggeredRef = useRef<string | null>(null);
  const autoWhatsAppTriggeredRef = useRef<string | null>(null);

  // Saved printers from Settings (Thermal Printer and Barcode Label Printer are stored separately)
  const savedThermalPrinter = getSavedThermalPrinter(invoiceSettings);
  const savedA4Printer = invoiceSettings.a4PrinterName || DEFAULT_A4_PRINTER;
  const invoiceTheme = useMemo(
    () => getInvoiceThemePalette(invoiceSettings),
    [invoiceSettings.invoiceTheme, invoiceSettings]
  );
  const [emailModalOpen, setEmailModalOpen] = useState(false);

  const thermalLogoDims = useMemo(
    () => getThermalLogoDimensions(invoiceSettings, thermalRollWidth === '58mm'),
    [
      invoiceSettings.thermalLogoSize,
      invoiceSettings.thermalLogoCustomWidthMm,
      invoiceSettings.thermalLogoCustomHeightMm,
      invoiceSettings,
      thermalRollWidth,
    ]
  );
  const qrCodeDims = useMemo(
    () => getQrCodeDimensions(invoiceSettings, thermalRollWidth === '58mm'),
    [
      invoiceSettings.qrCodeSize,
      invoiceSettings.thermalQrSize,
      invoiceSettings.thermalQrCustomSizeMm,
      invoiceSettings,
      thermalRollWidth,
    ]
  );
  const thermalDarkness = useMemo(
    () => getThermalDarknessConfig(invoiceSettings),
    [
      invoiceSettings.thermalLogoDarkness,
      invoiceSettings.thermalQrDarkness,
      invoiceSettings.thermalTextDarkness,
      invoiceSettings.thermalLogoInvert,
      invoiceSettings.thermalLogoCrispBw,
      invoiceSettings,
    ]
  );

  // Sync default paper format if settings.thermalWidth changes (unless Sale & Print explicitly requested 80mm thermal)
  useEffect(() => {
    if (autoPrintThermal) {
      setFormat('thermal');
      setThermalRollWidth('80mm');
      return;
    }
    if (invoiceSettings.thermalWidth === 'a4') {
      setFormat('a4');
    } else if (invoiceSettings.thermalWidth === '58mm') {
      setFormat('thermal');
      setThermalRollWidth('58mm');
    } else if (invoiceSettings.thermalWidth === '80mm') {
      setFormat('thermal');
      setThermalRollWidth('80mm');
    }
  }, [invoiceSettings.thermalWidth, autoPrintThermal]);

  // Mark body with has-active-print-modal while modal is open so @media print isolates the portal
  useEffect(() => {
    if (!sale && !repairTicket) return;
    document.body.classList.add('has-active-print-modal');
    return () => {
      const remainingPortals = document.querySelectorAll('.print-portal-root');
      if (remainingPortals.length <= 1) {
        document.body.classList.remove('has-active-print-modal');
      }
    };
  }, [sale, repairTicket]);

  const shopLogo = invoiceSettings.logoUrl || invoiceSettings.logo || '';
  const shopQrCode = invoiceSettings.qrCodeUrl || invoiceSettings.qrCode || '';

  const dynamicPrintStyles = useMemo(() => {
    if (format === 'thermal') {
      const is58 = thermalRollWidth === '58mm';
      const rollSize = is58 ? '58mm 297mm' : '80mm 297mm';
      const safeContentMm = is58 ? '46mm' : '67mm';
      const printableRollMm = is58 ? 43 : 63;
      const maxLogoW = shopQrCode
        ? Math.max(12, Math.min(thermalLogoDims.printMaxWidthMm, printableRollMm - qrCodeDims.printSizeMm - 3))
        : Math.min(thermalLogoDims.printMaxWidthMm, printableRollMm);
      return `
        @media print {
          @page {
            size: ${rollSize} !important;
            margin: 0mm !important;
          }
          #printable-receipt.thermal-format {
            width: ${safeContentMm} !important;
            max-width: ${safeContentMm} !important;
            min-width: ${safeContentMm} !important;
            margin: 0mm !important;
            padding: 1mm ${is58 ? '1.5mm' : '2mm'} !important;
            box-sizing: border-box !important;
            overflow: hidden !important;
          }
          #printable-receipt.thermal-format,
          #printable-receipt.thermal-format * {
            color: ${thermalDarkness.textColor} !important;
            -webkit-text-fill-color: ${thermalDarkness.textColor} !important;
            border-color: #000000 !important;
            font-weight: ${thermalDarkness.textWeight} !important;
            -webkit-text-stroke: ${thermalDarkness.textStroke} !important;
            text-shadow: ${thermalDarkness.textShadow} !important;
          }
          #printable-receipt.thermal-format h1,
          #printable-receipt.thermal-format h2,
          #printable-receipt.thermal-format h3,
          #printable-receipt.thermal-format th,
          #printable-receipt.thermal-format strong,
          #printable-receipt.thermal-format b,
          #printable-receipt.thermal-format .font-black,
          #printable-receipt.thermal-format .font-extrabold {
            font-weight: ${thermalDarkness.boldWeight} !important;
            -webkit-text-stroke: ${thermalDarkness.boldStroke} !important;
          }
          #printable-receipt img.thermal-shop-logo {
            height: auto !important;
            max-height: ${thermalLogoDims.printMaxHeightMm}mm !important;
            max-width: ${maxLogoW}mm !important;
            width: auto !important;
            object-fit: contain !important;
            filter: ${thermalDarkness.logoFilter} !important;
            image-rendering: ${thermalDarkness.logoCrispBw ? 'pixelated' : '-webkit-optimize-contrast'} !important;
          }
          #printable-receipt img.thermal-shop-qr {
            width: ${qrCodeDims.printSizeMm}mm !important;
            height: ${qrCodeDims.printSizeMm}mm !important;
            max-width: ${qrCodeDims.printSizeMm}mm !important;
            max-height: ${qrCodeDims.printSizeMm}mm !important;
            object-fit: contain !important;
            filter: ${thermalDarkness.qrFilter} !important;
            image-rendering: pixelated !important;
          }
          #printable-receipt img.thermal-vat-qr {
            width: ${is58 ? 32 : 36}mm !important;
            height: ${is58 ? 32 : 36}mm !important;
            max-width: ${is58 ? 32 : 36}mm !important;
            max-height: ${is58 ? 32 : 36}mm !important;
            background: #ffffff !important;
            border: none !important;
            object-fit: contain !important;
            image-rendering: pixelated !important;
          }
        }
      `;
    }
    return `
      @media print {
        @page {
          size: A4 portrait;
          margin: 7mm 8mm;
        }
      }
    `;
  }, [
    format,
    thermalRollWidth,
    shopQrCode,
    thermalLogoDims.printMaxWidthMm,
    thermalLogoDims.printMaxHeightMm,
    qrCodeDims.printSizeMm,
    thermalDarkness,
  ]);

  const isSale = !!sale;
  const docNumber = isSale ? sale.invoiceNumber : repairTicket?.ticketNumber;
  const customerName = (isSale ? sale.customerName : repairTicket?.customerPhone ? repairTicket?.customerName : repairTicket?.customerName) || 'Walk-in Customer';
  const customerPhone = isSale ? sale.customerPhone : repairTicket?.customerPhone;
  const invoiceStaffName = useMemo(
    () => resolveInvoiceStaffName(sale, state.salesmen),
    [sale, state.salesmen]
  );

  // Saved Shop Settings (Requirement 8: Shop Logo and Shop Details come from saved Settings)
  const shopName =
    invoiceSettings.shopName || invoiceSettings.storeName || currentBranch?.name || '';
  const shopTagline = invoiceSettings.tagline || '';
  const shopAddress =
    invoiceSettings.address || invoiceSettings.location || currentBranch?.location || '';
  const shopPhone = invoiceSettings.phone || currentBranch?.phone || '';
  const shopEmail = invoiceSettings.email || currentBranch?.email || '';
  const shopCr = invoiceSettings.crNumber || currentBranch?.crNumber || '';
  const saleVatPresentation = resolveSaleVatPresentation(sale, invoiceSettings);
  const isVatEnabled = isSale
    ? saleVatPresentation.isVatApplied
    : invoiceSettings.vatEnabled !== false && invoiceSettings.enableVat !== false;
  const shopVatNumber = isVatEnabled
    ? (invoiceSettings.vatNumber || '').trim()
    : '';
  const configuredTaxRate =
    normalizeVatRatePercent(invoiceSettings.taxRate ?? 10) || 10;
  const displayTaxRate = isSale
    ? saleVatPresentation.taxRatePercent
    : isVatEnabled
    ? configuredTaxRate
    : 0;
  const shopFooterText = (
    invoiceSettings.invoiceFooter ??
    invoiceSettings.receiptFooterText ??
    ''
  ).trim();
  const invoiceTermsText = (invoiceSettings.invoiceTermsAndConditions ?? '').trim();

  // Customer Profile Lookup (for CPR, email, address, and saved phone fallback)
  const customerInfo = useMemo(() => {
    if (sale?.customerId) {
      const found = state.customers?.find((c) => c.id === sale.customerId);
      if (found) return found;
    }
    if (customerName && customerName !== 'Walk-in Customer') {
      return state.customers?.find(
        (c) => c.name.toLowerCase() === customerName.toLowerCase() || (customerPhone && c.phone === customerPhone)
      );
    }
    return null;
  }, [sale, customerName, customerPhone, state.customers]);

  const invoiceSummary = useMemo(
    () => getInvoiceSummaryMetrics(sale, customerInfo, state.customers, state.sales),
    [sale, customerInfo, state.customers, state.sales]
  );

  // Resolved Customer WhatsApp Phone from Invoice or Customer Profile (Requirement 1 & 17)
  const resolvedCustomerPhone = useMemo(
    () => resolveCustomerWhatsAppPhone(sale, repairTicket, customerInfo, state.customers),
    [sale, repairTicket, customerInfo, state.customers]
  );

  const normalizedCustomerWhatsApp = useMemo(
    () => normalizeWhatsAppNumber(resolvedCustomerPhone),
    [resolvedCustomerPhone]
  );

  if (!sale && !repairTicket) return null;

  // Robust Date & Time extraction in 12-hour AM/PM format
  const formatDateTime = (dateStr?: string, createdAtStr?: string) => {
    const raw = (dateStr || createdAtStr || '').trim();
    if (!raw) {
      const now = new Date();
      const d = now.toISOString().split('T')[0];
      const t = getCurrentTime12h();
      return {
        date: d,
        time: t,
        full: `${d} ${t}`,
      };
    }

    const parts = splitDateTime12h(raw, '');
    if (parts.time) {
      return {
        date: parts.date,
        time: parts.time,
        full: `${parts.date} ${parts.time}`,
      };
    }

    const fallbackTime = createdAtStr
      ? formatTime12h(createdAtStr, '10:00 AM')
      : '10:00 AM';

    return {
      date: parts.date || raw,
      time: fallbackTime,
      full: `${parts.date || raw} ${fallbackTime}`,
    };
  };

  const invoiceDateTime = formatDateTime(isSale ? sale?.date : repairTicket?.receivedDate, isSale ? sale?.createdAt : undefined);

  // Shop-specific VAT Verification QR (Show verified VAT QR when VAT & VAT QR are enabled)
  const [vatQrDataUrl, setVatQrDataUrl] = useState<string | null>(null);
  const [vatQrMissingNotice, setVatQrMissingNotice] = useState<string | null>(null);
  useEffect(() => {
    let isMounted = true;
    if (isVatEnabled && isVatQrOptionEnabledForShop(invoiceSettings) && isSale && sale) {
      const normalizedSaleTaxRate = saleVatPresentation.taxRatePercent;

      const resolvedSaleShopId = (sale.shopId || currentBranch?.id || invoiceShopId || 'branch_1').trim();
      generateVatInvoiceQrResult({
        saleId: sale.id,
        shopId: resolvedSaleShopId,
        publicQrId: sale.publicQrId,
        publicQrToken: sale.publicQrToken,
        baseUrl: invoiceSettings?.publicInvoiceBaseUrl,
        sellerName: shopName,
        vatNumber: shopVatNumber,
        invoiceNumber: docNumber || '',
        invoiceDateTime: invoiceDateTime.full,
        items: (sale.items || []).map((item) => ({
          name: item.productName,
          quantity: Number(item.quantity) || 1,
          unitPrice: Number(item.unitPrice) || 0,
          discount: Number(item.discount || 0),
          total: Number(item.total ?? (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1)) || 0,
        })),
        subtotal: Number(sale.subtotal) || 0,
        discount: Number(sale.discount || 0),
        vatRate: normalizedSaleTaxRate,
        vatAmount: Number(sale.taxAmount || 0),
        totalWithVat: Number(sale.grandTotal) || 0,
        paidAmount: Number(sale.paidAmount || 0),
        dueAmount: Number(sale.dueAmount || 0),
      })
        .then((res) => {
          if (!isMounted) return;
          if (res.dataUrl) {
            setVatQrDataUrl(res.dataUrl);
            setVatQrMissingNotice(null);
            // Ensure this exact invoice & shop snapshot is published/up-to-date in Firestore for unauthenticated mobile scans
            publishPublicInvoiceForSale({
              sale,
              settings: invoiceSettings,
              branch: currentBranch,
              invoiceDateTimeFull: invoiceDateTime.full,
            }).catch(() => {});
          } else {
            setVatQrDataUrl(null);
            setVatQrMissingNotice(
              res.warningMessage || 'VAT QR unavailable: Configure Shop VAT settings.'
            );
          }
        })
        .catch(() => {
          if (!isMounted) return;
          setVatQrDataUrl(null);
          setVatQrMissingNotice(null);
        });
    } else {
      setVatQrDataUrl(null);
      setVatQrMissingNotice(null);
    }
    return () => {
      isMounted = false;
    };
  }, [
    isVatEnabled,
    invoiceSettings,
    isSale,
    sale,
    sale?.subtotal,
    sale?.discount,
    sale?.taxRate,
    sale?.taxAmount,
    sale?.grandTotal,
    sale?.paidAmount,
    sale?.dueAmount,
    sale?.customerName,
    sale?.invoiceNumber,
    sale?.items,
    configuredTaxRate,
    shopVatNumber,
    shopName,
    docNumber,
    invoiceDateTime.full,
  ]);

  // Formatted Payment Method information
  const getPaymentDetails = (
    method: string = 'cash',
    splitDetails?: { cash?: number; benefitPay?: number; card?: number },
    paidAmt?: number,
    dueAmt?: number
  ) => {
    const isPartial = (paidAmt || 0) > 0 && (dueAmt || 0) > 0;
    let base: { label: string; short: string; arabic: string };
    switch (method) {
      case 'benefit_pay':
        base = { label: 'BenefitPay (Fawri+ / QR)', short: 'BenefitPay', arabic: 'بنفت بي' };
        break;
      case 'cash':
        base = { label: 'Cash in Hand', short: 'Cash', arabic: 'نقداً' };
        break;
      case 'card':
        base = { label: 'Card (Debit / Credit POS)', short: 'Card POS', arabic: 'بطاقة مصرفية' };
        break;
      case 'customer_advance':
        base = { label: 'Customer Advance Deposit', short: 'Advance', arabic: 'رصيد مقدم' };
        break;
      case 'customer_credit':
        base = { label: 'Customer Credit / On Account', short: 'On Account (Credit)', arabic: 'آجل / على الحساب' };
        break;
      case 'split':
        if (splitDetails) {
          const parts: string[] = [];
          if (splitDetails.cash) parts.push(`Cash: ${formatBHD(splitDetails.cash)}`);
          if (splitDetails.benefitPay) parts.push(`Benefit: ${formatBHD(splitDetails.benefitPay)}`);
          if (splitDetails.card) parts.push(`Card: ${formatBHD(splitDetails.card)}`);
          base = { label: `Split: ${parts.join(' + ')}`, short: 'Split Payment', arabic: 'دفع مجزأ' };
        } else {
          base = { label: 'Split Payment', short: 'Split', arabic: 'دفع مجزأ' };
        }
        break;
      default:
        base = { label: method.replace('_', ' ').toUpperCase(), short: method.toUpperCase(), arabic: '' };
        break;
    }

    if (isPartial) {
      return {
        label: `Partial Payment (${base.short})`,
        short: `Partial (${base.short})`,
        arabic: 'دفع جزئي',
      };
    }
    return base;
  };

  const paymentInfo = getPaymentDetails(
    sale?.paymentMethod,
    sale?.splitDetails,
    sale?.paidAmount,
    sale?.dueAmount
  );

  // Dedicated 80mm Thermal Receipt Print (Uses saved Thermal Printer from Settings: Gainscha GA-E200I; never Barcode Printer or A4)
  const handlePrintThermal80mm = async (
    triggerSource: 'button' | 'ctrl+p' | 'auto-sale-print' = 'button'
  ) => {
    if (format !== 'thermal' || thermalRollWidth !== '80mm') {
      try {
        flushSync(() => {
          setFormat('thermal');
          setThermalRollWidth('80mm');
        });
      } catch {
        setFormat('thermal');
        setThermalRollWidth('80mm');
      }
    }

    const res = await executeThermal80mmPrint({
      docNumber: docNumber || 'Receipt',
      shopName,
      settings: invoiceSettings,
      trigger: triggerSource,
    });
    setShareSuccessNotice(
      triggerSource === 'ctrl+p'
        ? `Direct 80mm Thermal Print (Ctrl+P) routed to "${res.printerName}"`
        : `80mm Thermal Receipt routed to "${res.printerName}"`
    );
    setTimeout(() => setShareSuccessNotice(null), 4000);

    if (
      !silentExecution &&
      triggerSource === 'ctrl+p' &&
      invoiceSettings.whatsappAutoSendOnCtrlP &&
      canSendWhatsApp &&
      normalizedCustomerWhatsApp.isValid
    ) {
      triggerOneClickWhatsApp({ silentBackgroundOnly: true });
    }
  };

  // Dedicated Standard A4 Invoice Print (Kept completely separate from Thermal Print)
  const handlePrintA4Invoice = (triggerSource: 'button' | 'ctrl+p' = 'button') => {
    const runA4Print = () => {
      const origTitle = document.title;
      document.title = `A4_Invoice_${docNumber || 'Invoice'}_${shopName}`.replace(/[\s/\\:]+/g, '_');
      window.focus();
      window.print();
      setTimeout(() => {
        document.title = origTitle;
      }, 1000);
      setShareSuccessNotice(`Standard A4 Invoice sent to "${savedA4Printer}"`);
      setTimeout(() => setShareSuccessNotice(null), 4000);

      if (
        triggerSource === 'ctrl+p' &&
        invoiceSettings.whatsappAutoSendOnCtrlP &&
        canSendWhatsApp &&
        normalizedCustomerWhatsApp.isValid
      ) {
        triggerOneClickWhatsApp({ silentBackgroundOnly: true });
      }
    };

    if (format !== 'a4') {
      setFormat('a4');
      setTimeout(runA4Print, 120);
      return;
    }
    runA4Print();
  };

  const handlePrint = () => {
    if (format === 'a4') {
      handlePrintA4Invoice('button');
    } else {
      handlePrintThermal80mm('button');
    }
  };

  // Requirement E: For the existing "Save & Print" / "Sale & Print" workflow:
  // 1. First save the sale (completed before modal opens).
  // 2. Print the invoice directly to the saved thermal printer.
  // 3. After printing, if the customer has a saved phone number, dispatch WhatsApp seamlessly.
  // 4. When silentExecution is true (Desktop Ctrl+P), run invisibly offscreen and auto-close without opening a popup.
  useEffect(() => {
    const targetId = sale?.id || repairTicket?.id || docNumber;
    if ((autoPrintThermal || silentExecution) && targetId && autoPrintTriggeredRef.current !== targetId) {
      autoPrintTriggeredRef.current = targetId;
      setFormat('thermal');
      setThermalRollWidth('80mm');
      const delayMs = silentExecution ? 240 : 150;
      const timer = setTimeout(async () => {
        try {
          if (autoPrintThermal) {
            await handlePrintThermal80mm(silentExecution ? 'ctrl+p' : 'auto-sale-print');
          }
          if (normalizedCustomerWhatsApp.isValid && autoWhatsAppTriggeredRef.current !== targetId) {
            autoWhatsAppTriggeredRef.current = targetId;
            await triggerOneClickWhatsApp(
              silentExecution ? { silentBackgroundOnly: true } : undefined
            );
          } else if (silentExecution && autoSendWhatsApp && !normalizedCustomerWhatsApp.isValid) {
            emitWhatsAppToast('error', 'WhatsApp Send Failed');
          }
        } finally {
          if (silentExecution) {
            onClose();
          }
        }
      }, delayMs);
      return () => clearTimeout(timer);
    }
  }, [autoPrintThermal, autoSendWhatsApp, silentExecution, sale?.id, repairTicket?.id, docNumber, normalizedCustomerWhatsApp.isValid]);

  // Invoice Edit Mode Handlers (Requirements B.25 & B.26: F2 edits quantity, F4 removes item & returns stock)
  const handleUpdateInvoiceItemQty = (idx: number, newQty: number) => {
    if (!isAdmin || !sale || sale.status === 'refunded') return;
    const clampedQty = Math.max(1, newQty);
    const updatedItems = sale.items.map((it, i) => {
      if (i !== idx) return it;
      const price = Number(it.unitPrice) || 0;
      const updated = recalculateSaleItemWithDiscount(it, clampedQty, price);
      return {
        ...it,
        quantity: clampedQty,
        ...updated,
      };
    });
    const res = storage.updateSaleItems(sale.id, updatedItems);
    if (res.success) {
      setShareSuccessNotice(`Updated "${sale.items[idx]?.productName}" quantity to ${clampedQty} (stock synced)`);
      setTimeout(() => setShareSuccessNotice(null), 3500);
    }
  };

  const handleRemoveInvoiceItem = (idx: number) => {
    if (!isAdmin || !sale || sale.status === 'refunded') return;
    const removedItem = sale.items[idx];
    if (!removedItem) return;
    setItemIndexToRemove(idx);
  };

  const handleConfirmRemoveInvoiceItem = () => {
    if (
      itemIndexToRemove === null ||
      !isAdmin ||
      !sale ||
      sale.status === 'refunded' ||
      isRemovingItem ||
      removingItemRef.current
    ) {
      return;
    }
    const idx = itemIndexToRemove;
    const removedItem = sale.items[idx];
    if (!removedItem) {
      setItemIndexToRemove(null);
      return;
    }
    removingItemRef.current = true;
    setIsRemovingItem(true);
    try {
      const updatedItems = sale.items.filter((_, i) => i !== idx);
      const res = storage.updateSaleItems(sale.id, updatedItems);
      if (res.success) {
        setIsEditMode(true);
        setSelectedItemIndex((prev) =>
          Math.max(0, Math.min(prev, Math.max(0, updatedItems.length - 1)))
        );
        setShareSuccessNotice(
          `Removed "${removedItem.productName}" (Qty ${removedItem.quantity}) and returned +${removedItem.quantity} pcs to Inventory`
        );
        setTimeout(() => setShareSuccessNotice(null), 4000);
        setItemIndexToRemove(null);
      }
    } finally {
      removingItemRef.current = false;
      setIsRemovingItem(false);
    }
  };

  const handleAddProductToInvoice = (product: Product, qtyToAdd: number = 1) => {
    if (!isAdmin || !sale || sale.status === 'refunded') return;
    const cleanQty = Math.max(1, Number(qtyToAdd) || 1);

    let imeiList: string[] = [];
    if (product.hasImei || product.isImeiTracked) {
      const availableImeis = (state.product_imei || []).filter(
        (im) =>
          im.status === 'in_stock' &&
          (im.productId === product.id ||
            (im.productName && im.productName.toLowerCase() === product.name.toLowerCase()))
      );
      if (availableImeis.length > 0) {
        imeiList = availableImeis.slice(0, cleanQty).map((im) => im.imei1);
      }
    }

    const currentItems = [...sale.items];
    const existingIdx = currentItems.findIndex(
      (it) =>
        (it.productId === product.id || it.productName.toLowerCase() === product.name.toLowerCase()) &&
        (!it.imeiNumbers || it.imeiNumbers.length === 0) &&
        imeiList.length === 0
    );

    let updatedItems: SaleItem[];
    if (existingIdx >= 0) {
      updatedItems = currentItems.map((it, i) => {
        if (i !== existingIdx) return it;
        const nextQty = (it.quantity || 1) + cleanQty;
        const price = Number(it.unitPrice) || Number(product.sellingPrice) || 0;
        const recalc = recalculateSaleItemWithDiscount(it, nextQty, price);
        return {
          ...it,
          quantity: nextQty,
          ...recalc,
        };
      });
    } else {
      const rawSellingPrice = Math.max(0, Number(product.sellingPrice) || 0);
      const isSaleVatOn = saleVatPresentation.isVatApplied && saleVatPresentation.taxRatePercent > 0;
      const pricing = isSaleVatOn
        ? invoiceSettings.pricesIncludeTax === true
          ? {
              unitPrice: computeConsignmentSellingVat({
                enteredSellingPrice: rawSellingPrice,
                sellingVatApplicable: true,
                sellingVatMode: 'inclusive',
                vatRate: saleVatPresentation.taxRatePercent,
                shopVatEnabled: true,
              }).sellingPriceExclVat,
              vatApplicable: true,
              taxRate: saleVatPresentation.taxRatePercent,
              sellingVatMode: 'inclusive' as const,
            }
          : {
              unitPrice: roundBHD(rawSellingPrice),
              vatApplicable: true,
              taxRate: saleVatPresentation.taxRatePercent,
              sellingVatMode: 'exclusive' as const,
            }
        : {
            unitPrice: roundBHD(rawSellingPrice),
            vatApplicable: false,
            taxRate: 0,
            sellingVatMode: 'exempt' as const,
          };
      const unitCost = Number(product.costPrice) || 0;
      const lineSub = roundBHD(pricing.unitPrice * cleanQty);
      const newItem: SaleItem = {
        productId: product.id,
        productName: product.name,
        sku: product.sku || product.code,
        category: product.category || 'accessories',
        unitCost,
        unitPrice: pricing.unitPrice,
        quantity: cleanQty,
        subtotal: lineSub,
        discount: 0,
        total: lineSub,
        vatApplicable: pricing.vatApplicable,
        taxRate: pricing.taxRate,
        sellingVatMode: pricing.sellingVatMode,
        imeiNumbers: imeiList,
        warranty: product.warranty?.trim() || undefined,
      };
      updatedItems = [...currentItems, newItem];
    }

    const res = storage.updateSaleItems(sale.id, updatedItems);
    if (res.success) {
      setSelectedItemIndex(updatedItems.length - 1);
      setAddItemSearch('');
      setSelectedAddProductId('');
      setAddItemQty(1);
      setShareSuccessNotice(
        `Added "${product.name}" (Qty ${cleanQty}) to ${sale.invoiceNumber} and deducted ${cleanQty} pcs from Inventory`
      );
      setTimeout(() => setShareSuccessNotice(null), 4000);
    }
  };

  // Direct Print & Invoice Keyboard Shortcuts (Requirements B.23, B.24, B.25, B.26):
  // - Ctrl + P = Direct 80mm Thermal Print using saved Thermal Printer (Gainscha GA-E200I). Must NEVER print A4.
  // - Ctrl + W = Send Invoice on WhatsApp through existing WhatsApp workflow.
  // - F2 = Edit selected item's quantity in Invoice Edit Mode.
  // - F4 = Remove selected item from invoice and safely return its sold quantity to Inventory.
  useEffect(() => {
    if (!sale && !repairTicket) return;
    const handleModalKeyDown = (e: KeyboardEvent) => {
      if (emailModalOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setEmailModalOpen(false);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P' || e.code === 'KeyP')) {
        if (!canPrintThermal80 && !canPrintPdf) return;
        e.preventDefault();
        e.stopPropagation();
        if (format === 'a4' && canPrintPdf) {
          handlePrintA4Invoice('ctrl+p');
        } else if (canPrintThermal80) {
          handlePrintThermal80mm('ctrl+p');
        } else {
          handlePrintA4Invoice('ctrl+p');
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'w' || e.key === 'W' || e.code === 'KeyW')) {
        if (!canSendWhatsApp) {
          setMissingPhoneWarning('WhatsApp Invoice Sending is not enabled on this shop\'s subscription plan.');
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        handleWhatsAppClick();
        return;
      }
      if (isAdmin && canEditRefundInvoice && sale && sale.status !== 'refunded' && sale.items.length > 0) {
        if (e.key === 'F2') {
          e.preventDefault();
          e.stopPropagation();
          const targetIdx = Math.min(Math.max(0, selectedItemIndex), sale.items.length - 1);
          setSelectedItemIndex(targetIdx);
          setIsEditMode(true);
          setTimeout(() => {
            const inputEl = qtyInputRefs.current[targetIdx];
            if (inputEl) {
              inputEl.focus();
              inputEl.select();
            }
          }, 30);
          return;
        }
        if (e.key === 'F4') {
          e.preventDefault();
          e.stopPropagation();
          const targetIdx = Math.min(Math.max(0, selectedItemIndex), sale.items.length - 1);
          handleRemoveInvoiceItem(targetIdx);
          return;
        }
      }
    };
    window.addEventListener('keydown', handleModalKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleModalKeyDown, { capture: true });
  }, [
    sale,
    repairTicket,
    format,
    thermalRollWidth,
    invoiceSettings,
    selectedItemIndex,
    normalizedCustomerWhatsApp.isValid,
    isAdmin,
  ]);

  const handleSavePdf = async () => {
    if (isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    setShowPdfHint(true);
    try {
      const blob = await generateInvoicePdfBlob({
        sale,
        repairTicket,
        settings: invoiceSettings,
        customerInfo,
        customers: state.customers,
        sales: state.sales,
        salesmen: state.salesmen,
        format,
        thermalRollWidth,
        invoiceDateTime,
        paymentInfo,
      });
      const formatSuffix = format === 'thermal' ? `_${thermalRollWidth}` : '_A4';
      const filename = `${isSale ? 'Invoice' : 'Repair'}_${docNumber || 'Document'}${formatSuffix}.pdf`.replace(
        /[\s/\\:]+/g,
        '_'
      );
      downloadPdfBlob(blob, filename);
      setShareSuccessNotice(`PDF downloaded (${filename})`);
      setTimeout(() => setShareSuccessNotice(null), 4000);
    } catch (err) {
      console.error('PDF generation failed, falling back to print dialog:', err);
      handlePrint();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Reusable Formatted Text for Sharing & Copying (Uses saved Settings)
  const generateShareText = (): string => {
    const shop = shopName;
    const contactLine = [
      shopPhone ? `Tel: ${shopPhone}` : '',
      shopEmail ? `Email: ${shopEmail}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const address = shopAddress;
    const crVatParts = [
      shopCr ? `CR: ${shopCr}` : '',
      isVatEnabled && shopVatNumber ? `VAT TRN: ${shopVatNumber}` : '',
    ].filter(Boolean);
    const crVat = crVatParts.join(' | ');
    const customMsg1 = (invoiceSettings.whatsappCustomMessage1 || '').trim();
    const customMsg = formatStructuredWhatsAppCustomBlock(
      invoiceSettings.whatsappCustomMessage,
      invoiceSettings.whatsappInstagram,
      invoiceSettings.whatsappLocation
    );

    if (isSale && sale) {
      const itemsList = sale.items
        .map(
          (it, idx) =>
            `${idx + 1}. *${it.productName}*\n` +
            `   Qty: ${it.quantity} @ ${formatBHD(it.unitPrice)} = ${formatBHD(it.total)}` +
            (it.discount && it.discount > 0 ? ` (Discount: -${formatBHD(it.discount)})` : '') +
            (it.imeiNumbers && it.imeiNumbers.length > 0
              ? `\n   IMEI: ${it.imeiNumbers.join(', ')}`
              : '') +
            (it.warranty ? `\n   Warranty: ${it.warranty} (Verified ✓)` : '')
        )
        .join('\n');

      const isVatActive = isVatEnabled && sale.taxAmount > 0;
      const vatText = isVatActive
        ? `VAT (${displayTaxRate}% Included): ${formatBHD(sale.taxAmount)}`
        : `VAT (0% Exempt): ${formatBHD(sale.taxAmount || 0)}`;

      return (
        (customMsg1 ? `${customMsg1}\n\n` : '') +
        (shop ? `🧾 *${shop}*\n` : '') +
        `*${isVatActive ? 'Simplified Tax Invoice / فاتورة ضريبية مبسطة' : 'Sales Invoice / فاتورة مبيعات'}*\n` +
        (address ? `${address}\n` : '') +
        (contactLine ? `${contactLine}\n` : '') +
        (crVat ? `${crVat}\n` : '') +
        `----------------------------------------\n` +
        `Invoice No: ${sale.invoiceNumber}\n` +
        `Date: ${invoiceDateTime.date} | Time: ${invoiceDateTime.time}\n` +
        `Customer: ${customerName}\n` +
        (customerPhone ? `Contact: ${customerPhone}\n` : '') +
        (customerInfo?.cprNumber ? `CPR: ${customerInfo.cprNumber}\n` : '') +
        `Staff / Salesman: ${invoiceStaffName}\n` +
        `----------------------------------------\n` +
        `ITEMS / الأصناف:\n${itemsList}\n` +
        `----------------------------------------\n` +
        `Subtotal: ${formatBHD(sale.subtotal)}\n` +
        (sale.discount > 0 ? `Discount: -${formatBHD(sale.discount)}\n` : '') +
        `${vatText}\n` +
        ((sale.additionalCharges || 0) > 0
          ? `${(sale.additionalChargesLabel || '').trim() || 'Additional Charges'}: +${formatBHD(sale.additionalCharges!)}\n`
          : '') +
        `*Grand Total / المجموع: ${formatBHD(sale.grandTotal)}*\n` +
        `Payment: ${paymentInfo.label}\n` +
        `Paid: ${formatBHD(sale.paidAmount)}\n` +
        (sale.dueAmount > 0
          ? `*Due Balance: ${formatBHD(sale.dueAmount)}*\n`
          : `Due Balance: 0.000 BHD (Settled in Full)\n`) +
        (sanitizeCustomerNotes(sale.notes) ? `Notes: ${sanitizeCustomerNotes(sale.notes)}\n` : '') +
        (warrantyRemarkGroups.length > 0
          ? `----------------------------------------\n${formatOriginalInvoiceRemarkLines(warrantyRemarkGroups).join('\n')}\n`
          : '') +
        `----------------------------------------\n` +
        `*Thank you for shopping with us! / شكراً لتسوقكم معنا*\n` +
        `${shopFooterText}` +
        (customMsg ? `\n\n${customMsg}` : '')
      );
    } else if (repairTicket) {
      const fin = getRepairFinancials(repairTicket);
      const partsList =
        repairTicket.spareParts && repairTicket.spareParts.length > 0
          ? '\nSpare Parts:\n' +
            repairTicket.spareParts
              .map(
                (sp) =>
                  `• ${sp.partName} x${sp.quantity || 1} (${formatBHD(
                    (Number(sp.costPrice ?? sp.chargedPrice ?? 0)) * (Number(sp.quantity) || 1)
                  )})`
              )
              .join('\n')
          : '\nSpare Parts: None (0.000 BD)';

      return (
        (customMsg1 ? `${customMsg1}\n\n` : '') +
        (shop ? `🔧 *${shop}*\n` : '') +
        `*Repair Job Ticket / سند استلام صيانة*\n` +
        (address ? `${address}\n` : '') +
        (contactLine ? `${contactLine}\n` : '') +
        (crVat ? `${crVat}\n` : '') +
        `----------------------------------------\n` +
        `Repair ID: ${repairTicket.ticketNumber}\n` +
        `Date/Time: ${invoiceDateTime.date} ${invoiceDateTime.time}\n` +
        `Repair Status: ${(repairTicket.status || 'received').replace(/_/g, ' ').toUpperCase()}\n` +
        `Customer: ${customerName}\n` +
        (customerPhone ? `Phone: ${customerPhone}\n` : '') +
        `Brand: ${repairTicket.deviceBrand || 'N/A'}\n` +
        `Model: ${repairTicket.deviceModel || 'N/A'}\n` +
        `IMEI: ${repairTicket.deviceImei || repairTicket.imeiOrSerial || 'N/A'}\n` +
        `Device Color: ${repairTicket.deviceColor || 'N/A'}\n` +
        `Passcode: ${repairTicket.devicePasscode || repairTicket.passcode || 'None'}\n` +
        `Customer Issue: ${repairTicket.issueDescription}\n` +
        `Technician: ${repairTicket.technicianName || 'Unassigned'}\n` +
        `Notes: ${repairTicket.technicianNotes || repairTicket.notes || 'None'}` +
        partsList +
        `\n----------------------------------------\n` +
        `Estimated Cost: ${formatBHD(repairTicket.estimatedCost ?? fin.laborCost)}\n` +
        `Spare Parts: ${formatBHD(fin.partsCost)}\n` +
        `Labor: ${formatBHD(fin.laborCost)}\n` +
        `Final Cost: ${formatBHD(fin.repairTotal)}\n` +
        `Advance: ${formatBHD(fin.advancePaid)}\n` +
        `*Balance: ${formatBHD(fin.balanceDue)}*\n` +
        `----------------------------------------\n` +
        `${shopFooterText}\n` +
        `Thank you for trusting our repair services!` +
        (customMsg ? `\n\n${customMsg}` : '')
      );
    }
    return '';
  };

  const handleCopyText = async () => {
    if (!canWhatsAppNormalText) {
      setMissingPhoneWarning('Normal WhatsApp Text Message is disabled on this shop\'s subscription plan.');
      return;
    }
    try {
      const text = buildWhatsAppInvoiceMessage({
        sale,
        repairTicket,
        settings: invoiceSettings,
        customerInfo,
        salesmenList: state.salesmen,
        invoiceDateTime,
        paymentInfo,
        shopId: invoiceShopId,
        featureAccess: {
          allowNormalText: canWhatsAppNormalText,
          allowCustomTemplates: canCustomTemplates,
        },
      });
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setShareSuccessNotice('Invoice message copied to clipboard!');
      setTimeout(() => {
        setCopied(false);
        setShareSuccessNotice(null);
      }, 3000);
      setShareMenuOpen(false);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  // One-Click Vyapar-Style WhatsApp Invoice Send (Requirements 1 - 19)
  const triggerOneClickWhatsApp = async (options?: {
    overridePhone?: string;
    isTestToShop?: boolean;
    silentBackgroundOnly?: boolean;
  }) => {
    if (!canSendWhatsApp) {
      if (!options?.silentBackgroundOnly) {
        setMissingPhoneWarning('WhatsApp Invoice Sending is disabled on this shop\'s current subscription plan.');
      }
      return;
    }
    if (isSendingWhatsApp) return;
    setIsSendingWhatsApp(true);
    if (!options?.silentBackgroundOnly) {
      setMissingPhoneWarning(null);
    }

    try {
      const result = await executeOneClickWhatsAppSend({
        sale,
        repairTicket,
        settings: invoiceSettings,
        customerInfo,
        customersList: state.customers,
        salesList: state.sales,
        salesmenList: state.salesmen,
        format,
        thermalRollWidth,
        invoiceDateTime,
        paymentInfo,
        overridePhone: options?.overridePhone,
        isTestToShop: options?.isTestToShop,
        shopId: invoiceShopId,
        silentBackgroundOnly: options?.silentBackgroundOnly,
        featureAccess: {
          allowSendInvoice: canSendWhatsApp,
          allowNormalText: canWhatsAppNormalText,
          allowCtrlVPng: canCtrlVPng,
          allowPdfImageAttachment: canPdfImageAttachment,
          allowCustomTemplates: canCustomTemplates,
          allowCloudApi: canCloudApi,
        },
      });

      if (result.status === 'skipped_offline_qr') {
        if (options?.silentBackgroundOnly) {
          emitWhatsAppToast('error', 'WhatsApp Send Failed');
        }
        return;
      }

      if (result.status === 'error') {
        if (options?.silentBackgroundOnly) {
          emitWhatsAppToast('error', 'WhatsApp Send Failed');
        } else {
          setMissingPhoneWarning(result.errorMessage || 'WhatsApp dispatch is restricted for this shop.');
        }
        return;
      }

      if (result.status === 'missing_phone') {
        if (options?.silentBackgroundOnly) {
          emitWhatsAppToast('error', 'WhatsApp Send Failed');
          return;
        }
        const clearMsg =
          result.errorMessage ||
          `No WhatsApp or phone number is saved for "${customerName}". Please enter a valid WhatsApp number below to send this invoice.`;
        setMissingPhoneWarning(clearMsg);
        setManualPhoneInput('');
        setShowWhatsAppPhonePrompt(true);
        return;
      }

      if (result.record) {
        setLastWhatsAppDispatch(result.record);
        setPreparedPdfBlob(result.pdfBlob || null);
        setPreparedImageBlob(result.imageBlob || null);
        if (result.imageBlob && typeof URL !== 'undefined' && URL.createObjectURL) {
          setPreparedImageUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(result.imageBlob!);
          });
        } else {
          setPreparedImageUrl(null);
        }

        if (
          options?.silentBackgroundOnly ||
          result.record.deliveryMode === 'desktop_qr_silent' ||
          result.record.deliveryMode === 'cloud_api_direct'
        ) {
          emitWhatsAppToast('success', 'WhatsApp Sent Successfully');
        }

        const modeLabel =
          result.record.deliveryMode === 'desktop_qr_silent'
            ? `WhatsApp PNG sent silently in background to ${result.record.recipientDisplay}!`
            : result.record.deliveryMode === 'cloud_api_direct'
            ? `Sent directly via Official WhatsApp Cloud API to ${result.record.recipientDisplay}`
            : `WhatsApp chat opened for ${result.record.recipientDisplay} • Invoice PDF (${result.record.pdfFilename}) & Image prepared!`;
        setShareSuccessNotice(modeLabel);
        setTimeout(() => setShareSuccessNotice(null), 6000);
      }
    } catch (err) {
      console.error('WhatsApp send error:', err);
      if (options?.silentBackgroundOnly) {
        emitWhatsAppToast('error', 'WhatsApp Send Failed');
      } else {
        setMissingPhoneWarning('Unable to prepare WhatsApp invoice. Please check the phone number and try again.');
      }
    } finally {
      setIsSendingWhatsApp(false);
    }
  };

  // Dedicated One-Click "Send Invoice on WhatsApp" Button Click Handler (Requirements 1, 2, 12, 17, 18)
  const handleWhatsAppClick = () => {
    if (normalizedCustomerWhatsApp.isValid) {
      triggerOneClickWhatsApp();
    } else {
      const warnMsg = `No WhatsApp/phone number is saved for ${customerName}. Please enter a valid WhatsApp number to send Invoice ${docNumber}.`;
      setMissingPhoneWarning(warnMsg);
      setManualPhoneInput('');
      setShowWhatsAppPhonePrompt(true);
    }
  };

  // Dedicated Test Send to Shop's Saved WhatsApp Test Number (Requirements 6 & 7)
  const savedShopTestPhone = (invoiceSettings.whatsappBusinessPhone ?? '').trim();
  const handleTestWhatsAppToShop = () => {
    setShareMenuOpen(false);
    setShowWhatsAppPhonePrompt(false);
    if (!savedShopTestPhone) {
      setMissingPhoneWarning(
        'No WhatsApp Test Number is saved in Settings. Please save a test WhatsApp number in Settings first.'
      );
      setTimeout(() => setMissingPhoneWarning(null), 4500);
      return;
    }
    triggerOneClickWhatsApp({ isTestToShop: true });
  };

  // Trigger autoSendWhatsApp when opened via "Sale & WhatsApp"
  useEffect(() => {
    const targetId = sale?.id || repairTicket?.id || docNumber;
    if (autoSendWhatsApp && targetId && autoWhatsAppTriggeredRef.current !== targetId) {
      autoWhatsAppTriggeredRef.current = targetId;
      const timer = setTimeout(() => {
        if (normalizedCustomerWhatsApp.isValid) {
          triggerOneClickWhatsApp();
        } else {
          setMissingPhoneWarning(
            `No WhatsApp/phone number is saved for ${customerName}. Enter a WhatsApp number below to complete sending Invoice ${docNumber}.`
          );
          setManualPhoneInput('');
          setShowWhatsAppPhonePrompt(true);
        }
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [autoSendWhatsApp, sale?.id, repairTicket?.id, docNumber, normalizedCustomerWhatsApp.isValid]);

  const handleDownloadPreparedImage = () => {
    if (!preparedImageBlob) return;
    const filename = `Invoice_${docNumber || 'Receipt'}.png`.replace(/[\s/\\:]+/g, '_');
    downloadPdfBlob(preparedImageBlob, filename);
    setShareSuccessNotice(`Invoice Image (${filename}) downloaded!`);
    setTimeout(() => setShareSuccessNotice(null), 4000);
  };

  const handleSaveWhatsAppApiSettings = () => {
    storage.updateSettings({
      whatsappApiEnabled: waApiEnabledInput,
      whatsappPhoneNumberId: waPhoneIdInput.trim(),
      whatsappAccessToken: waTokenInput.trim(),
    });
    setShowWhatsAppApiModal(false);
    setShareSuccessNotice(
      waApiEnabledInput && waPhoneIdInput.trim() && waTokenInput.trim()
        ? 'Official WhatsApp Business Cloud API authorized & enabled for 1-click direct send!'
        : 'WhatsApp settings saved (using 1-click instant WhatsApp chat + auto-prepared PDF).'
    );
    setTimeout(() => setShareSuccessNotice(null), 4500);
  };

  // Dedicated Share Button Click Handler (Real PDF File + Native Share Sheet / Fallback)
  const handleShareClick = async () => {
    const text = generateShareText();
    const docTitle = `${shopName} - ${isSale ? 'Invoice' : 'Repair Ticket'} ${docNumber}`;
    const formatSuffix = format === 'thermal' ? `_${thermalRollWidth}` : '_A4';
    const filename = `${isSale ? 'Invoice' : 'Repair'}_${docNumber || 'Document'}${formatSuffix}.pdf`.replace(
      /[\s/\\:]+/g,
      '_'
    );

    let pdfBlob: Blob | null = null;
    try {
      pdfBlob = await generateInvoicePdfBlob({
        sale,
        repairTicket,
        settings: invoiceSettings,
        customerInfo,
        customers: state.customers,
        sales: state.sales,
        salesmen: state.salesmen,
        format,
        thermalRollWidth,
        invoiceDateTime,
        paymentInfo,
      });
    } catch (err) {
      console.error('Failed to build PDF for share:', err);
    }

    // 1. Try sharing the real generated PDF file via Web Share API
    if (navigator.share) {
      if (pdfBlob && navigator.canShare) {
        try {
          const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
          if (navigator.canShare({ files: [pdfFile] })) {
            await navigator.share({
              title: docTitle,
              text: `${docTitle}\nTotal: ${formatBHD(isSale && sale ? sale.grandTotal : repairTicket?.finalCost || 0)}`,
              files: [pdfFile],
            });
            setShareSuccessNotice('Invoice PDF file shared successfully!');
            setTimeout(() => setShareSuccessNotice(null), 3000);
            return;
          }
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
        }
      }

      // 2. Share formatted invoice text via system share sheet
      try {
        await navigator.share({
          title: docTitle,
          text: text,
        });
        setShareSuccessNotice('Invoice shared successfully!');
        setTimeout(() => setShareSuccessNotice(null), 3000);
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    // 3. Desktop / iframe fallback: Download the PDF file AND copy text to clipboard
    if (pdfBlob) {
      downloadPdfBlob(pdfBlob, filename);
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard error if restricted
    }
    setCopied(true);
    setShareSuccessNotice(
      pdfBlob
        ? `Invoice PDF (${filename}) downloaded & summary copied to clipboard!`
        : 'Invoice details copied to clipboard!'
    );
    setTimeout(() => {
      setCopied(false);
      setShareSuccessNotice(null);
    }, 3500);
  };

  return createPortal(
    <div
      className={
        silentExecution
          ? 'print-portal-root fixed -left-[9999px] top-0 opacity-0 pointer-events-none w-[90mm] overflow-visible print:static print:opacity-100 print:w-full'
          : 'print-portal-root'
      }
    >
      <div className="print-modal-overlay fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto print:static print:block print:p-0 print:m-0 print:overflow-visible print:bg-transparent print:h-auto print:max-h-none print:w-full">
        <style dangerouslySetInnerHTML={{ __html: dynamicPrintStyles }} />
        <div
          className={`print-modal-container bg-white rounded-2xl shadow-2xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 my-4 transition-all duration-200 print:static print:block print:p-0 print:m-0 print:overflow-visible print:border-none print:shadow-none print:rounded-none print:w-full print:max-w-none print:h-auto print:max-h-none ${
            format === 'a4' ? 'max-w-4xl' : 'max-w-xl'
          }`}
        >
        {/* Controls Toolbar (hidden during print) */}
        <div className="bg-slate-900 text-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-blue-500/20 text-blue-400 shrink-0">
              <Printer className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <span className="font-bold text-xs sm:text-sm block truncate">
                {isSale ? 'Tax Invoice & Sales Receipt' : 'Repair Job Ticket & Invoice'}
              </span>
              <span className="text-[10px] text-slate-400 font-mono block truncate">
                Doc #{docNumber} • {format === 'thermal' ? `Thermal Printer: ${savedThermalPrinter}` : `A4 Printer: ${savedA4Printer}`}
              </span>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            {/* Paper Format Toggle */}
            <div className="bg-slate-800 p-1 rounded-lg flex items-center text-xs">
              <button
                type="button"
                onClick={() => {
                  setFormat('thermal');
                  setThermalRollWidth('80mm');
                }}
                className={`px-2.5 sm:px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                  format === 'thermal'
                    ? 'bg-blue-600 text-white shadow-xs font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                80mm Thermal POS
              </button>
              <button
                type="button"
                onClick={() => setFormat('a4')}
                className={`px-2.5 sm:px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                  format === 'a4'
                    ? 'bg-blue-600 text-white shadow-xs font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Standard (A4)
              </button>
            </div>

            {/* Thermal Roll Width Selector (80mm / 58mm) */}
            {format === 'thermal' && (
              <div className="bg-slate-800 p-0.5 rounded-lg flex items-center text-[11px] border border-slate-700">
                <button
                  type="button"
                  onClick={() => setThermalRollWidth('80mm')}
                  className={`px-2 py-0.5 rounded font-medium transition-all ${
                    thermalRollWidth === '80mm'
                      ? 'bg-slate-700 text-white font-bold shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Standard 80mm POS Receipt Roll"
                >
                  80mm
                </button>
                {canPrintThermal58 && (
                  <button
                    type="button"
                    onClick={() => setThermalRollWidth('58mm')}
                    className={`px-2 py-0.5 rounded font-medium transition-all ${
                      thermalRollWidth === '58mm'
                        ? 'bg-slate-700 text-white font-bold shadow-xs'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Compact 58mm Mobile POS Roll"
                  >
                    58mm
                  </button>
                )}
              </div>
            )}

            {/* Quick Invoice Theme Selector (gated by custom branding when restricted) */}
            {canCustomBranding && (
            <div className="bg-slate-800 p-0.5 rounded-lg flex items-center gap-1 border border-slate-700">
              {(
                ['green', 'blue', 'white', 'slate', 'classic'] as InvoiceThemeOption[]
              ).map((themeKey) => {
                const p = INVOICE_THEME_PALETTES[themeKey];
                const isActiveTheme = invoiceTheme.id === themeKey;
                return (
                  <button
                    key={themeKey}
                    type="button"
                    onClick={() => storage.updateSettings({ invoiceTheme: themeKey })}
                    title={`Theme: ${p.label} (${p.description})`}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                      isActiveTheme
                        ? 'bg-slate-700 text-white ring-1 ring-white/40'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                      style={{ backgroundColor: p.swatchColor }}
                    />
                    <span className="hidden lg:inline">{p.label}</span>
                  </button>
                );
              })}
            </div>
            )}
            {/* Prominent One-Click "Send Invoice on WhatsApp" Button */}
            {canSendWhatsApp && (
            <button
              type="button"
              id="btn-send-invoice-whatsapp"
              onClick={handleWhatsAppClick}
              disabled={isSendingWhatsApp}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer"
              title={
                normalizedCustomerWhatsApp.isValid
                  ? `One-click send Invoice + PDF to ${customerName} (${normalizedCustomerWhatsApp.displayPhone})`
                  : `Send Invoice on WhatsApp (no phone saved for ${customerName})`
              }
            >
              <MessageCircle className="w-3.5 h-3.5 fill-current" />
              <span>
                {isSendingWhatsApp
                  ? 'Preparing PDF...'
                  : normalizedCustomerWhatsApp.isValid
                  ? `Send Invoice on WhatsApp (${normalizedCustomerWhatsApp.displayPhone})`
                  : 'Send Invoice on WhatsApp'}
              </span>
            </button>
            )}

            {canSendWhatsApp && Boolean(invoiceSettings.whatsappConnected) && (
              <span
                className="hidden xl:inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-950/70 text-emerald-300 border border-emerald-700/50 text-[10.5px] font-mono font-bold"
                title={`Shop WhatsApp is linked: ${invoiceSettings.whatsappConnectedPhone || invoiceSettings.whatsappBusinessPhone || ''}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>Linked: {invoiceSettings.whatsappConnectedPhone || invoiceSettings.whatsappBusinessPhone}</span>
              </span>
            )}

            {/* Prominent Share Button */}
            <button
              type="button"
              onClick={handleShareClick}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-colors shadow-xs cursor-pointer"
              title="Share invoice PDF or summary via device share sheet / options"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>

            {/* More Share & WhatsApp API Options dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShareMenuOpen(!shareMenuOpen)}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs transition-colors border border-slate-700 shadow-xs cursor-pointer"
                title="More WhatsApp & sharing options"
              >
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden md:inline text-[11px]">Options</span>
              </button>

              {/* Share Dropdown Popover */}
              {shareMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 py-1.5 z-50 animate-in fade-in zoom-in-95">
                  <div className="px-3 py-1.5 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    WhatsApp &amp; Share Options
                  </div>
                  {canSendWhatsApp && (
                    <button
                      type="button"
                      onClick={() => {
                        setShareMenuOpen(false);
                        handleWhatsAppClick();
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-semibold hover:bg-emerald-50 text-emerald-700 flex items-center gap-2 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      <span>
                        Send to Customer (
                        {normalizedCustomerWhatsApp.isValid
                          ? normalizedCustomerWhatsApp.displayPhone
                          : 'No Phone Saved'}
                        )
                      </span>
                    </button>
                  )}
                  {canSendWhatsApp && savedShopTestPhone && (
                    <button
                      type="button"
                      onClick={handleTestWhatsAppToShop}
                      className="w-full px-3 py-2 text-left text-xs font-medium hover:bg-teal-50 text-teal-800 flex items-center gap-2 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5 text-teal-600" />
                      <span>Test Send to Shop ({savedShopTestPhone})</span>
                    </button>
                  )}
                  {canCloudApi && (
                    <button
                      type="button"
                      onClick={() => {
                        setShareMenuOpen(false);
                        setShowWhatsAppApiModal(true);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 text-slate-700 flex items-center gap-2 transition-colors"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                      <span>Official WhatsApp Business API Login</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShareMenuOpen(false);
                      handleShareClick();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 text-slate-700 flex items-center gap-2 transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Device Share Sheet / PDF</span>
                  </button>
                  {canWhatsAppNormalText && (
                    <button
                      type="button"
                      onClick={handleCopyText}
                      className="w-full px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 text-slate-700 flex items-center gap-2 transition-colors"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      <span>{copied ? 'Copied to Clipboard!' : 'Copy Invoice Message'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Silent Background Email (PDF Attachment) Button */}
            <button
              type="button"
              id="btn-send-invoice-email"
              onClick={() => setEmailModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer"
              title="Send A4 PDF via Shop Email (silent background SMTP on Desktop App)"
            >
              <Mail className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Email (PDF)</span>
              <span className="sm:hidden">Email</span>
            </button>

            {/* Save as PDF Button */}
            {canPrintPdf && (
              <button
                type="button"
                onClick={handleSavePdf}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-colors shadow-xs"
                title="Save or export invoice as PDF via browser print dialog"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Save as PDF</span>
                <span className="sm:hidden">PDF</span>
              </button>
            )}

            {/* Separate 80mm Thermal Print vs A4 Invoice Print Buttons */}
            {canPrintThermal80 && (
              <button
                type="button"
                id="btn-print-80mm-thermal"
                onClick={() => handlePrintThermal80mm('button')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer"
                title={`Print 80mm Thermal Receipt on ${savedThermalPrinter} (Ctrl+P)`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print 80mm Thermal (Ctrl+P)</span>
              </button>
            )}

            {canPrintPdf && (
              <button
                type="button"
                id="btn-print-a4-invoice"
                onClick={() => handlePrintA4Invoice('button')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-semibold text-xs transition-colors shadow-xs cursor-pointer border border-slate-600"
                title={`Print Standard A4 Invoice on ${savedA4Printer}`}
              >
                <FileText className="w-3.5 h-3.5 text-blue-300" />
                <span>Print A4</span>
              </button>
            )}

            {isAdmin && canEditRefundInvoice && isSale && sale && sale.status !== 'refunded' && (
              <button
                type="button"
                id="btn-toggle-invoice-edit-mode"
                onClick={() => setIsEditMode((prev) => !prev)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-xs transition-colors shadow-xs cursor-pointer border ${
                  isEditMode
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700'
                }`}
                title="Edit Invoice Items (F2: Edit Qty, F4: Remove Item & Return Stock, + Add Item)"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isEditMode ? 'Done Editing' : 'Edit Invoice (F2/F4)'}</span>
              </button>
            )}

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Close modal"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Admin Edit Invoice Bar (Add / Replace Item & Live Totals) */}
        {isAdmin && isSale && sale && sale.status !== 'refunded' && (isEditMode || sale.items.length === 0) && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 text-xs print:hidden space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-amber-950 flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-amber-700" />
                <span>Editing Invoice {sale.invoiceNumber} (Same Invoice #)</span>
                <span className="text-[11px] font-normal text-amber-800">
                  • F2 = Edit Selected Qty • F4 = Remove Selected Item &amp; Return Stock
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-700">
                Sales: <strong>{formatBHD(sale.grandTotal)}</strong> • COGS: <strong>{formatBHD(getSaleCost(sale))}</strong> • Profit: <strong className="text-emerald-700">{formatBHD(getSaleProfit(sale))}</strong> • Paid: <strong className="text-emerald-700">{formatBHD(sale.paidAmount)}</strong> • Due: <strong className="text-amber-800">{formatBHD(sale.dueAmount)}</strong>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                value={selectedAddProductId}
                onChange={(e) => setSelectedAddProductId(e.target.value)}
                className="flex-1 px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-amber-500 focus:outline-none"
              >
                <option value="">-- Select Inventory Item to Add to Invoice --</option>
                {availableProductsForEdit.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Stock: {p.stock} | {formatBHD(p.sellingPrice)})
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-amber-900">Qty:</span>
                <input
                  type="number"
                  min="1"
                  value={addItemQty}
                  onChange={(e) => setAddItemQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-16 px-2 py-1.5 bg-white border border-amber-300 rounded-lg text-center font-mono font-bold text-xs"
                />
                <button
                  type="button"
                  disabled={!selectedAddProductId}
                  onClick={() => {
                    const prod = state.products.find((p) => p.id === selectedAddProductId);
                    if (prod) {
                      handleAddProductToInvoice(prod, addItemQty);
                    }
                  }}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={addItemSearch}
                onChange={(e) => setAddItemSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredAddProducts.length > 0) {
                    e.preventDefault();
                    handleAddProductToInvoice(filteredAddProducts[0], addItemQty);
                  }
                }}
                placeholder="Or search item name / barcode (e.g. Adapter, Cable) and press Enter or click + Add..."
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            {addItemSearch.trim().length > 0 && (
              <div className="max-h-28 overflow-y-auto divide-y divide-slate-100 bg-white border border-amber-200 rounded-lg">
                {filteredAddProducts.map((p) => (
                  <div
                    key={p.id}
                    className="p-2 flex items-center justify-between hover:bg-blue-50/50 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{p.name}</span>
                      <span className="ml-2 text-[10px] font-mono text-slate-500">
                        Stock: {p.stock} pcs • {formatBHD(p.sellingPrice)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddProductToInvoice(p, addItemQty)}
                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-md text-[11px] cursor-pointer"
                    >
                      + Add (Qty {addItemQty})
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* PDF Hint Banner */}
        {showPdfHint && (
          <div className="bg-blue-50 border-b border-blue-200 px-4 py-2 flex items-center justify-between gap-2 text-xs text-blue-800 print:hidden animate-in fade-in">
            <div className="flex items-center gap-2 flex-wrap">
              <AlertCircle className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                PDF file downloaded automatically! You can also use{' '}
                <button
                  type="button"
                  onClick={handlePrint}
                  className="underline font-bold text-blue-700 hover:text-blue-900 cursor-pointer"
                >
                  System Print / Save as PDF
                </button>
                .
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPdfHint(false)}
              className="text-blue-500 hover:text-blue-700 font-bold ml-2"
            >
              ✕
            </button>
          </div>
        )}

        {/* Copied or Share Toast Banner */}
        {(copied || shareSuccessNotice) && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 flex items-center justify-between text-xs text-emerald-800 font-medium print:hidden animate-in fade-in">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{shareSuccessNotice || 'Invoice details copied to clipboard successfully!'}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCopied(false);
                setShareSuccessNotice(null);
              }}
              className="text-emerald-600 hover:text-emerald-800 text-xs font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* Invoice Edit Mode Panel (Requirements B.25 & B.26: F2 edits quantity, F4 removes item & returns stock) */}
        {isSale && sale && isEditMode && sale.status !== 'refunded' && (
          <div
            id="invoice-edit-mode-panel"
            className="bg-amber-50/90 border-b border-amber-300 px-4 py-3 space-y-2.5 text-xs print:hidden animate-in fade-in"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="font-extrabold text-amber-950">
                  Invoice Edit Mode ({sale.invoiceNumber})
                </span>
                <span className="text-[11px] text-amber-800">
                  • Select an item row: press <kbd className="px-1.5 py-0.5 bg-white border border-amber-300 rounded font-mono font-bold">F2</kbd> to edit Qty or <kbd className="px-1.5 py-0.5 bg-white border border-amber-300 rounded font-mono font-bold">F4</kbd> to remove &amp; return stock to Inventory
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsEditMode(false)}
                className="px-2.5 py-1 rounded-lg bg-amber-200/80 hover:bg-amber-300 text-amber-950 font-bold text-[11px] cursor-pointer"
              >
                Close Edit Mode
              </button>
            </div>

            <div className="bg-white rounded-xl border border-amber-200 overflow-hidden shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-amber-100/60 text-amber-950 text-[11px] font-bold border-b border-amber-200">
                  <tr>
                    <th className="py-1.5 px-2.5 w-10 text-center">#</th>
                    <th className="py-1.5 px-3">Item Description</th>
                    <th className="py-1.5 px-3 w-36 text-center">Qty (F2)</th>
                    <th className="py-1.5 px-3 w-28 text-right">Rate</th>
                    <th className="py-1.5 px-3 w-28 text-right">Total</th>
                    <th className="py-1.5 px-2.5 w-24 text-center">Remove (F4)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sale.items.map((item, idx) => (
                    <tr
                      key={`${item.productId}-${idx}`}
                      onClick={() => setSelectedItemIndex(idx)}
                      className={`cursor-pointer transition-colors ${
                        selectedItemIndex === idx
                          ? 'bg-blue-50/90 ring-1 ring-inset ring-blue-300'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-1.5 px-2.5 text-center font-mono text-slate-500 font-bold">
                        {idx + 1}
                      </td>
                      <td className="py-1.5 px-3 font-bold text-slate-900">
                        {item.productName}
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedItemIndex(idx);
                              handleUpdateInvoiceItemQty(idx, item.quantity - 1);
                            }}
                            className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                          >
                            -
                          </button>
                          <input
                            ref={(el) => {
                              qtyInputRefs.current[idx] = el;
                            }}
                            type="number"
                            min="1"
                            value={item.quantity}
                            onFocus={() => setSelectedItemIndex(idx)}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (!isNaN(val) && val >= 1) {
                                handleUpdateInvoiceItemQty(idx, val);
                              }
                            }}
                            className="w-14 py-0.5 text-center font-mono font-bold text-xs border border-slate-300 rounded focus:border-blue-500 focus:ring-2 focus:ring-blue-400 focus:outline-hidden"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedItemIndex(idx);
                              handleUpdateInvoiceItemQty(idx, item.quantity + 1);
                            }}
                            className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono text-slate-600">
                        {formatBHD(item.unitPrice)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono font-bold text-slate-900">
                        {formatBHD(item.total)}
                      </td>
                      <td className="py-1.5 px-2.5 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedItemIndex(idx);
                            handleRemoveInvoiceItem(idx);
                          }}
                          className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white font-bold text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer"
                          title="Remove item & return quantity to Inventory (F4)"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Clear Missing Phone Warning Banner (Requirement 18: If a customer has no WhatsApp/phone number, show a clear message instead of failing) */}
        {missingPhoneWarning && (
          <div
            id="whatsapp-missing-phone-banner"
            className="bg-amber-50 border-b border-amber-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 font-semibold print:hidden animate-in fade-in"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{missingPhoneWarning}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowWhatsAppPhonePrompt(true)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
              >
                Enter Customer Number
              </button>
              <button
                type="button"
                onClick={() => setMissingPhoneWarning(null)}
                className="text-amber-700 hover:text-amber-950 font-bold"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* One-Click WhatsApp Dispatch Verification & Attachment Bar (Requirements 4, 5, 6, 11, 16, 17) */}
        {lastWhatsAppDispatch && (
          <div
            id="whatsapp-dispatch-verification-bar"
            className="bg-emerald-950 text-emerald-50 border-b border-emerald-800 px-4 py-2.5 space-y-2.5 text-xs print:hidden animate-in fade-in"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 shrink-0">
                  <MessageCircle className="w-4 h-4 fill-current" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-white">
                      {lastWhatsAppDispatch.isTestToShop
                        ? `Test Invoice Prepared for Shop WhatsApp: ${lastWhatsAppDispatch.recipientDisplay}`
                        : `WhatsApp Invoice Prepared for ${lastWhatsAppDispatch.customerName}: ${lastWhatsAppDispatch.recipientDisplay}`}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-800/90 text-emerald-200 font-mono text-[10px] border border-emerald-600">
                      Recipient ID: {lastWhatsAppDispatch.recipientDigits}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-900/80 text-blue-200 font-mono text-[10px] border border-blue-700">
                      PDF: {lastWhatsAppDispatch.pdfFilename}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-300/90 mt-0.5 truncate">
                    {lastWhatsAppDispatch.deliveryMode === 'desktop_qr_silent'
                      ? `Sent silently in background (PNG + message) via Desktop WhatsApp QR Linked Device (ID: ${lastWhatsAppDispatch.cloudApiMessageId || 'OK'}).`
                      : lastWhatsAppDispatch.deliveryMode === 'cloud_api_direct'
                      ? `Sent directly via Official WhatsApp Business API (Message ID: ${lastWhatsAppDispatch.cloudApiMessageId}).`
                      : `Direct customer chat opened with pre-filled invoice message. PDF downloaded (${Math.max(1, Math.round(lastWhatsAppDispatch.pdfSizeBytes / 1024))} KB)${
                          lastWhatsAppDispatch.imageCopiedToClipboard
                            ? ' & clear Invoice Image copied to clipboard (press Ctrl+V in WhatsApp to attach image).'
                            : ' & clear Invoice Image ready.'
                        }`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canPdfImageAttachment && preparedPdfBlob && (
                  <button
                    type="button"
                    onClick={() => downloadPdfBlob(preparedPdfBlob, lastWhatsAppDispatch.pdfFilename)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-white font-semibold text-[11px] flex items-center gap-1 border border-emerald-600 cursor-pointer"
                    title="Download prepared Invoice PDF attachment"
                  >
                    <Download className="w-3 h-3" />
                    <span>PDF Attachment</span>
                  </button>
                )}
                {canPdfImageAttachment && preparedImageBlob && (
                  <button
                    type="button"
                    onClick={handleDownloadPreparedImage}
                    className="px-2.5 py-1 rounded-lg bg-teal-800 hover:bg-teal-700 text-white font-semibold text-[11px] flex items-center gap-1 border border-teal-600 cursor-pointer"
                    title="Download clear Invoice PNG Image attachment"
                  >
                    <Download className="w-3 h-3" />
                    <span>Invoice Image (PNG)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openExternalUrlSafely(lastWhatsAppDispatch.whatsappUrl)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                  title="Re-open direct customer WhatsApp chat"
                >
                  <Send className="w-3 h-3" />
                  <span>Open Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLastWhatsAppDispatch(null)}
                  className="p-1 text-emerald-300 hover:text-white"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Prepared WhatsApp Message & Invoice Image Preview */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-emerald-800/80">
              <div className="bg-emerald-900/50 rounded-xl p-2.5 border border-emerald-800">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">
                  Prepared WhatsApp Message (Invoice Details + Saved Custom Message)
                </div>
                <div
                  id="whatsapp-dispatch-message-preview"
                  className="text-[10.5px] font-mono text-emerald-50 whitespace-pre-wrap break-words max-h-36 overflow-y-auto leading-relaxed"
                >
                  {lastWhatsAppDispatch.messagePreview.split('\n').map((line, idx) => {
                    const isInstaLine = /^instagram\s*:/i.test(line.trim());
                    return (
                      <React.Fragment key={idx}>
                        {idx > 0 && '\n'}
                        {isInstaLine ? (
                          <span className="inline-flex items-center gap-1 align-middle">
                            <svg
                              className="w-3.5 h-3.5 shrink-0 inline-block"
                              viewBox="0 0 24 24"
                              fill="none"
                              xmlns="http://www.w3.org/2000/svg"
                            >
                              <defs>
                                <linearGradient
                                  id={`ig-dispatch-preview-${idx}`}
                                  x1="2"
                                  y1="22"
                                  x2="22"
                                  y2="2"
                                  gradientUnits="userSpaceOnUse"
                                >
                                  <stop offset="0%" stopColor="#feda75" />
                                  <stop offset="25%" stopColor="#fa7e1e" />
                                  <stop offset="50%" stopColor="#d62976" />
                                  <stop offset="75%" stopColor="#962fbf" />
                                  <stop offset="100%" stopColor="#4f5bd5" />
                                </linearGradient>
                              </defs>
                              <rect
                                x="2"
                                y="2"
                                width="20"
                                height="20"
                                rx="5.5"
                                fill={`url(#ig-dispatch-preview-${idx})`}
                              />
                              <rect
                                x="5"
                                y="5"
                                width="14"
                                height="14"
                                rx="4"
                                stroke="#ffffff"
                                strokeWidth="1.75"
                              />
                              <circle cx="12" cy="12" r="3.2" stroke="#ffffff" strokeWidth="1.75" />
                              <circle cx="16.2" cy="7.8" r="1" fill="#ffffff" />
                            </svg>
                            <span>{line.replace(/^[📸📷]\s*/, '')}</span>
                          </span>
                        ) : (
                          line
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
              {preparedImageUrl && (
                <div className="bg-emerald-900/50 rounded-xl p-2.5 border border-emerald-800 flex flex-col">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">
                    Prepared WhatsApp Invoice Image Attachment
                  </div>
                  <div className="bg-white rounded-lg p-1.5 max-h-36 overflow-y-auto flex justify-center">
                    <img
                      id="whatsapp-dispatch-image-preview"
                      src={preparedImageUrl}
                      alt="Prepared WhatsApp Invoice"
                      className="max-h-32 w-auto object-contain rounded"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Thermal Logo & QR Size Quick Bar (Thermal Print Only - Hidden on Print) */}
        {format === 'thermal' && (
          <div className="bg-slate-800/95 border-t border-slate-700 px-3.5 py-2 text-[11px] text-slate-200 flex flex-wrap items-center justify-between gap-3 print:hidden">
            {/* Logo Size Selector: Small / Medium / Large / Custom */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-slate-300">Thermal Logo Size:</span>
              {(['small', 'medium', 'large', 'custom'] as ThermalLogoSizeOption[]).map((sz) => {
                const active = (invoiceSettings.thermalLogoSize || 'medium') === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() =>
                      storage.updateSettings(
                        {
                          thermalLogoSize: sz,
                          thermalLogoCustomWidthMm: invoiceSettings.thermalLogoCustomWidthMm || 44,
                          thermalLogoCustomHeightMm: invoiceSettings.thermalLogoCustomHeightMm || 18,
                        },
                        invoiceShopId
                      )
                    }
                    className={`px-2 py-0.5 rounded font-bold capitalize transition-all cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'bg-slate-700/70 text-slate-300 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
              {(invoiceSettings.thermalLogoSize || 'medium') === 'custom' && (
                <div className="flex items-center gap-1 ml-1 bg-slate-900/90 px-2 py-0.5 rounded border border-slate-600">
                  <span className="text-[10px] text-slate-400">W:</span>
                  <input
                    type="number"
                    min={12}
                    max={72}
                    value={invoiceSettings.thermalLogoCustomWidthMm || 44}
                    onChange={(e) => {
                      const w = Math.min(72, Math.max(12, Number(e.target.value) || 44));
                      storage.updateSettings(
                        {
                          thermalLogoSize: 'custom',
                          thermalLogoCustomWidthMm: w,
                        },
                        invoiceShopId
                      );
                    }}
                    className="w-11 bg-slate-800 border border-slate-600 rounded px-1 py-0.5 text-center font-mono font-bold text-white text-[10px]"
                  />
                  <span className="text-[10px] text-slate-400">× H:</span>
                  <input
                    type="number"
                    min={6}
                    max={45}
                    value={invoiceSettings.thermalLogoCustomHeightMm || 18}
                    onChange={(e) => {
                      const h = Math.min(45, Math.max(6, Number(e.target.value) || 18));
                      storage.updateSettings(
                        {
                          thermalLogoSize: 'custom',
                          thermalLogoCustomHeightMm: h,
                        },
                        invoiceShopId
                      );
                    }}
                    className="w-11 bg-slate-800 border border-slate-600 rounded px-1 py-0.5 text-center font-mono font-bold text-white text-[10px]"
                  />
                  <span className="text-[10px] text-slate-400">mm</span>
                </div>
              )}
            </div>

            {/* QR Size Selector: Small / Medium / Large / Custom */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-slate-300">Thermal QR Size:</span>
              {(['small', 'medium', 'large', 'custom'] as QrCodeSizeOption[]).map((sz) => {
                const active =
                  (invoiceSettings.qrCodeSize || invoiceSettings.thermalQrSize || 'medium') === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() =>
                      storage.updateSettings(
                        {
                          qrCodeSize: sz,
                          thermalQrSize: sz,
                          thermalQrCustomSizeMm: invoiceSettings.thermalQrCustomSizeMm || 24,
                        },
                        invoiceShopId
                      )
                    }
                    className={`px-2 py-0.5 rounded font-bold capitalize transition-all cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'bg-slate-700/70 text-slate-300 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
              {(invoiceSettings.qrCodeSize || invoiceSettings.thermalQrSize || 'medium') ===
                'custom' && (
                <div className="flex items-center gap-1 ml-1 bg-slate-900/90 px-2 py-0.5 rounded border border-slate-600">
                  <span className="text-[10px] text-slate-400">Size:</span>
                  <input
                    type="number"
                    min={10}
                    max={48}
                    value={invoiceSettings.thermalQrCustomSizeMm || 24}
                    onChange={(e) => {
                      const s = Math.min(48, Math.max(10, Number(e.target.value) || 24));
                      storage.updateSettings(
                        {
                          qrCodeSize: 'custom',
                          thermalQrSize: 'custom',
                          thermalQrCustomSizeMm: s,
                        },
                        invoiceShopId
                      );
                    }}
                    className="w-11 bg-slate-800 border border-slate-600 rounded px-1 py-0.5 text-center font-mono font-bold text-white text-[10px]"
                  />
                  <span className="text-[10px] text-slate-400">mm</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Paper Canvas Scroll Area */}
        <div className="print-modal-scroll p-3 sm:p-6 bg-slate-100 flex justify-center max-h-[78vh] overflow-y-auto print:static print:block print:p-0 print:m-0 print:overflow-visible print:bg-transparent print:h-auto print:max-h-none print:w-full">
          {/* ========================================================= */}
          {/* 1. THERMAL LAYOUT (80mm & 58mm - Gainscha GA-E200I Sharp) */}
          {/* ========================================================= */}
          {format === 'thermal' && (() => {
            const rawCustName = (isSale ? sale?.customerName : repairTicket?.customerName)?.trim() || '';
            const rawCustPhone = (
              (isSale ? sale?.customerPhone : repairTicket?.customerPhone) ||
              customerInfo?.phone ||
              ''
            ).trim();
            const isInvalidPhone =
              !rawCustPhone ||
              rawCustPhone.toLowerCase() === 'n/a' ||
              rawCustPhone.toLowerCase() === 'none' ||
              rawCustPhone === '-';
            const thermalCustomerPhone = isInvalidPhone ? '' : rawCustPhone;
            const isGenericWalkIn =
              !rawCustName ||
              rawCustName.toLowerCase() === 'walk-in customer' ||
              rawCustName.toLowerCase() === 'walk-in customer (general)' ||
              rawCustName.toLowerCase() === 'walk in customer' ||
              rawCustName.toLowerCase() === 'walk-in' ||
              rawCustName.toLowerCase() === 'n/a' ||
              rawCustName.toLowerCase() === 'none' ||
              (thermalCustomerPhone !== '' && rawCustName === thermalCustomerPhone);
            const thermalCustomerName = isGenericWalkIn ? '' : rawCustName;
            const thermalSalesmanName =
              (isSale
                ? invoiceStaffName
                : repairTicket?.technicianName || invoiceStaffName)?.trim() || 'Counter Staff';

            return (
              <div
                id="printable-receipt"
                data-printer-model={savedThermalPrinter}
                data-paper-width={thermalRollWidth}
                style={
                  {
                    '--thermal-logo-filter': thermalDarkness.logoFilter,
                    '--thermal-qr-filter': thermalDarkness.qrFilter,
                    '--thermal-text-color': thermalDarkness.textColor,
                    '--thermal-text-weight': String(thermalDarkness.textWeight),
                    '--thermal-bold-weight': String(thermalDarkness.boldWeight),
                    '--thermal-text-stroke': thermalDarkness.textStroke,
                    '--thermal-bold-stroke': thermalDarkness.boldStroke,
                    '--thermal-text-shadow': thermalDarkness.textShadow,
                  } as React.CSSProperties
                }
                className={`thermal-format ${
                  thermalRollWidth === '58mm'
                    ? 'roll-58mm w-[58mm] max-w-[58mm] min-w-[58mm] px-1.5 py-1'
                    : 'roll-80mm w-[80mm] max-w-[80mm] min-w-[80mm] px-2 py-1'
                } bg-white rounded-lg font-sans text-black font-bold text-xs h-auto min-h-0 overflow-x-hidden overflow-y-visible box-border border-2 border-black leading-[1.15] print:p-0 print:border-none print:shadow-none print:rounded-none`}
              >
                {/* Store Brand & Contact Information (Compact) */}
                <div className="text-center pb-0.5 border-b border-black border-dashed print-avoid-break leading-[1.15]">
                  {/* Store Logo & Optional QR Code ("Scan To Pay") */}
                  {shopQrCode ? (
                    <div className="flex items-center justify-between gap-1 mb-0.5 px-0.5">
                      <div className="flex items-center justify-start min-w-0 flex-1">
                        {shopLogo && (
                          <img
                            src={shopLogo}
                            alt={shopName}
                            className="thermal-shop-logo object-contain"
                            style={{
                              height: 'auto',
                              maxHeight: `${thermalLogoDims.screenHeightPx}px`,
                              maxWidth: `${Math.max(
                                44,
                                Math.min(
                                  thermalLogoDims.screenMaxWidthPx,
                                  (thermalRollWidth === '58mm' ? 180 : 250) - qrCodeDims.screenSizePx - 10
                                )
                              )}px`,
                              width: 'auto',
                              filter: thermalDarkness.logoFilter,
                              imageRendering: thermalDarkness.logoCrispBw ? 'pixelated' : 'auto',
                            }}
                          />
                        )}
                      </div>
                      <div className="flex flex-col items-center shrink-0">
                        <img
                          src={shopQrCode}
                          alt="Scan To Pay QR"
                          className="thermal-shop-qr object-contain bg-white p-0.5 rounded border-2 border-black"
                          style={{
                            width: `${qrCodeDims.screenSizePx}px`,
                            height: `${qrCodeDims.screenSizePx}px`,
                            maxWidth: `${qrCodeDims.screenSizePx}px`,
                            maxHeight: `${qrCodeDims.screenSizePx}px`,
                            filter: thermalDarkness.qrFilter,
                            imageRendering: 'pixelated',
                          }}
                        />
                        <span className="text-[8px] font-black uppercase tracking-wider text-black mt-0.5 leading-none">
                          Scan To Pay
                        </span>
                      </div>
                    </div>
                  ) : (
                    shopLogo && (
                      <div className="flex justify-center mb-0.5">
                        <img
                          src={shopLogo}
                          alt={shopName}
                          className="thermal-shop-logo object-contain mx-auto"
                          style={{
                            height: 'auto',
                            maxHeight: `${thermalLogoDims.screenHeightPx}px`,
                            maxWidth: `${Math.min(
                              thermalLogoDims.screenMaxWidthPx,
                              thermalRollWidth === '58mm' ? 175 : 250
                            )}px`,
                            width: 'auto',
                            filter: thermalDarkness.logoFilter,
                            imageRendering: thermalDarkness.logoCrispBw ? 'pixelated' : 'auto',
                          }}
                        />
                      </div>
                    )
                  )}
                  {shopName && (
                    <h2 className="text-[13px] font-black tracking-tight break-words [overflow-wrap:anywhere] uppercase text-black leading-[1.1]">
                      {shopName}
                    </h2>
                  )}
                  {shopTagline && (
                    <div className="text-[9px] font-bold text-black break-words [overflow-wrap:anywhere] leading-[1.1]">
                      {shopTagline}
                    </div>
                  )}
                  {shopAddress && (
                    <div className="text-[9px] font-bold text-black break-words [overflow-wrap:anywhere] leading-[1.1]">
                      {shopAddress}
                    </div>
                  )}
                  {(shopPhone || shopEmail) && (
                    <div className="text-[9px] font-black text-black font-mono flex flex-wrap items-center justify-center gap-x-2 leading-[1.1]">
                      {shopPhone && (
                        <span className="inline-flex items-center gap-0.5">
                          <Phone className="w-2.5 h-2.5 text-black shrink-0 fill-black stroke-[2.5]" />
                          <span>Tel: {shopPhone}</span>
                        </span>
                      )}
                      {shopEmail && <span>Email: {shopEmail}</span>}
                    </div>
                  )}

                  {/* Bahrain Commercial & Tax Registration Details */}
                  {(shopCr || (isVatEnabled && shopVatNumber)) && (
                    <div
                      className={`mt-0.5 pt-0.5 border-t border-black ${
                        shopCr && isVatEnabled && shopVatNumber
                          ? 'grid grid-cols-2 gap-1 text-left'
                          : 'text-center'
                      } text-[9px] text-black font-mono font-black leading-[1.1]`}
                    >
                      {shopCr && (
                        <div className="break-all min-w-0">
                          CR: <span className="font-black text-black">{shopCr}</span>
                        </div>
                      )}
                      {isVatEnabled && shopVatNumber && (
                        <div className={`break-all min-w-0 ${shopCr ? 'text-right' : 'text-center'}`}>
                          VAT: <span className="font-black text-black">{shopVatNumber}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-0.5 inline-block px-1.5 py-0 rounded font-black text-[9px] uppercase tracking-wider break-words border border-black text-black bg-white leading-[1.15]">
                    {isSale
                      ? sale?.invoiceType === 'repair'
                        ? 'فاتورة صيانة / REPAIR INVOICE'
                        : isVatEnabled
                        ? 'فاتورة ضريبية مبسطة / TAX INVOICE'
                        : 'فاتورة مبيعات / SALES INVOICE'
                      : 'سند استلام صيانة / REPAIR TICKET'}
                  </div>
                </div>

                {/* Document Metadata (Always: Invoice No, Date, Time, Salesman Name + Conditional Customer) */}
                <div className="py-0.5 border-b border-black border-dashed text-[9.5px] space-y-0 leading-[1.2] print-avoid-break">
                  <div className="flex items-start justify-between gap-1 min-w-0">
                    <span className="text-black font-black shrink-0">Invoice No:</span>
                    <span className="font-mono font-black text-black text-right break-all min-w-0">
                      {docNumber}
                    </span>
                  </div>
                  {isSale && sale?.invoiceType === 'repair' && sale.repairTicketNumber && (
                    <div className="flex items-start justify-between gap-1 min-w-0">
                      <span className="text-black font-black shrink-0">Repair Ticket ID:</span>
                      <span className="font-mono font-black text-black text-right break-all min-w-0">
                        {sale.repairTicketNumber}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <span className="text-black font-black">
                      Date: <span className="font-mono font-black">{invoiceDateTime.date}</span>
                    </span>
                    <span className="text-black font-black text-right">
                      Time: <span className="font-mono font-black">{invoiceDateTime.time}</span>
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-1 min-w-0">
                    <span className="text-black font-black shrink-0">Salesman Name:</span>
                    <span className="text-black font-black text-right break-words [overflow-wrap:anywhere] min-w-0 flex-1">
                      {thermalSalesmanName}
                    </span>
                  </div>
                  {thermalCustomerName && thermalCustomerPhone ? (
                    <div className="flex items-start justify-between gap-1 min-w-0">
                      <span className="text-black font-black break-words [overflow-wrap:anywhere] min-w-0">
                        Customer: {thermalCustomerName}
                      </span>
                      <span className="font-mono font-black text-black text-right shrink-0">
                        Tel.: {thermalCustomerPhone}
                      </span>
                    </div>
                  ) : thermalCustomerPhone ? (
                    <div className="flex items-start justify-between gap-1 min-w-0">
                      <span className="text-black font-black shrink-0">Tel.:</span>
                      <span className="font-mono font-black text-black text-right break-all min-w-0">
                        {thermalCustomerPhone}
                      </span>
                    </div>
                  ) : thermalCustomerName ? (
                    <div className="flex items-start justify-between gap-1 min-w-0">
                      <span className="text-black font-black shrink-0">Customer:</span>
                      <span className="font-black text-black text-right break-words [overflow-wrap:anywhere] min-w-0 flex-1">
                        {thermalCustomerName}
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* If SALE: Items Table (Strictly bounded compact thermal table-fixed) */}
                {isSale && sale && (
                  <div className="py-0.5 border-b border-black border-dashed leading-[1.15]">
                    <table className="w-full table-fixed border-collapse text-left">
                      {isVatEnabled ? (
                        <>
                          <thead>
                            <tr className="text-[7.5px] font-black text-black border-b border-black leading-[1.15]">
                              <th className="py-1 pr-1 w-[24%] text-left text-black font-black">Item Name</th>
                              <th className="py-1 px-0.5 w-[8%] text-center text-black font-black">Qty</th>
                              <th className="py-1 px-0.5 w-[16%] text-right text-black font-black">Unit/Price</th>
                              <th className="py-1 px-0.5 w-[15%] text-right text-black font-black">VAT/{displayTaxRate}%</th>
                              <th className="py-1 px-0.5 w-[18%] text-right text-black font-black">Unit/Incld VAT</th>
                              <th className="py-1 pl-0.5 w-[19%] text-right text-black font-black">Total Incld VAT</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sale.items.map((item, idx) => {
                              const unitRate = Number(item.unitPrice) || 0;
                              const normalizedItemRate = normalizeVatRatePercent(item.taxRate);
                              const itemTaxRate =
                                item.vatApplicable === false || item.taxRate === 0
                                  ? 0
                                  : normalizedItemRate > 0
                                  ? normalizedItemRate
                                  : displayTaxRate || 0;
                              const taxFraction = itemTaxRate / 100;
                              const unitVat = Number((unitRate * taxFraction).toFixed(3));
                              const includeVatUnitRate = Number((unitRate + unitVat).toFixed(3));
                              const disp = getSaleItemDiscountDisplay(item, itemTaxRate);
                              const isLastItem = idx === sale.items.length - 1;
                              const rowBorderCls = isLastItem ? '' : 'border-b border-black';

                              return (
                                <React.Fragment key={idx}>
                                  <tr className={`text-[8.5px] ${!disp.hasDiscount ? rowBorderCls : ''}`}>
                                    <td className="py-0.5 pr-1 align-top break-words [overflow-wrap:anywhere] min-w-0 leading-[1.1]">
                                      <div className="font-black text-black leading-[1.1] break-words [overflow-wrap:anywhere]">
                                        {item.productName}
                                      </div>
                                      {item.warranty && (
                                        <div className="leading-[1.1] break-words [overflow-wrap:anywhere]">
                                          <span className="inline-flex items-center gap-0.5 text-[8px] font-black text-black">
                                            <span>Warranty: {item.warranty} ✓</span>
                                          </span>
                                        </div>
                                      )}
                                      {item.imeiNumbers && item.imeiNumbers.length > 0 && (
                                        <div className="text-[8px] font-mono text-black break-all [overflow-wrap:anywhere] font-black leading-[1.1]">
                                          IMEI: {item.imeiNumbers.join(', ')}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-0.5 px-0.5 text-center font-mono font-black align-top text-black">
                                      {item.quantity}
                                    </td>
                                    <td className="py-0.5 px-0.5 text-right font-mono font-black align-top text-black">
                                      {unitRate.toFixed(3)}
                                    </td>
                                    <td className="py-0.5 px-0.5 text-right font-mono font-black align-top text-black">
                                      {unitVat.toFixed(3)}
                                    </td>
                                    <td className="py-0.5 px-0.5 text-right font-mono font-black align-top text-black">
                                      {includeVatUnitRate.toFixed(3)}
                                    </td>
                                    <td className="py-0.5 pl-0.5 text-right font-mono font-black text-black align-top">
                                      {(disp.hasDiscount ? disp.grossIncVat : disp.netIncVat).toFixed(3)}
                                    </td>
                                  </tr>
                                  {disp.hasDiscount && (
                                    <>
                                      <tr className="text-[8px]">
                                        <td colSpan={4} className="pl-2.5 pr-1 py-0 text-black font-black leading-[1.15]">
                                          <div className="flex items-center justify-between gap-1">
                                            <span>{disp.discountLabel}</span>
                                            <span>:</span>
                                          </div>
                                        </td>
                                        <td colSpan={2} className="py-0 pl-0.5 text-right font-mono font-black text-black leading-[1.15]">
                                          -{disp.discountIncVat.toFixed(3)}
                                        </td>
                                      </tr>
                                      <tr className={`text-[8px] ${rowBorderCls}`}>
                                        <td colSpan={4} className="pl-2.5 pr-1 pb-0.5 pt-0 text-black font-black leading-[1.15]">
                                          <div className="flex items-center justify-between gap-1">
                                            <span>Final amount</span>
                                            <span>:</span>
                                          </div>
                                        </td>
                                        <td colSpan={2} className="pb-0.5 pt-0 pl-0.5 text-right font-mono font-black text-black leading-[1.15]">
                                          {disp.netIncVat.toFixed(3)}
                                        </td>
                                      </tr>
                                    </>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </>
                      ) : (
                        <>
                          <thead>
                            <tr className="text-[9px] font-black text-black uppercase border-b border-black">
                              <th className="py-0.5 w-[44%] text-left text-black font-black">Item / IMEI</th>
                              <th className="py-0.5 w-[12%] text-center text-black font-black">Qty</th>
                              <th className="py-0.5 w-[22%] text-right text-black font-black">Rate</th>
                              <th className="py-0.5 w-[22%] text-right text-black font-black">Total BHD</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sale.items.map((item, idx) => {
                              const disp = getSaleItemDiscountDisplay(item, 0);
                              const isLastItem = idx === sale.items.length - 1;
                              const rowBorderCls = isLastItem ? '' : 'border-b border-black';

                              return (
                                <React.Fragment key={idx}>
                                  <tr className={`text-[9.5px] ${!disp.hasDiscount ? rowBorderCls : ''}`}>
                                    <td className="py-0.5 pr-1 align-top break-words [overflow-wrap:anywhere] min-w-0 leading-[1.1]">
                                      <div className="font-black text-black leading-[1.1] break-words [overflow-wrap:anywhere]">
                                        {item.productName}
                                      </div>
                                      {item.warranty && (
                                        <div className="leading-[1.1] break-words [overflow-wrap:anywhere]">
                                          <span className="inline-flex items-center gap-0.5 text-[8.5px] font-black text-black">
                                            <span>Warranty: {item.warranty} ✓</span>
                                          </span>
                                        </div>
                                      )}
                                      {item.imeiNumbers && item.imeiNumbers.length > 0 && (
                                        <div className="text-[8.5px] font-mono text-black break-all [overflow-wrap:anywhere] font-black leading-[1.1]">
                                          IMEI: {item.imeiNumbers.join(', ')}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-0.5 text-center font-mono font-black align-top text-black text-[9.5px]">
                                      {item.quantity}
                                    </td>
                                    <td className="py-0.5 text-right font-mono font-black align-top text-black text-[9.5px] break-words [overflow-wrap:anywhere]">
                                      {disp.unitPrice.toFixed(3)}
                                    </td>
                                    <td className="py-0.5 text-right font-mono font-black text-black align-top text-[9.5px] break-words [overflow-wrap:anywhere]">
                                      {(disp.hasDiscount ? disp.grossAmount : disp.netAmount).toFixed(3)}
                                    </td>
                                  </tr>
                                  {disp.hasDiscount && (
                                    <>
                                      <tr className="text-[8.5px]">
                                        <td colSpan={3} className="pl-3 pr-1 py-0 text-black font-black leading-[1.15]">
                                          <div className="flex items-center justify-between gap-1">
                                            <span>{disp.discountLabel}</span>
                                            <span>:</span>
                                          </div>
                                        </td>
                                        <td className="py-0 text-right font-mono font-black text-black leading-[1.15]">
                                          -{disp.discountAmount.toFixed(3)}
                                        </td>
                                      </tr>
                                      <tr className={`text-[8.5px] ${rowBorderCls}`}>
                                        <td colSpan={3} className="pl-3 pr-1 pb-0.5 pt-0 text-black font-black leading-[1.15]">
                                          <div className="flex items-center justify-between gap-1">
                                            <span>Final amount</span>
                                            <span>:</span>
                                          </div>
                                        </td>
                                        <td className="pb-0.5 pt-0 text-right font-mono font-black text-black leading-[1.15]">
                                          {disp.netAmount.toFixed(3)}
                                        </td>
                                      </tr>
                                    </>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </>
                      )}
                    </table>

                    {/* Totals Breakdown (Compact) */}
                    <div className="mt-0.5 pt-0.5 border-t border-black border-dashed text-[9.5px] space-y-0.5 leading-[1.2] print-avoid-break">
                      <div className="flex justify-between text-black font-black">
                        <span>Qty: {invoiceSummary.totalQty}</span>
                        <span className="font-mono font-black">{formatBHD(sale.subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-black font-black">
                        <span>Subtotal:</span>
                        <span className="font-mono font-black">{formatBHD(sale.subtotal)}</span>
                      </div>
                      {sale.discount > 0 && (
                        <div className="flex justify-between text-black font-black">
                          <span>Discount:</span>
                          <span className="font-mono font-black">-{formatBHD(sale.discount)}</span>
                        </div>
                      )}
                      {isVatEnabled && (
                        <div className="flex justify-between text-black font-black">
                          <span>{`VAT ${displayTaxRate}%:`}</span>
                          <span className="font-mono font-black">{formatBHD(sale.taxAmount || 0)}</span>
                        </div>
                      )}
                      {Boolean(sale.additionalCharges && sale.additionalCharges > 0) && (
                        <div className="flex justify-between text-black font-black">
                          <span>{(sale.additionalChargesLabel || '').trim() || 'Additional Charges'}:</span>
                          <span className="font-mono font-black">+{formatBHD(sale.additionalCharges!)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-[11px] font-black text-black pt-0.5 border-t border-black">
                        <span>Grand Total / الإجمالي:</span>
                        <span className="font-mono font-black text-black">
                          {formatBHD(sale.grandTotal)}
                        </span>
                      </div>
                      <div className="text-[8.5px] font-black text-black leading-[1.1] break-words [overflow-wrap:anywhere]">
                        In Words: {formatBHD(sale.grandTotal)} — {formatAmountInWords(sale.grandTotal, invoiceSettings.currency)}
                      </div>
                      <div className="flex items-start justify-between text-black font-black gap-1 min-w-0">
                        <span className="shrink-0">Payment:</span>
                        <span className="font-black text-black text-right break-words [overflow-wrap:anywhere] flex-1 min-w-0">
                          {paymentInfo.short}
                        </span>
                      </div>
                      <div className="flex justify-between text-black font-black">
                        <span>Received:</span>
                        <span className="font-mono font-black text-black">{formatBHD(invoiceSummary.received)}</span>
                      </div>
                      {Boolean(sale.advanceAmountUsed && sale.advanceAmountUsed > 0) && (
                        <div className="flex justify-between text-black font-black">
                          <span>Paid via Advance:</span>
                          <span className="font-mono font-black text-black">{formatBHD(sale.advanceAmountUsed!)}</span>
                        </div>
                      )}
                      <div
                        className={`flex justify-between text-black font-black ${
                          invoiceSummary.balance > 0 ? 'bg-white px-1 py-0 rounded border border-black' : ''
                        }`}
                      >
                        <span>Balance:</span>
                        <span className="font-mono font-black">{formatBHD(invoiceSummary.balance)}</span>
                      </div>
                      <div className="flex justify-between text-black font-black">
                        <span>Previous Bal.:</span>
                        <span className="font-mono font-black">{formatBHD(invoiceSummary.previousBalance)}</span>
                      </div>
                      <div className="flex justify-between text-black font-black">
                        <span>Current Bal.:</span>
                        <span className="font-mono font-black">{formatBHD(invoiceSummary.currentBalance)}</span>
                      </div>
                      <div className="flex justify-between text-black font-black pt-0.5 border-t border-black border-dashed">
                        <span>You Saved:</span>
                        <span className="font-mono font-black">{formatBHD(invoiceSummary.youSaved)}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* If REPAIR: Device & Service Details (Compact) */}
                {repairTicket && (() => {
                  const fin = getRepairFinancials(repairTicket);
                  const statusLabel = (repairTicket.status || 'received').replace(/_/g, ' ').toUpperCase();
                  const imeiVal = repairTicket.deviceImei || repairTicket.imeiOrSerial || 'N/A';
                  const colorVal = repairTicket.deviceColor || 'N/A';
                  const passcodeVal = repairTicket.devicePasscode || repairTicket.passcode || 'None';
                  const notesVal = repairTicket.technicianNotes || repairTicket.notes || 'None';
                  const estVal = repairTicket.estimatedCost ?? fin.laborCost ?? 0;

                  return (
                    <div className="py-0.5 border-b border-black border-dashed text-[9.5px] space-y-0.5 leading-[1.15]">
                      <div className="bg-white p-1 rounded border border-black space-y-0 leading-[1.2] print-avoid-break">
                        <div className="font-black text-black text-[10px]">Device &amp; Repair Details</div>
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-black font-black shrink-0">Repair Status:</span>
                          <span className="font-black text-black text-right break-words [overflow-wrap:anywhere] min-w-0">
                            {statusLabel}
                          </span>
                        </div>
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-black font-black shrink-0">Brand / Model:</span>
                          <span className="font-black text-black text-right break-words [overflow-wrap:anywhere] min-w-0">
                            {repairTicket.deviceBrand || 'N/A'} {repairTicket.deviceModel || ''}
                          </span>
                        </div>
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-black font-black shrink-0">IMEI:</span>
                          <span className="font-mono font-black text-black text-right break-all min-w-0">
                            {imeiVal}
                          </span>
                        </div>
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-black font-black shrink-0">Color / Passcode:</span>
                          <span className="font-mono font-black text-black text-right break-words [overflow-wrap:anywhere] min-w-0">
                            {colorVal} / {passcodeVal}
                          </span>
                        </div>
                        <div className="pt-0.5 border-t border-black">
                          <span className="text-black font-black">Issue: </span>
                          <span className="text-black font-bold break-words [overflow-wrap:anywhere]">
                            {repairTicket.issueDescription || 'N/A'}
                          </span>
                        </div>
                        {notesVal && notesVal !== 'None' && (
                          <div className="pt-0.5 border-t border-black">
                            <span className="text-black font-black">Notes: </span>
                            <span className="text-black font-bold break-words [overflow-wrap:anywhere]">
                              {notesVal}
                            </span>
                          </div>
                        )}
                      </div>

                      {repairTicket.spareParts && repairTicket.spareParts.length > 0 && (
                        <div className="pt-0.5 print-avoid-break">
                          <div className="text-[9px] font-black text-black uppercase">
                            Spare Parts ({repairTicket.spareParts.length})
                          </div>
                          {repairTicket.spareParts.map((sp, idx) => {
                            const qty = Number(sp.quantity) || 1;
                            const unitAmt = Number(sp.costPrice ?? sp.chargedPrice ?? 0);
                            return (
                              <div
                                key={sp.id || idx}
                                className="flex items-start justify-between gap-1 text-black font-black text-[9.5px]"
                              >
                                <span className="break-words [overflow-wrap:anywhere] min-w-0">
                                  {sp.partName} x{qty}
                                </span>
                                <span className="font-mono shrink-0 font-black">
                                  {formatBHD(unitAmt * qty)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-0.5 border-t border-black space-y-0 leading-[1.2] print-avoid-break">
                        <div className="flex justify-between text-black font-black">
                          <span>Estimated / Labor:</span>
                          <span className="font-mono font-black">{formatBHD(estVal)} / {formatBHD(fin.laborCost)}</span>
                        </div>
                        {fin.partsCost > 0 && (
                          <div className="flex justify-between text-black font-black">
                            <span>Spare Parts:</span>
                            <span className="font-mono font-black">{formatBHD(fin.partsCost)}</span>
                          </div>
                        )}
                        <div className="flex justify-between font-black text-black text-[10.5px] border-t border-black pt-0.5">
                          <span>Final Cost:</span>
                          <span className="font-mono font-black text-black">
                            {formatBHD(fin.repairTotal)}
                          </span>
                        </div>
                        <div className="flex justify-between text-black font-black">
                          <span>Advance:</span>
                          <span className="font-mono font-black text-black">
                            {formatBHD(fin.advancePaid)}
                          </span>
                        </div>
                        <div className="flex justify-between font-black text-black">
                          <span>Balance:</span>
                          <span className="font-mono font-black text-black">
                            {formatBHD(fin.balanceDue)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Order Notes if present */}
                {isSale && sale && sanitizeCustomerNotes(sale.notes) && (
                  <div className="mt-0.5 p-1 bg-white rounded border border-black text-[9px] text-black font-bold leading-[1.1] print-avoid-break">
                    <span className="font-black text-black">Notes: </span>
                    <span className="break-words [overflow-wrap:anywhere]">{sanitizeCustomerNotes(sale.notes)}</span>
                  </div>
                )}

                {/* Warranty Replacement History Remark on Original Invoice */}
                {isSale && sale && warrantyRemarkGroups.length > 0 && (
                  <div className="mt-1 p-1.5 bg-white rounded border border-black text-[8.5px] text-black leading-[1.2] print-avoid-break space-y-1">
                    {warrantyRemarkGroups.map((g) => (
                      <div key={g.saleItemIndex} className="space-y-0.5 border-b last:border-b-0 border-black border-dashed pb-0.5 last:pb-0">
                        <div className="font-black uppercase tracking-wide text-[8.5px]">
                          WARRANTY REPLACEMENT HISTORY
                        </div>
                        <div className="font-bold">Original Sale Date: {g.originalSaleDateDisplay}</div>
                        <div className="font-bold">Original Invoice: {g.originalInvoiceNumber}</div>
                        <div className="font-bold break-words [overflow-wrap:anywhere]">
                          Product: {g.productName}{g.productModel ? ` (${g.productModel})` : ''}
                        </div>
                        <div className="font-bold">Warranty: {g.warrantyDuration}</div>
                        <div className="font-bold">Original Warranty Expiry: {g.originalWarrantyExpiryDateDisplay}</div>
                        <div className="font-black">
                          Replacement Count: {g.replacementCount} {g.replacementCount === 1 ? 'Time' : 'Times'}
                        </div>
                        <div className="font-black pt-0.5">Replacement History:</div>
                        {g.entries.map((entry) => (
                          <div key={entry.replacementDocumentNumber} className="font-bold pl-1 break-words [overflow-wrap:anywhere]">
                            • {entry.ordinalLabel} Replacement: {entry.replacementDateDisplay} [{entry.replacementDocumentNumber}]
                            {(entry.oldSerialImei || entry.newSerialImei) && (
                              <span> | IMEI: {entry.oldSerialImei || '-'} → {entry.newSerialImei || '-'}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                {/* Terms & Conditions */}
                {shopFooterText && (
                  <div className="mt-0.5 pt-0.5 border-t border-black text-center text-[8.5px] text-black font-bold leading-[1.1] print-avoid-break">
                    <div className="font-black text-black uppercase tracking-wide">
                      Exchange &amp; Warranty Policy
                    </div>
                    <div className="whitespace-pre-line break-words [overflow-wrap:anywhere] font-bold text-black">
                      {shopFooterText}
                    </div>
                  </div>
                )}

                {invoiceTermsText && (
                  <div className="mt-0.5 pt-0.5 border-t border-black border-dashed text-center text-[8.5px] text-black font-bold leading-[1.1] print-avoid-break">
                    <div className="font-black text-black uppercase tracking-wide">
                      Invoice Terms &amp; Conditions
                    </div>
                    <div className="whitespace-pre-line break-words [overflow-wrap:anywhere] font-bold text-black">
                      {invoiceTermsText}
                    </div>
                  </div>
                )}

                {/* VAT Verification QR (Show verified VAT QR at bottom when VAT & VAT QR are enabled) */}
                {vatQrDataUrl && (
                  <div className="mt-1 pt-1 border-t border-black border-dashed text-center flex flex-col items-center print-avoid-break">
                    <img
                      src={vatQrDataUrl}
                      alt="VAT Verification QR"
                      style={{ imageRendering: 'pixelated' }}
                      className={`${
                        thermalRollWidth === '58mm' ? 'w-28 h-28' : 'w-36 h-36'
                      } mx-auto bg-white object-contain thermal-vat-qr`}
                    />
                    <div className="text-[8px] font-black uppercase tracking-wider text-black mt-0.5">
                      VAT VERIFICATION QR
                    </div>
                    <div className="text-[7px] font-semibold text-black">
                      Scan for Digital Tax Invoice
                    </div>
                    <div className="text-[7.5px] font-mono font-bold text-black">
                      TRN: {shopVatNumber}
                    </div>
                  </div>
                )}
                {!vatQrDataUrl && vatQrMissingNotice && (
                  <div className="mt-1 pt-1 border-t border-black border-dashed text-center text-[8px] font-bold text-black print-avoid-break">
                    {vatQrMissingNotice}
                  </div>
                )}

                {/* Thank You Message (Compact) */}
                <div className="mt-0.5 pt-0.5 border-t border-black border-dashed text-center leading-[1.1] print-avoid-break">
                  <div className="text-[10px] font-black text-black">
                    Thank you for shopping with us! • شكراً لتسوقكم معنا
                  </div>
                </div>

                {/* Configured Extra Feed Lines Before Thermal Auto-Cut */}
                {(() => {
                  const extraEndLines = Math.max(
                    0,
                    Math.min(25, Math.round(Number(invoiceSettings.thermalExtraEndLines ?? 1) || 0))
                  );
                  if (extraEndLines <= 0) return null;
                  return (
                    <div
                      data-thermal-extra-lines={extraEndLines}
                      aria-hidden="true"
                      style={{
                        paddingTop: `${extraEndLines * 4.2}mm`,
                        lineHeight: '1px',
                        fontSize: '1px',
                        color: '#000000',
                      }}
                    >
                      .
                    </div>
                  );
                })()}
              </div>
            );
          })()}

          {/* ========================================================= */}
          {/* 2. STANDARD A4 LAYOUT                                     */}
          {/* ========================================================= */}
          {format === 'a4' && (
            <div
              id="printable-receipt"
              className="a4-format bg-white shadow-md rounded-xl p-5 sm:p-8 font-sans text-slate-800 w-full max-w-[210mm] text-xs sm:text-sm h-auto min-h-0 overflow-x-hidden overflow-y-visible box-border border border-slate-200 print:p-0 print:border-none print:shadow-none print:rounded-none print:overflow-visible"
            >
              {/* A4 Top Header */}
              {invoiceTheme.id === 'classic' && (
                <div
                  className="h-1.5 w-full rounded-t-xl mb-1"
                  style={{
                    background: 'linear-gradient(90deg, #1e293b 0%, #b45309 55%, #f59e0b 100%)',
                  }}
                />
              )}
              <div
                className="pb-4 border-b flex flex-col sm:flex-row print:flex-row sm:items-start print:items-start justify-between gap-4 print-avoid-break rounded-xl p-3.5 mb-1"
                style={{
                  backgroundColor: invoiceTheme.headerBgHex,
                  borderColor: invoiceTheme.headerBorderHex,
                }}
              >
                {/* Shop Brand & Contact Information */}
                <div className="min-w-0 flex-1 max-w-md">
                  <div className="flex items-center gap-3 mb-1.5">
                    {/* Official Shop Logo (uses saved logo from Settings; no random/default logo) */}
                    {shopLogo && (
                      <div className="shrink-0">
                        <img
                          src={shopLogo}
                          alt={shopName}
                          className="h-12 w-auto max-w-[150px] object-contain rounded-lg p-1 bg-white border border-slate-200 shadow-xs"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h1
                          className="text-lg sm:text-xl font-black tracking-tight break-words [overflow-wrap:anywhere]"
                          style={{ color: invoiceTheme.primaryTextHex }}
                        >
                          {shopName}
                        </h1>
                        <span
                          className="text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0 border"
                          style={{
                            backgroundColor: invoiceTheme.badgeBgHex,
                            color: invoiceTheme.badgeTextHex,
                            borderColor: invoiceTheme.badgeBorderHex,
                          }}
                        >
                          POS ERP
                        </span>
                      </div>
                      {shopTagline && (
                        <p className="text-[11px] text-slate-500 font-medium break-words [overflow-wrap:anywhere] mt-0.5">
                          {shopTagline}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-600 space-y-0.5 mt-2">
                    {shopAddress && (
                      <p className="break-words [overflow-wrap:anywhere] flex items-center gap-1.5">
                        <MapPin
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: invoiceTheme.primaryHex }}
                        />
                        <span className="break-words [overflow-wrap:anywhere] min-w-0">{shopAddress}</span>
                      </p>
                    )}
                    {(shopPhone || shopEmail) && (
                      <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[10.5px] text-slate-600 pt-0.5">
                        {shopPhone && (
                          <span className="break-all flex items-center gap-1.5">
                            <Phone
                              className="w-3.5 h-3.5 shrink-0 fill-current"
                              style={{ color: invoiceTheme.primaryHex }}
                            />
                            <span>Tel: {shopPhone}</span>
                          </span>
                        )}
                        {shopEmail && (
                          <span className="break-all flex items-center gap-1.5">
                            <Mail
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: invoiceTheme.primaryHex }}
                            />
                            <span>Email: {shopEmail}</span>
                          </span>
                        )}
                      </div>
                    )}
                    {(shopCr || (isVatEnabled && shopVatNumber)) && (
                      <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[10.5px] text-slate-800 pt-0.5 font-semibold border-t border-slate-100">
                        {shopCr && <span>CR No: {shopCr}</span>}
                        {isVatEnabled && shopVatNumber && (
                          <span className="text-blue-700">VAT TRN: {shopVatNumber}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Document Type Badge, Metadata & Optional QR Code ("Scan To Pay") */}
                <div className="flex items-start justify-end gap-3 min-w-0 sm:max-w-[48%] print:max-w-[48%]">
                  <div className="text-left sm:text-right print:text-right min-w-0 break-words [overflow-wrap:anywhere]">
                    <div
                      className="inline-block px-3 py-1 border rounded-lg font-black text-xs uppercase tracking-wider mb-2"
                      style={{
                        backgroundColor: invoiceTheme.badgeBgHex,
                        borderColor: invoiceTheme.badgeBorderHex,
                        color: invoiceTheme.badgeTextHex,
                      }}
                    >
                      {isSale
                        ? sale?.invoiceType === 'repair'
                          ? 'REPAIR INVOICE / فاتورة صيانة'
                          : isVatEnabled
                          ? 'TAX INVOICE / فاتورة ضريبية'
                          : 'SALES INVOICE / فاتورة مبيعات'
                        : 'REPAIR JOB INVOICE / سند صيانة'}
                    </div>
                    <div className="text-xs space-y-1">
                      <div>
                        <span className="text-slate-400 mr-2">Invoice Number:</span>
                        <span className="font-mono font-bold text-slate-900 text-sm break-all">{docNumber}</span>
                      </div>
                      {isSale && sale?.invoiceType === 'repair' && sale.repairTicketNumber && (
                        <div>
                          <span className="text-slate-400 mr-2">Repair Ticket ID:</span>
                          <span className="font-mono font-bold text-purple-800 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                            {sale.repairTicketNumber}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-slate-400 mr-2">Invoice Date:</span>
                        <span className="font-mono text-slate-800 font-medium">{invoiceDateTime.date}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 mr-2">Invoice Time:</span>
                        <span className="font-mono text-slate-800 font-medium">{invoiceDateTime.time}</span>
                      </div>
                      {isSale && sale && (
                        <div>
                          <span className="text-slate-400 mr-2">Staff / Salesman:</span>
                          <span className="text-slate-900 font-bold break-words [overflow-wrap:anywhere]">{invoiceStaffName}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  {shopQrCode && (
                    <div className="flex flex-col items-center shrink-0 bg-white p-1.5 rounded-xl border border-slate-200 shadow-2xs">
                      <img
                        src={shopQrCode}
                        alt="Scan To Pay QR"
                        className="object-contain"
                        style={{
                          width: `${qrCodeDims.a4SizePx}px`,
                          height: `${qrCodeDims.a4SizePx}px`,
                          maxWidth: `${qrCodeDims.a4SizePx}px`,
                          maxHeight: `${qrCodeDims.a4SizePx}px`,
                        }}
                      />
                      <span
                        className="text-[9.5px] font-black uppercase tracking-wider mt-1 leading-tight"
                        style={{ color: invoiceTheme.primaryTextHex }}
                      >
                        Scan To Pay
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Customer & Transaction Overview Cards */}
              <div className="py-3 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3 print-avoid-break">
                {/* Billed To / Customer Information */}
                <div
                  className="p-3 sm:p-3.5 rounded-xl border text-xs space-y-1 min-w-0"
                  style={{
                    backgroundColor: invoiceTheme.cardBgHex,
                    borderColor: invoiceTheme.cardBorderHex,
                  }}
                >
                  <div
                    className="text-[10px] font-bold uppercase tracking-wider mb-0.5 flex items-center gap-1.5"
                    style={{ color: invoiceTheme.primaryTextHex }}
                  >
                    <User className="w-3.5 h-3.5 shrink-0" />
                    <span>Billed To / Customer Information (بيانات العميل)</span>
                  </div>
                  <div className="font-bold text-slate-900 text-sm break-words [overflow-wrap:anywhere]">
                    {customerName}
                  </div>
                  <div className="font-mono text-slate-700 break-all text-[11px]">
                    Phone: <span className="font-semibold text-slate-900">{customerPhone || 'N/A (Walk-in Counter)'}</span>
                  </div>
                  {customerInfo?.cprNumber && (
                    <div className="font-mono text-slate-700 break-all text-[11px]">
                      CPR No: <span className="font-semibold text-slate-900">{customerInfo.cprNumber}</span>
                    </div>
                  )}
                  {customerInfo?.address && (
                    <div className="text-slate-600 break-words [overflow-wrap:anywhere] text-[11px]">
                      Address: {customerInfo.address}
                    </div>
                  )}
                  <div className="text-slate-500 text-[10.5px] pt-1 border-t border-slate-200">
                    Customer Account: <span className="font-medium text-slate-700">{customerInfo ? 'Registered Customer' : 'Retail Walk-in (Bahrain)'}</span>
                  </div>
                </div>

                {/* Transaction & Settlement Summary */}
                <div
                  className="p-3 sm:p-3.5 rounded-xl border text-xs space-y-1 min-w-0"
                  style={{
                    backgroundColor: invoiceTheme.cardBgHex,
                    borderColor: invoiceTheme.cardBorderHex,
                  }}
                >
                  <div
                    className="text-[10px] font-bold uppercase tracking-wider mb-0.5 flex items-center gap-1.5"
                    style={{ color: invoiceTheme.primaryTextHex }}
                  >
                    <Receipt className="w-3.5 h-3.5 shrink-0" />
                    <span>Transaction &amp; Accounting Status</span>
                  </div>
                  <div className="flex justify-between items-center gap-2 text-[11px]">
                    <span className="text-slate-500 shrink-0">Invoice Status:</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        isSale && sale
                          ? sale.status === 'refunded'
                            ? 'bg-rose-100 text-rose-800'
                            : sale.dueAmount > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                          : repairTicket && repairTicket.balanceDue > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {isSale && sale
                        ? sale.status === 'refunded'
                          ? 'Refunded / مرتجع'
                          : sale.dueAmount > 0
                          ? 'Partial Due / رصيد متبقي'
                          : 'Fully Settled / مدفوع بالكامل'
                        : repairTicket && repairTicket.balanceDue > 0
                        ? 'Advance Paid / عربون'
                        : 'Settled / مدفوع'}
                    </span>
                  </div>
                  {isSale && sale && (
                    <div className="flex justify-between items-start gap-2 text-[11px] min-w-0">
                      <span className="text-slate-500 shrink-0">Payment Channel:</span>
                      <span className="font-semibold text-slate-800 text-right break-words [overflow-wrap:anywhere] min-w-0">
                        {paymentInfo.label}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-slate-600 text-[11px]">
                    <span>Currency:</span>
                    <span className="font-mono font-semibold text-slate-800">Bahraini Dinar (BHD)</span>
                  </div>
                  {isVatEnabled && shopVatNumber && (
                    <div className="flex justify-between items-center text-slate-600 pt-1 border-t border-slate-200 text-[10.5px]">
                      <span>VAT Registration No:</span>
                      <span className="font-mono text-slate-800 font-semibold">
                        {shopVatNumber}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* If SALE: Full A4 Items Table */}
              {isSale && sale && (
                <div className="py-2.5">
                  <div
                    className="border rounded-xl overflow-hidden shadow-xs print:overflow-visible print:rounded-none print:shadow-none"
                    style={{ borderColor: invoiceTheme.cardBorderHex }}
                  >
                    <table className="w-full table-fixed border-collapse text-left">
                      {isVatEnabled ? (
                        <>
                          <thead
                            className="font-bold border-b text-[11px] tracking-normal"
                            style={{
                              backgroundColor: invoiceTheme.tableHeaderBgHex,
                              color: invoiceTheme.tableHeaderTextHex,
                              borderColor: invoiceTheme.tableHeaderBorderHex,
                            }}
                          >
                            <tr>
                              <th className="py-2 px-3 w-[34%] text-left">
                                <div># Item Description &amp; Specifications</div>
                                <div className="text-[9px] font-normal opacity-80 font-arabic">اسم المنتج والمواصفات والرقم التسلسلي</div>
                              </th>
                              <th className="py-2 px-1.5 w-[7%] text-center whitespace-nowrap">Qty</th>
                              <th className="py-2 px-2 w-[14%] text-right whitespace-nowrap">Unit/Price</th>
                              <th className="py-2 px-2 w-[13%] text-right whitespace-nowrap">VAT/{displayTaxRate}%</th>
                              <th className="py-2 px-2 w-[16%] text-right whitespace-nowrap">Unit/Incld VAT</th>
                              <th className="py-2 px-2.5 w-[16%] text-right whitespace-nowrap">Total Incld VAT</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 text-xs">
                            {sale.items.map((item, idx) => {
                              const unitRate = Number(item.unitPrice) || 0;
                              const normalizedItemRate = normalizeVatRatePercent(item.taxRate);
                              const itemTaxRate =
                                item.vatApplicable === false || item.taxRate === 0
                                  ? 0
                                  : normalizedItemRate > 0
                                  ? normalizedItemRate
                                  : displayTaxRate || 0;
                              const taxFraction = itemTaxRate / 100;
                              const unitVat = Number((unitRate * taxFraction).toFixed(3));
                              const includeVatUnitRate = Number((unitRate + unitVat).toFixed(3));
                              const disp = getSaleItemDiscountDisplay(item, itemTaxRate);

                              return (
                                <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                                  <td className="py-2.5 px-3 align-top break-words [overflow-wrap:anywhere] min-w-0">
                                    <div className="font-bold text-slate-900 leading-snug break-words [overflow-wrap:anywhere]">
                                      {item.productName}
                                    </div>
                                    {item.warranty && (
                                      <div className="mt-1 flex items-center gap-1.5 flex-wrap break-words [overflow-wrap:anywhere]">
                                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded leading-tight">
                                          <span>
                                            Warranty: <strong className="font-bold text-emerald-800">{item.warranty}</strong>
                                          </span>
                                          <span className="font-extrabold text-emerald-700">• Verified ✓</span>
                                        </span>
                                      </div>
                                    )}
                                    {item.imeiNumbers && item.imeiNumbers.length > 0 && (
                                      <div className="mt-1 flex flex-wrap items-center gap-1">
                                        <span className="text-[9.5px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded font-mono break-all [overflow-wrap:anywhere]">
                                          IMEI / SN: {item.imeiNumbers.join(', ')}
                                        </span>
                                      </div>
                                    )}
                                    {item.sku && (
                                      <div className="text-[9.5px] text-slate-400 font-mono mt-0.5 break-all [overflow-wrap:anywhere]">
                                        SKU: {item.sku}
                                      </div>
                                    )}
                                    {disp.hasDiscount && (
                                      <div className="mt-1.5 pl-3 border-l-2 border-rose-300 text-[10.5px] font-mono space-y-0.5 max-w-[230px]">
                                        <div className="flex items-center justify-between gap-2 text-rose-600 font-semibold">
                                          <span>{disp.discountLabel}</span>
                                          <span>: -{disp.discountIncVat.toFixed(3)}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                                          <span>Final amount</span>
                                          <span>: {disp.netIncVat.toFixed(3)}</span>
                                        </div>
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-2 text-center font-mono align-top font-semibold text-slate-800 whitespace-nowrap">
                                    {item.quantity}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right font-mono text-slate-700 align-top whitespace-nowrap">
                                    {formatBHD(unitRate)}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right font-mono text-slate-700 align-top whitespace-nowrap">
                                    {formatBHD(unitVat)}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right font-mono font-semibold text-slate-800 align-top whitespace-nowrap">
                                    {formatBHD(includeVatUnitRate)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 align-top whitespace-nowrap">
                                    {formatBHD(disp.netIncVat)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </>
                      ) : (
                        <>
                          <thead
                            className="font-bold border-b text-[11px] uppercase tracking-wider"
                            style={{
                              backgroundColor: invoiceTheme.tableHeaderBgHex,
                              color: invoiceTheme.tableHeaderTextHex,
                              borderColor: invoiceTheme.tableHeaderBorderHex,
                            }}
                          >
                            <tr>
                              <th className="py-2 px-2.5 w-[5%] text-center">#</th>
                              <th className="py-2 px-2.5 w-[41%] text-left">
                                <div>Item Description &amp; Specifications</div>
                                <div className="text-[9px] font-normal opacity-80 font-arabic">اسم المنتج والمواصفات والرقم التسلسلي</div>
                              </th>
                              <th className="py-2 px-2.5 w-[9%] text-center">
                                <div>Qty</div>
                                <div className="text-[9px] font-normal opacity-80 font-arabic">الكمية</div>
                              </th>
                              <th className="py-2 px-2.5 w-[15%] text-right">
                                <div>Selling Rate</div>
                                <div className="text-[9px] font-normal opacity-80 font-arabic">السعر الفردي</div>
                              </th>
                              <th className="py-2 px-2.5 w-[14%] text-right">
                                <div>Discount</div>
                                <div className="text-[9px] font-normal opacity-80 font-arabic">الخصم</div>
                              </th>
                              <th className="py-2 px-2.5 w-[16%] text-right">
                                <div>Total BHD</div>
                                <div className="text-[9px] font-normal opacity-80 font-arabic">المجموع</div>
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 text-xs">
                            {sale.items.map((item, idx) => {
                              const disp = getSaleItemDiscountDisplay(item, 0);
                              return (
                                <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                                  <td className="py-2 px-2.5 text-center text-slate-400 font-mono align-top font-medium">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2 px-2.5 align-top break-words [overflow-wrap:anywhere] min-w-0">
                                    <div className="font-bold text-slate-900 leading-snug break-words [overflow-wrap:anywhere]">
                                      {item.productName}
                                    </div>
                                    {item.warranty && (
                                      <div className="mt-1 flex items-center gap-1.5 flex-wrap break-words [overflow-wrap:anywhere]">
                                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded leading-tight">
                                          <span>
                                            Warranty: <strong className="font-bold text-emerald-800">{item.warranty}</strong>
                                          </span>
                                          <span className="font-extrabold text-emerald-700">• Verified ✓</span>
                                        </span>
                                      </div>
                                    )}
                                    {item.imeiNumbers && item.imeiNumbers.length > 0 && (
                                      <div className="mt-1 flex flex-wrap items-center gap-1">
                                        <span className="text-[9.5px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded font-mono break-all [overflow-wrap:anywhere]">
                                          IMEI / SN: {item.imeiNumbers.join(', ')}
                                        </span>
                                      </div>
                                    )}
                                    {item.sku && (
                                      <div className="text-[9.5px] text-slate-400 font-mono mt-0.5 break-all [overflow-wrap:anywhere]">
                                        SKU: {item.sku}
                                      </div>
                                    )}
                                    {disp.hasDiscount && (
                                      <div className="mt-1.5 pl-3 border-l-2 border-rose-300 text-[10.5px] font-mono space-y-0.5 max-w-[230px]">
                                        <div className="flex items-center justify-between gap-2 text-rose-600 font-semibold">
                                          <span>{disp.discountLabel}</span>
                                          <span>: -{disp.discountAmount.toFixed(3)}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                                          <span>Final amount</span>
                                          <span>: {disp.netAmount.toFixed(3)}</span>
                                        </div>
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2 px-2.5 text-center font-mono align-top font-semibold text-slate-800 break-words">
                                    {item.quantity}
                                  </td>
                                  <td className="py-2 px-2.5 text-right font-mono text-slate-700 align-top break-words [overflow-wrap:anywhere]">
                                    {formatBHD(disp.unitPrice)}
                                  </td>
                                  <td className="py-2 px-2.5 text-right font-mono align-top text-slate-600 break-words [overflow-wrap:anywhere]">
                                    {disp.hasDiscount ? (
                                      <span className="text-rose-600 font-semibold">-{formatBHD(disp.discountAmount)}</span>
                                    ) : (
                                      <span className="text-slate-400">0.000</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-2.5 text-right font-mono font-bold text-slate-900 align-top break-words [overflow-wrap:anywhere]">
                                    {formatBHD(disp.netAmount)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </>
                      )}
                    </table>
                  </div>

                  {/* Order Notes if present */}
                  {Boolean(sanitizeCustomerNotes(sale.notes)) && (
                    <div className="mt-2.5 p-2.5 bg-blue-50/70 border border-blue-200 rounded-xl text-xs text-blue-950 print-avoid-break">
                      <div className="font-bold text-blue-900 mb-0.5">Invoice Notes &amp; Special Remarks:</div>
                      <div className="break-words [overflow-wrap:anywhere] whitespace-pre-wrap text-[11px]">{sanitizeCustomerNotes(sale.notes)}</div>
                    </div>
                  )}

                  {/* Totals Breakdown Row */}
                  <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3.5 items-start print-avoid-break">
                    {/* Left: VAT Verification QR Card */}
                    {vatQrDataUrl ? (
                      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs flex flex-col justify-between min-w-0 print-avoid-break">
                        <div className="flex items-start gap-3">
                          <img
                            src={vatQrDataUrl}
                            alt="VAT Verification QR"
                            style={{ imageRendering: 'pixelated' }}
                            className="w-28 h-28 sm:w-32 sm:h-32 rounded-lg border border-slate-200 bg-white shrink-0 object-contain"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-800">
                              VAT Verification QR
                            </div>
                            <div className="text-[10px] text-slate-600 font-mono break-all">
                              <span className="font-bold text-slate-700">TRN:</span> {shopVatNumber}
                            </div>
                            <div className="text-[10px] text-slate-600 font-mono break-all">
                              <span className="font-bold text-slate-700">Inv:</span> {docNumber}
                            </div>
                            <div className="text-[10px] text-slate-600 font-mono">
                              <span className="font-bold text-slate-700">VAT ({displayTaxRate}%):</span> {formatBHD(sale.taxAmount || 0)}
                            </div>
                            <div className="text-[10px] text-slate-600 font-mono">
                              <span className="font-bold text-slate-700">Total:</span> {formatBHD(sale.grandTotal)}
                            </div>
                            <div className="text-[10px] text-slate-600 font-mono">
                              <span className="font-bold text-slate-700">Paid:</span> {formatBHD(sale.paidAmount || 0)} | <span className="font-bold text-slate-700">Due:</span> {formatBHD(sale.dueAmount || 0)}
                            </div>
                          </div>
                        </div>
                        <div className="mt-2.5 pt-1.5 border-t border-slate-200 text-[9px] text-slate-500 leading-tight">
                          Bahrain VAT Decree-Law No. (48) of 2018 Verification Data.
                        </div>
                      </div>
                    ) : vatQrMissingNotice ? (
                      <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 text-xs text-amber-900 min-w-0 print-avoid-break">
                        <div className="text-[10px] font-black uppercase tracking-wider">
                          VAT Verification QR
                        </div>
                        <div className="mt-1 text-[11px] font-medium">
                          {vatQrMissingNotice}
                        </div>
                      </div>
                    ) : (
                      <div className="hidden sm:block print:block" />
                    )}

                    {/* Right: Formal Totals Card */}
                    <div
                      className="p-3.5 rounded-xl border text-xs space-y-1.5 min-w-0"
                      style={{
                        backgroundColor: invoiceTheme.cardBgHex,
                        borderColor: invoiceTheme.cardBorderHex,
                      }}
                    >
                      <div className="flex justify-between text-slate-600">
                        <span>Subtotal (Net Amount):</span>
                        <span className="font-mono font-semibold">{formatBHD(sale.subtotal)}</span>
                      </div>
                      {sale.discount > 0 && (
                        <div className="flex justify-between text-rose-600">
                          <span>Discount Applied:</span>
                          <span className="font-mono font-semibold">-{formatBHD(sale.discount)}</span>
                        </div>
                      )}
                      {isVatEnabled && (
                        <div className="flex justify-between text-slate-600">
                          <span>{`VAT ${displayTaxRate}%:`}</span>
                          <span className="font-mono font-semibold">{formatBHD(sale.taxAmount || 0)}</span>
                        </div>
                      )}
                      {Boolean(sale.additionalCharges && sale.additionalCharges > 0) && (
                        <div className="flex justify-between text-slate-600">
                          <span>{(sale.additionalChargesLabel || '').trim() || 'Additional Charges'}:</span>
                          <span className="font-mono font-semibold">+{formatBHD(sale.additionalCharges!)}</span>
                        </div>
                      )}
                      <div className="flex justify-between items-baseline text-sm sm:text-base font-black text-slate-900 pt-1.5 border-t border-slate-300">
                        <div>
                          <span>Grand Total</span>
                          <span className="text-[10px] font-normal text-slate-500 block font-arabic">المجموع الإجمالي</span>
                        </div>
                        <span
                          className="font-mono text-base sm:text-lg"
                          style={{ color: invoiceTheme.primaryHex }}
                        >
                          {formatBHD(sale.grandTotal)}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-slate-700 bg-white/80 px-2.5 py-1.5 rounded-lg border border-slate-200 leading-snug break-words [overflow-wrap:anywhere]">
                        <span className="text-slate-500 font-bold uppercase text-[9.5px] block">
                          Total Amount in Words:
                        </span>
                        <span>
                          {formatBHD(sale.grandTotal)} — {formatAmountInWords(sale.grandTotal, invoiceSettings.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between items-start gap-2 text-slate-700 pt-1 border-t border-slate-200 min-w-0">
                        <span className="shrink-0">Payment Method:</span>
                        <span className="font-semibold text-right break-words [overflow-wrap:anywhere] min-w-0">
                          {paymentInfo.label}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-700">
                        <span>Received:</span>
                        <span className="font-mono font-bold text-slate-900">{formatBHD(invoiceSummary.received)}</span>
                      </div>
                      {Boolean(sale.advanceAmountUsed && sale.advanceAmountUsed > 0) && (
                        <div className="flex justify-between text-slate-700">
                          <span>Paid via Customer Advance:</span>
                          <span className="font-mono font-bold text-emerald-700">{formatBHD(sale.advanceAmountUsed!)}</span>
                        </div>
                      )}
                      {invoiceSummary.balance > 0 ? (
                        <div className="flex justify-between items-center text-amber-900 font-bold bg-amber-50 border border-amber-200 p-2 rounded-lg">
                          <div>
                            <span>Balance</span>
                            <span className="text-[10px] font-normal text-amber-700 block font-arabic">الرصيد المتبقي</span>
                          </div>
                          <span className="font-mono text-base text-amber-700">{formatBHD(invoiceSummary.balance)}</span>
                        </div>
                      ) : (
                        <div className="flex justify-between items-center text-emerald-800 font-semibold bg-emerald-50 border border-emerald-200 p-2 rounded-lg">
                          <div>
                            <span>Balance</span>
                            <span className="text-[10px] font-normal text-emerald-600 block font-arabic">الرصيد المتبقي</span>
                          </div>
                          <span className="font-mono font-bold">0.000 BHD (Settled / مدفوع بالكامل)</span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-700 pt-0.5">
                        <span>Previous Balance:</span>
                        <span className="font-mono font-bold text-slate-900">{formatBHD(invoiceSummary.previousBalance)}</span>
                      </div>
                      <div className="flex justify-between text-slate-700">
                        <span>Current Balance:</span>
                        <span className="font-mono font-bold text-slate-900">{formatBHD(invoiceSummary.currentBalance)}</span>
                      </div>
                      <div className="flex justify-between items-center text-emerald-800 font-bold pt-1 border-t border-slate-200">
                        <span>You Saved:</span>
                        <span className="font-mono font-black">{formatBHD(invoiceSummary.youSaved)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Warranty Replacement History Remark on Original Invoice */}
                  {warrantyRemarkGroups.length > 0 && (
                    <div className="mt-3.5 p-3.5 rounded-xl border border-violet-300 bg-violet-50/70 text-xs text-slate-800 space-y-2 print-avoid-break">
                      {warrantyRemarkGroups.map((g) => (
                        <div key={g.saleItemIndex} className="space-y-1 border-b last:border-b-0 border-violet-200 pb-2 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-violet-950 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-violet-700" />
                              WARRANTY REPLACEMENT HISTORY
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-violet-100 text-violet-900 border border-violet-200">
                              Replacement Count: {g.replacementCount} {g.replacementCount === 1 ? 'Time' : 'Times'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-[11px]">
                            <div><span className="font-semibold text-slate-500">Original Sale Date:</span> <strong className="text-slate-900">{g.originalSaleDateDisplay}</strong></div>
                            <div><span className="font-semibold text-slate-500">Original Invoice:</span> <strong className="font-mono text-slate-900">{g.originalInvoiceNumber}</strong></div>
                            <div><span className="font-semibold text-slate-500">Warranty:</span> <strong className="text-slate-900">{g.warrantyDuration}</strong></div>
                            <div className="col-span-2 sm:col-span-2"><span className="font-semibold text-slate-500">Product:</span> <strong className="text-slate-900">{g.productName}{g.productModel ? ` (${g.productModel})` : ''}</strong></div>
                            <div><span className="font-semibold text-slate-500">Original Warranty Expiry:</span> <strong className="text-violet-900">{g.originalWarrantyExpiryDateDisplay}</strong></div>
                          </div>
                          <div className="pt-1">
                            <div className="font-bold text-slate-700 text-[10.5px] mb-0.5">Replacement History:</div>
                            <ul className="space-y-0.5 text-[11px] font-medium text-slate-800">
                              {g.entries.map((entry) => (
                                <li key={entry.replacementDocumentNumber} className="flex flex-wrap items-center gap-x-2">
                                  <span>• <strong>{entry.ordinalLabel} Replacement:</strong> {entry.replacementDateDisplay}</span>
                                  <span className="font-mono text-[10px] text-violet-800">({entry.replacementDocumentNumber})</span>
                                  {(entry.oldSerialImei || entry.newSerialImei) && (
                                    <span className="font-mono text-[10px] text-slate-600">
                                      SN/IMEI: {entry.oldSerialImei || '-'} → {entry.newSerialImei || '-'}
                                    </span>
                                  )}
                                  {entry.isAuthorizedException && (
                                    <span className="text-[10px] font-bold text-amber-700">[Authorized Exception]</span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Terms & Conditions Block */}
                  {shopFooterText && (
                    <div className="mt-4 pt-2.5 border-t border-slate-200 text-xs text-slate-500 space-y-1 print-avoid-break">
                      <div className="font-bold text-slate-700 text-[10.5px] uppercase tracking-wider">
                        Terms &amp; Exchange Conditions / الشروط وسياسة الاستبدال
                      </div>
                      <div className="whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere] text-[10.5px]">
                        {shopFooterText}
                      </div>
                    </div>
                  )}

                  {invoiceTermsText && (
                    <div className="mt-2.5 pt-2 border-t border-slate-200 text-xs text-slate-500 space-y-1 print-avoid-break">
                      <div className="font-bold text-slate-700 text-[10.5px] uppercase tracking-wider">
                        Invoice Terms &amp; Conditions / الشروط والأحكام
                      </div>
                      <div className="whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere] text-[10.5px]">
                        {invoiceTermsText}
                      </div>
                    </div>
                  )}

                  {/* Centered Thank-You Banner */}
                  <div
                    className="mt-3.5 p-2.5 rounded-xl border text-center print-avoid-break"
                    style={{
                      backgroundColor: invoiceTheme.thankYouBgHex,
                      borderColor: invoiceTheme.thankYouBorderHex,
                    }}
                  >
                    <div
                      className="text-xs sm:text-sm font-bold"
                      style={{ color: invoiceTheme.thankYouTextHex }}
                    >
                      Thank you for shopping with {shopName || 'us'}!
                    </div>
                    <div className="text-[11px] text-slate-600 font-arabic font-medium mt-0.5">
                      شكراً لتسوقكم معنا ويسعدنا دائماً تقديم أفضل الخدمات لكم
                    </div>
                  </div>

                  {/* Signatures & Stamp Block */}
                  <div className="mt-4 pt-3 border-t border-slate-200 grid grid-cols-2 gap-8 print-avoid-break">
                    <div className="min-w-0">
                      <div className="text-[10.5px] text-slate-400 uppercase font-semibold mb-6">
                        Authorized Signatory &amp; Stamp / ختم وتوقيع المحل
                      </div>
                      <div className="border-t border-slate-300 pt-1 text-[10.5px] text-slate-600 flex justify-between gap-2">
                        <span className="truncate">{shopName || '\u00A0'}</span>
                        <span className="text-slate-500 font-mono shrink-0">Staff / Salesman: {invoiceStaffName}</span>
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10.5px] text-slate-400 uppercase font-semibold mb-6 text-right">
                        Customer Acceptance Signature / توقيع المستلم
                      </div>
                      <div className="border-t border-slate-300 pt-1 text-[10.5px] text-slate-600 text-right break-words [overflow-wrap:anywhere]">
                        {customerName}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* If REPAIR: Full A4 Repair Job & Parts Details */}
              {repairTicket && (() => {
                const fin = getRepairFinancials(repairTicket);
                const statusLabel = (repairTicket.status || 'received').replace(/_/g, ' ').toUpperCase();
                const imeiVal = repairTicket.deviceImei || repairTicket.imeiOrSerial || 'N/A';
                const colorVal = repairTicket.deviceColor || 'N/A';
                const passcodeVal = repairTicket.devicePasscode || repairTicket.passcode || 'None';
                const notesVal = repairTicket.technicianNotes || repairTicket.notes || 'None';
                const estVal = repairTicket.estimatedCost ?? fin.laborCost ?? 0;

                return (
                  <div className="py-3 space-y-4">
                    {/* Device Information Block */}
                    <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 text-xs space-y-2.5 print-avoid-break">
                      <div className="font-bold text-sm text-slate-900 border-b border-slate-200 pb-1.5 flex items-center justify-between flex-wrap gap-2">
                        <span>Device &amp; Diagnostic Information</span>
                        <span className="font-mono text-xs bg-white border border-slate-300 px-2.5 py-0.5 rounded font-bold text-slate-900">
                          Status: {statusLabel}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-3 pt-1">
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase">Brand</span>
                          <span className="font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                            {repairTicket.deviceBrand || 'N/A'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase">Model</span>
                          <span className="font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                            {repairTicket.deviceModel || 'N/A'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase">IMEI / Serial Number</span>
                          <span className="font-mono text-slate-900 break-all font-semibold">
                            {imeiVal}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase">Device Color</span>
                          <span className="font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                            {colorVal}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase">Passcode / PIN</span>
                          <span className="font-mono font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                            {passcodeVal}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase">Technician</span>
                          <span className="font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                            {repairTicket.technicianName || 'In-House Technician'}
                          </span>
                        </div>
                      </div>
                      <div className="pt-2 border-t border-slate-200">
                        <span className="text-slate-400 block text-[10px] uppercase">Customer Issue / Problem Description</span>
                        <p className="text-slate-800 font-medium mt-0.5 break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
                          {repairTicket.issueDescription || 'N/A'}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-slate-200">
                        <span className="text-slate-400 block text-[10px] uppercase">Notes</span>
                        <p className="text-slate-800 mt-0.5 break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
                          {notesVal}
                        </p>
                      </div>
                    </div>

                    {/* Spare Parts Table */}
                    <div className="border border-slate-200 rounded-xl p-3 bg-white">
                      <div className="font-bold text-xs text-slate-900 uppercase tracking-wider mb-2">
                        Spare Parts ({repairTicket.spareParts?.length || 0})
                      </div>
                      {repairTicket.spareParts && repairTicket.spareParts.length > 0 ? (
                        <table className="w-full table-fixed border-collapse text-left">
                          <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-xs uppercase">
                            <tr>
                              <th className="py-2 px-3 w-[60%] text-left">Spare Part Replaced / Installed</th>
                              <th className="py-2 px-3 w-[15%] text-center">Qty</th>
                              <th className="py-2 px-3 w-[25%] text-right">Amount (BHD)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 text-xs">
                            {repairTicket.spareParts.map((sp, idx) => {
                              const qty = Number(sp.quantity) || 1;
                              const unitAmt = Number(sp.costPrice ?? sp.chargedPrice ?? 0);
                              return (
                                <tr key={sp.id || idx}>
                                  <td className="py-2 px-3 font-medium text-slate-900 break-words [overflow-wrap:anywhere]">
                                    {sp.partName}
                                  </td>
                                  <td className="py-2 px-3 text-center font-mono">{qty}</td>
                                  <td className="py-2 px-3 text-right font-mono font-semibold">
                                    {formatBHD(unitAmt * qty)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      ) : (
                        <div className="text-xs text-slate-500 py-1">None (0.000 BD)</div>
                      )}
                    </div>

                    {/* Repair Financial Totals */}
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-2 max-w-md ml-auto print-avoid-break">
                      <div className="flex justify-between text-slate-600">
                        <span>Estimated Cost:</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatBHD(estVal)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Spare Parts:</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatBHD(fin.partsCost)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Labor:</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatBHD(fin.laborCost)}
                        </span>
                      </div>
                      <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                        <span>Final Cost:</span>
                        <span className="font-mono font-black text-slate-900">
                          {formatBHD(fin.repairTotal)}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-slate-700 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 leading-snug break-words [overflow-wrap:anywhere]">
                        <span className="text-slate-500 font-bold uppercase text-[9.5px] block">
                          Total Amount in Words:
                        </span>
                        <span>
                          {formatBHD(fin.repairTotal)} — {formatAmountInWords(fin.repairTotal, invoiceSettings.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Advance:</span>
                        <span className="font-mono font-bold text-emerald-700">
                          {formatBHD(fin.advancePaid)}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm font-black text-slate-900 pt-1.5 border-t border-slate-300">
                        <span>Balance:</span>
                        <span className="font-mono text-amber-700">
                          {formatBHD(fin.balanceDue)}
                        </span>
                      </div>
                      {(repairTicket.warrantyGranted || repairTicket.warrantyPeriod) && (
                        <div className="flex justify-between text-slate-500 text-[11px] pt-1">
                          <span>Warranty on Repair:</span>
                          <span className="font-semibold text-slate-800 break-words [overflow-wrap:anywhere]">
                            {repairTicket.warrantyGranted || repairTicket.warrantyPeriod}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Terms & Conditions */}
                    {shopFooterText && (
                      <div className="mt-6 pt-4 border-t border-slate-200 text-xs text-slate-500 space-y-2 print-avoid-break">
                        <div className="font-bold text-slate-700 text-[11px] uppercase tracking-wider">
                          Repair Terms &amp; Conditions
                        </div>
                        <div className="whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere] text-[11px]">
                          {shopFooterText}
                        </div>
                      </div>
                    )}

                    {invoiceTermsText && (
                      <div className="mt-3 pt-3 border-t border-slate-200 text-xs text-slate-500 space-y-1.5 print-avoid-break">
                        <div className="font-bold text-slate-700 text-[11px] uppercase tracking-wider">
                          Invoice Terms &amp; Conditions
                        </div>
                        <div className="whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere] text-[11px]">
                          {invoiceTermsText}
                        </div>
                      </div>
                    )}

                    {/* Thank You Message */}
                    <div className="mt-4 p-3 rounded-xl bg-slate-100 border border-slate-200 text-center print-avoid-break">
                      <div className="text-sm font-bold text-slate-900">
                        Thank you for trusting our repair services!
                      </div>
                      <div className="text-xs text-slate-600 font-arabic font-medium mt-0.5">
                        نسعد بخدمتكم دائماً في مركز الصيانة المعتمد
                      </div>
                    </div>

                    {/* Signatures */}
                    <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-2 gap-8 print-avoid-break">
                      <div>
                        <div className="text-[11px] text-slate-400 uppercase font-semibold mb-8">
                          Authorized Workshop Signatory
                        </div>
                        <div className="border-t border-slate-300 pt-1 text-[11px] text-slate-600">
                          {shopName || '\u00A0'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400 uppercase font-semibold mb-8 text-right">
                          Customer Signature
                        </div>
                        <div className="border-t border-slate-300 pt-1 text-[11px] text-slate-600 text-right break-words [overflow-wrap:anywhere]">
                          {customerName}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="text-xs text-slate-500">
            Format: <strong className="text-slate-800 uppercase">{format}</strong> (
            {format === 'thermal' ? `${thermalRollWidth} POS Roll` : 'Standard A4 Sheet'})
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold text-xs transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Missing Customer WhatsApp / Phone Number Dialog (Requirements 12, 18, 19) */}
      {showWhatsAppPhonePrompt && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in print:hidden">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-100 text-amber-700">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">
                    Customer WhatsApp Number Required
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    No WhatsApp/phone number is saved on Invoice <strong className="text-slate-700">{docNumber}</strong> for{' '}
                    <strong className="text-slate-700">{customerName}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWhatsAppPhonePrompt(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 mb-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              Please enter the customer&apos;s WhatsApp number below. Saving it will link the number to this invoice and customer profile so future invoices send in <strong>one click</strong> without retyping.
            </div>

            <div className="space-y-3 mb-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer WhatsApp / Phone Number
                </label>
                <div className="relative">
                  <input
                    id="input-missing-whatsapp-phone"
                    type="tel"
                    value={manualPhoneInput}
                    onChange={(e) => setManualPhoneInput(e.target.value)}
                    placeholder="e.g. 39123456 or +973 3912 3456"
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono text-slate-800"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const check = normalizeWhatsAppNumber(manualPhoneInput);
                        if (!check.isValid) {
                          setMissingPhoneWarning(check.errorMessage || 'Please enter a valid phone number.');
                          return;
                        }
                        if (savePhoneToCustomer && sale?.id) {
                          storage.updateSaleCustomerPhone(sale.id, check.displayPhone);
                        }
                        setShowWhatsAppPhonePrompt(false);
                        triggerOneClickWhatsApp({ overridePhone: check.displayPhone });
                      }
                    }}
                  />
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Bahrain 8-digit numbers are automatically prefixed with country code +973.
                </p>
              </div>

              {sale?.id && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={savePhoneToCustomer}
                    onChange={(e) => setSavePhoneToCustomer(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Save this WhatsApp number to invoice &amp; customer profile</span>
                </label>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-3 border-t border-slate-100">
              {savedShopTestPhone ? (
                <button
                  type="button"
                  onClick={handleTestWhatsAppToShop}
                  className="w-full sm:w-auto px-3 py-2 text-xs font-semibold text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors cursor-pointer"
                  title={`Send test invoice to shop's saved WhatsApp test number (${savedShopTestPhone})`}
                >
                  Test to Shop ({savedShopTestPhone})
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setShowWhatsAppPhonePrompt(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const check = normalizeWhatsAppNumber(manualPhoneInput);
                    if (!check.isValid) {
                      setMissingPhoneWarning(check.errorMessage || 'Please enter a valid WhatsApp phone number.');
                      return;
                    }
                    if (savePhoneToCustomer && sale?.id) {
                      storage.updateSaleCustomerPhone(sale.id, check.displayPhone);
                    }
                    setShowWhatsAppPhonePrompt(false);
                    triggerOneClickWhatsApp({ overridePhone: check.displayPhone });
                  }}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5 fill-current" />
                  <span>Save &amp; Send on WhatsApp</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Official WhatsApp Business Cloud API Authorization Modal (Requirements 8, 9, 10) */}
      {showWhatsAppApiModal && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in print:hidden">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-5 sm:p-6 text-slate-800 animate-in zoom-in-95">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">
                    Official WhatsApp Business Cloud API Authorization
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    One-time Meta Graph API connection for direct background PDF sending (No QR hacks or scraping)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWhatsAppApiModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs mb-5">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-slate-900">
                    Enable Official Meta Cloud API Direct-Send
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    When enabled &amp; authorized, clicking &ldquo;Send Invoice on WhatsApp&rdquo; uploads the PDF and sends it directly via Meta Graph API in one click. When off, uses instant one-click WhatsApp chat + prepared PDF.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={waApiEnabledInput}
                  onChange={(e) => setWaApiEnabledInput(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Meta WhatsApp Phone Number ID
                </label>
                <input
                  type="text"
                  value={waPhoneIdInput}
                  onChange={(e) => setWaPhoneIdInput(e.target.value)}
                  placeholder="e.g. 109283746512345"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-xs text-slate-800"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Meta Permanent System User Access Token
                </label>
                <input
                  type="password"
                  value={waTokenInput}
                  onChange={(e) => setWaTokenInput(e.target.value)}
                  placeholder="EAAGm0PX4ZCpsBA..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-xs text-slate-800"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowWhatsAppApiModal(false)}
                className="px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveWhatsAppApiSettings}
                className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-xs cursor-pointer"
              >
                Save WhatsApp Authorization
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={itemIndexToRemove !== null}
        title="Remove Item from Invoice?"
        itemName={
          itemIndexToRemove !== null && sale?.items?.[itemIndexToRemove]
            ? `${sale.items[itemIndexToRemove].productName} (Qty: ${sale.items[itemIndexToRemove].quantity})`
            : undefined
        }
        details="This will remove the item from the saved invoice and return its quantity to inventory."
        isDeleting={isRemovingItem}
        onCancel={() => setItemIndexToRemove(null)}
        onConfirm={handleConfirmRemoveInvoiceItem}
      />

      <SendEmailModal
        isOpen={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        shopId={invoiceShopId || 'branch_1'}
        shopName={shopName || 'QUICK BILL'}
        shopEmail={shopEmail}
        defaultToEmail={customerInfo?.email || ''}
        recipientLabel="Customer"
        subject={`${isSale ? (isVatEnabled ? 'Tax Invoice' : 'Sales Invoice') : 'Repair Ticket'} ${docNumber} — ${shopName || 'QUICK BILL'}`}
        bodyText={`Dear ${customerName},\n\nPlease find attached your ${isSale ? 'Invoice' : 'Repair Ticket'} (${docNumber}).\n\nThank you for your business!\nRegards,\n${shopName || 'QUICK BILL'}`}
        pdfFilename={`${isSale ? 'Invoice' : 'Repair'}_${docNumber || 'Document'}_A4.pdf`.replace(/[\s/\\:]+/g, '_')}
        generatePdf={() =>
          generateInvoicePdfBlob({
            sale,
            repairTicket,
            settings: invoiceSettings,
            customerInfo,
            customers: state.customers,
            sales: state.sales,
            salesmen: state.salesmen,
            format: 'a4',
            thermalRollWidth,
            invoiceDateTime,
            paymentInfo,
          })
        }
        onSentSuccess={(toEmail) => {
          setShareSuccessNotice(`Document PDF sent silently to ${toEmail}!`);
          setTimeout(() => setShareSuccessNotice(null), 5000);
        }}
      />
      </div>
    </div>,
    document.body
  );
};
