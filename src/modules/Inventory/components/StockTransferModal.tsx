import React, { useEffect, useMemo, useState } from 'react';
import { Product } from '../../../types';
import {
  ArrowRightLeft,
  X,
  ArrowRight,
  Warehouse,
  AlertTriangle,
  Search,
} from 'lucide-react';
import { useStorage } from '../../../hooks/useStorage';
import { getBahrainNowDate } from '../../../utils/dateUtils';
import {
  MAIN_SHOWROOM_ID,
  generateNextTransferNumber,
  getAllLocationsAvailabilityForProduct,
  getLocationAvailableQty,
  getShopLocationOptions,
} from '../../../utils/godownStockHelpers';

interface StockTransferModalProps {
  isOpen: boolean;
  product: Product | null;
  allProducts: Product[];
  initialFromLocationId?: string;
  onClose: () => void;
  onTransferComplete?: (transferNumber: string) => void;
  onTransfer?: (
    productId: string,
    quantity: number,
    fromLocation: string,
    toLocation: string,
    notes?: string
  ) => void;
}

export const StockTransferModal: React.FC<StockTransferModalProps> = ({
  isOpen,
  product: initialProduct,
  allProducts,
  initialFromLocationId,
  onClose,
  onTransferComplete,
}) => {
  const { state, storage } = useStorage();
  const transferableProducts = useMemo(
    () => (allProducts || []).filter((p) => p.category !== 'services'),
    [allProducts]
  );

  const [productSearch, setProductSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProduct?.id || (transferableProducts[0]?.id ?? '')
  );
  const [fromLocationId, setFromLocationId] = useState<string>(
    initialFromLocationId || MAIN_SHOWROOM_ID
  );
  const [toLocationId, setToLocationId] = useState<string>('');
  const [quantity, setQuantity] = useState<string>('1');
  const [transferDate, setTransferDate] = useState<string>(getBahrainNowDate());
  const [remarks, setRemarks] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const godowns = state.godowns || [];
  const nextTransferNumber = useMemo(
    () => generateNextTransferNumber(state.stock_transfers || []),
    [state.stock_transfers]
  );

  const filteredProductOptions = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return transferableProducts;
    return transferableProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q)
    );
  }, [transferableProducts, productSearch]);

  const currentProduct =
    transferableProducts.find((p) => p.id === selectedProductId) ||
    initialProduct ||
    transferableProducts[0] ||
    null;

  const shopGodowns = useMemo(
    () =>
      godowns.filter(
        (g) => !currentProduct?.shopId || !g.shopId || g.shopId === currentProduct.shopId
      ),
    [godowns, currentProduct?.shopId]
  );

  const allSourceOptions = useMemo(
    () => getShopLocationOptions(shopGodowns, { activeOnly: false }),
    [shopGodowns]
  );
  const activeDestinationOptions = useMemo(
    () => getShopLocationOptions(shopGodowns, { activeOnly: true }),
    [shopGodowns]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    setProductSearch('');
    setTransferDate(getBahrainNowDate());
    setRemarks('');
    setQuantity('1');

    const targetProd = initialProduct || transferableProducts[0] || null;
    if (targetProd) {
      setSelectedProductId(targetProd.id);
      const availList = getAllLocationsAvailabilityForProduct(targetProd, godowns);
      const preferredFrom =
        initialFromLocationId ||
        availList.find((l) => l.availableQty > 0)?.locationId ||
        MAIN_SHOWROOM_ID;
      setFromLocationId(preferredFrom);

      const destOptions = getShopLocationOptions(
        godowns.filter((g) => !targetProd.shopId || !g.shopId || g.shopId === targetProd.shopId),
        { activeOnly: true }
      );
      const defaultDest =
        destOptions.find((d) => d.id !== preferredFrom)?.id || '';
      setToLocationId(defaultDest);
    }
  }, [isOpen, initialProduct, initialFromLocationId, godowns]);

  if (!isOpen) return null;

  const locationBreakdown = currentProduct
    ? getAllLocationsAvailabilityForProduct(currentProduct, shopGodowns)
    : [];

  const sourceAvailableQty = currentProduct
    ? getLocationAvailableQty(currentProduct, fromLocationId)
    : 0;

  const parsedQty = Number(quantity) || 0;

  const handleProductChange = (newProdId: string) => {
    setSelectedProductId(newProdId);
    setErrorMessage(null);
    const prod = transferableProducts.find((p) => p.id === newProdId);
    if (prod) {
      const breakdown = getAllLocationsAvailabilityForProduct(prod, godowns);
      const bestFrom =
        (initialFromLocationId &&
          breakdown.find((b) => b.locationId === initialFromLocationId)?.availableQty)
          ? initialFromLocationId
          : breakdown.find((b) => b.availableQty > 0)?.locationId || MAIN_SHOWROOM_ID;
      setFromLocationId(bestFrom);
      if (toLocationId === bestFrom) {
        const altDest = activeDestinationOptions.find((d) => d.id !== bestFrom)?.id || '';
        setToLocationId(altDest);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!currentProduct) {
      setErrorMessage('Please select a product to transfer.');
      return;
    }
    if (!fromLocationId) {
      setErrorMessage('Please select a source location.');
      return;
    }
    if (!toLocationId) {
      setErrorMessage(
        shopGodowns.filter((g) => g.status === 'active').length === 0
          ? 'Please create at least one Active Godown first in the Godowns tab before transferring stock.'
          : 'Please select a destination location.'
      );
      return;
    }
    if (fromLocationId === toLocationId) {
      setErrorMessage('Source location and destination location must be different.');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setErrorMessage('Transfer quantity must be greater than 0.');
      return;
    }
    if (parsedQty > sourceAvailableQty + 0.0001) {
      setErrorMessage(
        `Cannot transfer ${parsedQty} ${currentProduct.unit || 'pcs'}. Only ${sourceAvailableQty} ${currentProduct.unit || 'pcs'} available in the selected source location.`
      );
      return;
    }

    const result = storage.executeGodownStockTransfer({
      productId: currentProduct.id,
      fromLocationId,
      toLocationId,
      quantity: parsedQty,
      date: transferDate || getBahrainNowDate(),
      remarks: remarks.trim() || undefined,
    });

    if (!result.success) {
      setErrorMessage(result.error || 'Stock transfer failed.');
      return;
    }

    if (onTransferComplete && result.transfer) {
      onTransferComplete(result.transfer.transferNumber);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-8">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-slate-900">Godown Stock Transfer</h3>
                <span className="px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-teal-800 font-mono text-[10px] font-bold">
                  {nextTransferNumber}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Main Showroom &harr; Godown &amp; Godown &harr; Godown inventory relocation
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

        {errorMessage && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Product Selector + Search */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700">Select Item *</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Filter items by name, SKU or barcode..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-slate-50 focus:bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>
            <select
              value={currentProduct?.id || ''}
              onChange={(e) => handleProductChange(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
            >
              {filteredProductOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku || p.code}) — Total: {p.stock} {p.unit || 'pcs'}
                </option>
              ))}
            </select>
          </div>

          {/* Live Stock Breakdown across locations */}
          {currentProduct && (
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                <span className="flex items-center gap-1">
                  <Warehouse className="w-3.5 h-3.5 text-teal-600" />
                  <span>Current Location Balances</span>
                </span>
                <span className="font-mono text-slate-800">
                  Total: {currentProduct.stock} {currentProduct.unit || 'pcs'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {locationBreakdown.map((loc) => (
                  <span
                    key={loc.locationId}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold border ${
                      loc.locationId === fromLocationId
                        ? 'bg-teal-600 text-white border-teal-700'
                        : loc.availableQty > 0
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

          {/* Source & Destination Locations */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Source Location *
              </label>
              <select
                required
                value={fromLocationId}
                onChange={(e) => {
                  const val = e.target.value;
                  setFromLocationId(val);
                  setErrorMessage(null);
                  if (val === toLocationId) {
                    const alt = activeDestinationOptions.find((d) => d.id !== val)?.id || '';
                    setToLocationId(alt);
                  }
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                {allSourceOptions.map((opt) => {
                  const qty = currentProduct ? getLocationAvailableQty(currentProduct, opt.id) : 0;
                  return (
                    <option key={opt.id} value={opt.id}>
                      {opt.name} ({qty} {currentProduct?.unit || 'pcs'} avail)
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Destination Location *
              </label>
              <select
                required
                value={toLocationId}
                onChange={(e) => {
                  setToLocationId(e.target.value);
                  setErrorMessage(null);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                <option value="">Select destination...</option>
                {activeDestinationOptions
                  .filter((opt) => opt.id !== fromLocationId)
                  .map((opt) => {
                    const qty = currentProduct ? getLocationAvailableQty(currentProduct, opt.id) : 0;
                    return (
                      <option key={opt.id} value={opt.id}>
                        {opt.name} ({qty} in stock)
                      </option>
                    );
                  })}
              </select>
            </div>
          </div>

          {/* Quantity & Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Transfer Quantity *{' '}
                <span className="text-[10px] font-mono text-teal-700">
                  (Max: {sourceAvailableQty})
                </span>
              </label>
              <input
                type="number"
                step="any"
                min="0.001"
                max={sourceAvailableQty > 0 ? sourceAvailableQty : undefined}
                required
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setErrorMessage(null);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Transfer Date *
              </label>
              <input
                type="date"
                required
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Remarks */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Remarks / Notes (Optional)
            </label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Moving reserve stock to Showroom for weekend demand"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sourceAvailableQty <= 0 || !toLocationId}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white font-bold shadow-xs transition-colors cursor-pointer"
            >
              <span>Complete Transfer</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
