import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ProductCategory, PaymentMethod, PurchaseOrder, Product } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import { formatTime12h } from '../../../utils/dateUtils';
import {
  Truck,
  Plus,
  Trash2,
  Building2,
  Calendar,
  Clock,
  X,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  Layers,
  Search,
  Barcode,
  Printer,
  CreditCard,
  QrCode,
  Banknote,
  Check,
  Package,
  FileText,
  ChevronDown,
  Sparkles,
  PlusCircle,
  Edit2,
  Minus,
  Maximize2,
} from 'lucide-react';
import { BarcodePrintModal, BarcodePrintItem } from './BarcodePrintModal';
import { PurchaseAddItemModal, PurchaseFormItem } from './PurchaseAddItemModal';
import {
  MAIN_SHOWROOM_ID,
  getShopLocationOptions,
  resolveLocationName,
} from '../../../utils/godownStockHelpers';

export type { PurchaseFormItem };

interface NewPurchaseModalProps {
  isOpen: boolean;
  isMinimized?: boolean;
  onMinimize?: () => void;
  onRestore?: () => void;
  onClose: () => void;
  onPurchaseCreated?: (po?: PurchaseOrder, andPrint?: boolean) => void;
  offsetBottom?: boolean;
  offsetLevel?: number;
}

export const NewPurchaseModal: React.FC<NewPurchaseModalProps> = ({
  isOpen,
  isMinimized = false,
  onMinimize,
  onRestore,
  onClose,
  onPurchaseCreated,
  offsetBottom = false,
  offsetLevel,
}) => {
  const { state, storage } = useStorage();

  // Transaction Date & Time (manual adjustment support)
  const getLocalFormattedDateTime = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return {
      date: `${year}-${month}-${day}`,
      time: `${hours}:${minutes}`,
    };
  };

  const initialDateTime = getLocalFormattedDateTime();
  const [purchaseDate, setPurchaseDate] = useState<string>(initialDateTime.date);
  const [purchaseTime, setPurchaseTime] = useState<string>(initialDateTime.time);
  const userModifiedDateTimeRef = useRef(false);
  const wasMinimizedRef = useRef(false);

  useEffect(() => {
    if (isMinimized) {
      wasMinimizedRef.current = true;
      return;
    }
    if (isOpen) {
      if (!userModifiedDateTimeRef.current && !wasMinimizedRef.current) {
        const current = getLocalFormattedDateTime();
        setPurchaseDate(current.date);
        setPurchaseTime(current.time);
      }
      wasMinimizedRef.current = false;
    } else {
      userModifiedDateTimeRef.current = false;
      wasMinimizedRef.current = false;
    }
  }, [isOpen, isMinimized]);

  const handleDateChange = (val: string) => {
    userModifiedDateTimeRef.current = true;
    setPurchaseDate(val);
  };

  const handleTimeChange = (val: string) => {
    userModifiedDateTimeRef.current = true;
    setPurchaseTime(val);
  };

  // Supplier state
  const [supplierId, setSupplierId] = useState<string>(
    state.suppliers[0]?.id || ''
  );
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState<string>('');
  const [targetLocationId, setTargetLocationId] = useState<string>(MAIN_SHOWROOM_ID);

  const locationOptions = useMemo(() => {
    const activeShopId = storage.isSuperAdmin()
      ? storage.resolveNewItemShopId()
      : storage.getActiveShopId();
    return getShopLocationOptions(state.godowns || [], {
      activeOnly: true,
      shopId: activeShopId,
    });
  }, [state.godowns, storage]);

  // Line items state (starts with empty item table - Requirement 3 & 4)
  const [items, setItems] = useState<PurchaseFormItem[]>([]);

  // Add Item Modal state (Requirement 6, 7, 8)
  const [addItemModalOpen, setAddItemModalOpen] = useState(false);
  const [editingItemData, setEditingItemData] = useState<{ item: PurchaseFormItem; index: number } | null>(null);

  // Barcode Print Modal state
  const [barcodeModalOpen, setBarcodeModalOpen] = useState(false);
  const [barcodeModalData, setBarcodeModalData] = useState<{
    purchaseNumber: string;
    supplierName: string;
    items: BarcodePrintItem[];
  } | null>(null);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);

  // Tax, Discount & Payment state
  const [vatRateType, setVatRateType] = useState<'10' | '0'>('10');
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('bank_transfer');
  const [poNotes, setPoNotes] = useState<string>('');

  // Search & quick add state
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [isCatalogSearchFocused, setIsCatalogSearchFocused] = useState(false);
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>('all');
  const [showCatalogDrawer, setShowCatalogDrawer] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // UI status states
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeImeiRowIndex, setActiveImeiRowIndex] = useState<number | null>(null);

  // Focus search on F1, close on Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (addItemModalOpen || barcodeModalOpen) {
          setAddItemModalOpen(false);
          setEditingItemData(null);
          return;
        }
        if (activeImeiRowIndex !== null) {
          setActiveImeiRowIndex(null);
          return;
        }
        e.preventDefault();
        handleClose();
      } else if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, activeImeiRowIndex, addItemModalOpen, barcodeModalOpen, items]);

  // Selected supplier object
  const selectedSupplierObj = useMemo(() => {
    return state.suppliers.find((s) => s.id === supplierId) || state.suppliers[0];
  }, [state.suppliers, supplierId]);

  // Next PO sequence preview
  const nextPoNumber = useMemo(() => {
    const year = new Date().getFullYear();
    const count = state.purchases.length + 19;
    return `PO-${year}-${String(count).padStart(4, '0')}`;
  }, [state.purchases]);

  // Financial calculations
  const subtotal = useMemo(() => {
    return items.reduce((acc, it) => acc + (it.costPrice || 0) * (it.quantity || 0), 0);
  }, [items]);

  const discountValue = useMemo(() => {
    if (discountType === 'percent') {
      return (subtotal * discountAmount) / 100;
    }
    return Math.min(subtotal, discountAmount);
  }, [subtotal, discountAmount, discountType]);

  const taxableAmount = Math.max(0, subtotal - discountValue);
  const taxRate = vatRateType === '10' ? 0.1 : 0.0;
  const taxAmount = Number((taxableAmount * taxRate).toFixed(3));
  const grandTotal = Number((taxableAmount + taxAmount).toFixed(3));

  const calculatedPaidAmount = useMemo(() => {
    if (paymentMethod === 'customer_credit' || paymentMethod === 'supplier_credit') {
      return 0;
    }
    if (paidAmountInput !== '') {
      return Math.min(grandTotal, Math.max(0, parseFloat(paidAmountInput) || 0));
    }
    return grandTotal;
  }, [grandTotal, paidAmountInput, paymentMethod]);

  const dueAmount = useMemo(() => {
    if (paymentMethod === 'customer_credit' || paymentMethod === 'supplier_credit') {
      return grandTotal;
    }
    return Math.max(0, Number((grandTotal - calculatedPaidAmount).toFixed(3)));
  }, [grandTotal, calculatedPaidAmount, paymentMethod]);

  const totalQuantity = items.reduce((acc, it) => acc + (it.quantity || 0), 0);

  // Filtered catalog products for search autocomplete and quick browse drawer
  const filteredCatalogProducts = useMemo(() => {
    return state.products.filter((product) => {
      const matchCategory = selectedCategoryTab === 'all' || product.category === selectedCategoryTab;
      const q = catalogSearchQuery.toLowerCase().trim();

      const matchQuery =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.code.toLowerCase().includes(q) ||
        (product.sku && product.sku.toLowerCase().includes(q)) ||
        (product.barcode && product.barcode.includes(q)) ||
        product.brand.toLowerCase().includes(q) ||
        (product.model && product.model.toLowerCase().includes(q));

      return matchCategory && matchQuery;
    });
  }, [state.products, selectedCategoryTab, catalogSearchQuery]);

  // Barcodes currently in the purchase table (for duplicate checking in modal)
  const existingItemsBarcodes = useMemo(() => {
    return items
      .map((it, idx) => ({ barcode: it.barcode || '', rowIndex: idx }))
      .filter((b) => !!b.barcode.trim());
  }, [items]);

  // Add Item Row
  const addItemRow = (customItem?: Partial<PurchaseFormItem>) => {
    setItems((prev) => {
      const existingRowBarcodes = prev.map((it) => it.barcode || '').filter(Boolean);
      const resolvedBarcode = customItem?.productId
        ? customItem.barcode || ''
        : customItem?.barcode !== undefined
        ? customItem.barcode
        : storage.generateUniqueBarcode('200', existingRowBarcodes);
      return [
        ...prev,
        {
          name: customItem?.name || '',
          productId: customItem?.productId,
          category: customItem?.category || 'accessories',
          costPrice: customItem?.costPrice || 0,
          sellingPrice:
            customItem?.sellingPrice !== undefined
              ? customItem.sellingPrice
              : customItem?.costPrice
              ? Number((customItem.costPrice * 1.25).toFixed(3))
              : 0,
          quantity: customItem?.quantity || 1,
          imeis: customItem?.imeis || '',
          barcode: resolvedBarcode,
          warranty: customItem?.warranty || '1 Year Warranty',
        },
      ];
    });
  };

  // Quick Add existing catalog product to table
  const handleAddCatalogProduct = (prod: Product) => {
    const existingIndex = items.findIndex(
      (it) => it.productId === prod.id && (!it.imeis || it.category !== 'phones')
    );

    if (existingIndex >= 0 && prod.category !== 'phones') {
      // Increment quantity
      setItems((prev) =>
        prev.map((it, i) =>
          i === existingIndex ? { ...it, quantity: it.quantity + 1 } : it
        )
      );
    } else {
      // Add as new row - Requirement 5: Keep and reuse existing barcode
      addItemRow({
        productId: prod.id,
        name: prod.name,
        category: (prod.category as ProductCategory) || 'accessories',
        costPrice: prod.costPrice || prod.purchasePrice || 0,
        sellingPrice: prod.sellingPrice || Number(((prod.costPrice || 0) * 1.25).toFixed(3)),
        quantity: 1,
        imeis: '',
        barcode: prod.barcode || prod.code || '',
        warranty: prod.warranty || '1 Year Warranty',
      });
    }

    setCatalogSearchQuery('');
    setIsCatalogSearchFocused(false);
  };

  // Open Add Item Modal (Requirement 6, 7)
  const handleOpenAddItemModal = (itemToEdit?: PurchaseFormItem, indexToEdit?: number) => {
    if (itemToEdit && indexToEdit !== undefined) {
      setEditingItemData({ item: itemToEdit, index: indexToEdit });
    } else {
      setEditingItemData(null);
    }
    setAddItemModalOpen(true);
  };

  // Save Item from Add Item Modal (Requirement 8, 11)
  const handleSaveItemFromModal = (savedItem: PurchaseFormItem, editingIdx?: number) => {
    if (editingIdx !== undefined && editingIdx >= 0) {
      setItems((prev) => prev.map((it, idx) => (idx === editingIdx ? savedItem : it)));
    } else {
      // If an existing product is selected and is not a phone, merge quantity if already present
      if (savedItem.productId && savedItem.category !== 'phones' && (!savedItem.imeis || !savedItem.imeis.trim())) {
        const existingIdx = items.findIndex((it) => it.productId === savedItem.productId);
        if (existingIdx >= 0) {
          setItems((prev) =>
            prev.map((it, idx) =>
              idx === existingIdx
                ? {
                    ...it,
                    quantity: it.quantity + savedItem.quantity,
                    costPrice: savedItem.costPrice,
                    sellingPrice: savedItem.sellingPrice,
                    barcode: savedItem.barcode || it.barcode,
                    warranty: savedItem.warranty !== undefined ? savedItem.warranty : it.warranty,
                  }
                : it
            )
          );
          setAddItemModalOpen(false);
          setEditingItemData(null);
          return;
        }
      }
      setItems((prev) => [...prev, savedItem]);
    }
    setAddItemModalOpen(false);
    setEditingItemData(null);
  };

  // Remove Item Row (Preserves empty state when all items are removed)
  const removeItemRow = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  // Select existing catalog product for a specific row
  const handleSelectExistingProduct = (idx: number, productId: string) => {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;

    setItems((prev) =>
      prev.map((it, i) => {
        if (i === idx) {
          return {
            ...it,
            productId: prod.id,
            name: prod.name,
            category: (prod.category as ProductCategory) || 'accessories',
            costPrice: prod.costPrice || prod.purchasePrice || 0,
            sellingPrice: prod.sellingPrice || Number(((prod.costPrice || 0) * 1.25).toFixed(3)),
            // Requirement 5: Keep and reuse existing product barcode
            barcode: prod.barcode || prod.code || it.barcode || '',
            warranty: prod.warranty || it.warranty || '1 Year Warranty',
          };
        }
        return it;
      })
    );
  };

  // Auto Generate Barcode (only for unsaved new items)
  const handleAutoGenerateBarcode = (idx: number) => {
    const targetItem = items[idx];
    if (!targetItem || targetItem.productId) return;
    const rowBarcodes = items.map((it) => it.barcode || '').filter(Boolean);
    const generated = storage.generateUniqueBarcode('200', rowBarcodes);
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, barcode: generated } : it))
    );
  };

  // Prevent duplicate barcodes across current rows and same-shop catalog items
  const getBarcodeDuplicateStatus = (
    barcode: string,
    currentIdx: number,
    productId?: string
  ): string | null => {
    if (!barcode || !barcode.trim()) return null;
    const cleanRaw = barcode.trim();
    const clean = cleanRaw.toLowerCase();

    // Check duplicate among other rows in the current purchase table
    const dupRowIndex = items.findIndex(
      (it, i) => i !== currentIdx && it.barcode && it.barcode.trim().toLowerCase() === clean
    );
    if (dupRowIndex >= 0) {
      return 'This barcode already exists. Please enter a different barcode.';
    }

    // Check duplicate across same-shop catalog (products, accessories, IMEIs, repairs, consignment)
    if (!storage.isBarcodeUnique(cleanRaw, productId)) {
      return 'This barcode already exists. Please enter a different barcode.';
    }

    return null;
  };

  // Reset all temporary purchase session fields (used when Purchase is completed or closed with X/Close)
  const resetPurchaseSession = () => {
    setItems([]);
    setSupplierId(state.suppliers[0]?.id || '');
    setSupplierInvoiceNo('');
    setTargetLocationId(MAIN_SHOWROOM_ID);
    setVatRateType('10');
    setDiscountAmount(0);
    setDiscountType('fixed');
    setPaidAmountInput('');
    setPaymentMethod('bank_transfer');
    setPoNotes('');
    setCatalogSearchQuery('');
    setIsCatalogSearchFocused(false);
    setShowCatalogDrawer(false);
    setValidationError(null);
    setSaveSuccessNotice(null);
    setAddItemModalOpen(false);
    setEditingItemData(null);
    setActiveImeiRowIndex(null);
    userModifiedDateTimeRef.current = false;
  };

  // Clear all items in purchase
  const handleClearAll = () => {
    setItems([]);
    setSupplierInvoiceNo('');
    setDiscountAmount(0);
    setPaidAmountInput('');
    setPoNotes('');
    setValidationError(null);
    setSaveSuccessNotice(null);
  };

  // Minimize window intentionally (Requirement A.1-10: keep all purchase data intact without saving or clearing)
  const handleMinimize = () => {
    if (onMinimize) {
      onMinimize();
    }
  };

  // Close with X / Cancel (Requirement A.9: X/Close and Minimize remain separate actions)
  const handleClose = () => {
    resetPurchaseSession();
    onClose();
  };

  // Save Purchase (Supports Save, Save & New Purchase, Save & Print, Save & Generate Barcode)
  type SavePurchaseMode = 'save' | 'save_and_new' | 'save_and_print' | 'save_and_barcode';

  const handleSavePurchase = (mode: SavePurchaseMode = 'save') => {
    setValidationError(null);
    setSaveSuccessNotice(null);

    const sup = selectedSupplierObj || state.suppliers[0];
    if (!sup) {
      setValidationError('Please select or register a supplier before saving.');
      return;
    }

    if (!supplierInvoiceNo.trim()) {
      setValidationError('Please enter the Supplier Invoice / Delivery Bill Number.');
      return;
    }

    // Validate items
    const validItems = items.filter((it) => it.name.trim() !== '');
    if (validItems.length === 0) {
      setValidationError('Please add at least one line item with a valid product name.');
      return;
    }

    for (let i = 0; i < validItems.length; i++) {
      const it = validItems[i];
      if (it.quantity <= 0) {
        setValidationError(`Item #${i + 1} (${it.name}): Quantity must be at least 1.`);
        return;
      }

      // Check duplicate barcode
      if (it.barcode && it.barcode.trim()) {
        const dupError = getBarcodeDuplicateStatus(it.barcode, i, it.productId);
        if (dupError) {
          setValidationError(dupError);
          return;
        }
      }

      // Check phone IMEIs
      if (it.category === 'phones') {
        const enteredImeis = it.imeis
          ? it.imeis
              .split(/[\n,]+/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

        if (enteredImeis.length > 0 && enteredImeis.length !== it.quantity) {
          setValidationError(
            `Item #${i + 1} (${it.name}): Entered ${enteredImeis.length} IMEI(s) for quantity of ${it.quantity}. Please provide matching count or clear the IMEI field.`
          );
          return;
        }
      }
    }

    setIsProcessing(true);

    try {
      const formattedItems = validItems.map((item) => {
        const matched = state.products.find((p) => p.id === item.productId);
        const resolvedBarcode = matched
          ? item.barcode?.trim() || matched.barcode || ''
          : item.barcode?.trim() || storage.generateUniqueBarcode();
        const resolvedSellingPrice =
          item.sellingPrice && item.sellingPrice > 0
            ? item.sellingPrice
            : matched?.sellingPrice || Number(((item.costPrice || 0) * 1.25).toFixed(3));

        return {
          productId: item.productId,
          name: item.name.trim(),
          sku: item.sku?.trim() || matched?.sku || matched?.code,
          barcode: resolvedBarcode,
          sellingPrice: resolvedSellingPrice,
          category: item.category,
          costPrice: item.costPrice,
          quantity: item.quantity,
          total: item.costPrice * item.quantity,
          warranty: item.warranty !== undefined ? item.warranty.trim() || undefined : matched?.warranty,
          imeis: item.imeis
            ? item.imeis
                .split(/[\n,]+/)
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
        };
      });

      const formattedDate = purchaseDate.trim();
      const formattedTime = purchaseTime.trim() ? purchaseTime.trim() : '00:00';
      const transactionDateTime = `${formattedDate} ${formattedTime}`;

      let notes = poNotes.trim();
      if (discountValue > 0) {
        notes += ` [Discount: -${formatBHD(discountValue)}]`;
      }

      const selectedLocationName = resolveLocationName(targetLocationId, state.godowns || []);

      const savedPO = storage.addPurchase({
        supplierInvoiceNo: supplierInvoiceNo.trim(),
        supplierId: sup.id,
        supplierName: sup.companyName,
        date: transactionDateTime,
        targetLocationId,
        targetLocationName: selectedLocationName,
        items: formattedItems,
        subtotal,
        taxAmount,
        grandTotal,
        paidAmount: calculatedPaidAmount,
        dueAmount,
        paymentStatus: dueAmount === 0 ? 'paid' : calculatedPaidAmount > 0 ? 'partial' : 'due',
        paymentMethod,
        notes: notes || undefined,
      });

      // Handle the different action modes
      if (mode === 'save_and_barcode') {
        // Requirement 7: Save purchase normally, then open Barcode window for purchased items
        const barcodeItems: BarcodePrintItem[] = (savedPO.items || formattedItems).map((it: any) => ({
          productId: it.productId,
          name: it.productName || it.name || '',
          sku: it.sku || '',
          barcode: it.barcode || '',
          sellingPrice: it.sellingPrice || Number(((it.costPrice || 0) * 1.25).toFixed(3)),
          purchaseQuantity: it.quantity,
          labelQuantity: it.quantity, // Default: label qty = purchase qty (Req 9)
        }));

        setBarcodeModalData({
          purchaseNumber: savedPO.purchaseNumber,
          supplierName: savedPO.supplierName,
          items: barcodeItems,
        });
        setBarcodeModalOpen(true);

        if (onPurchaseCreated) {
          onPurchaseCreated(savedPO, false);
        }
      } else if (mode === 'save_and_new') {
        // Requirement 6: Save & New Purchase
        if (onPurchaseCreated) {
          onPurchaseCreated(savedPO, false);
        }
        // Reset form to blank ready for next purchase (Requirement 3 & 4: empty item table)
        setItems([]);
        setSupplierInvoiceNo('');
        setTargetLocationId(MAIN_SHOWROOM_ID);
        setDiscountAmount(0);
        setPaidAmountInput('');
        setPoNotes('');
        setSaveSuccessNotice(
          `Purchase Order ${savedPO.purchaseNumber} saved & stock received into ${selectedLocationName}! Ready for next purchase.`
        );
      } else if (mode === 'save_and_print') {
        if (onPurchaseCreated) {
          onPurchaseCreated(savedPO, true);
        }
        resetPurchaseSession();
        onClose();
      } else {
        if (onPurchaseCreated) {
          onPurchaseCreated(savedPO, false);
        }
        resetPurchaseSession();
        onClose();
      }
    } catch (err: any) {
      console.error('Purchase creation failed:', err);
      setValidationError(err.message || 'Failed to save purchase order.');
    } finally {
      setIsProcessing(false);
    }
  };

  // When minimized and not open, show floating Minimized Purchase bar at the bottom-left of the app
  if (!isOpen) {
    if (isMinimized) {
      const minTotalQty = items.reduce((acc, it) => acc + (it.quantity || 0), 0);
      return (
        <div
          id="minimized-purchase-bar"
          role="button"
          tabIndex={0}
          onClick={() => onRestore && onRestore()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onRestore && onRestore();
            }
          }}
          className={`fixed ${
            (offsetLevel ?? (offsetBottom ? 1 : 0)) >= 2
              ? 'bottom-48 lg:bottom-36'
              : (offsetLevel ?? (offsetBottom ? 1 : 0)) === 1
              ? 'bottom-32 lg:bottom-20'
              : 'bottom-16 lg:bottom-4'
          } left-4 z-50 bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2.5 rounded-2xl shadow-2xl border border-indigo-500/50 flex items-center gap-3.5 cursor-pointer transition-all animate-in fade-in slide-in-from-bottom-4 max-w-[calc(100vw-2rem)] sm:max-w-md group`}
          title="Click to restore minimized Purchase window"
        >
          <div className="w-8 h-8 rounded-xl bg-indigo-600/25 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shrink-0 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
            <Truck className="w-4 h-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold flex items-center gap-2 flex-wrap">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span className="truncate">Active Purchase ({nextPoNumber})</span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-600/30 text-indigo-200 border border-indigo-500/40 font-mono text-[10px] shrink-0">
                {items.length} {items.length === 1 ? 'item' : 'items'} ({minTotalQty} pcs) • {formatBHD(grandTotal)}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 truncate mt-0.5">
              {selectedSupplierObj ? selectedSupplierObj.companyName : 'Supplier'}
              {supplierInvoiceNo ? ` (Inv #${supplierInvoiceNo})` : ''} • Click bar to restore
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-2.5 py-1 bg-indigo-600 group-hover:bg-indigo-500 text-white rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors shadow-xs">
              <Maximize2 className="w-3 h-3" />
              <span>Restore</span>
            </span>
            <button
              type="button"
              id="btn-close-minimized-purchase-x"
              onClick={(e) => {
                e.stopPropagation();
                handleClose();
              }}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-rose-600 rounded-xl transition-colors cursor-pointer"
              title="Close purchase and clear temporary items (X)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      );
    }
    return null;
  }

  return (
    <div
      id="new-purchase-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-3 md:p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in"
    >
      <div
        id="vyapar-purchase-window"
        className="bg-white rounded-2xl shadow-2xl border border-slate-300 flex flex-col w-full max-w-[1380px] h-[94vh] max-h-[960px] overflow-hidden"
      >
        {/* ========================================================= */}
        {/* TOP FIXED HEADER (Vyapar Accounting Style)                 */}
        {/* ========================================================= */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-white tracking-tight">Purchase / Stock Inward</h2>
                <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-blue-950 text-blue-300 border border-blue-800">
                  {nextPoNumber}
                </span>
                <span className="hidden sm:inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Stock Intake
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Supplier Delivery Bill • Inventory Stock Intake • Serial IMEI Registration • Supplier Ledger Due
              </p>
            </div>
          </div>

          {/* Date & Time Header Inputs + Close */}
          <div className="flex items-center gap-2">
            <div className="hidden md:flex items-center gap-1.5 bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-700 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="bg-transparent text-white font-mono text-xs focus:outline-hidden cursor-pointer"
                title="Purchase Date"
              />
            </div>
            <div className="hidden md:flex items-center gap-1.5 bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-700 text-xs">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="time"
                value={purchaseTime}
                onChange={(e) => handleTimeChange(e.target.value)}
                className="bg-transparent text-white font-mono text-xs focus:outline-hidden cursor-pointer"
                title="Purchase Time"
              />
              <span className="text-[10px] font-mono font-bold text-emerald-400 bg-slate-900/90 px-1.5 py-0.5 rounded border border-slate-700 whitespace-nowrap">
                {formatTime12h(purchaseTime)}
              </span>
            </div>

            {/* Minimize Window (Requirement A.1-9: hides window & keeps all purchase data intact) */}
            {onMinimize && (
              <button
                type="button"
                id="btn-minimize-purchase-window"
                onClick={handleMinimize}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1 border border-slate-700 transition-colors cursor-pointer"
                title="Minimize Purchase window (keeps all current purchase data intact)"
              >
                <Minus className="w-4 h-4" />
                <span>Minimize</span>
              </button>
            )}

            {/* Close / Cancel Window */}
            <button
              type="button"
              id="btn-close-purchase-window-x"
              onClick={handleClose}
              className="p-1 text-slate-400 hover:text-white hover:bg-rose-600 rounded-lg transition-colors ml-1 cursor-pointer"
              title="Close window & clear temporary session (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Validation Error Banner */}
        {validationError && (
          <div className="px-4 py-2 text-xs font-semibold flex items-center justify-between bg-rose-600 text-white shrink-0 animate-in fade-in">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
            <button
              type="button"
              onClick={() => setValidationError(null)}
              className="text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Save Success Banner */}
        {saveSuccessNotice && (
          <div className="px-4 py-2 text-xs font-semibold flex items-center justify-between bg-emerald-600 text-white shrink-0 animate-in fade-in">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saveSuccessNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setSaveSuccessNotice(null)}
              className="text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Mobile Date/Time Bar */}
        <div className="md:hidden grid grid-cols-2 gap-2 px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-xs shrink-0">
          <div className="flex items-center gap-1">
            <Calendar className="w-3 h-3 text-slate-500" />
            <input
              type="date"
              value={purchaseDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono"
            />
          </div>
          <div className="flex items-center gap-1">
            <Clock className="w-3 h-3 text-slate-500" />
            <input
              type="time"
              value={purchaseTime}
              onChange={(e) => handleTimeChange(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono"
            />
            <span className="text-[10px] font-mono font-bold text-blue-700 whitespace-nowrap">
              {formatTime12h(purchaseTime)}
            </span>
          </div>
        </div>

        {/* ========================================================= */}
        {/* MAIN BODY AREA: Left Large Table + Right Supplier/Totals   */}
        {/* ========================================================= */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 bg-slate-50">
          {/* ======================================================= */}
          {/* LEFT: Large Purchase Item Table & Fast Search (~65%)    */}
          {/* ======================================================= */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-200">
            {/* 1. Fast Catalog Search & Barcode Scan Bar */}
            <div className="p-3 bg-white border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-slate-400">
                    <Search className="w-4 h-4 text-blue-600" />
                    <Barcode className="w-4 h-4 text-slate-400" />
                  </div>
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={catalogSearchQuery}
                    onChange={(e) => {
                      setCatalogSearchQuery(e.target.value);
                      setIsCatalogSearchFocused(true);
                    }}
                    onFocus={() => setIsCatalogSearchFocused(true)}
                    placeholder="Search existing inventory catalog by name, brand, SKU or barcode (F1)..."
                    className="w-full pl-16 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm font-medium focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all shadow-2xs"
                  />
                  {catalogSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setCatalogSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}

                  {/* Autocomplete Suggestions Dropdown */}
                  {isCatalogSearchFocused && catalogSearchQuery.trim().length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-slate-200 z-30 max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {filteredCatalogProducts.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-500">
                          No matching catalog product found. You can add a new item row directly in the table below!
                        </div>
                      ) : (
                        filteredCatalogProducts.slice(0, 8).map((product) => (
                          <div
                            key={product.id}
                            onClick={() => handleAddCatalogProduct(product)}
                            className="p-2.5 hover:bg-blue-50/80 cursor-pointer flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 text-xs">
                                {product.category === 'phones' ? '📱' : product.category === 'spare_parts' ? '🔧' : '🎧'}
                              </span>
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-slate-900 truncate">
                                  {product.brand ? `${product.brand} ` : ''}{product.name}
                                </div>
                                <div className="text-[10px] text-slate-500 flex items-center gap-2">
                                  <span>SKU: {product.code || product.sku || 'N/A'}</span>
                                  <span>•</span>
                                  <span className="text-slate-600 font-semibold">
                                    Current In Stock: {product.stock}
                                  </span>
                                  {product.hasImei && (
                                    <span className="px-1.5 py-0.2 bg-purple-50 text-purple-700 rounded text-[9px] font-bold border border-purple-200">
                                      IMEI Tracked
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-mono font-extrabold text-xs text-slate-700">
                                Cost: {formatBHD(product.costPrice || 0)}
                              </div>
                              <span className="text-[10px] text-blue-600 font-semibold hover:underline">
                                + Add to Invoice
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {/* Clear "Add Item" Action (Requirement 5 & 6) */}
                <button
                  type="button"
                  id="btn-purchase-add-item-header"
                  onClick={() => handleOpenAddItemModal()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl text-xs font-extrabold shrink-0 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Item</span>
                </button>

                {/* Catalog Drawer Toggle */}
                <button
                  type="button"
                  onClick={() => setShowCatalogDrawer(!showCatalogDrawer)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 transition-colors border flex items-center gap-1.5 cursor-pointer ${
                    showCatalogDrawer
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                  title="Browse Catalog Items"
                >
                  <Layers className="w-4 h-4 text-blue-500" />
                  <span className="hidden sm:inline">Catalog</span>
                </button>
              </div>

              {/* Category Pills & Quick Filters */}
              <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-1 text-xs no-scrollbar">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
                  Filter:
                </span>
                {[
                  { id: 'all', label: 'All Items' },
                  { id: 'phones', label: '📱 Mobile Phones' },
                  { id: 'accessories', label: '🎧 Accessories' },
                  { id: 'spare_parts', label: '🔧 Spare Parts' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryTab(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selectedCategoryTab === cat.id
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Expandable Quick Catalog Drawer */}
            {showCatalogDrawer && (
              <div className="p-3 bg-slate-100 border-b border-slate-200 max-h-44 overflow-y-auto shrink-0 animate-in slide-in-from-top duration-150">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {filteredCatalogProducts.slice(0, 12).map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => handleAddCatalogProduct(product)}
                      className="p-2 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-400 rounded-xl text-left transition-all shadow-2xs group flex flex-col justify-between cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-xs text-slate-900 line-clamp-1 group-hover:text-blue-600">
                          {product.name}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Stock: {product.stock}
                        </div>
                      </div>
                      <div className="font-mono font-bold text-xs text-slate-700 mt-1">
                        Cost: {formatBHD(product.costPrice || 0)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 2. Large Accounting Purchase Item Table */}
            <div className="flex-1 overflow-y-auto min-h-0 bg-white">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-100 text-slate-700 text-[11px] font-extrabold uppercase tracking-wider border-b border-slate-200 shadow-2xs z-10">
                  <tr>
                    <th className="py-2.5 px-2 text-center w-8">#</th>
                    <th className="py-2.5 px-3 min-w-[190px]">Item Description</th>
                    <th className="py-2.5 px-2.5 w-48">Barcode</th>
                    <th className="py-2.5 px-2 w-26">Category</th>
                    <th className="py-2.5 px-2.5 w-36">Serial / IMEI</th>
                    <th className="py-2.5 px-1.5 text-center w-14">Stock</th>
                    <th className="py-2.5 px-2 text-center w-24">Qty</th>
                    <th className="py-2.5 px-2.5 text-right w-28">Cost (BHD)</th>
                    <th className="py-2.5 px-2 text-right w-24">Retail (BHD)</th>
                    <th className="py-2.5 px-1.5 text-center w-14">VAT</th>
                    <th className="py-2.5 px-3 text-right w-28">Total Cost</th>
                    <th className="py-2.5 px-2 text-center w-16">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-16 px-4 text-center">
                        <div className="max-w-md mx-auto flex flex-col items-center justify-center p-8 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 shadow-2xs">
                          <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mb-3 shadow-inner">
                            <Package className="w-7 h-7" />
                          </div>
                          <h4 className="text-base font-black text-slate-800 tracking-tight">
                            Item Table is Empty
                          </h4>
                          <p className="text-xs text-slate-500 mt-1 mb-5 text-center max-w-sm leading-relaxed">
                            No items have been added to this purchase yet. Click <strong className="text-slate-700">&quot;Add Item&quot;</strong> to choose an existing inventory item or create a new product with barcode, pricing, stock, IMEI tracking and VAT.
                          </p>
                          <button
                            type="button"
                            id="btn-purchase-add-item-empty"
                            onClick={() => handleOpenAddItemModal()}
                            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 shadow-md hover:shadow-blue-500/25 transition-all cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Add Item</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    items.map((item, index) => {
                    const matchedProd = state.products.find((p) => p.id === item.productId);
                    const isPhone = item.category === 'phones';
                    const enteredImeis = item.imeis
                      ? item.imeis.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
                      : [];
                    const isImeiCountMatching = isPhone ? enteredImeis.length === item.quantity : true;
                    const barcodeDup = getBarcodeDuplicateStatus(item.barcode || '', index, item.productId);

                    return (
                      <React.Fragment key={index}>
                        <tr className="hover:bg-blue-50/40 transition-colors group">
                          {/* 1. Row # */}
                          <td className="py-2.5 px-2 text-center text-slate-400 font-mono text-xs font-semibold">
                            {index + 1}
                          </td>

                          {/* 2. Item Description (Editable + Catalog Picker) */}
                          <td className="py-2.5 px-3">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  required
                                  placeholder="Type item name or select below..."
                                  value={item.name}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setItems((prev) =>
                                      prev.map((it, i) => (i === index ? { ...it, name: val } : it))
                                    );
                                  }}
                                  className="w-full px-2 py-1 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-md text-xs font-bold text-slate-900 focus:outline-hidden"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <select
                                  value={item.productId || ''}
                                  onChange={(e) => handleSelectExistingProduct(index, e.target.value)}
                                  className="text-[10px] text-blue-600 bg-white border border-slate-200 rounded px-1.5 py-0.5 max-w-[180px] truncate"
                                  title="Pick existing product to link"
                                >
                                  <option value="">Catalog link (optional)...</option>
                                  {state.products.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} ({p.stock} in stock)
                                    </option>
                                  ))}
                                </select>
                                {(item.sku || matchedProd?.sku || matchedProd?.code) && (
                                  <span className="text-[10px] font-mono text-slate-400">
                                    SKU: {item.sku || matchedProd?.sku || matchedProd?.code}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                <input
                                  type="text"
                                  placeholder="Warranty (optional, e.g. 1 Year Warranty)..."
                                  value={item.warranty || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setItems((prev) =>
                                      prev.map((it, i) => (i === index ? { ...it, warranty: val } : it))
                                    );
                                  }}
                                  className="px-2 py-0.5 bg-white border border-slate-200 focus:border-emerald-500 rounded text-[10px] text-slate-700 w-48 focus:outline-hidden"
                                  title="Optional item warranty"
                                />
                                {item.warranty && item.warranty.trim() && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                                    <span>{item.warranty.trim()}</span>
                                    <span className="font-extrabold text-emerald-800">• Verified ✓</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* 3. Barcode (Editable + Auto Generate + Duplicate Check) */}
                          <td className="py-2.5 px-2.5">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  placeholder="Auto/Custom..."
                                  value={item.barcode || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setItems((prev) =>
                                      prev.map((it, i) => (i === index ? { ...it, barcode: val } : it))
                                    );
                                  }}
                                  className={`w-full px-2 py-1 bg-slate-50 focus:bg-white border rounded text-xs font-mono font-bold focus:outline-hidden ${
                                    barcodeDup
                                      ? 'border-rose-400 text-rose-700 focus:border-rose-500'
                                      : 'border-slate-200 text-slate-800 focus:border-blue-500'
                                  }`}
                                  title="Custom Barcode or click Auto"
                                />
                                {!item.productId && !matchedProd && (
                                  <button
                                    type="button"
                                    onClick={() => handleAutoGenerateBarcode(index)}
                                    title="Auto-generate unique retail barcode"
                                    className="px-1.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[10px] font-bold flex items-center gap-0.5 cursor-pointer shrink-0 transition-colors"
                                  >
                                    <Sparkles className="w-3 h-3 text-blue-600" />
                                    <span>Auto</span>
                                  </button>
                                )}
                              </div>
                              {/* Inline status feedback */}
                              {barcodeDup ? (
                                <div className="text-[10px] text-rose-600 font-bold flex items-center gap-0.5 line-clamp-1">
                                  <AlertCircle className="w-3 h-3 shrink-0" />
                                  <span>{barcodeDup}</span>
                                </div>
                              ) : matchedProd?.barcode && item.barcode === matchedProd.barcode ? (
                                <div className="text-[10px] text-emerald-600 font-medium flex items-center gap-0.5">
                                  <Check className="w-3 h-3 shrink-0" />
                                  <span>Reusing Catalog Barcode</span>
                                </div>
                              ) : null}
                            </div>
                          </td>

                          {/* 4. Category Selector */}
                          <td className="py-2.5 px-2">
                            <select
                              value={item.category}
                              onChange={(e) => {
                                const val = e.target.value as ProductCategory;
                                setItems((prev) =>
                                  prev.map((it, i) => (i === index ? { ...it, category: val } : it))
                                );
                              }}
                              className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs font-semibold text-slate-800 focus:outline-hidden focus:border-blue-500"
                            >
                              <option value="phones">📱 Phones</option>
                              <option value="accessories">🎧 Accessories</option>
                              <option value="spare_parts">🔧 Spare Parts</option>
                            </select>
                          </td>

                          {/* 5. Serial / IMEI Column */}
                          <td className="py-2.5 px-2.5">
                            {isPhone ? (
                              <div className="space-y-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveImeiRowIndex(activeImeiRowIndex === index ? null : index)
                                  }
                                  className={`px-2 py-1 rounded text-[11px] font-mono font-bold flex items-center gap-1 border transition-colors cursor-pointer ${
                                    isImeiCountMatching && enteredImeis.length > 0
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                      : enteredImeis.length > 0
                                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                                      : 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100'
                                  }`}
                                >
                                  <Smartphone className="w-3 h-3" />
                                  <span>
                                    {enteredImeis.length} / {item.quantity} IMEI{item.quantity > 1 ? 's' : ''}
                                  </span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-slate-300 font-mono text-xs">—</span>
                            )}
                          </td>

                          {/* 6. In Stock Reference */}
                          <td className="py-2.5 px-1.5 text-center font-mono text-xs text-slate-500">
                            {matchedProd ? matchedProd.stock : '—'}
                          </td>

                          {/* 7. Quantity */}
                          <td className="py-2.5 px-2">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const newQty = Math.max(1, item.quantity - 1);
                                  setItems((prev) =>
                                    prev.map((it, i) => (i === index ? { ...it, quantity: newQty } : it))
                                  );
                                }}
                                className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10) || 1;
                                  setItems((prev) =>
                                    prev.map((it, i) => (i === index ? { ...it, quantity: val } : it))
                                  );
                                }}
                                className="w-10 py-0.5 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-hidden focus:border-blue-500"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const newQty = item.quantity + 1;
                                  setItems((prev) =>
                                    prev.map((it, i) => (i === index ? { ...it, quantity: newQty } : it))
                                  );
                                }}
                                className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs"
                              >
                                +
                              </button>
                            </div>
                          </td>

                          {/* 8. Unit Cost Price (BHD) */}
                          <td className="py-2.5 px-2.5 text-right">
                            <div className="inline-flex items-center justify-end gap-1 bg-slate-50 hover:bg-white focus-within:bg-white border border-slate-200 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 rounded-md px-1.5 py-0.5">
                              <span className="text-[10px] text-slate-400 font-mono">BD</span>
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                value={item.costPrice}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setItems((prev) =>
                                    prev.map((it, i) => (i === index ? { ...it, costPrice: val } : it))
                                  );
                                }}
                                className="w-18 text-right font-mono font-bold text-xs bg-transparent focus:outline-hidden"
                                title="Unit Cost Price"
                              />
                            </div>
                          </td>

                          {/* 9. Selling Price (BHD) for Barcode Label */}
                          <td className="py-2.5 px-2 text-right">
                            <div className="inline-flex items-center justify-end gap-0.5 bg-slate-50 hover:bg-white focus-within:bg-white border border-slate-200 focus-within:border-emerald-500 rounded-md px-1 py-0.5">
                              <span className="text-[9px] text-slate-400 font-mono">BD</span>
                              <input
                                type="number"
                                step="0.050"
                                min="0"
                                placeholder="0.000"
                                value={item.sellingPrice || ''}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setItems((prev) =>
                                    prev.map((it, i) => (i === index ? { ...it, sellingPrice: val } : it))
                                  );
                                }}
                                className="w-16 text-right font-mono font-bold text-xs bg-transparent focus:outline-hidden text-emerald-700"
                                title="Selling Price for Barcode Labels"
                              />
                            </div>
                          </td>

                          {/* 10. VAT Indicator */}
                          <td className="py-2.5 px-1.5 text-center">
                            <span className="text-[10px] font-bold px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded">
                              {vatRateType === '10' ? '10%' : '0%'}
                            </span>
                          </td>

                          {/* 11. Line Total Amount */}
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 text-xs">
                            {formatBHD((item.costPrice || 0) * (item.quantity || 1))}
                          </td>

                          {/* 12. Actions (Edit in Modal & Remove) */}
                          <td className="py-2.5 px-2 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenAddItemModal(item, index)}
                                className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                                title="Edit item in Add Item modal"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeItemRow(index)}
                                className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                                title="Remove item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Inline Expandable IMEI Entry Drawer */}
                        {isPhone && activeImeiRowIndex === index && (
                          <tr className="bg-purple-50/50">
                            <td colSpan={12} className="p-3 border-y border-purple-200/60">
                              <div className="space-y-1.5 max-w-2xl">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                                    <Smartphone className="w-3.5 h-3.5 text-purple-600" />
                                    <span>Enter Serial / IMEI Numbers for "{item.name || 'Mobile Phone'}"</span>
                                  </span>
                                  <span
                                    className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full ${
                                      isImeiCountMatching && enteredImeis.length > 0
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {enteredImeis.length} of {item.quantity} IMEI(s) entered
                                  </span>
                                </div>
                                <textarea
                                  rows={2}
                                  placeholder="Type or scan 15-digit IMEIs separated by commas or new lines (e.g. 358920114829999, 358920114829998)..."
                                  value={item.imeis || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setItems((prev) =>
                                      prev.map((it, i) => (i === index ? { ...it, imeis: val } : it))
                                    );
                                  }}
                                  className="w-full px-3 py-1.5 bg-white border border-purple-300 focus:border-purple-600 rounded-lg text-xs font-mono text-slate-900 focus:outline-hidden"
                                />
                                <div className="text-[11px] text-purple-700 flex items-center justify-between">
                                  <span>Each IMEI will be auto-registered into stock inventory as available.</span>
                                  <button
                                    type="button"
                                    onClick={() => setActiveImeiRowIndex(null)}
                                    className="font-bold underline cursor-pointer"
                                  >
                                    Done
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
                </tbody>
              </table>
            </div>

            {/* Table Bottom Summary Strip */}
            <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600 shrink-0">
              <div className="flex items-center gap-4">
                <span>Total Line Items: <strong className="text-slate-900">{items.length}</strong></span>
                <span>Total Quantity: <strong className="text-slate-900">{totalQuantity}</strong> pcs</span>
              </div>
              <div className="flex items-center gap-2">
                <span>Gross Cost Subtotal:</span>
                <strong className="text-slate-900 font-mono text-sm">{formatBHD(subtotal)}</strong>
              </div>
            </div>
          </div>

          {/* ======================================================= */}
          {/* RIGHT: Supplier, Payment & Financial Totals (~35%)      */}
          {/* ======================================================= */}
          <div className="w-full lg:w-[440px] xl:w-[480px] bg-white flex flex-col overflow-y-auto shrink-0 divide-y divide-slate-200">
            {/* 1. Supplier / Vendor Section */}
            <div className="p-3.5 space-y-2.5">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-blue-600" />
                <span>Supplier / Vendor Information</span>
              </span>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Supplier *
                </label>
                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                >
                  {state.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.companyName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Supplier Info Pill */}
              {selectedSupplierObj && (
                <div className="p-2.5 bg-blue-50/70 border border-blue-200/80 rounded-xl text-xs text-blue-900 space-y-1">
                  <div className="flex items-center justify-between font-bold">
                    <span>{selectedSupplierObj.companyName}</span>
                    <span className="text-amber-800 font-mono text-[11px]">
                      Due: {formatBHD(selectedSupplierObj.balanceDue || 0)}
                    </span>
                  </div>
                  <div className="text-[11px] text-blue-700 flex items-center gap-2">
                    <span>Contact: {selectedSupplierObj.contactPerson || selectedSupplierObj.phone}</span>
                    {selectedSupplierObj.vatNumber && (
                      <>
                        <span>•</span>
                        <span className="font-mono">TRN: {selectedSupplierObj.vatNumber}</span>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Supplier Invoice / Bill Number */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Supplier Invoice / Bill # *
                </label>
                <input
                  type="text"
                  required
                  value={supplierInvoiceNo}
                  onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                  placeholder="e.g. ALG-INV-9921 / BILL-8842"
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                />
              </div>

              {/* Receive Stock Into (Showroom / Godown) */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Receive Stock Into (Location)
                </label>
                <select
                  value={targetLocationId}
                  onChange={(e) => setTargetLocationId(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                >
                  {locationOptions.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}{loc.isMainShowroom ? ' (Default)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 2. Tax & Payment Method */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">Bahrain VAT Rate</span>
                <div className="inline-flex rounded border border-slate-300 p-0.5 bg-slate-100 text-xs">
                  <button
                    type="button"
                    onClick={() => setVatRateType('10')}
                    className={`px-2.5 py-0.5 rounded font-bold cursor-pointer transition-all ${
                      vatRateType === '10' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    10% Standard
                  </button>
                  <button
                    type="button"
                    onClick={() => setVatRateType('0')}
                    className={`px-2.5 py-0.5 rounded font-bold cursor-pointer transition-all ${
                      vatRateType === '0' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    0% Exempt
                  </button>
                </div>
              </div>

              <div>
                <span className="text-xs font-bold text-slate-900 block mb-1.5">
                  Payment Method to Supplier
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'bank_transfer', label: 'Bank Wire', icon: Building2 },
                    { id: 'benefit_pay', label: 'BenefitPay', icon: QrCode },
                    { id: 'cash', label: 'Cash', icon: Banknote },
                    { id: 'card', label: 'Debit/Card', icon: CreditCard },
                    { id: 'supplier_credit', label: 'Credit (Due)', icon: FileText },
                  ].map((m) => {
                    const Icon = m.icon;
                    const isSelected = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`p-2 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-1 border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span className="text-[11px]">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 3. Purchase Notes */}
            <div className="p-3.5 space-y-1">
              <span className="text-[11px] font-bold text-slate-600 block">
                Shipment / Purchase Notes (Optional)
              </span>
              <input
                type="text"
                value={poNotes}
                onChange={(e) => setPoNotes(e.target.value)}
                placeholder="e.g. Received via DHL Express, 1 year warranty"
                className="w-full px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs"
              />
            </div>

            {/* 4. Financial Calculations Summary (Vyapar-Style Bottom Breakdown) */}
            <div className="p-4 bg-slate-50/70 space-y-2 text-xs mt-auto">
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal (Excl. VAT):</span>
                <span className="font-mono font-bold text-slate-800">{formatBHD(subtotal)}</span>
              </div>

              {/* Discount Row */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <span className="text-slate-600">Supplier Discount:</span>
                  <div className="inline-flex rounded border border-slate-300 p-0.5 bg-white text-[10px]">
                    <button
                      type="button"
                      onClick={() => setDiscountType('fixed')}
                      className={`px-1 rounded ${discountType === 'fixed' ? 'bg-blue-600 text-white font-bold' : 'text-slate-500'}`}
                    >
                      BD
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('percent')}
                      className={`px-1 rounded ${discountType === 'percent' ? 'bg-blue-600 text-white font-bold' : 'text-slate-500'}`}
                    >
                      %
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1">
                  <input
                    type="number"
                    min="0"
                    step={discountType === 'percent' ? '1' : '0.5'}
                    value={discountAmount || ''}
                    onChange={(e) => setDiscountAmount(parseFloat(e.target.value) || 0)}
                    placeholder="0.000"
                    className="w-20 px-2 py-0.5 text-right font-mono font-bold bg-white border border-slate-300 rounded text-xs"
                  />
                  {discountValue > 0 && (
                    <span className="text-rose-600 font-mono font-semibold text-[11px]">
                      (-{formatBHD(discountValue)})
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between text-slate-600">
                <span>Bahrain VAT ({vatRateType === '10' ? '10%' : '0%'}):</span>
                <span className="font-mono font-bold text-slate-800">{formatBHD(taxAmount)}</span>
              </div>

              {/* Grand Total Cost */}
              <div className="pt-2 border-t border-slate-300 flex items-baseline justify-between">
                <span className="text-sm font-extrabold text-slate-900 uppercase tracking-tight">
                  Grand Total (Cost)
                </span>
                <span className="text-xl font-extrabold text-blue-700 font-mono tracking-tight">
                  {formatBHD(grandTotal)}
                </span>
              </div>

              {/* Paid to Supplier & Outstanding Due */}
              <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 bg-white rounded-lg border border-slate-200">
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[10px] text-slate-500 font-bold">Paid to Supplier</span>
                    <button
                      type="button"
                      onClick={() => setPaidAmountInput(grandTotal.toFixed(3))}
                      className="text-[10px] text-blue-600 font-bold hover:underline"
                    >
                      Full
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-slate-400 font-mono">BD</span>
                    <input
                      type="number"
                      step="0.001"
                      disabled={paymentMethod === 'customer_credit' || paymentMethod === 'supplier_credit'}
                      value={
                        paymentMethod === 'customer_credit' || paymentMethod === 'supplier_credit'
                          ? '0.000'
                          : paidAmountInput || grandTotal.toFixed(3)
                      }
                      onChange={(e) => setPaidAmountInput(e.target.value)}
                      className="w-full font-mono font-extrabold text-slate-900 bg-transparent focus:outline-hidden text-xs"
                    />
                  </div>
                </div>

                <div
                  className={`p-2 rounded-lg border ${
                    dueAmount > 0
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <span className="text-[10px] font-bold block mb-0.5">Supplier Due Balance</span>
                  <div className="font-mono font-extrabold text-xs">
                    {formatBHD(dueAmount)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* FIXED BOTTOM ACTION BAR (Accounting Software Footers)      */}
        {/* ========================================================= */}
        <div className="px-4 sm:px-6 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0 border-t border-slate-800">
          {/* Left Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearAll}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Clear All
            </button>
            <button
              type="button"
              onClick={() => addItemRow()}
              className="px-3 py-1.5 bg-slate-800 hover:bg-blue-900/40 text-blue-300 hover:text-blue-200 rounded-xl text-xs font-semibold border border-slate-700 transition-colors cursor-pointer flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Line Item</span>
            </button>
            <div className="hidden sm:block text-xs text-slate-400 border-l border-slate-700 pl-3">
              Total Cost: <strong className="text-white font-mono">{formatBHD(grandTotal)}</strong>
            </div>
          </div>

          {/* Right Primary Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-end">
            {onMinimize && (
              <button
                type="button"
                onClick={handleMinimize}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 border border-slate-700"
                title="Minimize window without clearing entered purchase data"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Minimize</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-2 bg-slate-800 hover:bg-rose-600/90 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              title="Close purchase window and clear temporary items"
            >
              Close (X)
            </button>

            {/* Requirement 6: Save & New Purchase */}
            <button
              type="button"
              onClick={() => handleSavePurchase('save_and_new')}
              disabled={isProcessing || items.length === 0}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-blue-300 hover:text-white rounded-xl text-xs font-bold border border-slate-700 flex items-center gap-1.5 transition-all cursor-pointer"
              title="Save this purchase and immediately open a blank purchase form"
            >
              <PlusCircle className="w-4 h-4 text-blue-400" />
              <span>Save &amp; New Purchase</span>
            </button>

            {/* Save & Print Note */}
            <button
              type="button"
              onClick={() => handleSavePurchase('save_and_print')}
              disabled={isProcessing || items.length === 0}
              className="px-3.5 py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            >
              <Printer className="w-4 h-4 text-blue-300" />
              <span>Save &amp; Print</span>
            </button>

            {/* Requirement 6 & 7: Save & Generate Barcode */}
            <button
              type="button"
              onClick={() => handleSavePurchase('save_and_barcode')}
              disabled={isProcessing || items.length === 0}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer shadow-md hover:shadow-indigo-500/25"
              title="Save purchase and open barcode label generator to print stickers"
            >
              <Barcode className="w-4 h-4 text-indigo-200" />
              <span>Save &amp; Generate Barcode</span>
            </button>

            {/* Save Purchase & Receive Stock */}
            <button
              type="button"
              onClick={() => handleSavePurchase('save')}
              disabled={isProcessing || items.length === 0}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer shadow-md hover:shadow-blue-500/20"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>{isProcessing ? 'Processing...' : 'Save Purchase & Receive Stock'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Requirement 7 & 8: Barcode Generate & Print Modal */}
      {barcodeModalOpen && barcodeModalData && (
        <BarcodePrintModal
          isOpen={barcodeModalOpen}
          onClose={() => {
            setBarcodeModalOpen(false);
            setBarcodeModalData(null);
            resetPurchaseSession();
            onClose();
          }}
          purchaseNumber={barcodeModalData.purchaseNumber}
          supplierName={barcodeModalData.supplierName}
          items={barcodeModalData.items}
          onUpdateItemBarcode={(idx, newBarcode, newPrice, newSku) => {
            setBarcodeModalData((prev) => {
              if (!prev) return prev;
              const updated = [...prev.items];
              if (updated[idx]) {
                updated[idx] = {
                  ...updated[idx],
                  barcode: newBarcode,
                  ...(newPrice !== undefined ? { sellingPrice: newPrice } : {}),
                  ...(newSku !== undefined ? { sku: newSku } : {}),
                };
              }
              return { ...prev, items: updated };
            });

            // Also update the catalog product in storage if linked
            const targetItem = barcodeModalData.items[idx];
            if (targetItem?.productId) {
              storage.updateProduct(targetItem.productId, {
                barcode: newBarcode,
                ...(newPrice !== undefined ? { sellingPrice: newPrice } : {}),
                ...(newSku !== undefined && newSku.trim()
                  ? { sku: newSku.trim(), code: newSku.trim() }
                  : {}),
              });
            }
          }}
        />
      )}

      {/* Requirement 6, 7 & 8: Add Item Modal */}
      {addItemModalOpen && (
        <PurchaseAddItemModal
          isOpen={addItemModalOpen}
          onClose={() => {
            setAddItemModalOpen(false);
            setEditingItemData(null);
          }}
          onSaveItem={handleSaveItemFromModal}
          editingItem={editingItemData?.item || null}
          editingIndex={editingItemData?.index}
          existingItemsBarcodes={existingItemsBarcodes}
        />
      )}
    </div>
  );
};
