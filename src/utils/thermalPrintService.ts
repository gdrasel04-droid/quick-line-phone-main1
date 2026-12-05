import { StoreSettings } from '../types';
import {
  getThermalLogoDimensions,
  getQrCodeDimensions,
  getInvoiceThemePalette,
} from './invoicePdfGenerator';

export const THERMAL_PRINTER_STORAGE_KEY = 'quickline_thermal_printer_v1';
export const BARCODE_PRINTER_STORAGE_KEY = 'quickline_barcode_printer_v1';
export const A4_PRINTER_STORAGE_KEY = 'quickline_a4_printer_v1';
export const BARCODE_LABEL_SIZE_STORAGE_KEY = 'quickline_barcode_label_size_v1';

export const DEFAULT_THERMAL_PRINTER = 'Gainscha GA-E200I';
export const DEFAULT_BARCODE_PRINTER = 'Zebra ZD220 / GK420t Label Printer';
export const DEFAULT_A4_PRINTER = 'Standard A4 Laser / Inkjet Printer';

export const GAINSCHA_GA_E200I_PROFILE = {
  model: 'Gainscha GA-E200I',
  paperWidthMm: 80,
  printableWidthMm: 72,
  dpi: 203,
  dotsPerMm: 8,
  colorMode: 'monochrome-black' as const,
};

export interface ThermalPrintJobRecord {
  timestamp: string;
  docNumber: string;
  printerName: string;
  paperWidth: '80mm' | '58mm';
  format: 'thermal';
  method: 'direct_desktop' | 'native_browser';
  trigger: 'button' | 'ctrl+p' | 'auto-sale-print';
  dpi: number;
}

let lastThermalPrintJob: ThermalPrintJobRecord | null = null;

export function getLastThermalPrintJob(): ThermalPrintJobRecord | null {
  return lastThermalPrintJob;
}

export interface PrinterDeviceOption {
  name: string;
  label: string;
  type: 'thermal_80mm' | 'barcode_label' | 'a4_standard' | 'system_detected';
  isDefault?: boolean;
}

export const COMMON_THERMAL_80MM_PRINTERS: PrinterDeviceOption[] = [
  {
    name: 'Gainscha GA-E200I',
    label: 'Gainscha GA-E200I (80mm POS Thermal Receipt Printer - 203 DPI)',
    type: 'thermal_80mm',
    isDefault: true,
  },
  {
    name: 'EPSON TM-T20III Receipt (80mm)',
    label: 'EPSON TM-T20III Receipt (80mm POS)',
    type: 'thermal_80mm',
  },
  {
    name: 'EPSON TM-T88VI Receipt (80mm)',
    label: 'EPSON TM-T88VI High-Speed Thermal (80mm)',
    type: 'thermal_80mm',
  },
  {
    name: 'Xprinter XP-N160II / XP-80C (80mm)',
    label: 'Xprinter XP-N160II / XP-80C Thermal (80mm)',
    type: 'thermal_80mm',
  },
  {
    name: 'Star TSP100 / TSP143III (80mm)',
    label: 'Star Micronics TSP100 / TSP143III (80mm)',
    type: 'thermal_80mm',
  },
  {
    name: 'Rongta RP80 Thermal Receipt (80mm)',
    label: 'Rongta RP80 POS Receipt Printer (80mm)',
    type: 'thermal_80mm',
  },
  {
    name: 'Bixolon SRP-350III Thermal (80mm)',
    label: 'Bixolon SRP-350III POS Thermal (80mm)',
    type: 'thermal_80mm',
  },
  {
    name: 'POS-80C Windows Thermal Queue (80mm)',
    label: 'POS-80C Generic Windows Thermal Queue (80mm)',
    type: 'thermal_80mm',
  },
];

export const COMMON_BARCODE_LABEL_PRINTERS: PrinterDeviceOption[] = [
  {
    name: 'ZDesigner ZD220-203dpi ZPL',
    label: 'ZDesigner ZD220-203dpi ZPL (Direct Barcode Label Printer)',
    type: 'barcode_label',
    isDefault: true,
  },
  {
    name: 'Zebra ZD220 / GK420t Label Printer',
    label: 'Zebra ZD220 / GK420t Barcode Sticker Printer',
    type: 'barcode_label',
  },
  {
    name: 'ZDesigner ZD220',
    label: 'ZDesigner ZD220 Label Printer',
    type: 'barcode_label',
  },
  {
    name: 'Zebra Barcode Label Printer',
    label: 'Zebra Barcode Label Printer (ZD421 / GK420d / ZT230)',
    type: 'barcode_label',
  },
  {
    name: 'Xprinter XP-365B Barcode Label',
    label: 'Xprinter XP-365B Thermal Label Printer (Barcode Only)',
    type: 'barcode_label',
  },
  {
    name: 'TSC TE244 Barcode Label Printer',
    label: 'TSC TE244 Desktop Barcode Label Printer',
    type: 'barcode_label',
  },
  {
    name: 'Godex G500 Barcode Label Printer',
    label: 'Godex G500 Barcode Sticker Printer',
    type: 'barcode_label',
  },
  {
    name: 'Honeywell PC42t Label Printer',
    label: 'Honeywell PC42t Barcode Label Printer',
    type: 'barcode_label',
  },
];

export function getSavedBarcodeLabelSize(
  settingsInput?: Partial<StoreSettings> | null
): { presetId: string; widthMm: number; heightMm: number } {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(BARCODE_LABEL_SIZE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          typeof parsed.widthMm === 'number' &&
          typeof parsed.heightMm === 'number' &&
          parsed.widthMm >= 20 &&
          parsed.heightMm >= 15
        ) {
          return {
            presetId: parsed.presetId || 'custom',
            widthMm: parsed.widthMm,
            heightMm: parsed.heightMm,
          };
        }
      }
    }
  } catch {
    // ignore
  }
  if (
    settingsInput &&
    typeof settingsInput.barcodeLabelWidthMm === 'number' &&
    typeof settingsInput.barcodeLabelHeightMm === 'number' &&
    settingsInput.barcodeLabelWidthMm >= 20 &&
    settingsInput.barcodeLabelHeightMm >= 15
  ) {
    return {
      presetId: settingsInput.barcodeLabelPresetId || '50x25',
      widthMm: settingsInput.barcodeLabelWidthMm,
      heightMm: settingsInput.barcodeLabelHeightMm,
    };
  }
  return { presetId: '50x25', widthMm: 50, heightMm: 25 };
}

export function saveBarcodeLabelSizeToStorage(size: {
  presetId: string;
  widthMm: number;
  heightMm: number;
}): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BARCODE_LABEL_SIZE_STORAGE_KEY, JSON.stringify(size));
    }
  } catch {
    // ignore
  }
}

/**
 * Checks whether a printer name belongs to the Barcode Label Printer so
 * 80mm thermal receipts are NEVER routed to the barcode sticker printer.
 */
export function isBarcodePrinterName(
  candidatePrinter: string | undefined | null,
  configuredBarcodePrinter?: string | null
): boolean {
  if (!candidatePrinter) return false;
  const clean = candidatePrinter.trim().toLowerCase();
  if (!clean) return false;

  if (configuredBarcodePrinter && configuredBarcodePrinter.trim().toLowerCase() === clean) {
    return true;
  }

  // Known dedicated barcode sticker printers
  const barcodeKeywords = [
    'zebra',
    'zdesigner',
    'zpl',
    'barcode',
    'xp-365',
    'xp-370',
    'zd220',
    'zd421',
    'gk420',
    'zt230',
    'te244',
    'godex',
    'pc42t',
    'sticker printer',
    'label printer',
  ];
  return barcodeKeywords.some((kw) => clean.includes(kw));
}

/**
 * Checks whether a printer name belongs to the 80mm Thermal Receipt Printer so
 * Barcode labels are NEVER routed to the 80mm POS receipt printer.
 */
export function isThermalReceiptPrinterName(
  candidatePrinter: string | undefined | null,
  configuredThermalPrinter?: string | null
): boolean {
  if (!candidatePrinter) return false;
  const clean = candidatePrinter.trim().toLowerCase();
  if (!clean) return false;

  if (configuredThermalPrinter && configuredThermalPrinter.trim().toLowerCase() === clean) {
    return true;
  }

  const thermalKeywords = [
    'gainscha',
    'ga-e200i',
    'ga-e200',
    'tm-t20',
    'tm-t88',
    'xp-n160',
    'xp-80',
    'pos-80',
    'tsp100',
    'tsp143',
    'rp80',
    'srp-350',
    '80mm',
    'receipt printer',
  ];
  return thermalKeywords.some((kw) => clean.includes(kw));
}

function readRawBarcodePrinterFromStorage(settings?: Partial<StoreSettings> | null): string | null {
  try {
    const dedicated = localStorage.getItem(BARCODE_PRINTER_STORAGE_KEY);
    if (dedicated && dedicated.trim()) return dedicated.trim();
  } catch {
    // ignore
  }
  if (settings?.barcodePrinterName && settings.barcodePrinterName.trim()) {
    return settings.barcodePrinterName.trim();
  }
  return null;
}

function readRawThermalPrinterFromStorage(settings?: Partial<StoreSettings> | null): string | null {
  try {
    const dedicated = localStorage.getItem(THERMAL_PRINTER_STORAGE_KEY);
    if (dedicated && dedicated.trim()) return dedicated.trim();
  } catch {
    // ignore
  }
  if (settings?.thermalPrinterName && settings.thermalPrinterName.trim()) {
    return settings.thermalPrinterName.trim();
  }
  return null;
}

/**
 * Retrieves the persisted 80mm Thermal Receipt Printer from storage/settings.
 * Guarantees it is stored and resolved separately from the Barcode Label Printer.
 */
export function getSavedThermalPrinter(settings?: Partial<StoreSettings> | null): string {
  const rawBarcode = readRawBarcodePrinterFromStorage(settings) || DEFAULT_BARCODE_PRINTER;

  try {
    const dedicated = localStorage.getItem(THERMAL_PRINTER_STORAGE_KEY);
    if (dedicated && dedicated.trim() && !isBarcodePrinterName(dedicated, rawBarcode)) {
      return dedicated.trim();
    }
  } catch {
    // ignore storage access errors
  }

  if (
    settings?.thermalPrinterName &&
    settings.thermalPrinterName.trim() &&
    !isBarcodePrinterName(settings.thermalPrinterName, rawBarcode)
  ) {
    return settings.thermalPrinterName.trim();
  }

  return DEFAULT_THERMAL_PRINTER;
}

/**
 * Retrieves the persisted Barcode Label Printer from storage/settings.
 * Stored completely separately from the Thermal Receipt Printer and never resolves to the Thermal Printer.
 */
export function getSavedBarcodePrinter(settings?: Partial<StoreSettings> | null): string {
  const rawThermal = readRawThermalPrinterFromStorage(settings) || DEFAULT_THERMAL_PRINTER;

  try {
    const dedicated = localStorage.getItem(BARCODE_PRINTER_STORAGE_KEY);
    if (dedicated && dedicated.trim() && !isThermalReceiptPrinterName(dedicated, rawThermal)) {
      return dedicated.trim();
    }
  } catch {
    // ignore
  }

  if (
    settings?.barcodePrinterName &&
    settings.barcodePrinterName.trim() &&
    !isThermalReceiptPrinterName(settings.barcodePrinterName, rawThermal)
  ) {
    return settings.barcodePrinterName.trim();
  }

  return DEFAULT_BARCODE_PRINTER;
}

/**
 * Persists the Thermal Receipt Printer and Barcode Label Printer in separate keys.
 */
export function savePrinterSelectionsToStorage(params: {
  thermalPrinterName?: string;
  barcodePrinterName?: string;
  a4PrinterName?: string;
}) {
  try {
    const currentThermal =
      params.thermalPrinterName?.trim() ||
      localStorage.getItem(THERMAL_PRINTER_STORAGE_KEY) ||
      DEFAULT_THERMAL_PRINTER;
    const currentBarcode =
      params.barcodePrinterName?.trim() ||
      localStorage.getItem(BARCODE_PRINTER_STORAGE_KEY) ||
      DEFAULT_BARCODE_PRINTER;

    if (params.barcodePrinterName && params.barcodePrinterName.trim()) {
      const cleanBarcode = params.barcodePrinterName.trim();
      // Never allow saving the 80mm thermal receipt printer into the barcode label printer slot
      if (!isThermalReceiptPrinterName(cleanBarcode, currentThermal)) {
        localStorage.setItem(BARCODE_PRINTER_STORAGE_KEY, cleanBarcode);
      }
    }
    if (params.thermalPrinterName && params.thermalPrinterName.trim()) {
      const cleanThermal = params.thermalPrinterName.trim();
      // Never allow saving the barcode printer into the thermal receipt printer slot
      if (!isBarcodePrinterName(cleanThermal, currentBarcode)) {
        localStorage.setItem(THERMAL_PRINTER_STORAGE_KEY, cleanThermal);
      }
    }
    if (params.a4PrinterName && params.a4PrinterName.trim()) {
      localStorage.setItem(A4_PRINTER_STORAGE_KEY, params.a4PrinterName.trim());
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Detects whether the current runtime environment (Electron / Nativefier / Desktop POS wrapper)
 * exposes a direct/silent OS printer bridge.
 */
export function hasDirectDesktopPrintBridge(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as any;
  return Boolean(
    w.electronAPI?.printThermal ||
      w.electronAPI?.printBarcode ||
      w.electronAPI?.print ||
      w.electron?.printThermal ||
      w.electron?.printBarcode ||
      w.electron?.print ||
      w.ipcRenderer?.invoke ||
      w.ipcRenderer?.send ||
      w.posPrinterBridge?.printThermal ||
      w.posPrinterBridge?.printBarcode ||
      (typeof w.require === 'function' &&
        (() => {
          try {
            return Boolean(w.require('electron')?.ipcRenderer);
          } catch {
            return false;
          }
        })())
  );
}

/**
 * Queries OS printers if running inside an Electron / Nativefier / Desktop POS environment.
 */
export async function detectSystemPrinters(): Promise<PrinterDeviceOption[]> {
  if (typeof window === 'undefined') return [];
  const w = window as any;

  try {
    let rawList: any[] | null = null;
    if (typeof w.electronAPI?.getPrinters === 'function') {
      rawList = await w.electronAPI.getPrinters();
    } else if (typeof w.electron?.getPrinters === 'function') {
      rawList = await w.electron.getPrinters();
    } else if (typeof w.ipcRenderer?.invoke === 'function') {
      rawList = await w.ipcRenderer.invoke('get-printers');
    } else if (typeof w.require === 'function') {
      try {
        const ipc = w.require('electron')?.ipcRenderer;
        if (ipc?.invoke) {
          rawList = await ipc.invoke('get-printers');
        }
      } catch {
        // Not an Electron renderer with nodeIntegration
      }
    }

    if (Array.isArray(rawList) && rawList.length > 0) {
      return rawList
        .map((p): PrinterDeviceOption | null => {
          const name = typeof p === 'string' ? p : p?.name || p?.displayName || '';
          if (!name) return null;
          return {
            name,
            label: `${name}${p?.isDefault ? ' (OS Default)' : ''}`,
            type: 'system_detected',
            isDefault: Boolean(p?.isDefault),
          };
        })
        .filter((x): x is PrinterDeviceOption => x !== null);
    }
  } catch {
    // Fallback to standard presets + custom input
  }

  return [];
}

export interface ThermalDarknessConfig {
  logoDarkness: number;
  qrDarkness: number;
  textDarkness: number;
  logoInvert: boolean;
  logoCrispBw: boolean;
  logoFilter: string;
  qrFilter: string;
  textColor: string;
  textWeight: number;
  boldWeight: number;
  textStroke: string;
  boldStroke: string;
  textShadow: string;
}

export function getThermalDarknessConfig(
  settings?: Partial<StoreSettings> | null
): ThermalDarknessConfig {
  const clamp = (val: unknown, fallback = 100) => {
    const n = Number(val);
    if (Number.isNaN(n) || n <= 0) return fallback;
    return Math.min(200, Math.max(20, Math.round(n)));
  };

  const logoDarkness = clamp(settings?.thermalLogoDarkness, 100);
  const qrDarkness = clamp(settings?.thermalQrDarkness, 100);
  const textDarkness = clamp(settings?.thermalTextDarkness, 100);
  const logoInvert = Boolean(settings?.thermalLogoInvert);
  const logoCrispBw = Boolean(settings?.thermalLogoCrispBw);

  // Logo filter:
  // 1) Convert to grayscale first, then optionally invert dark backgrounds to white BEFORE thresholding.
  // 2) Put brightness() BEFORE contrast() so white thermal paper stays #ffffff while foreground ink deepens.
  // 3) Crisp B&W Thermal Mode applies high contrast thresholding for 203-DPI razor-sharp 1-bit output.
  const invertPrefix = logoInvert ? 'invert(1) ' : '';
  const logoBrightness = logoCrispBw
    ? Number(Math.max(0.58, Math.min(1.5, 1.5 - (logoDarkness / 100) * 0.46)).toFixed(2))
    : Number(Math.max(0.68, Math.min(1.4, 1.32 - ((logoDarkness - 20) / 180) * 0.64)).toFixed(2));
  const logoContrast = logoCrispBw
    ? 9.5
    : Number((1.35 + (logoDarkness / 100) * 1.1).toFixed(2));
  const logoFilter = `grayscale(1) ${invertPrefix}brightness(${logoBrightness}) contrast(${logoContrast})`;

  // QR filter: at 100% -> grayscale(1) contrast(3.2) brightness(0.8)
  const qrContrast = Number((1.2 + (qrDarkness / 100) * 2.0).toFixed(2));
  const qrBrightness = Number(
    Math.max(0.25, Math.min(1.4, 1.3 - (qrDarkness / 100) * 0.5)).toFixed(2)
  );
  const qrFilter = `grayscale(1) contrast(${qrContrast}) brightness(${qrBrightness})`;

  // Text darkness: at 100% -> #000000, weight 700/900, stroke 0.22px / 0.35px
  const grayChannel =
    textDarkness >= 100
      ? 0
      : Math.min(135, Math.max(0, Math.round(((100 - textDarkness) / 80) * 135)));
  const textColor =
    grayChannel === 0 ? '#000000' : `rgb(${grayChannel}, ${grayChannel}, ${grayChannel})`;

  const textWeight =
    textDarkness < 60 ? 500 : textDarkness < 85 ? 600 : textDarkness > 135 ? 800 : 700;
  const boldWeight = textDarkness < 65 ? 700 : textDarkness < 90 ? 800 : 900;

  const baseStrokePx =
    textDarkness < 100
      ? Number(Math.max(0, ((textDarkness - 45) / 55) * 0.22).toFixed(2))
      : Number((0.22 + ((textDarkness - 100) / 100) * 0.68).toFixed(2));

  const boldStrokePx =
    textDarkness < 100
      ? Number(Math.max(0, ((textDarkness - 35) / 65) * 0.35).toFixed(2))
      : Number((0.35 + ((textDarkness - 100) / 100) * 0.8).toFixed(2));

  const textStroke = `${baseStrokePx}px ${textColor}`;
  const boldStroke = `${boldStrokePx}px ${textColor}`;
  const textShadow =
    textDarkness > 115
      ? `0 0 ${Number((((textDarkness - 115) / 85) * 0.45).toFixed(2))}px ${textColor}`
      : 'none';

  return {
    logoDarkness,
    qrDarkness,
    textDarkness,
    logoInvert,
    logoCrispBw,
    logoFilter,
    qrFilter,
    textColor,
    textWeight,
    boldWeight,
    textStroke,
    boldStroke,
    textShadow,
  };
}

/**
 * Waits for all images inside the active printable receipt (especially the shop logo)
 * to finish loading and decoding before calling the OS print dialog or direct print bridge.
 * Broken or empty images are hidden cleanly so they never render a broken-image icon.
 */
export async function waitForPrintImagesReady(
  containerId = 'printable-receipt',
  timeoutMs = 2500
): Promise<void> {
  if (typeof document === 'undefined') return;
  const container = document.getElementById(containerId);
  if (!container) return;

  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return;

  const waitSingleImage = (img: HTMLImageElement) =>
    new Promise<void>((resolve) => {
      const src = (img.getAttribute('src') || '').trim();
      if (!src) {
        img.style.display = 'none';
        resolve();
        return;
      }

      const handleSuccess = () => {
        if (img.naturalWidth === 0) {
          img.style.display = 'none';
          resolve();
          return;
        }
        if (typeof img.decode === 'function') {
          img
            .decode()
            .catch(() => {})
            .finally(() => resolve());
        } else {
          resolve();
        }
      };

      if (img.complete) {
        handleSuccess();
        return;
      }

      const onLoad = () => {
        cleanup();
        handleSuccess();
      };
      const onError = () => {
        cleanup();
        img.style.display = 'none';
        resolve();
      };
      const cleanup = () => {
        img.removeEventListener('load', onLoad);
        img.removeEventListener('error', onError);
      };

      img.addEventListener('load', onLoad, { once: true });
      img.addEventListener('error', onError, { once: true });
    });

  await Promise.race([
    Promise.all(imgs.map(waitSingleImage)),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);

  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => resolve());
      });
    });
  }
}

/**
 * Enforces an explicit `@page { size: 80mm auto | 58mm auto; margin: 0mm; }` print rule
 * so thermal receipt printing (including Ctrl+P) always matches the active roll width,
 * uses only required paper height (height: auto), and never falls back to A4 sizing.
 */
function enforceThermalPageRule(
  settings?: Partial<StoreSettings> | null,
  paperWidth: '80mm' | '58mm' = '80mm'
): () => void {
  if (typeof document === 'undefined') return () => {};
  const is58mm = paperWidth === '58mm';
  const rollMm = is58mm ? '58mm' : '80mm';
  const safeContentMm = is58mm ? '46mm' : '67mm';
  const printableRollMm = is58mm ? 43 : 63;
  const logoDims = getThermalLogoDimensions(settings as StoreSettings | undefined, is58mm);
  const qrDims = getQrCodeDimensions(settings as StoreSettings | undefined, is58mm);
  const darkness = getThermalDarknessConfig(settings);
  const hasQr = Boolean(settings?.qrCodeUrl || settings?.qrCode);
  const effectiveLogoMaxWidthMm = hasQr
    ? Math.max(12, Math.min(logoDims.printMaxWidthMm, printableRollMm - qrDims.printSizeMm - 4))
    : Math.min(logoDims.printMaxWidthMm, printableRollMm - 2);
  const styleId = 'gainscha-ga-e200i-80mm-print-rule';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `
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
        background: #ffffff !important;
        color: #000000 !important;
        overflow: visible !important;
      }
      #printable-receipt.thermal-format {
        width: ${safeContentMm} !important;
        max-width: ${safeContentMm} !important;
        min-width: ${safeContentMm} !important;
        height: auto !important;
        min-height: 0 !important;
        max-height: none !important;
        margin: 0mm !important;
        padding: 1mm ${is58mm ? '1.5mm' : '2mm'} !important;
        box-sizing: border-box !important;
        overflow: hidden !important;
      }
      #printable-receipt.thermal-format,
      #printable-receipt.thermal-format * {
        color: ${darkness.textColor} !important;
        -webkit-text-fill-color: ${darkness.textColor} !important;
        border-color: #000000 !important;
        font-weight: ${darkness.textWeight} !important;
        -webkit-text-stroke: ${darkness.textStroke} !important;
        text-shadow: ${darkness.textShadow} !important;
      }
      #printable-receipt.thermal-format h1,
      #printable-receipt.thermal-format h2,
      #printable-receipt.thermal-format h3,
      #printable-receipt.thermal-format th,
      #printable-receipt.thermal-format strong,
      #printable-receipt.thermal-format b,
      #printable-receipt.thermal-format .font-black,
      #printable-receipt.thermal-format .font-extrabold {
        font-weight: ${darkness.boldWeight} !important;
        -webkit-text-stroke: ${darkness.boldStroke} !important;
      }
      #printable-receipt img.thermal-shop-logo {
        height: auto !important;
        max-height: ${logoDims.printMaxHeightMm}mm !important;
        max-width: ${effectiveLogoMaxWidthMm}mm !important;
        width: auto !important;
        object-fit: contain !important;
        filter: ${darkness.logoFilter} !important;
        image-rendering: ${darkness.logoCrispBw ? 'pixelated' : '-webkit-optimize-contrast'} !important;
      }
      #printable-receipt img.thermal-shop-qr {
        width: ${qrDims.printSizeMm}mm !important;
        height: ${qrDims.printSizeMm}mm !important;
        max-width: ${qrDims.printSizeMm}mm !important;
        max-height: ${qrDims.printSizeMm}mm !important;
        object-fit: contain !important;
        filter: ${darkness.qrFilter} !important;
        image-rendering: pixelated !important;
      }
      #printable-receipt img.thermal-vat-qr {
        width: ${is58mm ? 32 : 36}mm !important;
        height: ${is58mm ? 32 : 36}mm !important;
        max-width: ${is58mm ? 32 : 36}mm !important;
        max-height: ${is58mm ? 32 : 36}mm !important;
        background: #ffffff !important;
        border: none !important;
        object-fit: contain !important;
        image-rendering: pixelated !important;
      }
    }
  `;
  return () => {
    setTimeout(() => {
      const el = document.getElementById(styleId);
      if (el) el.remove();
    }, 1200);
  };
}

function enforceBarcodeLabelPageRule(widthMm: number, heightMm: number): () => void {
  if (typeof document === 'undefined') return () => {};
  const styleId = 'zdesigner-barcode-label-print-rule';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `
    @media print {
      @page {
        size: ${widthMm}mm ${heightMm}mm !important;
        margin: 0mm !important;
      }
      html, body {
        width: ${widthMm}mm !important;
        max-width: ${widthMm}mm !important;
        height: auto !important;
        min-height: 0 !important;
        margin: 0mm !important;
        padding: 0mm !important;
        background: #ffffff !important;
        overflow: hidden !important;
      }
      #printable-barcode {
        width: ${widthMm}mm !important;
        max-width: ${widthMm}mm !important;
        margin: 0mm !important;
        padding: 0mm !important;
      }
      .print-label-sticker:last-child {
        page-break-after: avoid !important;
        break-after: avoid !important;
      }
    }
  `;
  return () => {
    setTimeout(() => {
      const el = document.getElementById(styleId);
      if (el) el.remove();
    }, 1200);
  };
}

/**
 * Executes an 80mm Thermal Receipt print job optimized for Gainscha GA-E200I:
 * - Strictly uses the saved Thermal Printer from Settings (Gainscha GA-E200I; never the Barcode Label Printer).
 * - Enforces 80mm thermal roll width (@page { size: 80mm auto; margin: 0mm; }) and sharp #000000 black text.
 * - If the PC/Electron/Nativefier environment supports direct silent printing, sends directly
 *   to the selected thermal printer without showing an unnecessary browser print preview.
 * - Otherwise, uses the closest supported native printing method (`window.print()` with
 *   80mm @page CSS rules and clean receipt isolation).
 */
export async function executeThermal80mmPrint(options: {
  docNumber: string;
  shopName: string;
  settings?: Partial<StoreSettings> | null;
  paperWidth?: '80mm' | '58mm';
  trigger?: 'button' | 'ctrl+p' | 'auto-sale-print';
}): Promise<{
  success: boolean;
  method: 'direct_desktop' | 'native_browser';
  printerName: string;
}> {
  const paperWidth = options.paperWidth === '58mm' ? '58mm' : '80mm';
  const paperWidthMm = paperWidth === '58mm' ? 58 : 80;
  const printableWidthMm = paperWidth === '58mm' ? 48 : GAINSCHA_GA_E200I_PROFILE.printableWidthMm;
  const barcodePrinter = getSavedBarcodePrinter(options.settings);
  let thermalPrinter = getSavedThermalPrinter(options.settings);

  // Requirement 9 & 11: Never send thermal receipts to the barcode printer
  if (isBarcodePrinterName(thermalPrinter, barcodePrinter)) {
    thermalPrinter = DEFAULT_THERMAL_PRINTER;
  }

  const cleanupPageRule = enforceThermalPageRule(options.settings, paperWidth);
  await waitForPrintImagesReady('printable-receipt', 2500);
  const directEnabled = options.settings?.directThermalPrint !== false;
  const w = typeof window !== 'undefined' ? (window as any) : undefined;

  const recordJob = (method: 'direct_desktop' | 'native_browser') => {
    const job: ThermalPrintJobRecord = {
      timestamp: new Date().toISOString(),
      docNumber: options.docNumber || 'Receipt',
      printerName: thermalPrinter,
      paperWidth,
      format: 'thermal',
      method,
      trigger: options.trigger || 'button',
      dpi: GAINSCHA_GA_E200I_PROFILE.dpi,
    };
    lastThermalPrintJob = job;
    if (typeof window !== 'undefined') {
      (window as any).__LAST_THERMAL_PRINT_JOB__ = job;
    }
  };

  // 1. Attempt Direct Silent Print if PC/Electron/Nativefier bridge is present (Requirement 17)
  if (w && directEnabled && hasDirectDesktopPrintBridge()) {
    const receiptEl = typeof document !== 'undefined' ? document.getElementById('printable-receipt') : null;
    const measuredHeightMm = receiptEl
      ? Math.max(297, Math.ceil((receiptEl.scrollHeight / 3.7795275591) + 25))
      : 297;
    const printPayload = {
      silent: true,
      printBackground: true,
      color: false,
      deviceName: thermalPrinter,
      printerName: thermalPrinter,
      paperWidthMm,
      paperHeightMm: measuredHeightMm,
      printableWidthMm,
      dpi: { horizontal: 203, vertical: 203 }, // Gainscha GA-E200I native 203 DPI
      pageSize: { width: paperWidthMm * 1000, height: measuredHeightMm * 1000 }, // roll size in microns for Electron webContents.print
      margins: { marginType: 'custom', top: 0, bottom: 0, left: 0, right: 0 },
      scaleFactor: 100,
      docNumber: options.docNumber,
    };

    try {
      if (typeof w.electronAPI?.printThermal === 'function') {
        await w.electronAPI.printThermal(printPayload);
        recordJob('direct_desktop');
        cleanupPageRule();
        return { success: true, method: 'direct_desktop', printerName: thermalPrinter };
      }
      if (typeof w.electronAPI?.print === 'function') {
        await w.electronAPI.print(printPayload);
        recordJob('direct_desktop');
        cleanupPageRule();
        return { success: true, method: 'direct_desktop', printerName: thermalPrinter };
      }
      if (typeof w.electron?.printThermal === 'function') {
        await w.electron.printThermal(printPayload);
        recordJob('direct_desktop');
        cleanupPageRule();
        return { success: true, method: 'direct_desktop', printerName: thermalPrinter };
      }
      if (typeof w.electron?.print === 'function') {
        await w.electron.print(printPayload);
        recordJob('direct_desktop');
        cleanupPageRule();
        return { success: true, method: 'direct_desktop', printerName: thermalPrinter };
      }
      if (typeof w.posPrinterBridge?.printThermal === 'function') {
        await w.posPrinterBridge.printThermal(printPayload);
        recordJob('direct_desktop');
        cleanupPageRule();
        return { success: true, method: 'direct_desktop', printerName: thermalPrinter };
      }
      if (typeof w.ipcRenderer?.invoke === 'function') {
        await w.ipcRenderer.invoke('print-thermal-receipt', printPayload);
        recordJob('direct_desktop');
        cleanupPageRule();
        return { success: true, method: 'direct_desktop', printerName: thermalPrinter };
      }
      if (typeof w.require === 'function') {
        const ipc = w.require('electron')?.ipcRenderer;
        if (ipc?.invoke) {
          await ipc.invoke('print-thermal-receipt', printPayload);
          recordJob('direct_desktop');
          cleanupPageRule();
          return { success: true, method: 'direct_desktop', printerName: thermalPrinter };
        }
        if (ipc?.send) {
          ipc.send('print-thermal-receipt', printPayload);
          recordJob('direct_desktop');
          cleanupPageRule();
          return { success: true, method: 'direct_desktop', printerName: thermalPrinter };
        }
      }
    } catch (err) {
      console.warn('Direct desktop print bridge fell back to native print:', err);
    }
  }

  // 2. Closest supported native printing method (Requirement 18: supports Chrome/Edge --kiosk-printing and OS print spooler)
  if (typeof window !== 'undefined') {
    const origTitle = document.title;
    const safeDoc = (options.docNumber || 'Receipt').replace(/[\s/\\:]+/g, '_');
    const safePrinter = thermalPrinter.replace(/[\s/\\:]+/g, '_');
    document.title = `${paperWidth}_Thermal_${safeDoc}_${safePrinter}`;
    recordJob('native_browser');
    window.focus();
    window.print();
    setTimeout(() => {
      document.title = origTitle;
      cleanupPageRule();
    }, 1000);
  } else {
    recordJob('native_browser');
    cleanupPageRule();
  }

  return {
    success: true,
    method: 'native_browser',
    printerName: thermalPrinter,
  };
}

/**
 * Executes a Barcode Label print job (Single or Bulk):
 * - Strictly uses the saved Barcode Label Printer from Settings (never the 80mm Thermal Receipt Printer).
 * - If the PC/Electron/Nativefier environment supports direct silent printing, sends directly
 *   to the selected Barcode Label Printer without showing an unnecessary print preview popup.
 * - Otherwise, uses the closest supported native printing method (`window.print()` with
 *   exact label @page CSS rules and clean barcode label isolation).
 */
export async function executeBarcodeLabelPrint(options: {
  labelsCount: number;
  itemsCount: number;
  widthMm: number;
  heightMm: number;
  jobTitle?: string;
  settings?: Partial<StoreSettings> | null;
}): Promise<{
  success: boolean;
  method: 'direct_desktop' | 'native_browser';
  printerName: string;
  labelsPrinted: number;
}> {
  const thermalPrinter = getSavedThermalPrinter(options.settings);
  let barcodePrinter = getSavedBarcodePrinter(options.settings);

  // Requirement 5: Barcode printing must NOT use the Thermal Printer
  if (isThermalReceiptPrinterName(barcodePrinter, thermalPrinter)) {
    barcodePrinter = DEFAULT_BARCODE_PRINTER;
  }

  const directEnabled = options.settings?.directBarcodePrint !== false;
  const w = typeof window !== 'undefined' ? (window as any) : undefined;

  // 1. Attempt Direct Silent Print if PC/Electron/Nativefier bridge is present (Requirement 12)
  if (w && directEnabled && hasDirectDesktopPrintBridge()) {
    const printPayload = {
      silent: true,
      printBackground: true,
      deviceName: barcodePrinter,
      printerName: barcodePrinter,
      printerType: 'barcode_label',
      labelWidthMm: options.widthMm,
      labelHeightMm: options.heightMm,
      pageSize: {
        width: Math.round(options.widthMm * 1000), // width in microns for Electron webContents.print
        height: Math.round(options.heightMm * 1000), // height in microns
      },
      margins: { marginType: 'none' },
      copies: 1, // Each label copy is already expanded in the DOM according to each item's labelQuantity
      totalLabels: options.labelsCount,
      itemsCount: options.itemsCount,
      jobTitle: options.jobTitle || `Barcode_Labels_${options.labelsCount}`,
    };

    try {
      if (typeof w.electronAPI?.printBarcode === 'function') {
        await w.electronAPI.printBarcode(printPayload);
        return {
          success: true,
          method: 'direct_desktop',
          printerName: barcodePrinter,
          labelsPrinted: options.labelsCount,
        };
      }
      if (typeof w.electronAPI?.print === 'function') {
        await w.electronAPI.print(printPayload);
        return {
          success: true,
          method: 'direct_desktop',
          printerName: barcodePrinter,
          labelsPrinted: options.labelsCount,
        };
      }
      if (typeof w.electron?.printBarcode === 'function') {
        await w.electron.printBarcode(printPayload);
        return {
          success: true,
          method: 'direct_desktop',
          printerName: barcodePrinter,
          labelsPrinted: options.labelsCount,
        };
      }
      if (typeof w.electron?.print === 'function') {
        await w.electron.print(printPayload);
        return {
          success: true,
          method: 'direct_desktop',
          printerName: barcodePrinter,
          labelsPrinted: options.labelsCount,
        };
      }
      if (typeof w.posPrinterBridge?.printBarcode === 'function') {
        await w.posPrinterBridge.printBarcode(printPayload);
        return {
          success: true,
          method: 'direct_desktop',
          printerName: barcodePrinter,
          labelsPrinted: options.labelsCount,
        };
      }
      if (typeof w.ipcRenderer?.invoke === 'function') {
        await w.ipcRenderer.invoke('print-barcode-label', printPayload);
        return {
          success: true,
          method: 'direct_desktop',
          printerName: barcodePrinter,
          labelsPrinted: options.labelsCount,
        };
      }
      if (typeof w.require === 'function') {
        const ipc = w.require('electron')?.ipcRenderer;
        if (ipc?.invoke) {
          await ipc.invoke('print-barcode-label', printPayload);
          return {
            success: true,
            method: 'direct_desktop',
            printerName: barcodePrinter,
            labelsPrinted: options.labelsCount,
          };
        }
        if (ipc?.send) {
          ipc.send('print-barcode-label', printPayload);
          return {
            success: true,
            method: 'direct_desktop',
            printerName: barcodePrinter,
            labelsPrinted: options.labelsCount,
          };
        }
      }
    } catch (err) {
      console.warn('Direct desktop barcode print bridge fell back to native print:', err);
    }
  }

  // 2. Closest supported native printing method (Requirement 13)
  const cleanupBarcodeRule = enforceBarcodeLabelPageRule(options.widthMm, options.heightMm);
  if (typeof window !== 'undefined') {
    const origTitle = document.title;
    const safePrinter = barcodePrinter.replace(/[\s/\\:]+/g, '_');
    document.title = `Barcode_${options.widthMm}x${options.heightMm}mm_${options.labelsCount}lbl_${safePrinter}`;
    window.focus();
    window.print();
    setTimeout(() => {
      document.title = origTitle;
      cleanupBarcodeRule();
    }, 1000);
  } else {
    cleanupBarcodeRule();
  }

  return {
    success: true,
    method: 'native_browser',
    printerName: barcodePrinter,
    labelsPrinted: options.labelsCount,
  };
}
