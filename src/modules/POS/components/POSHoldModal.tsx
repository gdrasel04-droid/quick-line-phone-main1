import React, { useState } from 'react';
import { HeldCart } from '../../../types';
import { Clock, ShoppingCart, Trash2, ArrowRight, X } from 'lucide-react';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';
import { ConfirmDeleteModal } from '../../../components/common/ConfirmDeleteModal';

interface POSHoldModalProps {
  isOpen: boolean;
  heldCarts: HeldCart[];
  onClose: () => void;
  onRestoreCart: (cart: HeldCart) => void;
  onDeleteHeldCart: (cartId: string) => void;
}

export const POSHoldModal: React.FC<POSHoldModalProps> = ({
  isOpen,
  heldCarts,
  onClose,
  onRestoreCart,
  onDeleteHeldCart,
}) => {
  const [cartToDiscard, setCartToDiscard] = useState<HeldCart | null>(null);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Held Sales / Suspended Carts</h3>
              <p className="text-[11px] text-slate-500">Restore or manage carts placed on hold</p>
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

        {heldCarts.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-xs">
            <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="font-semibold text-slate-600">No sales currently on hold</p>
            <p className="text-[11px] mt-0.5">Use the &quot;Hold Sale&quot; button in checkout to park a cart.</p>
          </div>
        ) : (
          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {heldCarts.map((hc) => {
              const totalAmount = hc.items.reduce((sum, item) => sum + item.total, 0);
              const itemCount = hc.items.reduce((sum, item) => sum + item.quantity, 0);

              return (
                <div
                  key={hc.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition-colors flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-bold text-xs text-slate-900">{hc.customerName}</div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        <span>{formatDateTime12h(hc.timestamp)}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-xs text-blue-600">
                        {formatBHD(totalAmount)}
                      </div>
                      <div className="text-[10px] text-slate-500 font-semibold">{itemCount} items</div>
                    </div>
                  </div>

                  {/* Summary of items */}
                  <div className="text-[11px] text-slate-600 line-clamp-1 bg-white px-2 py-1 rounded border border-slate-100">
                    {hc.items.map((it) => `${it.productName} (${it.quantity})`).join(', ')}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-200/60">
                    <button
                      type="button"
                      onClick={() => setCartToDiscard(hc)}
                      className="px-2.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Discard</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRestoreCart(hc)}
                      className="px-3.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                    >
                      <span>Restore to Cart</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
          >
            Close
          </button>
        </div>
      </div>

      <ConfirmDeleteModal
        isOpen={Boolean(cartToDiscard)}
        title="Discard Held Cart?"
        itemName={cartToDiscard?.customerName}
        details={
          cartToDiscard
            ? `${cartToDiscard.items.reduce((s, it) => s + it.quantity, 0)} items parked in cart`
            : undefined
        }
        onCancel={() => setCartToDiscard(null)}
        onConfirm={() => {
          if (cartToDiscard) {
            onDeleteHeldCart(cartToDiscard.id);
            setCartToDiscard(null);
          }
        }}
      />
    </div>
  );
};
