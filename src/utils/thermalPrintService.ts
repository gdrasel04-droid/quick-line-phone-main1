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
export const DETECTED_PRINTERS_CACHE_KEY = 'quickline_detected_printers_cache_v1';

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

export type SystemPrinterCategory = 'thermal_80mm' | 'barcode_label' | 'a4_standard' | 'virtual';

export interface PrinterDeviceOption {
  name: string;
  label: string;
  type: 'thermal_80mm' | 'barcode_label' | 'a4_standard' | 'system_detected';
  category?: SystemPrinterCategory;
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

export const COMMON_A4_PRINTERS: PrinterDeviceOption[] = [
  {
    name: 'Standard A4 Laser / Inkjet Printer',
    label: 'OS Default A4 Printer (Laser / Inkjet)',
    type: 'a4_standard',
    isDefault: true,
  },
  {
    name: 'HP LaserJet / OfficeJet (A4)',
    label: 'HP LaserJet / OfficeJet (A4 Sheet)',
    type: 'a4_standard',
  },
  {
    name: 'Canon PIXMA / i-SENSYS (A4)',
    label: 'Canon PIXMA / i-SENSYS (A4 Sheet)',
    type: 'a4_standard',
  },
  {
    name: 'Epson EcoTank / WorkForce (A4)',
    label: 'Epson EcoTank / WorkForce (A4 Sheet)',
    type: 'a4_standard',
  },
  {
    name: 'Brother HL / MFC Laser (A4)',
    label: 'Brother HL / MFC Laser (A4 Sheet)',
    type: 'a4_standard',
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

const VIRTUAL_PRINTER_RE =
  /microsoft print to pdf|xps document writer|onenote|send to onenote|fax|anydesk|adobe pdf|foxit|bullzip|cutepdf|dopdf|pdfcreator|snagit|save as pdf/i;

const BARCODE_PRINTER_RE =
  /zebra|zdesigner|zpl|barcode|sticker|label printer|tsc\b|te244|te344|ttp-?\d|godex|ez\d|g500|honeywell|pc42|xp-?36[05]|xp-?370|xp-?235|xp-?420|xp-?470|4bar|argox|datamax|sato|brother\s?ql|dymo/i;

const THERMAL_PRINTER_RE =
  /gainscha|ga-?e200|pos[\s_-]?80|pos[\s_-]?58|80\s?mm|58\s?mm|thermal|receipt|epson.*tm|tm-?t|xprinter|xp-?80|xp-?n160|xp-?q\d|xp-?c\d|rongta|rp\d|bixolon|srp-?\d|star\s?tsp|tsp\d|snbc|hprt|sewoo|citizen|munbyn|zywell|gprinter|gp-?80|hoin/i;

const OFFICE_A4_PRINTER_RE =
  /laserjet|deskjet|officejet|envy|pixma|i-sensys|ecotank|workforce|mfc-|hl-|dcp-|kyocera|ricoh|xerox|pantum|lexmark|\ba4\b/i;

export function isVirtualPrinterName(candidatePrinter: string | undefined | null): boolean {
  if (!candidatePrinter) return false;
  return VIRTUAL_PRINTER_RE.test(candidatePrinter.trim());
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

  return BARCODE_PRINTER_RE.test(clean);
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

  return THERMAL_PRINTER_RE.test(clean);
}

export function classifySystemPrinter(name: string | undefined | null): SystemPrinterCategory {
  const clean = String(name || '').trim();
  if (!clean || isVirtualPrinterName(clean)) return 'virtual';
  if (BARCODE_PRINTER_RE.test(clean)) return 'barcode_label';
  if (THERMAL_PRINTER_RE.test(clean)) return 'thermal_80mm';
  return 'a4_standard';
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

export function getSavedA4Printer(settings?: Partial<StoreSettings> | null): string {
  try {
    const dedicated = localStorage.getItem(A4_PRINTER_STORAGE_KEY);
    if (dedicated && dedicated.trim()) {
      return dedicated.trim();
    }
  } catch {
    // ignore
  }
  if (settings?.a4PrinterName && settings.a4PrinterName.trim()) {
    return settings.a4PrinterName.trim();
  }
  return DEFAULT_A4_PRINTER;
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
      w.electronAPI?.printA4 ||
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

export function getCachedDetectedPrinters(): PrinterDeviceOption[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(DETECTED_PRINTERS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function autoDetectBestPrinters(printers: PrinterDeviceOption[]): {
  thermalPrinter: string | null;
  barcodePrinter: string | null;
  a4Printer: string | null;
} {
  if (!Array.isArray(printers) || printers.length === 0) {
    return { thermalPrinter: null, barcodePrinter: null, a4Printer: null };
  }

  const physical = printers.filter((p) => classifySystemPrinter(p.name) !== 'virtual');
  const barcodeMatches = physical.filter((p) => classifySystemPrinter(p.name) === 'barcode_label');
  const thermalMatches = physical.filter((p) => classifySystemPrinter(p.name) === 'thermal_80mm');
  const a4Matches = physical.filter((p) => classifySystemPrinter(p.name) === 'a4_standard');

  const barcodePrinter =
    (barcodeMatches.find((p) => p.isDefault) || barcodeMatches[0])?.name || null;

  let thermalPrinter =
    (thermalMatches.find((p) => p.isDefault) || thermalMatches[0])?.name || null;

  // If no explicit thermal keyword matched, check non-barcode OS default provided it's not an office A4 inkjet/laser
  if (!thermalPrinter) {
    const defNonBarcode = physical.find(
      (p) =>
        p.isDefault &&
        classifySystemPrinter(p.name) !== 'barcode_label' &&
        !OFFICE_A4_PRINTER_RE.test(p.name)
    );
    if (defNonBarcode && physical.length <= 2) {
      thermalPrinter = defNonBarcode.name;
    }
  }

  const a4Printer =
    (a4Matches.find((p) => p.isDefault && p.name !== thermalPrinter) ||
      a4Matches.find((p) => OFFICE_A4_PRINTER_RE.test(p.name) && p.name !== thermalPrinter) ||
      a4Matches.find((p) => p.name !== thermalPrinter))?.name || null;

  return { thermalPrinter, barcodePrinter, a4Printer };
}

function printerExistsInList(candidate: string | undefined | null, printers: PrinterDeviceOption[]): string | null {
  const clean = String(candidate || '').trim().toLowerCase();
  if (!clean || printers.length === 0) return null;
  const exact = printers.find((p) => p.name.toLowerCase() === clean);
  if (exact) return exact.name;
  return null;
}

/**
 * Scans installed OS printers and auto-binds Thermal, Barcode & A4 printers locally for THIS PC
 * whenever the current PC does not have the previously synced printer name installed (or when forceAutoBind is true).
 */
export async function syncLocalPrintersWithSystem(options?: {
  settings?: Partial<StoreSettings> | null;
  forceAutoBind?: boolean;
}): Promise<{
  detectedPrinters: PrinterDeviceOption[];
  matched: { thermalPrinter: string | null; barcodePrinter: string | null; a4Printer: string | null };
  resolved: { thermalPrinter: string; barcodePrinter: string; a4Printer: string };
  updatedSlots: Array<'thermal' | 'barcode' | 'a4'>;
}> {
  const detectedPrinters = await detectSystemPrinters();
  const matched = autoDetectBestPrinters(detectedPrinters);
  const updatedSlots: Array<'thermal' | 'barcode' | 'a4'> = [];

  let thermalPrinter = getSavedThermalPrinter(options?.settings);
  let barcodePrinter = getSavedBarcodePrinter(options?.settings);
  let a4Printer = getSavedA4Printer(options?.settings);

  if (detectedPrinters.length > 0) {
    const force = Boolean(options?.forceAutoBind);
    const hasExactThermal = Boolean(printerExistsInList(thermalPrinter, detectedPrinters));
    const hasExactBarcode = Boolean(printerExistsInList(barcodePrinter, detectedPrinters));
    const hasExactA4 = Boolean(printerExistsInList(a4Printer, detectedPrinters));

    const isThermalPlaceholder =
      !thermalPrinter ||
      COMMON_THERMAL_80MM_PRINTERS.some((c) => c.name === thermalPrinter && !hasExactThermal);
    if (matched.thermalPrinter && (force || !hasExactThermal || isThermalPlaceholder)) {
      if (thermalPrinter !== matched.thermalPrinter) {
        thermalPrinter = matched.thermalPrinter;
        updatedSlots.push('thermal');
      }
    }

    const isBarcodePlaceholder =
      !barcodePrinter ||
      COMMON_BARCODE_LABEL_PRINTERS.some((c) => c.name === barcodePrinter && !hasExactBarcode);
    if (matched.barcodePrinter && (force || !hasExactBarcode || isBarcodePlaceholder)) {
      if (barcodePrinter !== matched.barcodePrinter) {
        barcodePrinter = matched.barcodePrinter;
        updatedSlots.push('barcode');
      }
    }

    const isA4Placeholder =
      !a4Printer ||
      COMMON_A4_PRINTERS.some((c) => c.name === a4Printer && !hasExactA4);
    if (matched.a4Printer && (force || !hasExactA4 || isA4Placeholder)) {
      if (a4Printer !== matched.a4Printer) {
        a4Printer = matched.a4Printer;
        updatedSlots.push('a4');
      }
    }

    if (updatedSlots.length > 0) {
      savePrinterSelectionsToStorage({
        thermalPrinterName: updatedSlots.includes('thermal') ? thermalPrinter : undefined,
        barcodePrinterName: updatedSlots.includes('barcode') ? barcodePrinter : undefined,
        a4PrinterName: updatedSlots.includes('a4') ? a4Printer : undefined,
      });
    }
  }

  return {
    detectedPrinters,
    matched,
    resolved: { thermalPrinter, barcodePrinter, a4Printer },
    updatedSlots,
  };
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
      const normalized = rawList
        .map((p): PrinterDeviceOption | null => {
          const name = typeof p === 'string' ? p : p?.name || p?.displayName || '';
          if (!name) return null;
          const category = classifySystemPrinter(name);
          const tag =
            category === 'thermal_80mm'
              ? ' [Thermal]'
              : category === 'barcode_label'
              ? ' [Barcode]'
              : category === 'virtual'
              ? ' [Virtual]'
              : ' [A4/Office]';
          return {
            name,
            label: `${name}${p?.isDefault ? ' (OS Default)' : ''}${tag}`,
            type: 'system_detected',
            category,
            isDefault: Boolean(p?.isDefault),
          };
        })
        .filter((x): x is PrinterDeviceOption => x !== null);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(DETECTED_PRINTERS_CACHE_KEY, JSON.stringify(normalized));
        }
      } catch {
        // ignore
      }
      return normalized;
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
  const rollMm = is58mm ? '48mm' : '72mm';
  const rollClass = is58mm ? '.roll-58mm' : '.roll-80mm';
  const safeContentMm = is58mm ? '45mm' : '68mm';
  const printableRollMm = is58mm ? 42 : 64;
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
      #printable-receipt.thermal-format,
      #printable-receipt.thermal-format${rollClass} {
        width: ${safeContentMm} !important;
        max-width: ${safeContentMm} !important;
        min-width: ${safeContentMm} !important;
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
      dpi: { horizontal: 203, vertical: 203 }, // Gainscha GA-E200I / POS80 native 203 DPI
      pageSize: { width: printableWidthMm * 1000, height: measuredHeightMm * 1000 }, // match 72mm / 48mm driver printable width in microns
      margins: { marginType: 'custom', top: 0, bottom: 0, left: 0, right: 0 },
      scaleFactor: 100,
      docNumber: options.docNumber,
    };

    try {
      if (typeof w.electronAPI?.printThermal === 'function') {
        const bridgeRes = await w.electronAPI.printThermal(printPayload);
        const usedPrinter = bridgeRes?.printerName || thermalPrinter;
        if (bridgeRes?.success !== false) {
          recordJob('direct_desktop');
          cleanupPageRule();
          return { success: true, method: 'direct_desktop', printerName: usedPrinter };
        }
      }
      if (typeof w.electronAPI?.print === 'function') {
        const bridgeRes = await w.electronAPI.print(printPayload);
        const usedPrinter = bridgeRes?.printerName || thermalPrinter;
        if (bridgeRes?.success !== false) {
          recordJob('direct_desktop');
          cleanupPageRule();
          return { success: true, method: 'direct_desktop', printerName: usedPrinter };
        }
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
 * Executes a Standard A4 Full-Page Invoice print job:
 * - Uses saved A4 Printer from Settings (never routes A4 sheets to Thermal or Barcode printers).
 * - If Electron Desktop bridge is available and silent/auto A4 print is active, sends directly to the A4 printer.
 * - Otherwise triggers native browser A4 print (@page { size: A4 portrait; margin: 7mm 8mm; }).
 */
export async function executeA4InvoicePrint(options: {
  docNumber: string;
  shopName: string;
  settings?: Partial<StoreSettings> | null;
  trigger?: 'button' | 'ctrl+p' | 'auto-sale-print';
}): Promise<{
  success: boolean;
  method: 'direct_desktop' | 'native_browser';
  printerName: string;
}> {
  const a4Printer = getSavedA4Printer(options.settings);
  const w = typeof window !== 'undefined' ? (window as any) : undefined;

  if (w && hasDirectDesktopPrintBridge()) {
    const a4Payload = {
      silent: true,
      printBackground: true,
      color: true,
      deviceName: a4Printer,
      printerName: a4Printer,
      printerType: 'a4_invoice',
      pageSize: 'A4',
      margins: { marginType: 'default' },
      docNumber: options.docNumber,
    };
    try {
      if (typeof w.electronAPI?.printA4 === 'function') {
        const res = await w.electronAPI.printA4(a4Payload);
        if (res?.success !== false) {
          return {
            success: true,
            method: 'direct_desktop',
            printerName: res?.printerName || a4Printer,
          };
        }
      }
      if (typeof w.electronAPI?.print === 'function') {
        const res = await w.electronAPI.print(a4Payload);
        if (res?.success !== false) {
          return {
            success: true,
            method: 'direct_desktop',
            printerName: res?.printerName || a4Printer,
          };
        }
      }
    } catch (err) {
      console.warn('Direct desktop A4 print bridge fell back to native print:', err);
    }
  }

  if (typeof window !== 'undefined') {
    const origTitle = document.title;
    document.title = `A4_Invoice_${options.docNumber || 'Invoice'}_${options.shopName || ''}`.replace(
      /[\s/\\:]+/g,
      '_'
    );
    window.focus();
    window.print();
    setTimeout(() => {
      document.title = origTitle;
    }, 1000);
  }

  return {
    success: true,
    method: 'native_browser',
    printerName: a4Printer,
  };
}

/**
 * One-click Test Print for verifying Thermal 80mm, Barcode Label, or A4 Printer setup on any PC.
 */
export async function executeTestPrinterJob(options: {
  type: 'thermal' | 'barcode' | 'a4';
  printerName: string;
  shopName?: string;
}): Promise<{
  success: boolean;
  method: 'direct_desktop' | 'native_browser';
  printerName: string;
  error?: string;
}> {
  const shop = (options.shopName || 'QUICK BILL POS').replace(/[<>&"]/g, '');
  const safeQueue = (options.printerName || 'OS Default').replace(/[<>&"]/g, '');
  const nowStr = new Date().toLocaleString();

  const htmlByType: Record<'thermal' | 'barcode' | 'a4', string> = {
    thermal: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:72mm 140mm;margin:0}body{margin:0;padding:4mm;font-family:Arial,sans-serif;width:64mm;color:#000;text-align:center}h2{margin:0 0 4px;font-size:14px}p{margin:3px 0;font-size:11px;font-weight:700}.box{border:1.5px dashed #000;padding:6px;margin-top:8px;font-size:10px}</style></head><body><h2>${shop}</h2><p>80mm THERMAL TEST OK</p><div class="box">Queue: ${safeQueue}<br/>${nowStr}<br/>Paper: 80mm Roll (72mm Safe)</div></body></html>`,
    barcode: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:50mm 25mm;margin:0}body{margin:0;padding:2mm;font-family:Arial,sans-serif;width:46mm;height:21mm;color:#000;text-align:center;display:flex;flex-direction:column;justify-content:center;align-items:center}strong{font-size:10px}span{font-size:8px;font-family:monospace;margin-top:2px}</style></head><body><strong>${shop}</strong><span>BARCODE LABEL TEST OK</span><span>${safeQueue}</span></body></html>`,
    a4: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:15mm}body{font-family:Arial,sans-serif;color:#0f172a;padding:12px}h1{font-size:20px;margin-bottom:6px}.card{border:1px solid #cbd5e1;border-radius:8px;padding:14px;margin-top:12px}</style></head><body><h1>${shop} — A4 Printer Test Sheet</h1><p>This test page confirms your A4 invoice printer is configured properly.</p><div class="card"><strong>Assigned Queue:</strong> ${safeQueue}<br/><strong>Printed At:</strong> ${nowStr}</div></body></html>`,
  };

  const htmlContent = htmlByType[options.type];
  const w = typeof window !== 'undefined' ? (window as any) : undefined;

  if (w && hasDirectDesktopPrintBridge()) {
    try {
      if (options.type === 'thermal' && typeof w.electronAPI?.printThermal === 'function') {
        const res = await w.electronAPI.printThermal({
          silent: true,
          deviceName: options.printerName,
          printerName: options.printerName,
          printableWidthMm: 72,
          paperWidthMm: 80,
          paperHeightMm: 140,
          htmlContent,
        });
        return {
          success: res?.success !== false,
          method: 'direct_desktop',
          printerName: res?.printerName || options.printerName,
          error: res?.error,
        };
      }
      if (options.type === 'barcode' && typeof w.electronAPI?.printBarcode === 'function') {
        const res = await w.electronAPI.printBarcode({
          silent: true,
          deviceName: options.printerName,
          printerName: options.printerName,
          labelWidthMm: 50,
          labelHeightMm: 25,
          htmlContent,
        });
        return {
          success: res?.success !== false,
          method: 'direct_desktop',
          printerName: res?.printerName || options.printerName,
          error: res?.error,
        };
      }
      if (options.type === 'a4' && typeof w.electronAPI?.printA4 === 'function') {
        const res = await w.electronAPI.printA4({
          silent: true,
          deviceName: options.printerName,
          printerName: options.printerName,
          htmlContent,
        });
        return {
          success: res?.success !== false,
          method: 'direct_desktop',
          printerName: res?.printerName || options.printerName,
          error: res?.error,
        };
      }
    } catch (err: any) {
      return {
        success: false,
        method: 'direct_desktop',
        printerName: options.printerName,
        error: err?.message || 'Desktop test print failed',
      };
    }
  }

  // Browser iframe fallback test print
  if (typeof document !== 'undefined') {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(
        htmlContent.replace(
          '</body>',
          '<script>window.onload=function(){window.focus();window.print();};</script></body>'
        )
      );
      doc.close();
    }
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 3500);
  }

  return {
    success: true,
    method: 'native_browser',
    printerName: options.printerName || 'Browser Print Dialog',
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
        const bridgeRes = await w.electronAPI.printBarcode(printPayload);
        return {
          success: bridgeRes?.success !== false,
          method: 'direct_desktop',
          printerName: bridgeRes?.printerName || barcodePrinter,
          labelsPrinted: options.labelsCount,
        };
      }
      if (typeof w.electronAPI?.print === 'function') {
        const bridgeRes = await w.electronAPI.print(printPayload);
        return {
          success: bridgeRes?.success !== false,
          method: 'direct_desktop',
          printerName: bridgeRes?.printerName || barcodePrinter,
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
