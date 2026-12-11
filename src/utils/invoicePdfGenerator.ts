import { jsPDF } from 'jspdf';
import {
  Sale,
  SaleItem,
  RepairTicket,
  StoreSettings,
  Customer,
  Product,
  Salesman,
  ConsignmentStockItem,
  ConsignmentBatch,
  ConsignmentSettlement,
  IMEIPhone,
  PaymentTransaction,
  WarrantyReplacementRecord,
  PurchaseOrder,
  Supplier,
  CreditNote,
} from '../types';
import { storage, formatBHD, formatAmountInWords, getSaleCost, getRepairFinancials } from '../services/storage';
import { formatTime12h, splitDateTime12h, sanitizeCustomerNotes } from './dateUtils';
import {
  buildOriginalInvoiceWarrantyRemarks,
  calculateOriginalWarrantySchedule,
  formatDisplayDateDMY,
  formatOriginalInvoiceRemarkLines,
  formatReplacementPriceBHD,
  getReplacementOrdinalLabel,
  resolveOriginalSalePrice,
} from './warrantyReplacementService';
import {
  generateVatInvoiceQrResult,
  isVatQrOptionEnabledForShop,
} from './vatInvoiceQr';
import {
  getSaleItemDiscountDisplay,
  getInvoiceSummaryMetrics,
  resolveSaleVatPresentation,
} from './invoiceDiscountSummary';
import { normalizeVatRatePercent } from './consignmentVat';

export type InvoiceThemeOption = 'green' | 'blue' | 'white' | 'slate' | 'classic';
export type ThermalLogoSizeOption = 'small' | 'medium' | 'large' | 'custom';
export type QrCodeSizeOption = 'small' | 'medium' | 'large' | 'custom';

export interface InvoiceThemePalette {
  id: InvoiceThemeOption;
  label: string;
  description: string;
  swatchColor: string;
  primaryHex: string;
  primaryTextHex: string;
  headerBgHex: string;
  headerTextHex: string;
  headerBorderHex: string;
  badgeBgHex: string;
  badgeBorderHex: string;
  badgeTextHex: string;
  tableHeaderBgHex: string;
  tableHeaderTextHex: string;
  tableHeaderBorderHex: string;
  cardBgHex: string;
  cardBorderHex: string;
  thankYouBgHex: string;
  thankYouBorderHex: string;
  thankYouTextHex: string;
  primaryRgb: [number, number, number];
  primaryTextRgb: [number, number, number];
  headerBgRgb: [number, number, number];
  headerBorderRgb: [number, number, number];
  badgeBgRgb: [number, number, number];
  badgeBorderRgb: [number, number, number];
  badgeTextRgb: [number, number, number];
  tableHeaderBgRgb: [number, number, number];
  tableHeaderTextRgb: [number, number, number];
  tableHeaderBorderRgb: [number, number, number];
  cardBgRgb: [number, number, number];
  cardBorderRgb: [number, number, number];
  thankYouBgRgb: [number, number, number];
  thankYouBorderRgb: [number, number, number];
  thankYouTextRgb: [number, number, number];
}

export const INVOICE_THEME_PALETTES: Record<InvoiceThemeOption, InvoiceThemePalette> = {
  green: {
    id: 'green',
    label: 'Green',
    description: 'Emerald Green Header & Accents',
    swatchColor: '#059669',
    primaryHex: '#047857',
    primaryTextHex: '#065f46',
    headerBgHex: '#ecfdf5',
    headerTextHex: '#064e3b',
    headerBorderHex: '#a7f3d0',
    badgeBgHex: '#ecfdf5',
    badgeBorderHex: '#6ee7b7',
    badgeTextHex: '#065f46',
    tableHeaderBgHex: '#065f46',
    tableHeaderTextHex: '#ffffff',
    tableHeaderBorderHex: '#047857',
    cardBgHex: '#f0fdf4',
    cardBorderHex: '#bbf7d0',
    thankYouBgHex: '#ecfdf5',
    thankYouBorderHex: '#a7f3d0',
    thankYouTextHex: '#064e3b',
    primaryRgb: [4, 120, 87],
    primaryTextRgb: [6, 95, 70],
    headerBgRgb: [236, 253, 245],
    headerBorderRgb: [167, 243, 208],
    badgeBgRgb: [236, 253, 245],
    badgeBorderRgb: [110, 231, 183],
    badgeTextRgb: [6, 95, 70],
    tableHeaderBgRgb: [6, 95, 70],
    tableHeaderTextRgb: [255, 255, 255],
    tableHeaderBorderRgb: [4, 120, 87],
    cardBgRgb: [240, 253, 244],
    cardBorderRgb: [187, 247, 208],
    thankYouBgRgb: [236, 253, 245],
    thankYouBorderRgb: [167, 243, 208],
    thankYouTextRgb: [6, 78, 59],
  },
  blue: {
    id: 'blue',
    label: 'Blue',
    description: 'Corporate Royal Blue Header & Accents',
    swatchColor: '#2563eb',
    primaryHex: '#1d4ed8',
    primaryTextHex: '#1e3a8a',
    headerBgHex: '#eff6ff',
    headerTextHex: '#1e3a8a',
    headerBorderHex: '#bfdbfe',
    badgeBgHex: '#eff6ff',
    badgeBorderHex: '#93c5fd',
    badgeTextHex: '#1e3a8a',
    tableHeaderBgHex: '#1e3a8a',
    tableHeaderTextHex: '#ffffff',
    tableHeaderBorderHex: '#1d4ed8',
    cardBgHex: '#f8fafc',
    cardBorderHex: '#bfdbfe',
    thankYouBgHex: '#eff6ff',
    thankYouBorderHex: '#bfdbfe',
    thankYouTextHex: '#1e3a8a',
    primaryRgb: [29, 78, 216],
    primaryTextRgb: [30, 58, 138],
    headerBgRgb: [239, 246, 255],
    headerBorderRgb: [191, 219, 254],
    badgeBgRgb: [239, 246, 255],
    badgeBorderRgb: [147, 197, 253],
    badgeTextRgb: [30, 58, 138],
    tableHeaderBgRgb: [30, 58, 138],
    tableHeaderTextRgb: [255, 255, 255],
    tableHeaderBorderRgb: [29, 78, 216],
    cardBgRgb: [248, 250, 252],
    cardBorderRgb: [191, 219, 254],
    thankYouBgRgb: [239, 246, 255],
    thankYouBorderRgb: [191, 219, 254],
    thankYouTextRgb: [30, 58, 138],
  },
  white: {
    id: 'white',
    label: 'White',
    description: 'Clean Minimalist White & Crisp Borders',
    swatchColor: '#ffffff',
    primaryHex: '#0f172a',
    primaryTextHex: '#0f172a',
    headerBgHex: '#ffffff',
    headerTextHex: '#0f172a',
    headerBorderHex: '#0f172a',
    badgeBgHex: '#ffffff',
    badgeBorderHex: '#0f172a',
    badgeTextHex: '#0f172a',
    tableHeaderBgHex: '#ffffff',
    tableHeaderTextHex: '#0f172a',
    tableHeaderBorderHex: '#0f172a',
    cardBgHex: '#ffffff',
    cardBorderHex: '#cbd5e1',
    thankYouBgHex: '#ffffff',
    thankYouBorderHex: '#0f172a',
    thankYouTextHex: '#0f172a',
    primaryRgb: [15, 23, 42],
    primaryTextRgb: [15, 23, 42],
    headerBgRgb: [255, 255, 255],
    headerBorderRgb: [15, 23, 42],
    badgeBgRgb: [255, 255, 255],
    badgeBorderRgb: [15, 23, 42],
    badgeTextRgb: [15, 23, 42],
    tableHeaderBgRgb: [255, 255, 255],
    tableHeaderTextRgb: [15, 23, 42],
    tableHeaderBorderRgb: [15, 23, 42],
    cardBgRgb: [255, 255, 255],
    cardBorderRgb: [203, 213, 225],
    thankYouBgRgb: [255, 255, 255],
    thankYouBorderRgb: [15, 23, 42],
    thankYouTextRgb: [15, 23, 42],
  },
  slate: {
    id: 'slate',
    label: 'Slate',
    description: 'Executive Charcoal Slate Theme',
    swatchColor: '#334155',
    primaryHex: '#334155',
    primaryTextHex: '#0f172a',
    headerBgHex: '#f8fafc',
    headerTextHex: '#0f172a',
    headerBorderHex: '#cbd5e1',
    badgeBgHex: '#f1f5f9',
    badgeBorderHex: '#94a3b8',
    badgeTextHex: '#0f172a',
    tableHeaderBgHex: '#0f172a',
    tableHeaderTextHex: '#ffffff',
    tableHeaderBorderHex: '#334155',
    cardBgHex: '#f8fafc',
    cardBorderHex: '#cbd5e1',
    thankYouBgHex: '#f1f5f9',
    thankYouBorderHex: '#cbd5e1',
    thankYouTextHex: '#0f172a',
    primaryRgb: [51, 65, 85],
    primaryTextRgb: [15, 23, 42],
    headerBgRgb: [248, 250, 252],
    headerBorderRgb: [203, 213, 225],
    badgeBgRgb: [241, 245, 249],
    badgeBorderRgb: [148, 163, 184],
    badgeTextRgb: [15, 23, 42],
    tableHeaderBgRgb: [15, 23, 42],
    tableHeaderTextRgb: [255, 255, 255],
    tableHeaderBorderRgb: [51, 65, 85],
    cardBgRgb: [248, 250, 252],
    cardBorderRgb: [203, 213, 225],
    thankYouBgRgb: [241, 245, 249],
    thankYouBorderRgb: [203, 213, 225],
    thankYouTextRgb: [15, 23, 42],
  },
  classic: {
    id: 'classic',
    label: 'Classic Pro',
    description: 'Reference Classic Navy & Gold Header Style',
    swatchColor: '#b45309',
    primaryHex: '#b45309',
    primaryTextHex: '#1e293b',
    headerBgHex: '#fffbeb',
    headerTextHex: '#0f172a',
    headerBorderHex: '#fcd34d',
    badgeBgHex: '#fef3c7',
    badgeBorderHex: '#f59e0b',
    badgeTextHex: '#92400e',
    tableHeaderBgHex: '#1e293b',
    tableHeaderTextHex: '#ffffff',
    tableHeaderBorderHex: '#b45309',
    cardBgHex: '#fffbeb',
    cardBorderHex: '#fde68a',
    thankYouBgHex: '#fffbeb',
    thankYouBorderHex: '#fcd34d',
    thankYouTextHex: '#92400e',
    primaryRgb: [180, 83, 9],
    primaryTextRgb: [30, 41, 59],
    headerBgRgb: [255, 251, 235],
    headerBorderRgb: [252, 211, 77],
    badgeBgRgb: [254, 243, 199],
    badgeBorderRgb: [245, 158, 11],
    badgeTextRgb: [146, 64, 14],
    tableHeaderBgRgb: [30, 41, 59],
    tableHeaderTextRgb: [255, 255, 255],
    tableHeaderBorderRgb: [180, 83, 9],
    cardBgRgb: [255, 251, 235],
    cardBorderRgb: [253, 230, 138],
    thankYouBgRgb: [255, 251, 235],
    thankYouBorderRgb: [252, 211, 77],
    thankYouTextRgb: [146, 64, 14],
  },
};

function drawPdfPhoneIcon(
  doc: jsPDF,
  cx: number,
  cy: number,
  radiusMm: number,
  rgb: [number, number, number]
): void {
  doc.setDrawColor(...rgb);
  doc.setFillColor(...rgb);
  doc.setLineWidth(0.25);
  const r = radiusMm;
  doc.circle(cx - r * 0.45, cy - r * 0.45, r * 0.28, 'F');
  doc.circle(cx + r * 0.45, cy + r * 0.45, r * 0.28, 'F');
  doc.setLineWidth(0.45);
  doc.line(cx - r * 0.45, cy - r * 0.45, cx - r * 0.15, cy + r * 0.15);
  doc.line(cx - r * 0.15, cy + r * 0.15, cx + r * 0.45, cy + r * 0.45);
  doc.setLineWidth(0.2);
}

function drawPdfMapPinIcon(
  doc: jsPDF,
  cx: number,
  cy: number,
  radiusMm: number,
  rgb: [number, number, number]
): void {
  doc.setDrawColor(...rgb);
  doc.setFillColor(...rgb);
  doc.setLineWidth(0.32);
  const r = radiusMm;
  doc.circle(cx, cy - r * 0.28, r * 0.62, 'S');
  doc.circle(cx, cy - r * 0.28, r * 0.2, 'F');
  doc.line(cx - r * 0.52, cy + r * 0.06, cx, cy + r * 0.92);
  doc.line(cx + r * 0.52, cy + r * 0.06, cx, cy + r * 0.92);
  doc.setLineWidth(0.2);
}

function drawPdfMailIcon(
  doc: jsPDF,
  cx: number,
  cy: number,
  radiusMm: number,
  rgb: [number, number, number]
): void {
  doc.setDrawColor(...rgb);
  doc.setLineWidth(0.3);
  const w = radiusMm * 1.75;
  const h = radiusMm * 1.25;
  const x = cx - w / 2;
  const y = cy - h / 2;
  doc.roundedRect(x, y, w, h, 0.25, 0.25, 'S');
  doc.line(x + 0.1, y + 0.1, cx, cy + h * 0.1);
  doc.line(x + w - 0.1, y + 0.1, cx, cy + h * 0.1);
  doc.setLineWidth(0.2);
}

function drawPdfUserIcon(
  doc: jsPDF,
  cx: number,
  cy: number,
  radiusMm: number,
  rgb: [number, number, number]
): void {
  doc.setDrawColor(...rgb);
  doc.setLineWidth(0.32);
  const r = radiusMm;
  doc.circle(cx, cy - r * 0.35, r * 0.42, 'S');
  doc.line(cx - r * 0.75, cy + r * 0.78, cx - r * 0.45, cy + r * 0.25);
  doc.line(cx - r * 0.45, cy + r * 0.25, cx + r * 0.45, cy + r * 0.25);
  doc.line(cx + r * 0.45, cy + r * 0.25, cx + r * 0.75, cy + r * 0.78);
  doc.setLineWidth(0.2);
}

function drawPdfReceiptIcon(
  doc: jsPDF,
  cx: number,
  cy: number,
  radiusMm: number,
  rgb: [number, number, number]
): void {
  doc.setDrawColor(...rgb);
  doc.setLineWidth(0.3);
  const w = radiusMm * 1.35;
  const h = radiusMm * 1.65;
  const x = cx - w / 2;
  const y = cy - h / 2;
  doc.rect(x, y, w, h, 'S');
  doc.line(x + 0.35, y + h * 0.35, x + w - 0.35, y + h * 0.35);
  doc.line(x + 0.35, y + h * 0.65, x + w - 0.35, y + h * 0.65);
  doc.setLineWidth(0.2);
}

function drawPdfShieldCheckIcon(
  doc: jsPDF,
  cx: number,
  cy: number,
  radiusMm: number,
  rgb: [number, number, number]
): void {
  doc.setDrawColor(...rgb);
  doc.setLineWidth(0.35);
  const r = radiusMm;
  doc.line(cx, cy - r * 0.88, cx + r * 0.75, cy - r * 0.55);
  doc.line(cx + r * 0.75, cy - r * 0.55, cx + r * 0.65, cy + r * 0.25);
  doc.line(cx + r * 0.65, cy + r * 0.25, cx, cy + r * 0.9);
  doc.line(cx, cy + r * 0.9, cx - r * 0.65, cy + r * 0.25);
  doc.line(cx - r * 0.65, cy + r * 0.25, cx - r * 0.75, cy - r * 0.55);
  doc.line(cx - r * 0.75, cy - r * 0.55, cx, cy - r * 0.88);
  // Checkmark inside shield
  doc.line(cx - r * 0.32, cy + r * 0.02, cx - r * 0.05, cy + r * 0.28);
  doc.line(cx - r * 0.05, cy + r * 0.28, cx + r * 0.38, cy - r * 0.2);
  doc.setLineWidth(0.2);
}

export function getInvoiceThemePalette(
  themeInput?: string | StoreSettings | null
): InvoiceThemePalette {
  let rawTheme: string | undefined;
  if (typeof themeInput === 'string') {
    rawTheme = themeInput;
  } else if (themeInput && typeof themeInput === 'object') {
    rawTheme = themeInput.invoiceTheme;
  }
  if (!rawTheme) {
    if (!themeInput) {
      try {
        if (typeof localStorage !== 'undefined') {
          rawTheme = localStorage.getItem('quickline_invoice_theme_v1') || undefined;
        }
      } catch {
        // ignore
      }
    }
  }
  const normalized = (rawTheme || 'green').toLowerCase().trim() as InvoiceThemeOption;
  return INVOICE_THEME_PALETTES[normalized] || INVOICE_THEME_PALETTES.green;
}

export interface ThermalLogoDimensions {
  id: ThermalLogoSizeOption;
  label: string;
  description: string;
  screenHeightPx: number;
  screenMaxWidthPx: number;
  printMaxWidthMm: number;
  printMaxHeightMm: number;
  pdfMaxLogoW: number;
  pdfMaxLogoH: number;
}

export function getThermalLogoDimensions(
  sizeInput?: string | StoreSettings | null,
  is58mm = false,
  customWidthMmArg?: number,
  customHeightMmArg?: number
): ThermalLogoDimensions {
  let rawSize: string | undefined;
  let customW: number | undefined = customWidthMmArg;
  let customH: number | undefined = customHeightMmArg;
  if (typeof sizeInput === 'string') {
    rawSize = sizeInput;
  } else if (sizeInput && typeof sizeInput === 'object') {
    rawSize = sizeInput.thermalLogoSize;
    if (typeof sizeInput.thermalLogoCustomWidthMm === 'number') {
      customW = sizeInput.thermalLogoCustomWidthMm;
    }
    if (typeof sizeInput.thermalLogoCustomHeightMm === 'number') {
      customH = sizeInput.thermalLogoCustomHeightMm;
    }
  }
  if (!rawSize) {
    if (!sizeInput) {
      try {
        if (typeof localStorage !== 'undefined') {
          rawSize = localStorage.getItem('quickline_thermal_logo_size_v1') || undefined;
        }
      } catch {
        // ignore
      }
    }
    rawSize = rawSize || 'medium';
  }
  const normalized = (rawSize || 'medium').toLowerCase().trim() as ThermalLogoSizeOption;
  if (normalized === 'custom') {
    if (typeof customW !== 'number' || Number.isNaN(customW)) {
      if (!sizeInput) {
        try {
          if (typeof localStorage !== 'undefined') {
            const savedW = Number(localStorage.getItem('quickline_thermal_logo_custom_w_v1'));
            if (!Number.isNaN(savedW) && savedW >= 12) customW = savedW;
          }
        } catch {
          // ignore
        }
      }
    }
    if (typeof customH !== 'number' || Number.isNaN(customH)) {
      if (!sizeInput) {
        try {
          if (typeof localStorage !== 'undefined') {
            const savedH = Number(localStorage.getItem('quickline_thermal_logo_custom_h_v1'));
            if (!Number.isNaN(savedH) && savedH >= 6) customH = savedH;
          }
        } catch {
          // ignore
        }
      }
    }
    const wMm = Math.min(72, Math.max(12, Math.round(customW || 44)));
    const hMm = Math.min(45, Math.max(6, Math.round(customH || 18)));
    const effectiveWMm = is58mm ? Math.min(wMm, 52) : wMm;
    return {
      id: 'custom',
      label: `Custom (${wMm}mm × ${hMm}mm)`,
      description: `Custom thermal logo (${wMm}mm × ${hMm}mm)`,
      screenHeightPx: Math.round(hMm * 3.5),
      screenMaxWidthPx: Math.round(effectiveWMm * 3.6),
      printMaxWidthMm: effectiveWMm,
      printMaxHeightMm: hMm,
      pdfMaxLogoW: is58mm ? 22 : 28,
      pdfMaxLogoH: 10.5,
    };
  }
  if (normalized === 'small') {
    return {
      id: 'small',
      label: 'Small',
      description: 'Compact thermal logo (26mm × 9mm)',
      screenHeightPx: 32,
      screenMaxWidthPx: 95,
      printMaxWidthMm: is58mm ? 20 : 26,
      printMaxHeightMm: 9,
      pdfMaxLogoW: is58mm ? 16 : 20,
      pdfMaxLogoH: 7.5,
    };
  }
  if (normalized === 'large') {
    return {
      id: 'large',
      label: 'Large',
      description: 'Prominent large thermal logo (56mm × 22mm)',
      screenHeightPx: 72,
      screenMaxWidthPx: 200,
      printMaxWidthMm: is58mm ? 40 : 56,
      printMaxHeightMm: 22,
      pdfMaxLogoW: is58mm ? 34 : 44,
      pdfMaxLogoH: 16,
    };
  }
  return {
    id: 'medium',
    label: 'Medium',
    description: 'Standard balanced thermal logo (38mm × 14mm)',
    screenHeightPx: 48,
    screenMaxWidthPx: 140,
    printMaxWidthMm: is58mm ? 28 : 38,
    printMaxHeightMm: 14,
    pdfMaxLogoW: is58mm ? 22 : 28,
    pdfMaxLogoH: 10.5,
  };
}

export interface QrCodeDimensions {
  id: QrCodeSizeOption;
  label: string;
  description: string;
  screenSizePx: number;
  a4SizePx: number;
  printSizeMm: number;
  pdfThermalSizeMm: number;
  pdfA4SizeMm: number;
}

export function getQrCodeDimensions(
  sizeInput?: string | StoreSettings | null,
  is58mm = false,
  customSizeMmArg?: number
): QrCodeDimensions {
  let rawSize: string | undefined;
  let customQrMm: number | undefined = customSizeMmArg;
  if (typeof sizeInput === 'string') {
    rawSize = sizeInput;
  } else if (sizeInput && typeof sizeInput === 'object') {
    rawSize = sizeInput.qrCodeSize || sizeInput.thermalQrSize;
    if (typeof sizeInput.thermalQrCustomSizeMm === 'number') {
      customQrMm = sizeInput.thermalQrCustomSizeMm;
    }
  }
  if (!rawSize) {
    if (!sizeInput) {
      try {
        if (typeof localStorage !== 'undefined') {
          rawSize = localStorage.getItem('quickline_qr_code_size_v1') || undefined;
        }
      } catch {
        // ignore
      }
    }
    rawSize = rawSize || 'medium';
  }
  const normalized = (rawSize || 'medium').toLowerCase().trim() as QrCodeSizeOption;
  if (normalized === 'custom') {
    if (typeof customQrMm !== 'number' || Number.isNaN(customQrMm)) {
      if (!sizeInput) {
        try {
          if (typeof localStorage !== 'undefined') {
            const savedQr = Number(localStorage.getItem('quickline_thermal_qr_custom_size_v1'));
            if (!Number.isNaN(savedQr) && savedQr >= 10) customQrMm = savedQr;
          }
        } catch {
          // ignore
        }
      }
    }
    const qrMm = Math.min(48, Math.max(10, Math.round(customQrMm || 24)));
    const effectiveQrMm = is58mm ? Math.min(qrMm, 34) : qrMm;
    return {
      id: 'custom',
      label: `Custom (${qrMm}mm × ${qrMm}mm)`,
      description: `Custom Thermal QR (${qrMm}mm × ${qrMm}mm)`,
      screenSizePx: Math.round(effectiveQrMm * 2.6),
      a4SizePx: 68,
      printSizeMm: effectiveQrMm,
      pdfThermalSizeMm: is58mm ? 15 : 20,
      pdfA4SizeMm: 21,
    };
  }
  if (normalized === 'small') {
    return {
      id: 'small',
      label: 'Small',
      description: 'Compact QR (16mm × 16mm)',
      screenSizePx: 44,
      a4SizePx: 54,
      printSizeMm: is58mm ? 13 : 16,
      pdfThermalSizeMm: is58mm ? 12 : 15,
      pdfA4SizeMm: 17,
    };
  }
  if (normalized === 'large') {
    return {
      id: 'large',
      label: 'Large',
      description: 'Prominent QR (28mm × 28mm)',
      screenSizePx: 72,
      a4SizePx: 84,
      printSizeMm: is58mm ? 21 : 28,
      pdfThermalSizeMm: is58mm ? 18 : 24,
      pdfA4SizeMm: 25,
    };
  }
  return {
    id: 'medium',
    label: 'Medium',
    description: 'Balanced Standard QR (22mm × 22mm)',
    screenSizePx: 56,
    a4SizePx: 68,
    printSizeMm: is58mm ? 17 : 22,
    pdfThermalSizeMm: is58mm ? 15 : 20,
    pdfA4SizeMm: 21,
  };
}

const LEGACY_SEED_STAFF_NAMES = new Set([
  'husain salman',
  'mohamed jaffar',
  'ali radhi',
  'sayed ahmed al-alawi',
]);

/**
 * Resolves the permanently linked Staff / Salesman name for an invoice/sale.
 * - Uses sale.salesmanName if explicitly saved on the invoice
 * - Or looks up by sale.salesmanId in the salesmen list if salesmanName was not stored
 * - If made by Owner/Admin, shows the Owner/Admin identity
 * - If no staff/salesman is assigned, returns "Not Assigned"
 * - Never displays another salesman's or seed staff's name by mistake
 */
export function resolveInvoiceStaffName(
  sale?: Sale | null,
  salesmen?: Array<{ id: string; name: string }>
): string {
  if (!sale) return 'Not Assigned';

  const rawSalesmanName = (sale.salesmanName || '').trim();
  const rawSalesmanId = (sale.salesmanId || '').trim();
  const rawAssignedStaffName = (sale.assignedStaffName || '').trim();

  if (
    sale.assignmentMode === 'unassigned' ||
    rawSalesmanId === '__not_assigned__' ||
    rawSalesmanName.toLowerCase() === 'not assigned' ||
    rawAssignedStaffName.toLowerCase() === 'not assigned'
  ) {
    return 'Not Assigned';
  }

  if (
    sale.assignmentMode === 'owner_admin' ||
    rawSalesmanId === '__owner_admin__' ||
    rawSalesmanName.toLowerCase() === 'owner / admin' ||
    rawSalesmanName.toLowerCase() === 'owner' ||
    rawSalesmanName.toLowerCase() === 'admin' ||
    rawAssignedStaffName.toLowerCase() === 'owner / admin'
  ) {
    return rawSalesmanName || rawAssignedStaffName || 'Owner / Admin';
  }

  if (sale.assignmentMode === 'staff' && (rawAssignedStaffName || rawSalesmanName)) {
    return rawAssignedStaffName || rawSalesmanName;
  }

  if (rawSalesmanName) {
    return rawSalesmanName;
  }

  if (rawAssignedStaffName) {
    return rawAssignedStaffName;
  }

  if (rawSalesmanId && Array.isArray(salesmen)) {
    const matched = salesmen.find((sm) => sm.id === rawSalesmanId);
    if (matched && matched.name && matched.name.trim()) {
      return matched.name.trim();
    }
  }

  const rawCashierName = (sale.cashierName || '').trim();
  const rawCashierId = (sale.cashierId || '').trim();

  if (rawCashierId === '__not_assigned__' || rawCashierName.toLowerCase() === 'not assigned') {
    return 'Not Assigned';
  }

  if (
    rawCashierId === '__owner_admin__' ||
    rawCashierName.toLowerCase() === 'owner / admin' ||
    rawCashierName.toLowerCase() === 'owner' ||
    rawCashierName.toLowerCase() === 'admin'
  ) {
    return rawCashierName || 'Owner / Admin';
  }

  if (rawCashierName && !LEGACY_SEED_STAFF_NAMES.has(rawCashierName.toLowerCase())) {
    return rawCashierName;
  }

  return 'Not Assigned';
}

export interface InvoicePdfOptions {
  sale?: Sale | null;
  repairTicket?: RepairTicket | null;
  settings: StoreSettings;
  customerInfo?: Customer | null;
  customers?: Customer[];
  sales?: Sale[];
  salesmen?: Salesman[];
  format: 'a4' | 'thermal';
  thermalRollWidth?: '80mm' | '58mm';
  invoiceDateTime?: {
    date: string;
    time: string;
    full: string;
  };
  paymentInfo?: {
    label: string;
    short: string;
    arabic: string;
  };
  warrantyReplacements?: WarrantyReplacementRecord[];
}

/**
 * Normalizes any image data URL (PNG, JPEG, WEBP, SVG) into a PNG data URL
 * with dimensions so jsPDF can embed it cleanly without format errors.
 */
async function loadLogoAsPng(
  logoUrl?: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!logoUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  return new Promise((resolve) => {
    try {
      const img = new Image();
      if (!logoUrl.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 120;
          const h = img.naturalHeight || img.height || 60;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve({
            dataUrl: canvas.toDataURL('image/png'),
            width: w,
            height: h,
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = logoUrl;
    } catch {
      resolve(null);
    }
  });
}

/**
 * Strips non-Latin1 characters or renders safe ASCII text for standard PDF fonts
 * while preserving all numbers, punctuation, and English labels.
 */
function renderArabicSubtitleAsPng(
  text: string,
  colorRgb: [number, number, number]
): { dataUrl: string; widthMm: number; heightMm: number } | null {
  if (typeof document === 'undefined') return null;
  try {
    const scale = 4;
    const fontSizePx = 9.5 * scale;
    const canvas = document.createElement('canvas');
    const measureCtx = canvas.getContext('2d');
    if (!measureCtx) return null;
    const fontSpec = `400 ${fontSizePx}px Inter, system-ui, -apple-system, sans-serif`;
    measureCtx.font = fontSpec;
    const measuredW = Math.ceil(measureCtx.measureText(text).width) + 8 * scale;
    const measuredH = Math.ceil(13 * scale);
    canvas.width = Math.max(1, measuredW);
    canvas.height = Math.max(1, measuredH);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.font = fontSpec;
    ctx.fillStyle = `rgb(${colorRgb[0]}, ${colorRgb[1]}, ${colorRgb[2]})`;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, measuredH / 2);
    const pxToMm = 0.23;
    return {
      dataUrl: canvas.toDataURL('image/png'),
      widthMm: (measuredW / scale) * pxToMm,
      heightMm: (measuredH / scale) * pxToMm,
    };
  } catch {
    return null;
  }
}

function safePdfText(input?: string | number | null): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    // Remove Arabic/emoji characters that standard Helvetica cannot encode
    .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, '')
    .replace(/\s+\/\s*$/g, '')
    .trim();
}

/**
 * Generates a real, multi-page A4 or Thermal PDF Blob for a Sale Invoice or Repair Ticket.
 * Guaranteed:
 * - Never overflows horizontally
 * - Automatically creates Page 2, Page 3, etc. for long invoices
 * - Thermal invoice fits its selected width (80mm or 58mm)
 * - Long item/customer text wraps cleanly
 * - Shop Logo and Shop Details come from saved Settings
 * - Zero blank pages and zero cut-off content
 */
export async function generateInvoicePdfBlob(options: InvoicePdfOptions): Promise<Blob> {
  const {
    sale,
    repairTicket,
    settings,
    customerInfo,
    customers,
    sales,
    format,
    thermalRollWidth = '80mm',
    invoiceDateTime: rawDateTime,
    paymentInfo: rawPaymentInfo,
    warrantyReplacements: explicitWarrantyReplacements,
  } = options;

  const isSale = !!sale;
  const resolvedWarrantyReplacements =
    explicitWarrantyReplacements ??
    (isSale && sale ? storage.getWarrantyReplacementsForSale(sale.id, sale.invoiceNumber) : []);
  const warrantyRemarkGroups = isSale
    ? buildOriginalInvoiceWarrantyRemarks(sale, resolvedWarrantyReplacements)
    : [];
  const warrantyRemarkTextLines = formatOriginalInvoiceRemarkLines(warrantyRemarkGroups).map((l) =>
    safePdfText(l)
  );
  const invoiceSummary = getInvoiceSummaryMetrics(sale, customerInfo, customers, sales);
  const rawDateStr = (isSale ? sale?.date || sale?.createdAt : repairTicket?.receivedDate || repairTicket?.createdAt) || new Date().toISOString();
  const parsedRawDateTime = splitDateTime12h(String(rawDateStr), '12:00 PM');
  const invoiceDateTime = rawDateTime
    ? {
        date: rawDateTime.date,
        time: formatTime12h(rawDateTime.time, rawDateTime.time || '12:00 PM'),
        full: `${rawDateTime.date} ${formatTime12h(rawDateTime.time, rawDateTime.time || '12:00 PM')}`,
      }
    : {
        date: parsedRawDateTime.date || '2026-09-26',
        time: parsedRawDateTime.time || '12:00 PM',
        full: parsedRawDateTime.full || String(rawDateStr),
      };
  const isPartialSale = isSale && (sale?.paidAmount || 0) > 0 && (sale?.dueAmount || 0) > 0;
  const baseMethodStr = String(sale?.paymentMethod || 'cash').replace('_', ' ').toUpperCase();
  const paymentInfo = rawPaymentInfo || {
    label: isSale
      ? isPartialSale
        ? `PARTIAL PAYMENT (${baseMethodStr})`
        : baseMethodStr
      : 'CASH / ADVANCE',
    short: isSale
      ? isPartialSale
        ? `PARTIAL (${baseMethodStr})`
        : baseMethodStr
      : 'CASH / ADVANCE',
    arabic: '',
  };
  const docNumber = safePdfText(isSale ? sale?.invoiceNumber : repairTicket?.ticketNumber) || 'INV-000';
  const customerName =
    safePdfText(isSale ? sale?.customerName : repairTicket?.customerName) || 'Walk-in Customer';
  const customerPhone = safePdfText(isSale ? sale?.customerPhone : repairTicket?.customerPhone);

  const shopName = safePdfText(settings?.shopName || settings?.storeName) || '';
  const shopTagline = safePdfText(settings?.tagline) || '';
  const shopAddress = safePdfText(settings?.address || settings?.location) || '';
  const shopPhone = safePdfText(settings?.phone) || '';
  const shopEmail = safePdfText(settings?.email) || '';
  const shopCr = safePdfText(settings?.crNumber) || '';
  const saleVatPresentation = resolveSaleVatPresentation(sale, settings);
  const isVatEnabled = isSale
    ? saleVatPresentation.isVatApplied
    : settings?.vatEnabled !== false && settings?.enableVat !== false;
  const shopVat = isVatEnabled
    ? safePdfText((settings?.vatNumber || '').trim())
    : '';
  const configuredTaxRate = normalizeVatRatePercent(settings?.taxRate ?? 10) || 10;
  const taxRate = isSale
    ? saleVatPresentation.taxRatePercent
    : isVatEnabled
    ? configuredTaxRate
    : 0;
  const footerPolicy = safePdfText(
    (settings?.invoiceFooter ?? settings?.receiptFooterText ?? '').trim()
  );
  const invoiceTermsText = safePdfText((settings?.invoiceTermsAndConditions ?? '').trim());

  const logoData = await loadLogoAsPng(settings?.logoUrl || settings?.logo);
  const qrData = await loadLogoAsPng(settings?.qrCodeUrl || settings?.qrCode);

  let vatQrPngData: { dataUrl: string; width: number; height: number } | null = null;
  let vatQrMissingNotice: string | null = null;
  if (isVatEnabled && isVatQrOptionEnabledForShop(settings) && isSale && sale) {
    try {
      const normalizedSaleTaxRate = saleVatPresentation.taxRatePercent;
      const vatRes = await generateVatInvoiceQrResult({
        saleId: sale.id,
        shopId: (sale.shopId || settings?.id || 'branch_1').trim(),
        publicQrId: sale.publicQrId,
        publicQrToken: sale.publicQrToken,
        baseUrl: settings?.publicInvoiceBaseUrl,
        sellerName: shopName,
        vatNumber: shopVat,
        invoiceNumber: (sale.invoiceNumber || '').trim(),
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
      });
      if (vatRes.dataUrl) {
        vatQrPngData = vatRes.dataUrl.startsWith('data:image/png')
          ? { dataUrl: vatRes.dataUrl, width: 462, height: 462 }
          : await loadLogoAsPng(vatRes.dataUrl);
      } else if (vatRes.warningMessage) {
        vatQrMissingNotice = safePdfText(vatRes.warningMessage);
      }
    } catch {
      // ignore
    }
  }

  const theme = getInvoiceThemePalette(settings);
  const thermalLogoDims = getThermalLogoDimensions(settings, thermalRollWidth === '58mm');
  const qrDims = getQrCodeDimensions(settings, thermalRollWidth === '58mm');

  // =========================================================================
  // 1. THERMAL RECEIPT PDF (80mm or 58mm width, exact measured height)
  // =========================================================================
  if (format === 'thermal') {
    const rollW = thermalRollWidth === '58mm' ? 58 : 80;
    const marginX = thermalRollWidth === '58mm' ? 2.5 : 4;
    const contentW = rollW - marginX * 2;

    // Helper function to render or dry-run thermal receipt and return final Y
    const renderThermal = (doc: jsPDF, dryRun: boolean): number => {
      let y = 4;

      // Logo & Optional QR Code ("Scan To Pay")
      if (qrData) {
        const qrSize = qrDims.pdfThermalSizeMm;
        const qrTotalH = qrSize + 3.2;
        let logoDrawW = 0;
        let logoDrawH = 0;
        if (logoData) {
          const maxSideLogoW = Math.min(thermalLogoDims.pdfMaxLogoW, contentW - qrSize - 4);
          const maxSideLogoH = thermalLogoDims.pdfMaxLogoH;
          const ratio = Math.min(maxSideLogoW / logoData.width, maxSideLogoH / logoData.height);
          logoDrawW = Math.max(8, logoData.width * ratio);
          logoDrawH = Math.max(4, logoData.height * ratio);
        }
        const rowH = Math.max(logoDrawH, qrTotalH);
        if (!dryRun) {
          if (logoData && logoDrawW > 0) {
            const logoY = y + Math.max(0, (rowH - logoDrawH) / 2);
            doc.addImage(logoData.dataUrl, 'PNG', marginX, logoY, logoDrawW, logoDrawH);
          }
          const qrX = rollW - marginX - qrSize;
          doc.addImage(qrData.dataUrl, 'PNG', qrX, y, qrSize, qrSize);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(thermalRollWidth === '58mm' ? 5.5 : 6.2);
          doc.setTextColor(0, 0, 0);
          doc.text('Scan To Pay', qrX + qrSize / 2, y + qrSize + 2.4, { align: 'center' });
        }
        y += rowH + 2;
      } else if (logoData) {
        const maxLogoW = thermalLogoDims.pdfMaxLogoW;
        const maxLogoH = thermalLogoDims.pdfMaxLogoH;
        const ratio = Math.min(maxLogoW / logoData.width, maxLogoH / logoData.height);
        const drawW = Math.max(8, logoData.width * ratio);
        const drawH = Math.max(4, logoData.height * ratio);
        if (!dryRun) {
          doc.addImage(logoData.dataUrl, 'PNG', (rollW - drawW) / 2, y, drawW, drawH);
        }
        y += drawH + 2;
      }

      // Shop Name
      if (shopName) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(thermalRollWidth === '58mm' ? 8.5 : 10);
        const nameLines: string[] = doc.splitTextToSize(shopName.toUpperCase(), contentW);
        if (!dryRun) {
          doc.setTextColor(...theme.primaryTextRgb);
          doc.text(nameLines, rollW / 2, y + 3, { align: 'center' });
        }
        y += nameLines.length * 3.8 + 1;
      }

      // Tagline
      if (shopTagline) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(thermalRollWidth === '58mm' ? 6 : 6.8);
        const taglineLines: string[] = doc.splitTextToSize(shopTagline, contentW);
        if (!dryRun) {
          doc.setTextColor(100, 116, 139);
          doc.text(taglineLines, rollW / 2, y + 2.5, { align: 'center' });
        }
        y += taglineLines.length * 2.8 + 0.8;
      }

      // Address with MapPin Icon
      if (shopAddress) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(thermalRollWidth === '58mm' ? 6 : 6.8);
        const addrLines: string[] = doc.splitTextToSize(shopAddress, contentW - 4);
        if (!dryRun) {
          const firstAddrW = doc.getTextWidth(addrLines[0] || shopAddress);
          const pinX = Math.max(marginX + 1.2, rollW / 2 - firstAddrW / 2 - 1.8);
          drawPdfMapPinIcon(doc, pinX, y + 1.7, 1.05, [15, 23, 42]);
          doc.setTextColor(71, 85, 105);
          doc.text(addrLines, rollW / 2 + 1.0, y + 2.5, { align: 'center' });
        }
        y += addrLines.length * 2.8 + 0.8;
      }

      // Phone & Email with Icons
      if (shopPhone) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(thermalRollWidth === '58mm' ? 6 : 6.8);
        const telStr = `Tel: ${shopPhone}`;
        const telLines: string[] = doc.splitTextToSize(telStr, contentW - 4);
        if (!dryRun) {
          const firstTelW = doc.getTextWidth(telLines[0] || telStr);
          const iconX = Math.max(marginX + 1.2, rollW / 2 - firstTelW / 2 - 1.8);
          drawPdfPhoneIcon(doc, iconX, y + 1.7, 1.05, [15, 23, 42]);
          doc.setTextColor(15, 23, 42);
          doc.text(telLines, rollW / 2 + 1.0, y + 2.5, { align: 'center' });
        }
        y += telLines.length * 2.8 + (shopEmail ? 0.6 : 1);
      }

      if (shopEmail) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(thermalRollWidth === '58mm' ? 6 : 6.8);
        const emailStr = `Email: ${shopEmail}`;
        const emailLines: string[] = doc.splitTextToSize(emailStr, contentW - 4);
        if (!dryRun) {
          const firstEmailW = doc.getTextWidth(emailLines[0] || emailStr);
          const mailX = Math.max(marginX + 1.2, rollW / 2 - firstEmailW / 2 - 1.8);
          drawPdfMailIcon(doc, mailX, y + 1.7, 1.0, [15, 23, 42]);
          doc.setTextColor(71, 85, 105);
          doc.text(emailLines, rollW / 2 + 1.0, y + 2.5, { align: 'center' });
        }
        y += emailLines.length * 2.8 + 1;
      }

      // CR & VAT (Show VAT Registration Number ONLY when VAT is enabled)
      const crVatStr = [
        shopCr ? `CR: ${shopCr}` : '',
        isVatEnabled && shopVat ? `VAT: ${shopVat}` : '',
      ]
        .filter(Boolean)
        .join('  |  ');
      if (crVatStr) {
        const crVatLines: string[] = doc.splitTextToSize(crVatStr, contentW);
        doc.setFont('helvetica', 'bold');
        if (!dryRun) {
          doc.setTextColor(15, 23, 42);
          doc.text(crVatLines, rollW / 2, y + 2.5, { align: 'center' });
        }
        y += crVatLines.length * 2.8 + 1.5;
      }

      // Doc Type Pill
      const badgeTitle = isSale
        ? isVatEnabled
          ? 'SIMPLIFIED TAX INVOICE'
          : 'SALES INVOICE'
        : 'REPAIR JOB TICKET';
      if (!dryRun) {
        doc.setFillColor(...theme.badgeBgRgb);
        doc.setDrawColor(...theme.badgeBorderRgb);
        doc.roundedRect(marginX + 2, y, contentW - 4, 4.5, 1, 1, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(...theme.badgeTextRgb);
        doc.text(badgeTitle, rollW / 2, y + 3, { align: 'center' });
      }
      y += 6;

      // Dashed divider
      if (!dryRun) {
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.2);
        doc.line(marginX, y, rollW - marginX, y);
      }
      y += 2.5;

      // Metadata helper
      const drawMetaRow = (label: string, val: string, boldVal = false) => {
        if (!val) return;
        doc.setFontSize(thermalRollWidth === '58mm' ? 6.2 : 7);
        const labelW = thermalRollWidth === '58mm' ? 14 : 18;
        const valLines: string[] = doc.splitTextToSize(val, contentW - labelW);
        if (!dryRun) {
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(100, 116, 139);
          doc.text(label, marginX, y + 2.5);
          doc.setFont('helvetica', boldVal ? 'bold' : 'normal');
          doc.setTextColor(15, 23, 42);
          doc.text(valLines, rollW - marginX, y + 2.5, { align: 'right' });
        }
        y += Math.max(1, valLines.length) * 3;
      };

      drawMetaRow('Invoice No:', docNumber, true);
      drawMetaRow('Date:', invoiceDateTime.date);
      drawMetaRow('Time:', invoiceDateTime.time);
      drawMetaRow('Customer:', customerName, true);
      if (customerPhone) drawMetaRow('Contact:', customerPhone);
      if (isSale && sale) {
        const staffDisplay = resolveInvoiceStaffName(sale, options.salesmen);
        drawMetaRow('Staff / Salesman:', safePdfText(staffDisplay), true);
      }

      y += 1;
      if (!dryRun) {
        doc.setDrawColor(148, 163, 184);
        doc.line(marginX, y, rollW - marginX, y);
      }
      y += 2;

      // Items section
      if (isSale && sale) {
        if (isVatEnabled) {
          const colItemW = contentW * 0.24;
          const colQtyW = contentW * 0.08;
          const colRateW = contentW * 0.16;
          const colVatW = contentW * 0.15;
          const colIncRateW = contentW * 0.18;
          const colTotW = contentW * 0.19;

          const xItem = marginX;
          const xQty = xItem + colItemW + colQtyW / 2;
          const xRate = xItem + colItemW + colQtyW + colRateW - 0.6;
          const xVat = xItem + colItemW + colQtyW + colRateW + colVatW - 0.6;
          const xIncRate = xItem + colItemW + colQtyW + colRateW + colVatW + colIncRateW - 0.6;
          const xTot = rollW - marginX;

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(thermalRollWidth === '58mm' ? 4.3 : 5.2);
          if (!dryRun) {
            doc.setTextColor(15, 23, 42);
            doc.text('Item Name', xItem, y + 2.2);
            doc.text('Qty', xQty, y + 2.2, { align: 'center' });
            doc.text('Unit/Price', xRate, y + 2.2, { align: 'right' });
            doc.text(`VAT/${taxRate}%`, xVat, y + 2.2, { align: 'right' });
            doc.text('Unit/Incld VAT', xIncRate, y + 2.2, { align: 'right' });
            doc.text('Total Incld VAT', xTot, y + 2.2, { align: 'right' });
          }
          y += 3.2;
          if (!dryRun) {
            doc.setDrawColor(203, 213, 225);
            doc.line(marginX, y, rollW - marginX, y);
          }
          y += 1.5;

          sale.items.forEach((item) => {
            const normalizedItemRate = normalizeVatRatePercent(item.taxRate);
            const itemTaxRate =
              item.vatApplicable === false || item.taxRate === 0
                ? 0
                : normalizedItemRate > 0
                ? normalizedItemRate
                : taxRate || 0;
            const taxFraction = itemTaxRate / 100;
            const unitRate = Number(item.unitPrice) || 0;
            const unitVat = Number((unitRate * taxFraction).toFixed(3));
            const includeVatUnitRate = Number((unitRate + unitVat).toFixed(3));
            const disp = getSaleItemDiscountDisplay(item, itemTaxRate);

            const itemFontSize = thermalRollWidth === '58mm' ? 5.2 : 6.0;
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(itemFontSize);
            const prodName = safePdfText(item.productName) || 'Item';
            const nameLines: string[] = doc.splitTextToSize(prodName, colItemW - 1);

            const warrantyLines: string[] = [];
            if (item.warranty) {
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(itemFontSize - 0.6);
              warrantyLines.push(
                ...doc.splitTextToSize(
                  `Warranty: ${safePdfText(item.warranty)} - Verified`,
                  colItemW - 2
                )
              );
            }

            const subLines: string[] = [];
            if (item.imeiNumbers && item.imeiNumbers.length > 0) {
              const imeiText = `IMEI: ${item.imeiNumbers.map((im) => safePdfText(im)).join(', ')}`;
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(itemFontSize - 0.6);
              subLines.push(...doc.splitTextToSize(imeiText, colItemW - 1));
            }
            if (item.sourceLocationName && item.stockType !== 'consignment') {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(itemFontSize - 0.6);
              subLines.push(
                ...doc.splitTextToSize(`Stock: ${safePdfText(item.sourceLocationName)}`, colItemW - 1)
              );
            }

            const discSubBlockH = disp.hasDiscount ? 4.8 : 0;

            if (!dryRun) {
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(itemFontSize);
              doc.setTextColor(15, 23, 42);
              doc.text(nameLines, xItem, y + 2.4);

              doc.setFont('helvetica', 'normal');
              doc.text(String(item.quantity), xQty, y + 2.4, { align: 'center' });
              doc.text(unitRate.toFixed(3), xRate, y + 2.4, { align: 'right' });
              doc.text(unitVat.toFixed(3), xVat, y + 2.4, { align: 'right' });
              doc.setFont('helvetica', 'bold');
              doc.text(includeVatUnitRate.toFixed(3), xIncRate, y + 2.4, { align: 'right' });
              doc.text(
                (disp.hasDiscount ? disp.grossIncVat : disp.netIncVat).toFixed(3),
                xTot,
                y + 2.4,
                { align: 'right' }
              );

              let subOffsetY = y + 2.4 + nameLines.length * 2.5;
              if (warrantyLines.length > 0) {
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(itemFontSize - 0.6);
                doc.setTextColor(4, 120, 87);
                doc.text(warrantyLines, xItem, subOffsetY);
                subOffsetY += warrantyLines.length * 2.2;
              }

              if (subLines.length > 0) {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(itemFontSize - 0.6);
                doc.setTextColor(71, 85, 105);
                doc.text(subLines, xItem, subOffsetY);
                subOffsetY += subLines.length * 2.2;
              }

              if (disp.hasDiscount) {
                const indentX = xItem + (thermalRollWidth === '58mm' ? 3.5 : 5);
                const colonX = xIncRate - 1;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(itemFontSize - 0.5);
                doc.setTextColor(15, 23, 42);
                doc.text(disp.discountLabel, indentX, subOffsetY);
                doc.text(':', colonX, subOffsetY);
                doc.text(`-${disp.discountIncVat.toFixed(3)}`, xTot, subOffsetY, { align: 'right' });

                subOffsetY += 2.3;
                doc.text('Final amount', indentX, subOffsetY);
                doc.text(':', colonX, subOffsetY);
                doc.text(disp.netIncVat.toFixed(3), xTot, subOffsetY, { align: 'right' });
              }
            }

            const rowH =
              nameLines.length * 2.5 +
              (warrantyLines.length + subLines.length) * 2.2 +
              discSubBlockH +
              1.5;
            y += rowH;
          });
        } else {
          const colItemW = contentW * 0.44;
          const colQtyW = contentW * 0.12;
          const colRateW = contentW * 0.22;
          const colTotW = contentW * 0.22;

          const xItem = marginX;
          const xQty = marginX + colItemW + colQtyW / 2;
          const xRate = marginX + colItemW + colQtyW + colRateW;
          const xTot = rollW - marginX;

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(thermalRollWidth === '58mm' ? 5.8 : 6.5);
          if (!dryRun) {
            doc.setTextColor(100, 116, 139);
            doc.text('ITEM / IMEI', xItem, y + 2.2);
            doc.text('QTY', xQty, y + 2.2, { align: 'center' });
            doc.text('RATE', xRate, y + 2.2, { align: 'right' });
            doc.text('TOTAL BHD', xTot, y + 2.2, { align: 'right' });
          }
          y += 3.2;
          if (!dryRun) {
            doc.setDrawColor(203, 213, 225);
            doc.line(marginX, y, rollW - marginX, y);
          }
          y += 1.5;

          sale.items.forEach((item) => {
            const disp = getSaleItemDiscountDisplay(item, 0);
            const itemFontSize = thermalRollWidth === '58mm' ? 6 : 6.8;
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(itemFontSize);
            const prodName = safePdfText(item.productName) || 'Item';
            const nameLines: string[] = doc.splitTextToSize(prodName, colItemW - 1);

            const warrantyLines: string[] = [];
            if (item.warranty) {
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(itemFontSize - 0.8);
              warrantyLines.push(
                ...doc.splitTextToSize(
                  `Warranty: ${safePdfText(item.warranty)} - Verified`,
                  colItemW - 4
                )
              );
            }

            const subLines: string[] = [];
            if (item.imeiNumbers && item.imeiNumbers.length > 0) {
              const imeiText = `IMEI: ${item.imeiNumbers.map((im) => safePdfText(im)).join(', ')}`;
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(itemFontSize - 0.8);
              subLines.push(...doc.splitTextToSize(imeiText, colItemW - 1));
            }
            if (item.sourceLocationName && item.stockType !== 'consignment') {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(itemFontSize - 0.8);
              subLines.push(
                ...doc.splitTextToSize(`Stock: ${safePdfText(item.sourceLocationName)}`, colItemW - 1)
              );
            }

            const discSubBlockH = disp.hasDiscount ? 5.2 : 0;

            if (!dryRun) {
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(itemFontSize);
              doc.setTextColor(15, 23, 42);
              doc.text(nameLines, xItem, y + 2.4);

              doc.setFont('helvetica', 'normal');
              doc.text(String(item.quantity), xQty, y + 2.4, { align: 'center' });
              doc.text(disp.unitPrice.toFixed(3), xRate, y + 2.4, { align: 'right' });
              doc.setFont('helvetica', 'bold');
              doc.text(
                (disp.hasDiscount ? disp.grossAmount : disp.netAmount).toFixed(3),
                xTot,
                y + 2.4,
                { align: 'right' }
              );

              let subOffsetY = y + 2.4 + nameLines.length * 2.7;
              if (warrantyLines.length > 0) {
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(itemFontSize - 0.8);
                doc.setTextColor(4, 120, 87);
                doc.text(warrantyLines, xItem, subOffsetY);
                const lastLine = warrantyLines[warrantyLines.length - 1] || '';
                const lastLineW = doc.getTextWidth(lastLine);
                const ckX = xItem + lastLineW + 0.8;
                const ckY = subOffsetY + (warrantyLines.length - 1) * 2.4 - 0.7;
                doc.setDrawColor(4, 120, 87);
                doc.setLineWidth(0.35);
                doc.line(ckX, ckY + 0.2, ckX + 0.5, ckY + 0.7);
                doc.line(ckX + 0.5, ckY + 0.7, ckX + 1.4, ckY - 0.4);
                doc.setLineWidth(0.2);
                subOffsetY += warrantyLines.length * 2.4;
              }

              if (subLines.length > 0) {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(itemFontSize - 0.8);
                doc.setTextColor(71, 85, 105);
                doc.text(subLines, xItem, subOffsetY);
                subOffsetY += subLines.length * 2.4;
              }

              if (disp.hasDiscount) {
                const indentX = xItem + (thermalRollWidth === '58mm' ? 4 : 6);
                const colonX = xRate - 1;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(itemFontSize - 0.7);
                doc.setTextColor(15, 23, 42);
                doc.text(disp.discountLabel, indentX, subOffsetY);
                doc.text(':', colonX, subOffsetY);
                doc.text(`-${disp.discountAmount.toFixed(3)}`, xTot, subOffsetY, { align: 'right' });

                subOffsetY += 2.5;
                doc.text('Final amount', indentX, subOffsetY);
                doc.text(':', colonX, subOffsetY);
                doc.text(disp.netAmount.toFixed(3), xTot, subOffsetY, { align: 'right' });
              }
            }

            const rowH =
              nameLines.length * 2.7 +
              (warrantyLines.length + subLines.length) * 2.4 +
              discSubBlockH +
              1.5;
            y += rowH;
          });
        }

        y += 1;
        if (!dryRun) {
          doc.setDrawColor(148, 163, 184);
          doc.line(marginX, y, rollW - marginX, y);
        }
        y += 2;

        // Totals
        drawMetaRow(`Qty: ${invoiceSummary.totalQty}`, formatBHD(sale.subtotal), true);
        drawMetaRow('Subtotal:', formatBHD(sale.subtotal));
        if (sale.discount > 0) {
          drawMetaRow('Discount:', `-${formatBHD(sale.discount)}`);
        }
        if (isVatEnabled) {
          drawMetaRow(`VAT ${taxRate}%:`, formatBHD(sale.taxAmount || 0));
        }
        if ((sale.additionalCharges || 0) > 0) {
          drawMetaRow(
            `${safePdfText((sale.additionalChargesLabel || '').trim() || 'Additional Charges')}:`,
            `+${formatBHD(sale.additionalCharges!)}`
          );
        }

        y += 0.5;
        if (!dryRun) {
          doc.setDrawColor(203, 213, 225);
          doc.line(marginX, y, rollW - marginX, y);
        }
        y += 1.5;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(thermalRollWidth === '58mm' ? 7.2 : 8.2);
        if (!dryRun) {
          doc.setTextColor(15, 23, 42);
          doc.text('Grand Total:', marginX, y + 2.8);
          doc.setTextColor(...theme.primaryRgb);
          doc.text(formatBHD(sale.grandTotal), rollW - marginX, y + 2.8, { align: 'right' });
        }
        y += 4.2;

        const saleWordsStr = safePdfText(
          `In Words: ${formatBHD(sale.grandTotal)} - ${formatAmountInWords(sale.grandTotal, settings?.currency)}`
        );
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(thermalRollWidth === '58mm' ? 5.6 : 6.2);
        const saleWordsLines: string[] = doc.splitTextToSize(saleWordsStr, contentW);
        if (!dryRun) {
          doc.setTextColor(30, 41, 59);
          doc.text(saleWordsLines, marginX, y + 2.2);
        }
        y += saleWordsLines.length * 2.5 + 1.2;

        drawMetaRow('Payment:', safePdfText(paymentInfo.short), true);
        drawMetaRow('Received:', formatBHD(invoiceSummary.received), true);
        drawMetaRow('Balance:', formatBHD(invoiceSummary.balance), invoiceSummary.balance > 0);
        drawMetaRow('Previous Bal.:', formatBHD(invoiceSummary.previousBalance));
        drawMetaRow('Current Bal.:', formatBHD(invoiceSummary.currentBalance), true);
        drawMetaRow('You Saved:', formatBHD(invoiceSummary.youSaved), true);

        const cleanNotes = sanitizeCustomerNotes(sale.notes);
        if (cleanNotes) {
          y += 1;
          const noteLines: string[] = doc.splitTextToSize(
            `Notes: ${safePdfText(cleanNotes)}`,
            contentW - 2
          );
          if (!dryRun) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6);
            doc.setTextColor(51, 65, 85);
            doc.text(noteLines, marginX + 1, y + 2.5);
          }
          y += noteLines.length * 2.6 + 1.5;
        }

        if (warrantyRemarkGroups.length > 0 && warrantyRemarkTextLines.length > 0) {
          y += 1.5;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(thermalRollWidth === '58mm' ? 5.6 : 6.1);
          const wrappedWarrantyLines: string[] = [];
          warrantyRemarkTextLines.forEach((rawLine) => {
            if (!rawLine) return;
            const split = doc.splitTextToSize(rawLine, contentW - 4);
            wrappedWarrantyLines.push(...split);
          });
          const boxH = wrappedWarrantyLines.length * 2.5 + 3.5;
          if (!dryRun) {
            doc.setFillColor(245, 243, 255);
            doc.setDrawColor(167, 139, 250);
            doc.setLineWidth(0.25);
            doc.roundedRect(marginX, y, contentW, boxH, 1, 1, 'FD');
            doc.setTextColor(76, 29, 149);
            doc.text(wrappedWarrantyLines, marginX + 2, y + 3);
          }
          y += boxH + 2;
        }
      } else if (repairTicket) {
        const fin = getRepairFinancials(repairTicket);
        const statusStr = safePdfText((repairTicket.status || 'received').replace(/_/g, ' ').toUpperCase());
        const imeiStr = safePdfText(repairTicket.deviceImei || repairTicket.imeiOrSerial || 'N/A');
        const colorStr = safePdfText(repairTicket.deviceColor || 'N/A');
        const passcodeStr = safePdfText(repairTicket.devicePasscode || repairTicket.passcode || 'None');
        const notesStr = safePdfText(repairTicket.technicianNotes || repairTicket.notes || 'None');
        const estCostVal = repairTicket.estimatedCost ?? fin.laborCost ?? 0;

        drawMetaRow('Repair Status:', statusStr, true);
        drawMetaRow('Technician:', safePdfText(repairTicket.technicianName || 'Unassigned'), true);
        drawMetaRow('Brand:', safePdfText(repairTicket.deviceBrand || 'N/A'), true);
        drawMetaRow('Model:', safePdfText(repairTicket.deviceModel || 'N/A'), true);
        drawMetaRow('IMEI:', imeiStr);
        drawMetaRow('Device Color:', colorStr);
        drawMetaRow('Passcode:', passcodeStr, true);
        drawMetaRow('Customer Issue:', safePdfText(repairTicket.issueDescription || 'N/A'));
        drawMetaRow('Notes:', notesStr);

        if (repairTicket.spareParts && repairTicket.spareParts.length > 0) {
          y += 1;
          repairTicket.spareParts.forEach((sp) => {
            const qty = Number(sp.quantity) || 1;
            drawMetaRow(`Part (${safePdfText(sp.partName)}):`, `x${qty}`);
          });
        }

        y += 1;
        if (!dryRun) {
          doc.setDrawColor(148, 163, 184);
          doc.line(marginX, y, rollW - marginX, y);
        }
        y += 1.5;

        drawMetaRow('Total Cost:', formatBHD(fin.repairTotal), true);
        const repWordsStr = safePdfText(
          `In Words: ${formatBHD(fin.repairTotal)} - ${formatAmountInWords(fin.repairTotal, settings?.currency)}`
        );
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(thermalRollWidth === '58mm' ? 5.6 : 6.2);
        const repWordsLines: string[] = doc.splitTextToSize(repWordsStr, contentW);
        if (!dryRun) {
          doc.setTextColor(30, 41, 59);
          doc.text(repWordsLines, marginX, y + 2.2);
        }
        y += repWordsLines.length * 2.5 + 1;
        drawMetaRow('Advance:', formatBHD(fin.advancePaid), true);
        drawMetaRow('Balance:', formatBHD(fin.balanceDue), true);
      }

      // Footer Policy (Only if entered in Settings)
      if (footerPolicy) {
        y += 1.5;
        if (!dryRun) {
          doc.setDrawColor(203, 213, 225);
          doc.line(marginX, y, rollW - marginX, y);
        }
        y += 2;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6);
        if (!dryRun) {
          doc.setTextColor(71, 85, 105);
          doc.text('EXCHANGE & WARRANTY POLICY', rollW / 2, y + 2.2, { align: 'center' });
        }
        y += 3.2;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.8);
        const policyLines: string[] = doc.splitTextToSize(footerPolicy, contentW);
        if (!dryRun) {
          doc.setTextColor(100, 116, 139);
          doc.text(policyLines, rollW / 2, y + 2.2, { align: 'center' });
        }
        y += policyLines.length * 2.5 + 2;
      }

      if (invoiceTermsText) {
        if (!dryRun) {
          doc.setDrawColor(203, 213, 225);
          doc.line(marginX, y, rollW - marginX, y);
        }
        y += 1.5;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6);
        if (!dryRun) {
          doc.setTextColor(71, 85, 105);
          doc.text('INVOICE TERMS & CONDITIONS', rollW / 2, y + 2.2, { align: 'center' });
        }
        y += 3.2;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.8);
        const customTermsLines: string[] = doc.splitTextToSize(invoiceTermsText, contentW);
        if (!dryRun) {
          doc.setTextColor(100, 116, 139);
          doc.text(customTermsLines, rollW / 2, y + 2.2, { align: 'center' });
        }
        y += customTermsLines.length * 2.5 + 2;
      }

      if (vatQrPngData) {
        y += 1;
        if (!dryRun) {
          doc.setDrawColor(203, 213, 225);
          doc.line(marginX, y, rollW - marginX, y);
        }
        y += 2;
        const vSize = thermalRollWidth === '58mm' ? 32 : 36;
        const vX = (rollW - vSize) / 2;
        if (!dryRun) {
          doc.addImage(vatQrPngData.dataUrl, 'PNG', vX, y, vSize, vSize);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(5.5);
          doc.setTextColor(51, 65, 85);
          doc.text('VAT VERIFICATION QR', rollW / 2, y + vSize + 2.5, { align: 'center' });
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(4.8);
          doc.setTextColor(100, 116, 139);
          doc.text(`TRN: ${shopVat}`, rollW / 2, y + vSize + 5.2, { align: 'center' });
        }
        y += vSize + 7.5;
      } else if (vatQrMissingNotice) {
        y += 1;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.2);
        const noticeLines: string[] = doc.splitTextToSize(vatQrMissingNotice, contentW);
        if (!dryRun) {
          doc.setTextColor(180, 83, 9);
          doc.text(noticeLines, rollW / 2, y + 2, { align: 'center' });
        }
        y += noticeLines.length * 2.4 + 3;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      if (!dryRun) {
        doc.setTextColor(15, 23, 42);
        doc.text('Thank you for shopping with us!', rollW / 2, y + 2.5, { align: 'center' });
      }
      y += 5;

      return y + 3;
    };

    // Pass 1: measure exact height required
    const measureDoc = new jsPDF({ unit: 'mm', format: [rollW, 200] });
    const exactHeight = Math.max(75, Math.ceil(renderThermal(measureDoc, true)));

    // Pass 2: render onto exact-height thermal roll (no blank space, no cut-off)
    const thermalDoc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [rollW, exactHeight],
    });
    renderThermal(thermalDoc, false);
    return thermalDoc.output('blob');
  }

  // =========================================================================
  // 2. STANDARD A4 INVOICE PDF (210mm x 297mm with automatic multi-page)
  // =========================================================================
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 10;
  const contentW = pageW - marginX * 2; // 190mm
  const bottomLimit = pageH - 15; // 282mm

  let y = 10;

  // --- Top Header (Matching On-Screen A4 Preview) ---
  if (theme.id === 'classic') {
    doc.setFillColor(30, 41, 59);
    doc.rect(marginX, y, contentW * 0.55, 1.5, 'F');
    doc.setFillColor(180, 83, 9);
    doc.rect(marginX + contentW * 0.55, y, contentW * 0.45, 1.5, 'F');
    y += 2.5;
  }

  const headerPad = 3.5;
  const leftMaxW = 108;
  const innerLeftX = marginX + headerPad;
  let logoDrawW = 0;
  let logoDrawH = 0;
  let textStartX = innerLeftX;

  if (logoData) {
    const maxLogoW = 26;
    const maxLogoH = 12;
    const ratio = Math.min(maxLogoW / logoData.width, maxLogoH / logoData.height);
    logoDrawW = Math.max(10, logoData.width * ratio);
    logoDrawH = Math.max(6, logoData.height * ratio);
    textStartX = innerLeftX + logoDrawW + 4.5;
  }

  const titleAvailW = leftMaxW - (textStartX - innerLeftX) - 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  const shopTitleLines: string[] = doc.splitTextToSize(shopName, Math.max(40, titleAvailW));
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  const tagLines: string[] = doc.splitTextToSize(shopTagline, leftMaxW - (textStartX - innerLeftX));
  doc.setFontSize(7.8);
  const addrLines: string[] = doc.splitTextToSize(shopAddress, leftMaxW - 5);

  const staffDisplay = isSale && sale ? resolveInvoiceStaffName(sale, options.salesmen) : '';
  const isRepairSale = Boolean(isSale && sale && sale.invoiceType === 'repair');
  const qrA4Size = qrData ? qrDims.pdfA4SizeMm : 0;
  const qrCardW = qrData ? qrA4Size + 3 : 0;
  const qrCardH = qrData ? qrA4Size + 6 : 0;

  const topBrandBlockH = Math.max(
    logoData ? logoDrawH + 3 : 9,
    shopTitleLines.length * 4.8 + tagLines.length * 3.5 + 1.5
  );
  const contactBlockH =
    addrLines.length * 3.6 +
    3.8 +
    (shopEmail ? 3.8 : 0) +
    4.8;
  const leftTotalH = headerPad * 2 + topBrandBlockH + contactBlockH;

  const rightRowsCount =
    3 + (isRepairSale && sale?.repairTicketNumber ? 1 : 0) + (isSale && sale ? 1 : 0);
  const rightMetaTotalH = headerPad * 2 + 9 + rightRowsCount * 3.8;
  const headerBoxH = Math.max(leftTotalH, rightMetaTotalH, qrData ? qrCardH + headerPad * 2 : 0);

  // Header container background & border
  doc.setFillColor(...theme.headerBgRgb);
  doc.setDrawColor(...theme.headerBorderRgb);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentW, headerBoxH, 2.5, 2.5, 'FD');

  let leftY = y + headerPad;
  if (logoData) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.roundedRect(innerLeftX, leftY, logoDrawW + 2, logoDrawH + 2, 1.5, 1.5, 'FD');
    doc.addImage(logoData.dataUrl, 'PNG', innerLeftX + 1, leftY + 1, logoDrawW, logoDrawH);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(...theme.primaryTextRgb);
  doc.text(shopTitleLines, textStartX, leftY + 4.2);

  // POS ERP Pill next to Shop Name
  const firstTitleW = doc.getTextWidth(shopTitleLines[0] || shopName);
  const pillX = Math.min(innerLeftX + leftMaxW - 14, textStartX + firstTitleW + 2.5);
  doc.setFillColor(...theme.badgeBgRgb);
  doc.setDrawColor(...theme.badgeBorderRgb);
  doc.setLineWidth(0.25);
  doc.roundedRect(pillX, leftY + 0.6, 13.5, 4.2, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.8);
  doc.setTextColor(...theme.badgeTextRgb);
  doc.text('POS ERP', pillX + 6.75, leftY + 3.4, { align: 'center' });

  let titleBottomY = leftY + shopTitleLines.length * 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text(tagLines, textStartX, titleBottomY + 2.8);
  leftY = y + headerPad + topBrandBlockH + 1;

  // Address with Location (MapPin) Icon
  if (shopAddress && addrLines.length > 0) {
    drawPdfMapPinIcon(doc, innerLeftX + 1.4, leftY + 1.9, 1.35, theme.primaryRgb);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(addrLines, innerLeftX + 4.2, leftY + 2.8);
    leftY += addrLines.length * 3.6;
  }

  // Phone with Phone Icon + Email with Mail Icon
  if (shopPhone || shopEmail) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);
    let emailStartX = innerLeftX;
    if (shopPhone) {
      drawPdfPhoneIcon(doc, innerLeftX + 1.4, leftY + 1.9, 1.3, theme.primaryRgb);
      const telText = `Tel: ${shopPhone}`;
      doc.text(telText, innerLeftX + 4.2, leftY + 2.8);
      emailStartX = innerLeftX + 4.2 + doc.getTextWidth(telText) + 4.5;
    }

    if (shopEmail) {
      if (shopPhone && emailStartX + doc.getTextWidth(`Email: ${shopEmail}`) + 5 <= innerLeftX + leftMaxW) {
        drawPdfMailIcon(doc, emailStartX + 1.4, leftY + 1.9, 1.25, theme.primaryRgb);
        doc.text(`Email: ${shopEmail}`, emailStartX + 4.2, leftY + 2.8);
        leftY += 3.8;
      } else {
        if (shopPhone) leftY += 3.6;
        drawPdfMailIcon(doc, innerLeftX + 1.4, leftY + 1.9, 1.25, theme.primaryRgb);
        doc.text(`Email: ${shopEmail}`, innerLeftX + 4.2, leftY + 2.8);
        leftY += 3.8;
      }
    } else {
      leftY += 3.8;
    }
  }

  // CR & VAT Row
  if (shopCr || (isVatEnabled && shopVat)) {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(innerLeftX, leftY + 0.4, innerLeftX + leftMaxW - 6, leftY + 0.4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    let regX = innerLeftX;
    if (shopCr) {
      doc.setTextColor(30, 41, 59);
      const crText = `CR No: ${shopCr}`;
      doc.text(crText, regX, leftY + 3.5);
      regX += doc.getTextWidth(crText) + 5;
    }
    if (isVatEnabled && shopVat) {
      doc.setTextColor(29, 78, 216);
      doc.text(`VAT TRN: ${shopVat}`, regX, leftY + 3.5);
    }
  }

  // Right Header: Badge, Invoice Meta & Optional QR Code ("Scan To Pay")
  let rightY = y + headerPad;
  const innerRightEdge = pageW - marginX - headerPad;
  const rightX = qrData ? innerRightEdge - qrCardW - 3.5 : innerRightEdge;

  if (qrData) {
    const qrBoxX = innerRightEdge - qrCardW;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.roundedRect(qrBoxX, rightY, qrCardW, qrCardH, 1.8, 1.8, 'FD');
    doc.addImage(qrData.dataUrl, 'PNG', qrBoxX + 1.5, rightY + 1.2, qrA4Size, qrA4Size);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...theme.primaryTextRgb);
    doc.text('SCAN TO PAY', qrBoxX + qrCardW / 2, rightY + qrA4Size + 4.2, { align: 'center' });
  }

  const docBadgeText = isSale
    ? isRepairSale
      ? 'REPAIR INVOICE'
      : isVatEnabled
      ? 'TAX INVOICE'
      : 'SALES INVOICE'
    : 'REPAIR JOB INVOICE';

  doc.setFillColor(...theme.badgeBgRgb);
  doc.setDrawColor(...theme.badgeBorderRgb);
  doc.setLineWidth(0.3);
  doc.roundedRect(rightX - 54, rightY, 54, 6.8, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...theme.badgeTextRgb);
  doc.text(docBadgeText, rightX - 27, rightY + 4.5, { align: 'center' });
  rightY += 9;

  const drawRightMeta = (lbl: string, val: string, bold = false) => {
    if (!val) return;
    doc.setFontSize(7.6);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    const valW = doc.getTextWidth(val);
    doc.setTextColor(bold ? 15 : 30, bold ? 23 : 41, bold ? 42 : 59);
    doc.text(val, rightX, rightY + 2.8, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(148, 163, 184);
    doc.text(lbl, rightX - valW - 1.5, rightY + 2.8, { align: 'right' });
    rightY += 3.8;
  };

  drawRightMeta('Invoice Number:', docNumber, true);
  if (isRepairSale && sale?.repairTicketNumber) {
    drawRightMeta('Repair Ticket ID:', safePdfText(sale.repairTicketNumber), true);
  }
  drawRightMeta('Invoice Date:', invoiceDateTime.date);
  drawRightMeta('Invoice Time:', invoiceDateTime.time);
  if (isSale && sale) {
    drawRightMeta('Staff / Salesman:', safePdfText(staffDisplay), true);
  }

  y += headerBoxH + 3.5;

  // --- Customer & Transaction Overview Cards (2 columns) ---
  const cardGap = 4;
  const cardW = (contentW - cardGap) / 2; // 93mm each
  const leftCardX = marginX;
  const rightCardX = marginX + cardW + cardGap;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const custNameLines: string[] = doc.splitTextToSize(customerName, cardW - 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const custAddrStr = customerInfo?.address ? `Address: ${safePdfText(customerInfo.address)}` : '';
  const custAddrLines: string[] = custAddrStr ? doc.splitTextToSize(custAddrStr, cardW - 6) : [];
  const payChannelLines: string[] = doc.splitTextToSize(
    safePdfText(paymentInfo.label),
    cardW - 34
  );

  const leftCardContentH =
    6.5 +
    custNameLines.length * 3.8 +
    4 +
    (customerInfo?.cprNumber ? 3.8 : 0) +
    custAddrLines.length * 3.5 +
    6;
  const rightCardContentH = 6.5 + 5 + Math.max(1, payChannelLines.length) * 3.6 + 4 + 6;
  const cardH = Math.max(25, leftCardContentH, rightCardContentH);

  // Draw Left Card (with User Icon)
  doc.setFillColor(...theme.cardBgRgb);
  doc.setDrawColor(...theme.cardBorderRgb);
  doc.setLineWidth(0.3);
  doc.roundedRect(leftCardX, y, cardW, cardH, 2, 2, 'FD');

  let cy = y + 4.6;
  drawPdfUserIcon(doc, leftCardX + 4.3, cy - 0.9, 1.35, theme.primaryTextRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...theme.primaryTextRgb);
  doc.text('BILLED TO / CUSTOMER INFORMATION', leftCardX + 7.2, cy);
  cy += 4.4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(custNameLines, leftCardX + 3, cy);
  cy += custNameLines.length * 3.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Phone: ${customerPhone || 'N/A (Walk-in Counter)'}`, leftCardX + 3, cy);
  cy += 3.8;

  if (customerInfo?.cprNumber) {
    doc.text(`CPR No: ${safePdfText(customerInfo.cprNumber)}`, leftCardX + 3, cy);
    cy += 3.8;
  }
  if (custAddrLines.length > 0) {
    doc.text(custAddrLines, leftCardX + 3, cy);
    cy += custAddrLines.length * 3.5;
  }

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(leftCardX + 3, y + cardH - 5.5, leftCardX + cardW - 3, y + cardH - 5.5);
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Customer Account: ${customerInfo ? 'Registered Customer' : 'Retail Walk-in (Bahrain)'}`,
    leftCardX + 3,
    y + cardH - 2.2
  );

  // Draw Right Card (with Receipt Icon)
  doc.setFillColor(...theme.cardBgRgb);
  doc.setDrawColor(...theme.cardBorderRgb);
  doc.setLineWidth(0.3);
  doc.roundedRect(rightCardX, y, cardW, cardH, 2, 2, 'FD');

  let ry = y + 4.6;
  drawPdfReceiptIcon(doc, rightCardX + 4.3, ry - 0.9, 1.35, theme.primaryTextRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...theme.primaryTextRgb);
  doc.text('TRANSACTION & ACCOUNTING STATUS', rightCardX + 7.2, ry);
  ry += 4.6;

  const statusLabel =
    isSale && sale
      ? sale.status === 'refunded'
        ? 'REFUNDED'
        : sale.dueAmount > 0
        ? 'PARTIAL DUE'
        : 'FULLY SETTLED'
      : repairTicket && repairTicket.balanceDue > 0
      ? 'ADVANCE PAID'
      : 'SETTLED';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Invoice Status:', rightCardX + 3, ry);

  // Status Pill Badge matching on-screen preview
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  const statusPillW = doc.getTextWidth(statusLabel) + 4.5;
  if (statusLabel === 'REFUNDED') {
    doc.setFillColor(255, 228, 230);
    doc.setTextColor(159, 18, 57);
  } else if (statusLabel.includes('DUE') || statusLabel.includes('ADVANCE')) {
    doc.setFillColor(254, 243, 199);
    doc.setTextColor(146, 64, 14);
  } else {
    doc.setFillColor(209, 250, 229);
    doc.setTextColor(6, 95, 70);
  }
  doc.roundedRect(rightCardX + cardW - 3 - statusPillW, ry - 2.8, statusPillW, 3.8, 1.8, 1.8, 'F');
  doc.text(statusLabel, rightCardX + cardW - 3 - statusPillW / 2, ry - 0.2, { align: 'center' });
  ry += 4.3;

  if (isSale && sale) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Payment Channel:', rightCardX + 3, ry);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(payChannelLines, rightCardX + cardW - 3, ry, { align: 'right' });
    ry += Math.max(1, payChannelLines.length) * 3.6 + 0.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Currency:', rightCardX + 3, ry);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('Bahraini Dinar (BHD)', rightCardX + cardW - 3, ry, { align: 'right' });

  if (isVatEnabled && shopVat) {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(rightCardX + 3, y + cardH - 5.5, rightCardX + cardW - 3, y + cardH - 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text('VAT Registration No:', rightCardX + 3, y + cardH - 2.2);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(
      shopVat,
      rightCardX + cardW - 3,
      y + cardH - 2.2,
      { align: 'right' }
    );
  }

  y += cardH + 4.5;

  // --- If SALE: Full A4 Items Table with Automatic Multi-Page Pagination ---
  if (isSale && sale) {
    if (isVatEnabled) {
      // VAT-enabled 6 columns with generous spacing (sum = 190mm)
      const cDesc = 64.6; // 34%
      const cQty = 13.3; // 7%
      const cRate = 26.6; // 14%
      const cVat = 24.7; // 13%
      const cIncRate = 30.4; // 16%
      const cTot = contentW - cDesc - cQty - cRate - cVat - cIncRate; // 16% (30.4mm)

      const xDesc = marginX;
      const xQty = xDesc + cDesc;
      const xRate = xQty + cQty;
      const xVat = xRate + cRate;
      const xIncRate = xVat + cVat;
      const xTot = xIncRate + cIncRate;

      const arabicHeaderImg = renderArabicSubtitleAsPng(
        'اسم المنتج والمواصفات والرقم التسلسلي',
        theme.tableHeaderTextRgb
      );

      const drawTableHeader = (topY: number): number => {
        const thH = 9.2;
        doc.setFillColor(...theme.tableHeaderBgRgb);
        doc.setDrawColor(...theme.tableHeaderBorderRgb);
        doc.rect(marginX, topY, contentW, thH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...theme.tableHeaderTextRgb);
        doc.text('# Item Description & Specifications', xDesc + 2.5, topY + 4.0);
        if (arabicHeaderImg) {
          doc.addImage(
            arabicHeaderImg.dataUrl,
            'PNG',
            xDesc + 2.5,
            topY + 4.6,
            Math.min(cDesc - 5, arabicHeaderImg.widthMm),
            arabicHeaderImg.heightMm
          );
        }
        doc.text('Qty', xQty + cQty / 2, topY + 5.4, { align: 'center' });
        doc.text('Unit/Price', xRate + cRate - 2.5, topY + 5.4, { align: 'right' });
        doc.text(`VAT/${taxRate}%`, xVat + cVat - 2.5, topY + 5.4, { align: 'right' });
        doc.text('Unit/Incld VAT', xIncRate + cIncRate - 2.5, topY + 5.4, {
          align: 'right',
        });
        doc.text('Total Incld VAT', xTot + cTot - 2.5, topY + 5.4, { align: 'right' });
        return topY + thH;
      };

      y = drawTableHeader(y);

      sale.items.forEach((item) => {
        const normalizedItemRate = normalizeVatRatePercent(item.taxRate);
        const itemTaxRate =
          item.vatApplicable === false || item.taxRate === 0
            ? 0
            : normalizedItemRate > 0
            ? normalizedItemRate
            : taxRate || 0;
        const taxFraction = itemTaxRate / 100;
        const unitRate = Number(item.unitPrice) || 0;
        const unitVat = Number((unitRate * taxFraction).toFixed(3));
        const includeVatUnitRate = Number((unitRate + unitVat).toFixed(3));
        const disp = getSaleItemDiscountDisplay(item, itemTaxRate);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        const prodTitle = safePdfText(item.productName) || 'Item';
        const titleLines: string[] = doc.splitTextToSize(prodTitle, cDesc - 4);

        const warrantyText = item.warranty
          ? `Warranty: ${safePdfText(item.warranty)}  •  Verified`
          : '';
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        const warrantyLines: string[] = warrantyText
          ? doc.splitTextToSize(warrantyText, cDesc - 8)
          : [];

        const imeiLines: string[] = [];
        if (item.imeiNumbers && item.imeiNumbers.length > 0) {
          const imeiStr = `IMEI / SN: ${item.imeiNumbers.map((i) => safePdfText(i)).join(', ')}`;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.6);
          imeiLines.push(...doc.splitTextToSize(imeiStr, cDesc - 7));
        }
        const skuLines: string[] = [];
        if (item.sku) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          skuLines.push(...doc.splitTextToSize(`SKU: ${safePdfText(item.sku)}`, cDesc - 4));
        }
        if (item.sourceLocationName && item.stockType !== 'consignment') {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          skuLines.push(
            ...doc.splitTextToSize(`Stock Source: ${safePdfText(item.sourceLocationName)}`, cDesc - 4)
          );
        }

        const warrantyBlockH = warrantyLines.length > 0 ? warrantyLines.length * 3.4 + 1.4 : 0;
        const imeiBlockH = imeiLines.length > 0 ? imeiLines.length * 3.2 + 1.4 : 0;
        const discBlockH = disp.hasDiscount ? 7.6 : 0;
        const rowH = Math.max(
          7.5,
          titleLines.length * 3.8 + warrantyBlockH + imeiBlockH + skuLines.length * 3.2 + discBlockH + 3.2
        );

        if (y + rowH > bottomLimit) {
          doc.addPage();
          y = 10;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(`${shopName}  •  Invoice ${docNumber} (Continued)`, marginX, y + 3);
          doc.text(`Date: ${invoiceDateTime.date}`, pageW - marginX, y + 3, { align: 'right' });
          y += 5;
          y = drawTableHeader(y);
        }

        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.rect(marginX, y, contentW, rowH, 'S');

        const textBaseY = y + 4.2;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        doc.text(titleLines, xDesc + 2, textBaseY);

        let currentSubY = textBaseY + titleLines.length * 3.8;
        if (warrantyLines.length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.8);
          const maxLineW = Math.max(...warrantyLines.map((l) => doc.getTextWidth(l)));
          const badgeW = Math.min(cDesc - 4, maxLineW + 6.5);
          const badgeH = warrantyLines.length * 3.2 + 1.2;
          const badgeTopY = currentSubY - 2.6;
          doc.setFillColor(236, 253, 245);
          doc.setDrawColor(167, 243, 208);
          doc.roundedRect(xDesc + 2, badgeTopY, badgeW, badgeH, 0.8, 0.8, 'FD');
          doc.setTextColor(4, 120, 87);
          doc.text(warrantyLines, xDesc + 3.5, currentSubY - 0.2);

          const lastWLine = warrantyLines[warrantyLines.length - 1] || '';
          const lastWWidth = doc.getTextWidth(lastWLine);
          const ckX = xDesc + 3.5 + lastWWidth + 1.0;
          const ckY = currentSubY - 0.2 + (warrantyLines.length - 1) * 3.2 - 0.9;
          doc.setDrawColor(4, 120, 87);
          doc.setLineWidth(0.4);
          doc.line(ckX, ckY + 0.3, ckX + 0.6, ckY + 0.9);
          doc.line(ckX + 0.6, ckY + 0.9, ckX + 1.7, ckY - 0.4);
          doc.setLineWidth(0.2);

          currentSubY += warrantyBlockH;
        }

        if (imeiLines.length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.6);
          const maxImeiW = Math.max(...imeiLines.map((l) => doc.getTextWidth(l)));
          const imeiBadgeW = Math.min(cDesc - 4, maxImeiW + 3.5);
          const imeiBadgeH = imeiLines.length * 3.0 + 1.2;
          const imeiBadgeTopY = currentSubY - 2.5;
          doc.setFillColor(239, 246, 255);
          doc.setDrawColor(191, 219, 254);
          doc.roundedRect(xDesc + 2, imeiBadgeTopY, imeiBadgeW, imeiBadgeH, 0.8, 0.8, 'FD');
          doc.setTextColor(29, 78, 216);
          doc.text(imeiLines, xDesc + 3.5, currentSubY - 0.2);
          currentSubY += imeiBlockH;
        }

        if (skuLines.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          doc.setTextColor(148, 163, 184);
          doc.text(skuLines, xDesc + 2, currentSubY);
          currentSubY += skuLines.length * 3.2;
        }

        if (disp.hasDiscount) {
          const dLeft = xDesc + 4.5;
          const dRight = xDesc + Math.min(cDesc - 3, 52);
          doc.setDrawColor(253, 164, 175);
          doc.setLineWidth(0.45);
          doc.line(xDesc + 2.5, currentSubY - 2.0, xDesc + 2.5, currentSubY + 4.0);
          doc.setLineWidth(0.2);

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.8);
          doc.setTextColor(225, 29, 72);
          doc.text(disp.discountLabel, dLeft, currentSubY);
          doc.text(`: -${disp.discountIncVat.toFixed(3)}`, dRight, currentSubY, { align: 'right' });

          doc.setTextColor(15, 23, 42);
          doc.text('Final amount', dLeft, currentSubY + 3.4);
          doc.text(`: ${disp.netIncVat.toFixed(3)}`, dRight, currentSubY + 3.4, { align: 'right' });
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(30, 41, 59);
        doc.text(String(item.quantity), xQty + cQty / 2, textBaseY, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
        doc.text(formatBHD(unitRate), xRate + cRate - 3, textBaseY, { align: 'right' });

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
        doc.text(formatBHD(unitVat), xVat + cVat - 3, textBaseY, { align: 'right' });

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(30, 41, 59);
        doc.text(formatBHD(includeVatUnitRate), xIncRate + cIncRate - 3, textBaseY, {
          align: 'right',
        });

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(formatBHD(disp.netIncVat), xTot + cTot - 3, textBaseY, { align: 'right' });

        y += rowH;
      });
    } else {
      // Column widths (sum = 190mm)
      const cNum = 10; // 5%
      const cDesc = 78; // 41%
      const cQty = 17; // 9%
      const cRate = 28; // 15%
      const cDisc = 27; // 14%
      const cTot = 30; // 16%

      const xNum = marginX;
      const xDesc = xNum + cNum;
      const xQty = xDesc + cDesc;
      const xRate = xQty + cQty;
      const xDisc = xRate + cRate;
      const xTot = xDisc + cDisc;

      const arabicHeaderImg = renderArabicSubtitleAsPng(
        'اسم المنتج والمواصفات والرقم التسلسلي',
        theme.tableHeaderTextRgb
      );

      const drawTableHeader = (topY: number): number => {
        const thH = 9.2;
        doc.setFillColor(...theme.tableHeaderBgRgb);
        doc.setDrawColor(...theme.tableHeaderBorderRgb);
        doc.rect(marginX, topY, contentW, thH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...theme.tableHeaderTextRgb);
        doc.text('#', xNum + cNum / 2, topY + 5.4, { align: 'center' });
        doc.text('ITEM DESCRIPTION & SPECIFICATIONS', xDesc + 2, topY + 4.0);
        if (arabicHeaderImg) {
          doc.addImage(
            arabicHeaderImg.dataUrl,
            'PNG',
            xDesc + 2,
            topY + 4.6,
            Math.min(cDesc - 4, arabicHeaderImg.widthMm),
            arabicHeaderImg.heightMm
          );
        }
        doc.text('QTY', xQty + cQty / 2, topY + 5.4, { align: 'center' });
        doc.text('SELLING RATE', xRate + cRate - 2, topY + 5.4, { align: 'right' });
        doc.text('DISCOUNT', xDisc + cDisc - 2, topY + 5.4, { align: 'right' });
        doc.text('TOTAL BHD', xTot + cTot - 2, topY + 5.4, { align: 'right' });
        return topY + thH;
      };

      y = drawTableHeader(y);

      sale.items.forEach((item, idx) => {
        const disp = getSaleItemDiscountDisplay(item, 0);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        const prodTitle = safePdfText(item.productName) || 'Item';
        const titleLines: string[] = doc.splitTextToSize(prodTitle, cDesc - 4);

        const warrantyText = item.warranty
          ? `Warranty: ${safePdfText(item.warranty)}  •  Verified`
          : '';
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        const warrantyLines: string[] = warrantyText
          ? doc.splitTextToSize(warrantyText, cDesc - 8)
          : [];

        const imeiLines: string[] = [];
        if (item.imeiNumbers && item.imeiNumbers.length > 0) {
          const imeiStr = `IMEI / SN: ${item.imeiNumbers.map((i) => safePdfText(i)).join(', ')}`;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.6);
          imeiLines.push(...doc.splitTextToSize(imeiStr, cDesc - 7));
        }
        const skuLines: string[] = [];
        if (item.sku) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          skuLines.push(...doc.splitTextToSize(`SKU: ${safePdfText(item.sku)}`, cDesc - 4));
        }
        if (item.sourceLocationName && item.stockType !== 'consignment') {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          skuLines.push(
            ...doc.splitTextToSize(`Stock Source: ${safePdfText(item.sourceLocationName)}`, cDesc - 4)
          );
        }

        const warrantyBlockH = warrantyLines.length > 0 ? warrantyLines.length * 3.4 + 1.4 : 0;
        const imeiBlockH = imeiLines.length > 0 ? imeiLines.length * 3.2 + 1.4 : 0;
        const discBlockH = disp.hasDiscount ? 7.6 : 0;
        const rowH = Math.max(
          7.5,
          titleLines.length * 3.8 + warrantyBlockH + imeiBlockH + skuLines.length * 3.2 + discBlockH + 3.2
        );

        // Automatic Page 2, Page 3 creation if row exceeds page boundary
        if (y + rowH > bottomLimit) {
          doc.addPage();
          y = 10;
          // Continuation header bar on Page 2+
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(`${shopName}  •  Invoice ${docNumber} (Continued)`, marginX, y + 3);
          doc.text(`Date: ${invoiceDateTime.date}`, pageW - marginX, y + 3, { align: 'right' });
          y += 5;
          y = drawTableHeader(y);
        }

        // Draw row box
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.rect(marginX, y, contentW, rowH, 'S');

        const textBaseY = y + 4.2;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(String(idx + 1), xNum + cNum / 2, textBaseY, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        doc.text(titleLines, xDesc + 2, textBaseY);

        let currentSubY = textBaseY + titleLines.length * 3.8;
        if (warrantyLines.length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.8);
          const maxLineW = Math.max(...warrantyLines.map((l) => doc.getTextWidth(l)));
          const badgeW = Math.min(cDesc - 4, maxLineW + 6.5);
          const badgeH = warrantyLines.length * 3.2 + 1.2;
          const badgeTopY = currentSubY - 2.6;
          doc.setFillColor(236, 253, 245);
          doc.setDrawColor(167, 243, 208);
          doc.roundedRect(xDesc + 2, badgeTopY, badgeW, badgeH, 0.8, 0.8, 'FD');
          doc.setTextColor(4, 120, 87);
          doc.text(warrantyLines, xDesc + 3.5, currentSubY - 0.2);

          const lastWLine = warrantyLines[warrantyLines.length - 1] || '';
          const lastWWidth = doc.getTextWidth(lastWLine);
          const ckX = xDesc + 3.5 + lastWWidth + 1.0;
          const ckY = currentSubY - 0.2 + (warrantyLines.length - 1) * 3.2 - 0.9;
          doc.setDrawColor(4, 120, 87);
          doc.setLineWidth(0.4);
          doc.line(ckX, ckY + 0.3, ckX + 0.6, ckY + 0.9);
          doc.line(ckX + 0.6, ckY + 0.9, ckX + 1.7, ckY - 0.4);
          doc.setLineWidth(0.2);

          currentSubY += warrantyBlockH;
        }

        if (imeiLines.length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.6);
          const maxImeiW = Math.max(...imeiLines.map((l) => doc.getTextWidth(l)));
          const imeiBadgeW = Math.min(cDesc - 4, maxImeiW + 3.5);
          const imeiBadgeH = imeiLines.length * 3.0 + 1.2;
          const imeiBadgeTopY = currentSubY - 2.5;
          doc.setFillColor(239, 246, 255);
          doc.setDrawColor(191, 219, 254);
          doc.roundedRect(xDesc + 2, imeiBadgeTopY, imeiBadgeW, imeiBadgeH, 0.8, 0.8, 'FD');
          doc.setTextColor(29, 78, 216);
          doc.text(imeiLines, xDesc + 3.5, currentSubY - 0.2);
          currentSubY += imeiBlockH;
        }

        if (skuLines.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          doc.setTextColor(148, 163, 184);
          doc.text(skuLines, xDesc + 2, currentSubY);
          currentSubY += skuLines.length * 3.2;
        }

        if (disp.hasDiscount) {
          const dLeft = xDesc + 4.5;
          const dRight = xDesc + Math.min(cDesc - 3, 52);
          doc.setDrawColor(253, 164, 175);
          doc.setLineWidth(0.45);
          doc.line(xDesc + 2.5, currentSubY - 2.0, xDesc + 2.5, currentSubY + 4.0);
          doc.setLineWidth(0.2);

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.8);
          doc.setTextColor(225, 29, 72);
          doc.text(disp.discountLabel, dLeft, currentSubY);
          doc.text(`: -${disp.discountAmount.toFixed(3)}`, dRight, currentSubY, { align: 'right' });

          doc.setTextColor(15, 23, 42);
          doc.text('Final amount', dLeft, currentSubY + 3.4);
          doc.text(`: ${disp.netAmount.toFixed(3)}`, dRight, currentSubY + 3.4, { align: 'right' });
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(30, 41, 59);
        doc.text(String(item.quantity), xQty + cQty / 2, textBaseY, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
        doc.text(formatBHD(disp.unitPrice), xRate + cRate - 2, textBaseY, { align: 'right' });

        if (disp.hasDiscount) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(225, 29, 72);
          doc.text(`-${formatBHD(disp.discountAmount)}`, xDisc + cDisc - 2, textBaseY, { align: 'right' });
        } else {
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(148, 163, 184);
          doc.text('0.000', xDisc + cDisc - 2, textBaseY, { align: 'right' });
        }

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(formatBHD(disp.netAmount), xTot + cTot - 2, textBaseY, { align: 'right' });

        y += rowH;
      });
    }

    y += 3;

    // Order Notes if present
    const cleanNotes = sanitizeCustomerNotes(sale.notes);
    if (cleanNotes) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      const noteLines: string[] = doc.splitTextToSize(safePdfText(cleanNotes), contentW - 6);
      const noteBoxH = noteLines.length * 3.6 + 7;
      if (y + noteBoxH > bottomLimit) {
        doc.addPage();
        y = 12;
      }
      doc.setFillColor(239, 246, 255);
      doc.setDrawColor(191, 219, 254);
      doc.roundedRect(marginX, y, contentW, noteBoxH, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 58, 138);
      doc.text('Invoice Notes & Special Remarks:', marginX + 3, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.text(noteLines, marginX + 3, y + 8);
      y += noteBoxH + 3;
    }

    // --- Totals Breakdown Row ---
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    const a4WordsStr = safePdfText(
      `${formatBHD(sale.grandTotal)} - ${formatAmountInWords(sale.grandTotal, settings?.currency)}`
    );
    const a4WordsLines: string[] = doc.splitTextToSize(a4WordsStr, cardW - 10);
    const wordsBoxH = a4WordsLines.length * 3.2 + 6.2;
    const summaryH =
      (isVatEnabled ? 57 : 53) +
      (sale.discount > 0 ? 4.2 : 0) +
      ((sale.additionalCharges || 0) > 0 ? 4.2 : 0) +
      wordsBoxH;
    if (y + summaryH > bottomLimit) {
      doc.addPage();
      y = 12;
    }

    // Left: VAT Verification QR Card
    if (vatQrPngData) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.roundedRect(leftCardX, y, cardW, summaryH, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      doc.text('VAT VERIFICATION QR', leftCardX + 4, y + 5.5);

      const a4QrSize = 34;
      const a4QrX = leftCardX + 4;
      const a4QrY = y + 8.5;
      doc.addImage(vatQrPngData.dataUrl, 'PNG', a4QrX, a4QrY, a4QrSize, a4QrSize);

      const infoX = a4QrX + a4QrSize + 3.5;
      let vy = a4QrY + 3.5;

      const drawVatInfoRow = (lbl: string, val: string) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(100, 116, 139);
        doc.text(lbl, infoX, vy);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(15, 23, 42);
        doc.text(val, infoX, vy + 3);
        vy += 6.6;
      };

      drawVatInfoRow('VAT Registration No (TRN):', shopVat);
      drawVatInfoRow('Invoice Reference:', docNumber);
      drawVatInfoRow('Total VAT Amount:', `${formatBHD(sale.taxAmount || 0)} (${taxRate}%)`);
      drawVatInfoRow('Grand Total (Incl. VAT):', formatBHD(sale.grandTotal));
      drawVatInfoRow('Paid / Balance Due:', `${formatBHD(sale.paidAmount || 0)} / ${formatBHD(sale.dueAmount || 0)}`);

      // Bottom disclaimer in VAT card
      doc.setDrawColor(226, 232, 240);
      doc.line(leftCardX + 4, y + summaryH - 6.5, leftCardX + cardW - 4, y + summaryH - 6.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        'Bahrain VAT Decree-Law No. (48) of 2018 Verification Data',
        leftCardX + 4,
        y + summaryH - 2.5
      );
    } else if (vatQrMissingNotice) {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(253, 230, 138);
      doc.setLineWidth(0.3);
      doc.roundedRect(leftCardX, y, cardW, 20, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(146, 64, 14);
      doc.text('VAT VERIFICATION QR', leftCardX + 4, y + 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      const warnLines: string[] = doc.splitTextToSize(vatQrMissingNotice, cardW - 8);
      doc.text(warnLines, leftCardX + 4, y + 11);
    }

    // Right: Totals Card
    doc.setFillColor(...theme.cardBgRgb);
    doc.setDrawColor(...theme.cardBorderRgb);
    doc.setLineWidth(0.3);
    doc.roundedRect(rightCardX, y, cardW, summaryH, 2, 2, 'FD');

    let ty = y + 5;
    const drawTotRow = (lbl: string, val: string, isBold = false, color?: [number, number, number]) => {
      doc.setFont('helvetica', isBold ? 'bold' : 'normal');
      doc.setFontSize(isBold ? 9 : 7.5);
      doc.setTextColor(color ? color[0] : 71, color ? color[1] : 85, color ? color[2] : 105);
      doc.text(lbl, rightCardX + 3, ty);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(color ? color[0] : 15, color ? color[1] : 23, color ? color[2] : 42);
      doc.text(val, rightCardX + cardW - 3, ty, { align: 'right' });
      ty += isBold ? 5.2 : 4.2;
    };

    drawTotRow('Subtotal (Net Amount):', formatBHD(sale.subtotal));
    if (sale.discount > 0) {
      drawTotRow('Discount Applied:', `-${formatBHD(sale.discount)}`, false, [225, 29, 72]);
    }
    if (isVatEnabled) {
      drawTotRow(`VAT ${taxRate}%:`, formatBHD(sale.taxAmount || 0));
    }
    if ((sale.additionalCharges || 0) > 0) {
      drawTotRow(
        `${safePdfText((sale.additionalChargesLabel || '').trim() || 'Additional Charges')}:`,
        `+${formatBHD(sale.additionalCharges!)}`
      );
    }

    doc.setDrawColor(203, 213, 225);
    doc.line(rightCardX + 3, ty - 2, rightCardX + cardW - 3, ty - 2);
    ty += 1.5;

    drawTotRow('Grand Total', formatBHD(sale.grandTotal), true, theme.primaryRgb);

    // Inner White Rounded Box for Total Amount in Words
    const wordsBoxY = ty - 2.5;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.roundedRect(rightCardX + 3, wordsBoxY, cardW - 6, wordsBoxH, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text('TOTAL AMOUNT IN WORDS:', rightCardX + 5, wordsBoxY + 3.2);
    doc.setFontSize(6.8);
    doc.setTextColor(51, 65, 85);
    doc.text(a4WordsLines, rightCardX + 5, wordsBoxY + 6.4);
    ty = wordsBoxY + wordsBoxH + 4.2;

    doc.setDrawColor(226, 232, 240);
    doc.line(rightCardX + 3, wordsBoxY + wordsBoxH + 1.2, rightCardX + cardW - 3, wordsBoxY + wordsBoxH + 1.2);

    drawTotRow('Payment Method:', safePdfText(paymentInfo.label));
    drawTotRow('Received:', formatBHD(invoiceSummary.received));

    // Balance Box
    const dueBoxY = ty - 2.5;
    if (invoiceSummary.balance > 0) {
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(253, 230, 138);
      doc.roundedRect(rightCardX + 3, dueBoxY, cardW - 6, 6.2, 1, 1, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(146, 64, 14);
      doc.text('Balance', rightCardX + 5, dueBoxY + 4.2);
      doc.text(formatBHD(invoiceSummary.balance), rightCardX + cardW - 5, dueBoxY + 4.2, {
        align: 'right',
      });
    } else {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(167, 243, 208);
      doc.roundedRect(rightCardX + 3, dueBoxY, cardW - 6, 6.2, 1, 1, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(6, 95, 70);
      doc.text('Balance', rightCardX + 5, dueBoxY + 4.2);
      doc.text('0.000 BHD (Settled)', rightCardX + cardW - 5, dueBoxY + 4.2, { align: 'right' });
    }
    ty = dueBoxY + 9.2;

    drawTotRow('Previous Balance:', formatBHD(invoiceSummary.previousBalance));
    drawTotRow('Current Balance:', formatBHD(invoiceSummary.currentBalance));
    doc.setDrawColor(226, 232, 240);
    doc.line(rightCardX + 3, ty - 2.8, rightCardX + cardW - 3, ty - 2.8);
    ty += 0.6;
    drawTotRow('You Saved:', formatBHD(invoiceSummary.youSaved), false, [6, 95, 70]);

    y += summaryH + 4;
  } else if (repairTicket) {
    // Repair Ticket A4 Section
    const fin = getRepairFinancials(repairTicket);
    const statusStr = safePdfText((repairTicket.status || 'received').replace(/_/g, ' ').toUpperCase());
    const imeiStr = safePdfText(repairTicket.deviceImei || repairTicket.imeiOrSerial || 'N/A');
    const colorStr = safePdfText(repairTicket.deviceColor || 'N/A');
    const passcodeStr = safePdfText(repairTicket.devicePasscode || repairTicket.passcode || 'None');
    const notesStr = safePdfText(repairTicket.technicianNotes || repairTicket.notes || 'None');
    const estCostVal = repairTicket.estimatedCost ?? fin.laborCost ?? 0;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const issueLines: string[] = doc.splitTextToSize(
      `Customer Issue: ${safePdfText(repairTicket.issueDescription || 'N/A')}`,
      contentW - 6
    );
    const noteLines: string[] = doc.splitTextToSize(`Notes: ${notesStr}`, contentW - 6);
    const devBoxH = 24 + issueLines.length * 3.8 + noteLines.length * 3.8;
    if (y + devBoxH > bottomLimit) {
      doc.addPage();
      y = 12;
    }
    doc.roundedRect(marginX, y, contentW, devBoxH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Brand: ${safePdfText(repairTicket.deviceBrand || 'N/A')}   |   Model: ${safePdfText(repairTicket.deviceModel || 'N/A')}   |   IMEI: ${imeiStr}`,
      marginX + 3,
      y + 5.5
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      `Device Color: ${colorStr}   |   Passcode: ${passcodeStr}   |   Repair Status: ${statusStr}   |   Technician: ${safePdfText(repairTicket.technicianName || 'Unassigned')}`,
      marginX + 3,
      y + 11
    );
    doc.text(issueLines, marginX + 3, y + 16.5);
    doc.text(noteLines, marginX + 3, y + 18 + issueLines.length * 3.8);
    y += devBoxH + 4;

    if (repairTicket.spareParts && repairTicket.spareParts.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      doc.text(`Replaced Parts (${repairTicket.spareParts.length}):`, marginX, y + 4);
      y += 5.5;
      repairTicket.spareParts.forEach((sp) => {
        const qty = Number(sp.quantity) || 1;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        doc.text(`• ${safePdfText(sp.partName)} (Qty: ${qty})`, marginX + 3, y + 3.5);
        y += 4.5;
      });
      y += 2;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Total Repair Cost: ${formatBHD(fin.repairTotal)}`,
      marginX,
      y + 4
    );
    y += 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      safePdfText(`In Words: ${formatBHD(fin.repairTotal)} - ${formatAmountInWords(fin.repairTotal, settings?.currency)}`),
      marginX,
      y + 3.5
    );
    y += 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Advance: ${formatBHD(fin.advancePaid)}   |   Balance: ${formatBHD(fin.balanceDue)}`,
      marginX,
      y + 4
    );
    y += 8;
  }

  if (isSale && warrantyRemarkGroups.length > 0 && warrantyRemarkTextLines.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    const wrappedA4WarrantyLines: Array<{ text: string; isHeader: boolean }> = [];
    warrantyRemarkTextLines.forEach((line) => {
      if (!line) return;
      const isHeader =
        line === 'WARRANTY REPLACEMENT HISTORY' || line.startsWith('Replacement History:');
      const split: string[] = doc.splitTextToSize(line, contentW - 8);
      split.forEach((s) => wrappedA4WarrantyLines.push({ text: s, isHeader }));
    });
    const remarkBoxH = wrappedA4WarrantyLines.length * 3.6 + 7;
    if (y + remarkBoxH > bottomLimit) {
      doc.addPage();
      y = 12;
    }
    doc.setFillColor(245, 243, 255);
    doc.setDrawColor(167, 139, 250);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, y, contentW, remarkBoxH, 1.8, 1.8, 'FD');
    let wy = y + 4.8;
    wrappedA4WarrantyLines.forEach((entry) => {
      doc.setFont('helvetica', entry.isHeader ? 'bold' : 'normal');
      doc.setFontSize(entry.isHeader ? 7.8 : 7.1);
      doc.setTextColor(entry.isHeader ? 76 : 51, entry.isHeader ? 29 : 65, entry.isHeader ? 149 : 85);
      doc.text(entry.text, marginX + 4, wy);
      wy += 3.6;
    });
    y += remarkBoxH + 4;
  }

  // --- Terms & Conditions, Thank You Banner & Signatures ---
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  const termsLines: string[] = footerPolicy ? doc.splitTextToSize(footerPolicy, contentW) : [];
  const customInvoiceTermsLines: string[] = invoiceTermsText
    ? doc.splitTextToSize(invoiceTermsText, contentW)
    : [];
  const footerTermsBlockH = termsLines.length > 0 ? termsLines.length * 3.4 + 7 : 0;
  const customTermsBlockH =
    customInvoiceTermsLines.length > 0 ? customInvoiceTermsLines.length * 3.4 + 7 : 0;
  const footerBlockH = footerTermsBlockH + customTermsBlockH + 28;

  if (y + footerBlockH > bottomLimit) {
    doc.addPage();
    y = 12;
  }

  if (termsLines.length > 0) {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, y, pageW - marginX, y);
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(isSale ? 'TERMS & EXCHANGE CONDITIONS' : 'REPAIR TERMS & CONDITIONS', marginX, y);
    y += 3.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(termsLines, marginX, y);
    y += termsLines.length * 3.4 + 3;
  }

  if (customInvoiceTermsLines.length > 0) {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, y, pageW - marginX, y);
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text('INVOICE TERMS & CONDITIONS', marginX, y);
    y += 3.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(customInvoiceTermsLines, marginX, y);
    y += customInvoiceTermsLines.length * 3.4 + 3;
  }

  // Thank You Banner
  doc.setFillColor(...theme.thankYouBgRgb);
  doc.setDrawColor(...theme.thankYouBorderRgb);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, 8.5, 1.8, 1.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...theme.thankYouTextRgb);
  doc.text(
    isSale
      ? `Thank you for shopping with ${shopName}!`
      : 'Thank you for trusting our repair services!',
    pageW / 2,
    y + 5.5,
    { align: 'center' }
  );
  y += 13;

  // Signatures
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(
    isSale ? 'AUTHORIZED SIGNATORY & STAMP' : 'AUTHORIZED WORKSHOP SIGNATORY',
    marginX,
    y
  );
  doc.text(
    isSale ? 'CUSTOMER ACCEPTANCE SIGNATURE' : 'CUSTOMER SIGNATURE',
    pageW - marginX,
    y,
    { align: 'right' }
  );
  y += 10;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.line(marginX, y, marginX + 90, y);
  doc.line(pageW - marginX - 90, y, pageW - marginX, y);
  y += 3.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(shopName, marginX, y);
  if (isSale && staffDisplay) {
    doc.setTextColor(100, 116, 139);
    doc.text(`Staff / Salesman: ${safePdfText(staffDisplay)}`, marginX + 90, y, {
      align: 'right',
    });
  }
  doc.setTextColor(71, 85, 105);
  doc.text(customerName, pageW - marginX, y, { align: 'right' });

  // Stamp Page Numbers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${shopName}  •  Doc #${docNumber}  •  Page ${p} of ${totalPages}`,
      pageW / 2,
      pageH - 5,
      { align: 'center' }
    );
  }

  return doc.output('blob');
}

export interface WarrantyReplacementPdfOptions {
  record: WarrantyReplacementRecord;
  allReplacementsForItem?: WarrantyReplacementRecord[];
  originalSale?: Sale | null;
  fallbackSaleItem?: SaleItem | null;
  settings: StoreSettings;
  format: 'a4' | 'thermal';
  thermalRollWidth?: '80mm' | '58mm';
}

/**
 * Generates an official Warranty Replacement Customer Document PDF (A4, 80mm, or 58mm)
 * clearly titled "WARRANTY REPLACEMENT - NO NEW SALE" with complete original dates,
 * Original Sale Price (reference only), and replacement history.
 */
export async function generateWarrantyReplacementPdfBlob(
  options: WarrantyReplacementPdfOptions
): Promise<Blob> {
  const { record, settings, format, thermalRollWidth = '80mm' } = options;
  const allHistory = [
    ...(options.allReplacementsForItem && options.allReplacementsForItem.length > 0
      ? options.allReplacementsForItem
      : [record]),
  ].sort((a, b) => {
    if (a.replacementNumber !== b.replacementNumber) {
      return a.replacementNumber - b.replacementNumber;
    }
    return (a.replacementDate || '').localeCompare(b.replacementDate || '');
  });

  const resolvedOriginalSale =
    options.originalSale ||
    (storage.getState().sales || []).find(
      (s) =>
        s.id === record.originalSaleId ||
        (record.originalInvoiceNumber && s.invoiceNumber === record.originalInvoiceNumber)
    ) ||
    null;
  const currency = (settings?.currency || 'BHD').trim() || 'BHD';
  const origPrice = resolveOriginalSalePrice(
    record,
    resolvedOriginalSale,
    options.fallbackSaleItem
  );

  const shopName = safePdfText(settings?.shopName || settings?.storeName) || 'QUICK BILL';
  const shopAddress = safePdfText(settings?.address || settings?.location);
  const shopPhone = safePdfText(settings?.phone);
  const shopCr = safePdfText(settings?.crNumber);
  const shopVat = safePdfText(settings?.vatNumber);

  const schedule = calculateOriginalWarrantySchedule(
    record.originalWarrantyDuration,
    record.originalSaleDate,
    record.replacementDate
  );

  const logoUrl = settings?.logoUrl || settings?.logo;
  const logoPng = logoUrl ? await loadLogoAsPng(logoUrl) : null;

  if (format === 'thermal') {
    const rollW = thermalRollWidth === '58mm' ? 58 : 80;
    const marginX = thermalRollWidth === '58mm' ? 2.5 : 3.5;
    const contentW = rollW - marginX * 2;

    const renderThermalDoc = (doc: jsPDF, dryRun: boolean): number => {
      let y = 4;
      if (logoPng) {
        const aspect = logoPng.width / Math.max(1, logoPng.height);
        const maxH = thermalRollWidth === '58mm' ? 11 : 14;
        const logoH = Math.min(maxH, 14);
        const logoW = Math.min(contentW * 0.7, logoH * aspect);
        if (!dryRun) {
          doc.addImage(logoPng.dataUrl, 'PNG', (rollW - logoW) / 2, y, logoW, logoH);
        }
        y += logoH + 2;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(thermalRollWidth === '58mm' ? 9 : 10.5);
      const nameLines: string[] = doc.splitTextToSize(shopName.toUpperCase(), contentW);
      if (!dryRun) {
        doc.setTextColor(15, 23, 42);
        doc.text(nameLines, rollW / 2, y + 3, { align: 'center' });
      }
      y += nameLines.length * 3.8 + 1;

      if (shopAddress || shopPhone) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.2);
        const infoTxt = [shopAddress, shopPhone ? `Tel: ${shopPhone}` : ''].filter(Boolean).join(' | ');
        const infoLines: string[] = doc.splitTextToSize(safePdfText(infoTxt), contentW);
        if (!dryRun) {
          doc.setTextColor(71, 85, 105);
          doc.text(infoLines, rollW / 2, y + 2, { align: 'center' });
        }
        y += infoLines.length * 2.7 + 1.5;
      }

      // Banner: WARRANTY REPLACEMENT - NO NEW SALE
      if (!dryRun) {
        doc.setFillColor(76, 29, 149);
        doc.roundedRect(marginX, y, contentW, 8.5, 1, 1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(thermalRollWidth === '58mm' ? 6.4 : 7.4);
        doc.setTextColor(255, 255, 255);
        doc.text('WARRANTY REPLACEMENT - NO NEW SALE', rollW / 2, y + 3.8, { align: 'center' });
        doc.setFontSize(6);
        doc.text(`Doc: ${safePdfText(record.replacementDocumentNumber)}`, rollW / 2, y + 7, { align: 'center' });
      }
      y += 11;

      const drawRow = (lbl: string, val: string, bold = false) => {
        const cleanVal = safePdfText(val) || '-';
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        const lblW = doc.getTextWidth(lbl) + 2;
        const valW = Math.max(contentW * 0.48, contentW - lblW);
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        const valLines: string[] = doc.splitTextToSize(cleanVal, valW);
        if (!dryRun) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(71, 85, 105);
          doc.text(lbl, marginX, y + 2.4);
          doc.setFont('helvetica', bold ? 'bold' : 'normal');
          doc.setTextColor(15, 23, 42);
          doc.text(valLines, rollW - marginX, y + 2.4, { align: 'right' });
        }
        y += Math.max(1, valLines.length) * 2.8 + 0.8;
      };

      drawRow('Customer:', record.customerName, true);
      if (record.customerPhone) drawRow('Phone:', record.customerPhone);
      drawRow('Original Invoice:', record.originalInvoiceNumber, true);
      drawRow('Original Sale Date:', formatDisplayDateDMY(record.originalSaleDate));
      drawRow(
        'Original Product:',
        origPrice.originalQuantity > 1
          ? `${record.originalProductName} (x${origPrice.originalQuantity})`
          : record.originalProductName,
        true
      );
      if (origPrice.unitSellingPrice !== null) {
        drawRow(
          origPrice.hasMultipleQty ? 'Orig. Sale Price (Unit):' : 'Original Sale Price:',
          `${formatReplacementPriceBHD(origPrice.unitSellingPrice, currency)} (Ref Only)`,
          true
        );
        if (origPrice.hasMultipleQty && origPrice.totalSellingAmount !== null) {
          drawRow(
            `Orig. Sale Total (x${origPrice.originalQuantity}):`,
            `${formatReplacementPriceBHD(origPrice.totalSellingAmount, currency)} (Ref Only)`,
            true
          );
        }
      }
      drawRow('Original Warranty:', record.originalWarrantyDuration);
      drawRow('Warranty Start Date:', formatDisplayDateDMY(record.originalWarrantyStartDate));
      drawRow('Orig. Warranty Expiry:', formatDisplayDateDMY(record.originalWarrantyExpiryDate), true);

      y += 1;
      if (!dryRun) {
        doc.setDrawColor(0, 0, 0);
        doc.line(marginX, y, rollW - marginX, y);
      }
      y += 2;

      drawRow('Replacement Date:', formatDisplayDateDMY(record.replacementDate), true);
      drawRow(
        'Replacement Count:',
        `${getReplacementOrdinalLabel(record.replacementNumber)} (${allHistory.length} Total)`,
        true
      );
      drawRow(
        'Remaining Warranty:',
        schedule.isExpired ? 'Expired (Admin Exception)' : schedule.remainingLabel,
        true
      );
      drawRow('Replacement Item:', `${record.newProductName} (x${record.replacedQuantity})`, true);
      if (record.oldSerialImei) drawRow('Old Defective SN/IMEI:', record.oldSerialImei);
      if (record.newSerialImei) drawRow('New SN/IMEI:', record.newSerialImei, true);
      drawRow('Sale Charge:', `0.000 ${currency} (NO NEW SALE)`, true);
      drawRow('Processed By:', record.processedByName);

      if (record.replacementNotes) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(thermalRollWidth === '58mm' ? 5.8 : 6.2);
        const noteLines: string[] = doc.splitTextToSize(
          `Notes: ${safePdfText(record.replacementNotes)}`,
          contentW
        );
        if (!dryRun) {
          doc.setTextColor(15, 23, 42);
          doc.text(noteLines, marginX, y + 2.4);
        }
        y += noteLines.length * 2.6 + 1.5;
      }

      if (record.isAuthorizedException && record.exceptionReason) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6);
        const excLines: string[] = doc.splitTextToSize(
          `Admin Exception Reason: ${safePdfText(record.exceptionReason)}`,
          contentW
        );
        if (!dryRun) {
          doc.setTextColor(15, 23, 42);
          doc.text(excLines, marginX, y + 2.4);
        }
        y += excLines.length * 2.5 + 1.5;
      }

      // Chronological History Box
      y += 1.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(thermalRollWidth === '58mm' ? 6 : 6.4);
      if (!dryRun) {
        doc.setTextColor(0, 0, 0);
        doc.text('REPLACEMENT HISTORY:', marginX, y + 2.5);
      }
      y += 3.8;
      allHistory.forEach((h) => {
        const line = `* ${getReplacementOrdinalLabel(h.replacementNumber)} Replacement: ${formatDisplayDateDMY(h.replacementDate)}${
          h.oldSerialImei || h.newSerialImei
            ? ` (${safePdfText(h.oldSerialImei || '-')} -> ${safePdfText(h.newSerialImei || '-')})`
            : ''
        }`;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(thermalRollWidth === '58mm' ? 5.6 : 6);
        const hLines: string[] = doc.splitTextToSize(line, contentW);
        if (!dryRun) {
          doc.setTextColor(15, 23, 42);
          doc.text(hLines, marginX, y + 2.2);
        }
        y += hLines.length * 2.5 + 0.6;
      });

      y += 2;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(thermalRollWidth === '58mm' ? 5.4 : 5.7);
      const disclaimer: string[] = doc.splitTextToSize(
        'WARRANTY REPLACEMENT - NO NEW SALE. Original Sale Price shown for reference only (zero new charge). Remaining warranty runs until Original Warranty Expiry Date.',
        contentW
      );
      if (!dryRun) {
        doc.setTextColor(15, 23, 42);
        doc.text(disclaimer, rollW / 2, y + 2.2, { align: 'center' });
      }
      y += disclaimer.length * 2.4 + 4;
      return y;
    };

    const mDoc = new jsPDF({ unit: 'mm', format: [rollW, 200] });
    const h = Math.max(85, Math.ceil(renderThermalDoc(mDoc, true)));
    const tDoc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [rollW, h] });
    renderThermalDoc(tDoc, false);
    return tDoc.output('blob');
  }

  // A4 Warranty Replacement Document
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const contentW = pageW - marginX * 2;
  let y = 12;

  // Header Banner
  doc.setFillColor(245, 243, 255);
  doc.setDrawColor(167, 139, 250);
  doc.setLineWidth(0.4);
  doc.roundedRect(marginX, y, contentW, 28, 2, 2, 'FD');

  let textStartX = marginX + 5;
  if (logoPng) {
    const aspect = logoPng.width / Math.max(1, logoPng.height);
    const lh = 16;
    const lw = Math.min(34, lh * aspect);
    doc.addImage(logoPng.dataUrl, 'PNG', marginX + 4, y + 6, lw, lh);
    textStartX = marginX + lw + 8;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(shopName, textStartX, y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  if (shopAddress) doc.text(shopAddress, textStartX, y + 14.5);
  const metaLine = [
    shopPhone ? `Tel: ${shopPhone}` : '',
    shopCr ? `CR: ${shopCr}` : '',
    shopVat ? `VAT TRN: ${shopVat}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (metaLine) doc.text(metaLine, textStartX, y + 19.5);

  // Right Document Title Pill
  doc.setFillColor(76, 29, 149);
  doc.roundedRect(pageW - marginX - 78, y + 4, 74, 20, 1.8, 1.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(255, 255, 255);
  doc.text('WARRANTY REPLACEMENT', pageW - marginX - 41, y + 10.5, { align: 'center' });
  doc.setFontSize(7.5);
  doc.text('NO NEW SALE / ZERO CHARGE', pageW - marginX - 41, y + 15.2, { align: 'center' });
  doc.setFontSize(8.2);
  doc.text(safePdfText(record.replacementDocumentNumber), pageW - marginX - 41, y + 20.5, {
    align: 'center',
  });

  y += 35;

  // Two Side-by-Side Cards: Customer & Original Invoice vs Current Replacement Details
  const colW = (contentW - 6) / 2;
  const drawCard = (x: number, title: string, rows: Array<[string, string]>) => {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    const cardH = 12 + rows.length * 6.5;
    doc.roundedRect(x, y, colW, cardH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(76, 29, 149);
    doc.text(title, x + 4, y + 6.5);
    let cy = y + 12.5;
    rows.forEach(([k, v]) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(k, x + 4, cy);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const safeV = safePdfText(v) || '-';
      const vLines = doc.splitTextToSize(safeV, colW * 0.52);
      doc.text(vLines[0] || '-', x + colW - 4, cy, { align: 'right' });
      cy += 6.5;
    });
    return cardH;
  };

  const leftRows: Array<[string, string]> = [
    ['Customer Name:', record.customerName],
    ['Customer Phone:', record.customerPhone || 'N/A'],
    ['Original Invoice No:', record.originalInvoiceNumber],
    ['Original Sale Date:', formatDisplayDateDMY(record.originalSaleDate)],
    ['Original Product:', `${record.originalProductName} (Qty: ${origPrice.originalQuantity})`],
  ];
  if (origPrice.unitSellingPrice !== null) {
    leftRows.push([
      origPrice.hasMultipleQty ? 'Original Sale Price (Unit):' : 'Original Sale Price:',
      `${formatReplacementPriceBHD(origPrice.unitSellingPrice, currency)} (Ref Only)`,
    ]);
    if (origPrice.hasMultipleQty && origPrice.totalSellingAmount !== null) {
      leftRows.push([
        `Original Sale Total (x${origPrice.originalQuantity}):`,
        `${formatReplacementPriceBHD(origPrice.totalSellingAmount, currency)} (Ref Only)`,
      ]);
    }
  }
  const hLeft = drawCard(marginX, 'CUSTOMER & ORIGINAL SALE', leftRows);

  const hRight = drawCard(marginX + colW + 6, 'IMMUTABLE ORIGINAL WARRANTY & CLAIM', [
    ['Original Warranty:', record.originalWarrantyDuration],
    ['Original Start Date:', formatDisplayDateDMY(record.originalWarrantyStartDate)],
    ['Original Expiry Date:', formatDisplayDateDMY(record.originalWarrantyExpiryDate)],
    ['Replacement Date:', formatDisplayDateDMY(record.replacementDate)],
    [
      'Replacement Count:',
      `${getReplacementOrdinalLabel(record.replacementNumber)} (${allHistory.length} Total)`,
    ],
    [
      'Remaining Warranty:',
      schedule.isExpired ? 'Expired (Admin Exception)' : schedule.remainingLabel,
    ],
  ]);

  y += Math.max(hLeft, hRight) + 6;

  // Replacement Item Exchange Table Box
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(165, 180, 252);
  doc.roundedRect(marginX, y, contentW, 38, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(49, 46, 129);
  doc.text('REPLACEMENT UNIT & SERIAL / IMEI EXCHANGE DETAILS', marginX + 4, y + 6.5);

  const drawExchangeLine = (ry: number, label: string, val: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(label, marginX + 4, ry);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(safePdfText(val) || 'N/A', marginX + 62, ry);
  };

  drawExchangeLine(y + 13, 'Replacement Product Issued:', `${record.newProductName} (Qty: ${record.replacedQuantity})`);
  drawExchangeLine(y + 19, 'Old Defective Serial / IMEI:', record.oldSerialImei || 'N/A');
  drawExchangeLine(y + 25, 'New Replacement Serial / IMEI:', record.newSerialImei || 'N/A');
  drawExchangeLine(y + 31, 'Staff Processed By:', `${record.processedByName}`);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(5, 150, 105);
  doc.text(`Sale Charge: 0.000 ${currency} (NO NEW SALE)`, pageW - marginX - 4, y + 31, { align: 'right' });

  y += 44;

  if (record.replacementNotes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const nLines: string[] = doc.splitTextToSize(safePdfText(record.replacementNotes), contentW - 8);
    const nBoxH = nLines.length * 4 + 9;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y, contentW, nBoxH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text('Replacement Reason / Notes:', marginX + 4, y + 5.5);
    doc.setFont('helvetica', 'normal');
    doc.text(nLines, marginX + 4, y + 10.2);
    y += nBoxH + 5;
  }

  if (record.isAuthorizedException && record.exceptionReason) {
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(252, 211, 77);
    const excLines: string[] = doc.splitTextToSize(
      `Authorized Expired/No-Warranty Exception Reason: ${safePdfText(record.exceptionReason)}`,
      contentW - 8
    );
    const excH = excLines.length * 4 + 6;
    doc.roundedRect(marginX, y, contentW, excH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(146, 64, 14);
    doc.text(excLines, marginX + 4, y + 5.5);
    y += excH + 5;
  }

  // Chronological Replacement History Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(76, 29, 149);
  doc.text(`COMPLETE REPLACEMENT HISTORY FOR THIS ITEM (${allHistory.length} ${allHistory.length === 1 ? 'Time' : 'Times'})`, marginX, y + 4);
  y += 7;

  doc.setFillColor(76, 29, 149);
  doc.rect(marginX, y, contentW, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('#', marginX + 3, y + 4.8);
  doc.text('Doc Ref', marginX + 18, y + 4.8);
  doc.text('Replacement Date', marginX + 52, y + 4.8);
  doc.text('Old -> New Serial / IMEI', marginX + 90, y + 4.8);
  doc.text('Staff', pageW - marginX - 3, y + 4.8, { align: 'right' });
  y += 7;

  allHistory.forEach((h, i) => {
    if (i % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, contentW, 7.5, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, y + 7.5, pageW - marginX, y + 7.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    doc.text(`${getReplacementOrdinalLabel(h.replacementNumber)}`, marginX + 3, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.text(safePdfText(h.replacementDocumentNumber), marginX + 18, y + 5);
    doc.text(formatDisplayDateDMY(h.replacementDate), marginX + 52, y + 5);
    doc.text(
      safePdfText(`${h.oldSerialImei || '-'} -> ${h.newSerialImei || '-'}`),
      marginX + 90,
      y + 5
    );
    doc.text(safePdfText(h.processedByName || 'Staff'), pageW - marginX - 3, y + 5, {
      align: 'right',
    });
    y += 7.5;
  });

  y += 8;

  // Warranty Continuity Notice
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(marginX, y, contentW, 13, 1.8, 1.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(6, 95, 70);
  doc.text(
    `WARRANTY REPLACEMENT - NO NEW SALE: Remaining original warranty remains anchored to Original Sale Date (${formatDisplayDateDMY(
      record.originalSaleDate
    )}) and expires on ${formatDisplayDateDMY(record.originalWarrantyExpiryDate)}. Replacement does NOT reset or extend warranty.`,
    marginX + 4,
    y + 5,
    { maxWidth: contentW - 8 }
  );

  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(148, 163, 184);
  doc.text('AUTHORIZED SHOP SIGNATORY & STAMP', marginX, y);
  doc.text('CUSTOMER ACKNOWLEDGEMENT SIGNATURE', pageW - marginX, y, { align: 'right' });
  y += 12;
  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, y, marginX + 75, y);
  doc.line(pageW - marginX - 75, y, pageW - marginX, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(shopName, marginX, y);
  doc.text(safePdfText(record.customerName), pageW - marginX, y, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `${shopName}  •  ${safePdfText(record.replacementDocumentNumber)}  •  WARRANTY REPLACEMENT - NO NEW SALE`,
    pageW / 2,
    pageH - 7,
    { align: 'center' }
  );

  return doc.output('blob');
}

export type DetailedPdfFieldKey =
  | 'invoiceNumber'
  | 'date'
  | 'time'
  | 'customerName'
  | 'customerPhone'
  | 'customerAddress'
  | 'salesman'
  | 'itemName'
  | 'itemCodeSku'
  | 'barcode'
  | 'imei'
  | 'description'
  | 'returnRefundStatus'
  | 'quantity'
  | 'purchaseCostPrice'
  | 'saleUnitPrice'
  | 'discount'
  | 'vat'
  | 'lineTotal'
  | 'invoiceTotal'
  | 'paid'
  | 'due'
  | 'paymentMethod'
  | 'cogs'
  | 'profit';

export type DetailedPdfFieldSelection = Record<DetailedPdfFieldKey, boolean>;

export interface DetailedPdfFieldDefinition {
  key: DetailedPdfFieldKey;
  label: string;
  group: 'invoice_customer' | 'item_details' | 'financials';
}

export const DETAILED_PDF_FIELD_DEFINITIONS: DetailedPdfFieldDefinition[] = [
  { key: 'invoiceNumber', label: 'Invoice Number', group: 'invoice_customer' },
  { key: 'date', label: 'Date', group: 'invoice_customer' },
  { key: 'time', label: 'Time', group: 'invoice_customer' },
  { key: 'customerName', label: 'Customer Name', group: 'invoice_customer' },
  { key: 'customerPhone', label: 'Customer Phone', group: 'invoice_customer' },
  { key: 'customerAddress', label: 'Customer Address', group: 'invoice_customer' },
  { key: 'salesman', label: 'Staff / Salesman', group: 'invoice_customer' },
  { key: 'itemName', label: 'Item Name', group: 'item_details' },
  { key: 'itemCodeSku', label: 'Item Code/SKU', group: 'item_details' },
  { key: 'barcode', label: 'Barcode', group: 'item_details' },
  { key: 'imei', label: 'IMEI', group: 'item_details' },
  { key: 'description', label: 'Description', group: 'item_details' },
  { key: 'returnRefundStatus', label: 'Return / Refund Status', group: 'item_details' },
  { key: 'quantity', label: 'Quantity', group: 'item_details' },
  { key: 'purchaseCostPrice', label: 'Purchase/Cost Price', group: 'item_details' },
  { key: 'saleUnitPrice', label: 'Sale Price/Unit Price', group: 'item_details' },
  { key: 'discount', label: 'Discount', group: 'financials' },
  { key: 'vat', label: 'VAT', group: 'financials' },
  { key: 'lineTotal', label: 'Line Total', group: 'financials' },
  { key: 'invoiceTotal', label: 'Invoice Total', group: 'financials' },
  { key: 'paid', label: 'Paid', group: 'financials' },
  { key: 'due', label: 'Due', group: 'financials' },
  { key: 'paymentMethod', label: 'Payment Method', group: 'financials' },
  { key: 'cogs', label: 'COGS', group: 'financials' },
  { key: 'profit', label: 'Profit', group: 'financials' },
];

export const DETAILED_PDF_FIELDS_STORAGE_KEY = 'erp_detailed_invoice_pdf_fields_v1';

export function createAllSelectedDetailedPdfFields(): DetailedPdfFieldSelection {
  return {
    invoiceNumber: true,
    date: true,
    time: true,
    customerName: true,
    customerPhone: true,
    customerAddress: true,
    salesman: true,
    itemName: true,
    itemCodeSku: true,
    barcode: true,
    imei: true,
    description: true,
    returnRefundStatus: true,
    quantity: true,
    purchaseCostPrice: true,
    saleUnitPrice: true,
    discount: true,
    vat: true,
    lineTotal: true,
    invoiceTotal: true,
    paid: true,
    due: true,
    paymentMethod: true,
    cogs: true,
    profit: true,
  };
}

export function createAllClearedDetailedPdfFields(): DetailedPdfFieldSelection {
  return {
    invoiceNumber: false,
    date: false,
    time: false,
    customerName: false,
    customerPhone: false,
    customerAddress: false,
    salesman: false,
    itemName: false,
    itemCodeSku: false,
    barcode: false,
    imei: false,
    description: false,
    returnRefundStatus: false,
    quantity: false,
    purchaseCostPrice: false,
    saleUnitPrice: false,
    discount: false,
    vat: false,
    lineTotal: false,
    invoiceTotal: false,
    paid: false,
    due: false,
    paymentMethod: false,
    cogs: false,
    profit: false,
  };
}

export const DEFAULT_DETAILED_PDF_FIELDS: DetailedPdfFieldSelection =
  createAllSelectedDetailedPdfFields();

export function loadSavedDetailedPdfFields(): DetailedPdfFieldSelection {
  const defaults = createAllSelectedDetailedPdfFields();
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(DETAILED_PDF_FIELDS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    const result: DetailedPdfFieldSelection = { ...defaults };
    for (const def of DETAILED_PDF_FIELD_DEFINITIONS) {
      if (typeof parsed[def.key] === 'boolean') {
        result[def.key] = parsed[def.key];
      }
    }
    return result;
  } catch {
    return defaults;
  }
}

export function saveDetailedPdfFields(fields: DetailedPdfFieldSelection): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(DETAILED_PDF_FIELDS_STORAGE_KEY, JSON.stringify(fields));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Extracts the actual saved date and time from an invoice/sale record without modifying it.
 */
export function extractSavedInvoiceDateTime(sale: Sale): { dateStr: string; timeStr: string } {
  const primaryRaw = String(sale.date || sale.createdAt || '').trim();
  const secondaryRaw = String(sale.createdAt || sale.date || '').trim();

  const extractDatePart = (raw: string): string => {
    if (!raw) return '';
    return raw.split('T')[0].split(' ')[0].trim();
  };

  const extractTimePart = (raw: string): string => {
    if (!raw) return '';
    return formatTime12h(raw, '');
  };

  const dateStr = extractDatePart(primaryRaw) || extractDatePart(secondaryRaw) || '—';
  const timeStr = extractTimePart(primaryRaw) || extractTimePart(secondaryRaw) || '—';

  return { dateStr, timeStr };
}

/**
 * Builds the Detailed PDF file name including the selected date range,
 * e.g. Invoice_Details_2026-09-01_to_2026-09-30.pdf
 */
export function buildDetailedReportFileName(params: {
  dateFilter: string;
  customStartDate?: string;
  customEndDate?: string;
  sales?: Sale[];
  referenceDate?: Date;
}): string {
  const { dateFilter, customStartDate, customEndDate, sales = [], referenceDate } = params;
  const now = referenceDate || new Date();

  const formatLocalYMD = (d: Date): string => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const todayYMD = formatLocalYMD(now);
  let startStr = todayYMD;
  let endStr = todayYMD;

  if (dateFilter === 'today') {
    startStr = todayYMD;
    endStr = todayYMD;
  } else if (dateFilter === 'yesterday') {
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    startStr = formatLocalYMD(yest);
    endStr = startStr;
  } else if (dateFilter === 'this_week') {
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const endOfWeek = new Date(
      startOfWeek.getFullYear(),
      startOfWeek.getMonth(),
      startOfWeek.getDate() + 6
    );
    startStr = formatLocalYMD(startOfWeek);
    endStr = formatLocalYMD(endOfWeek);
  } else if (dateFilter === 'this_month') {
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    startStr = formatLocalYMD(firstDay);
    endStr = formatLocalYMD(lastDay);
  } else if (dateFilter === 'custom') {
    const saleDates = sales
      .map((s) => extractSavedInvoiceDateTime(s).dateStr)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    startStr = customStartDate || saleDates[0] || todayYMD;
    endStr = customEndDate || saleDates[saleDates.length - 1] || startStr;
  } else {
    // 'all' or other filter
    const saleDates = sales
      .map((s) => extractSavedInvoiceDateTime(s).dateStr)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    if (saleDates.length > 0) {
      startStr = saleDates[0];
      endStr = saleDates[saleDates.length - 1];
    } else {
      startStr = todayYMD;
      endStr = todayYMD;
    }
  }

  const safeStart = startStr.replace(/[^0-9-]/g, '') || todayYMD;
  const safeEnd = endStr.replace(/[^0-9-]/g, '') || safeStart;
  return `Invoice_Details_${safeStart}_to_${safeEnd}.pdf`;
}

/**
 * Resolves customer and item metadata from saved records without mutating any invoice record.
 */
export function resolveDetailedInvoiceCustomer(
  sale: Sale,
  customers?: Customer[]
): {
  name: string;
  phone: string;
  address: string;
} {
  const matchedCustomer = customers?.find(
    (c) =>
      (sale.customerId && c.id === sale.customerId) ||
      (sale.customerPhone && c.phone && c.phone.trim() === sale.customerPhone.trim()) ||
      (sale.customerName &&
        c.name &&
        c.name.trim().toLowerCase() === sale.customerName.trim().toLowerCase())
  );

  const name = sale.customerName || matchedCustomer?.name || 'Walk-in Customer';
  const phone = sale.customerPhone || matchedCustomer?.phone || '—';
  const address =
    (sale as Sale & { customerAddress?: string }).customerAddress ||
    matchedCustomer?.address ||
    '—';

  return { name, phone, address };
}

/**
 * Formats a raw timestamp or date string into DD-MMM-YYYY (e.g. 05-Nov-2026).
 */
export function formatRefundDate(rawDate?: string | Date | null): string {
  if (!rawDate) return '';
  const trimmed = String(rawDate).trim();
  if (!trimmed || trimmed === 'N/A' || trimmed === '-') return '';

  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];

  // Try matching YYYY-MM-DD
  const matchYMD = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (matchYMD) {
    const year = matchYMD[1];
    const monthNum = parseInt(matchYMD[2], 10) - 1;
    const day = matchYMD[3].padStart(2, '0');
    const monthStr = monthNames[monthNum] || matchYMD[2];
    return `${day}-${monthStr}-${year}`;
  }

  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) {
    const day = String(d.getDate()).padStart(2, '0');
    const monthStr = monthNames[d.getMonth()];
    const year = d.getFullYear();
    return `${day}-${monthStr}-${year}`;
  }

  return '';
}

export function resolveDetailedInvoiceItemMetadata(
  item: SaleItem,
  sale: Sale,
  products?: Product[],
  imeiPhones?: IMEIPhone[],
  payments?: PaymentTransaction[]
): {
  itemName: string;
  sku: string;
  barcode: string;
  imei: string;
  description: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  itemDiscount: number;
  itemVAT: number;
  lineTotal: number;
  itemCOGS: number;
  itemProfit: number;
  returnRefundStatus: 'RETURNED' | 'REFUNDED' | '';
  refundDate: string;
} {
  const matchedProduct = products?.find(
    (p) =>
      (item.productId && p.id === item.productId) ||
      (item.sku && p.sku && p.sku === item.sku) ||
      (item.productName && p.name && p.name.toLowerCase() === item.productName.toLowerCase())
  );

  const quantity = Number(item.quantity ?? 1) || 1;
  const unitCost = Number(item.unitCost ?? item.purchasePrice ?? matchedProduct?.purchasePrice ?? 0);
  const unitPrice = Number(item.unitPrice ?? item.sellingPrice ?? matchedProduct?.sellingPrice ?? 0);
  const itemDiscount = Number(item.discount ?? 0);
  const lineTotal = Number(item.total ?? unitPrice * quantity - itemDiscount);
  const itemCOGS = unitCost * quantity;
  const itemProfit = lineTotal - itemCOGS;
  const itemVAT =
    sale.subtotal > 0 ? (lineTotal / sale.subtotal) * Number(sale.taxAmount || 0) : 0;

  const itemName = item.productName || matchedProduct?.name || 'Item';
  const sku = item.sku || matchedProduct?.sku || '—';
  const barcode = item.barcode || matchedProduct?.barcode || '—';
  const imeiList =
    item.imeiNumbers && item.imeiNumbers.length > 0
      ? item.imeiNumbers.filter(Boolean).join(', ')
      : '';
  const imei = imeiList || item.imei || (matchedProduct as any)?.imei || '—';

  const descParts: string[] = [];
  if (item.description) {
    descParts.push(item.description);
  } else {
    if (item.category || matchedProduct?.category) {
      descParts.push(String(item.category || matchedProduct?.category));
    }
    if (item.warranty || matchedProduct?.warranty) {
      descParts.push(`Warranty: ${item.warranty || matchedProduct?.warranty}`);
    }
    if (item.sourceLocationName && item.stockType !== 'consignment') {
      descParts.push(`Stock: ${item.sourceLocationName}`);
    }
    if (matchedProduct?.description) {
      descParts.push(matchedProduct.description);
    }
  }
  const description = descParts.length > 0 ? descParts.join(' • ') : '—';

  // Determine authentic Return / Refund status (never guessed or fabricated)
  let returnRefundStatus: 'RETURNED' | 'REFUNDED' | '' = '';
  const itemObj = item as any;
  const explicitItemStatus = String(itemObj.returnStatus || itemObj.status || '').toLowerCase().trim();
  const explicitItemNotes = String(itemObj.notes || '').toLowerCase();

  if (
    itemObj.isRefunded === true ||
    explicitItemStatus === 'refunded' ||
    explicitItemNotes.includes('refund')
  ) {
    returnRefundStatus = 'REFUNDED';
  } else if (
    itemObj.isReturned === true ||
    explicitItemStatus === 'returned' ||
    explicitItemNotes.includes('return')
  ) {
    returnRefundStatus = 'RETURNED';
  } else if (sale.status === 'refunded' || (sale.notes && /\[REFUNDED\]|refund/i.test(sale.notes))) {
    returnRefundStatus = 'REFUNDED';
  } else if ((sale.status as any) === 'returned') {
    returnRefundStatus = 'RETURNED';
  } else if (imeiPhones && imeiPhones.length > 0) {
    const imeisToCheck = [...(item.imeiNumbers || []), item.imei].filter(Boolean) as string[];
    for (const im of imeisToCheck) {
      const cleanIm = im.trim();
      if (!cleanIm) continue;
      const matchedPhone = imeiPhones.find(
        (p) =>
          (p.imei1 && p.imei1.trim() === cleanIm) ||
          (p.imei2 && p.imei2.trim() === cleanIm)
      );
      if (matchedPhone && matchedPhone.status === 'returned') {
        returnRefundStatus = 'RETURNED';
        break;
      }
    }
  }

  // Resolve actual refund processing date (not original invoice date) strictly for refunded items
  let refundDate = '';
  if (returnRefundStatus === 'REFUNDED') {
    const matchedPayment = payments?.find(
      (p) =>
        p.type === 'refund' &&
        (p.referenceInvoice === sale.invoiceNumber || p.referenceInvoice === sale.id)
    );

    const rawRefundDate =
      (item as any).refundDate ||
      (item as any).refundedAt ||
      (sale as any).refundDate ||
      (sale as any).refundedAt ||
      matchedPayment?.date ||
      matchedPayment?.createdAt ||
      (sale.updatedAt && sale.updatedAt !== sale.date && sale.updatedAt !== sale.createdAt
        ? sale.updatedAt
        : '') ||
      sale.updatedAt ||
      '';

    refundDate = formatRefundDate(rawRefundDate);
  }

  return {
    itemName,
    sku,
    barcode,
    imei,
    description,
    quantity,
    unitCost,
    unitPrice,
    itemDiscount,
    itemVAT,
    lineTotal,
    itemCOGS,
    itemProfit,
    returnRefundStatus,
    refundDate,
  };
}

/**
 * Generates a real, multi-page A4 PDF Blob for the Detailed Sales Invoices Report.
 * Strictly renders ONLY the checked fields in selectedFields, with automatic pagination
 * and zero text overlap or clipping.
 */
export async function generateDetailedReportPdfBlob(params: {
  sales: Sale[];
  periodLabel: string;
  settings: StoreSettings;
  reportDocNumber: string;
  printTimestamp: string;
  summary: {
    totalInvoices: number;
    grossSalesBeforeCredits?: number;
    creditNotesAmount?: number;
    creditNotesCount?: number;
    totalSales: number;
    totalCOGS: number;
    grossProfit: number;
    grossMargin: number;
    totalPaid: number;
    totalDue: number;
    totalDiscount: number;
    totalVAT: number;
    totalItemsCount: number;
  };
  creditNotes?: CreditNote[];
  selectedFields?: DetailedPdfFieldSelection;
  customers?: Customer[];
  products?: Product[];
  salesmen?: Salesman[];
  imeiPhones?: IMEIPhone[];
  payments?: PaymentTransaction[];
}): Promise<Blob> {
  const {
    sales,
    periodLabel,
    settings,
    reportDocNumber,
    printTimestamp,
    summary,
    creditNotes = [],
    selectedFields,
    customers,
    products,
    salesmen,
    imeiPhones,
    payments,
  } = params;

  const fields: DetailedPdfFieldSelection = selectedFields || loadSavedDetailedPdfFields();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 8;
  const contentW = pageW - marginX * 2; // 194mm printable width
  const bottomLimit = pageH - 13;

  const shopName = safePdfText(settings?.shopName || settings?.storeName) || '';
  const shopAddress = safePdfText(settings?.address || settings?.location) || '';
  const shopPhone = safePdfText(settings?.phone) || '';
  const shopEmail = safePdfText(settings?.email) || '';
  const shopCr = safePdfText(settings?.crNumber) || '';
  const isVatEnabled = settings?.vatEnabled !== false && settings?.enableVat !== false;
  const shopVat = isVatEnabled
    ? safePdfText(settings?.vatNumber) || ''
    : '';

  const logoData = await loadLogoAsPng(settings?.logoUrl || settings?.logo);

  let y = 10;
  let textStartX = marginX;

  if (logoData) {
    const ratio = Math.min(26 / logoData.width, 12 / logoData.height);
    const drawW = Math.max(8, logoData.width * ratio);
    const drawH = Math.max(5, logoData.height * ratio);
    doc.addImage(logoData.dataUrl, 'PNG', marginX, y, drawW, drawH);
    textStartX = marginX + drawW + 3;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text(shopName.toUpperCase(), textStartX, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text('Retail POS Sales & Invoices Accounting Ledger', textStartX, y + 9);
  const contactParts = [
    shopAddress,
    shopPhone ? `Tel: ${shopPhone}` : '',
    shopEmail,
  ].filter(Boolean);
  if (contactParts.length > 0) {
    doc.text(contactParts.join(' • '), marginX, y + 15);
  }
  const regParts = [
    shopCr ? `CR: ${shopCr}` : '',
    isVatEnabled && shopVat ? `VAT ID: ${shopVat}` : '',
  ].filter(Boolean);
  if (regParts.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.text(regParts.join('   •   '), marginX, y + 19.5);
  }

  // Right report badge
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(pageW - marginX - 54, y, 54, 6.5, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(255, 255, 255);
  doc.text('SALES INVOICES REPORT', pageW - marginX - 27, y + 4.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(`Doc Ref: ${safePdfText(reportDocNumber)}`, pageW - marginX, y + 11, {
    align: 'right',
  });
  doc.text(`Generated: ${safePdfText(printTimestamp)}`, pageW - marginX, y + 15, {
    align: 'right',
  });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text(`Period: ${safePdfText(periodLabel)}`, pageW - marginX, y + 19.5, {
    align: 'right',
  });

  y += 23;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(marginX, y, pageW - marginX, y);
  y += 3.5;

  // Executive Summary Box (Requirement 12: Show clear summary at the top using selected period)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentW, 20, 2, 2, 'FD');

  const cnTotalAmt = Number(
    (
      summary.creditNotesAmount ??
      (creditNotes || []).reduce((sum, cn) => sum + (Number(cn.amount) || 0), 0)
    ).toFixed(3)
  );
  const kpis = [
    { label: 'TOTAL INVOICES', val: String(summary.totalInvoices), sub: `${summary.totalItemsCount} items` },
    {
      label: cnTotalAmt > 0 ? 'NET SALES' : 'TOTAL SALES',
      val: formatBHD(summary.totalSales),
      sub: cnTotalAmt > 0 ? `CN: -${formatBHD(cnTotalAmt)}` : 'Revenue',
    },
    { label: 'TOTAL COGS', val: formatBHD(summary.totalCOGS), sub: 'Product cost' },
    { label: 'GROSS PROFIT', val: formatBHD(summary.grossProfit), sub: `${summary.grossMargin.toFixed(1)}% margin` },
    { label: 'TOTAL PAID', val: formatBHD(summary.totalPaid), sub: 'Collected' },
    { label: 'TOTAL DUE', val: formatBHD(summary.totalDue), sub: 'Outstanding' },
  ];

  const kpiW = contentW / 6;
  kpis.forEach((k, i) => {
    const kx = marginX + i * kpiW + kpiW / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, kx, y + 5, { align: 'center' });

    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(k.val, kx, y + 11, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.6);
    doc.setTextColor(100, 116, 139);
    doc.text(k.sub, kx, y + 15.5, { align: 'center' });
  });

  y += 24;

  // Determine active item-level table columns from selectedFields
  interface ItemColSpec {
    key: DetailedPdfFieldKey;
    label: string;
    weight: number;
    align: 'left' | 'center' | 'right';
    getValue: (meta: ReturnType<typeof resolveDetailedInvoiceItemMetadata>) => string;
  }

  const allItemColumns: ItemColSpec[] = [
    {
      key: 'itemName',
      label: 'ITEM NAME',
      weight: 2.1,
      align: 'left',
      getValue: (m) => safePdfText(m.itemName),
    },
    {
      key: 'itemCodeSku',
      label: 'CODE / SKU',
      weight: 1.25,
      align: 'left',
      getValue: (m) => safePdfText(m.sku),
    },
    {
      key: 'barcode',
      label: 'BARCODE',
      weight: 1.5,
      align: 'left',
      getValue: (m) => safePdfText(m.barcode),
    },
    {
      key: 'imei',
      label: 'IMEI',
      weight: 1.75,
      align: 'left',
      getValue: (m) => safePdfText(m.imei),
    },
    {
      key: 'description',
      label: 'DESCRIPTION',
      weight: 1.75,
      align: 'left',
      getValue: (m) => safePdfText(m.description),
    },
    {
      key: 'returnRefundStatus',
      label: 'RETURN / REFUND',
      weight: 1.5,
      align: 'center',
      getValue: (m) => {
        if (m.returnRefundStatus === 'REFUNDED') {
          return m.refundDate ? `REFUNDED (${m.refundDate})` : 'REFUNDED';
        }
        if (m.returnRefundStatus === 'RETURNED') {
          return 'RETURNED';
        }
        return '—';
      },
    },
    {
      key: 'quantity',
      label: 'QTY',
      weight: 0.55,
      align: 'center',
      getValue: (m) => String(m.quantity),
    },
    {
      key: 'purchaseCostPrice',
      label: 'COST PRICE',
      weight: 1.0,
      align: 'right',
      getValue: (m) => m.unitCost.toFixed(3),
    },
    {
      key: 'saleUnitPrice',
      label: 'UNIT PRICE',
      weight: 1.0,
      align: 'right',
      getValue: (m) => m.unitPrice.toFixed(3),
    },
    {
      key: 'discount',
      label: 'DISC.',
      weight: 0.85,
      align: 'right',
      getValue: (m) => m.itemDiscount.toFixed(3),
    },
    {
      key: 'vat',
      label: 'VAT',
      weight: 0.85,
      align: 'right',
      getValue: (m) => m.itemVAT.toFixed(3),
    },
    {
      key: 'lineTotal',
      label: 'LINE TOTAL',
      weight: 1.05,
      align: 'right',
      getValue: (m) => m.lineTotal.toFixed(3),
    },
    {
      key: 'cogs',
      label: 'COGS',
      weight: 1.0,
      align: 'right',
      getValue: (m) => m.itemCOGS.toFixed(3),
    },
    {
      key: 'profit',
      label: 'PROFIT',
      weight: 1.0,
      align: 'right',
      getValue: (m) => m.itemProfit.toFixed(3),
    },
  ];

  const activeItemCols = allItemColumns.filter((col) => fields[col.key]);
  const indexColW = 5.5;
  const availTableW = contentW - indexColW;
  const totalColWeight = activeItemCols.reduce((sum, c) => sum + c.weight, 0) || 1;

  const colLayouts = activeItemCols.map((col, idx) => {
    const prevWeight = activeItemCols.slice(0, idx).reduce((sum, c) => sum + c.weight, 0);
    const x = marginX + indexColW + (prevWeight / totalColWeight) * availTableW;
    const w = (col.weight / totalColWeight) * availTableW;
    return {
      ...col,
      x,
      w,
    };
  });

  const cellFontSize =
    activeItemCols.length >= 10 ? 5.6 : activeItemCols.length >= 7 ? 6.2 : 6.8;
  const headerFontSize =
    activeItemCols.length >= 10 ? 5.3 : activeItemCols.length >= 7 ? 5.8 : 6.3;
  const lineH = activeItemCols.length >= 10 ? 2.6 : 3.0;

  const drawItemsTableHeader = (currY: number): number => {
    if (colLayouts.length === 0) return currY;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, currY, contentW, 5.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(headerFontSize);
    doc.setTextColor(71, 85, 105);
    doc.text('#', marginX + indexColW / 2, currY + 3.5, { align: 'center' });

    colLayouts.forEach((col) => {
      if (col.align === 'left') {
        doc.text(col.label, col.x + 1, currY + 3.5);
      } else if (col.align === 'center') {
        doc.text(col.label, col.x + col.w / 2, currY + 3.5, { align: 'center' });
      } else {
        doc.text(col.label, col.x + col.w - 1, currY + 3.5, { align: 'right' });
      }
    });

    return currY + 5.2;
  };

  if (sales.length === 0 && creditNotes.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No invoices recorded in the selected date range.', pageW / 2, y + 8, {
      align: 'center',
    });
  } else if (sales.length === 0 && creditNotes.length > 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No sales invoices recorded in this period (see Credit Notes below).', pageW / 2, y + 6, {
      align: 'center',
    });
    y += 10;
  }

  // Detailed Invoices List
  sales.forEach((sale, sIdx) => {
    const saleCost = getSaleCost(sale);
    const saleProfit = sale.grandTotal - saleCost;
    const { dateStr, timeStr } = extractSavedInvoiceDateTime(sale);
    const cust = resolveDetailedInvoiceCustomer(sale, customers);

    // Build Invoice Header segments strictly from checked fields
    const headerSegments: string[] = [];
    if (fields.invoiceNumber) {
      headerSegments.push(`#${sIdx + 1} • ${safePdfText(sale.invoiceNumber)}`);
    } else {
      headerSegments.push(`#${sIdx + 1}`);
    }
    if (fields.date) {
      const settleBadge = sale.paymentMethod === 'card' && sale.settlementDate ? ` (Settled: ${sale.settlementDate})` : '';
      headerSegments.push(`Date: ${safePdfText(dateStr + settleBadge)}`);
    }
    if (fields.time) {
      headerSegments.push(`Time: ${safePdfText(timeStr)}`);
    }
    if (fields.customerName) {
      headerSegments.push(`Customer: ${safePdfText(cust.name)}`);
    }
    if (fields.customerPhone) {
      headerSegments.push(`Phone: ${safePdfText(cust.phone)}`);
    }
    if (fields.customerAddress) {
      headerSegments.push(`Address: ${safePdfText(cust.address)}`);
    }
    if (fields.salesman) {
      const staff = safePdfText(resolveInvoiceStaffName(sale, salesmen));
      headerSegments.push(`Staff / Salesman: ${staff}`);
    }
    if (fields.paymentMethod) {
      const payStr = safePdfText((sale.paymentMethod || 'cash').replace(/_/g, ' ').toUpperCase());
      headerSegments.push(`Pay: ${payStr}`);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    const headerFullText = headerSegments.join('   |   ');
    const headerLines: string[] = doc.splitTextToSize(headerFullText, contentW - 4);
    const headerBarH = Math.max(6.2, headerLines.length * 3.4 + 2.4);

    // Ensure enough vertical space to start this invoice without stranding its header
    const minStartNeeded = headerBarH + (colLayouts.length > 0 ? 12 : 7);
    if (y + minStartNeeded > bottomLimit) {
      doc.addPage();
      y = 12;
    }

    // Draw Invoice Header Bar
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, contentW, headerBarH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(headerLines, marginX + 2, y + 3.8);
    y += headerBarH;

    // Draw Items Table ONLY if at least one item-level field is checked
    if (colLayouts.length > 0) {
      y = drawItemsTableHeader(y);

      const saleItems = sale.items || [];
      if (saleItems.length === 0) {
        if (y + 5.5 > bottomLimit) {
          doc.addPage();
          y = 12;
        }
        doc.setDrawColor(226, 232, 240);
        doc.rect(marginX, y, contentW, 5.5, 'S');
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(6.2);
        doc.setTextColor(148, 163, 184);
        doc.text('No line items recorded.', marginX + 4, y + 3.6);
        y += 5.5;
      } else {
        saleItems.forEach((it, idx) => {
          const meta = resolveDetailedInvoiceItemMetadata(it, sale, products, imeiPhones, payments);

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(cellFontSize);

          let maxLines = 1;
          const preparedCells = colLayouts.map((col) => {
            const rawVal = col.getValue(meta);
            const wrapped: string[] = doc.splitTextToSize(
              rawVal || '—',
              Math.max(4, col.w - 2)
            );
            if (wrapped.length > maxLines) {
              maxLines = wrapped.length;
            }
            return {
              col,
              wrapped,
              meta,
            };
          });

          const rH = Math.max(5.0, maxLines * lineH + 2.0);

          if (y + rH > bottomLimit) {
            doc.addPage();
            y = 12;
            y = drawItemsTableHeader(y);
          }

          doc.setDrawColor(226, 232, 240);
          doc.rect(marginX, y, contentW, rH, 'S');

          // Row number
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(cellFontSize);
          doc.setTextColor(100, 116, 139);
          doc.text(String(idx + 1), marginX + indexColW / 2, y + 3.4, { align: 'center' });

          preparedCells.forEach(({ col, wrapped, meta: m }) => {
            const isBoldCol =
              col.key === 'itemName' ||
              col.key === 'lineTotal' ||
              col.key === 'profit' ||
              col.key === 'returnRefundStatus';
            doc.setFont('helvetica', isBoldCol ? 'bold' : 'normal');
            doc.setFontSize(cellFontSize);

            if (col.key === 'profit') {
              doc.setTextColor(
                m.itemProfit >= 0 ? 6 : 190,
                m.itemProfit >= 0 ? 95 : 18,
                m.itemProfit >= 0 ? 70 : 60
              );
            } else if (col.key === 'returnRefundStatus') {
              if (m.returnRefundStatus === 'RETURNED' || m.returnRefundStatus === 'REFUNDED') {
                doc.setTextColor(220, 38, 38);
              } else {
                doc.setTextColor(148, 163, 184);
              }
            } else {
              doc.setTextColor(15, 23, 42);
            }

            if (col.align === 'left') {
              doc.text(wrapped, col.x + 1, y + 3.4);
            } else if (col.align === 'center') {
              doc.text(wrapped, col.x + col.w / 2, y + 3.4, { align: 'center' });
            } else {
              doc.text(wrapped, col.x + col.w - 1, y + 3.4, { align: 'right' });
            }
          });

          y += rH;
        });
      }
    }

    // Build Invoice Summary Footer Row strictly from checked financial fields
    const footerSegments: string[] = [];
    if (fields.discount) {
      footerSegments.push(`Discount: ${formatBHD(sale.discount || 0)}`);
    }
    if (fields.vat) {
      footerSegments.push(`VAT: ${formatBHD(sale.taxAmount || 0)}`);
    }
    if (fields.cogs) {
      footerSegments.push(`COGS: ${formatBHD(saleCost)}`);
    }
    if (fields.profit) {
      footerSegments.push(`Profit: ${formatBHD(saleProfit)}`);
    }
    if (fields.invoiceTotal) {
      footerSegments.push(`Invoice Total: ${formatBHD(sale.grandTotal)}`);
    }
    if (fields.paid) {
      footerSegments.push(`Paid: ${formatBHD(sale.paidAmount)}`);
    }
    if (fields.due) {
      footerSegments.push(`Due: ${formatBHD(sale.dueAmount)}`);
    }

    if (footerSegments.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      const footerText = footerSegments.join('   •   ');
      const footerLines: string[] = doc.splitTextToSize(footerText, contentW - 4);
      const footerBarH = Math.max(5.8, footerLines.length * 3.3 + 2.2);

      if (y + footerBarH > bottomLimit) {
        doc.addPage();
        y = 12;
      }

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.rect(marginX, y, contentW, footerBarH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      doc.text(footerLines, marginX + 2, y + 3.6);
      y += footerBarH;
    }

    y += 3.5;
  });

  // Bottom Section: Credit Notes & Net Invoice Total Reconciliation
  const cnList = creditNotes || [];
  const totalCnDeducted = Number(
    (summary.creditNotesAmount ?? cnList.reduce((sum, cn) => sum + (Number(cn.amount) || 0), 0)).toFixed(3)
  );
  const grossInvoicesTotal = Number(
    (
      summary.grossSalesBeforeCredits ??
      Number((summary.totalSales + totalCnDeducted).toFixed(3))
    ).toFixed(3)
  );

  if (cnList.length > 0 || totalCnDeducted > 0) {
    if (y + 24 > bottomLimit) {
      doc.addPage();
      y = 12;
    }

    // Banner
    doc.setFillColor(159, 18, 57); // rose-800
    doc.rect(marginX, y, contentW, 6.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    doc.text(
      `CREDIT NOTES DEDUCTED FOR PERIOD (${cnList.length})`,
      marginX + 2.5,
      y + 4.4
    );
    doc.text(`-${formatBHD(totalCnDeducted)}`, marginX + contentW - 2.5, y + 4.4, {
      align: 'right',
    });
    y += 6.4;

    // Table Header
    const cnCols = [
      { label: '#', w: 7, align: 'center' as const },
      { label: 'CN NUMBER', w: 30, align: 'left' as const },
      { label: 'DATE', w: 20, align: 'left' as const },
      { label: 'CUSTOMER', w: 36, align: 'left' as const },
      { label: 'REF INVOICE', w: 27, align: 'left' as const },
      { label: 'REASON / NOTES', w: 48, align: 'left' as const },
      { label: 'DEDUCTED', w: 26, align: 'right' as const },
    ];
    const cnXs: number[] = [];
    let cx = marginX;
    cnCols.forEach((c) => {
      cnXs.push(cx);
      cx += c.w;
    });

    const drawCnHeader = (currY: number): number => {
      doc.setFillColor(255, 241, 242);
      doc.setDrawColor(253, 164, 175);
      doc.rect(marginX, currY, contentW, 5.4, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.7);
      doc.setTextColor(136, 19, 55);
      cnCols.forEach((c, idx) => {
        if (c.align === 'right') doc.text(c.label, cnXs[idx] + c.w - 1.2, currY + 3.7, { align: 'right' });
        else if (c.align === 'center') doc.text(c.label, cnXs[idx] + c.w / 2, currY + 3.7, { align: 'center' });
        else doc.text(c.label, cnXs[idx] + 1.2, currY + 3.7);
      });
      return currY + 5.4;
    };

    if (cnList.length > 0) {
      y = drawCnHeader(y);

      cnList.forEach((cn, idx) => {
        const cnDate = safePdfText((cn.date || cn.createdAt || '').slice(0, 10));
        const cnReasonFull = safePdfText(
          cn.notes ? `${cn.reason || '-'} (${cn.notes})` : cn.reason || '-'
        );
        const vals = [
          String(idx + 1),
          safePdfText(cn.creditNoteNumber),
          cnDate,
          safePdfText(cn.customerName || 'General Customer'),
          safePdfText(cn.invoiceNumber || '-'),
          cnReasonFull,
          `-${formatBHD(Number(cn.amount) || 0)}`,
        ];

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.2);
        const wrapped = vals.map((v, cIdx) =>
          doc.splitTextToSize(v || '—', Math.max(5, cnCols[cIdx].w - 2.2)) as string[]
        );
        const maxLines = Math.max(1, ...wrapped.map((w) => w.length));
        const rH = Math.max(5.4, maxLines * 2.9 + 2.0);

        if (y + rH > bottomLimit) {
          doc.addPage();
          y = 12;
          y = drawCnHeader(y);
        }

        if (idx % 2 === 1) {
          doc.setFillColor(255, 250, 250);
          doc.rect(marginX, y, contentW, rH, 'F');
        }
        doc.setDrawColor(254, 205, 211);
        doc.rect(marginX, y, contentW, rH, 'S');

        wrapped.forEach((lines, cIdx) => {
          const c = cnCols[cIdx];
          doc.setFont('helvetica', cIdx === 1 || cIdx === 6 ? 'bold' : 'normal');
          doc.setFontSize(6.2);
          if (cIdx === 6) doc.setTextColor(190, 18, 60);
          else if (cIdx === 1) doc.setTextColor(30, 64, 175);
          else doc.setTextColor(15, 23, 42);

          if (c.align === 'right') doc.text(lines, cnXs[cIdx] + c.w - 1.2, y + 3.5, { align: 'right' });
          else if (c.align === 'center') doc.text(lines, cnXs[cIdx] + c.w / 2, y + 3.5, { align: 'center' });
          else doc.text(lines, cnXs[cIdx] + 1.2, y + 3.5);
        });

        y += rH;
      });
    }

    // Final Invoice Total Reconciliation Box
    if (y + 10 > bottomLimit) {
      doc.addPage();
      y = 12;
    }
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.rect(marginX, y, contentW, 8.0, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Gross Invoices Total: ${formatBHD(grossInvoicesTotal)}    |    Less Credit Notes (${cnList.length}): -${formatBHD(totalCnDeducted)}`,
      marginX + 3,
      y + 5.1
    );
    doc.setTextColor(15, 23, 42);
    doc.text(
      `NET INVOICE TOTAL: ${formatBHD(summary.totalSales)}`,
      marginX + contentW - 3,
      y + 5.1,
      { align: 'right' }
    );
    y += 10;
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${shopName}  •  Report ${safePdfText(reportDocNumber)}  •  Page ${p} of ${totalPages}`,
      pageW / 2,
      pageH - 5,
      { align: 'center' }
    );
  }

  return doc.output('blob');
}

/**
 * Triggers a direct browser download of a PDF Blob.
 */
export function downloadPdfBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
    URL.revokeObjectURL(url);
  }, 1500);
}

export const triggerBlobDownload = downloadPdfBlob;

/**
 * Opens an external URL (such as WhatsApp) safely via an anchor element click
 * without calling window.open directly.
 */
export function openExternalUrlSafely(url: string): void {
  if (typeof document === 'undefined') {
    return;
  }
  const w = typeof window !== 'undefined' ? (window as any) : undefined;
  if (url.startsWith('whatsapp://')) {
    try {
      if (typeof w?.electronAPI?.openExternal === 'function') {
        w.electronAPI.openExternal(url);
        return;
      }
      if (typeof w?.electron?.shell?.openExternal === 'function') {
        w.electron.shell.openExternal(url);
        return;
      }
      if (typeof w?.require === 'function') {
        const shell = w.require('electron')?.shell;
        if (typeof shell?.openExternal === 'function') {
          shell.openExternal(url);
          return;
        }
      }
    } catch {
      // fall through to direct protocol anchor invocation
    }
    const link = document.createElement('a');
    link.href = url;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
    }, 500);
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  }, 500);
}

export function buildConsignmentReportFileName(params: {
  supplierName?: string;
  dateFilterMode?: 'all' | 'date' | 'month' | 'custom';
  selectedMonth?: string;
  specificDate?: string;
  customStartDate?: string;
  customEndDate?: string;
}): string {
  const rawSupplier = (params.supplierName || 'All_Suppliers').trim();
  const safeSupplier =
    rawSupplier
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'All_Suppliers';

  const formatMonthToken = (ym: string) => {
    const parts = ym.split('-');
    if (parts.length >= 2) {
      const yearNum = Number(parts[0]);
      const monthNum = Number(parts[1]);
      if (!isNaN(yearNum) && monthNum >= 1 && monthNum <= 12) {
        const d = new Date(yearNum, monthNum - 1, 1);
        const monthName = d.toLocaleString('en-US', { month: 'long' });
        return `${monthName}_${yearNum}`;
      }
    }
    return ym.replace(/[^a-zA-Z0-9]+/g, '_');
  };

  let periodToken = '';
  if (params.dateFilterMode === 'month' && params.selectedMonth) {
    periodToken = formatMonthToken(params.selectedMonth);
  } else if (params.dateFilterMode === 'date' && params.specificDate) {
    periodToken = params.specificDate.replace(/[^a-zA-Z0-9-]+/g, '_');
  } else if (params.dateFilterMode === 'custom' && (params.customStartDate || params.customEndDate)) {
    periodToken = `${params.customStartDate || 'Start'}_to_${params.customEndDate || 'End'}`;
  } else {
    const nowYm = new Date().toISOString().slice(0, 7);
    periodToken = formatMonthToken(nowYm);
  }

  return `Consignment_${safeSupplier}_${periodToken}.pdf`;
}

export async function generateConsignmentPdfBlob(params: {
  reportTitle?: string;
  supplierName: string;
  periodLabel: string;
  stocks: ConsignmentStockItem[];
  batches?: ConsignmentBatch[];
  settlements?: ConsignmentSettlement[];
  settings: StoreSettings;
}): Promise<Blob> {
  const {
    reportTitle = 'SUPPLIER CONSIGNMENT REPORT',
    supplierName,
    periodLabel,
    stocks,
    batches = [],
    settlements = [],
    settings,
  } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 8;
  const contentW = pageW - marginX * 2; // 194mm
  const bottomLimit = pageH - 14;

  const shopName = safePdfText(settings?.shopName || settings?.storeName) || '';
  const shopTagline = safePdfText(settings?.tagline) || '';
  const shopAddress = safePdfText(settings?.address || settings?.location) || '';
  const shopPhone = safePdfText(settings?.phone) || '';
  const shopEmail = safePdfText(settings?.email) || '';
  const shopCr = safePdfText(settings?.crNumber) || '';
  const isVatEnabled = settings?.vatEnabled !== false && settings?.enableVat !== false;
  const shopVat = isVatEnabled
    ? safePdfText(settings?.vatNumber) || ''
    : '';

  const logoData = await loadLogoAsPng(settings?.logoUrl || settings?.logo);
  const now = new Date();
  const printTimestamp =
    now.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }) +
    ' ' +
    now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  // Calculate Summary Totals (including Consignment Purchase VAT & Sales VAT)
  const totalReceivedQty = stocks.reduce((s, c) => s + (Number(c.receivedQuantity) || 0), 0);
  const totalSoldQty = stocks.reduce((s, c) => s + (Number(c.soldQuantity) || 0), 0);
  const totalRemainingQty = stocks.reduce((s, c) => s + (Number(c.remainingQuantity) || 0), 0);
  const totalPurchaseExclVat = Number(
    stocks
      .reduce(
        (s, c) =>
          s +
          (typeof c.totalPurchaseExclVat === 'number'
            ? c.totalPurchaseExclVat
            : (Number(c.supplierCost) || 0) * (Number(c.receivedQuantity) || 0)),
        0
      )
      .toFixed(3)
  );
  const totalPurchaseVat = Number(
    stocks.reduce((s, c) => s + (Number(c.totalPurchaseVat) || 0), 0).toFixed(3)
  );
  const totalSalesAmount = Number(
    stocks.reduce((s, c) => s + (Number(c.salesTotal) || 0), 0).toFixed(3)
  );
  const totalSalesVat = Number(
    stocks.reduce((s, c) => s + (Number(c.salesVatTotal) || 0), 0).toFixed(3)
  );
  const totalSupplierCost = Number(
    stocks.reduce((s, c) => s + (Number(c.soldCostTotal) || 0), 0).toFixed(3)
  );
  const totalProfit = Number(
    stocks.reduce((s, c) => s + (Number(c.consignmentProfit) || 0), 0).toFixed(3)
  );
  const totalSettledAmount = Number(
    stocks.reduce((s, c) => s + (Number(c.settledAmountTotal) || 0), 0).toFixed(3)
  );
  const totalRemainingPayable = Number(
    stocks.reduce((s, c) => s + (Number(c.supplierPayable) || 0), 0).toFixed(3)
  );

  let y = 10;
  let textStartX = marginX;

  if (logoData) {
    const ratio = Math.min(26 / logoData.width, 12 / logoData.height);
    const drawW = Math.max(8, logoData.width * ratio);
    const drawH = Math.max(5, logoData.height * ratio);
    doc.addImage(logoData.dataUrl, 'PNG', marginX, y, drawW, drawH);
    textStartX = marginX + drawW + 3;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(shopName.toUpperCase(), textStartX, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  if (shopTagline) {
    doc.text(shopTagline, textStartX, y + 8.8);
  }
  const contactParts = [
    shopAddress,
    shopPhone ? `Tel: ${shopPhone}` : '',
    shopEmail,
  ].filter(Boolean);
  if (contactParts.length > 0) {
    doc.text(contactParts.join(' • '), marginX, y + 14.5);
  }
  const regParts = [
    shopCr ? `CR: ${shopCr}` : '',
    isVatEnabled && shopVat ? `VAT ID: ${shopVat}` : '',
  ].filter(Boolean);
  if (regParts.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.text(regParts.join('   •   '), marginX, y + 18.8);
  }

  // Right Header Badge
  doc.setFillColor(180, 83, 9); // Amber 700
  doc.roundedRect(pageW - marginX - 64, y, 64, 6.5, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(255, 255, 255);
  doc.text(safePdfText(reportTitle), pageW - marginX - 32, y + 4.4, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(15, 23, 42);
  doc.text(`Supplier: ${safePdfText(supplierName)}`, pageW - marginX, y + 10.8, {
    align: 'right',
  });
  doc.setTextColor(180, 83, 9);
  doc.text(`Report Period: ${safePdfText(periodLabel)}`, pageW - marginX, y + 14.8, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${safePdfText(printTimestamp)}`, pageW - marginX, y + 18.8, {
    align: 'right',
  });

  y += 22;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(marginX, y, pageW - marginX, y);
  y += 3.5;

  // Summary Totals Cards (3 rows of 4 cards covering Qty, Cost, VAT, Profit & Payable)
  doc.setFillColor(255, 251, 235);
  doc.setDrawColor(253, 230, 138);
  doc.roundedRect(marginX, y, contentW, 35, 1.8, 1.8, 'FD');

  const summaryItems = [
    { label: 'QTY RECEIVED', val: `${totalReceivedQty} pcs` },
    { label: 'QTY SOLD', val: `${totalSoldQty} pcs` },
    { label: 'QTY REMAINING', val: `${totalRemainingQty} pcs` },
    { label: 'PURCHASE EXCL VAT', val: formatBHD(totalPurchaseExclVat) },
    { label: 'PURCHASE INPUT VAT', val: formatBHD(totalPurchaseVat) },
    { label: 'NET SALES (EXCL VAT)', val: formatBHD(totalSalesAmount) },
    { label: 'SALES OUTPUT VAT', val: formatBHD(totalSalesVat) },
    { label: 'SOLD FIFO COST', val: formatBHD(totalSupplierCost) },
    { label: 'TOTAL FIFO PROFIT', val: formatBHD(totalProfit) },
    { label: 'SETTLED / PAID', val: formatBHD(totalSettledAmount) },
    { label: 'PAYABLE (INCL VAT)', val: formatBHD(totalRemainingPayable) },
    { label: 'CONSIGNMENT LINES', val: `${stocks.length} line(s)` },
  ];

  const cardColW = contentW / 4;
  summaryItems.forEach((item, idx) => {
    const colIdx = idx % 4;
    const rowIdx = Math.floor(idx / 4);
    const cx = marginX + colIdx * cardColW + cardColW / 2;
    const cy = y + rowIdx * 11.2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(120, 113, 108);
    doc.text(item.label, cx, cy + 4.3, { align: 'center' });

    doc.setFontSize(7.6);
    if (item.label === 'TOTAL FIFO PROFIT') {
      doc.setTextColor(5, 150, 105);
    } else if (item.label === 'PAYABLE (INCL VAT)') {
      doc.setTextColor(225, 29, 72);
    } else if (item.label === 'PURCHASE INPUT VAT' || item.label === 'SALES OUTPUT VAT') {
      doc.setTextColor(37, 99, 235);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(item.val, cx, cy + 9.0, { align: 'center' });
  });

  y += 38.5;

  // Table Columns Configuration (Total width = 194mm)
  interface ConsCol {
    key: string;
    label: string;
    w: number;
    align: 'left' | 'center' | 'right';
  }

  const cols: ConsCol[] = [
    { key: 'idx', label: '#', w: 6, align: 'center' },
    { key: 'supplier', label: 'SUPPLIER', w: 22, align: 'left' },
    { key: 'item', label: 'ITEM / SKU / BARCODE', w: 34, align: 'left' },
    { key: 'rec', label: 'REC', w: 9, align: 'center' },
    { key: 'sold', label: 'SOLD', w: 9, align: 'center' },
    { key: 'rem', label: 'REM', w: 9, align: 'center' },
    { key: 'costUnit', label: 'COST/U', w: 14, align: 'right' },
    { key: 'priceUnit', label: 'PRICE/U', w: 14, align: 'right' },
    { key: 'salesTotal', label: 'SALES AMT', w: 15.5, align: 'right' },
    { key: 'costTotal', label: 'SUP. COST', w: 15.5, align: 'right' },
    { key: 'profit', label: 'PROFIT', w: 14.5, align: 'right' },
    { key: 'payable', label: 'PAYABLE', w: 15.5, align: 'right' },
    { key: 'settled', label: 'SETTLED', w: 16, align: 'right' },
  ];

  const drawTableHeader = (currY: number): number => {
    const headerH = 6.8;
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, currY, contentW, headerH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(255, 255, 255);

    let cx = marginX;
    cols.forEach((c) => {
      if (c.align === 'left') {
        doc.text(c.label, cx + 1, currY + 4.4);
      } else if (c.align === 'center') {
        doc.text(c.label, cx + c.w / 2, currY + 4.4, { align: 'center' });
      } else {
        doc.text(c.label, cx + c.w - 1, currY + 4.4, { align: 'right' });
      }
      cx += c.w;
    });
    return currY + headerH;
  };

  y = drawTableHeader(y);

  if (stocks.length === 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentW, 10, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'No consignment stock records match the selected supplier and period filter.',
      pageW / 2,
      y + 6,
      { align: 'center' }
    );
    y += 12;
  } else {
    stocks.forEach((cs, idx) => {
      const codeParts: string[] = [];
      if (cs.sku) codeParts.push(`SKU: ${safePdfText(cs.sku)}`);
      if (cs.barcode) codeParts.push(`BC: ${safePdfText(cs.barcode)}`);
      const vatBadge = cs.vatApplicable
        ? `Purch VAT ${cs.vatRate || 10}% (${formatBHD(cs.totalPurchaseVat || 0)})`
        : 'Purch VAT Exempt (0%)';
      codeParts.push(vatBadge);
      const itemBatches = batches.filter((b) => b.consignmentStockId === cs.id);
      if (itemBatches.length > 1) {
        codeParts.push(`${itemBatches.length} FIFO batches`);
      }
      const itemFullText =
        codeParts.length > 0
          ? `${safePdfText(cs.productName)}\n${codeParts.join(' | ')}`
          : safePdfText(cs.productName);

      const supText = `${safePdfText(cs.supplierName)}\n${safePdfText(cs.receivedDate || cs.periodMonth || '')}`;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.7);

      const wrappedSupplier: string[] = doc.splitTextToSize(supText, cols[1].w - 2);
      const wrappedItem: string[] = doc.splitTextToSize(itemFullText, cols[2].w - 2);
      const maxLines = Math.max(wrappedSupplier.length, wrappedItem.length, 1);
      const rowH = Math.max(6.4, maxLines * 2.9 + 2.2);

      if (y + rowH > bottomLimit) {
        doc.addPage();
        y = 12;
        y = drawTableHeader(y);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentW, rowH, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.15);
      doc.line(marginX, y + rowH, pageW - marginX, y + rowH);

      const rowValues: Record<string, string | string[]> = {
        idx: String(idx + 1),
        supplier: wrappedSupplier,
        item: wrappedItem,
        rec: String(cs.receivedQuantity),
        sold: String(cs.soldQuantity),
        rem: String(cs.remainingQuantity),
        costUnit: Number(cs.supplierCost || 0).toFixed(3),
        priceUnit: Number(cs.sellingPrice || 0).toFixed(3),
        salesTotal: Number(cs.salesTotal || 0).toFixed(3),
        costTotal: Number(cs.soldCostTotal || 0).toFixed(3),
        profit: Number(cs.consignmentProfit || 0).toFixed(3),
        payable: Number(cs.supplierPayable || 0).toFixed(3),
        settled: Number(cs.settledAmountTotal || 0).toFixed(3),
      };

      let cx = marginX;
      cols.forEach((c) => {
        const val = rowValues[c.key];
        const isBold = c.key === 'item' || c.key === 'profit' || c.key === 'payable' || c.key === 'rem';
        doc.setFont('helvetica', isBold ? 'bold' : 'normal');
        doc.setFontSize(5.7);

        if (c.key === 'profit') {
          doc.setTextColor(5, 150, 105);
        } else if (c.key === 'payable' && cs.supplierPayable > 0) {
          doc.setTextColor(225, 29, 72);
        } else {
          doc.setTextColor(15, 23, 42);
        }

        if (c.align === 'left') {
          doc.text(val, cx + 1, y + 3.4);
        } else if (c.align === 'center') {
          doc.text(val, cx + c.w / 2, y + 3.4, { align: 'center' });
        } else {
          doc.text(val, cx + c.w - 1, y + 3.4, { align: 'right' });
        }
        cx += c.w;
      });

      y += rowH;
    });

    // Summary Totals Footer Row
    const totalsRowH = 7.2;
    if (y + totalsRowH > bottomLimit) {
      doc.addPage();
      y = 12;
      y = drawTableHeader(y);
    }

    doc.setFillColor(254, 243, 199); // Amber 100
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.3);
    doc.rect(marginX, y, contentW, totalsRowH, 'FD');

    const totalRowValues: Record<string, string> = {
      idx: '',
      supplier: 'SUMMARY TOTALS',
      item: `${stocks.length} Consignment Line(s)`,
      rec: String(totalReceivedQty),
      sold: String(totalSoldQty),
      rem: String(totalRemainingQty),
      costUnit: '-',
      priceUnit: '-',
      salesTotal: totalSalesAmount.toFixed(3),
      costTotal: totalSupplierCost.toFixed(3),
      profit: totalProfit.toFixed(3),
      payable: totalRemainingPayable.toFixed(3),
      settled: totalSettledAmount.toFixed(3),
    };

    let cx = marginX;
    cols.forEach((c) => {
      const val = totalRowValues[c.key] || '';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.7);
      doc.setTextColor(15, 23, 42);

      if (c.align === 'left') {
        doc.text(val, cx + 1, y + 4.6);
      } else if (c.align === 'center') {
        doc.text(val, cx + c.w / 2, y + 4.6, { align: 'center' });
      } else {
        doc.text(val, cx + c.w - 1, y + 4.6, { align: 'right' });
      }
      cx += c.w;
    });

    y += totalsRowH + 4;
  }

  // Optional Settlement History Section if settlements exist
  if (settlements.length > 0) {
    if (y + 18 > bottomLimit) {
      doc.addPage();
      y = 12;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`SETTLEMENT & PAYMENT HISTORY (${settlements.length})`, marginX, y + 4);
    y += 6;

    settlements.forEach((st) => {
      const lineText = `${safePdfText(st.settlementNumber)}  •  Date: ${safePdfText(st.date)}  •  Supplier: ${safePdfText(st.supplierName)}  •  Sold Units Paid: ${st.totalSoldUnitsSettled} pcs  •  Method: ${safePdfText(st.paymentMethod.toUpperCase())}  •  Amount Settled: ${formatBHD(st.paidAmount)} (${safePdfText(st.status.toUpperCase())})`;
      const wrapped: string[] = doc.splitTextToSize(lineText, contentW - 4);
      const boxH = Math.max(5.8, wrapped.length * 3.2 + 2);
      if (y + boxH > bottomLimit) {
        doc.addPage();
        y = 12;
      }
      doc.setFillColor(240, 253, 244);
      doc.setDrawColor(187, 247, 208);
      doc.rect(marginX, y, contentW, boxH, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(6, 95, 70);
      doc.text(wrapped, marginX + 2, y + 3.6);
      y += boxH + 1.5;
    });
  }

  // Page Numbers & Footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${shopName}  •  Consignment Accounting Report (${safePdfText(supplierName)})  •  Page ${p} of ${totalPages}`,
      pageW / 2,
      pageH - 5,
      { align: 'center' }
    );
  }

  return doc.output('blob');
}

export interface PurchasePdfOptions {
  purchase: PurchaseOrder;
  settings: StoreSettings;
  supplier?: Supplier | null;
  format?: 'a4' | 'thermal';
  thermalRollWidth?: '80mm' | '58mm';
}

/**
 * Generates an official Goods Receiving Note / Purchase Order PDF (A4 or 80mm/58mm Thermal)
 * for email PDF attachments, archival, and printing.
 */
export async function generatePurchasePdfBlob(options: PurchasePdfOptions): Promise<Blob> {
  const { purchase, settings, supplier, format = 'a4', thermalRollWidth = '80mm' } = options;
  const shopName = safePdfText(settings?.shopName || settings?.storeName) || 'QUICK BILL';
  const shopTagline = safePdfText(settings?.tagline);
  const shopAddress = safePdfText(settings?.address || settings?.location);
  const shopPhone = safePdfText(settings?.phone);
  const shopEmail = safePdfText(settings?.email);
  const shopCr = safePdfText(settings?.crNumber);
  const shopVat = safePdfText(settings?.vatNumber);
  const currency = safePdfText(purchase.currency || settings?.currency || 'BHD') || 'BHD';
  const logoUrl = settings?.logoUrl || settings?.logo;
  const logoPng = logoUrl ? await loadLogoAsPng(logoUrl) : null;
  const docNumber = safePdfText(purchase.purchaseNumber || 'PO-000');
  const supplierName = safePdfText(purchase.supplierName || supplier?.companyName || supplier?.name || 'Supplier');
  const supplierPhone = safePdfText(supplier?.phone);
  const supplierEmail = safePdfText(supplier?.email);
  const supplierInvNo = safePdfText(purchase.supplierInvoiceNo || '-');
  const poDateTime = splitDateTime12h(purchase.date || purchase.createdAt || '');
  const payMethodLabel = safePdfText(
    (purchase.paymentMethod || 'bank transfer').replace(/_/g, ' ').toUpperCase()
  );
  const payStatusLabel = safePdfText((purchase.paymentStatus || 'due').toUpperCase());

  if (format === 'thermal') {
    const rollW = thermalRollWidth === '58mm' ? 58 : 80;
    const marginX = thermalRollWidth === '58mm' ? 2.5 : 3.5;
    const contentW = rollW - marginX * 2;

    const renderThermal = (doc: jsPDF, dryRun: boolean): number => {
      let y = 4;
      if (logoPng) {
        const aspect = logoPng.width / Math.max(1, logoPng.height);
        const logoH = thermalRollWidth === '58mm' ? 11 : 14;
        const logoW = Math.min(contentW * 0.7, logoH * aspect);
        if (!dryRun) {
          doc.addImage(logoPng.dataUrl, 'PNG', (rollW - logoW) / 2, y, logoW, logoH);
        }
        y += logoH + 2;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(thermalRollWidth === '58mm' ? 9 : 10.5);
      const nameLines: string[] = doc.splitTextToSize(shopName.toUpperCase(), contentW);
      if (!dryRun) {
        doc.setTextColor(15, 23, 42);
        doc.text(nameLines, rollW / 2, y + 3, { align: 'center' });
      }
      y += nameLines.length * 3.8 + 1;

      if (shopAddress || shopPhone) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        const subLines: string[] = doc.splitTextToSize(
          [shopAddress, shopPhone ? `Tel: ${shopPhone}` : ''].filter(Boolean).join(' • '),
          contentW
        );
        if (!dryRun) {
          doc.setTextColor(71, 85, 105);
          doc.text(subLines, rollW / 2, y + 2, { align: 'center' });
        }
        y += subLines.length * 3 + 1;
      }

      if (!dryRun) {
        doc.setFillColor(15, 23, 42);
        doc.roundedRect(marginX + 4, y, contentW - 8, 5, 1, 1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(255, 255, 255);
        doc.text('GOODS RECEIPT / PURCHASE', rollW / 2, y + 3.5, { align: 'center' });
      }
      y += 7;

      const metaRows: Array<[string, string]> = [
        ['PO Number:', docNumber],
        ['Supplier Inv:', supplierInvNo],
        ['Date:', `${poDateTime.date} ${poDateTime.time}`],
        ['Supplier:', supplierName],
        ['Status:', `${payStatusLabel} (${payMethodLabel})`],
      ];
      metaRows.forEach(([k, v]) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        const vLines: string[] = doc.splitTextToSize(v, contentW * 0.62);
        if (!dryRun) {
          doc.setTextColor(71, 85, 105);
          doc.text(k, marginX, y + 2.5);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(15, 23, 42);
          doc.text(vLines, rollW - marginX, y + 2.5, { align: 'right' });
        }
        y += Math.max(1, vLines.length) * 3.2;
      });

      y += 1.5;
      if (!dryRun) {
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.25);
        doc.line(marginX, y, rollW - marginX, y);
      }
      y += 3;

      (purchase.items || []).forEach((it, idx) => {
        const title = `${idx + 1}. ${safePdfText(it.productName || it.name || 'Item')}`;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        const titleLines: string[] = doc.splitTextToSize(title, contentW - 18);
        if (!dryRun) {
          doc.setTextColor(15, 23, 42);
          doc.text(titleLines, marginX, y + 2.5);
          doc.text(formatBHD(it.total), rollW - marginX, y + 2.5, { align: 'right' });
        }
        y += Math.max(1, titleLines.length) * 3.2;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        const sub = `${it.quantity} x ${formatBHD(it.costPrice)} (${safePdfText(it.category || '')})`;
        if (!dryRun) {
          doc.setTextColor(71, 85, 105);
          doc.text(sub, marginX + 2, y + 2);
        }
        y += 3.2;

        if (it.imeis && it.imeis.length > 0) {
          const imeiLines: string[] = doc.splitTextToSize(
            `IMEI: ${it.imeis.map((im) => safePdfText(im)).join(', ')}`,
            contentW - 4
          );
          if (!dryRun) {
            doc.setTextColor(88, 28, 135);
            doc.text(imeiLines, marginX + 2, y + 2);
          }
          y += imeiLines.length * 2.8;
        }
      });

      y += 1.5;
      if (!dryRun) {
        doc.setDrawColor(15, 23, 42);
        doc.line(marginX, y, rollW - marginX, y);
      }
      y += 3.5;

      const totRows: Array<[string, string, boolean]> = [
        ['Subtotal Excl. Tax:', formatBHD(purchase.subtotal), false],
        ['VAT Amount:', formatBHD(purchase.taxAmount), false],
        ['Grand Total:', formatBHD(purchase.grandTotal), true],
        ['Paid Amount:', formatBHD(purchase.paidAmount), false],
        ['Balance Due:', formatBHD(purchase.dueAmount), true],
      ];
      totRows.forEach(([k, v, bold]) => {
        if (!dryRun) {
          doc.setFont('helvetica', bold ? 'bold' : 'normal');
          doc.setFontSize(bold ? 8 : 7.2);
          doc.setTextColor(15, 23, 42);
          doc.text(k, marginX, y + 2.5);
          doc.text(v, rollW - marginX, y + 2.5, { align: 'right' });
        }
        y += bold ? 4.2 : 3.4;
      });

      return y + 5;
    };

    const mDoc = new jsPDF({ unit: 'mm', format: [rollW, 200] });
    const exactH = Math.max(80, Math.ceil(renderThermal(mDoc, true)));
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [rollW, exactH] });
    renderThermal(doc, false);
    return doc.output('blob');
  }

  // Standard A4 Goods Receipt Note / Purchase Voucher PDF
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const contentW = pageW - marginX * 2;
  const bottomLimit = pageH - 22;
  let y = 12;

  // Header Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentW, 30, 2.5, 2.5, 'FD');

  let textX = marginX + 4;
  if (logoPng) {
    const aspect = logoPng.width / Math.max(1, logoPng.height);
    const logoH = 14;
    const logoW = Math.min(34, logoH * aspect);
    doc.addImage(logoPng.dataUrl, 'PNG', marginX + 4, y + 4, logoW, logoH);
    textX = marginX + 4 + logoW + 4;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text(shopName.toUpperCase(), textX, y + 9);

  if (shopTagline) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(shopTagline.slice(0, 70), textX, y + 13.5);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const contactLine = [shopAddress, shopPhone ? `Tel: ${shopPhone}` : '', shopEmail ? `Email: ${shopEmail}` : '']
    .filter(Boolean)
    .join('  |  ');
  if (contactLine) {
    doc.text(doc.splitTextToSize(contactLine, 98).slice(0, 2), marginX + 4, y + 21);
  }
  const regLine = [shopCr ? `CR: ${shopCr}` : '', shopVat ? `VAT TRN: ${shopVat}` : '']
    .filter(Boolean)
    .join('  •  ');
  if (regLine) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text(regLine, marginX + 4, y + 27.5);
  }

  // Right Header Badge
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(pageW - marginX - 58, y + 3.5, 54, 7, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('GOODS RECEIPT NOTE', pageW - marginX - 31, y + 8.2, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(29, 78, 216);
  doc.text(docNumber, pageW - marginX - 4, y + 16.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Date: ${poDateTime.date} ${poDateTime.time}`, pageW - marginX - 4, y + 22, { align: 'right' });
  doc.text(`Supplier Inv #: ${supplierInvNo}`, pageW - marginX - 4, y + 27, { align: 'right' });

  y += 35;

  // Supplier & Payment Cards
  const cardW = (contentW - 4) / 2;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, y, cardW, 24, 2, 2, 'FD');
  doc.roundedRect(marginX + cardW + 4, y, cardW, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('SUPPLIER DETAILS', marginX + 3, y + 5);
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(doc.splitTextToSize(supplierName, cardW - 6).slice(0, 1), marginX + 3, y + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  if (supplierPhone) doc.text(`Phone: ${supplierPhone}`, marginX + 3, y + 16);
  if (supplierEmail) doc.text(`Email: ${supplierEmail}`, marginX + 3, y + 20.5);

  const rx = marginX + cardW + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('PAYMENT & VOUCHER STATUS', rx + 3, y + 5);
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Status: ${payStatusLabel}`, rx + 3, y + 11);
  doc.setFont('helvetica', 'normal');
  doc.text(`Payment Method: ${payMethodLabel}`, rx + 3, y + 16);
  doc.text(`Currency: ${currency}`, rx + 3, y + 20.5);

  y += 29;

  // Items Table
  const cIdx = 9;
  const cDesc = 86;
  const cCat = 28;
  const cQty = 15;
  const cCost = 24;
  const cTot = contentW - cIdx - cDesc - cCat - cQty - cCost;

  const drawPOHeader = (topY: number) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, topY, contentW, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(255, 255, 255);
    doc.text('#', marginX + 3, topY + 5.2);
    doc.text('Item Description & IMEIs', marginX + cIdx + 2, topY + 5.2);
    doc.text('Category', marginX + cIdx + cDesc + 2, topY + 5.2);
    doc.text('Qty', marginX + cIdx + cDesc + cCat + cQty / 2, topY + 5.2, { align: 'center' });
    doc.text('Unit Cost', marginX + cIdx + cDesc + cCat + cQty + cCost - 2, topY + 5.2, { align: 'right' });
    doc.text('Total', marginX + contentW - 2, topY + 5.2, { align: 'right' });
    return topY + 8;
  };

  y = drawPOHeader(y);

  (purchase.items || []).forEach((item, idx) => {
    const title = safePdfText(item.name || item.productName || 'Item');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const titleLines: string[] = doc.splitTextToSize(title, cDesc - 4);
    const imeiLines: string[] =
      item.imeis && item.imeis.length > 0
        ? doc.splitTextToSize(`IMEIs: ${item.imeis.map((im) => safePdfText(im)).join(', ')}`, cDesc - 4)
        : [];
    const rowH = Math.max(7.5, titleLines.length * 3.8 + imeiLines.length * 3.2 + 3.2);

    if (y + rowH > bottomLimit) {
      doc.addPage();
      y = 12;
      y = drawPOHeader(y);
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, rowH, 'S');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(String(idx + 1), marginX + 3, y + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(titleLines, marginX + cIdx + 2, y + 4.5);

    if (imeiLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(107, 33, 168);
      doc.text(imeiLines, marginX + cIdx + 2, y + 4.5 + titleLines.length * 3.8);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(safePdfText(item.category || '').slice(0, 16), marginX + cIdx + cDesc + 2, y + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(String(item.quantity), marginX + cIdx + cDesc + cCat + cQty / 2, y + 4.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.text(formatBHD(item.costPrice), marginX + cIdx + cDesc + cCat + cQty + cCost - 2, y + 4.5, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.text(formatBHD(item.total), marginX + contentW - 2, y + 4.5, { align: 'right' });

    y += rowH;
  });

  y += 6;
  if (y + 54 > bottomLimit) {
    doc.addPage();
    y = 14;
  }

  // Totals Summary Card
  const totW = 78;
  const totX = pageW - marginX - totW;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(totX, y, totW, 33, 2, 2, 'FD');

  const drawSumRow = (lbl: string, val: string, py: number, bold = false, color: [number, number, number] = [15, 23, 42]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9 : 8);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(lbl, totX + 3, py);
    doc.text(val, totX + totW - 3, py, { align: 'right' });
  };
  drawSumRow('Subtotal Excl. Tax:', formatBHD(purchase.subtotal), y + 5.5, false, [71, 85, 105]);
  drawSumRow('VAT Tax Amount:', formatBHD(purchase.taxAmount), y + 10.5, false, [71, 85, 105]);
  doc.setDrawColor(203, 213, 225);
  doc.line(totX + 3, y + 13, totX + totW - 3, y + 13);
  drawSumRow('Grand Total:', formatBHD(purchase.grandTotal), y + 18, true, [29, 78, 216]);
  drawSumRow('Paid Amount:', formatBHD(purchase.paidAmount), y + 23.5, false, [4, 120, 87]);
  drawSumRow('Balance Due:', formatBHD(purchase.dueAmount), y + 29.5, true, [180, 83, 9]);

  // Amount in words on left
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('AMOUNT IN WORDS:', marginX, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const words = `${formatBHD(purchase.grandTotal)} — ${formatAmountInWords(purchase.grandTotal, currency)}`;
  doc.text(doc.splitTextToSize(safePdfText(words), contentW - totW - 8), marginX, y + 10.5);

  y += 45;
  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, y, marginX + 68, y);
  doc.line(pageW - marginX - 68, y, pageW - marginX, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Received By / Storekeeper', marginX, y + 4.5);
  doc.text('Supplier Representative / Driver', pageW - marginX, y + 4.5, { align: 'right' });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`${shopName}  •  Purchase Voucher ${docNumber}  •  Page ${p} of ${totalPages}`, pageW / 2, pageH - 6, {
      align: 'center',
    });
  }

  return doc.output('blob');
}
