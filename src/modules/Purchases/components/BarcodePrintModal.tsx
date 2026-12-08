import React, { useState, useEffect, useRef, useMemo } from 'react';
import JsBarcode from 'jsbarcode';
import {
  Barcode,
  Printer,
  X,
  Check,
  RefreshCw,
  Sliders,
  Eye,
  Settings,
  Layers,
  Sparkles,
  AlertCircle,
  Copy,
  ChevronRight,
  Plus,
  Minus,
  Maximize2,
} from 'lucide-react';
import { formatBHD } from '../../../services/storage';
import { useStorage } from '../../../hooks/useStorage';
import {
  getSavedBarcodeLabelSize,
  saveBarcodeLabelSizeToStorage,
  getSavedBarcodePrinter,
  hasDirectDesktopPrintBridge,
} from '../../../utils/thermalPrintService';

export interface BarcodePrintItem {
  productId?: string;
  name: string;
  sku?: string;
  barcode: string;
  sellingPrice: number;
  purchaseQuantity: number;
  labelQuantity: number;
  brand?: string;
  category?: string;
}

interface BarcodePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  purchaseNumber?: string;
  supplierName?: string;
  items: BarcodePrintItem[];
  onUpdateItemBarcode?: (
    index: number,
    newBarcode: string,
    newPrice?: number,
    newSku?: string
  ) => void;
}

interface LabelPreset {
  id: string;
  name: string;
  width: number; // in mm
  height: number; // in mm
  description: string;
}

export const LABEL_PRESETS: LabelPreset[] = [
  { id: '50x25', name: '50mm × 25mm', width: 50, height: 25, description: 'Default Standard Thermal Roll' },
  { id: '40x20', name: '40mm × 20mm', width: 40, height: 20, description: 'Compact Accessory / Cable' },
  { id: '60x30', name: '60mm × 30mm', width: 60, height: 30, description: 'Medium Retail Box' },
  { id: '70x40', name: '70mm × 40mm', width: 70, height: 40, description: 'Large Box / Shelf Tag' },
  { id: 'custom', name: 'Custom Size', width: 50, height: 25, description: 'User Defined Dimensions' },
];

function escapeHtmlText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * High-precision vector Barcode SVG renderer using JsBarcode (Master New Purchase Renderer)
 */
export const BarcodeSvgRenderer: React.FC<{
  value: string;
  widthMm: number;
  heightMm: number;
}> = ({ value, widthMm, heightMm }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;

    try {
      // Calculate optimal bar width and height based on mm dimensions
      const barWidth = widthMm < 45 ? 1.0 : widthMm < 60 ? 1.25 : 1.5;
      const barHeight = Math.max(16, Math.min(48, Math.round(heightMm * 1.4)));

      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        width: barWidth,
        height: barHeight,
        displayValue: false,
        margin: 0,
        background: 'transparent',
        lineColor: '#000000',
      });
    } catch (err) {
      console.warn('JsBarcode rendering error:', err);
    }
  }, [value, widthMm, heightMm]);

  if (!value) {
    return <span className="text-[10px] text-amber-600 font-mono">No Barcode</span>;
  }

  return (
    <svg
      ref={svgRef}
      className="w-auto max-w-full max-h-full object-contain mx-auto"
      style={{
        maxHeight: `${Math.max(16, heightMm * 1.3)}px`,
      }}
    />
  );
};

export interface MasterBarcodeStickerProps {
  storeHeaderName: string;
  itemName: string;
  sku?: string;
  barcode: string;
  sellingPrice: number;
  widthMm: number;
  heightMm: number;
  showStoreName?: boolean;
  showItemName?: boolean;
  showSKU?: boolean;
  showBarcodeText?: boolean;
  showPrice?: boolean;
  variant?: 'single' | 'grid';
}

/**
 * Master Reference Barcode Label Design (New Purchase Barcode Layout)
 * Used identically across:
 * - New Purchase Barcode Print Modal
 * - Barcode Generator
 * - Consignment New Item Barcode Generation
 * - All Inventory / POS / Repair barcode entry points
 */
export const MasterBarcodeSticker: React.FC<MasterBarcodeStickerProps> = ({
  storeHeaderName,
  itemName,
  sku,
  barcode,
  sellingPrice,
  widthMm,
  heightMm,
  showStoreName = true,
  showItemName = true,
  showSKU = true,
  showBarcodeText = true,
  showPrice = true,
  variant = 'single',
}) => {
  const cleanSku = (sku || '').trim();

  if (variant === 'grid') {
    return (
      <div
        className="bg-white text-black rounded-md shadow-md p-2 flex flex-col items-center justify-between border border-slate-300 select-none overflow-hidden"
        style={{
          width: `${Math.min(210, widthMm * 3.8)}px`,
          height: `${Math.min(130, heightMm * 3.8)}px`,
        }}
      >
        {showStoreName && (
          <div className="text-[9.5px] font-black tracking-wide text-black line-clamp-1">
            {storeHeaderName}
          </div>
        )}
        {showItemName && (
          <div className="text-[8px] font-semibold text-center text-slate-900 line-clamp-1 px-0.5">
            {itemName || 'Unnamed Item'}
          </div>
        )}
        {showSKU && cleanSku && (
          <div className="font-mono text-[8.5px] font-bold tracking-tight text-black line-clamp-1 px-0.5">
            SKU: {cleanSku}
          </div>
        )}
        <div className="flex-1 flex items-center justify-center w-full my-0.5 overflow-hidden">
          <BarcodeSvgRenderer
            value={barcode}
            widthMm={widthMm}
            heightMm={heightMm}
          />
        </div>
        {showBarcodeText && (
          <div className="font-mono text-[8px] font-bold tracking-wider text-slate-700">
            {barcode}
          </div>
        )}
        {showPrice && (
          <div className="text-xs font-extrabold text-black font-mono">
            BD {Number(sellingPrice || 0).toFixed(3)}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="bg-white text-black rounded-lg shadow-2xl p-2 flex flex-col items-center justify-between border border-slate-300 select-none overflow-hidden transition-all"
      style={{
        width: `${Math.min(320, widthMm * 5.5)}px`,
        height: `${Math.min(220, heightMm * 5.5)}px`,
      }}
    >
      {showStoreName && (
        <div className="text-[11.5px] font-black tracking-wide text-black line-clamp-1">
          {storeHeaderName}
        </div>
      )}
      {showItemName && (
        <div className="text-[9.5px] font-semibold text-center text-slate-900 line-clamp-1 px-1">
          {itemName || 'Unnamed Item'}
        </div>
      )}
      {showSKU && cleanSku && (
        <div className="font-mono text-[10px] font-bold tracking-tight text-black line-clamp-1 px-1">
          SKU: {cleanSku}
        </div>
      )}
      <div className="flex-1 flex items-center justify-center w-full my-1 overflow-hidden">
        <BarcodeSvgRenderer
          value={barcode}
          widthMm={widthMm}
          heightMm={heightMm}
        />
      </div>
      {showBarcodeText && (
        <div className="font-mono text-[10px] font-bold tracking-widest text-slate-700">
          {barcode}
        </div>
      )}
      {showPrice && (
        <div className="text-sm font-extrabold text-black font-mono">
          BD {Number(sellingPrice || 0).toFixed(3)}
        </div>
      )}
    </div>
  );
};

export interface PrintStickerEntry {
  name: string;
  sku?: string;
  barcode: string;
  sellingPrice: number;
}

/**
 * Master Reference Print Function (New Purchase Barcode Print Layout)
 * Uses an isolated print iframe with exact mm dimensions and zero extra blank space.
 */
export function printMasterBarcodeStickers(params: {
  stickers: PrintStickerEntry[];
  widthMm: number;
  heightMm: number;
  storeHeaderName: string;
  showStoreName: boolean;
  showItemName: boolean;
  showSKU: boolean;
  showBarcodeText: boolean;
  showPrice: boolean;
  jobTitle?: string;
  directBarcodePrint?: boolean;
  onComplete?: () => void;
}): void {
  const {
    stickers,
    widthMm: activeWidth,
    heightMm: activeHeight,
    storeHeaderName,
    showStoreName,
    showItemName,
    showSKU,
    showBarcodeText,
    showPrice,
    jobTitle,
    directBarcodePrint = true,
    onComplete,
  } = params;

  const printIframe = document.createElement('iframe');
  printIframe.style.position = 'fixed';
  printIframe.style.right = '0';
  printIframe.style.bottom = '0';
  printIframe.style.width = '0';
  printIframe.style.height = '0';
  printIframe.style.border = '0';
  document.body.appendChild(printIframe);

  const doc = printIframe.contentDocument || printIframe.contentWindow?.document;
  if (!doc) {
    if (printIframe.parentNode) {
      printIframe.parentNode.removeChild(printIframe);
    }
    throw new Error('Unable to create print document');
  }

  let stickersHtml = '';

  stickers.forEach((item) => {
    const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    try {
      JsBarcode(tempSvg, item.barcode || '00000000', {
        format: 'CODE128',
        width: activeWidth < 45 ? 1.0 : activeWidth < 60 ? 1.2 : 1.4,
        height: Math.max(16, Math.min(46, Math.round(activeHeight * 1.35))),
        displayValue: false,
        margin: 0,
        background: 'transparent',
        lineColor: '#000000',
      });
      const w = tempSvg.getAttribute('width');
      const h = tempSvg.getAttribute('height');
      if (w && h && !tempSvg.getAttribute('viewBox')) {
        tempSvg.setAttribute('viewBox', `0 0 ${parseFloat(w)} ${parseFloat(h)}`);
      }
    } catch (e) {
      console.warn(e);
    }

    const svgContent = tempSvg.outerHTML;
    const cleanSku = (item.sku || '').trim();

    stickersHtml += `
      <div class="label-page">
        <div class="label-card">
          ${
            showStoreName
              ? `<div class="store-name">${escapeHtmlText(storeHeaderName)}</div>`
              : ''
          }
          ${
            showItemName
              ? `<div class="item-name">${escapeHtmlText(item.name)}</div>`
              : ''
          }
          ${
            showSKU && cleanSku
              ? `<div class="item-sku">SKU: ${escapeHtmlText(cleanSku)}</div>`
              : ''
          }
          <div class="barcode-wrapper">
            ${svgContent}
          </div>
          ${
            showBarcodeText
              ? `<div class="barcode-digits">${escapeHtmlText(item.barcode)}</div>`
              : ''
          }
          ${
            showPrice
              ? `<div class="price-tag">BD ${Number(item.sellingPrice || 0).toFixed(3)}</div>`
              : ''
          }
        </div>
      </div>
    `;
  });

  const fullHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>${escapeHtmlText(jobTitle || `Print Labels - ${storeHeaderName}`)}</title>
      <style>
        @page {
          size: ${activeWidth}mm ${activeHeight}mm;
          margin: 0;
        }
        * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }
        body {
          background: #fff;
          color: #000;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .label-page {
          width: ${activeWidth}mm;
          height: ${activeHeight}mm;
          page-break-after: always;
          page-break-inside: avoid;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }
        .label-page:last-child {
          page-break-after: auto;
        }
        .label-card {
          width: 100%;
          height: 100%;
          padding: 1.5mm 2mm;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: space-between;
          text-align: center;
          overflow: hidden;
        }
        .store-name {
          font-size: ${activeHeight < 25 ? '8.5px' : '10px'};
          font-weight: 900;
          letter-spacing: 0.4px;
          line-height: 1.05;
          color: #000000;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 95%;
        }
        .item-name {
          font-size: ${activeHeight < 25 ? '7px' : '8.5px'};
          font-weight: 600;
          line-height: 1.1;
          color: #000000;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 95%;
          margin-top: 0.25mm;
        }
        .item-sku {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: ${activeHeight < 25 ? '7.5px' : '8.5px'};
          font-weight: 700;
          letter-spacing: 0.2px;
          line-height: 1.1;
          color: #000000;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 95%;
        }
        .barcode-wrapper {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 95%;
          margin: 0.4mm 0;
          overflow: hidden;
        }
        .barcode-wrapper svg {
          max-width: 100%;
          max-height: 100%;
          object-fit: contain;
        }
        .barcode-digits {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: ${activeHeight < 25 ? '7.5px' : '9px'};
          font-weight: 600;
          letter-spacing: 1px;
          line-height: 1;
          margin-bottom: 0.3mm;
        }
        .price-tag {
          font-size: ${activeHeight < 25 ? '10px' : '12px'};
          font-weight: 900;
          line-height: 1;
          letter-spacing: -0.2px;
        }
      </style>
    </head>
    <body>
      ${stickersHtml}
      <script>
        window.onload = function() {
          window.focus();
          window.print();
          setTimeout(function() {
            window.parent.postMessage({ type: 'PRINT_COMPLETED' }, '*');
          }, 500);
        };
      </script>
    </body>
    </html>
  `;

  // Silent Direct Desktop Print inside Electron App (routes strictly to Barcode Label Printer)
  const w = typeof window !== 'undefined' ? (window as any) : undefined;
  const barcodePrinter = getSavedBarcodePrinter();
  if (
    w &&
    directBarcodePrint !== false &&
    hasDirectDesktopPrintBridge() &&
    typeof w.electronAPI?.printBarcode === 'function'
  ) {
    const cleanDesktopHtml = fullHtml.replace(/<script>[\s\S]*?<\/script>/gi, '');
    if (printIframe.parentNode) {
      printIframe.parentNode.removeChild(printIframe);
    }
    void w.electronAPI
      .printBarcode({
        silent: true,
        printBackground: true,
        deviceName: barcodePrinter,
        printerName: barcodePrinter,
        printerType: 'barcode_label',
        labelWidthMm: activeWidth,
        labelHeightMm: activeHeight,
        pageSize: {
          width: Math.round(activeWidth * 1000),
          height: Math.round(activeHeight * 1000),
        },
        margins: { marginType: 'none' },
        htmlContent: cleanDesktopHtml,
        jobTitle: jobTitle || `Barcode_Labels_${stickers.length}`,
      })
      .finally(() => {
        onComplete?.();
      });
    return;
  }

  doc.open();
  doc.write(fullHtml);
  doc.close();

  setTimeout(() => {
    if (printIframe.parentNode) {
      printIframe.parentNode.removeChild(printIframe);
    }
    onComplete?.();
  }, 3000);
}

export const BarcodePrintModal: React.FC<BarcodePrintModalProps> = ({
  isOpen,
  onClose,
  purchaseNumber,
  supplierName,
  items: initialItems,
  onUpdateItemBarcode,
}) => {
  const { state, storage } = useStorage();

  // Automatically use Shop/Store Name saved in Settings (never hardcoded)
  const storeHeaderName =
    state.settings.shopName || state.settings.storeName || '';

  // Saved label size from settings
  const initialSavedSize = useMemo(
    () => getSavedBarcodeLabelSize(state.settings),
    [state.settings]
  );

  // Local items state with editable label quantity, SKU, barcode & prices
  const [printItems, setPrintItems] = useState<BarcodePrintItem[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialSavedSize.presetId || '50x25');
  const [customWidth, setCustomWidth] = useState<number>(initialSavedSize.widthMm || 50);
  const [customHeight, setCustomHeight] = useState<number>(initialSavedSize.heightMm || 25);

  // Label display customization (matches New Purchase barcode layout)
  const [showStoreName, setShowStoreName] = useState<boolean>(true);
  const [showItemName, setShowItemName] = useState<boolean>(true);
  const [showSKU, setShowSKU] = useState<boolean>(true);
  const [showPrice, setShowPrice] = useState<boolean>(true);
  const [showBarcodeText, setShowBarcodeText] = useState<boolean>(true);

  // Preview options
  const [previewPage, setPreviewPage] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'single' | 'sheet'>('sheet');
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [printSuccessNotice, setPrintSuccessNotice] = useState<string | null>(null);

  // Sync incoming items when modal opens, enriching SKU from existing product if not explicitly passed
  useEffect(() => {
    if (isOpen) {
      setPrintItems(
        initialItems.map((it) => {
          const matchedProd = it.productId
            ? state.products.find((p) => p.id === it.productId)
            : it.barcode
            ? state.products.find(
                (p) => p.barcode && p.barcode.trim().toLowerCase() === it.barcode.trim().toLowerCase()
              )
            : undefined;
          const resolvedSku =
            (it.sku && it.sku.trim()) ||
            matchedProd?.sku ||
            matchedProd?.code ||
            '';
          return {
            ...it,
            sku: resolvedSku,
            // Default: Label Quantity equals the purchased quantity
            labelQuantity:
              it.labelQuantity !== undefined
                ? it.labelQuantity
                : Math.max(1, it.purchaseQuantity || 1),
            sellingPrice: it.sellingPrice || matchedProd?.sellingPrice || 0,
          };
        })
      );
      setPreviewPage(0);
      setPrintSuccessNotice(null);
    }
  }, [isOpen, initialItems]);

  // Current effective dimensions
  const activeWidth =
    selectedPresetId === 'custom'
      ? customWidth
      : LABEL_PRESETS.find((p) => p.id === selectedPresetId)?.width || 50;
  const activeHeight =
    selectedPresetId === 'custom'
      ? customHeight
      : LABEL_PRESETS.find((p) => p.id === selectedPresetId)?.height || 25;

  // Flattened array of stickers to be printed
  const generatedStickers = useMemo(() => {
    const list: { item: BarcodePrintItem; indexInTotal: number }[] = [];
    let count = 0;
    printItems.forEach((item) => {
      const qty = Math.max(0, item.labelQuantity || 0);
      for (let i = 0; i < qty; i++) {
        list.push({ item, indexInTotal: count + 1 });
        count++;
      }
    });
    return list;
  }, [printItems]);

  const totalLabelsCount = generatedStickers.length;

  const handleCloseModal = () => {
    setPrintItems([]);
    setPreviewPage(0);
    setPrintSuccessNotice(null);
    onClose();
  };

  if (!isOpen) return null;

  // Quantity adjustments
  const handleQuantityChange = (index: number, newQty: number) => {
    const safeQty = Math.max(0, Math.floor(newQty));
    setPrintItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, labelQuantity: safeQty } : item))
    );
  };

  const handlePriceChange = (index: number, newPrice: number) => {
    const safePrice = Math.max(0, newPrice);
    setPrintItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, sellingPrice: safePrice } : item))
    );
    const it = printItems[index];
    if (it?.productId) {
      storage.updateProduct(it.productId, { sellingPrice: safePrice });
    }
    if (onUpdateItemBarcode) {
      onUpdateItemBarcode(index, it.barcode, safePrice, it.sku);
    }
  };

  const handleSkuChange = (index: number, newSku: string) => {
    setPrintItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, sku: newSku } : item))
    );
    const it = printItems[index];
    if (it?.productId && newSku.trim()) {
      storage.updateProduct(it.productId, {
        sku: newSku.trim(),
        code: newSku.trim(),
      });
    }
    if (onUpdateItemBarcode) {
      onUpdateItemBarcode(index, it.barcode, it.sellingPrice, newSku.trim());
    }
  };

  const handleAutoGenerateSkuForRow = (index: number) => {
    const it = printItems[index];
    const prefix =
      it?.category === 'phones'
        ? 'PH'
        : it?.category === 'spare_parts'
        ? 'PRT'
        : 'SKU';
    const generated = `${prefix}-${Date.now().toString().slice(-6)}`;
    handleSkuChange(index, generated);
  };

  const handleBarcodeChange = (index: number, newBarcode: string) => {
    const clean = newBarcode.trim();
    const it = printItems[index];
    if (clean && it?.productId) {
      const siblingConflict = printItems.some(
        (other, i) =>
          i !== index &&
          other.productId !== it.productId &&
          other.barcode.trim().toLowerCase() === clean.toLowerCase()
      );
      if (siblingConflict || !storage.isBarcodeUnique(clean, it.productId)) {
        setPrintSuccessNotice('This barcode already exists. Please enter a different barcode.');
        setTimeout(() => setPrintSuccessNotice(null), 4000);
        return;
      }
      try {
        storage.updateProduct(it.productId, { barcode: clean });
      } catch (err: any) {
        setPrintSuccessNotice(err?.message || 'This barcode already exists. Please enter a different barcode.');
        setTimeout(() => setPrintSuccessNotice(null), 4000);
        return;
      }
    }
    setPrintItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, barcode: clean } : item))
    );
    if (onUpdateItemBarcode) {
      onUpdateItemBarcode(index, clean, it.sellingPrice, it.sku);
    }
  };

  const handleAutoGenerateBarcodeForRow = (index: number) => {
    const it = printItems[index];
    const savedProd = it?.productId ? state.products.find((p) => p.id === it.productId) : undefined;
    if (savedProd?.barcode?.trim()) {
      return;
    }
    const extraExcluded = printItems.map((p) => p.barcode).filter(Boolean);
    const fresh = storage.generateUniqueBarcode('200', extraExcluded);
    handleBarcodeChange(index, fresh);
  };

  const handleSetAllToPurchased = () => {
    setPrintItems((prev) =>
      prev.map((item) => ({ ...item, labelQuantity: item.purchaseQuantity }))
    );
  };

  const handleSetAllToQuantity = (qty: number) => {
    setPrintItems((prev) =>
      prev.map((item) => ({ ...item, labelQuantity: qty }))
    );
  };

  // Preset selector (synced with saved label size settings)
  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const p = LABEL_PRESETS.find((preset) => preset.id === presetId);
    if (p && presetId !== 'custom') {
      setCustomWidth(p.width);
      setCustomHeight(p.height);
      saveBarcodeLabelSizeToStorage({
        widthMm: p.width,
        heightMm: p.height,
        presetId,
      });
      storage.updateSettings({
        barcodeLabelWidthMm: p.width,
        barcodeLabelHeightMm: p.height,
        barcodeLabelPresetId: presetId,
      });
    }
  };

  // Direct, high-precision thermal printer output using the master iframe print layout
  const handlePrintLabels = () => {
    if (totalLabelsCount === 0) {
      setPrintSuccessNotice('Please select at least 1 label quantity to print.');
      return;
    }

    setIsPrinting(true);
    const savedPrinter = getSavedBarcodePrinter(state.settings);

    try {
      printMasterBarcodeStickers({
        stickers: generatedStickers.map(({ item }) => ({
          name: item.name,
          sku: item.sku,
          barcode: item.barcode,
          sellingPrice: item.sellingPrice,
        })),
        widthMm: activeWidth,
        heightMm: activeHeight,
        storeHeaderName,
        showStoreName,
        showItemName,
        showSKU,
        showBarcodeText,
        showPrice,
        jobTitle: `Print Labels - ${purchaseNumber || storeHeaderName}`,
        onComplete: () => {
          setIsPrinting(false);
        },
      });

      setPrintSuccessNotice(
        `Sent ${totalLabelsCount} labels (${activeWidth}mm × ${activeHeight}mm) to ${savedPrinter}.`
      );
    } catch (err: any) {
      console.error('Print failure:', err);
      setPrintSuccessNotice('Printing error: ' + (err.message || 'Unknown printer error'));
      setIsPrinting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-300 flex flex-col w-full max-w-[1260px] h-[92vh] max-h-[900px] overflow-hidden">
        {/* ========================================================= */}
        {/* TOP MODAL HEADER                                          */}
        {/* ========================================================= */}
        <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center shrink-0 shadow-inner">
              <Barcode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-white tracking-tight">
                  Barcode Label Generator &amp; Thermal Print
                </h2>
                {purchaseNumber && (
                  <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-blue-950 text-blue-300 border border-blue-800">
                    {purchaseNumber}
                  </span>
                )}
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800">
                  {totalLabelsCount} Labels in Print Queue
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">
                Store Header: <strong className="text-white">{storeHeaderName}</strong> • Generate crisp Code128 / EAN retail barcode labels with SKU &amp; selling prices.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success / Alert Notice Banner */}
        {printSuccessNotice && (
          <div className="px-4 py-2 text-xs font-semibold flex items-center justify-between bg-emerald-600 text-white shrink-0 animate-in fade-in">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{printSuccessNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setPrintSuccessNotice(null)}
              className="text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ========================================================= */}
        {/* SETTINGS & SIZE TOOLBAR                                   */}
        {/* ========================================================= */}
        <div className="p-3 bg-slate-100 border-b border-slate-200 shrink-0 flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Preset Buttons */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
              Label Size:
            </span>
            {LABEL_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  selectedPresetId === preset.id
                    ? 'bg-blue-600 text-white shadow-xs font-bold'
                    : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
                }`}
                title={preset.description}
              >
                {preset.name}
              </button>
            ))}
          </div>

          {/* Width x Height mm inputs */}
          <div className="flex items-center gap-2 bg-white px-2.5 py-1 rounded-xl border border-slate-200">
            <span className="text-slate-400 font-bold text-[11px]">Dimensions:</span>
            <div className="flex items-center gap-1">
              <span className="text-slate-500 font-mono text-[11px]">W:</span>
              <input
                type="number"
                min="20"
                max="120"
                value={activeWidth}
                onChange={(e) => {
                  const nextW = Math.max(10, parseInt(e.target.value) || 50);
                  setSelectedPresetId('custom');
                  setCustomWidth(nextW);
                  saveBarcodeLabelSizeToStorage({
                    widthMm: nextW,
                    heightMm: activeHeight,
                    presetId: 'custom',
                  });
                }}
                className="w-12 px-1.5 py-0.5 bg-slate-50 border border-slate-300 rounded font-mono text-center font-bold text-xs"
              />
              <span className="text-slate-400 text-[10px]">mm</span>
            </div>
            <span className="text-slate-300">✕</span>
            <div className="flex items-center gap-1">
              <span className="text-slate-500 font-mono text-[11px]">H:</span>
              <input
                type="number"
                min="15"
                max="100"
                value={activeHeight}
                onChange={(e) => {
                  const nextH = Math.max(10, parseInt(e.target.value) || 25);
                  setSelectedPresetId('custom');
                  setCustomHeight(nextH);
                  saveBarcodeLabelSizeToStorage({
                    widthMm: activeWidth,
                    heightMm: nextH,
                    presetId: 'custom',
                  });
                }}
                className="w-12 px-1.5 py-0.5 bg-slate-50 border border-slate-300 rounded font-mono text-center font-bold text-xs"
              />
              <span className="text-slate-400 text-[10px]">mm</span>
            </div>
          </div>

          {/* Label Content Toggles */}
          <div className="flex items-center gap-3 text-slate-600 font-medium flex-wrap">
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showStoreName}
                onChange={(e) => setShowStoreName(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Store Header</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showItemName}
                onChange={(e) => setShowItemName(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Item Name</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showSKU}
                onChange={(e) => setShowSKU(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>SKU</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Price</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showBarcodeText}
                onChange={(e) => setShowBarcodeText(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Digits</span>
            </label>
          </div>
        </div>

        {/* ========================================================= */}
        {/* MAIN BODY: Left Items Table (~55%) + Right Preview (~45%) */}
        {/* ========================================================= */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 bg-slate-50">
          {/* --------------------------------------------------------- */}
          {/* LEFT: Item List & Label Quantities                         */}
          {/* --------------------------------------------------------- */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-200 bg-white">
            {/* Table Quick Actions Bar */}
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs shrink-0">
              <div className="font-bold text-slate-700 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-600" />
                <span>Items for Label Printing ({printItems.length})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSetAllToPurchased}
                  className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                  title="Reset label quantity to purchased quantity"
                >
                  Reset to Qty
                </button>
                <button
                  type="button"
                  onClick={() => handleSetAllToQuantity(1)}
                  className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                  title="Set 1 label for each item"
                >
                  1 per Item
                </button>
                <button
                  type="button"
                  onClick={() => handleSetAllToQuantity(0)}
                  className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                  title="Clear all label quantities"
                >
                  Clear All
                </button>
              </div>
            </div>

            {/* Scrollable Table */}
            <div className="flex-1 overflow-y-auto min-h-0">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-100 text-slate-600 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200 z-10">
                  <tr>
                    <th className="py-2 px-2.5 w-8 text-center">#</th>
                    <th className="py-2 px-2.5 min-w-[150px]">Item Name</th>
                    <th className="py-2 px-2 w-36">SKU / Item Code</th>
                    <th className="py-2 px-2 w-40">Barcode</th>
                    <th className="py-2 px-2 text-right w-24">Selling Price</th>
                    <th className="py-2 px-2 text-center w-16">Qty</th>
                    <th className="py-2 px-2.5 text-center w-28">Label Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {printItems.map((item, idx) => {
                    const isZero = item.labelQuantity === 0;

                    return (
                      <tr
                        key={idx}
                        className={`hover:bg-blue-50/50 transition-colors ${
                          isZero ? 'opacity-60 bg-slate-50/40' : ''
                        }`}
                      >
                        {/* 1. Index */}
                        <td className="py-2.5 px-2.5 text-center text-slate-400 font-mono text-xs">
                          {idx + 1}
                        </td>

                        {/* 2. Item Name */}
                        <td className="py-2.5 px-2.5">
                          <div className="font-bold text-slate-900 line-clamp-1">{item.name}</div>
                          {item.brand && (
                            <span className="text-[10px] text-slate-400">{item.brand}</span>
                          )}
                        </td>

                        {/* 3. SKU / Item Code (editable + generate) */}
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={item.sku || ''}
                              onChange={(e) => handleSkuChange(idx, e.target.value)}
                              className="w-full font-mono text-xs px-2 py-1 bg-slate-50 border border-slate-200 rounded focus:bg-white focus:border-blue-500 focus:outline-hidden font-semibold text-slate-800"
                              placeholder="SKU / Code..."
                            />
                            <button
                              type="button"
                              onClick={() => handleAutoGenerateSkuForRow(idx)}
                              className="px-1.5 py-1 bg-slate-100 hover:bg-slate-200 text-blue-600 rounded text-[10px] font-bold shrink-0 cursor-pointer"
                              title="Generate SKU / Item Code"
                            >
                              SKU
                            </button>
                          </div>
                        </td>

                        {/* 4. Barcode (editable + Auto only when no saved barcode exists) */}
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={item.barcode}
                              onChange={(e) => handleBarcodeChange(idx, e.target.value)}
                              className="w-full font-mono text-xs px-2 py-1 bg-slate-50 border border-slate-200 rounded focus:bg-white focus:border-blue-500 focus:outline-hidden font-semibold text-slate-800"
                              placeholder="Barcode..."
                            />
                            {!(item.productId && state.products.find((p) => p.id === item.productId)?.barcode?.trim()) && (
                              <button
                                type="button"
                                onClick={() => handleAutoGenerateBarcodeForRow(idx)}
                                className="p-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded shrink-0 cursor-pointer"
                                title="Auto-generate unique barcode"
                              >
                                <Sparkles className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>

                        {/* 5. Selling Price (editable) */}
                        <td className="py-2.5 px-2 text-right">
                          <div className="flex items-center justify-end gap-1 font-mono font-bold">
                            <span className="text-[10px] text-slate-400">BD</span>
                            <input
                              type="number"
                              step="0.050"
                              min="0"
                              value={item.sellingPrice || ''}
                              onChange={(e) =>
                                handlePriceChange(idx, parseFloat(e.target.value) || 0)
                              }
                              className="w-16 px-1 py-0.5 bg-slate-50 border border-slate-200 rounded text-right text-xs font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                            />
                          </div>
                        </td>

                        {/* 6. Purchased Quantity (reference) */}
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-600">
                          {item.purchaseQuantity}
                        </td>

                        {/* 7. Label Quantity Stepper */}
                        <td className="py-2.5 px-2.5">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleQuantityChange(idx, item.labelQuantity - 1)}
                              className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs transition-colors cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min="0"
                              max="999"
                              value={item.labelQuantity}
                              onChange={(e) =>
                                handleQuantityChange(idx, parseInt(e.target.value) || 0)
                              }
                              className="w-12 px-1 py-0.5 text-center font-mono font-extrabold text-xs bg-white border border-slate-300 rounded focus:border-blue-500 focus:outline-hidden"
                            />
                            <button
                              type="button"
                              onClick={() => handleQuantityChange(idx, item.labelQuantity + 1)}
                              className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs transition-colors cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Left Footer Summary */}
            <div className="p-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-xs shrink-0 font-medium">
              <div className="text-slate-600">
                Total Products: <strong className="text-slate-900">{printItems.length}</strong>
              </div>
              <div className="text-slate-700">
                Total Labels to Generate:{' '}
                <span className="font-mono font-extrabold text-sm text-blue-700 px-2 py-0.5 bg-blue-100 rounded-lg">
                  {totalLabelsCount}
                </span>
              </div>
            </div>
          </div>

          {/* --------------------------------------------------------- */}
          {/* RIGHT: Live Visual Sticker Preview & Print Controls (~45%) */}
          {/* --------------------------------------------------------- */}
          <div className="w-full lg:w-[480px] xl:w-[520px] flex flex-col min-w-0 overflow-hidden bg-slate-900 text-white shrink-0">
            {/* Preview Toolbar */}
            <div className="p-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between text-xs shrink-0">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-blue-400" />
                <span className="font-bold text-white">Live Print Preview</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  {activeWidth}mm × {activeHeight}mm
                </span>
              </div>

              {/* View Mode Toggle */}
              <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('sheet')}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                    viewMode === 'sheet'
                      ? 'bg-blue-600 text-white font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Roll Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('single')}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                    viewMode === 'single'
                      ? 'bg-blue-600 text-white font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  1-by-1
                </button>
              </div>
            </div>

            {/* Sticker Preview Container */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center justify-start min-h-0 bg-slate-900/90 space-y-4">
              {totalLabelsCount === 0 ? (
                <div className="m-auto text-center p-6 text-slate-400">
                  <Barcode className="w-12 h-12 mx-auto mb-2 text-slate-600 opacity-50" />
                  <p className="text-sm font-semibold">No labels selected in queue.</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Increase the Label Qty on the left table to preview stickers.
                  </p>
                </div>
              ) : viewMode === 'single' ? (
                // Single 1-by-1 Carousel Preview
                <div className="m-auto flex flex-col items-center gap-3">
                  <div className="text-xs text-slate-400 flex items-center justify-between w-full max-w-[320px]">
                    <span>
                      Sticker <strong>{previewPage + 1}</strong> of{' '}
                      <strong>{totalLabelsCount}</strong>
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={previewPage === 0}
                        onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}
                        className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 rounded text-xs"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={previewPage >= totalLabelsCount - 1}
                        onClick={() =>
                          setPreviewPage((p) => Math.min(totalLabelsCount - 1, p + 1))
                        }
                        className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 rounded text-xs"
                      >
                        Next
                      </button>
                    </div>
                  </div>

                  {generatedStickers[previewPage] && (
                    <MasterBarcodeSticker
                      storeHeaderName={storeHeaderName}
                      itemName={generatedStickers[previewPage].item.name}
                      sku={generatedStickers[previewPage].item.sku}
                      barcode={generatedStickers[previewPage].item.barcode}
                      sellingPrice={generatedStickers[previewPage].item.sellingPrice}
                      widthMm={activeWidth}
                      heightMm={activeHeight}
                      showStoreName={showStoreName}
                      showItemName={showItemName}
                      showSKU={showSKU}
                      showBarcodeText={showBarcodeText}
                      showPrice={showPrice}
                      variant="single"
                    />
                  )}
                </div>
              ) : (
                // Roll / Grid View
                <div className="w-full flex flex-col items-center gap-3">
                  <div className="text-[11px] text-slate-400 w-full text-center pb-1 border-b border-slate-800">
                    Showing all {totalLabelsCount} stickers on continuous thermal roll
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full justify-items-center">
                    {generatedStickers.slice(0, 30).map(({ item, indexInTotal }) => (
                      <MasterBarcodeSticker
                        key={indexInTotal}
                        storeHeaderName={storeHeaderName}
                        itemName={item.name}
                        sku={item.sku}
                        barcode={item.barcode}
                        sellingPrice={item.sellingPrice}
                        widthMm={activeWidth}
                        heightMm={activeHeight}
                        showStoreName={showStoreName}
                        showItemName={showItemName}
                        showSKU={showSKU}
                        showBarcodeText={showBarcodeText}
                        showPrice={showPrice}
                        variant="grid"
                      />
                    ))}
                  </div>
                  {totalLabelsCount > 30 && (
                    <div className="text-xs text-slate-500 py-1">
                      + {totalLabelsCount - 30} more labels queued for print...
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Action Bar */}
            <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-400">
                Size:{' '}
                <strong className="text-white font-mono">
                  {activeWidth}×{activeHeight} mm
                </strong>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  Close
                </button>

                {/* Print Button */}
                <button
                  type="button"
                  onClick={handlePrintLabels}
                  disabled={isPrinting || totalLabelsCount === 0}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer shadow-lg hover:shadow-blue-500/25"
                >
                  <Printer className="w-4 h-4 text-white" />
                  <span>
                    {isPrinting ? 'Preparing Print...' : `Print ${totalLabelsCount} Labels`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
