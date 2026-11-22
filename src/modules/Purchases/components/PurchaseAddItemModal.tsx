import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Plus,
  Search,
  Sparkles,
  Barcode,
  Package,
  Layers,
  Check,
  AlertCircle,
  Smartphone,
  Tag,
  DollarSign,
  Boxes,
  HelpCircle,
  Hash,
  ShieldCheck,
  Percent
} from 'lucide-react';
import { Product, ProductCategory } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';

export interface PurchaseFormItem {
  productId?: string;
  name: string;
  category: ProductCategory;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  imeis?: string;
  barcode?: string;
  sku?: string;
  description?: string;
  warranty?: string;
  itemType?: 'product' | 'service';
  vatRate?: '10' | '0';
}

interface PurchaseAddItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveItem: (item: PurchaseFormItem, editingIndex?: number) => void;
  editingItem?: PurchaseFormItem | null;
  editingIndex?: number;
  existingItemsBarcodes?: { barcode: string; rowIndex: number }[];
  allowEmptySellingPrice?: boolean;
}

export const PurchaseAddItemModal: React.FC<PurchaseAddItemModalProps> = ({
  isOpen,
  onClose,
  onSaveItem,
  editingItem,
  editingIndex,
  existingItemsBarcodes = [],
  allowEmptySellingPrice = false,
}) => {
  const { state, storage } = useStorage();

  // Mode: Selected existing catalog product or new custom product
  const [selectedProductId, setSelectedProductId] = useState<string | undefined>(undefined);
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [showCatalogPicker, setShowCatalogPicker] = useState(false);

  // Form Fields (Requirement 7)
  const [name, setName] = useState('');
  const [itemType, setItemType] = useState<'product' | 'service'>('product'); // Product/Service selection
  const [category, setCategory] = useState<ProductCategory>('accessories'); // Category
  const [itemCode, setItemCode] = useState(''); // Item Code / SKU
  const [barcode, setBarcode] = useState(''); // Barcode / Assign Code
  const [description, setDescription] = useState(''); // Description
  const [warranty, setWarranty] = useState(''); // Warranty
  const [costPrice, setCostPrice] = useState<string>(''); // Pricing: Purchase Cost
  const [sellingPrice, setSellingPrice] = useState<string>(''); // Pricing: Selling Price
  const [quantity, setQuantity] = useState<number>(1); // Stock: Purchase Quantity
  const [minStock, setMinStock] = useState<number>(2); // Stock: Minimum stock
  const [unit, setUnit] = useState<string>('pcs');
  const [hasImei, setHasImei] = useState<boolean>(false); // Serial/IMEI options
  const [imeisText, setImeisText] = useState<string>('');
  const [vatRate, setVatRate] = useState<'10' | '0'>('10'); // VAT/Tax

  const [validationError, setValidationError] = useState<string | null>(null);

  // Initialize or synchronize when modal opens or editingItem changes
  useEffect(() => {
    if (isOpen) {
      setValidationError(null);
      setCatalogSearchQuery('');
      setShowCatalogPicker(false);

      if (editingItem) {
        // Edit mode
        setSelectedProductId(editingItem.productId);
        setName(editingItem.name || '');
        setItemType(editingItem.itemType || (editingItem.category === 'services' ? 'service' : 'product'));
        setCategory(editingItem.category || 'accessories');
        setItemCode(editingItem.sku || '');
        setBarcode(editingItem.barcode || '');
        setDescription(editingItem.description || '');
        setWarranty(editingItem.warranty ?? '');
        setCostPrice(editingItem.costPrice ? editingItem.costPrice.toString() : '');
        setSellingPrice(editingItem.sellingPrice ? editingItem.sellingPrice.toString() : '');
        setQuantity(editingItem.quantity || 1);
        setHasImei(editingItem.category === 'phones' || !!(editingItem.imeis && editingItem.imeis.trim()));
        setImeisText(editingItem.imeis || '');
        setVatRate(editingItem.vatRate || '10');
      } else {
        // Add mode: Reset to pristine default with auto-generated unique barcode
        setSelectedProductId(undefined);
        setName('');
        setItemType('product');
        setCategory('accessories');
        setItemCode(`SKU-${Date.now().toString().slice(-6)}`);
        setBarcode(
          storage.generateUniqueBarcode(
            '200',
            existingItemsBarcodes.map((b) => b.barcode)
          )
        );
        setDescription('');
        setWarranty('');
        setCostPrice('');
        setSellingPrice('');
        setQuantity(1);
        setMinStock(2);
        setUnit('pcs');
        setHasImei(false);
        setImeisText('');
        setVatRate('10');
      }
    }
  }, [isOpen, editingItem]);

  // When category switches to phones, automatically enable IMEI tracking
  const handleCategoryChange = (newCat: ProductCategory) => {
    setCategory(newCat);
    if (newCat === 'phones') {
      setHasImei(true);
      setItemType('product');
    } else if (newCat === 'services') {
      setItemType('service');
      setHasImei(false);
    }
  };

  // When Product/Service selection changes
  const handleItemTypeChange = (newType: 'product' | 'service') => {
    setItemType(newType);
    if (newType === 'service') {
      setCategory('services');
      setHasImei(false);
    } else if (category === 'services') {
      setCategory('accessories');
    }
  };

  // Requirement 11: Handle selecting an existing Inventory item (do not duplicate)
  const handleSelectExistingProduct = (prod: Product) => {
    setSelectedProductId(prod.id);
    setName(prod.name);
    const prodCategory = (prod.category as ProductCategory) || 'accessories';
    setCategory(prodCategory);
    setItemType(prod.category === 'services' ? 'service' : 'product');
    setItemCode(prod.sku || prod.code || `SKU-${Date.now().toString().slice(-6)}`);

    // Requirement 5: If an item already has a barcode, keep and reuse that barcode
    setBarcode(prod.barcode || prod.code || '');

    setDescription(prod.model ? `${prod.brand || ''} ${prod.model}`.trim() : prod.brand || '');
    setWarranty(prod.warranty ?? '');
    setCostPrice((prod.purchasePrice ?? prod.costPrice ?? 0).toString());
    setSellingPrice((prod.sellingPrice || 0).toString());
    setMinStock(prod.minimumStock ?? prod.reorderLevel ?? 2);
    setUnit(prod.unit || 'pcs');
    setHasImei(prod.hasImei || prodCategory === 'phones');

    setShowCatalogPicker(false);
    setCatalogSearchQuery('');
    setValidationError(null);
  };

  // Unlink / clear catalog link to create as a new standalone product
  const handleUnlinkCatalogProduct = () => {
    setSelectedProductId(undefined);
  };

  // Auto generate barcode (only for unsaved/new items)
  const handleAutoGenerateBarcode = () => {
    if (selectedProductId) return;
    const extraExcluded = [
      barcode,
      ...existingItemsBarcodes
        .filter((b) => editingIndex === undefined || b.rowIndex !== editingIndex)
        .map((b) => b.barcode),
    ];
    const newCode = storage.generateUniqueBarcode('200', extraExcluded);
    setBarcode(newCode);
    setValidationError(null);
  };

  // Auto generate item code / SKU
  const handleAutoGenerateCode = () => {
    const prefix = category === 'phones' ? 'PH' : category === 'accessories' ? 'ACC' : category === 'spare_parts' ? 'PRT' : 'SRV';
    setItemCode(`${prefix}-${Date.now().toString().slice(-6)}`);
  };

  // Duplicate barcode check
  const duplicateBarcodeWarning = useMemo(() => {
    const cleanRaw = barcode.trim();
    if (!cleanRaw) return null;
    const clean = cleanRaw.toLowerCase();

    // Check against catalog products, accessories, IMEIs, repairs, consignment in the same shop
    if (!storage.isBarcodeUnique(cleanRaw, selectedProductId)) {
      return 'This barcode already exists. Please enter a different barcode.';
    }

    // Check other items currently in the purchase table
    const conflictingPurchaseRow = existingItemsBarcodes.find(
      (b) => b.barcode.trim().toLowerCase() === clean && (editingIndex === undefined || b.rowIndex !== editingIndex)
    );
    if (conflictingPurchaseRow) {
      return 'This barcode already exists. Please enter a different barcode.';
    }

    return null;
  }, [barcode, selectedProductId, state.products, state.accessories, state.product_imei, state.repairs, existingItemsBarcodes, editingIndex, storage]);

  // Parsed IMEIs array
  const parsedImeis = useMemo(() => {
    if (!imeisText.trim()) return [];
    return imeisText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [imeisText]);

  // Filtered catalog products for quick-select picker
  const filteredCatalog = useMemo(() => {
    if (!catalogSearchQuery.trim()) return state.products.slice(0, 10);
    const q = catalogSearchQuery.toLowerCase().trim();
    return state.products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.sku && p.sku.toLowerCase().includes(q)) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.brand && p.brand.toLowerCase().includes(q))
      )
      .slice(0, 15);
  }, [state.products, catalogSearchQuery]);

  if (!isOpen) return null;

  // Save Item handler
  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const cleanName = name.trim();
    if (!cleanName) {
      setValidationError('Item Name is required.');
      return;
    }

    const costNum = parseFloat(costPrice);
    if (isNaN(costNum) || costNum < 0) {
      setValidationError('Please enter a valid purchase/cost price (0.000 or greater).');
      return;
    }

    const parsedSelling = parseFloat(sellingPrice);
    const priceNum =
      !isNaN(parsedSelling) && parsedSelling > 0
        ? parsedSelling
        : allowEmptySellingPrice
        ? 0
        : Number((costNum * 1.25).toFixed(3));

    if (quantity < 1) {
      setValidationError('Purchase quantity must be at least 1.');
      return;
    }

    if (duplicateBarcodeWarning) {
      setValidationError(duplicateBarcodeWarning);
      return;
    }

    // If IMEI tracked or phone category
    if (hasImei || category === 'phones') {
      if (parsedImeis.length > 0 && parsedImeis.length !== quantity) {
        setValidationError(
          `Entered ${parsedImeis.length} IMEI(s) for quantity of ${quantity}. Please enter exactly ${quantity} IMEI(s) or clear the field.`
        );
        return;
      }
    }

    // Construct valid item
    const newItem: PurchaseFormItem = {
      productId: selectedProductId,
      name: cleanName,
      category,
      itemType,
      costPrice: costNum,
      sellingPrice: priceNum,
      quantity,
      barcode: barcode.trim() || undefined,
      sku: itemCode.trim() || undefined,
      description: description.trim() || undefined,
      warranty: warranty.trim() || undefined,
      imeis: hasImei && parsedImeis.length > 0 ? parsedImeis.join('\n') : undefined,
      vatRate,
    };

    onSaveItem(newItem, editingIndex);
    onClose();
  };

  const selectedProduct = selectedProductId ? state.products.find((p) => p.id === selectedProductId) : null;

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[94vh] flex flex-col overflow-hidden my-auto animate-in zoom-in-95">
        {/* ========================================================= */}
        {/* HEADER                                                    */}
        {/* ========================================================= */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-white tracking-tight">
                {editingItem ? 'Edit Purchase Item' : 'Add Item to Purchase'}
              </h3>
              <p className="text-[11px] text-slate-300">
                Item details, barcode, pricing, stock, IMEI tracking &amp; VAT
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ========================================================= */}
        {/* FORM BODY (Scrollable)                                    */}
        {/* ========================================================= */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Validation Error Alert */}
          {validationError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Quick Catalog Link Banner (Requirement 11: Avoid duplicate items) */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-600" />
                <span>Inventory Catalog Link (Optional)</span>
              </span>
              <button
                type="button"
                onClick={() => setShowCatalogPicker(!showCatalogPicker)}
                className="text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                {showCatalogPicker ? 'Hide Catalog Picker' : 'Browse Inventory Items'}
              </button>
            </div>

            {selectedProduct ? (
              <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-extrabold text-blue-950 truncate flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Linked to: {selectedProduct.name}</span>
                  </div>
                  <div className="text-[10px] text-blue-700 font-mono mt-0.5">
                    SKU: {selectedProduct.sku || selectedProduct.code} • Stock: {selectedProduct.stock} pcs • Barcode: {selectedProduct.barcode || 'None'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleUnlinkCatalogProduct}
                  className="px-2 py-1 bg-white hover:bg-rose-50 text-rose-700 border border-slate-200 rounded text-[10px] font-bold cursor-pointer shrink-0 transition-colors"
                  title="Unlink and create as new independent product"
                >
                  Unlink
                </button>
              </div>
            ) : (
              showCatalogPicker && (
                <div className="space-y-2 pt-1">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search catalog by name, SKU or barcode..."
                      value={catalogSearchQuery}
                      onChange={(e) => setCatalogSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200 rounded-lg shadow-inner">
                    {filteredCatalog.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectExistingProduct(p)}
                        className="w-full text-left p-2 hover:bg-blue-50 flex items-center justify-between text-xs transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">{p.name}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            SKU: {p.sku || p.code || '—'} | Barcode: {p.barcode || 'None'}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono font-bold text-blue-600">{formatBHD(p.costPrice || 0)}</span>
                          <span className="block text-[9px] text-slate-400">{p.stock} in stock</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>

          {/* 1. Item Name (Requirement 7) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Item Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Apple iPhone 15 Pro 128GB / Anker 30W Fast Charger"
              className="w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-600 rounded-xl text-xs font-bold text-slate-900 focus:outline-hidden transition-colors"
            />
          </div>

          {/* 2. Product/Service selection & Category (Requirement 7) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Product/Service selection */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Item Type *
              </label>
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleItemTypeChange('product')}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    itemType === 'product'
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>Product</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleItemTypeChange('service')}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    itemType === 'service'
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>Service</span>
                </button>
              </div>
            </div>

            {/* Category */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as ProductCategory)}
                className="w-full px-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-600 rounded-xl text-xs font-bold text-slate-800 focus:outline-hidden"
              >
                <option value="phones">📱 Mobile Phones</option>
                <option value="accessories">🎧 Accessories</option>
                <option value="spare_parts">🔧 Spare Parts</option>
                <option value="services">🛠️ Repair Services</option>
              </select>
            </div>
          </div>

          {/* 3. Item Code & Barcode/Assign Code (Requirement 7) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Item Code */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                <span>Item Code / SKU</span>
                <button
                  type="button"
                  onClick={handleAutoGenerateCode}
                  className="text-[10px] text-blue-600 hover:text-blue-800 font-bold lowercase cursor-pointer"
                >
                  generate
                </button>
              </label>
              <div className="relative">
                <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={itemCode}
                  onChange={(e) => setItemCode(e.target.value)}
                  placeholder="e.g. SKU-10293"
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-600 rounded-xl text-xs font-mono font-bold text-slate-800 focus:outline-hidden"
                />
              </div>
            </div>

            {/* Barcode / Assign Code */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                <span>Barcode / Assign Code</span>
                <span className="text-[10px] text-slate-400 font-normal">Auto or Manual</span>
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Barcode className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => {
                      setBarcode(e.target.value);
                      setValidationError(null);
                    }}
                    placeholder="Scan or enter Barcode..."
                    className={`w-full pl-9 pr-3 py-2 bg-slate-50 focus:bg-white border rounded-xl text-xs font-mono font-bold focus:outline-hidden transition-colors ${
                      duplicateBarcodeWarning
                        ? 'border-rose-400 text-rose-800 bg-rose-50/50'
                        : 'border-slate-200 text-slate-900 focus:border-blue-600'
                    }`}
                  />
                </div>
                {!selectedProductId && (
                  <button
                    type="button"
                    onClick={handleAutoGenerateBarcode}
                    className="px-2.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors shadow-2xs"
                    title="Generate unique EAN-13 barcode"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Auto</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {duplicateBarcodeWarning && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px] font-bold flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>{duplicateBarcodeWarning}</span>
            </div>
          )}

          {/* 4. Description & Warranty (Requirement 7) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Description / Model / Notes
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. 256GB Titanium Blue, Model A3106"
                className="w-full px-3.5 py-2 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-600 rounded-xl text-xs font-medium text-slate-800 focus:outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Warranty (Optional)
              </label>
              <input
                type="text"
                value={warranty}
                onChange={(e) => setWarranty(e.target.value)}
                placeholder="e.g. 1 Year Official Warranty (Optional)"
                className="w-full px-3.5 py-2 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-600 rounded-xl text-xs font-medium text-slate-800 focus:outline-hidden"
              />
            </div>
          </div>

          {/* 5. Pricing (Cost Price & Selling Price) (Requirement 7) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
            <div>
              <label className="block text-xs font-extrabold text-slate-800 uppercase tracking-wider mb-1">
                Purchase / Cost Price (BHD) *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                  BD
                </span>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  required
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  placeholder="0.000"
                  className="w-full pl-10 pr-3 py-2 bg-white border border-slate-300 focus:border-blue-600 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-hidden"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-800 uppercase tracking-wider mb-1 flex items-center justify-between">
                <span>Retail / Selling Price (BHD)</span>
                {costPrice && sellingPrice && parseFloat(sellingPrice) > parseFloat(costPrice) && (
                  <span className="text-[10px] text-emerald-700 font-mono font-bold">
                    +{(((parseFloat(sellingPrice) - parseFloat(costPrice)) / parseFloat(costPrice)) * 100).toFixed(0)}% margin
                  </span>
                )}
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-emerald-600">
                  BD
                </span>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0.000"
                  className="w-full pl-10 pr-3 py-2 bg-white border border-slate-300 focus:border-emerald-600 rounded-xl text-xs font-mono font-bold text-emerald-700 focus:outline-hidden"
                />
              </div>
            </div>
          </div>

          {/* 6. Stock: Purchase Quantity & Minimum Stock (Requirement 7) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Purchase Qty *
              </label>
              <div className="flex items-center bg-slate-50 rounded-xl border border-slate-200 p-1">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  className="px-2.5 py-1 text-slate-600 hover:bg-white rounded-lg disabled:opacity-30 cursor-pointer"
                >
                  -
                </button>
                <input
                  type="number"
                  min="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full text-center bg-transparent font-mono font-bold text-xs focus:outline-hidden"
                />
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="px-2.5 py-1 text-slate-600 hover:bg-white rounded-lg cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Unit
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-hidden"
              >
                <option value="pcs">Pieces (pcs)</option>
                <option value="box">Box</option>
                <option value="set">Set</option>
                <option value="pack">Pack</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Min Stock Alert
              </label>
              <input
                type="number"
                min="0"
                value={minStock}
                onChange={(e) => setMinStock(parseInt(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800 focus:outline-hidden"
              />
            </div>
          </div>

          {/* 7. Serial/IMEI Options (Requirement 7) */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hasImei}
                onChange={(e) => setHasImei(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-bold text-slate-800">
                Track Serial / IMEI Numbers {category === 'phones' ? '(Recommended for Mobile Phones)' : ''}
              </span>
            </label>

            {hasImei && (
              <div className="pt-2 space-y-1.5 animate-in fade-in">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Enter {quantity} serial/IMEI number{quantity > 1 ? 's' : ''} (comma or line separated):</span>
                  <span
                    className={`font-mono font-bold ${
                      parsedImeis.length === quantity ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    Count: {parsedImeis.length} / {quantity}
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={imeisText}
                  onChange={(e) => setImeisText(e.target.value)}
                  placeholder="e.g. 352849102938475, 352849102938476..."
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-hidden focus:border-blue-600"
                />
              </div>
            )}
          </div>

          {/* 8. VAT / Tax (Requirement 7) */}
          <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="flex items-center gap-2">
              <Percent className="w-4 h-4 text-slate-500" />
              <div>
                <span className="text-xs font-bold text-slate-800 block">VAT / Tax Treatment</span>
                <span className="text-[10px] text-slate-400">Kingdom of Bahrain National Tax</span>
              </div>
            </div>
            <div className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setVatRate('10')}
                className={`px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                  vatRate === '10' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                10% Standard VAT
              </button>
              <button
                type="button"
                onClick={() => setVatRate('0')}
                className={`px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                  vatRate === '0' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                0% Zero / Exempt
              </button>
            </div>
          </div>

          {/* Total Cost preview for this item */}
          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between text-xs">
            <span className="font-bold text-blue-900">Line Subtotal ({quantity} {unit} × {formatBHD(parseFloat(costPrice) || 0)}):</span>
            <span className="font-mono font-black text-sm text-blue-950">
              {formatBHD((parseFloat(costPrice) || 0) * quantity)}
            </span>
          </div>

          {/* ========================================================= */}
          {/* ACTIONS / SAVE (Requirement 7 & 8)                        */}
          {/* ========================================================= */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-save-purchase-item"
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{editingItem ? 'Update Purchase Item' : 'Add Item to Purchase'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
