import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Upload,
  ClipboardPaste,
  History,
  Plus,
  X,
  Sparkles,
  Check,
  AlertCircle,
  AlertTriangle,
  Barcode as BarcodeIcon,
  Save,
  UserPlus,
  CheckCircle2,
  Building2,
  Paperclip,
  SlidersHorizontal,
} from 'lucide-react';
import { Product, Supplier } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { idbStorage } from '../../services/idbStorage';
import { PurchaseAddItemModal, PurchaseFormItem } from '../Purchases/components/PurchaseAddItemModal';
import { BarcodePrintModal, BarcodePrintItem } from '../Purchases/components/BarcodePrintModal';
import {
  BillUploadModal,
  UploadedBillPayload,
  PendingAttachedBillData,
} from './components/BillUploadModal';
import { AiModelSettingsPanel } from './components/AiModelSettingsPanel';
import { QuickPasteBillModal } from './components/QuickPasteBillModal';
import { QuickPurchaseHistoryModal } from './components/QuickPurchaseHistoryModal';
import {
  QuickPurchaseRow,
  createEmptyQuickPurchaseRow,
  computeDueDateFromTerms,
  calculateQuickPurchaseRowAmounts,
  calculateQuickPurchaseTotals,
  buildPurchaseItemsForSave,
  generateBatchCode,
  createCompactBillPreviewDataUrl,
  buildAttachedBillMeta,
} from './utils/quickPurchaseHelpers';
import {
  MAIN_SHOWROOM_ID,
  getShopLocationOptions,
  resolveLocationName,
} from '../../utils/godownStockHelpers';

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getNowTimeFormatted(): string {
  const d = new Date();
  const hrs = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const ampm = hrs >= 12 ? 'PM' : 'AM';
  const h12 = hrs % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${ampm}`;
}

export const QuickPurchaseView: React.FC = () => {
  const { state, storage } = useStorage();
  const activeShopId = storage.getActiveShopId();
  const shopSettings = storage.getShopSettings(activeShopId);

  // Shop-scoped suppliers & products
  const shopSuppliers = useMemo(() => {
    const target = activeShopId || 'branch_1';
    return (state.suppliers || []).filter(
      (s) => (s.shopId || 'branch_1') === target && s.status !== 'inactive'
    );
  }, [state.suppliers, activeShopId]);

  const shopProducts = useMemo(() => {
    const target = activeShopId || 'branch_1';
    return (state.products || []).filter((p) => (p.shopId || 'branch_1') === target);
  }, [state.products, activeShopId]);

  const shopPurchases = useMemo(() => {
    const target = activeShopId || 'branch_1';
    return (state.purchases || []).filter((p) => (p.shopId || 'branch_1') === target);
  }, [state.purchases, activeShopId]);

  // Bill & PO Header Metadata
  const nextPoPreview = useMemo(() => {
    const year = new Date().getFullYear();
    const maxNum = (state.purchases || []).reduce((max, p) => {
      const m = (p.purchaseNumber || '').match(/PO-\d{4}-(\d+)/);
      return m ? Math.max(max, parseInt(m[1], 10)) : max;
    }, 0);
    const seq = Math.max((state.purchases || []).length + 19, maxNum + 1);
    return `PO-${year}-${String(seq).padStart(4, '0')}`;
  }, [state.purchases]);

  const defaultBillNumber = useMemo(() => {
    const year = new Date().getFullYear();
    const seq = shopPurchases.length + 1;
    return `BILL-${year}-${String(seq).padStart(4, '0')}`;
  }, [shopPurchases.length]);

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [supplierSearch, setSupplierSearch] = useState<string>('');
  const [supplierDropdownOpen, setSupplierDropdownOpen] = useState<boolean>(false);
  const [showAddSupplierInline, setShowAddSupplierInline] = useState<boolean>(false);
  const [newSupName, setNewSupName] = useState<string>('');
  const [newSupPhone, setNewSupPhone] = useState<string>('');
  const [newSupVat, setNewSupVat] = useState<string>('');

  const [poNumber, setPoNumber] = useState<string>('');
  const [entryDate, setEntryDate] = useState<string>(getTodayIso);
  const [billNumber, setBillNumber] = useState<string>(defaultBillNumber);
  const [billDate, setBillDate] = useState<string>(getTodayIso);
  const [billTime, setBillTime] = useState<string>(getNowTimeFormatted);
  const [paymentTerms, setPaymentTerms] = useState<string>('Due On Receipt');
  const [dueDate, setDueDate] = useState<string>(getTodayIso);
  const [currency, setCurrency] = useState<string>('BHD');
  const [targetLocationId, setTargetLocationId] = useState<string>(MAIN_SHOWROOM_ID);

  const locationOptions = useMemo(
    () =>
      getShopLocationOptions(state.godowns || [], {
        activeOnly: true,
        shopId: activeShopId || 'branch_1',
      }),
    [state.godowns, activeShopId]
  );

  // VAT & Barcode toolbar state
  const defaultShopVatOn =
    shopSettings?.vatEnabled !== false && shopSettings?.enableVat !== false;
  const [supplierVatOn, setSupplierVatOn] = useState<boolean>(defaultShopVatOn);
  const [vatPricingMode, setVatPricingMode] = useState<'exclusive' | 'inclusive'>('exclusive');
  const [autoBarcodeOn, setAutoBarcodeOn] = useState<boolean>(true);

  // Bulk warranty state (no auto-warranty by default)
  const [bulkWarrantyText, setBulkWarrantyText] = useState<string>('');
  const [sameWarrantyForAll, setSameWarrantyForAll] = useState<boolean>(false);

  // Editable spreadsheet rows (6 initial empty rows matching reference screenshot)
  const [rows, setRows] = useState<QuickPurchaseRow[]>(() =>
    Array.from({ length: 6 }, (_, i) =>
      createEmptyQuickPurchaseRow(i, defaultShopVatOn ? '10' : '0')
    )
  );

  // Delivery / Transport & Payment & Totals
  const [transportName, setTransportName] = useState<string>('');
  const [deliveryLocation, setDeliveryLocation] = useState<string>('');
  const [vehicleNumber, setVehicleNumber] = useState<string>('');
  const [deliveryDate, setDeliveryDate] = useState<string>(getTodayIso);
  const [transportNotes, setTransportNotes] = useState<string>('');

  const [paymentChoice, setPaymentChoice] = useState<'paid' | 'due' | 'partial'>('paid');
  const [paymentMethod, setPaymentMethod] = useState<string>('cash');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [paymentNotes, setPaymentNotes] = useState<string>('');

  const [orderDiscountInput, setOrderDiscountInput] = useState<string>('');
  const [shippingFreightInput, setShippingFreightInput] = useState<string>('');
  const [adjustmentInput, setAdjustmentInput] = useState<string>('');

  // Modals state
  const [billUploadModalOpen, setBillUploadModalOpen] = useState<boolean>(false);
  const [aiModelSettingsOpen, setAiModelSettingsOpen] = useState<boolean>(false);
  const [quickPasteModalOpen, setQuickPasteModalOpen] = useState<boolean>(false);
  const [historyModalOpen, setHistoryModalOpen] = useState<boolean>(false);
  // Kept strictly in React memory until user explicitly clicks Save Purchase (cleared on reset/unmount)
  const [pendingAttachedBill, setPendingAttachedBill] = useState<PendingAttachedBillData | null>(null);
  const [detectedSupplierTrn, setDetectedSupplierTrn] = useState<string>('');
  const [detectedSupplierPhone, setDetectedSupplierPhone] = useState<string>('');
  const [fullDetailsModalState, setFullDetailsModalState] = useState<{
    isOpen: boolean;
    targetRowIndex?: number;
    editingItem?: PurchaseFormItem | null;
  }>({ isOpen: false });
  const [barcodePrintData, setBarcodePrintData] = useState<{
    isOpen: boolean;
    purchaseNumber?: string;
    supplierName?: string;
    items: BarcodePrintItem[];
  }>({ isOpen: false, items: [] });

  const canModifyAiModels =
    storage.isSuperAdmin() ||
    storage.isAdmin() ||
    storage.hasSpecialPermission('modifyShopSettings');
  const aiExtractionSettings = storage.getAiExtractionSettings(activeShopId);

  // Inline searchable dropdown anchoring (rendered at fixed coords so never clipped by table scroll)
  const [activeDropdownRow, setActiveDropdownRow] = useState<number | null>(null);
  const [dropdownCoords, setDropdownCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward?: boolean;
  } | null>(null);
  const itemInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const dropdownContainerRef = useRef<HTMLDivElement>(null);
  const supplierBoxRef = useRef<HTMLDivElement>(null);

  // Feedback & duplicate-save guard
  const [validationError, setValidationError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const isSavingRef = useRef<boolean>(false);

  // Selected supplier object
  const selectedSupplier = useMemo<Supplier | undefined>(
    () => shopSuppliers.find((s) => s.id === selectedSupplierId),
    [shopSuppliers, selectedSupplierId]
  );

  // Filtered supplier dropdown list
  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.toLowerCase().trim();
    if (!q) return shopSuppliers.slice(0, 20);
    return shopSuppliers
      .filter(
        (s) =>
          (s.companyName || s.name || '').toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [shopSuppliers, supplierSearch]);

  // Live totals
  const totals = useMemo(
    () =>
      calculateQuickPurchaseTotals({
        rows,
        supplierVatOn,
        vatPricingMode,
        orderDiscountInput,
        shippingFreightInput,
        adjustmentInput,
        paymentChoice,
        paidAmountInput,
      }),
    [
      rows,
      supplierVatOn,
      vatPricingMode,
      orderDiscountInput,
      shippingFreightInput,
      adjustmentInput,
      paymentChoice,
      paidAmountInput,
    ]
  );

  // Close anchored dropdowns when clicking outside
  useEffect(() => {
    const handleOutsideMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (activeDropdownRow !== null) {
        const activeInput = itemInputRefs.current[activeDropdownRow];
        const insideInput = activeInput && activeInput.contains(target);
        const insideDropdown =
          dropdownContainerRef.current && dropdownContainerRef.current.contains(target);
        if (!insideInput && !insideDropdown) {
          setActiveDropdownRow(null);
          setDropdownCoords(null);
        }
      }
      if (supplierDropdownOpen && supplierBoxRef.current && !supplierBoxRef.current.contains(target)) {
        setSupplierDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [activeDropdownRow, supplierDropdownOpen]);

  // Reposition active item dropdown on scroll/resize
  const openItemDropdownForRow = (rowIdx: number) => {
    const inputEl = itemInputRefs.current[rowIdx];
    if (!inputEl) {
      setActiveDropdownRow(rowIdx);
      return;
    }
    const rect = inputEl.getBoundingClientRect();
    const viewportHeight = window.innerHeight || 800;
    const spaceBelow = viewportHeight - rect.bottom;
    const openUpward = spaceBelow < 290 && rect.top > 290;
    setDropdownCoords({
      top: openUpward ? Math.max(8, rect.top - 295) : rect.bottom + 4,
      left: Math.min(rect.left, Math.max(8, (window.innerWidth || 1200) - 470)),
      width: Math.max(430, Math.min(520, rect.width + 180)),
      openUpward,
    });
    setActiveDropdownRow(rowIdx);
  };

  // Filtered products for currently opened row dropdown
  const dropdownProducts = useMemo(() => {
    if (activeDropdownRow === null) return [];
    const activeRow = rows[activeDropdownRow];
    const q = (activeRow?.name || '').toLowerCase().trim();
    if (!q) return shopProducts.slice(0, 25);
    return shopProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.sku && p.sku.toLowerCase().includes(q)) ||
          (p.code && p.code.toLowerCase().includes(q)) ||
          (p.brand && p.brand.toLowerCase().includes(q))
      )
      .slice(0, 25);
  }, [activeDropdownRow, rows, shopProducts]);

  // Payment terms -> auto-update Due Date
  const handlePaymentTermsChange = (nextTerms: string) => {
    setPaymentTerms(nextTerms);
    setDueDate(computeDueDateFromTerms(billDate, nextTerms));
  };

  const handleBillDateChange = (nextDate: string) => {
    setBillDate(nextDate);
    setDueDate(computeDueDateFromTerms(nextDate, paymentTerms));
  };

  // Inline Add Supplier
  const handleCreateInlineSupplier = () => {
    const cleanName = newSupName.trim();
    if (!cleanName) {
      setValidationError('Please enter Supplier Company Name.');
      return;
    }
    const created = storage.addSupplier({
      companyName: cleanName,
      name: cleanName,
      contactPerson: cleanName,
      address: '',
      phone: newSupPhone.trim() || 'N/A',
      vatNumber: newSupVat.trim() || undefined,
      shopId: activeShopId,
      status: 'active',
    });
    setSelectedSupplierId(created.id);
    setSupplierSearch(created.companyName || created.name || cleanName);
    setShowAddSupplierInline(false);
    setNewSupName('');
    setNewSupPhone('');
    setNewSupVat('');
    setValidationError(null);
    setStatusNotice(`Supplier "${created.companyName}" selected.`);
  };

  // Row mutation helper
  const updateRow = (rowIdx: number, patch: Partial<QuickPurchaseRow>) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== rowIdx) return r;
        const next = { ...r, ...patch };
        // Enforce bulk warranty if locked on and row wasn't manually diverged
        return next;
      })
    );
  };

  // Select existing catalog product for a row
  const handleSelectCatalogProductForRow = (rowIdx: number, prod: Product) => {
    const existingBarcode = (prod.barcode || prod.code || '').trim();
    setRows((prev) => {
      const updated = prev.map((r, i) => {
        if (i !== rowIdx) return r;
        return {
          ...r,
          productId: prod.id,
          existingProductBarcode: existingBarcode || undefined,
          existingProductSellingPrice: prod.sellingPrice,
          name: prod.name,
          category: (prod.category as any) || 'accessories',
          barcode: existingBarcode || r.barcode,
          sku: prod.sku || prod.code || r.sku,
          unit: (prod.unit || 'PCS').toUpperCase(),
          purchaseCostInput:
            typeof prod.costPrice === 'number' && prod.costPrice > 0
              ? prod.costPrice.toFixed(3)
              : typeof prod.purchasePrice === 'number' && prod.purchasePrice > 0
              ? prod.purchasePrice.toFixed(3)
              : r.purchaseCostInput,
          // Keep existing Sale Price if > 0; NEVER overwrite existing Sale Price with Purchase Cost
          salePriceInput:
            typeof prod.sellingPrice === 'number' && prod.sellingPrice > 0
              ? prod.sellingPrice.toFixed(3)
              : '',
          warranty: sameWarrantyForAll ? bulkWarrantyText : r.warranty,
          quantity: r.quantity > 0 ? r.quantity : 1,
          quantityInput: r.quantity > 0 ? String(r.quantity) : '1',
          matchStatus: 'existing_name' as const,
          matchConfidence: 'high' as const,
          uncertaintyReason: null,
        };
      });
      // Ensure at least one trailing blank row stays available
      const hasBlank = updated.some((r) => !r.name.trim());
      if (!hasBlank) {
        updated.push(createEmptyQuickPurchaseRow(updated.length, supplierVatOn ? '10' : '0'));
      }
      return updated;
    });
    setActiveDropdownRow(null);
    setDropdownCoords(null);
    setValidationError(null);
  };

  // Handle Enter key on ITEM input (barcode scan quick match)
  const handleItemInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number) => {
    if (e.key === 'Escape') {
      setActiveDropdownRow(null);
      setDropdownCoords(null);
      return;
    }
    if (e.key === 'Enter') {
      const typed = (rows[rowIdx]?.name || '').trim().toLowerCase();
      if (!typed) return;
      const exactMatch = shopProducts.find(
        (p) =>
          (p.barcode && p.barcode.trim().toLowerCase() === typed) ||
          (p.sku && p.sku.trim().toLowerCase() === typed) ||
          (p.code && p.code.trim().toLowerCase() === typed)
      );
      if (exactMatch) {
        e.preventDefault();
        handleSelectCatalogProductForRow(rowIdx, exactMatch);
      }
    }
  };

  // Auto-generate barcode for a single row (ONLY when no existing product barcode exists)
  const handleAutoBarcodeRow = (rowIdx: number) => {
    const row = rows[rowIdx];
    if (!row) return;
    if (row.existingProductBarcode) {
      setStatusNotice('Existing product already has a saved barcode and was preserved.');
      return;
    }
    const excludeBarcodes = rows
      .filter((_, idx) => idx !== rowIdx)
      .map((r) => r.barcode)
      .filter(Boolean);
    const fresh = storage.generateUniqueBarcode('200', excludeBarcodes);
    updateRow(rowIdx, { barcode: fresh });
  };

  // Auto Code All: generates unique barcodes ONLY for named rows missing barcodes (preserves existing barcodes!)
  const handleAutoCodeAll = () => {
    const usedInTable = rows.map((r) => r.barcode).filter(Boolean);
    let generatedCount = 0;
    setRows((prev) =>
      prev.map((r) => {
        if (!r.name.trim()) return r;
        if (r.existingProductBarcode || r.barcode.trim()) {
          return r;
        }
        const fresh = storage.generateUniqueBarcode('200', usedInTable);
        usedInTable.push(fresh);
        generatedCount++;
        return { ...r, barcode: fresh };
      })
    );
    setStatusNotice(
      generatedCount > 0
        ? `Generated unique barcodes for ${generatedCount} item(s). Existing product barcodes were preserved.`
        : 'All items already have barcodes assigned.'
    );
  };

  // VAT bulk controls
  const handleToggleSupplierVat = () => {
    const next = !supplierVatOn;
    setSupplierVatOn(next);
    if (!next) {
      setRows((prev) => prev.map((r) => ({ ...r, vatRate: '0' })));
    }
  };

  const handleSetAllRowsVat = (rate: '10' | '0') => {
    if (rate === '10' && !supplierVatOn) {
      setSupplierVatOn(true);
    }
    setRows((prev) => prev.map((r) => ({ ...r, vatRate: rate })));
  };

  // Bulk Warranty controls
  const handleApplySameWarrantyAll = (checked: boolean, textOverride?: string) => {
    const txt = textOverride !== undefined ? textOverride : bulkWarrantyText;
    setSameWarrantyForAll(checked);
    if (checked) {
      setRows((prev) => prev.map((r) => ({ ...r, warranty: txt })));
    }
  };

  const handleBulkWarrantyTextChange = (val: string) => {
    setBulkWarrantyText(val);
    if (sameWarrantyForAll) {
      setRows((prev) => prev.map((r) => ({ ...r, warranty: val })));
    }
  };

  // Add Item (Full Details) Modal callbacks
  const openFullDetailsForRow = (rowIdx?: number) => {
    setActiveDropdownRow(null);
    setDropdownCoords(null);
    let editingItem: PurchaseFormItem | null = null;
    if (rowIdx !== undefined && rows[rowIdx]?.name.trim()) {
      const r = rows[rowIdx];
      editingItem = {
        productId: r.productId,
        name: r.name,
        category: r.category,
        costPrice: parseFloat(r.purchaseCostInput) || 0,
        sellingPrice: parseFloat(r.salePriceInput) || 0,
        quantity: r.quantity || 1,
        barcode: r.barcode,
        sku: r.sku,
        description: r.description,
        warranty: r.warranty,
        vatRate: r.vatRate,
        imeis: r.imeis?.join('\n') || r.serialNo,
      };
    }
    setFullDetailsModalState({
      isOpen: true,
      targetRowIndex: rowIdx,
      editingItem,
    });
  };

  const handleSaveFromFullDetailsModal = (item: PurchaseFormItem) => {
    const targetIdx = fullDetailsModalState.targetRowIndex;
    const linkedProd = item.productId
      ? shopProducts.find((p) => p.id === item.productId)
      : undefined;
    const existingBarcode = (linkedProd?.barcode || linkedProd?.code || '').trim() || undefined;

    const newRowData: QuickPurchaseRow = {
      rowId:
        targetIdx !== undefined && rows[targetIdx]
          ? rows[targetIdx].rowId
          : `qpr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: item.productId,
      existingProductBarcode: existingBarcode,
      existingProductSellingPrice: linkedProd?.sellingPrice,
      name: item.name,
      category: item.category,
      barcode: existingBarcode || item.barcode || '',
      sku: item.sku || '',
      serialNo: item.imeis || '',
      warranty:
        sameWarrantyForAll && !item.warranty
          ? bulkWarrantyText
          : item.warranty || '',
      batchNo:
        targetIdx !== undefined && rows[targetIdx]
          ? rows[targetIdx].batchNo
          : generateBatchCode(rows.length),
      quantity: item.quantity || 1,
      quantityInput: String(item.quantity || 1),
      unit: 'PCS',
      purchaseCostInput: item.costPrice >= 0 ? item.costPrice.toFixed(3) : '',
      salePriceInput: item.sellingPrice > 0 ? item.sellingPrice.toFixed(3) : '',
      discountInput: '',
      vatRate: item.vatRate || (supplierVatOn ? '10' : '0'),
      description: item.description,
      imeis: item.imeis
        ? item.imeis
            .split(/[\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
      matchStatus: item.productId ? 'existing_name' : 'new_item',
    };

    setRows((prev) => {
      let next: QuickPurchaseRow[];
      if (targetIdx !== undefined && prev[targetIdx]) {
        next = prev.map((r, i) => (i === targetIdx ? newRowData : r));
      } else {
        const firstEmpty = prev.findIndex((r) => !r.name.trim());
        if (firstEmpty >= 0) {
          next = prev.map((r, i) => (i === firstEmpty ? newRowData : r));
        } else {
          next = [...prev, newRowData];
        }
      }
      if (!next.some((r) => !r.name.trim())) {
        next.push(createEmptyQuickPurchaseRow(next.length, supplierVatOn ? '10' : '0'));
      }
      return next;
    });
  };

  // Apply extracted bill data from BillUploadModal (temp scan bytes purged; optional PO attachment kept in React memory only until Save Purchase)
  const handleApplyUploadedBill = (payload: UploadedBillPayload) => {
    if (payload.billNumber) setBillNumber(payload.billNumber);
    if (payload.billDate) {
      setBillDate(payload.billDate);
      setDueDate(computeDueDateFromTerms(payload.billDate, paymentTerms));
    }
    if (payload.vatRateDetected === 0) {
      setSupplierVatOn(false);
    } else if (payload.vatRateDetected === 10) {
      setSupplierVatOn(true);
    }
    if (payload.isVatInclusive !== null) {
      setVatPricingMode(payload.isVatInclusive ? 'inclusive' : 'exclusive');
    }
    if (payload.overallDiscount && payload.overallDiscount > 0) {
      setOrderDiscountInput(payload.overallDiscount.toFixed(3));
    }
    if (payload.shippingFreight && payload.shippingFreight > 0) {
      setShippingFreightInput(payload.shippingFreight.toFixed(3));
    }
    if (payload.supplierTrn) {
      setDetectedSupplierTrn(payload.supplierTrn);
    }
    if (payload.supplierPhone) {
      setDetectedSupplierPhone(payload.supplierPhone);
    }
    if (payload.attachBillForPoSave) {
      setPendingAttachedBill(payload.attachBillForPoSave);
    }

    // Try matching supplier name safely to an existing supplier without duplicating
    if (payload.supplierName) {
      const cleanSup = payload.supplierName.trim().toLowerCase();
      const matchedSup = shopSuppliers.find(
        (s) =>
          (s.companyName || '').trim().toLowerCase() === cleanSup ||
          (s.name || '').trim().toLowerCase() === cleanSup ||
          (s.companyName || '').toLowerCase().includes(cleanSup) ||
          cleanSup.includes((s.companyName || '').toLowerCase())
      );
      if (matchedSup) {
        setSelectedSupplierId(matchedSup.id);
        setSupplierSearch(matchedSup.companyName || matchedSup.name);
      } else {
        setSupplierSearch(payload.supplierName);
      }
    }

    if (payload.rows.length > 0) {
      const incoming = payload.rows.map((r, i) => ({
        ...r,
        batchNo: generateBatchCode(i),
        // CRITICAL: Never auto-fill Sale Price or Warranty from AI extraction
        salePriceInput: '',
        warranty: sameWarrantyForAll ? bulkWarrantyText : '',
      }));
      setRows((prev) => {
        const nonEmptyExisting = payload.replaceExistingRows
          ? []
          : prev.filter((r) => r.name.trim().length > 0);
        const merged = [...nonEmptyExisting, ...incoming].map((r, i) => ({
          ...r,
          batchNo: r.batchNo || generateBatchCode(i),
        }));
        while (merged.length < 6) {
          merged.push(createEmptyQuickPurchaseRow(merged.length, supplierVatOn ? '10' : '0'));
        }
        return merged;
      });
      const flaggedCount = payload.rows.filter(
        (r) =>
          r.matchConfidence === 'low' ||
          !r.quantity ||
          r.quantity <= 0 ||
          r.purchaseCostInput === ''
      ).length;
      const sourceLabel =
        payload.sourceFileNames.length > 0
          ? ` from ${payload.sourceFileNames.length} file(s)`
          : '';
      const modelNote = payload.modelUsed ? ` via ${payload.modelUsed}` : '';
      const attachNote = payload.attachBillForPoSave
        ? ' Original bill queued for attachment on Save.'
        : ' Temporary scan cleared.';
      setStatusNotice(
        `Applied ${payload.rows.length} extracted item(s)${sourceLabel}${modelNote}.${attachNote} Sale Price & Warranty remain empty for manual entry.${
          flaggedCount > 0 ? ` ${flaggedCount} row(s) flagged for review.` : ''
        }`
      );
    } else if (payload.attachBillForPoSave) {
      setStatusNotice(
        `Bill file "${payload.attachBillForPoSave.fileName}" queued for attachment on Save. Enter items manually below.`
      );
    } else {
      setStatusNotice('No line items were extracted. Enter items manually below.');
    }
    setValidationError(null);
  };

  // Apply pasted lines from QuickPasteBillModal
  const handleApplyPastedRows = (pasted: QuickPurchaseRow[], replaceExisting: boolean) => {
    setRows((prev) => {
      const base = replaceExisting ? [] : prev.filter((r) => r.name.trim().length > 0);
      const merged = [...base, ...pasted].map((r, i) => ({
        ...r,
        quantityInput: r.quantityInput ?? (r.quantity > 0 ? String(r.quantity) : '1'),
        batchNo: generateBatchCode(i),
        warranty: sameWarrantyForAll ? bulkWarrantyText : r.warranty,
      }));
      while (merged.length < 6) {
        merged.push(createEmptyQuickPurchaseRow(merged.length, supplierVatOn ? '10' : '0'));
      }
      return merged;
    });
    setStatusNotice(`Inserted ${pasted.length} item(s) from Quick Paste Bill.`);
  };

  // Duplicate barcode check across table & shop catalog
  const getRowBarcodeDuplicateError = (rowIdx: number, barcodeVal: string): string | null => {
    const clean = barcodeVal.trim();
    if (!clean) return null;
    const row = rows[rowIdx];
    const cleanLower = clean.toLowerCase();
    const siblingConflict = rows.some(
      (other, idx) =>
        idx !== rowIdx &&
        other.name.trim().length > 0 &&
        other.barcode.trim().toLowerCase() === cleanLower &&
        !(row?.productId && other.productId === row.productId)
    );
    if (siblingConflict) {
      return 'Duplicate barcode in another row.';
    }
    const excludeIds = row?.productId ? [row.productId] : undefined;
    if (!storage.isBarcodeUnique(clean, excludeIds, activeShopId)) {
      return 'Barcode already exists in another shop product.';
    }
    return null;
  };

  const resetFormAfterSave = () => {
    setRows(
      Array.from({ length: 6 }, (_, i) =>
        createEmptyQuickPurchaseRow(i, supplierVatOn ? '10' : '0')
      )
    );
    setOrderDiscountInput('');
    setShippingFreightInput('');
    setAdjustmentInput('');
    setPaidAmountInput('');
    setPaymentNotes('');
    setTransportName('');
    setDeliveryLocation('');
    setVehicleNumber('');
    setTransportNotes('');
    setPoNumber('');
    setTargetLocationId(MAIN_SHOWROOM_ID);
    setPendingAttachedBill(null);
    setDetectedSupplierTrn('');
    setDetectedSupplierPhone('');
    const nextIdx = shopPurchases.length + 2;
    setBillNumber(`BILL-${new Date().getFullYear()}-${String(nextIdx).padStart(4, '0')}`);
    setValidationError(null);
  };

  // Core Save Purchase Routine (shared by Save Purchase & Save + Generate Barcode)
  const handleSaveQuickPurchase = async (openBarcodeAfterSave: boolean) => {
    if (isSavingRef.current) return;
    setValidationError(null);

    const validRows = rows.filter((r) => r.name.trim().length > 0);
    if (validRows.length === 0) {
      setValidationError('Please add at least one product item before saving this purchase.');
      return;
    }

    // Resolve supplier: either selected supplier or match/create from typed supplierSearch
    let supplierObj = selectedSupplier;
    const typedSupName = supplierSearch.trim();
    if (!supplierObj && typedSupName) {
      const existingByName = shopSuppliers.find(
        (s) =>
          (s.companyName || '').trim().toLowerCase() === typedSupName.toLowerCase() ||
          (s.name || '').trim().toLowerCase() === typedSupName.toLowerCase()
      );
      supplierObj =
        existingByName ||
        storage.addSupplier({
          companyName: typedSupName,
          name: typedSupName,
          contactPerson: typedSupName,
          address: '',
          phone: detectedSupplierPhone.trim() || 'N/A',
          vatNumber: detectedSupplierTrn.trim() || undefined,
          shopId: activeShopId,
          status: 'active',
        });
      setSelectedSupplierId(supplierObj.id);
    }

    if (!supplierObj) {
      setValidationError('Please select or add a Supplier before saving.');
      return;
    }

    // Validate quantities, costs & barcodes before mutating storage
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.name.trim()) continue;
      if (!r.quantity || r.quantity < 1) {
        setValidationError(`Row #${i + 1} ("${r.name}"): Quantity must be at least 1.`);
        return;
      }
      const costParsed = parseFloat(r.purchaseCostInput);
      if (r.purchaseCostInput === '' || isNaN(costParsed) || costParsed < 0) {
        setValidationError(
          `Row #${i + 1} ("${r.name}"): Please enter a valid Purchase Cost (0.000 or higher).`
        );
        return;
      }
      if (r.barcode.trim()) {
        const dupMsg = getRowBarcodeDuplicateError(i, r.barcode);
        if (dupMsg) {
          setValidationError(`Row #${i + 1} ("${r.name}"): ${dupMsg}`);
          return;
        }
      }
    }

    // If Auto Barcode ON, assign unique barcodes ONLY to new/barcodeless items right before saving
    const usedBarcodes = rows.map((r) => r.barcode).filter(Boolean);
    const preparedRows = rows.map((r) => {
      if (!r.name.trim()) return r;
      if (r.existingProductBarcode) {
        return { ...r, barcode: r.existingProductBarcode };
      }
      if (!r.barcode.trim() && autoBarcodeOn) {
        const fresh = storage.generateUniqueBarcode('200', usedBarcodes);
        usedBarcodes.push(fresh);
        return { ...r, barcode: fresh };
      }
      return r;
    });

    isSavingRef.current = true;
    setIsSaving(true);

    try {
      const finalItems = buildPurchaseItemsForSave({
        rows: preparedRows,
        supplierVatOn,
        vatPricingMode,
      });

      const finalTotals = calculateQuickPurchaseTotals({
        rows: preparedRows,
        supplierVatOn,
        vatPricingMode,
        orderDiscountInput,
        shippingFreightInput,
        adjustmentInput,
        paymentChoice,
        paidAmountInput,
      });

      const datePart = billDate || entryDate || getTodayIso();
      const timePart = new Date().toTimeString().slice(0, 5);
      const poDateStr = `${datePart} ${timePart}`;

      let attachedBillMeta: ReturnType<typeof buildAttachedBillMeta> | undefined;
      if (pendingAttachedBill) {
        const attachmentId = `qp_bill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const uploadedAt = new Date().toISOString();
        await idbStorage.savePurchaseAttachment({
          id: attachmentId,
          fileName: pendingAttachedBill.fileName,
          mimeType: pendingAttachedBill.mimeType,
          fileSize: pendingAttachedBill.fileSize,
          dataUrl: pendingAttachedBill.dataUrl,
          uploadedAt,
        });
        const previewDataUrl = await createCompactBillPreviewDataUrl(
          pendingAttachedBill.dataUrl,
          pendingAttachedBill.mimeType
        );
        attachedBillMeta = buildAttachedBillMeta({
          id: attachmentId,
          fileName: pendingAttachedBill.fileName,
          mimeType: pendingAttachedBill.mimeType,
          fileSize: pendingAttachedBill.fileSize,
          uploadedAt,
          previewDataUrl,
          extractedSupplierName: pendingAttachedBill.extractedSupplierName ?? (supplierObj.companyName || supplierObj.name),
          extractedBillNumber: pendingAttachedBill.extractedBillNumber ?? (billNumber.trim() || null),
          extractedBillDate: pendingAttachedBill.extractedBillDate ?? (datePart || null),
        });
      }

      const selectedLocationName = resolveLocationName(targetLocationId, state.godowns || []);

      const savedPO = storage.addPurchase({
        shopId: activeShopId,
        supplierId: supplierObj.id,
        supplierName: supplierObj.companyName || supplierObj.name,
        supplierInvoiceNo: billNumber.trim() || nextPoPreview,
        poNumber: poNumber.trim() || undefined,
        date: poDateStr,
        dueDate: dueDate || datePart,
        paymentTerms,
        currency,
        targetLocationId,
        targetLocationName: selectedLocationName,
        vatPricingMode,
        discountAmount: finalTotals.orderDiscount,
        shippingCost: finalTotals.shippingFreight,
        adjustmentAmount: finalTotals.adjustment,
        transportName: transportName.trim() || undefined,
        deliveryLocation: deliveryLocation.trim() || undefined,
        vehicleNumber: vehicleNumber.trim() || undefined,
        deliveryDate: deliveryDate || undefined,
        createdVia: 'quick_purchase',
        attachedBill: attachedBillMeta ?? null,
        items: finalItems as any,
        subtotal: finalTotals.netSubtotalAfterOrderDiscount,
        taxAmount: finalTotals.finalVatTotal,
        grandTotal: finalTotals.grandTotal,
        paidAmount: finalTotals.paidAmount,
        dueAmount: finalTotals.dueAmount,
        paymentStatus: finalTotals.paymentStatus,
        paymentMethod,
        notes: [paymentNotes.trim(), transportNotes.trim()].filter(Boolean).join(' • ') || undefined,
      });

      if (openBarcodeAfterSave) {
        const printItems: BarcodePrintItem[] = (savedPO.items || []).map((it) => ({
          productId: it.productId,
          name: it.productName || it.name || 'Item',
          sku: it.sku,
          barcode: it.barcode || '',
          sellingPrice: it.sellingPrice || 0,
          purchaseQuantity: it.quantity || 1,
          // Exact 1 barcode label per purchased quantity (e.g., Qty 10 = 10 labels)
          labelQuantity: Math.max(1, it.quantity || 1),
          category: typeof it.category === 'string' ? it.category : undefined,
        }));
        setBarcodePrintData({
          isOpen: true,
          purchaseNumber: savedPO.purchaseNumber,
          supplierName: savedPO.supplierName,
          items: printItems,
        });
      }

      setStatusNotice(
        `Quick Purchase ${savedPO.purchaseNumber} saved (${formatBHD(savedPO.grandTotal)}). Inventory & supplier ledger updated.`
      );
      resetFormAfterSave();
    } catch (err: any) {
      setValidationError(err?.message || 'Failed to save purchase. Please verify all inputs.');
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full space-y-3.5 pb-6">
      {/* =================================================================== */}
      {/* TOP BAR: TITLE + AI BILL UPLOAD / QUICK PASTE / HISTORY             */}
      {/* =================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Quick Purchase
          </h1>
          <span className="text-xs font-medium text-slate-500">
            Tab #1 &middot; Manual entry or temporary AI supplier bill scan (PDF / PNG / JPG)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBillUploadModalOpen(true)}
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer transition-all whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Upload Supplier Bill (AI Auto-Fill)</span>
          </button>

          <button
            type="button"
            onClick={() => setQuickPasteModalOpen(true)}
            className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer transition-all whitespace-nowrap shrink-0"
          >
            <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
            <span>Quick Paste Bill</span>
          </button>

          <button
            type="button"
            onClick={() => setHistoryModalOpen(true)}
            className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all whitespace-nowrap shrink-0"
          >
            <History className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            <span>Purchase History</span>
          </button>

          <button
            type="button"
            onClick={() => setAiModelSettingsOpen(true)}
            className="h-9 px-3 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all whitespace-nowrap shrink-0"
            title="View or configure the 4-model Gemini backup order"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>AI Models</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {pendingAttachedBill && (
        <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Paperclip className="w-4 h-4 text-indigo-600 shrink-0" />
            <span className="truncate">
              Bill file queued in memory to attach on Save Purchase: <strong>{pendingAttachedBill.fileName}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPendingAttachedBill(null)}
            className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-rose-700 text-[11px] font-bold cursor-pointer shrink-0"
          >
            Remove
          </button>
        </div>
      )}

      {validationError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{validationError}</span>
          </div>
          <button
            type="button"
            onClick={() => setValidationError(null)}
            className="p-1 text-rose-500 hover:text-rose-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {statusNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="p-1 text-emerald-600 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUPPLIER, PO, BILL NUMBER & PAYMENT TERMS HEADER CARD               */}
      {/* =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 lg:p-5">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4 lg:gap-5">
          {/* Left: Supplier Search + Add Supplier */}
          <div className="xl:col-span-5 space-y-2" ref={supplierBoxRef}>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                Search Supplier by Name/Phone <span className="text-rose-600">*</span>
              </label>
              <button
                type="button"
                onClick={() => setShowAddSupplierInline((v) => !v)}
                className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Supplier</span>
              </button>
            </div>

            <div className="relative">
              <input
                type="text"
                value={supplierSearch}
                onFocus={() => setSupplierDropdownOpen(true)}
                onChange={(e) => {
                  setSupplierSearch(e.target.value);
                  setSelectedSupplierId('');
                  setSupplierDropdownOpen(true);
                }}
                placeholder="Type supplier name or phone..."
                className="w-full h-10 px-3.5 bg-slate-50 focus:bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-sm font-semibold text-slate-900 focus:outline-hidden"
              />
              {supplierDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 z-40 bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {filteredSuppliers.length === 0 ? (
                    <div className="p-3 text-xs text-slate-500 flex items-center justify-between">
                      <span>No matching supplier</span>
                      <button
                        type="button"
                        onClick={() => {
                          setNewSupName(supplierSearch);
                          setShowAddSupplierInline(true);
                          setSupplierDropdownOpen(false);
                        }}
                        className="text-blue-600 font-bold hover:underline cursor-pointer"
                      >
                        + Create "{supplierSearch}"
                      </button>
                    </div>
                  ) : (
                    filteredSuppliers.map((sup) => (
                      <button
                        key={sup.id}
                        type="button"
                        onClick={() => {
                          setSelectedSupplierId(sup.id);
                          setSupplierSearch(sup.companyName || sup.name);
                          setSupplierDropdownOpen(false);
                        }}
                        className="w-full text-left px-3 py-2.5 hover:bg-blue-50 flex items-center justify-between text-xs cursor-pointer"
                      >
                        <div>
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            <span>{sup.companyName || sup.name}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {sup.phone || 'No Phone'} {sup.vatNumber ? `• TRN: ${sup.vatNumber}` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono font-bold text-slate-500 tabular-nums">
                          Due: {formatBHD(sup.dueBalance || 0)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {selectedSupplier && (
              <div className="text-xs text-emerald-700 font-semibold flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>Selected: {selectedSupplier.companyName}</span>
                {selectedSupplier.dueBalance > 0 && (
                  <span className="text-amber-700 font-mono tabular-nums">
                    (Current Due: {formatBHD(selectedSupplier.dueBalance)})
                  </span>
                )}
              </div>
            )}

            {showAddSupplierInline && (
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2">
                <div className="text-xs font-extrabold text-blue-900 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Quick Create Supplier</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newSupName}
                    onChange={(e) => setNewSupName(e.target.value)}
                    placeholder="Company / Supplier Name *"
                    className="h-9 px-3 bg-white border border-blue-200 rounded-lg text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={newSupPhone}
                    onChange={(e) => setNewSupPhone(e.target.value)}
                    placeholder="Phone Number"
                    className="h-9 px-3 bg-white border border-blue-200 rounded-lg text-xs font-mono"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={newSupVat}
                    onChange={(e) => setNewSupVat(e.target.value)}
                    placeholder="Supplier TRN / VAT # (optional)"
                    className="flex-1 h-9 px-3 bg-white border border-blue-200 rounded-lg text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleCreateInlineSupplier}
                    className="h-9 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddSupplierInline(false)}
                    className="h-9 px-2.5 text-slate-600 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Center: PO No. & Entry Date */}
          <div className="xl:col-span-2 space-y-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                PO No. (Ref)
              </label>
              <input
                type="text"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                placeholder={`Auto (${nextPoPreview})`}
                className="w-full h-10 px-3 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-800 focus:outline-hidden focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Entry Date
              </label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full h-10 px-3 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-sm font-mono font-semibold text-slate-800 focus:outline-hidden focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Receive Into Location
              </label>
              <select
                value={targetLocationId}
                onChange={(e) => setTargetLocationId(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-hidden focus:border-blue-500"
              >
                {locationOptions.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}{loc.isMainShowroom ? ' (Default)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right: Bill Number, Bill Date, Time, Payment Terms, Due Date, Currency */}
          <div className="md:col-span-2 xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Supplier Bill / Invoice Number
              </label>
              <input
                type="text"
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                placeholder="Supplier Invoice / Bill #"
                className="w-full h-10 px-3 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Bill Date
              </label>
              <input
                type="date"
                value={billDate}
                onChange={(e) => handleBillDateChange(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-xs font-mono font-semibold text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Time
              </label>
              <input
                type="text"
                value={billTime}
                onChange={(e) => setBillTime(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-xs font-mono font-semibold text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Payment Terms
              </label>
              <select
                value={paymentTerms}
                onChange={(e) => handlePaymentTermsChange(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
              >
                <option value="Due On Receipt">Due On Receipt</option>
                <option value="Cash on Delivery">Cash on Delivery</option>
                <option value="Net 7 Days">Net 7 Days</option>
                <option value="Net 15 Days">Net 15 Days</option>
                <option value="Net 30 Days">Net 30 Days</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold text-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Currency
                </label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                >
                  <option value="BHD">BHD (د.ب)</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* BARCODE & VAT TOOLBAR                                               */}
      {/* =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Left: Auto Barcode Toggle & Auto Code All */}
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-bold text-slate-700 flex items-center gap-1.5">
            <BarcodeIcon className="w-4 h-4 text-indigo-600" />
            <span>Barcode:</span>
          </span>

          <button
            type="button"
            onClick={() => setAutoBarcodeOn((v) => !v)}
            className={`px-3 py-1 rounded-full font-extrabold text-[11px] border transition-colors cursor-pointer ${
              autoBarcodeOn
                ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                : 'bg-slate-100 text-slate-600 border-slate-300'
            }`}
          >
            Auto Barcode: {autoBarcodeOn ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={handleAutoCodeAll}
            className="px-3 py-1 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-[11px] font-extrabold flex items-center gap-1 shadow-2xs cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            <span>Auto Code All</span>
          </button>
        </div>

        {/* Right: Supplier VAT, Cost Pricing Mode (Excl/Incl), All Rows VAT Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSupplierVat}
            className={`px-3 py-1 rounded-xl text-[11px] font-extrabold border cursor-pointer transition-colors ${
              supplierVatOn
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-slate-100 text-slate-600 border-slate-300'
            }`}
          >
            % Supplier VAT: {supplierVatOn ? 'ON (10%)' : 'OFF (0%)'}
          </button>

          <div className="flex items-center bg-slate-100 rounded-xl p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setVatPricingMode('exclusive')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                vatPricingMode === 'exclusive'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Cost Excl. VAT
            </button>
            <button
              type="button"
              onClick={() => setVatPricingMode('inclusive')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                vatPricingMode === 'inclusive'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Cost Incl. VAT
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleSetAllRowsVat('10')}
            className="px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold cursor-pointer"
          >
            ✓ All Rows VAT ON (10%)
          </button>

          <button
            type="button"
            onClick={() => handleSetAllRowsVat('0')}
            className="px-2.5 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-extrabold cursor-pointer"
          >
            × No VAT (0%)
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* BULK WARRANTY BAR                                                   */}
      {/* =================================================================== */}
      <div className="bg-amber-50/70 rounded-2xl border border-amber-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <span className="font-extrabold text-amber-900 shrink-0">Bulk Warranty:</span>
          <input
            type="text"
            value={bulkWarrantyText}
            onChange={(e) => handleBulkWarrantyTextChange(e.target.value)}
            placeholder="Type warranty e.g. 1 Year, 6 Months (blank = none)"
            className="w-full sm:w-72 px-3 py-1.5 bg-white border border-amber-300 focus:border-amber-500 rounded-xl text-xs font-medium text-slate-900 focus:outline-hidden"
          />
          <label className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 rounded-xl font-bold text-amber-900 cursor-pointer select-none hover:bg-amber-100/50">
            <input
              type="checkbox"
              checked={sameWarrantyForAll}
              onChange={(e) => handleApplySameWarrantyAll(e.target.checked)}
              className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
            />
            <span>Mark Same Warranty for All Items</span>
          </label>
        </div>

        <span className="text-[11px] font-medium text-amber-800">
          No auto-warranty — only manually typed or marked warranty applies
        </span>
      </div>

      {/* =================================================================== */}
      {/* SPREADSHEET ITEM ENTRY TABLE (FULL-WIDTH RESPONSIVE)                */}
      {/* =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[1260px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-600 tracking-wide">
              <tr>
                <th className="py-3 px-2 w-10 text-center">#</th>
                <th className="py-3 px-2.5 min-w-[260px] w-[24%]">ITEM / PRODUCT</th>
                <th className="py-3 px-2 w-44">
                  <div className="flex items-center justify-between gap-1.5">
                    <div>
                      <div>BARCODE</div>
                      <div className="text-[9px] text-indigo-600 font-bold">AUTO / MANUAL</div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAutoCodeAll}
                      className="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-extrabold cursor-pointer whitespace-nowrap"
                    >
                      Auto All
                    </button>
                  </div>
                </th>
                <th className="py-3 px-2 w-32">SERIAL NO.</th>
                <th className="py-3 px-2 w-44">
                  <div className="flex items-center justify-between gap-1.5">
                    <div>
                      <div className="text-amber-800">WARRANTY (OPT.)</div>
                      <div className="text-[9px] text-slate-500 normal-case font-normal">
                        Blank by default
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplySameWarrantyAll(true, bulkWarrantyText)}
                      className="px-2 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded text-[10px] font-bold cursor-pointer whitespace-nowrap"
                      title="Apply bulk warranty to all rows"
                    >
                      Same All
                    </button>
                  </div>
                </th>
                <th className="py-3 px-2 w-24">BATCH NO.</th>
                <th className="py-3 px-2 w-20 text-center">QTY</th>
                <th className="py-3 px-2 w-24 text-center">UNIT</th>
                <th className="py-3 px-2 w-32 text-right">
                  <div>UNIT COST</div>
                  <div className="text-[9px] text-slate-400">PURCHASE (BHD)</div>
                </th>
                <th className="py-3 px-2 w-32 text-right bg-amber-50/70">
                  <div className="text-amber-900">SALE PRICE</div>
                  <div className="text-[9px] text-amber-700">MANUAL RETAIL</div>
                </th>
                <th className="py-3 px-2 w-24 text-right">DISCOUNT</th>
                <th className="py-3 px-2 w-28 text-center">
                  <div>TAX / VAT</div>
                  <button
                    type="button"
                    onClick={() => handleSetAllRowsVat('10')}
                    className="mt-0.5 px-1.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[9px] font-bold cursor-pointer whitespace-nowrap"
                  >
                    +All VAT (10%)
                  </button>
                </th>
                <th className="py-3 px-2.5 w-28 text-right">AMOUNT</th>
                <th className="py-3 px-2 w-10"></th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {rows.map((row, rowIdx) => {
                const calc = calculateQuickPurchaseRowAmounts(
                  row,
                  supplierVatOn,
                  vatPricingMode
                );
                const barcodeDupErr = row.barcode.trim()
                  ? getRowBarcodeDuplicateError(rowIdx, row.barcode)
                  : null;
                const isExistingLockedBarcode = Boolean(row.existingProductBarcode);
                const hasName = row.name.trim().length > 0;
                const qtyDisplay =
                  row.quantityInput !== undefined
                    ? row.quantityInput
                    : row.quantity > 0
                    ? String(row.quantity)
                    : '';
                const needsQtyCheck = hasName && (!row.quantity || row.quantity <= 0);
                const needsCostCheck =
                  hasName &&
                  (row.purchaseCostInput === '' ||
                    isNaN(parseFloat(row.purchaseCostInput)) ||
                    row.matchConfidence === 'low');
                const billAmountMismatch =
                  hasName &&
                  typeof row.extractedLineAmount === 'number' &&
                  Math.abs(calc.lineTotal - row.extractedLineAmount) > 0.015;

                return (
                  <tr
                    key={row.rowId}
                    className={`transition-colors ${
                      needsQtyCheck || (hasName && row.matchConfidence === 'low')
                        ? 'bg-amber-50/40 hover:bg-amber-50/70'
                        : 'hover:bg-slate-50/60'
                    }`}
                  >
                    {/* # */}
                    <td className="py-2 px-2 text-center font-mono text-slate-400 font-bold tabular-nums">
                      {rowIdx + 1}
                    </td>

                    {/* ITEM SEARCH / SELECT */}
                    <td className="py-2 px-2.5">
                      <input
                        ref={(el) => {
                          itemInputRefs.current[rowIdx] = el;
                        }}
                        type="text"
                        value={row.name}
                        onFocus={() => openItemDropdownForRow(rowIdx)}
                        onClick={() => openItemDropdownForRow(rowIdx)}
                        onChange={(e) => {
                          updateRow(rowIdx, {
                            name: e.target.value,
                          });
                          if (activeDropdownRow !== rowIdx) {
                            openItemDropdownForRow(rowIdx);
                          }
                        }}
                        onKeyDown={(e) => handleItemInputKeyDown(e, rowIdx)}
                        placeholder="Click to search product or scan barcode..."
                        className={`w-full h-9 px-3 rounded-lg border text-sm font-semibold focus:outline-hidden transition-colors ${
                          activeDropdownRow === rowIdx
                            ? 'bg-white border-blue-600 ring-2 ring-blue-100 text-slate-900'
                            : 'bg-white border-slate-200 text-slate-900 hover:border-slate-300'
                        }`}
                      />
                      {hasName && (row.uncertaintyReason || needsQtyCheck) && (
                        <div className="mt-1 flex items-center gap-1 text-[10px] font-bold text-amber-800">
                          <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                          <span className="truncate">
                            {row.uncertaintyReason || 'Verify extracted quantity & cost'}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* BARCODE */}
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={row.barcode}
                          onChange={(e) => updateRow(rowIdx, { barcode: e.target.value })}
                          placeholder="Scan / auto"
                          className={`w-full h-9 px-2.5 rounded-lg border font-mono text-xs font-semibold focus:outline-hidden ${
                            barcodeDupErr
                              ? 'border-rose-400 bg-rose-50 text-rose-800'
                              : 'border-slate-200 bg-white text-slate-800 focus:border-indigo-500'
                          }`}
                          title={barcodeDupErr || (isExistingLockedBarcode ? 'Existing catalog barcode preserved' : '')}
                        />
                        {!isExistingLockedBarcode && (
                          <button
                            type="button"
                            onClick={() => handleAutoBarcodeRow(rowIdx)}
                            className="h-9 px-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-bold shrink-0 cursor-pointer"
                            title="Generate unique barcode"
                          >
                            Auto
                          </button>
                        )}
                      </div>
                      {barcodeDupErr && (
                        <div className="text-[10px] text-rose-600 font-bold mt-0.5">
                          {barcodeDupErr}
                        </div>
                      )}
                    </td>

                    {/* SERIAL / IMEI */}
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        value={row.serialNo}
                        onChange={(e) => updateRow(rowIdx, { serialNo: e.target.value })}
                        placeholder="Serial / IMEI"
                        className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg font-mono text-xs text-slate-800 focus:outline-hidden focus:border-blue-500"
                      />
                    </td>

                    {/* WARRANTY (EMPTY ON AI EXTRACTION) */}
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        value={row.warranty}
                        onChange={(e) => updateRow(rowIdx, { warranty: e.target.value })}
                        placeholder="Blank = none"
                        className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-hidden focus:border-amber-500"
                      />
                    </td>

                    {/* BATCH NO. */}
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        value={row.batchNo}
                        onChange={(e) => updateRow(rowIdx, { batchNo: e.target.value })}
                        className="w-full h-9 px-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs text-slate-700 text-center"
                      />
                    </td>

                    {/* QTY */}
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={qtyDisplay}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const parsed = parseFloat(raw);
                          updateRow(rowIdx, {
                            quantityInput: raw,
                            quantity: !isNaN(parsed) && parsed > 0 ? parsed : 0,
                          });
                        }}
                        placeholder="Qty"
                        className={`w-full h-9 px-2 rounded-lg font-mono font-bold text-sm text-center tabular-nums focus:outline-hidden ${
                          needsQtyCheck
                            ? 'bg-amber-50 border-2 border-amber-400 text-amber-900 focus:border-amber-600'
                            : 'bg-white border border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </td>

                    {/* UNIT */}
                    <td className="py-2 px-2">
                      <select
                        value={row.unit}
                        onChange={(e) => updateRow(rowIdx, { unit: e.target.value })}
                        className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg font-bold text-xs text-slate-800"
                      >
                        <option value="PCS">PCS</option>
                        <option value="BOX">BOX</option>
                        <option value="SET">SET</option>
                        <option value="PACK">PACK</option>
                      </select>
                    </td>

                    {/* PURCHASE COST PRICE */}
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={row.purchaseCostInput}
                        onChange={(e) =>
                          updateRow(rowIdx, { purchaseCostInput: e.target.value })
                        }
                        placeholder="0.000"
                        className={`w-full h-9 px-2.5 rounded-lg font-mono font-bold text-sm text-right tabular-nums focus:outline-hidden ${
                          needsCostCheck && row.purchaseCostInput === ''
                            ? 'bg-amber-50 border-2 border-amber-400 text-amber-900 focus:border-amber-600'
                            : 'bg-white border border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </td>

                    {/* SALE PRICE (ALWAYS EMPTY AFTER AI EXTRACTION, MANUAL ONLY) */}
                    <td className="py-2 px-2 bg-amber-50/40">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={row.salePriceInput}
                        onChange={(e) => updateRow(rowIdx, { salePriceInput: e.target.value })}
                        placeholder="Optional"
                        className="w-full h-9 px-2.5 bg-white border border-amber-300 focus:border-amber-500 rounded-lg font-mono font-bold text-sm text-right tabular-nums text-slate-900 focus:outline-hidden"
                      />
                    </td>

                    {/* LINE DISCOUNT */}
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={row.discountInput}
                        onChange={(e) => updateRow(rowIdx, { discountInput: e.target.value })}
                        placeholder="0.000"
                        className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg font-mono text-xs text-right tabular-nums text-slate-700 focus:outline-hidden"
                      />
                    </td>

                    {/* TAX / VAT */}
                    <td className="py-2 px-2 text-center">
                      <select
                        value={supplierVatOn ? row.vatRate : '0'}
                        disabled={!supplierVatOn}
                        onChange={(e) =>
                          updateRow(rowIdx, {
                            vatRate: e.target.value === '0' ? '0' : '10',
                          })
                        }
                        className={`w-full h-9 px-2 rounded-lg border text-xs font-extrabold ${
                          supplierVatOn && row.vatRate === '10'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                        }`}
                      >
                        <option value="10">10%</option>
                        <option value="0">0%</option>
                      </select>
                    </td>

                    {/* AMOUNT */}
                    <td className="py-2 px-2.5 text-right font-mono font-extrabold text-sm text-slate-900 whitespace-nowrap tabular-nums">
                      <div>{formatBHD(hasName ? calc.lineTotal : 0)}</div>
                      {billAmountMismatch && (
                        <div className="text-[10px] font-bold text-amber-700">
                          Bill: {formatBHD(row.extractedLineAmount!)}
                        </div>
                      )}
                    </td>

                    {/* REMOVE ROW */}
                    <td className="py-2 px-2 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setRows((prev) => {
                            if (prev.length <= 1) {
                              return [
                                createEmptyQuickPurchaseRow(0, supplierVatOn ? '10' : '0'),
                              ];
                            }
                            return prev.filter((_, idx) => idx !== rowIdx);
                          });
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Remove row"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Table Footer Bar */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={() =>
              setRows((prev) => [
                ...prev,
                createEmptyQuickPurchaseRow(prev.length, supplierVatOn ? '10' : '0'),
              ])
            }
            className="h-9 px-3.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl font-extrabold text-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ADD ROW</span>
          </button>

          <div className="flex flex-wrap items-center gap-6 font-mono text-sm font-bold text-slate-700 tabular-nums">
            <span>
              TOTAL QTY: <strong className="text-slate-900">{totals.totalQuantity}</strong>
            </span>
            <span>
              TOTAL VAT:{' '}
              <strong className="text-emerald-700">{formatBHD(totals.itemsVatTotal)}</strong>
            </span>
            <span>
              SUBTOTAL:{' '}
              <strong className="text-slate-900">{formatBHD(totals.itemsNetSubtotal)}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* ANCHORED SEARCHABLE ITEM DROPDOWN (UNDER ACTIVE ITEM CELL)          */}
      {/* =================================================================== */}
      {activeDropdownRow !== null && dropdownCoords && (
        <div
          ref={dropdownContainerRef}
          style={{
            position: 'fixed',
            top: dropdownCoords.top,
            left: dropdownCoords.left,
            width: dropdownCoords.width,
            zIndex: 60,
          }}
          className="bg-white rounded-xl border border-slate-300 shadow-2xl overflow-hidden animate-in fade-in"
        >
          {/* Dropdown Top Action Strip */}
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => openFullDetailsForRow(activeDropdownRow)}
              className="text-xs font-extrabold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Item (Full Details)</span>
            </button>
            <button
              type="button"
              onClick={() => openFullDetailsForRow(activeDropdownRow)}
              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
            >
              Full Details Form
            </button>
          </div>

          {/* Dropdown Table Header */}
          <div className="grid grid-cols-12 px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-500">
            <div className="col-span-6">PRODUCT / BARCODE</div>
            <div className="col-span-2 text-right">SALE PRICE</div>
            <div className="col-span-2 text-right">PURCHASE</div>
            <div className="col-span-2 text-right">STOCK</div>
          </div>

          {/* Product Options */}
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
            {dropdownProducts.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 space-y-2">
                <div>No existing catalog item matches your search.</div>
                <button
                  type="button"
                  onClick={() => openFullDetailsForRow(activeDropdownRow)}
                  className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg font-bold cursor-pointer"
                >
                  + Add New Item (Full Details)
                </button>
              </div>
            ) : (
              dropdownProducts.map((prod) => (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleSelectCatalogProductForRow(activeDropdownRow, prod)}
                  className="w-full grid grid-cols-12 items-center px-3 py-2 text-left hover:bg-blue-50/70 transition-colors cursor-pointer text-xs"
                >
                  <div className="col-span-6 min-w-0 pr-2">
                    <div className="font-bold text-slate-900 truncate">{prod.name}</div>
                    <div className="text-[10px] text-slate-400 font-mono truncate">
                      {prod.barcode || prod.sku || prod.code || 'No Barcode'}
                    </div>
                  </div>
                  <div className="col-span-2 text-right font-mono font-bold text-slate-700">
                    {formatBHD(prod.sellingPrice || 0)}
                  </div>
                  <div className="col-span-2 text-right font-mono font-bold text-emerald-700">
                    {formatBHD(prod.costPrice ?? prod.purchasePrice ?? 0)}
                  </div>
                  <div className="col-span-2 text-right font-mono font-extrabold text-blue-600">
                    {prod.stock ?? 0}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* BOTTOM 3-COLUMN SECTION: TRANSPORT | PAYMENT | SUMMARY & SAVE       */}
      {/* =================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Delivery / Transport & Footer Notes */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 space-y-2.5 text-xs">
          <input
            type="text"
            value={transportName}
            onChange={(e) => setTransportName(e.target.value)}
            placeholder="Transport Name"
            className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl font-medium"
          />
          <input
            type="text"
            value={deliveryLocation}
            onChange={(e) => setDeliveryLocation(e.target.value)}
            placeholder="Delivery Location"
            className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl font-medium"
          />
          <input
            type="text"
            value={vehicleNumber}
            onChange={(e) => setVehicleNumber(e.target.value)}
            placeholder="Vehicle Number"
            className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl font-medium"
          />
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500 w-24 shrink-0">
              Delivery Date:
            </span>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800"
            />
          </div>
          <textarea
            rows={2}
            value={transportNotes}
            onChange={(e) => setTransportNotes(e.target.value)}
            placeholder="Terms, support or delivery notes..."
            className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-xs resize-none"
          />
        </div>

        {/* Center: Payment Status, Method & Bill Receipt Attachment */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-slate-700 uppercase tracking-wide text-[11px]">
              PAYMENT STATUS
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                totals.paymentStatus === 'paid'
                  ? 'bg-emerald-100 text-emerald-800'
                  : totals.paymentStatus === 'partial'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {totals.paymentStatus === 'paid'
                ? '✓ PAID'
                : totals.paymentStatus === 'partial'
                ? 'PARTIAL'
                : 'DUE'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setPaymentChoice('paid')}
              className={`py-2 rounded-xl font-extrabold border text-xs cursor-pointer transition-colors ${
                paymentChoice === 'paid'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              ✓ Paid
            </button>
            <button
              type="button"
              onClick={() => setPaymentChoice('partial')}
              className={`py-2 rounded-xl font-extrabold border text-xs cursor-pointer transition-colors ${
                paymentChoice === 'partial'
                  ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Partial
            </button>
            <button
              type="button"
              onClick={() => setPaymentChoice('due')}
              className={`py-2 rounded-xl font-extrabold border text-xs cursor-pointer transition-colors ${
                paymentChoice === 'due'
                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Unpaid (Due)
            </button>
          </div>

          {paymentChoice === 'partial' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Paid Now Amount (BHD)
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                max={totals.grandTotal}
                value={paidAmountInput}
                onChange={(e) => setPaidAmountInput(e.target.value)}
                placeholder="0.000"
                className="w-full px-3 py-1.5 bg-amber-50 border border-amber-300 rounded-xl font-mono font-bold text-slate-900"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
            >
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="benefit_pay">BenefitPay</option>
              <option value="card">Card / POS</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Add Description / Notes
            </label>
            <textarea
              rows={2}
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
              placeholder="Enter any supplier reference, receipt memo notes, or comments..."
              className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-xs resize-none"
            />
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
            Supplier bills scanned via <strong>Upload Supplier Bill (AI Auto-Fill)</strong> stay temporary in memory only and are never saved to cloud storage or database records.
          </div>
        </div>

        {/* Right: Summary & Primary Save Buttons */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 flex flex-col justify-between space-y-3 text-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="font-bold text-slate-600">Discount (BHD):</span>
              <input
                type="number"
                step="0.001"
                min="0"
                value={orderDiscountInput}
                onChange={(e) => setOrderDiscountInput(e.target.value)}
                placeholder="0.000"
                className="w-28 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-right"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="font-bold text-slate-600">Shipping / Freight (BHD):</span>
              <input
                type="number"
                step="0.001"
                min="0"
                value={shippingFreightInput}
                onChange={(e) => setShippingFreightInput(e.target.value)}
                placeholder="0.000"
                className="w-28 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-right"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="font-bold text-slate-600">Adjustment (+/-):</span>
              <input
                type="number"
                step="0.001"
                value={adjustmentInput}
                onChange={(e) => setAdjustmentInput(e.target.value)}
                placeholder="0.000"
                className="w-28 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-right"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-1">
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-semibold">Items Net Subtotal:</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatBHD(totals.netSubtotalAfterOrderDiscount)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-semibold">Total Input VAT:</span>
                <span className="font-mono font-bold text-emerald-700">
                  {formatBHD(totals.finalVatTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-sm font-extrabold text-slate-900">Total (BHD):</span>
                <span className="text-lg font-mono font-black text-blue-700">
                  {formatBHD(totals.grandTotal)}
                </span>
              </div>
            </div>

            <div
              className={`px-3 py-1.5 rounded-xl border flex items-center justify-between text-[11px] font-bold ${
                totals.paymentStatus === 'paid'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : totals.paymentStatus === 'partial'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span>
                {totals.paymentStatus === 'paid'
                  ? '✓ Fully Paid'
                  : totals.paymentStatus === 'partial'
                  ? `Partial Paid (${formatBHD(totals.paidAmount)})`
                  : 'Balance Due to Supplier'}
              </span>
              <span className="font-mono font-extrabold">
                {totals.paymentStatus === 'paid'
                  ? formatBHD(totals.paidAmount)
                  : formatBHD(totals.dueAmount)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSaveQuickPurchase(false)}
              className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>Save Purchase</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSaveQuickPurchase(true)}
              className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <BarcodeIcon className="w-4 h-4" />
              <span>Save &amp; Generate Barcode</span>
            </button>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* INTEGRATED MODALS                                                   */}
      {/* =================================================================== */}
      <BillUploadModal
        isOpen={billUploadModalOpen}
        onClose={() => setBillUploadModalOpen(false)}
        catalogProducts={shopProducts}
        shopId={activeShopId}
        defaultVatRate={supplierVatOn ? '10' : '0'}
        aiSettings={aiExtractionSettings}
        canEditModels={canModifyAiModels}
        onUpdateAiSettings={(next) => storage.updateAiExtractionSettings(next, activeShopId)}
        onRecordAttempts={(attempts) => storage.recordAiExtractionTelemetry(attempts, activeShopId)}
        onApplyBill={handleApplyUploadedBill}
      />

      {aiModelSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-xs">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl bg-slate-50 border border-slate-200">
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
              <span className="text-sm font-bold">Quick Purchase AI Bill Extraction Model Settings</span>
              <button
                type="button"
                onClick={() => setAiModelSettingsOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4">
              <AiModelSettingsPanel
                settings={aiExtractionSettings}
                canEdit={canModifyAiModels}
                onChange={(next) => storage.updateAiExtractionSettings(next, activeShopId)}
              />
            </div>
          </div>
        </div>
      )}

      <QuickPasteBillModal
        isOpen={quickPasteModalOpen}
        onClose={() => setQuickPasteModalOpen(false)}
        catalogProducts={shopProducts}
        shopId={activeShopId}
        defaultVatRate={supplierVatOn ? '10' : '0'}
        onApplyRows={handleApplyPastedRows}
      />

      <QuickPurchaseHistoryModal
        isOpen={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        purchases={shopPurchases}
        onPrintBarcodes={(po, items) => {
          setHistoryModalOpen(false);
          setBarcodePrintData({
            isOpen: true,
            purchaseNumber: po.purchaseNumber,
            supplierName: po.supplierName,
            items,
          });
        }}
      />

      <PurchaseAddItemModal
        isOpen={fullDetailsModalState.isOpen}
        onClose={() => setFullDetailsModalState({ isOpen: false })}
        onSaveItem={handleSaveFromFullDetailsModal}
        editingItem={fullDetailsModalState.editingItem}
        editingIndex={fullDetailsModalState.targetRowIndex}
        allowEmptySellingPrice={true}
        existingItemsBarcodes={rows
          .map((r, idx) => ({ barcode: r.barcode, rowIndex: idx }))
          .filter((b) => b.barcode.trim().length > 0)}
      />

      <BarcodePrintModal
        isOpen={barcodePrintData.isOpen}
        onClose={() => setBarcodePrintData({ isOpen: false, items: [] })}
        purchaseNumber={barcodePrintData.purchaseNumber}
        supplierName={barcodePrintData.supplierName}
        items={barcodePrintData.items}
      />
    </div>
  );
};
