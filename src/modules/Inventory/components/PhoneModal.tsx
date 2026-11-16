import React, { useState, useMemo, useRef } from 'react';
import { ProductIMEI, PhoneStatus, PhoneCondition } from '../../../types';
import { Plus, Edit2, X, Barcode, Sparkles, AlertCircle } from 'lucide-react';
import { useStorage } from '../../../hooks/useStorage';

interface PhoneModalProps {
  isOpen: boolean;
  phone: ProductIMEI | null;
  onClose: () => void;
  onSave: (phoneData: Partial<ProductIMEI>, generateBarcode?: boolean) => void;
}

export const PhoneModal: React.FC<PhoneModalProps> = ({
  isOpen,
  phone,
  onClose,
  onSave,
}) => {
  const { state, storage } = useStorage();
  const formRef = useRef<HTMLFormElement>(null);
  const standardPhoneBrands = ['Apple', 'Samsung', 'Xiaomi', 'Honor', 'Huawei', 'Google', 'OnePlus', 'Realme', 'Oppo'];
  const [brandOption, setBrandOption] = useState<string>('Apple');
  const [customBrand, setCustomBrand] = useState<string>('');
  const [model, setModel] = useState(phone?.model || '');
  const [productName, setProductName] = useState(phone?.productName || '');
  const [imei1, setImei1] = useState(phone?.imei1 || '');
  const [imei2, setImei2] = useState(phone?.imei2 || '');
  const [serialNumber, setSerialNumber] = useState(phone?.serialNumber || '');
  const [barcode, setBarcode] = useState(phone?.barcode || '');
  const [storageCap, setStorageCap] = useState(phone?.storage || '256GB');
  const [ram, setRam] = useState(phone?.ram || '8GB');
  const [color, setColor] = useState(phone?.color || 'Black');
  const [condition, setCondition] = useState<PhoneCondition>(phone?.condition || 'new');
  const [purchasePrice, setPurchasePrice] = useState(
    phone ? (phone.purchasePrice ?? phone.purchaseCost ?? 0).toString() : ''
  );
  const [sellingPrice, setSellingPrice] = useState(
    phone ? (phone.sellingPrice ?? 0).toString() : ''
  );
  const [status, setStatus] = useState<PhoneStatus>(phone?.status || 'in_stock');
  const [warranty, setWarranty] = useState(phone?.warranty || '1 Year Official Warranty');
  const [supplier, setSupplier] = useState(phone?.supplier || phone?.supplierName || '');
  const [notes, setNotes] = useState(phone?.notes || '');
  const [formError, setFormError] = useState<string | null>(null);

  React.useEffect(() => {
    setFormError(null);
    if (phone) {
      setModel(phone.model);
      if (standardPhoneBrands.includes(phone.brand)) {
        setBrandOption(phone.brand);
        setCustomBrand('');
      } else {
        setBrandOption('Others');
        setCustomBrand(phone.brand);
      }
      setProductName(phone.productName || `${phone.brand} ${phone.model}`);
      setImei1(phone.imei1);
      setImei2(phone.imei2 || '');
      setSerialNumber(phone.serialNumber || '');
      setBarcode(phone.barcode || '');
      setStorageCap(phone.storage);
      setRam(phone.ram || '');
      setColor(phone.color);
      setCondition(phone.condition);
      setPurchasePrice((phone.purchasePrice ?? phone.purchaseCost ?? 0).toString());
      setSellingPrice((phone.sellingPrice ?? 0).toString());
      setStatus(phone.status);
      setWarranty(phone.warranty ?? phone.warrantyPeriod ?? '');
      setSupplier(phone.supplier || phone.supplierName || '');
      setNotes(phone.notes || '');
    } else if (isOpen) {
      setModel('');
      setBrandOption('Apple');
      setCustomBrand('');
      setProductName('');
      setImei1('');
      setImei2('');
      setSerialNumber('');
      setBarcode(storage.generateUniqueBarcode());
      setStorageCap('256GB');
      setRam('8GB');
      setColor('Natural Titanium');
      setCondition('new');
      setPurchasePrice('');
      setSellingPrice('');
      setStatus('in_stock');
      setWarranty('1 Year Apple Official Warranty');
      setSupplier('Al-Ghalia Electronics W.L.L');
      setNotes('');
    }
  }, [phone, isOpen]);

  const duplicateBarcodeWarning = useMemo(() => {
    const clean = barcode.trim();
    if (!clean) return null;
    const excludeIds = phone ? [phone.id, phone.productId || ''].filter(Boolean) : undefined;
    const isUnique = storage.isBarcodeUnique(clean, excludeIds, phone?.shopId);
    if (!isUnique) {
      return 'This barcode already exists. Please enter a different barcode.';
    }
    return null;
  }, [barcode, phone?.id, phone?.productId, phone?.shopId, state.products, state.accessories, state.product_imei, state.repairs, storage]);

  if (!isOpen) return null;

  const submitPhoneData = (generateBarcodeAfterSave: boolean) => {
    if (formRef.current && !formRef.current.reportValidity()) {
      return;
    }
    if (!imei1.trim() || !model.trim()) {
      setFormError('Model Name and Primary IMEI 1 are required.');
      return;
    }

    const cleanBarcode = barcode.trim();
    const excludeIds = phone ? [phone.id, phone.productId || ''].filter(Boolean) : undefined;
    if (cleanBarcode && !storage.isBarcodeUnique(cleanBarcode, excludeIds, phone?.shopId)) {
      setFormError('This barcode already exists. Please enter a different barcode.');
      return;
    }

    const finalBrand = (brandOption === 'Others' ? (customBrand.trim() || 'Others') : brandOption).trim();
    const costNum = parseFloat(purchasePrice) || 0;
    const priceNum = parseFloat(sellingPrice) || 0;
    const cleanModel = model.trim();
    const fullTitle =
      productName.trim() ||
      (cleanModel.toLowerCase().startsWith(finalBrand.toLowerCase())
        ? cleanModel
        : `${finalBrand} ${cleanModel}`);

    const resolvedBarcode = phone
      ? cleanBarcode || undefined
      : cleanBarcode || storage.generateUniqueBarcode();

    setFormError(null);
    try {
      onSave(
        {
          model: cleanModel,
          brand: finalBrand,
          productName: fullTitle,
          imei1: imei1.trim(),
          imei2: imei2.trim() || undefined,
          serialNumber: serialNumber.trim() || undefined,
          barcode: resolvedBarcode,
          storage: storageCap.trim(),
          ram: ram.trim() || undefined,
          color: color.trim(),
          condition,
          purchasePrice: costNum,
          purchaseCost: costNum,
          sellingPrice: priceNum,
          status,
          warranty: warranty.trim() || undefined,
          warrantyPeriod: warranty.trim() || undefined,
          supplier: supplier.trim() || undefined,
          supplierName: supplier.trim() || undefined,
          notes: notes.trim() || undefined,
        },
        !phone && generateBarcodeAfterSave
      );
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'This barcode already exists. Please enter a different barcode.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitPhoneData(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl p-6 max-w-xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
              {phone ? <Edit2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">
                {phone ? 'Edit Mobile Phone Unit' : 'Register Mobile Phone with IMEI'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Track exact IMEI 1, specs, condition, pricing and device status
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
          {/* Brand & Model */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Brand *
              </label>
              <select
                value={brandOption}
                onChange={(e) => setBrandOption(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="Apple">Apple</option>
                <option value="Samsung">Samsung</option>
                <option value="Xiaomi">Xiaomi</option>
                <option value="Honor">Honor</option>
                <option value="Huawei">Huawei</option>
                <option value="Google">Google</option>
                <option value="OnePlus">OnePlus</option>
                <option value="Realme">Realme</option>
                <option value="Oppo">Oppo</option>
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
                    placeholder="Enter custom brand (e.g. Motorola, Sony, Nothing)"
                    className="w-full px-3 py-2 border border-blue-300 bg-blue-50/40 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Model Name *
              </label>
              <input
                type="text"
                required
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. iPhone 15 Pro Max, Galaxy S24 Ultra"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* IMEI 1 & IMEI 2 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Primary IMEI 1 (15 digits) *
              </label>
              <input
                type="text"
                required
                maxLength={18}
                value={imei1}
                onChange={(e) => setImei1(e.target.value.replace(/\s+/g, ''))}
                placeholder="e.g. 358920114829104"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold text-blue-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Secondary IMEI 2 / eSIM (Optional)
              </label>
              <input
                type="text"
                maxLength={18}
                value={imei2}
                onChange={(e) => setImei2(e.target.value.replace(/\s+/g, ''))}
                placeholder="e.g. 358920114829112"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Serial Number, Barcode & Device Condition */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Serial Number
              </label>
              <input
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="e.g. F2LLQ08GP0W1"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono uppercase focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                <span>Barcode (Optional)</span>
                {!phone && (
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
                    <span>Auto</span>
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
                placeholder="e.g. 195949042829"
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
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Condition *
              </label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as PhoneCondition)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="new">Brand New (Sealed Pack)</option>
                <option value="used_grade_a">Used Grade A (Pristine / Like New)</option>
                <option value="used_grade_b">Used Grade B (Minor Scratches)</option>
                <option value="used_grade_c">Used Grade C (Noticeable Wear)</option>
              </select>
            </div>
          </div>

          {/* Storage & RAM & Color */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Storage *
              </label>
              <input
                type="text"
                required
                value={storageCap}
                onChange={(e) => setStorageCap(e.target.value)}
                placeholder="128GB, 256GB"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                RAM
              </label>
              <input
                type="text"
                value={ram}
                onChange={(e) => setRam(e.target.value)}
                placeholder="8GB, 12GB"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Color *
              </label>
              <input
                type="text"
                required
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Titanium Black"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Purchase Price & Selling Price & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Purchase Price (BHD) *
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                required
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                placeholder="0.000"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Selling Price (BHD) *
              </label>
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
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Status *
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PhoneStatus)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="in_stock">IN STOCK</option>
                <option value="sold">SOLD</option>
                <option value="returned">RETURNED</option>
                <option value="in_repair">REPAIR</option>
                <option value="defective">DEFECTIVE</option>
              </select>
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
                placeholder="e.g. Al-Ghalia Electronics, Trade-in Customer"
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
                placeholder="e.g. 1 Year Official Apple Warranty (Optional)"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Inspection / Device Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Battery health 91%, TRA Bahrain approved, includes box & cable"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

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
              {phone ? 'Update Phone Record' : 'Add Phone to Inventory'}
            </button>
            {!phone && (
              <button
                type="button"
                onClick={() => submitPhoneData(true)}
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
