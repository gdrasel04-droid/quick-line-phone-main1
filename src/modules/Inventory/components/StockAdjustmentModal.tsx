import React, { useState, useEffect } from 'react';
import { Product } from '../../../types';
import { formatBHD } from '../../../services/storage';
import { useStorage } from '../../../hooks/useStorage';
import { getBahrainNowDateTime } from '../../../utils/dateUtils';
import {
  Sliders,
  ArrowRight,
  X,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  User,
  Building2,
  DollarSign,
  TrendingUp,
  Warehouse,
} from 'lucide-react';
import {
  MAIN_SHOWROOM_ID,
  getLocationAvailableQty,
  getShopLocationOptions,
} from '../../../utils/godownStockHelpers';

interface StockAdjustmentModalProps {
  isOpen: boolean;
  product: Product | null;
  onClose: () => void;
  onAdjust: (
    productId: string,
    newStock: number,
    reasonOrOptions:
      | string
      | {
          reason: string;
          costPrice?: number;
          sellingPrice?: number;
          dateTime?: string;
          performedById?: string;
          performedByName?: string;
          referenceNumber?: string;
          shopId?: string;
          locationId?: string;
        }
  ) => void;
}

export const StockAdjustmentModal: React.FC<StockAdjustmentModalProps> = ({
  isOpen,
  product,
  onClose,
  onAdjust,
}) => {
  const { state, storage } = useStorage();
  const activeUser = storage.getActiveUser();
  const activeShopId = storage.getActiveShopId();

  // Form State
  const [selectedLocationId, setSelectedLocationId] = useState<string>(MAIN_SHOWROOM_ID);
  const [newStock, setNewStock] = useState<number>(0);
  const [adjustmentMode, setAdjustmentMode] = useState<'new_count' | 'delta'>('new_count');
  const [deltaQty, setDeltaQty] = useState<number>(0);
  const [reasonCategory, setReasonCategory] = useState<string>('Physical Audit Count');
  const [customNotes, setCustomNotes] = useState<string>('');
  const [costPrice, setCostPrice] = useState<string>('0');
  const [sellingPrice, setSellingPrice] = useState<string>('0');
  const [dateTime, setDateTime] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Initialize form when product opens
  useEffect(() => {
    if (product) {
      setSelectedLocationId(MAIN_SHOWROOM_ID);
      setNewStock(product.stock);
      setDeltaQty(0);
      setAdjustmentMode('new_count');
      setReasonCategory(
        product.stock === 0
          ? 'Out of Stock Initial Inflow / Restock'
          : product.stock <= (product.minimumStock ?? 2)
          ? 'Low Stock Replenishment'
          : 'Physical Audit Count'
      );
      setCustomNotes('');
      setCostPrice(String(product.purchasePrice ?? product.costPrice ?? 0));
      setSellingPrice(String(product.sellingPrice ?? 0));

      const bahrainLocal = getBahrainNowDateTime().replace(' ', 'T');
      setDateTime(bahrainLocal);
      setErrorMessage(null);
    }
  }, [product, isOpen]);

  if (!isOpen || !product) return null;

  const locationOptions = getShopLocationOptions(state.godowns || [], { activeOnly: false });
  const selectedLocAvail = getLocationAvailableQty(product, selectedLocationId);

  const prevStock = product.stock;
  const isOutOfStock = prevStock === 0;
  const isLowStock = !isOutOfStock && prevStock <= (product.minimumStock ?? 2);

  // Sync delta and newStock based on mode
  const currentDiff = newStock - prevStock;
  const isIncrease = currentDiff > 0;
  const isDecrease = currentDiff < 0;

  const handleNewStockChange = (val: number) => {
    const safe = isNaN(val) ? 0 : val;
    setNewStock(safe);
    setDeltaQty(safe - prevStock);
    setErrorMessage(null);
  };

  const handleDeltaChange = (delta: number) => {
    const safeDelta = isNaN(delta) ? 0 : delta;
    setDeltaQty(safeDelta);
    const calculated = prevStock + safeDelta;
    setNewStock(calculated);
    setErrorMessage(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Validations
    if (newStock < 0) {
      setErrorMessage(
        `Cannot reduce stock below 0. Only ${prevStock} ${product.unit || 'pcs'} available in stock (negative stock is not supported).`
      );
      return;
    }

    if (currentDiff < 0 && Math.abs(currentDiff) > selectedLocAvail + 0.0001) {
      setErrorMessage(
        `Cannot reduce ${Math.abs(currentDiff)} ${product.unit || 'pcs'} from selected location. Only ${selectedLocAvail} ${product.unit || 'pcs'} available there.`
      );
      return;
    }

    if (currentDiff === 0) {
      setErrorMessage('Adjustment change quantity cannot be 0. Enter a physical count different from current stock.');
      return;
    }

    const parsedCost = parseFloat(costPrice);
    if (isNaN(parsedCost) || parsedCost < 0) {
      setErrorMessage('Cost price must be a valid non-negative number.');
      return;
    }

    const parsedSell = parseFloat(sellingPrice);
    if (isNaN(parsedSell) || parsedSell < 0) {
      setErrorMessage('Sale price must be a valid non-negative number.');
      return;
    }

    if (!reasonCategory.trim()) {
      setErrorMessage('Please select or specify an adjustment reason.');
      return;
    }

    const finalReason = customNotes.trim()
      ? `${reasonCategory.trim()} - ${customNotes.trim()}`
      : reasonCategory.trim();

    const formattedDateTime = dateTime
      ? dateTime.replace('T', ' ')
      : getBahrainNowDateTime();

    onAdjust(product.id, newStock, {
      reason: finalReason,
      costPrice: parsedCost,
      sellingPrice: parsedSell,
      dateTime: formattedDateTime,
      performedById: activeUser.id,
      performedByName: activeUser.name,
      shopId: product.shopId || activeShopId,
      locationId: selectedLocationId,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Stock Adjustment Form</h3>
              <p className="text-[11px] text-slate-500">
                Traceable audit reconciliation • Scoped to shop
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error message banner */}
        {errorMessage && (
          <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-semibold">{errorMessage}</span>
          </div>
        )}

        {/* Product Snapshot & Status */}
        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 mb-4 text-xs space-y-2">
          <div className="flex justify-between items-start">
            <div className="space-y-0.5">
              <span className="font-bold text-slate-900 text-sm block">{product.name}</span>
              <span className="font-mono text-slate-500 text-[11px]">
                SKU: {product.sku || product.code} {product.barcode ? `• Barcode: ${product.barcode}` : ''}
              </span>
            </div>
            {isOutOfStock ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1 shrink-0">
                <AlertTriangle className="w-3 h-3" />
                <span>Out of Stock</span>
              </span>
            ) : isLowStock ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1 shrink-0">
                <AlertTriangle className="w-3 h-3" />
                <span>Low Stock ({prevStock} pcs)</span>
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1 shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                <span>In Stock</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/80 text-[11px]">
            <div>
              <span className="text-slate-500">Previous Stock:</span>{' '}
              <strong className="font-mono text-slate-800">{prevStock} {product.unit || 'pcs'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Min Alert Threshold:</span>{' '}
              <strong className="font-mono text-slate-800">{product.minimumStock ?? 2} pcs</strong>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {locationOptions.length > 1 && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Warehouse className="w-3.5 h-3.5 text-teal-600" />
                <span>Target Godown / Showroom Location</span>
              </label>
              <select
                value={selectedLocationId}
                onChange={(e) => {
                  setSelectedLocationId(e.target.value);
                  setErrorMessage(null);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
              >
                {locationOptions.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({getLocationAvailableQty(product, loc.id)} {product.unit || 'pcs'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Adjustment Mode Selector */}
          <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setAdjustmentMode('new_count')}
              className={`flex-1 py-1.5 rounded-lg font-bold text-xs transition-all ${
                adjustmentMode === 'new_count'
                  ? 'bg-white text-purple-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Set New Physical Count
            </button>
            <button
              type="button"
              onClick={() => setAdjustmentMode('delta')}
              className={`flex-1 py-1.5 rounded-lg font-bold text-xs transition-all ${
                adjustmentMode === 'delta'
                  ? 'bg-white text-purple-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Enter Quantity Delta (+ / -)
            </button>
          </div>

          {/* Stock Input & Calculation */}
          <div className="grid grid-cols-2 gap-3">
            {adjustmentMode === 'new_count' ? (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Resulting Physical Stock *
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={newStock}
                  onChange={(e) => handleNewStockChange(parseInt(e.target.value, 10))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Quantity Change (+ or -) *
                </label>
                <input
                  type="number"
                  required
                  value={deltaQty}
                  onChange={(e) => handleDeltaChange(parseInt(e.target.value, 10))}
                  placeholder="e.g. +5 or -3"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Stock Reconciliation
              </label>
              <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-center">
                <span className="text-slate-500">{prevStock}</span>
                <span className="mx-1 text-slate-400">&rarr;</span>
                <span className="font-bold text-slate-900">{newStock}</span>
                <span
                  className={`ml-1.5 font-bold ${
                    isIncrease ? 'text-emerald-700' : isDecrease ? 'text-rose-700' : 'text-slate-500'
                  }`}
                >
                  ({currentDiff > 0 ? `+${currentDiff}` : currentDiff})
                </span>
              </div>
            </div>
          </div>

          {/* Reason Selection */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Adjustment Type / Reason *
            </label>
            <select
              value={reasonCategory}
              onChange={(e) => setReasonCategory(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-purple-500 focus:outline-none bg-white"
            >
              <option value="Physical Audit Count">Physical Audit Count (Cycle Count)</option>
              <option value="Out of Stock Initial Inflow / Restock">Out of Stock Initial Inflow / Restock</option>
              <option value="Low Stock Replenishment">Low Stock Replenishment</option>
              <option value="Damaged / Broken in Showcase">Damaged / Broken in Showcase</option>
              <option value="Defective / Dead On Arrival (DOA)">Defective / Dead On Arrival (DOA)</option>
              <option value="Customer Return (Unrecorded)">Customer Return (Unrecorded)</option>
              <option value="Supplier Bonus / Overdelivery">Supplier Bonus / Overdelivery</option>
              <option value="Theft / Inventory Shrinkage">Theft / Inventory Shrinkage</option>
              <option value="Store Demo / Internal Usage">Store Demo / Internal Usage</option>
              <option value="Correction of Prior Count Error">Correction of Prior Count Error</option>
              <option value="Other / Custom Reason">Other / Custom Reason</option>
            </select>
          </div>

          {/* Cost Price & Sale Price */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {isDecrease ? 'FIFO Cost Basis (Read-only)' : 'New Batch Unit Cost (BHD) *'}
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                required={!isDecrease}
                disabled={isDecrease}
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-purple-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
              />
              {isDecrease && (
                <p className="text-[10px] text-slate-500 mt-1">
                  Reduction consumes FIFO batches without altering historical purchase rates.
                </p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Sale Price (BHD) *
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                required={!isDecrease}
                disabled={isDecrease}
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-purple-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
          </div>

          {/* Date & Time and Current Operator */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Date &amp; Time *
              </label>
              <div className="relative">
                <input
                  type="datetime-local"
                  required
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-[11px] font-mono focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Current User &amp; Shop
              </label>
              <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl text-[10px] space-y-0.5">
                <div className="flex items-center gap-1 font-semibold text-slate-800">
                  <User className="w-3 h-3 text-purple-600" />
                  <span className="truncate">{activeUser.name} ({activeUser.role})</span>
                </div>
                <div className="flex items-center gap-1 text-slate-500">
                  <Building2 className="w-3 h-3 text-slate-400" />
                  <span className="truncate">Shop: {product.shopId || activeShopId}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Audit Notes */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Audit Notes / Remarks (Optional)
            </label>
            <input
              type="text"
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              placeholder="e.g. Audit conducted by supervisor, verified drawer count"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 focus:outline-none"
            />
          </div>

          {/* Valuation Impact Notice */}
          {currentDiff !== 0 && (
            <div className="p-2.5 bg-purple-50/60 rounded-xl border border-purple-200 text-[11px] flex justify-between items-center font-mono">
              <span className="text-purple-800">Valuation Impact:</span>
              <span className={`font-bold ${isIncrease ? 'text-emerald-700' : 'text-rose-700'}`}>
                {currentDiff > 0 ? '+' : ''}
                {formatBHD(currentDiff * (parseFloat(costPrice) || 0))}
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={currentDiff === 0}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:bg-slate-300 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              <span>Save Adjustment Record</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
