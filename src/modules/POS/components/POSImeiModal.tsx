import React, { useState, useMemo } from 'react';
import { Product, ProductIMEI } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { Smartphone, CheckCircle2, AlertTriangle, Search, Barcode, X } from 'lucide-react';
import { formatBHD } from '../../../services/storage';

interface POSImeiModalProps {
  isOpen?: boolean;
  product: Product | null;
  currentImei?: string;
  onClose: () => void;
  onSelectImei: (imei: string, phoneRecord?: ProductIMEI) => void;
  activeCartImeis?: string[];
}

export const POSImeiModal: React.FC<POSImeiModalProps> = ({
  isOpen = true,
  product,
  currentImei,
  onClose,
  onSelectImei,
  activeCartImeis = [],
}) => {
  const { state } = useStorage();
  const [selectedImei, setSelectedImei] = useState<string>(currentImei || '');
  const [imeiSearch, setImeiSearch] = useState('');
  const [scanInput, setScanInput] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);

  // Filter in-stock IMEIs for this product model
  const availablePhones = useMemo(() => {
    if (!product) return [];
    const prodNameLower = (product.name || '').toLowerCase();
    const prodBrandLower = (product.brand || '').toLowerCase();
    const prodModelLower = (product.model || '').toLowerCase();
    const safeCartImeis = Array.isArray(activeCartImeis) ? activeCartImeis : [];

    const allInStock = state.product_imei.filter((phone) => {
      const isAvailable =
        phone.status === 'in_stock' ||
        (currentImei && (phone.imei1 === currentImei || phone.imei2 === currentImei));
      if (!isAvailable) return false;

      if (safeCartImeis.includes(phone.imei1) && phone.imei1 !== currentImei) {
        return false;
      }
      return true;
    });

    const directOrModelMatched = allInStock.filter((phone) => {
      if (phone.productId && phone.productId === product.id) return true;
      if (phone.productName && phone.productName.toLowerCase() === prodNameLower) return true;

      const phoneModelLower = (phone.model || '').toLowerCase();
      const phoneBrandLower = (phone.brand || '').toLowerCase();
      return (
        (phoneModelLower && prodNameLower.includes(phoneModelLower)) ||
        (prodNameLower && phoneModelLower.includes(prodNameLower)) ||
        (prodModelLower && phoneModelLower === prodModelLower) ||
        (phoneBrandLower === prodBrandLower && prodModelLower && phoneModelLower.includes(prodModelLower))
      );
    });

    return directOrModelMatched.length > 0 ? directOrModelMatched : allInStock;
  }, [product, state.product_imei, activeCartImeis, currentImei]);

  React.useEffect(() => {
    if (!selectedImei && availablePhones.length === 1) {
      setSelectedImei(availablePhones[0].imei1);
    }
  }, [availablePhones, selectedImei]);

  // Filter by search inside modal
  const filteredPhones = useMemo(() => {
    if (!imeiSearch.trim()) return availablePhones;
    const q = imeiSearch.toLowerCase().trim();
    return availablePhones.filter(
      (p) =>
        (p.imei1 && p.imei1.toLowerCase().includes(q)) ||
        (p.imei2 && p.imei2.toLowerCase().includes(q)) ||
        (p.serialNumber && p.serialNumber.toLowerCase().includes(q)) ||
        (p.model && p.model.toLowerCase().includes(q)) ||
        (p.color && p.color.toLowerCase().includes(q)) ||
        (p.storage && p.storage.toLowerCase().includes(q))
    );
  }, [availablePhones, imeiSearch]);

  if (!isOpen || !product) return null;

  // Handle hardware barcode / IMEI scanner input
  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanScan = scanInput.trim();
    if (!cleanScan) return;

    // Check if IMEI exists anywhere in the database
    const existingPhone = state.product_imei.find(
      (p) => p.imei1 === cleanScan || p.imei2 === cleanScan
    );

    if (existingPhone) {
      if (existingPhone.status === 'sold') {
        setScanFeedback({
          type: 'error',
          message: `⚠️ IMEI ${cleanScan} is already SOLD on invoice ${existingPhone.soldInvoiceNo || 'N/A'} to ${existingPhone.soldCustomerName || 'customer'}!`,
        });
        return;
      }

      const safeCartImeis = Array.isArray(activeCartImeis) ? activeCartImeis : [];
      if (safeCartImeis.includes(existingPhone.imei1) && existingPhone.imei1 !== currentImei) {
        setScanFeedback({
          type: 'error',
          message: `⚠️ IMEI ${cleanScan} is already present in your checkout cart.`,
        });
        return;
      }

      // Success
      setSelectedImei(existingPhone.imei1);
      setScanFeedback({
        type: 'success',
        message: `Matched: ${existingPhone.model} (${existingPhone.color}, ${existingPhone.storage})`,
      });
      setScanInput('');
    } else {
      // Allow assigning manual 15-digit IMEI
      if (/^\d{15}$/.test(cleanScan)) {
        setSelectedImei(cleanScan);
        setScanFeedback({
          type: 'success',
          message: `Valid 15-digit IMEI entered: ${cleanScan}`,
        });
        setScanInput('');
      } else {
        setScanFeedback({
          type: 'error',
          message: `IMEI "${cleanScan}" was not found in stock. Please enter a valid 15-digit IMEI.`,
        });
      }
    }
  };

  const handleConfirm = () => {
    if (!selectedImei) return;
    const phoneObj = state.product_imei.find(
      (p) => p.imei1 === selectedImei || p.imei2 === selectedImei
    );
    onSelectImei(selectedImei, phoneObj);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Select Exact Device IMEI</h3>
              <p className="text-[11px] text-purple-700 font-medium">
                Mandatory for mobile phones &amp; serialized inventory
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selected Product Context */}
        <div className="mb-4 p-3 bg-purple-50/60 rounded-xl border border-purple-100 flex items-center justify-between text-xs">
          <div>
            <div className="font-bold text-slate-900">{product.name}</div>
            <div className="text-purple-700 font-semibold">{product.brand} • SKU: {product.code}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-slate-500 font-semibold">Retail Price</div>
            <div className="font-mono font-bold text-purple-950 text-sm">{formatBHD(product.sellingPrice)}</div>
          </div>
        </div>

        {/* Barcode / Scan Gun Direct Input */}
        <form onSubmit={handleScanSubmit} className="mb-4">
          <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
            <span>Fast Scan Gun / Manual Input:</span>
            <span className="text-[10px] text-slate-400 font-normal">Press Enter after scanning</span>
          </label>
          <div className="relative">
            <Barcode className="w-4 h-4 text-purple-600 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={scanInput}
              onChange={(e) => {
                setScanInput(e.target.value);
                setScanFeedback(null);
              }}
              placeholder="Scan box barcode or enter 15-digit IMEI..."
              className="w-full pl-9 pr-20 py-2 border border-slate-300 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-purple-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!scanInput.trim()}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[11px] font-semibold disabled:opacity-50"
            >
              Verify
            </button>
          </div>

          {scanFeedback && (
            <div
              className={`mt-2 p-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                scanFeedback.type === 'error'
                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              }`}
            >
              {scanFeedback.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              )}
              <span>{scanFeedback.message}</span>
            </div>
          )}
        </form>

        {/* Available in-stock IMEI list */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-700">Available In-Stock Units:</span>
            <div className="relative w-36">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={imeiSearch}
                onChange={(e) => setImeiSearch(e.target.value)}
                placeholder="Filter IMEIs..."
                className="w-full pl-7 pr-2 py-1 text-[11px] border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
            {filteredPhones.map((phone) => {
              const isSelected = selectedImei === phone.imei1;
              return (
                <button
                  key={phone.id}
                  type="button"
                  onClick={() => {
                    setSelectedImei(phone.imei1);
                    setScanFeedback(null);
                  }}
                  className={`w-full p-2.5 text-left flex items-center justify-between text-xs transition-colors ${
                    isSelected
                      ? 'bg-purple-50/90 text-purple-950 font-semibold'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div>
                    <div className="font-mono font-bold text-xs flex items-center gap-1.5">
                      <span>{phone.imei1}</span>
                      <span className="text-[10px] px-1.5 py-0.2 bg-emerald-100 text-emerald-800 rounded font-sans font-bold">
                        IN STOCK
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {phone.model} • {phone.color} • {phone.storage} • Condition: {phone.condition.replace('_', ' ')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="text-right font-mono text-[11px]">
                      <div className="font-bold text-slate-900">{formatBHD(phone.sellingPrice)}</div>
                      <div className="text-[9px] text-slate-400">Cost: {formatBHD(phone.purchaseCost)}</div>
                    </div>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        isSelected
                          ? 'border-purple-600 bg-purple-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </div>
                  </div>
                </button>
              );
            })}

            {filteredPhones.length === 0 && (
              <div className="p-4 text-center text-xs text-slate-400">
                No active in-stock IMEIs found matching this criteria. You can scan or type the 15-digit IMEI manually above.
              </div>
            )}
          </div>
        </div>

        {/* Selected IMEI verification box */}
        {selectedImei && (
          <div className="p-2.5 bg-emerald-50 rounded-xl border border-emerald-200 mb-4 flex items-center justify-between text-xs">
            <div>
              <span className="text-emerald-800 font-semibold">Selected IMEI for Invoice:</span>
              <div className="font-mono font-bold text-emerald-950 text-sm">{selectedImei}</div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-900 text-[10px] font-bold">
              Ready to Attach
            </span>
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!selectedImei}
            className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Attach IMEI to Cart Line
          </button>
        </div>
      </div>
    </div>
  );
};
