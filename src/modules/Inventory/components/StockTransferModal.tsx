import React, { useState } from 'react';
import { Product } from '../../../types';
import { ArrowRightLeft, X, ArrowRight, MapPin } from 'lucide-react';

interface StockTransferModalProps {
  isOpen: boolean;
  product: Product | null;
  allProducts: Product[];
  onClose: () => void;
  onTransfer: (
    productId: string,
    quantity: number,
    fromLocation: string,
    toLocation: string,
    notes?: string
  ) => void;
}

const LOCATION_PRESETS = [
  'Main Showcase 1',
  'Main Showcase 2',
  'Mobile Wall A',
  'Mobile Wall B',
  'Accessories Wall Hook A',
  'Accessories Wall Hook B',
  'Backroom Warehouse Shelf 1',
  'Backroom Warehouse Shelf 2',
  'Workshop Bench (Repairs)',
  'Safe Vault (High-Value Phones)',
];

export const StockTransferModal: React.FC<StockTransferModalProps> = ({
  isOpen,
  product: initialProduct,
  allProducts,
  onClose,
  onTransfer,
}) => {
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProduct?.id || (allProducts[0]?.id ?? '')
  );
  const [quantity, setQuantity] = useState<number>(1);
  const [fromLocation, setFromLocation] = useState<string>(
    initialProduct?.location || 'Backroom Warehouse Shelf 1'
  );
  const [toLocation, setToLocation] = useState<string>('Main Showcase 1');
  const [notes, setNotes] = useState<string>('');

  // Synchronize when initialProduct prop changes
  React.useEffect(() => {
    if (initialProduct) {
      setSelectedProductId(initialProduct.id);
      setFromLocation(initialProduct.location || 'Backroom Warehouse Shelf 1');
      setQuantity(1);
    } else if (allProducts.length > 0 && !selectedProductId) {
      setSelectedProductId(allProducts[0].id);
    }
  }, [initialProduct, allProducts]);

  if (!isOpen) return null;

  const currentProduct =
    allProducts.find((p) => p.id === selectedProductId) || initialProduct;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProduct) return;
    if (fromLocation.trim().toLowerCase() === toLocation.trim().toLowerCase()) {
      alert('Destination location must be different from origin location.');
      return;
    }
    if (quantity <= 0) {
      alert('Transfer quantity must be at least 1.');
      return;
    }

    onTransfer(
      currentProduct.id,
      quantity,
      fromLocation.trim(),
      toLocation.trim(),
      notes.trim() || undefined
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Internal Stock Transfer</h3>
              <p className="text-[11px] text-slate-500">Relocate stock between store displays &amp; warehouse</p>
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

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Select Product */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Select Product Item *
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                const selected = allProducts.find((p) => p.id === e.target.value);
                if (selected?.location) {
                  setFromLocation(selected.location);
                }
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              {allProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.brand}) - Stock: {p.stock} {p.unit || 'pcs'}
                </option>
              ))}
            </select>
          </div>

          {currentProduct && (
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
              <div>
                <span className="text-slate-500 block text-[11px]">Available In Stock</span>
                <span className="font-bold font-mono text-slate-900 text-sm">
                  {currentProduct.stock} {currentProduct.unit || 'pcs'}
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block text-[11px]">Current Location</span>
                <span className="font-semibold text-blue-700 flex items-center gap-1 justify-end">
                  <MapPin className="w-3 h-3" />
                  {currentProduct.location || 'Showcase'}
                </span>
              </div>
            </div>
          )}

          {/* Transfer Quantity */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Quantity to Transfer *
            </label>
            <input
              type="number"
              min="1"
              max={currentProduct?.stock || 999}
              required
              value={quantity}
              onChange={(e) => setQuantity(parseInt(e.target.value, 10) || 1)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          {/* From & To Locations */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                From Location *
              </label>
              <input
                type="text"
                list="fromLocationsList"
                required
                value={fromLocation}
                onChange={(e) => setFromLocation(e.target.value)}
                placeholder="Origin location"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium"
              />
              <datalist id="fromLocationsList">
                {LOCATION_PRESETS.map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                To Location *
              </label>
              <input
                type="text"
                list="toLocationsList"
                required
                value={toLocation}
                onChange={(e) => setToLocation(e.target.value)}
                placeholder="Destination shelf/rack"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium"
              />
              <datalist id="toLocationsList">
                {LOCATION_PRESETS.map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Transfer Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Transfer Notes / Reason (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Restocked front display cabinet for morning shift"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition-colors"
            >
              <span>Confirm Relocation</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
