import React, { useState, useMemo, useRef } from 'react';
import { Product, ProductCategory } from '../../../types';
import { Plus, Edit2, X, Barcode, Sparkles, AlertCircle, Warehouse } from 'lucide-react';
import { useStorage } from '../../../hooks/useStorage';
import {
  MAIN_SHOWROOM_ID,
  getAllLocationsAvailabilityForProduct,
  getShopLocationOptions,
} from '../../../utils/godownStockHelpers';

interface ProductModalProps {
  isOpen: boolean;
  product: Product | null;
  defaultCategory?: ProductCategory | string;
  onClose: () => void;
  onSave: (productData: Partial<Product>, andGenerateBarcode?: boolean) => void;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  product,
  defaultCategory,
  onClose,
  onSave,
}) => {
  const { state, storage } = useStorage();
  const formRef = useRef<HTMLFormElement>(null);

  const [name, setName] = useState(product?.name || '');
  const [sku, setSku] = useState(product?.sku || product?.code || '');
  const [barcode, setBarcode] = useState(product?.barcode || '');
  const [category, setCategory] = useState<ProductCategory | string>(
    product?.category || defaultCategory || 'accessories'
  );
  const standardBrands = ['Apple', 'Samsung', 'Xiaomi', 'Huawei', 'Honor', 'Google', 'OnePlus', 'Anker', 'Belkin', 'Baseus', 'JBL'];
  const [brandOption, setBrandOption] = useState<string>('');
  const [customBrand, setCustomBrand] = useState<string>('');
  const [model, setModel] = useState(product?.model || '');
  const [purchasePrice, setPurchasePrice] = useState(
    product ? ((product.purchasePrice ?? product.costPrice) ?? 0).toString() : ''
  );
  const [sellingPrice, setSellingPrice] = useState(
    product ? (product.sellingPrice ?? 0).toString() : ''
  );
  const [quantity, setQuantity] = useState(
    product ? ((product.quantity ?? product.stock) ?? 0).toString() : ''
  );
  const [minimumStock, setMinimumStock] = useState(
    product ? ((product.minimumStock ?? product.reorderLevel) ?? 0).toString() : ''
  );
  const [supplier, setSupplier] = useState(
    product?.supplier || product?.supplierName || ''
  );
  const [warranty, setWarranty] = useState(product?.warranty || '');
  const [location, setLocation] = useState(product?.location || '');
  const [initialGodownId, setInitialGodownId] = useState<string>(MAIN_SHOWROOM_ID);
  const [hasImei, setHasImei] = useState(product?.hasImei || false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeLocationOptions = useMemo(
    () => getShopLocationOptions(state.godowns || [], { activeOnly: true }),
    [state.godowns]
  );

  // Synchronize when product changes
  React.useEffect(() => {
    setFormError(null);
    if (product) {
      setName(product.name);
      setSku(product.sku || product.code || '');
      setBarcode(product.barcode || '');
      setCategory(product.category);
      if (standardBrands.includes(product.brand)) {
        setBrandOption(product.brand);
        setCustomBrand('');
      } else {
        setBrandOption('Others');
        setCustomBrand(product.brand);
      }
      setModel(product.model || '');
      setPurchasePrice(((product.purchasePrice ?? product.costPrice) ?? 0).toString());
      setSellingPrice((product.sellingPrice ?? 0).toString());
      setQuantity(((product.quantity ?? product.stock) ?? 0).toString());
      setMinimumStock(((product.minimumStock ?? product.reorderLevel) ?? 0).toString());
      setSupplier(product.supplier || product.supplierName || '');
      setWarranty(product.warranty ?? '');
      setLocation(product.location || '');
      setHasImei(product.hasImei || false);
    } else if (isOpen) {
      setName('');
      setSku('');
      setBarcode(storage.generateUniqueBarcode());
      setCategory(defaultCategory || 'accessories');
      setBrandOption('');
      setCustomBrand('');
      setModel('');
      setPurchasePrice('');
      setSellingPrice('');
      setQuantity('');
      setMinimumStock('');
      setSupplier('');
      setWarranty('');
      setLocation('');
      setInitialGodownId(MAIN_SHOWROOM_ID);
      setHasImei(false);
    }
  }, [product, defaultCategory, isOpen]);

  // Duplicate barcode check across all items in the same shop
  const duplicateBarcodeWarning = useMemo(() => {
    const clean = barcode.trim();
    if (!clean) return null;
    if (!storage.isBarcodeUnique(clean, product?.id, product?.shopId)) {
      return 'This barcode already exists. Please enter a different barcode.';
    }
    return null;
  }, [barcode, product?.id, product?.shopId, state.products, state.accessories, state.product_imei, state.repairs, storage]);

  if (!isOpen) return null;

  const submitProductData = (andGenerateBarcode: boolean) => {
    setFormError(null);

    if (formRef.current && !formRef.current.reportValidity()) {
      return;
    }

    if (!name.trim()) {
      setFormError('Product Name is required.');
      return;
    }

    if (duplicateBarcodeWarning) {
      setFormError(duplicateBarcodeWarning);
      return;
    }

    const costNum = parseFloat(purchasePrice) || 0;
    const priceNum = parseFloat(sellingPrice) || 0;
    const stockNum = parseInt(quantity, 10) || 0;
    const minStockNum = parseInt(minimumStock, 10) || 0;

    const finalBrand = (brandOption === 'Others' ? (customBrand.trim() || 'Others') : brandOption).trim() || 'General';

    const resolvedProductType =
      category === 'spare_parts'
        ? 'spare_part'
        : category === 'accessories'
        ? 'accessory'
        : category === 'phones'
        ? 'phone'
        : category === 'services'
        ? 'service'
        : product?.productType;

    const resolvedCategoryId =
      category === 'spare_parts'
        ? 'cat_parts'
        : category === 'accessories'
        ? 'cat_accessories'
        : category === 'phones'
        ? 'cat_phones'
        : product?.categoryId;

    const resolvedBarcode = product
      ? barcode.trim() || undefined
      : barcode.trim() || storage.generateUniqueBarcode();

    try {
      onSave(
        {
          name: name.trim(),
          sku: sku.trim() || `SKU-${Date.now().toString().slice(-6)}`,
          code: sku.trim() || `SKU-${Date.now().toString().slice(-6)}`,
          barcode: resolvedBarcode,
          category,
          brand: finalBrand,
          model: model.trim() || undefined,
          purchasePrice: costNum,
          costPrice: costNum,
          sellingPrice: priceNum,
          quantity: stockNum,
          stock: stockNum,
          ...(!product ? { locationStocks: { [initialGodownId || MAIN_SHOWROOM_ID]: stockNum } } : {}),
          minimumStock: minStockNum,
          reorderLevel: minStockNum,
          supplier: supplier.trim() || undefined,
          supplierName: supplier.trim() || undefined,
          warranty: warranty.trim() || undefined,
          location: location.trim() || undefined,
          hasImei,
          productType: resolvedProductType as any,
          categoryId: resolvedCategoryId,
        },
        !product && andGenerateBarcode
      );
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'This barcode already exists. Please enter a different barcode.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitProductData(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl p-6 max-w-xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              {product ? <Edit2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">
                {product ? 'Edit Inventory Item' : 'Add New Product to Inventory'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Configure SKU, barcode, pricing, warranty &amp; supplier
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="space-y-3.5">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Product Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Product Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Apple iPhone 15 Pro Max 256GB / Anker 30W Fast Charger"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          {/* SKU & Barcode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                SKU (Stock Keeping Unit) *
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Auto-generated if left blank"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                <span>Barcode / EAN-13</span>
                {!product && (
                  <button
                    type="button"
                    onClick={() => {
                      setBarcode(storage.generateUniqueBarcode('200', [barcode]));
                      setFormError(null);
                    }}
                    className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-0.5 cursor-pointer"
                    title="Generate unique barcode"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Auto Generate</span>
                  </button>
                )}
              </label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => {
                  setBarcode(e.target.value);
                  setFormError(null);
                }}
                placeholder="e.g. 2004829103847"
                className={`w-full px-3 py-2 border rounded-xl text-xs font-mono focus:ring-2 focus:outline-none ${
                  duplicateBarcodeWarning
                    ? 'border-rose-400 bg-rose-50 text-rose-800 focus:ring-rose-500'
                    : 'border-slate-300 focus:ring-blue-500'
                }`}
              />
              {duplicateBarcodeWarning && (
                <p className="text-[10px] text-rose-600 font-semibold mt-1">
                  {duplicateBarcodeWarning}
                </p>
              )}
            </div>
          </div>

          {/* Category & Brand & Model */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="phones">Mobile Phones</option>
                <option value="accessories">Accessories</option>
                <option value="spare_parts">Spare Parts</option>
                <option value="services">Repair Services</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Brand *
              </label>
              <select
                required
                value={brandOption}
                onChange={(e) => setBrandOption(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="">Select Brand...</option>
                <option value="Apple">Apple</option>
                <option value="Samsung">Samsung</option>
                <option value="Xiaomi">Xiaomi</option>
                <option value="Huawei">Huawei</option>
                <option value="Honor">Honor</option>
                <option value="Google">Google</option>
                <option value="OnePlus">OnePlus</option>
                <option value="Anker">Anker</option>
                <option value="Belkin">Belkin</option>
                <option value="Baseus">Baseus</option>
                <option value="JBL">JBL</option>
                <option value="Others">Others</option>
              </select>
              {brandOption === 'Others' && (
                <div className="mt-2">
                  <label className="block text-[11px] font-semibold text-blue-700 mb-1">
                    Custom Brand Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    placeholder="Enter brand name"
                    className="w-full px-3 py-2 border border-blue-300 bg-blue-50/40 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Model
              </label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. iPhone 15 Pro, 511 Nano"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Pricing: Purchase Price & Selling Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Purchase Price (BHD) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  required
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  placeholder="0.000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-mono">
                  BHD
                </span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Selling Price (BHD) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  required
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0.000"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold text-emerald-700 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-mono">
                  BHD
                </span>
              </div>
            </div>
          </div>

          {/* Stock Quantities & Min Stock */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Current Quantity in Stock *
              </label>
              <input
                type="number"
                min="0"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Minimum Stock (Low Stock Alert Level) *
              </label>
              <input
                type="number"
                min="0"
                required
                value={minimumStock}
                onChange={(e) => setMinimumStock(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Supplier & Warranty */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Supplier
              </label>
              <input
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="e.g. Al-Ghalia Electronics W.L.L"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Warranty (Optional)
              </label>
              <input
                type="text"
                value={warranty}
                onChange={(e) => setWarranty(e.target.value)}
                placeholder="e.g. 1 Year Official Brand Warranty (Optional)"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Location & IMEI Checkbox */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Storage / Shelf Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Showcase A-01, Wall Hook B-3"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div className="pt-4">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hasImei}
                  onChange={(e) => setHasImei(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs font-semibold text-slate-800">
                  Track Individual IMEI Numbers (Mobile Phones)
                </span>
              </label>
            </div>
          </div>

          {!product && activeLocationOptions.length > 1 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Warehouse className="w-3.5 h-3.5 text-teal-600" />
                <span>Initial Stock Godown / Location</span>
              </label>
              <select
                value={initialGodownId}
                onChange={(e) => setInitialGodownId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                {activeLocationOptions.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {product && (state.godowns || []).length > 0 && product.category !== 'services' && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                <Warehouse className="w-3.5 h-3.5 text-teal-600" />
                <span>Stock Distribution Across Locations</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {getAllLocationsAvailabilityForProduct(product, state.godowns || []).map((loc) => (
                  <span
                    key={loc.locationId}
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                      loc.availableQty > 0
                        ? 'bg-white text-slate-800 border-slate-200'
                        : 'bg-slate-100 text-slate-400 border-slate-200'
                    }`}
                  >
                    {loc.locationName}: <span className="font-mono font-bold">{loc.availableQty}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 flex-wrap">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              {product ? 'Update Product' : 'Save Product to Catalog'}
            </button>
            {!product && (
              <button
                type="button"
                onClick={() => submitProductData(true)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Barcode className="w-3.5 h-3.5" />
                <span>Save &amp; Generate Barcode</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
