import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import JsBarcode from 'jsbarcode';
import {
  Barcode,
  Search,
  Printer,
  Sparkles,
  Check,
  AlertCircle,
  Copy,
  Sliders,
  Eye,
  RefreshCw,
  Plus,
  Minus,
  Boxes,
  Tag,
  ShieldCheck,
  CheckCircle2,
  Package,
  Info,
  X,
  Layers,
  CheckSquare,
  Square,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Wrench,
  Hash,
} from 'lucide-react';
import { Product, ModuleId, RepairJob, ProductIMEI } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import {
  COMMON_BARCODE_LABEL_PRINTERS,
  DEFAULT_BARCODE_PRINTER,
  getSavedBarcodePrinter,
  getSavedThermalPrinter,
  getSavedBarcodeLabelSize,
  saveBarcodeLabelSizeToStorage,
  savePrinterSelectionsToStorage,
  isThermalReceiptPrinterName,
  detectSystemPrinters,
  getCachedDetectedPrinters,
  PrinterDeviceOption,
} from '../../utils/thermalPrintService';
import {
  MasterBarcodeSticker,
  printMasterBarcodeStickers,
} from '../Purchases/components/BarcodePrintModal';

interface BarcodeGeneratorViewProps {
  onNavigate?: (module: ModuleId, tab?: string) => void;
  initialProductId?: string;
  onClearInitialProduct?: () => void;
  onCloseGenerator?: () => void;
}

export interface BarcodeRecordItem extends Product {
  recordType?: 'product' | 'imei' | 'repair';
  repairTicket?: RepairJob;
  imeiPhone?: ProductIMEI;
}

interface LabelPreset {
  id: string;
  name: string;
  width: number; // in mm
  height: number; // in mm
  description: string;
}

export interface SelectedBarcodeQueueItem {
  productId: string;
  sku: string;
  barcode: string;
  sellingPrice: number;
  labelQuantity: number;
}

const LABEL_PRESETS: LabelPreset[] = [
  { id: '50x25', name: '50mm × 25mm', width: 50, height: 25, description: 'Default Standard Thermal Roll' },
  { id: '40x20', name: '40mm × 20mm', width: 40, height: 20, description: 'Compact Accessory / Cable' },
  { id: '60x30', name: '60mm × 30mm', width: 60, height: 30, description: 'Standard Retail Box' },
  { id: '70x40', name: '70mm × 40mm', width: 70, height: 40, description: 'Large Box / Shelf Tag' },
  { id: '100x50', name: '100mm × 50mm', width: 100, height: 50, description: 'Shipping / Pallet Tag' },
  { id: 'custom', name: 'Custom Size', width: 50, height: 25, description: 'User Defined Dimensions' },
];

/**
 * Generate barcode SVG markup synchronously with accurate width/height viewBox
 * and clean quiet-zone margins so text never overlaps or clips the bars.
 */
function generateBarcodeSvgData(
  text: string,
  widthMm: number,
  heightMm: number
): { innerHTML: string; viewBox: string } | null {
  if (!text || !text.trim()) return null;

  try {
    const svgElement = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const barWidth = widthMm < 45 ? 1.2 : widthMm < 65 ? 1.4 : 1.6;
    const barHeight = Math.max(24, Math.min(56, Math.round(heightMm * 1.4)));

    JsBarcode(svgElement, text.trim(), {
      format: 'CODE128',
      width: barWidth,
      height: barHeight,
      displayValue: false, // Never draw text inside the barcode graphic
      margin: 4,
      marginTop: 2,
      marginBottom: 2,
      marginLeft: 8,
      marginRight: 8,
      background: '#ffffff',
      lineColor: '#000000',
    });

    const rawW = parseFloat(svgElement.getAttribute('width') || '0') || 160;
    const rawH = parseFloat(svgElement.getAttribute('height') || '0') || barHeight + 4;
    const computedViewBox = svgElement.getAttribute('viewBox') || `0 0 ${rawW} ${rawH}`;

    return {
      innerHTML: svgElement.innerHTML,
      viewBox: computedViewBox,
    };
  } catch (err) {
    console.warn('JsBarcode synchronous generation error:', err);
    return null;
  }
}

interface BarcodeStickerLabelProps {
  storeName: string;
  showStoreHeader: boolean;
  itemName: string;
  barcode: string;
  sellingPrice: number;
  secondaryLabel?: string;
  repairTicket?: RepairJob;
  widthMm: number;
  heightMm: number;
  isPrint?: boolean;
}

/**
 * Unified Barcode Label Component used for BOTH Live Preview and Actual Printing.
 * - For an item barcode: shows readable Item Name, Barcode Number and Selling Price outside the barcode graphic.
 * - For a repair barcode: shows Repair ID and relevant customer/device information clearly outside the barcode graphic.
 * - Proper white space (quiet zone) around the barcode graphic.
 * - Barcode Number remains readable directly below the barcode graphic.
 * - Preview and actual printing share the exact same layout.
 */
const BarcodeStickerLabel: React.FC<BarcodeStickerLabelProps> = ({
  storeName,
  showStoreHeader,
  itemName,
  barcode,
  sellingPrice,
  secondaryLabel,
  repairTicket,
  widthMm,
  heightMm,
  isPrint = false,
}) => {
  const barcodeSvgData = useMemo(
    () => generateBarcodeSvgData(barcode, widthMm, heightMm),
    [barcode, widthMm, heightMm]
  );

  // Proportional dimensions in mm/pt so layout fits strictly within widthMm x heightMm
  const padY = Number(Math.max(1.1, Math.min(2.5, heightMm * 0.05)).toFixed(2));
  const padX = Number(Math.max(1.6, Math.min(3.5, widthMm * 0.038)).toFixed(2));

  // Dedicated barcode graphic box height (leaves guaranteed room for header, item/repair info, barcode digits, and bottom row)
  const hasTwoTopLines = Boolean(repairTicket) || showStoreHeader;
  const barcodeBoxHeightMm = Number(
    (heightMm * (hasTwoTopLines ? 0.36 : 0.42)).toFixed(2)
  );

  const storeFontPt = Number(Math.max(6.0, Math.min(9.0, heightMm * 0.26)).toFixed(1));
  const itemFontPt = Number(Math.max(5.2, Math.min(8.2, heightMm * 0.23)).toFixed(1));
  const digitsFontPt = Number(Math.max(5.5, Math.min(8.5, heightMm * 0.24)).toFixed(1));
  const skuFontPt = Number(Math.max(5.8, Math.min(8.2, heightMm * 0.23)).toFixed(1));
  const priceFontPt = Number(Math.max(6.5, Math.min(10.5, heightMm * 0.3)).toFixed(1));

  const repairDeviceLabel = repairTicket
    ? `${repairTicket.deviceBrand || ''} ${repairTicket.deviceModel || ''}`.trim() +
      (repairTicket.deviceImei ? ` • IMEI:${repairTicket.deviceImei.slice(-6)}` : '')
    : '';
  const repairCustomerLabel = repairTicket
    ? `${repairTicket.customerName || 'Customer'}${repairTicket.customerPhone ? ` • ${repairTicket.customerPhone}` : ''}`
    : '';

  return (
    <div
      className={isPrint ? 'print-label-sticker barcode-strict-clip' : 'preview-label-sticker barcode-strict-clip'}
      style={{
        width: `${widthMm}mm`,
        height: `${heightMm}mm`,
        minWidth: `${widthMm}mm`,
        maxWidth: `${widthMm}mm`,
        minHeight: `${heightMm}mm`,
        maxHeight: `${heightMm}mm`,
        padding: `${padY}mm ${padX}mm`,
        boxSizing: 'border-box',
        backgroundColor: '#ffffff',
        color: '#000000',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        alignItems: 'stretch',
        overflow: 'hidden',
        position: 'relative',
        userSelect: 'none',
        fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      {/* 1. TOP SECTION: Strictly OUTSIDE and ABOVE barcode graphic */}
      <div
        style={{
          flexShrink: 0,
          width: '100%',
          textAlign: 'center',
          overflow: 'hidden',
          marginBottom: '0.3mm',
        }}
      >
        {repairTicket ? (
          <>
            <div
              style={{
                fontSize: `${storeFontPt}pt`,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
                lineHeight: 1.05,
                color: '#000000',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                marginBottom: '0.15mm',
              }}
              title={`Repair ID: ${repairTicket.ticketNumber}`}
            >
              REPAIR ID: {repairTicket.ticketNumber}
            </div>
            <div
              style={{
                fontSize: `${itemFontPt}pt`,
                fontWeight: 800,
                lineHeight: 1.12,
                color: '#000000',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                width: '100%',
              }}
              title={repairDeviceLabel}
            >
              {repairDeviceLabel || itemName}
            </div>
          </>
        ) : (
          <>
            {showStoreHeader && (
              <div
                style={{
                  fontSize: `${storeFontPt}pt`,
                  fontWeight: 900,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  lineHeight: 1.05,
                  color: '#000000',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  marginBottom: '0.15mm',
                }}
              >
                {storeName}
              </div>
            )}
            <div
              style={{
                fontSize: `${itemFontPt}pt`,
                fontWeight: 600,
                lineHeight: 1.12,
                color: '#000000',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                width: '100%',
              }}
              title={itemName}
            >
              {itemName || 'Unnamed Item'}
            </div>
          </>
        )}
      </div>

      {/* 2. MIDDLE SECTION: Barcode Graphic ONLY with guaranteed quiet-zone white space around it */}
      <div
        style={{
          flexShrink: 0,
          width: '100%',
          height: `${barcodeBoxHeightMm}mm`,
          minHeight: `${barcodeBoxHeightMm}mm`,
          maxHeight: `${barcodeBoxHeightMm}mm`,
          backgroundColor: '#ffffff',
          padding: `${Number(Math.max(0.4, heightMm * 0.02).toFixed(2))}mm ${Number(Math.max(1.2, widthMm * 0.03).toFixed(2))}mm`,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {barcodeSvgData ? (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            shapeRendering="crispEdges"
            viewBox={barcodeSvgData.viewBox}
            preserveAspectRatio="xMidYMid meet"
            dangerouslySetInnerHTML={{ __html: barcodeSvgData.innerHTML }}
            style={{
              width: '100%',
              height: '100%',
              maxWidth: '100%',
              maxHeight: '100%',
              display: 'block',
              margin: '0 auto',
            }}
          />
        ) : (
          <div
            style={{
              fontSize: `${digitsFontPt}pt`,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              color: '#b45309',
              textAlign: 'center',
            }}
          >
            {barcode ? '[Invalid Barcode]' : '[No Barcode]'}
          </div>
        )}
      </div>

      {/* 3. BARCODE NUMBER SECTION: Readable digits strictly BELOW the barcode graphic */}
      <div
        style={{
          flexShrink: 0,
          width: '100%',
          textAlign: 'center',
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
          fontSize: `${digitsFontPt}pt`,
          fontWeight: 700,
          letterSpacing: '0.06em',
          lineHeight: 1.08,
          color: '#000000',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          marginTop: '0.15mm',
          marginBottom: '0.15mm',
        }}
      >
        {barcode || '—'}
      </div>

      {/* 4. BOTTOM SECTION: Selling Price & Customer/SKU Info — Strictly OUTSIDE barcode graphic */}
      <div
        style={{
          flexShrink: 0,
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: repairTicket || secondaryLabel ? 'space-between' : 'center',
          borderTop: '0.2mm solid #000000',
          paddingTop: '0.3mm',
          gap: '1mm',
          overflow: 'hidden',
        }}
      >
        {repairTicket ? (
          <div
            style={{
              fontSize: `${skuFontPt}pt`,
              fontWeight: 700,
              lineHeight: 1.05,
              color: '#000000',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '62%',
            }}
            title={repairCustomerLabel}
          >
            {repairCustomerLabel}
          </div>
        ) : secondaryLabel ? (
          <div
            style={{
              fontSize: `${skuFontPt}pt`,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              fontWeight: 700,
              lineHeight: 1.05,
              color: '#000000',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '55%',
            }}
          >
            {secondaryLabel}
          </div>
        ) : null}
        <div
          style={{
            fontSize: `${priceFontPt}pt`,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            fontWeight: 900,
            lineHeight: 1.05,
            color: '#000000',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {formatBHD(sellingPrice)}
        </div>
      </div>
    </div>
  );
};

export const BarcodeGeneratorView: React.FC<BarcodeGeneratorViewProps> = ({
  onNavigate,
  initialProductId,
  onClearInitialProduct,
  onCloseGenerator,
}) => {
  const { state, storage } = useStorage();

  // Mode: 'single' or 'bulk' (both share selectedQueue so switching never loses work)
  const [generatorMode, setGeneratorMode] = useState<'single' | 'bulk'>('single');

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilterMode, setSearchFilterMode] = useState<'all' | 'name' | 'code' | 'barcode'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Multi-item selection queue (supports 1 item in Single mode or N items in Bulk mode)
  const [selectedQueue, setSelectedQueue] = useState<SelectedBarcodeQueueItem[]>([]);
  const [activeProductId, setActiveProductId] = useState<string | null>(null);

  // Label sizing state (Requirement 11 & D: Uses saved barcode label size, Default 50mm x 25mm, with custom width/height support)
  const initialSavedLabelSize = useMemo(
    () => getSavedBarcodeLabelSize(state.settings),
    []
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialSavedLabelSize.presetId);
  const [labelWidthMm, setLabelWidthMm] = useState<number>(initialSavedLabelSize.widthMm);
  const [labelHeightMm, setLabelHeightMm] = useState<number>(initialSavedLabelSize.heightMm);

  // Display options (matches New Purchase Barcode layout: Store Header, Item Name, SKU, Barcode Digits, Price)
  const [showStoreHeader, setShowStoreHeader] = useState(true);
  const [showItemName, setShowItemName] = useState(true);
  const [showSKU, setShowSKU] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showBarcodeText, setShowBarcodeText] = useState(true);
  const [previewMode, setPreviewMode] = useState<'single' | 'roll'>('single');
  const [previewLabelIndex, setPreviewLabelIndex] = useState<number>(0);

  // Feedback banners
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hasInitializedSelectionRef = useRef(false);

  // Build unified list of selectable barcode records (Inventory Products + Consignment Stock + Repair Tickets + IMEI records)
  const allBarcodeRecords = useMemo<BarcodeRecordItem[]>(() => {
    const productRecords: BarcodeRecordItem[] = state.products.map((p) => {
      const consignmentRemaining = (state.consignment_stocks || [])
        .filter((cs) => cs.productId === p.id)
        .reduce((sum, cs) => sum + Math.max(0, cs.remainingQuantity || 0), 0);
      const effectiveStock = (p.stock ?? p.quantity ?? 0) + consignmentRemaining;
      return {
        ...p,
        stock: effectiveStock,
        quantity: effectiveStock,
        recordType: 'product',
      };
    });

    const imeiRecords: BarcodeRecordItem[] = (state.product_imei || [])
      .filter((ph) => !state.products.some((p) => p.id === ph.id))
      .map((ph) => ({
        id: ph.id,
        recordType: 'imei' as const,
        imeiPhone: ph,
        sku: ph.imei1,
        code: ph.imei1,
        barcode: ph.barcode || ph.imei1,
        name: ph.productName || `${ph.brand} ${ph.model} (${ph.storage} ${ph.color})`,
        category: 'phones',
        brand: ph.brand,
        model: ph.model,
        costPrice: ph.purchasePrice ?? ph.purchaseCost ?? 0,
        purchasePrice: ph.purchasePrice ?? ph.purchaseCost ?? 0,
        sellingPrice: ph.sellingPrice || 0,
        stock: ph.status === 'in_stock' ? 1 : 0,
        quantity: ph.status === 'in_stock' ? 1 : 0,
        reorderLevel: 1,
        minimumStock: 1,
        unit: 'unit',
        hasImei: true,
        warranty: ph.warranty || ph.warrantyPeriod,
        supplier: ph.supplier || ph.supplierName,
      }));

    const repairRecords: BarcodeRecordItem[] = (state.repairs || []).map((r) => {
      const repairTotal =
        r.finalCost ?? ((r.partsCost || 0) + (r.laborCost ?? r.estimatedCost ?? 0));
      return {
        id: r.id,
        recordType: 'repair' as const,
        repairTicket: r,
        sku: r.ticketNumber,
        code: r.ticketNumber,
        barcode: r.barcode || r.ticketNumber,
        name: `${r.ticketNumber} • ${r.deviceBrand} ${r.deviceModel}`,
        category: 'services',
        brand: r.deviceBrand,
        model: r.deviceModel,
        costPrice: r.partsCost || 0,
        purchasePrice: r.partsCost || 0,
        sellingPrice: repairTotal,
        stock: 1,
        quantity: 1,
        reorderLevel: 0,
        minimumStock: 0,
        unit: 'ticket',
        hasImei: Boolean(r.deviceImei),
        location: `${r.customerName}${r.customerPhone ? ` (${r.customerPhone})` : ''}`,
      };
    });

    return [...productRecords, ...repairRecords, ...imeiRecords];
  }, [state.products, state.consignment_stocks, state.product_imei, state.repairs]);

  // Helper to create a queue entry from an existing record (Default Label Quantity = 1)
  const createQueueItemFromProduct = (product: BarcodeRecordItem): SelectedBarcodeQueueItem => ({
    productId: product.id,
    sku:
      product.sku ||
      product.code ||
      (product.recordType === 'repair' && product.repairTicket
        ? product.repairTicket.ticketNumber
        : ''),
    barcode:
      product.barcode ||
      (product.recordType === 'repair' && product.repairTicket
        ? product.repairTicket.ticketNumber
        : product.code || product.sku || ''),
    sellingPrice: product.sellingPrice || 0,
    labelQuantity: 1, // Requirement 4: Default Label Quantity is 1
  });

  useEffect(() => {
    if (initialProductId && allBarcodeRecords.length > 0 && !hasInitializedSelectionRef.current) {
      const cleanInit = initialProductId.trim().toLowerCase();
      // First look for exact ID match in products, repairs, or imei records
      let found = allBarcodeRecords.find((r) => r.id === initialProductId);
      // Or if initialProductId is an IMEI record whose linked productId exists, or matches by barcode / ticketNumber
      if (!found) {
        found = allBarcodeRecords.find(
          (r) =>
            (r.barcode && r.barcode.trim().toLowerCase() === cleanInit) ||
            (r.sku && r.sku.trim().toLowerCase() === cleanInit) ||
            (r.repairTicket && r.repairTicket.ticketNumber.toLowerCase() === cleanInit)
        );
      }
      if (found) {
        const entry = createQueueItemFromProduct(found);
        setSelectedQueue([entry]);
        setActiveProductId(found.id);
        setGeneratorMode('single');
        setPreviewMode('single');
        hasInitializedSelectionRef.current = true;
        onClearInitialProduct?.();
      }
    }
  }, [initialProductId, allBarcodeRecords]);

  // Map selectedQueue with live BarcodeRecordItem objects
  const detailedSelectedItems = useMemo(() => {
    return selectedQueue
      .map((entry) => {
        const product = allBarcodeRecords.find((p) => p.id === entry.productId);
        if (!product) return null;
        return {
          ...entry,
          product,
        };
      })
      .filter((x): x is SelectedBarcodeQueueItem & { product: BarcodeRecordItem } => x !== null);
  }, [selectedQueue, allBarcodeRecords]);

  // Currently focused item for single-item editor
  const activeEntry = useMemo(() => {
    if (detailedSelectedItems.length === 0) return null;
    if (activeProductId) {
      const match = detailedSelectedItems.find((it) => it.productId === activeProductId);
      if (match) return match;
    }
    return detailedSelectedItems[0];
  }, [detailedSelectedItems, activeProductId]);

  const selectedProduct = activeEntry?.product || null;
  const currentSku = activeEntry?.sku ?? (selectedProduct?.sku || selectedProduct?.code || '');
  const currentBarcode = activeEntry?.barcode ?? '';
  const customPrice = activeEntry?.sellingPrice ?? 0;
  const labelQuantity = activeEntry?.labelQuantity ?? 1;

  // Select a single product/record (replaces selection in Single mode, or toggles/focuses in Bulk mode)
  const handleSelectSingleProduct = (product: BarcodeRecordItem) => {
    hasInitializedSelectionRef.current = true;
    const existingInQueue = selectedQueue.find((item) => item.productId === product.id);
    if (generatorMode === 'single') {
      const entry = existingInQueue || createQueueItemFromProduct(product);
      setSelectedQueue([entry]);
      setActiveProductId(product.id);
    } else {
      if (existingInQueue) {
        setActiveProductId(product.id);
      } else {
        const entry = createQueueItemFromProduct(product);
        setSelectedQueue((prev) => [...prev, entry]);
        setActiveProductId(product.id);
      }
    }
    setPreviewLabelIndex(0);
    setSaveSuccessNotice(null);
    setErrorMessage(null);
  };

  // Toggle an item in multi-select (Bulk selection)
  const handleToggleBulkProduct = (product: BarcodeRecordItem) => {
    hasInitializedSelectionRef.current = true;
    const exists = selectedQueue.some((item) => item.productId === product.id);
    if (exists) {
      const next = selectedQueue.filter((item) => item.productId !== product.id);
      setSelectedQueue(next);
      if (activeProductId === product.id) {
        setActiveProductId(next[0]?.productId || null);
      }
    } else {
      const newEntry = createQueueItemFromProduct(product);
      const next = [...selectedQueue, newEntry];
      setSelectedQueue(next);
      setActiveProductId(product.id);
      if (next.length > 1 && generatorMode !== 'bulk') {
        setGeneratorMode('bulk');
        setPreviewMode('roll');
      }
    }
    setPreviewLabelIndex(0);
    setSaveSuccessNotice(null);
    setErrorMessage(null);
  };

  // Update a specific item in the queue
  const updateQueueItem = (
    productId: string,
    updates: Partial<Omit<SelectedBarcodeQueueItem, 'productId'>>
  ) => {
    setSelectedQueue((prev) =>
      prev.map((item) => (item.productId === productId ? { ...item, ...updates } : item))
    );
    setSaveSuccessNotice(null);
    setErrorMessage(null);
  };

  // Remove a single item from selection (does NOT delete from inventory)
  const handleRemoveFromQueue = (productId: string) => {
    hasInitializedSelectionRef.current = true;
    const next = selectedQueue.filter((item) => item.productId !== productId);
    setSelectedQueue(next);
    if (activeProductId === productId) {
      setActiveProductId(next[0]?.productId || null);
    }
    setPreviewLabelIndex(0);
    setSaveSuccessNotice(null);
    setErrorMessage(null);
  };

  // Clear all selected items (does NOT delete from inventory)
  const handleClearSelectedItems = () => {
    hasInitializedSelectionRef.current = true;
    setSelectedQueue([]);
    setActiveProductId(null);
    setSearchQuery('');
    setPreviewLabelIndex(0);
    setSaveSuccessNotice(null);
    setErrorMessage(null);
    onClearInitialProduct?.();
  };

  // Close Barcode Generator with X / Close (Requirement 2, 4, 5, 6, 11: clears temporary selected items & closes session)
  const handleCloseBarcodeGenerator = () => {
    handleClearSelectedItems();
    if (onCloseGenerator) {
      onCloseGenerator();
    }
  };

  // Search filtering by Name, SKU/Code/Ticket#, or Barcode across Inventory Items and Repair Tickets
  const filteredProducts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    // Base records: all inventory products + repair tickets (plus IMEI records when searched or selected)
    return allBarcodeRecords.filter((p) => {
      // Hide duplicate IMEI wrapper rows from default list unless searching or explicitly selected
      if (p.recordType === 'imei' && !q && !selectedQueue.some((it) => it.productId === p.id)) {
        return false;
      }

      if (categoryFilter === 'repairs') {
        if (p.recordType !== 'repair') return false;
      } else if (categoryFilter !== 'all') {
        if (p.recordType === 'repair') return false;
        if (p.category !== categoryFilter) return false;
      }

      if (!q) return true;

      const pName = (p.name || '').toLowerCase();
      const pSku = (p.sku || p.code || '').toLowerCase();
      const pBarcode = (p.barcode || '').toLowerCase();
      const pBrand = (p.brand || '').toLowerCase();
      const pModel = (p.model || '').toLowerCase();
      const customerName = (p.repairTicket?.customerName || '').toLowerCase();
      const customerPhone = (p.repairTicket?.customerPhone || '').toLowerCase();
      const deviceImei = (p.repairTicket?.deviceImei || '').toLowerCase();

      const linkedImeiMatch =
        p.recordType === 'product' &&
        (state.product_imei || []).some(
          (ph) =>
            (ph.productId === p.id ||
              (ph.productName && ph.productName.toLowerCase() === pName) ||
              (ph.model && pName.includes(ph.model.toLowerCase()))) &&
            (ph.imei1.toLowerCase().includes(q) ||
              (ph.imei2 && ph.imei2.toLowerCase().includes(q)) ||
              (ph.serialNumber && ph.serialNumber.toLowerCase().includes(q)) ||
              (ph.barcode && ph.barcode.toLowerCase().includes(q)) ||
              (ph.model && ph.model.toLowerCase().includes(q)))
        );

      if (searchFilterMode === 'name') {
        return (
          pName.includes(q) ||
          pBrand.includes(q) ||
          pModel.includes(q) ||
          customerName.includes(q) ||
          linkedImeiMatch
        );
      }
      if (searchFilterMode === 'code') {
        return pSku.includes(q) || customerPhone.includes(q) || deviceImei.includes(q);
      }
      if (searchFilterMode === 'barcode') {
        return pBarcode.includes(q) || pSku.includes(q) || deviceImei.includes(q) || linkedImeiMatch;
      }

      return (
        pName.includes(q) ||
        pSku.includes(q) ||
        pBarcode.includes(q) ||
        pBrand.includes(q) ||
        pModel.includes(q) ||
        customerName.includes(q) ||
        customerPhone.includes(q) ||
        deviceImei.includes(q) ||
        linkedImeiMatch
      );
    });
  }, [allBarcodeRecords, state.product_imei, searchQuery, searchFilterMode, categoryFilter, selectedQueue]);

  // Select all filtered items at once for Bulk Barcode Generation
  const handleSelectAllFiltered = () => {
    hasInitializedSelectionRef.current = true;
    const existingMap = new Map<string, SelectedBarcodeQueueItem>(
      selectedQueue.map((it) => [it.productId, it])
    );
    const nextQueue: SelectedBarcodeQueueItem[] = [...selectedQueue];

    filteredProducts.forEach((prod) => {
      if (!existingMap.has(prod.id)) {
        nextQueue.push(createQueueItemFromProduct(prod));
      }
    });

    setSelectedQueue(nextQueue);
    if (!activeProductId && nextQueue.length > 0) {
      setActiveProductId(nextQueue[0].productId);
    }
    if (nextQueue.length > 1) {
      setGeneratorMode('bulk');
      setPreviewMode('roll');
    }
    setSaveSuccessNotice(null);
    setErrorMessage(null);
  };

  // Requirement 6 & 7: Prevent duplicate barcode numbers across queue, products, accessories, IMEI records, and repair tickets
  const getDuplicateConflictForItem = (productId: string, barcodeValue: string): string | null => {
    if (!barcodeValue || !barcodeValue.trim()) return null;
    const clean = barcodeValue.trim().toLowerCase();

    const targetRecord = allBarcodeRecords.find((r) => r.id === productId);
    const linkedParentProductId = targetRecord?.imeiPhone?.productId;

    // 1. Check against other items currently selected in the queue
    const queueConflict = detailedSelectedItems.find(
      (it) => it.productId !== productId && it.barcode.trim().toLowerCase() === clean
    );
    if (queueConflict) {
      return 'This barcode already exists. Please enter a different barcode.';
    }

    // 2. Check against all other items in shop via centralized storage uniqueness check
    const excludeIds = [productId, linkedParentProductId || ''].filter(Boolean);
    if (!storage.isBarcodeUnique(barcodeValue.trim(), excludeIds, targetRecord?.shopId)) {
      return 'This barcode already exists. Please enter a different barcode.';
    }

    return null;
  };

  const duplicateConflictsMap = useMemo(() => {
    const map: Record<string, string> = {};
    detailedSelectedItems.forEach((item) => {
      const conflict = getDuplicateConflictForItem(item.productId, item.barcode);
      if (conflict) {
        map[item.productId] = conflict;
      }
    });
    return map;
  }, [detailedSelectedItems, state.products, state.repairs, allBarcodeRecords]);

  const hasAnyDuplicateConflict = Object.keys(duplicateConflictsMap).length > 0;
  const activeDuplicateConflict = activeEntry ? duplicateConflictsMap[activeEntry.productId] || null : null;

  // Generate a unique barcode that does not collide with database OR any item in current queue
  const generateBatchSafeUniqueBarcode = (excludeProductIds: Set<string>, usedInBatch: Set<string>): string => {
    for (let attempt = 0; attempt < 1000; attempt++) {
      const candidate = storage.generateUniqueBarcode();
      const clean = candidate.trim().toLowerCase();
      if (usedInBatch.has(clean)) continue;
      const dbCollision = state.products.some(
        (p) => !excludeProductIds.has(p.id) && p.barcode && p.barcode.trim().toLowerCase() === clean
      );
      const repairCollision = (state.repairs || []).some(
        (r) =>
          !excludeProductIds.has(r.id) &&
          ((r.barcode && r.barcode.trim().toLowerCase() === clean) ||
            r.ticketNumber.trim().toLowerCase() === clean)
      );
      if (!dbCollision && !repairCollision) {
        usedInBatch.add(clean);
        return candidate;
      }
    }
    const fallback = storage.generateUniqueBarcode();
    usedInBatch.add(fallback.toLowerCase());
    return fallback;
  };

  // Auto-generate barcode only for items that do not have a saved barcode yet
  const handleAutoGenerateForItem = (productId: string) => {
    const savedProd = allBarcodeRecords.find((p) => p.id === productId);
    if (savedProd?.barcode?.trim()) {
      return;
    }
    const usedInBatch = new Set<string>(
      selectedQueue
        .filter((it) => it.productId !== productId && it.barcode.trim())
        .map((it) => it.barcode.trim().toLowerCase())
    );
    const currentItem = selectedQueue.find((it) => it.productId === productId);
    if (currentItem?.barcode?.trim()) {
      usedInBatch.add(currentItem.barcode.trim().toLowerCase());
    }
    const newBarcode = generateBatchSafeUniqueBarcode(new Set([productId]), usedInBatch);
    updateQueueItem(productId, { barcode: newBarcode });
  };

  // Auto-generate SKU / Item Code for a single item (same option as New Purchase)
  const handleAutoGenerateSkuForItem = (productId: string) => {
    const prod = allBarcodeRecords.find((p) => p.id === productId);
    const prefix =
      prod?.category === 'phones'
        ? 'PH'
        : prod?.category === 'spare_parts'
        ? 'PRT'
        : prod?.category === 'accessories'
        ? 'ACC'
        : 'SKU';
    const newSku = `${prefix}-${Date.now().toString().slice(-6)}`;
    updateQueueItem(productId, { sku: newSku });
  };

  // Bulk Auto-Generate barcodes for selected items (either missing only, or all selected)
  const handleBulkAutoGenerateBarcodes = (onlyMissing: boolean) => {
    if (selectedQueue.length === 0) return;

    const usedInBatch = new Set<string>();
    selectedQueue.forEach((it) => {
      if (onlyMissing && it.barcode.trim()) {
        usedInBatch.add(it.barcode.trim().toLowerCase());
      }
    });

    const excludeIds = new Set<string>(selectedQueue.map((it) => String(it.productId || '')));
    let generatedCount = 0;

    const updatedQueue = selectedQueue.map((item) => {
      if (onlyMissing && item.barcode.trim() && !duplicateConflictsMap[item.productId]) {
        return item;
      }
      const freshBarcode = generateBatchSafeUniqueBarcode(excludeIds, usedInBatch);
      generatedCount++;
      return {
        ...item,
        barcode: freshBarcode,
      };
    });

    setSelectedQueue(updatedQueue);
    setSaveSuccessNotice(
      generatedCount > 0
        ? `Generated ${generatedCount} unique retail barcode${generatedCount === 1 ? '' : 's'}!`
        : 'All selected items already have valid unique barcodes.'
    );
    setErrorMessage(null);
  };

  // Revert an item's barcode to its saved catalog barcode
  const handleRevertItemBarcode = (productId: string) => {
    const prod = allBarcodeRecords.find((p) => p.id === productId);
    if (!prod) return;
    updateQueueItem(productId, {
      sku: prod.sku || prod.code || '',
      barcode: prod.barcode || prod.code || prod.sku || '',
      sellingPrice: prod.sellingPrice || 0,
    });
  };

  // Set label quantity for all selected items in bulk
  const handleSetAllLabelQuantities = (mode: 'one' | 'stock') => {
    setSelectedQueue((prev) =>
      prev.map((item) => {
        if (mode === 'one') {
          return { ...item, labelQuantity: 1 };
        }
        const prod = allBarcodeRecords.find((p) => p.id === item.productId);
        const stockQty = Math.max(1, prod?.stock ?? prod?.quantity ?? 1);
        return { ...item, labelQuantity: stockQty };
      })
    );
  };

  // Preset sizing change (Requirement 11 & D: Persists selected barcode label size)
  const handlePresetChange = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = LABEL_PRESETS.find((p) => p.id === presetId);
    if (preset && presetId !== 'custom') {
      setLabelWidthMm(preset.width);
      setLabelHeightMm(preset.height);
      saveBarcodeLabelSizeToStorage({
        widthMm: preset.width,
        heightMm: preset.height,
        presetId,
      });
      storage.updateSettings({
        barcodeLabelWidthMm: preset.width,
        barcodeLabelHeightMm: preset.height,
        barcodeLabelPresetId: presetId,
      });
    } else {
      saveBarcodeLabelSizeToStorage({
        widthMm: labelWidthMm,
        heightMm: labelHeightMm,
        presetId,
      });
      storage.updateSettings({
        barcodeLabelWidthMm: labelWidthMm,
        barcodeLabelHeightMm: labelHeightMm,
        barcodeLabelPresetId: presetId,
      });
    }
  };

  // Helper to persist barcode, SKU & price to the underlying existing record (Product, IMEI Phone, or Repair Ticket)
  const persistBarcodeForItem = (item: SelectedBarcodeQueueItem & { product: BarcodeRecordItem }) => {
    const trimmedBarcode = item.barcode.trim();
    const trimmedSku = (item.sku || '').trim();
    if (!trimmedBarcode) return false;

    if (item.product.recordType === 'repair') {
      storage.updateRepairTicket(item.productId, {
        barcode: trimmedBarcode,
      });
      return true;
    }

    if (item.product.recordType === 'imei') {
      storage.updateIMEIPhone(item.productId, {
        barcode: trimmedBarcode,
        sellingPrice: item.sellingPrice > 0 ? item.sellingPrice : item.product.sellingPrice,
      });
      return true;
    }

    storage.updateProduct(item.productId, {
      barcode: trimmedBarcode,
      ...(trimmedSku ? { sku: trimmedSku, code: trimmedSku } : {}),
      sellingPrice: item.sellingPrice > 0 ? item.sellingPrice : item.product.sellingPrice,
    });
    return true;
  };

  // Save barcodes to existing Inventory items / Repair tickets (Never create duplicate records)
  const handleSaveBarcodesToInventory = () => {
    if (detailedSelectedItems.length === 0) return;

    if (hasAnyDuplicateConflict) {
      setErrorMessage('This barcode already exists. Please enter a different barcode.');
      return;
    }

    let savedCount = 0;
    try {
      detailedSelectedItems.forEach((item) => {
        if (persistBarcodeForItem(item)) {
          savedCount++;
        }
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'This barcode already exists. Please enter a different barcode.'
      );
      return;
    }

    setSaveSuccessNotice(
      savedCount === 1
        ? `Barcode "${detailedSelectedItems[0].barcode.trim()}" linked to ${detailedSelectedItems[0].product.name}!`
        : `Saved & linked barcodes for ${savedCount} existing records!`
    );
    setErrorMessage(null);

    setTimeout(() => {
      setSaveSuccessNotice(null);
    }, 4000);
  };

  // Copy barcode to clipboard
  const handleCopyBarcode = (barcodeText: string) => {
    if (!barcodeText) return;
    navigator.clipboard.writeText(barcodeText);
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 2000);
  };

  // Requirement 13: Expand multiple selected items into individual labels according to each item's Label Quantity
  const generatedLabels = useMemo(() => {
    const list: {
      productId: string;
      product: BarcodeRecordItem;
      sku: string;
      barcode: string;
      sellingPrice: number;
      copyIndex: number;
      totalCopiesForItem: number;
      globalIndex: number;
    }[] = [];

    let counter = 0;
    detailedSelectedItems.forEach((item) => {
      const qty = Math.max(1, Math.floor(item.labelQuantity || 1));
      const resolvedSku =
        (item.sku && item.sku.trim()) ||
        item.product.sku ||
        item.product.code ||
        '';
      for (let i = 0; i < qty; i++) {
        counter++;
        list.push({
          productId: item.productId,
          product: item.product,
          sku: resolvedSku,
          barcode: item.barcode.trim(),
          sellingPrice: item.sellingPrice > 0 ? item.sellingPrice : item.product.sellingPrice,
          copyIndex: i + 1,
          totalCopiesForItem: qty,
          globalIndex: counter,
        });
      }
    });

    return list;
  }, [detailedSelectedItems]);

  const totalLabelsToPrint = generatedLabels.length;

  // Keep previewLabelIndex in bounds
  const safePreviewIndex =
    totalLabelsToPrint > 0 ? Math.min(previewLabelIndex, totalLabelsToPrint - 1) : 0;
  const currentPreviewLabel = generatedLabels[safePreviewIndex] || null;

  // Saved Barcode Label Printer (stored separately from Thermal Receipt Printer)
  const savedBarcodePrinter = getSavedBarcodePrinter(state.settings);
  const savedThermalPrinter = getSavedThermalPrinter(state.settings);
  const [detectedPrinters, setDetectedPrinters] = useState<PrinterDeviceOption[]>(() =>
    getCachedDetectedPrinters()
  );

  useEffect(() => {
    void detectSystemPrinters().then((found) => {
      if (found.length > 0) setDetectedPrinters(found);
    });
  }, []);

  // Isolate barcode print portal during window.print() so #root never adds blank pages or clips bulk labels
  useEffect(() => {
    document.body.classList.add('has-active-barcode-print');
    return () => {
      document.body.classList.remove('has-active-barcode-print');
    };
  }, []);

  // Quick Barcode Label Printer selector & save handler (persists across refresh/reopen)
  const handleSelectBarcodePrinter = (printerName: string) => {
    const clean = printerName.trim();
    if (!clean) return;
    if (isThermalReceiptPrinterName(clean, savedThermalPrinter)) {
      setErrorMessage(
        'Barcode printing cannot use the 80mm Thermal Receipt Printer. Please select a Barcode Label Printer (e.g. Zebra).'
      );
      return;
    }
    savePrinterSelectionsToStorage({ barcodePrinterName: clean });
    storage.updateSettings({ barcodePrinterName: clean });
    setSaveSuccessNotice(`Barcode Label Printer saved as "${clean}" (Separate from Thermal Printer: ${savedThermalPrinter}).`);
    setErrorMessage(null);
  };

  // Print handler (Requirements 4, 5, 6, 7, 8, 9, 10, 11, 12, 13)
  const handlePrint = async () => {
    if (detailedSelectedItems.length === 0) {
      setErrorMessage('Please select at least one item or repair ticket to print barcode labels.');
      return;
    }

    const missingBarcodeItem = detailedSelectedItems.find((it) => !it.barcode.trim());
    if (missingBarcodeItem) {
      setErrorMessage(
        `"${missingBarcodeItem.product.name}" does not have a barcode yet. Click "Auto-Generate" to assign one before printing.`
      );
      return;
    }

    if (hasAnyDuplicateConflict) {
      const firstConflictId = Object.keys(duplicateConflictsMap)[0];
      const conflictItem = detailedSelectedItems.find((i) => i.productId === firstConflictId);
      setErrorMessage(
        `Cannot print: "${conflictItem?.product.name}" has a duplicate barcode (${duplicateConflictsMap[firstConflictId]}).`
      );
      return;
    }

    // Auto-save any modified/new barcodes or SKUs to existing records before printing
    detailedSelectedItems.forEach((item) => {
      const trimmed = item.barcode.trim();
      const trimmedSku = (item.sku || '').trim();
      if (
        trimmed &&
        (trimmed !== item.product.barcode ||
          (trimmedSku && trimmedSku !== (item.product.sku || item.product.code || '')) ||
          (item.sellingPrice > 0 && item.sellingPrice !== item.product.sellingPrice))
      ) {
        persistBarcodeForItem(item);
      }
    });

    const jobTitle =
      detailedSelectedItems.length === 1
        ? `Print Labels - ${detailedSelectedItems[0].barcode.trim()}`
        : `Print Labels - ${storeName}`;

    try {
      printMasterBarcodeStickers({
        stickers: generatedLabels.map((lbl) => ({
          name: lbl.product.name,
          sku: lbl.sku,
          barcode: lbl.barcode,
          sellingPrice: lbl.sellingPrice,
        })),
        widthMm: labelWidthMm,
        heightMm: labelHeightMm,
        storeHeaderName: storeName,
        showStoreName: showStoreHeader,
        showItemName,
        showSKU,
        showBarcodeText,
        showPrice,
        jobTitle,
        directBarcodePrint: state.settings?.directBarcodePrint !== false,
      });

      setSaveSuccessNotice(
        `Sent ${totalLabelsToPrint} barcode label${totalLabelsToPrint !== 1 ? 's' : ''} (${labelWidthMm}mm × ${labelHeightMm}mm) to Barcode Label Printer: "${savedBarcodePrinter}"`
      );
      setErrorMessage(null);
    } catch (err: any) {
      setErrorMessage('Printing error: ' + (err.message || 'Unknown printer error'));
    }
  };

  // Store name for label header
  const storeName = state.settings.shopName || state.settings.storeName || '';

  // Preview scale factor for Single Label view so 50mm x 25mm is comfortable to inspect on screen
  // while keeping the exact millimeter layout inside BarcodeStickerLabel
  const singlePreviewScale = useMemo(() => {
    if (labelWidthMm <= 45) return 1.55;
    if (labelWidthMm <= 60) return 1.4;
    if (labelWidthMm <= 75) return 1.2;
    return 1.0;
  }, [labelWidthMm]);

  const printablePortalContent = (
    <div className="barcode-print-portal-root hidden print:block">
      <div id="printable-barcode" className="hidden print:block print:m-0 print:p-0">
        <style
          dangerouslySetInnerHTML={{
            __html: `
            @page {
              size: ${labelWidthMm}mm ${labelHeightMm}mm;
              margin: 0mm;
            }
            @media print {
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                width: ${labelWidthMm}mm !important;
                height: auto !important;
              }
              #printable-barcode,
              #printable-barcode * {
                visibility: visible !important;
              }
              #printable-barcode {
                display: block !important;
                position: static !important;
                width: ${labelWidthMm}mm !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
              }
              .print-label-sticker {
                width: ${labelWidthMm}mm !important;
                height: ${labelHeightMm}mm !important;
                min-width: ${labelWidthMm}mm !important;
                max-width: ${labelWidthMm}mm !important;
                min-height: ${labelHeightMm}mm !important;
                max-height: ${labelHeightMm}mm !important;
                display: flex !important;
                flex-direction: column !important;
                justify-content: space-between !important;
                align-items: stretch !important;
                page-break-after: always !important;
                break-after: page !important;
                page-break-inside: avoid !important;
                break-inside: avoid !important;
                overflow: hidden !important;
                box-sizing: border-box !important;
                background: #ffffff !important;
                color: #000000 !important;
                border: none !important;
              }
              .print-label-sticker:last-child {
                page-break-after: auto !important;
                break-after: auto !important;
              }
            }
          `,
          }}
        />

        {generatedLabels.map((label) => (
          <BarcodeStickerLabel
            key={`${label.productId}_${label.copyIndex}_${label.globalIndex}`}
            storeName={storeName}
            showStoreHeader={showStoreHeader}
            itemName={label.product.name}
            barcode={label.barcode}
            sellingPrice={label.sellingPrice}
            secondaryLabel={
              showSKU
                ? label.product.sku || label.product.code || ''
                : label.product.brand || ''
            }
            repairTicket={label.product.repairTicket}
            widthMm={labelWidthMm}
            heightMm={labelHeightMm}
            isPrint={true}
          />
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-6 pb-20">
      {/* =========================================================================
          PRINT-ONLY ISOLATED PORTAL (Rendered directly under document.body during window.print())
          Requirements 6, 7, 8, 9, 10, 11:
          - Uses the exact same <BarcodeStickerLabel /> layout and dimensions as Live Preview
          - Generates labels for single or multiple selected items according to each item's Label Quantity
          ========================================================================= */}
      {typeof document !== 'undefined' ? createPortal(printablePortalContent, document.body) : printablePortalContent}

      {/* =========================================================================
          SCREEN UI WRAPPER (Hidden during printing so it never adds blank pages)
          ========================================================================= */}
      <div className="no-print print:hidden space-y-6">
        {/* APPLICATION HEADER & MODE SWITCHER (Single vs Bulk Barcode Generate) */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">
                <Barcode className="w-5 h-5" />
              </span>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2 flex-wrap">
                  <span>Barcode Generator</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                    Inventory Linked
                  </span>
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Generate, customize, and print single or bulk retail thermal barcode labels linked to your existing inventory.
                </p>
              </div>
            </div>
          </div>

          {/* Mode Toggle (Requirement 1: Bulk Barcode Generate option) & Quick Navigation */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center bg-slate-200/80 p-1 rounded-xl border border-slate-300/80">
              <button
                type="button"
                onClick={() => {
                  setGeneratorMode('single');
                  if (selectedQueue.length > 1 && activeEntry) {
                    setSelectedQueue([activeEntry]);
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                  generatorMode === 'single'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Barcode className="w-3.5 h-3.5" />
                <span>Single Item</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setGeneratorMode('bulk');
                  setPreviewMode('roll');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                  generatorMode === 'bulk'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Bulk Barcode Generate</span>
                {selectedQueue.length > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                      generatorMode === 'bulk'
                        ? 'bg-indigo-800 text-white'
                        : 'bg-slate-300 text-slate-800'
                    }`}
                  >
                    {selectedQueue.length}
                  </span>
                )}
              </button>
            </div>

            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  handleClearSelectedItems();
                  onNavigate('inventory');
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              >
                <Boxes className="w-3.5 h-3.5 text-blue-600" />
                <span>Inventory List</span>
              </button>
            )}

            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  handleClearSelectedItems();
                  onNavigate('repairs');
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-600" />
                <span>Repairs</span>
              </button>
            )}

            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  handleClearSelectedItems();
                  onNavigate('pos');
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              >
                <Tag className="w-3.5 h-3.5 text-emerald-600" />
                <span>POS Scanner</span>
              </button>
            )}

            {/* Close Barcode Generator with X (Requirement 2, 4, 11: clears temporary selected items & closes) */}
            <button
              type="button"
              id="btn-close-barcode-generator"
              onClick={handleCloseBarcodeGenerator}
              className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              title="Close Barcode Generator and clear temporary selected items"
            >
              <X className="w-4 h-4" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Notifications Banners */}
        {saveSuccessNotice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between animate-in fade-in">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{saveSuccessNotice}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearSelectedItems}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                title="Clear temporary selected items and start fresh"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close Session</span>
              </button>
              <button
                type="button"
                onClick={() => setSaveSuccessNotice(null)}
                className="text-emerald-700 hover:text-emerald-900 cursor-pointer p-1"
                title="Dismiss notice"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between animate-in fade-in">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-rose-700 hover:text-rose-900 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* =========================================================================
            ITEM SEARCH & MULTI-ITEM SELECTION SECTION
            Requirements 1, 2, 3, 4:
            - Search by Name, SKU/Code, or Barcode
            - Select single or multiple existing inventory items at once
            ========================================================================= */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Search Input Bar */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  searchFilterMode === 'name'
                    ? 'Search item by product name (e.g. iPhone, Charger, Case)...'
                    : searchFilterMode === 'code'
                    ? 'Search by Item Code or SKU (e.g. SKU-10492)...'
                    : searchFilterMode === 'barcode'
                    ? 'Scan or enter Barcode number...'
                    : 'Search inventory items by Name, Code/SKU, or Barcode...'
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-24 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-indigo-500 rounded-xl text-xs font-medium text-slate-800 focus:outline-hidden transition-all placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold p-1 cursor-pointer"
                >
                  ✕ Clear
                </button>
              )}
            </div>

            {/* Search Mode Filter (All / Name / Code / Barcode) */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start md:self-auto shrink-0">
              {(['all', 'name', 'code', 'barcode'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSearchFilterMode(mode)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    searchFilterMode === mode
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode === 'all'
                    ? 'All Fields'
                    : mode === 'name'
                    ? 'By Name'
                    : mode === 'code'
                    ? 'By Code / SKU'
                    : 'By Barcode'}
                </button>
              ))}
            </div>
          </div>

          {/* Category Filter + Bulk Selection Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <span className="text-slate-400 font-bold uppercase text-[10px] shrink-0">Category:</span>
              {['all', 'phones', 'accessories', 'spare_parts', 'services', 'repairs'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize whitespace-nowrap transition-colors cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {cat === 'repairs' ? 'Repair Tickets' : cat.replace('_', ' ')}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap ml-auto">
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                disabled={filteredProducts.length === 0}
                className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Select All Shown ({filteredProducts.length})</span>
              </button>

              {selectedQueue.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearSelectedItems}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear Selection ({selectedQueue.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* Inventory Catalog List (Always visible in Bulk mode, or when searching / no item selected in Single mode) */}
          {(generatorMode === 'bulk' || searchQuery.trim() !== '' || selectedQueue.length === 0) && (
            <div className="border border-slate-200 rounded-xl bg-slate-50 p-2 max-h-64 overflow-y-auto divide-y divide-slate-200/60 shadow-inner">
              <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>
                  {generatorMode === 'bulk'
                    ? 'Check Multiple Inventory Items to Generate Barcodes in Bulk (Default Qty: 1 each)'
                    : searchQuery.trim()
                    ? `Search matches for "${searchQuery}"`
                    : 'Select an Inventory Item (or check multiple items for Bulk Generation)'}
                </span>
                <span>
                  Selected: <strong className="text-indigo-700">{selectedQueue.length}</strong> • Showing{' '}
                  {filteredProducts.length} item{filteredProducts.length !== 1 ? 's' : ''}
                </span>
              </div>

              {filteredProducts.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500 font-medium">
                  No inventory item found matching &ldquo;<span className="font-bold">{searchQuery}</span>&rdquo;.
                </div>
              ) : (
                filteredProducts.map((p) => {
                  const queueItem = selectedQueue.find((it) => it.productId === p.id);
                  const isChecked = !!queueItem;

                  return (
                    <div
                      key={p.id}
                      className={`w-full text-left p-2.5 rounded-lg flex items-center justify-between gap-3 transition-colors ${
                        isChecked
                          ? 'bg-indigo-50/90 text-indigo-950 border border-indigo-200'
                          : 'hover:bg-white text-slate-800'
                      }`}
                    >
                      {/* Left: Checkbox + Product Info */}
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => handleToggleBulkProduct(p)}
                          className="text-indigo-600 hover:text-indigo-800 shrink-0 cursor-pointer"
                          title={isChecked ? 'Deselect item' : 'Select item (supports multiple items)'}
                        >
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-indigo-600" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (generatorMode === 'bulk') {
                              handleToggleBulkProduct(p);
                            } else {
                              handleSelectSingleProduct(p);
                              setSearchQuery('');
                            }
                          }}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="text-xs font-bold truncate flex items-center gap-1.5">
                            {p.recordType === 'repair' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold shrink-0">
                                Repair
                              </span>
                            )}
                            <span>{p.name}</span>
                            {p.brand && p.recordType !== 'repair' && (
                              <span className="text-[10px] text-slate-500 font-normal">({p.brand})</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono flex items-center gap-2 mt-0.5">
                            {p.recordType === 'repair' && p.repairTicket ? (
                              <>
                                <span>ID: {p.repairTicket.ticketNumber}</span>
                                <span>•</span>
                                <span>
                                  Customer: {p.repairTicket.customerName}
                                  {p.repairTicket.customerPhone ? ` (${p.repairTicket.customerPhone})` : ''}
                                </span>
                              </>
                            ) : (
                              <>
                                <span>SKU: {p.sku || p.code || '—'}</span>
                                <span>•</span>
                                <span>Stock: {p.stock ?? p.quantity ?? 0}</span>
                              </>
                            )}
                          </div>
                        </button>
                      </div>

                      {/* Right: Price, Existing Barcode Badge & Select/Qty Action */}
                      <div className="text-right shrink-0 flex items-center gap-3">
                        <div>
                          <div className="text-xs font-black font-mono text-slate-900">
                            {formatBHD(p.sellingPrice)}
                          </div>
                          <div className="text-[10px] font-mono mt-0.5">
                            {p.barcode ? (
                              <span className="text-emerald-700 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                {p.barcode}
                              </span>
                            ) : (
                              <span className="text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                No Barcode
                              </span>
                            )}
                          </div>
                        </div>

                        {generatorMode === 'bulk' ? (
                          <button
                            type="button"
                            onClick={() => handleToggleBulkProduct(p)}
                            className={`text-xs font-bold px-2.5 py-1 rounded-md shadow-2xs cursor-pointer ${
                              isChecked
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white border border-slate-200 text-indigo-600 hover:bg-indigo-50'
                            }`}
                          >
                            {isChecked ? `Selected (Qty: ${queueItem.labelQuantity})` : '+ Select'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectSingleProduct(p);
                              setSearchQuery('');
                            }}
                            className={`text-xs font-bold px-2.5 py-1 rounded-md shadow-2xs cursor-pointer ${
                              isChecked
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white border border-slate-200 text-indigo-600 hover:bg-indigo-50'
                            }`}
                          >
                            {isChecked ? 'Active' : 'Select'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* =========================================================================
            MAIN 2-COLUMN WORKSPACE: LEFT (CONTROLS & SELECTED ITEMS) / RIGHT (LIVE PREVIEW)
            ========================================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* =====================================================================
              LEFT COLUMN: BULK / SINGLE ITEM DETAILS + BARCODE CONFIG + SIZING (Cols 1-7)
              ===================================================================== */}
          <div className="lg:col-span-7 space-y-5">
            {/* ===================================================================
                BULK BARCODE GENERATION TABLE (Shown in Bulk Mode OR when >1 item is selected)
                Requirements 1, 2, 3, 4, 5, 6, 13, 14:
                - Allows managing multiple selected inventory items at once
                - Each selected item has its own editable Label Quantity (default 1)
                - Each item has its own Barcode & Selling Price with duplicate prevention
                =================================================================== */}
            {(generatorMode === 'bulk' || detailedSelectedItems.length > 1) && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 bg-gradient-to-r from-indigo-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-indigo-400" />
                    <span className="text-xs font-extrabold uppercase tracking-wider">
                      Bulk Barcode Queue ({detailedSelectedItems.length}{' '}
                      {detailedSelectedItems.length === 1 ? 'Item' : 'Items'} • {totalLabelsToPrint}{' '}
                      {totalLabelsToPrint === 1 ? 'Label' : 'Labels'})
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleBulkAutoGenerateBarcodes(true)}
                      disabled={detailedSelectedItems.length === 0}
                      className="px-2.5 py-1 bg-indigo-500/30 hover:bg-indigo-500/50 border border-indigo-400/40 text-indigo-100 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40"
                      title="Auto-generate unique barcodes only for selected items that have no saved barcode"
                    >
                      <Sparkles className="w-3 h-3 text-indigo-300" />
                      <span>Generate Missing</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetAllLabelQuantities('one')}
                      disabled={detailedSelectedItems.length === 0}
                      className="px-2 py-1 bg-white/10 hover:bg-white/20 text-slate-200 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-40"
                      title="Set Label Quantity to 1 for all selected items"
                    >
                      All Qty = 1
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetAllLabelQuantities('stock')}
                      disabled={detailedSelectedItems.length === 0}
                      className="px-2 py-1 bg-white/10 hover:bg-white/20 text-slate-200 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-40"
                      title="Match Label Quantity to available stock for each item"
                    >
                      Match Stock
                    </button>

                    {detailedSelectedItems.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSelectedItems}
                        className="px-2.5 py-1 bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 border border-rose-400/30 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Clear All</span>
                      </button>
                    )}
                  </div>
                </div>

                {detailedSelectedItems.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                    <Layers className="w-8 h-8 mx-auto text-slate-300" />
                    <div className="font-bold text-slate-700">No Inventory Items Selected</div>
                    <p>
                      Check one or more items in the inventory list above, or click{' '}
                      <button
                        type="button"
                        onClick={handleSelectAllFiltered}
                        className="text-indigo-600 font-bold underline cursor-pointer"
                      >
                        Select All Shown
                      </button>{' '}
                      to generate barcodes in bulk.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    <div className="overflow-x-auto max-h-96 overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 sticky top-0 z-10">
                          <tr>
                            <th className="py-2.5 px-3">Item / Stock</th>
                            <th className="py-2.5 px-2">SKU / Item Code</th>
                            <th className="py-2.5 px-3">Barcode Value</th>
                            <th className="py-2.5 px-2 text-right">Price (BHD)</th>
                            <th className="py-2.5 px-3 text-center">Label Quantity</th>
                            <th className="py-2.5 px-2 text-right">Remove</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {detailedSelectedItems.map((item) => {
                            const rowConflict = duplicateConflictsMap[item.productId];
                            const isFocused = activeEntry?.productId === item.productId;
                            const stockCount = item.product.stock ?? item.product.quantity ?? 0;

                            return (
                              <tr
                                key={item.productId}
                                onClick={() => setActiveProductId(item.productId)}
                                className={`transition-colors cursor-pointer ${
                                  isFocused ? 'bg-indigo-50/50' : 'hover:bg-slate-50'
                                }`}
                              >
                                {/* 1. Item Name & Stock */}
                                <td className="py-2.5 px-3 min-w-[150px]">
                                  <div className="font-bold text-slate-900 line-clamp-1">
                                    {item.product.name}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-500 flex items-center gap-1.5 mt-0.5">
                                    <span>SKU: {item.sku || item.product.sku || item.product.code || '—'}</span>
                                    <span>•</span>
                                    <span>Stock: {stockCount}</span>
                                  </div>
                                </td>

                                {/* 2. SKU / Item Code + Per-Row Generate */}
                                <td
                                  className="py-2.5 px-2 min-w-[140px]"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={item.sku ?? (item.product.sku || item.product.code || '')}
                                      onChange={(e) =>
                                        updateQueueItem(item.productId, { sku: e.target.value })
                                      }
                                      placeholder="SKU / Code..."
                                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 font-mono text-xs font-bold text-slate-900 focus:outline-hidden"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleAutoGenerateSkuForItem(item.productId)}
                                      className="px-1.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-blue-600 text-[10px] font-bold shrink-0 cursor-pointer"
                                      title="Generate SKU / Item Code"
                                    >
                                      SKU
                                    </button>
                                  </div>
                                </td>

                                {/* 3. Barcode Input + Per-Row Auto-Generate */}
                                <td
                                  className="py-2.5 px-3 min-w-[200px]"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={item.barcode}
                                      onChange={(e) =>
                                        updateQueueItem(item.productId, { barcode: e.target.value })
                                      }
                                      placeholder="Enter or generate..."
                                      className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-xs font-bold focus:outline-hidden ${
                                        rowConflict
                                          ? 'border-rose-400 bg-rose-50 text-rose-800'
                                          : 'border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 text-slate-900'
                                      }`}
                                    />
                                    {!item.product.barcode?.trim() && (
                                      <button
                                        type="button"
                                        onClick={() => handleAutoGenerateForItem(item.productId)}
                                        className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 shrink-0 cursor-pointer"
                                        title="Auto-generate unique barcode for this item"
                                      >
                                        <Sparkles className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                  {rowConflict && (
                                    <div className="text-[10px] text-rose-600 font-semibold mt-0.5">
                                      {rowConflict}
                                    </div>
                                  )}
                                </td>

                                {/* 3. Selling Price */}
                                <td
                                  className="py-2.5 px-2 text-right w-28"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="number"
                                    step="0.050"
                                    min="0"
                                    value={item.sellingPrice || ''}
                                    onChange={(e) =>
                                      updateQueueItem(item.productId, {
                                        sellingPrice: parseFloat(e.target.value) || 0,
                                      })
                                    }
                                    className="w-20 px-2 py-1.5 text-right font-mono font-bold text-xs text-emerald-700 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:border-indigo-500"
                                  />
                                </td>

                                {/* 4. Editable Label Quantity (Requirement 3 & 4: Default 1, user editable) */}
                                <td
                                  className="py-2.5 px-3 text-center w-36"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateQueueItem(item.productId, {
                                          labelQuantity: Math.max(1, item.labelQuantity - 1),
                                        })
                                      }
                                      disabled={item.labelQuantity <= 1}
                                      className="w-6 h-6 rounded bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-30 flex items-center justify-center font-bold text-xs cursor-pointer"
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      min="1"
                                      max="1000"
                                      value={item.labelQuantity}
                                      onChange={(e) =>
                                        updateQueueItem(item.productId, {
                                          labelQuantity: Math.max(1, parseInt(e.target.value) || 1),
                                        })
                                      }
                                      className="w-12 text-center font-mono font-extrabold text-xs bg-transparent focus:outline-hidden"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateQueueItem(item.productId, {
                                          labelQuantity: item.labelQuantity + 1,
                                        })
                                      }
                                      className="w-6 h-6 rounded bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center font-bold text-xs cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </td>

                                {/* 5. Remove from queue */}
                                <td
                                  className="py-2.5 px-2 text-right w-12"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveFromQueue(item.productId)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                    title="Remove item from selection (does not delete from inventory)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Bulk Queue Footer */}
                    <div className="px-4 py-3 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="text-slate-600 font-medium">
                        Selected Items: <strong className="text-slate-900">{detailedSelectedItems.length}</strong> •{' '}
                        Total Labels to Generate:{' '}
                        <strong className="text-indigo-700 font-mono">{totalLabelsToPrint}</strong>
                      </div>

                      <button
                        type="button"
                        onClick={handleSaveBarcodesToInventory}
                        disabled={detailedSelectedItems.length === 0 || hasAnyDuplicateConflict}
                        className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Save All Barcodes to Inventory</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ===================================================================
                SELECTED ITEM DETAILS CARD (Shown in Single Mode or for Focused Item)
                =================================================================== */}
            {selectedProduct && activeEntry ? (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {selectedProduct.recordType === 'repair' ? (
                      <Wrench className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Package className="w-4 h-4 text-indigo-400" />
                    )}
                    <span className="text-xs font-extrabold uppercase tracking-wider">
                      {detailedSelectedItems.length > 1
                        ? `Focused Record Details (${selectedProduct.name})`
                        : selectedProduct.recordType === 'repair'
                        ? 'Selected Repair Ticket'
                        : 'Selected Inventory Item'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRemoveFromQueue(selectedProduct.id)}
                      className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 hover:text-white border border-rose-400/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Remove item from current Barcode Generator selection (does NOT delete from inventory)"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>{detailedSelectedItems.length > 1 ? 'Remove Item' : 'Clear Item'}</span>
                    </button>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  {/* 1. Item Name or Repair Ticket Summary */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block mb-0.5">
                        {selectedProduct.recordType === 'repair' ? 'Repair Ticket & Device' : 'Item Name'}
                      </span>
                      <div className="text-base sm:text-lg font-black text-slate-900">
                        {selectedProduct.name}
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-xs text-slate-500 font-medium flex-wrap">
                        {selectedProduct.recordType === 'repair' && selectedProduct.repairTicket ? (
                          <>
                            <span className="px-2 py-0.5 bg-amber-100 rounded text-amber-800 font-bold">
                              Repair ID: {selectedProduct.repairTicket.ticketNumber}
                            </span>
                            <span>Customer: {selectedProduct.repairTicket.customerName}</span>
                            {selectedProduct.repairTicket.customerPhone && (
                              <span>• Tel: {selectedProduct.repairTicket.customerPhone}</span>
                            )}
                            {selectedProduct.repairTicket.deviceImei && (
                              <span>• IMEI: {selectedProduct.repairTicket.deviceImei}</span>
                            )}
                            {selectedProduct.repairTicket.issueDescription && (
                              <span>• Issue: {selectedProduct.repairTicket.issueDescription}</span>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="px-2 py-0.5 bg-slate-100 rounded text-slate-700 font-semibold capitalize">
                              {selectedProduct.category}
                            </span>
                            {selectedProduct.brand && <span>Brand: {selectedProduct.brand}</span>}
                            {selectedProduct.model && <span>• Model: {selectedProduct.model}</span>}
                            {selectedProduct.location && <span>• Location: {selectedProduct.location}</span>}
                          </>
                        )}
                      </div>
                    </div>

                    <span className="text-[10px] font-mono px-2 py-1 rounded bg-slate-100 text-slate-600 border border-slate-200 self-start">
                      ID: {selectedProduct.id}
                    </span>
                  </div>

                  {/* Details Grid: SKU/Repair ID, Barcode, Selling Price/Repair Total, Stock/Customer, Label Quantity */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 pt-3 border-t border-slate-100">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                        {selectedProduct.recordType === 'repair' ? 'Repair ID' : 'Item Code / SKU'}
                      </span>
                      <span
                        className="font-mono font-bold text-xs text-slate-800 block truncate"
                        title={currentSku || selectedProduct.sku || selectedProduct.code || '—'}
                      >
                        {currentSku || selectedProduct.sku || selectedProduct.code || '—'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                        Barcode
                      </span>
                      <span
                        className="font-mono font-bold text-xs text-slate-800 block truncate"
                        title={currentBarcode || 'None'}
                      >
                        {currentBarcode ? (
                          <span className="text-indigo-700 font-bold">{currentBarcode}</span>
                        ) : (
                          <span className="text-amber-600 font-normal italic">None</span>
                        )}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                        Selling Price
                      </span>
                      <span className="font-mono font-black text-xs text-emerald-700 block">
                        {formatBHD(customPrice > 0 ? customPrice : selectedProduct.sellingPrice)}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                        Available Stock
                      </span>
                      <span
                        className={`font-mono font-black text-xs block ${
                          (selectedProduct.stock ?? selectedProduct.quantity ?? 0) <= 0
                            ? 'text-rose-600'
                            : (selectedProduct.stock ?? selectedProduct.quantity ?? 0) <= 2
                            ? 'text-amber-600'
                            : 'text-slate-800'
                        }`}
                      >
                        {selectedProduct.stock ?? selectedProduct.quantity ?? 0}{' '}
                        {selectedProduct.unit || 'pcs'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 col-span-2 sm:col-span-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block mb-0.5">
                        Label Quantity
                      </span>
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-black text-xs text-indigo-950">
                          {labelQuantity} {labelQuantity === 1 ? 'sticker' : 'stickers'}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateQueueItem(selectedProduct.id, {
                                labelQuantity: Math.max(1, labelQuantity - 1),
                              })
                            }
                            disabled={labelQuantity <= 1}
                            className="w-5 h-5 rounded flex items-center justify-center bg-white border border-indigo-200 text-indigo-700 disabled:opacity-30 cursor-pointer text-xs font-bold"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateQueueItem(selectedProduct.id, {
                                labelQuantity: labelQuantity + 1,
                              })
                            }
                            className="w-5 h-5 rounded flex items-center justify-center bg-white border border-indigo-200 text-indigo-700 cursor-pointer text-xs font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              generatorMode === 'single' && (
                <div className="p-8 rounded-2xl border-2 border-dashed border-slate-200 text-center bg-slate-50 text-slate-500 text-xs space-y-3">
                  <Package className="w-10 h-10 mx-auto text-slate-300" />
                  <div>
                    <p className="font-bold text-slate-800 text-sm">No Item Currently Selected</p>
                    <p className="mt-1 text-slate-500">
                      Search above by product name, SKU/code, or barcode to select one or multiple inventory items.
                    </p>
                  </div>
                  {filteredProducts.length > 0 && (
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleSelectSingleProduct(filteredProducts[0])}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors shadow-2xs cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Select First Item ({filteredProducts[0].name})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGeneratorMode('bulk');
                          handleSelectAllFiltered();
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Bulk Select All ({filteredProducts.length})</span>
                      </button>
                    </div>
                  )}
                </div>
              )
            )}

            {/* ===================================================================
                BARCODE CONFIGURATION & DUPLICATE PREVENTION FOR ACTIVE ITEM
                =================================================================== */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Barcode className="w-4 h-4 text-indigo-600" />
                  <h3 className="font-extrabold text-sm text-slate-900">
                    Barcode Value &amp; Retail Price
                    {selectedProduct && detailedSelectedItems.length > 1
                      ? ` — ${selectedProduct.name}`
                      : ''}
                  </h3>
                </div>
                <span className="text-[11px] text-slate-400 font-medium">Standard Code128 / EAN</span>
              </div>

              {/* Duplicate Conflict Warning Banner */}
              {activeDuplicateConflict && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Duplicate Barcode Detected!</div>
                    <div className="text-[11px] text-rose-700 mt-0.5">
                      Barcode <span className="font-mono font-bold">&ldquo;{currentBarcode}&rdquo;</span> conflicts:{' '}
                      <span className="font-bold">{activeDuplicateConflict}</span>. Duplicate barcodes are blocked to ensure accurate POS scanning.
                    </div>
                  </div>
                </div>
              )}

              {/* SKU / Item Code & Barcode Input Rows (Same as New Purchase) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Item Code / SKU */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center justify-between">
                    <span>Item Code / SKU</span>
                    <button
                      type="button"
                      onClick={() => selectedProduct && handleAutoGenerateSkuForItem(selectedProduct.id)}
                      disabled={!selectedProduct}
                      className="text-[10px] text-blue-600 hover:text-blue-800 font-bold lowercase cursor-pointer disabled:opacity-40"
                    >
                      generate
                    </button>
                  </label>
                  <div className="relative">
                    <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={currentSku}
                      onChange={(e) => {
                        if (!selectedProduct) return;
                        updateQueueItem(selectedProduct.id, { sku: e.target.value });
                      }}
                      placeholder="e.g. SKU-10293"
                      disabled={!selectedProduct}
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-indigo-500 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-hidden transition-all disabled:opacity-50"
                    />
                  </div>
                </div>

                {/* Active Barcode Value */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center justify-between">
                    <span>Barcode / Assign Code</span>
                    <span className="text-slate-400 font-normal lowercase">Auto or Custom</span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        value={currentBarcode}
                        onChange={(e) => {
                          if (!selectedProduct) return;
                          updateQueueItem(selectedProduct.id, { barcode: e.target.value });
                        }}
                        placeholder="Enter custom barcode or click Auto..."
                        disabled={!selectedProduct}
                        className={`w-full px-3 py-2.5 bg-slate-50 focus:bg-white border rounded-xl text-xs font-mono font-bold tracking-wider focus:outline-hidden transition-all disabled:opacity-50 ${
                          activeDuplicateConflict
                            ? 'border-rose-400 text-rose-800 focus:border-rose-600 bg-rose-50/50'
                            : 'border-slate-200 text-slate-900 focus:border-indigo-500'
                        }`}
                      />
                      {currentBarcode && (
                        <button
                          type="button"
                          onClick={() => handleCopyBarcode(currentBarcode)}
                          title="Copy barcode to clipboard"
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {copiedNotice ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* Auto Generate Button - only for items with no saved barcode yet */}
                    {selectedProduct && !selectedProduct.barcode?.trim() && (
                      <button
                        type="button"
                        onClick={() => handleAutoGenerateForItem(selectedProduct.id)}
                        className="px-3 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0 shadow-2xs"
                        title="Generate a unique retail barcode"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Auto</span>
                      </button>
                    )}

                    {/* Revert to Saved Barcode */}
                    {selectedProduct?.barcode && selectedProduct.barcode !== currentBarcode && (
                      <button
                        type="button"
                        onClick={() => handleRevertItemBarcode(selectedProduct.id)}
                        className="px-2.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                        title="Revert back to the barcode currently saved on this product"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Selling Price Edit & Save to Catalog */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-1">
                    Printed Selling Price (BHD)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400">
                      BD
                    </span>
                    <input
                      type="number"
                      step="0.050"
                      min="0"
                      value={customPrice || ''}
                      onChange={(e) => {
                        if (!selectedProduct) return;
                        updateQueueItem(selectedProduct.id, {
                          sellingPrice: parseFloat(e.target.value) || 0,
                        });
                      }}
                      disabled={!selectedProduct}
                      placeholder="0.000"
                      className="w-full pl-10 pr-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 focus:border-indigo-500 rounded-xl text-xs font-mono font-bold text-emerald-700 focus:outline-hidden disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="flex flex-col justify-end">
                  <button
                    type="button"
                    onClick={handleSaveBarcodesToInventory}
                    disabled={
                      detailedSelectedItems.length === 0 ||
                      !currentBarcode.trim() ||
                      hasAnyDuplicateConflict
                    }
                    className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
                    title="Persist barcode(s) to the inventory catalog permanently"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {detailedSelectedItems.length > 1
                        ? `Save Barcodes (${detailedSelectedItems.length}) to Catalog`
                        : 'Save Barcode to Catalog'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* ===================================================================
                LABEL QUANTITY & SIZING CONTROLS
                Requirement 11: Default label size 50mm x 25mm, with custom width/height support
                =================================================================== */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-indigo-600" />
                  <h3 className="font-extrabold text-sm text-slate-900">
                    Label Quantity &amp; Sizing
                  </h3>
                </div>
                <span className="text-[11px] text-slate-400 font-medium">Thermal Driver Ready</span>
              </div>

              {/* Label Quantity for Active Item */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                  {detailedSelectedItems.length > 1 && selectedProduct
                    ? `Label Quantity for "${selectedProduct.name}"`
                    : 'Number of Labels to Print'}
                </label>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center bg-slate-100 rounded-xl p-1 border border-slate-200">
                    <button
                      type="button"
                      onClick={() =>
                        selectedProduct &&
                        updateQueueItem(selectedProduct.id, {
                          labelQuantity: Math.max(1, labelQuantity - 1),
                        })
                      }
                      disabled={!selectedProduct || labelQuantity <= 1}
                      className="p-1.5 rounded-lg hover:bg-white text-slate-700 disabled:opacity-30 cursor-pointer transition-colors"
                    >
                      <Minus className="w-4 h-4" />
                    </button>

                    <input
                      type="number"
                      min="1"
                      max="1000"
                      disabled={!selectedProduct}
                      value={labelQuantity}
                      onChange={(e) =>
                        selectedProduct &&
                        updateQueueItem(selectedProduct.id, {
                          labelQuantity: Math.max(1, parseInt(e.target.value) || 1),
                        })
                      }
                      className="w-16 text-center font-mono font-bold text-sm bg-transparent focus:outline-hidden"
                    />

                    <button
                      type="button"
                      disabled={!selectedProduct}
                      onClick={() =>
                        selectedProduct &&
                        updateQueueItem(selectedProduct.id, {
                          labelQuantity: labelQuantity + 1,
                        })
                      }
                      className="p-1.5 rounded-lg hover:bg-white text-slate-700 disabled:opacity-30 cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Quick Presets */}
                  <div className="flex items-center gap-1">
                    {[1, 5, 10, 25].map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={!selectedProduct}
                        onClick={() =>
                          selectedProduct &&
                          updateQueueItem(selectedProduct.id, { labelQuantity: q })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold font-mono transition-colors cursor-pointer disabled:opacity-40 ${
                          labelQuantity === q
                            ? 'bg-indigo-600 text-white shadow-2xs'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        {q}
                      </button>
                    ))}

                    {selectedProduct &&
                      (selectedProduct.stock ?? selectedProduct.quantity ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateQueueItem(selectedProduct.id, {
                              labelQuantity: Math.max(
                                1,
                                selectedProduct.stock ?? selectedProduct.quantity ?? 1
                              ),
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition-colors cursor-pointer"
                        >
                          Stock Qty ({selectedProduct.stock ?? selectedProduct.quantity})
                        </button>
                      )}
                  </div>
                </div>
              </div>

              {/* Barcode Label Size Presets & Custom Dimensions */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                  Label Dimensions (Default: 50mm × 25mm)
                </label>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {LABEL_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handlePresetChange(preset.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        selectedPresetId === preset.id
                          ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 font-bold ring-1 ring-indigo-500'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium'
                      }`}
                    >
                      <div className="text-xs font-bold">{preset.name}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {preset.description}
                      </div>
                    </button>
                  ))}
                </div>

                {/* Custom Width & Height Inputs */}
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                      Label Width (mm)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="20"
                        max="150"
                        value={labelWidthMm}
                        onChange={(e) => {
                          const nextWidth = Math.max(20, Math.min(150, parseInt(e.target.value) || 20));
                          setSelectedPresetId('custom');
                          setLabelWidthMm(nextWidth);
                          saveBarcodeLabelSizeToStorage({
                            widthMm: nextWidth,
                            heightMm: labelHeightMm,
                            presetId: 'custom',
                          });
                          storage.updateSettings({
                            barcodeLabelWidthMm: nextWidth,
                            barcodeLabelHeightMm: labelHeightMm,
                            barcodeLabelPresetId: 'custom',
                          });
                        }}
                        className="w-full px-3 py-1.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-mono">
                        mm
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                      Label Height (mm)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="15"
                        max="100"
                        value={labelHeightMm}
                        onChange={(e) => {
                          const nextHeight = Math.max(15, Math.min(100, parseInt(e.target.value) || 15));
                          setSelectedPresetId('custom');
                          setLabelHeightMm(nextHeight);
                          saveBarcodeLabelSizeToStorage({
                            widthMm: labelWidthMm,
                            heightMm: nextHeight,
                            presetId: 'custom',
                          });
                          storage.updateSettings({
                            barcodeLabelWidthMm: labelWidthMm,
                            barcodeLabelHeightMm: nextHeight,
                            barcodeLabelPresetId: 'custom',
                          });
                        }}
                        className="w-full px-3 py-1.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-mono">
                        mm
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Label Content Toggles (Matches New Purchase Barcode Layout) */}
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showStoreHeader}
                    onChange={(e) => setShowStoreHeader(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Store Header</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showItemName}
                    onChange={(e) => setShowItemName(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Item Name</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSKU}
                    onChange={(e) => setShowSKU(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>SKU / Item Code</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPrice}
                    onChange={(e) => setShowPrice(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Price</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showBarcodeText}
                    onChange={(e) => setShowBarcodeText(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Digits</span>
                </label>
              </div>
            </div>
          </div>

          {/* =====================================================================
              RIGHT COLUMN: LIVE VISUAL PREVIEW & PRINT ACTION
              Requirements 7, 8, 9, 10, 11, 12, 13:
              - Uses the EXACT same <BarcodeStickerLabel /> layout as actual printing
              ===================================================================== */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 sticky top-16">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-indigo-600" />
                  <h3 className="font-extrabold text-sm text-slate-900">
                    Label Visual Preview
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('single')}
                      className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                        previewMode === 'single'
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-500'
                      }`}
                    >
                      Single
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('roll')}
                      className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                        previewMode === 'roll'
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-500'
                      }`}
                    >
                      Roll ({totalLabelsToPrint})
                    </button>
                  </div>
                  {detailedSelectedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearSelectedItems}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition-colors cursor-pointer"
                      title="Close / Clear temporary barcode selection (X)"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Sticker Physical Canvas Area */}
              <div className="p-6 bg-slate-100 rounded-xl border border-slate-200 flex flex-col items-center justify-center min-h-[280px] overflow-hidden">
                {totalLabelsToPrint > 0 && currentPreviewLabel ? (
                  previewMode === 'single' ? (
                    <div className="w-full flex flex-col items-center gap-4">
                      {/* Multi-label navigation bar when >1 label is queued */}
                      {totalLabelsToPrint > 1 && (
                        <div className="flex items-center justify-between w-full max-w-xs text-xs text-slate-600 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-2xs">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewLabelIndex((prev) => Math.max(0, prev - 1))
                            }
                            disabled={safePreviewIndex === 0}
                            className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <span className="font-mono font-bold text-[11px]">
                            Label {safePreviewIndex + 1} of {totalLabelsToPrint} (
                            {currentPreviewLabel.product.name.slice(0, 18)})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewLabelIndex((prev) =>
                                Math.min(totalLabelsToPrint - 1, prev + 1)
                              )
                            }
                            disabled={safePreviewIndex >= totalLabelsToPrint - 1}
                            className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {/* Exact New Purchase barcode layout */}
                      <div className="flex items-center justify-center">
                        <MasterBarcodeSticker
                          storeHeaderName={storeName}
                          itemName={currentPreviewLabel.product.name}
                          sku={currentPreviewLabel.sku}
                          barcode={currentPreviewLabel.barcode}
                          sellingPrice={currentPreviewLabel.sellingPrice}
                          widthMm={labelWidthMm}
                          heightMm={labelHeightMm}
                          showStoreName={showStoreHeader}
                          showItemName={showItemName}
                          showSKU={showSKU}
                          showBarcodeText={showBarcodeText}
                          showPrice={showPrice}
                          variant="single"
                        />
                      </div>
                    </div>
                  ) : (
                    /* Roll Multi-Sticker Visual Preview — Renders exact same <MasterBarcodeSticker /> for all generated labels */
                    <div className="w-full max-h-[360px] overflow-y-auto p-2 flex flex-col items-center gap-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full justify-items-center">
                        {generatedLabels.slice(0, 40).map((lbl) => (
                          <div
                            key={`${lbl.productId}_${lbl.copyIndex}_${lbl.globalIndex}`}
                            className="flex flex-col items-center gap-1"
                          >
                            <MasterBarcodeSticker
                              storeHeaderName={storeName}
                              itemName={lbl.product.name}
                              sku={lbl.sku}
                              barcode={lbl.barcode}
                              sellingPrice={lbl.sellingPrice}
                              widthMm={labelWidthMm}
                              heightMm={labelHeightMm}
                              showStoreName={showStoreHeader}
                              showItemName={showItemName}
                              showSKU={showSKU}
                              showBarcodeText={showBarcodeText}
                              showPrice={showPrice}
                              variant="grid"
                            />
                            <span className="text-[10px] font-mono text-slate-400">
                              Label #{lbl.globalIndex} • {lbl.product.name} ({lbl.copyIndex}/
                              {lbl.totalCopiesForItem})
                            </span>
                          </div>
                        ))}
                      </div>
                      {totalLabelsToPrint > 40 && (
                        <div className="text-center text-[11px] text-slate-500 font-semibold py-1">
                          + {totalLabelsToPrint - 40} more barcode labels in print queue...
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  <div className="text-center text-xs text-slate-400 p-6 space-y-2">
                    <Package className="w-8 h-8 mx-auto text-slate-300" />
                    <p className="font-bold text-slate-600">No Item Selected</p>
                    <p className="text-[11px]">
                      Select one or multiple inventory items above to preview and print barcode labels
                    </p>
                  </div>
                )}

                {/* Physical Dimension & Count Badge */}
                <div className="mt-4 text-[10px] font-mono text-slate-500 flex items-center gap-1.5 flex-wrap justify-center">
                  <span>Label Size: {labelWidthMm}mm × {labelHeightMm}mm</span>
                  <span>•</span>
                  <span>Items: {detailedSelectedItems.length}</span>
                  <span>•</span>
                  <span>Total Labels: {totalLabelsToPrint}</span>
                </div>
                <div className="mt-1.5 text-[10px] font-mono text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg flex items-center gap-1.5 justify-center">
                  <Printer className="w-3 h-3 shrink-0" />
                  <span>
                    Saved Barcode Printer: <strong>{savedBarcodePrinter}</strong>
                  </span>
                </div>
              </div>

              {/* Dedicated Barcode Label Printer Selector (Synced with Printer Settings & Persisted Separately) */}
              <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="barcode-generator-printer-select"
                    className="font-bold text-slate-800 flex items-center gap-1.5 text-[11px]"
                  >
                    <Printer className="w-3.5 h-3.5 text-purple-600" />
                    <span>Barcode Label Printer (Separate from Thermal Receipt):</span>
                  </label>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('settings')}
                      className="text-[10px] font-bold text-purple-700 hover:underline cursor-pointer"
                    >
                      Printer Settings →
                    </button>
                  )}
                </div>
                <select
                  id="barcode-generator-printer-select"
                  value={
                    detectedPrinters.some((p) => p.name === savedBarcodePrinter) ||
                    COMMON_BARCODE_LABEL_PRINTERS.some((p) => p.name === savedBarcodePrinter)
                      ? savedBarcodePrinter
                      : DEFAULT_BARCODE_PRINTER
                  }
                  onChange={(e) => handleSelectBarcodePrinter(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-purple-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-hidden focus:border-purple-600"
                >
                  {detectedPrinters.length > 0 && (
                    <optgroup label="Detected System Printers on This PC">
                      {detectedPrinters
                        .filter((p) => !isThermalReceiptPrinterName(p.name, savedThermalPrinter))
                        .map((p) => (
                          <option key={`bg-det-${p.name}`} value={p.name}>
                            {p.label}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  <optgroup label="Common Barcode Label Printers">
                    {COMMON_BARCODE_LABEL_PRINTERS.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                  {!detectedPrinters.some((p) => p.name === savedBarcodePrinter) &&
                    !COMMON_BARCODE_LABEL_PRINTERS.some((p) => p.name === savedBarcodePrinter) && (
                      <option value={savedBarcodePrinter}>{savedBarcodePrinter}</option>
                    )}
                </select>
                <div className="text-[10px] text-slate-500 flex items-center justify-between">
                  <span>Active Barcode Printer: <strong className="text-purple-800">{savedBarcodePrinter}</strong></span>
                  <span>80mm Thermal: <strong className="text-slate-600">{savedThermalPrinter}</strong></span>
                </div>
              </div>

              {/* Print Button */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  id="btn-print-barcode-labels"
                  onClick={handlePrint}
                  disabled={
                    detailedSelectedItems.length === 0 ||
                    detailedSelectedItems.some((it) => !it.barcode.trim()) ||
                    hasAnyDuplicateConflict
                  }
                  className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 shadow-md hover:shadow-indigo-500/25 transition-all cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>
                    Print {totalLabelsToPrint} Barcode Label{totalLabelsToPrint !== 1 ? 's' : ''}
                    {detailedSelectedItems.length > 1
                      ? ` (${detailedSelectedItems.length} Items)`
                      : ''}
                  </span>
                </button>

                <div className="text-center text-[10px] text-slate-400 flex items-center justify-center gap-1">
                  <Info className="w-3 h-3" />
                  <span>
                    Sends directly to saved Barcode Label Printer ({savedBarcodePrinter}) — never uses Thermal Receipt Printer.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
