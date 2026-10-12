import React, { useState } from 'react';
import { Product } from '../../../types';
import { formatBHD } from '../../../services/storage';
import { Sliders, ArrowRight, X } from 'lucide-react';

interface StockAdjustmentModalProps {
  isOpen: boolean;
  product: Product | null;
  onClose: () => void;
  onAdjust: (productId: string, newStock: number, reason: string) => void;
}

export const StockAdjustmentModal: React.FC<StockAdjustmentModalProps> = ({
  isOpen,
  product,
  onClose,
  onAdjust,
}) => {
  const [newStock, setNewStock] = useState<number>(() => (product ? product.stock : 0));
  const [reason, setReason] = useState<string>('Physical Audit Count');
  const [customNotes, setCustomNotes] = useState<string>('');

  // Reset local state when product changes
  React.useEffect(() => {
    if (product) {
      setNewStock(product.stock);
      setReason('Physical Audit Count');
      setCustomNotes('');
    }
  }, [product]);

  if (!isOpen || !product) return null;

  const diff = newStock - product.stock;
  const isIncrease = diff > 0;
  const isDecrease = diff < 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalReason = customNotes.trim() ? `${reason} - ${customNotes.trim()}` : reason;
    onAdjust(product.id, newStock, finalReason);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Stock Level Adjustment</h3>
              <p className="text-[11px] text-slate-500">Record physical count reconciliation</p>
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

        {/* Product Summary */}
        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 mb-4 text-xs space-y-1.5">
          <div className="flex justify-between items-start">
            <span className="text-slate-500 font-medium">Product:</span>
            <span className="font-bold text-slate-900 text-right max-w-[220px]">{product.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">SKU / Code:</span>
            <span className="font-mono font-semibold text-slate-700">{product.sku || product.code}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Unit Cost (BHD):</span>
            <span className="font-mono text-slate-700">{formatBHD(product.costPrice)}</span>
          </div>
          <div className="flex justify-between pt-1 border-t border-slate-200/80">
            <span className="text-slate-600 font-semibold">Current System Stock:</span>
            <span className="font-mono font-bold text-blue-700">{product.stock} {product.unit || 'pcs'}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* New Stock Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Physical Count ({product.unit || 'pcs'}) *
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                required
                value={newStock}
                onChange={(e) => setNewStock(parseInt(e.target.value, 10) || 0)}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              <div className="shrink-0 flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
                <span>Diff:</span>
                <span
                  className={
                    isIncrease
                      ? 'text-emerald-700'
                      : isDecrease
                      ? 'text-rose-700'
                      : 'text-slate-600'
                  }
                >
                  {diff > 0 ? `+${diff}` : diff}
                </span>
              </div>
            </div>
            {diff !== 0 && (
              <p className="text-[11px] text-slate-500 mt-1 font-mono">
                Valuation impact:{' '}
                <span className={isIncrease ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                  {diff > 0 ? '+' : ''}{formatBHD(diff * product.costPrice)}
                </span>
              </p>
            )}
          </div>

          {/* Reason Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Adjustment Reason *
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="Physical Audit Count">Physical Audit Count (Cycle Count)</option>
              <option value="Damaged / Broken in Showcase">Damaged / Broken in Showcase</option>
              <option value="Defective / Dead On Arrival (DOA)">Defective / Dead On Arrival (DOA)</option>
              <option value="Customer Return (Unrecorded)">Customer Return (Unrecorded)</option>
              <option value="Supplier Extra Delivery">Supplier Extra Delivery</option>
              <option value="Theft / Inventory Shrinkage">Theft / Inventory Shrinkage</option>
              <option value="Internal Testing / Demo Unit">Internal Testing / Demo Unit</option>
            </select>
          </div>

          {/* Optional notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Audit Notes / Reference (Optional)
            </label>
            <input
              type="text"
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              placeholder="e.g. Audit conducted by supervisor, drawer #3 count"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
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
              disabled={diff === 0}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-bold shadow-xs transition-colors"
            >
              <span>Commit Adjustment</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
