import React from 'react';
import { SaleItem, Product } from '../../../types';
import { ShoppingCart, Trash2, Plus, Minus, Smartphone, Clock, AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import { formatBHD } from '../../../services/storage';

interface POSCartProps {
  cart: SaleItem[];
  onUpdateQuantity: (index: number, newQty: number) => void;
  onUpdateUnitPrice?: (index: number, newPrice: number) => void;
  onRemoveItem: (index: number) => void;
  onClearCart: () => void;
  onHoldCart: () => void;
  onOpenHeldCarts: () => void;
  heldCartsCount: number;
  onOpenImeiSelectorForCartItem: (item: SaleItem, index: number) => void;
  onOpenReturnsModal: () => void;
}

export const POSCart: React.FC<POSCartProps> = ({
  cart,
  onUpdateQuantity,
  onUpdateUnitPrice,
  onRemoveItem,
  onClearCart,
  onHoldCart,
  onOpenHeldCarts,
  heldCartsCount,
  onOpenImeiSelectorForCartItem,
  onOpenReturnsModal,
}) => {
  const totalItemCount = cart.reduce((acc, it) => acc + it.quantity, 0);

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      {/* Cart Toolbar Header */}
      <div className="p-3.5 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShoppingCart className="w-4 h-4 text-blue-600" />
          <span className="font-bold text-xs text-slate-900 uppercase tracking-wide">Current Cart</span>
          <span className="bg-blue-100 text-blue-800 text-[11px] font-black px-2 py-0.5 rounded-full">
            {totalItemCount}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Held Carts Button */}
          <button
            type="button"
            onClick={onOpenHeldCarts}
            className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors"
            title="View or restore held sales (F4)"
          >
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>Held ({heldCartsCount})</span>
          </button>

          {/* Hold current cart */}
          <button
            type="button"
            onClick={onHoldCart}
            disabled={cart.length === 0}
            className="px-2 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-40"
            title="Suspend this cart and serve next customer"
          >
            Hold
          </button>

          {/* Clear cart */}
          <button
            type="button"
            onClick={onClearCart}
            disabled={cart.length === 0}
            className="px-2 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-40"
            title="Cancel / Clear current sale"
          >
            Clear
          </button>

          {/* Recent Sales & Returns */}
          <button
            type="button"
            onClick={onOpenReturnsModal}
            className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            title="Recent Sales & Returns"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Cart Items List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {cart.map((item, idx) => {
          const isPhone = item.category === 'phones';
          const hasAssignedImei = item.imeiNumbers && item.imeiNumbers.length > 0 && item.imeiNumbers[0];

          return (
            <div
              key={idx}
              className={`p-2.5 rounded-xl border transition-all space-y-1.5 ${
                isPhone && !hasAssignedImei
                  ? 'border-amber-300 bg-amber-50/40 shadow-2xs ring-1 ring-amber-300'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-xs text-slate-900 truncate">
                    {item.productName}
                  </div>

                  {/* Serialized IMEI status or assignment prompt */}
                  {isPhone && (
                    <div className="mt-1">
                      {hasAssignedImei ? (
                        <button
                          type="button"
                          onClick={() => onOpenImeiSelectorForCartItem(item, idx)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 text-purple-800 border border-purple-200 font-mono text-[10px] font-bold hover:bg-purple-100 transition-colors"
                          title="Click to change assigned IMEI"
                        >
                          <Smartphone className="w-3 h-3 text-purple-600" />
                          <span>IMEI: {item.imeiNumbers![0]}</span>
                          <span className="text-[9px] text-purple-500 ml-1 underline">Change</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenImeiSelectorForCartItem(item, idx)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold hover:bg-amber-200 animate-pulse transition-colors"
                          title="Required: Select or scan IMEI before completing sale"
                        >
                          <AlertTriangle className="w-3 h-3 text-amber-700" />
                          <span>⚠️ Assign IMEI (Required)</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveItem(idx)}
                  className="text-slate-300 hover:text-rose-600 p-1 rounded-md hover:bg-rose-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Quantity and Price row */}
              <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                {/* Quantity or Serialized Qty */}
                {isPhone ? (
                  <span className="text-[11px] font-mono text-slate-500 font-medium">
                    Qty: 1 (Unit)
                  </span>
                ) : (
                  <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(idx, item.quantity - 1)}
                      className="w-5 h-5 rounded bg-white flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-bold font-mono text-xs text-slate-800">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(idx, item.quantity + 1)}
                      className="w-5 h-5 rounded bg-white flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Flexible Selling Rate */}
                {onUpdateUnitPrice ? (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-slate-400 font-medium">Rate:</span>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      value={item.unitPrice}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!isNaN(val) && val >= 0) {
                          onUpdateUnitPrice(idx, val);
                        }
                      }}
                      className="w-16 px-1 py-0.5 text-[11px] font-mono font-bold bg-slate-50 border border-slate-300 rounded focus:bg-white focus:border-blue-500 text-right"
                      title="Adjust flexible selling rate for this item"
                    />
                  </div>
                ) : null}

                <div className="text-right">
                  <div className="font-mono font-black text-xs text-slate-900">
                    {formatBHD(item.total)}
                  </div>
                  {item.quantity > 1 && !onUpdateUnitPrice && (
                    <div className="text-[10px] text-slate-400 font-mono">
                      @{formatBHD(item.unitPrice)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {cart.length === 0 && (
          <div className="h-44 flex flex-col items-center justify-center text-slate-400 text-xs">
            <ShoppingCart className="w-8 h-8 text-slate-300 mb-2" />
            <span className="font-semibold text-slate-600">POS Cart is Empty</span>
            <span className="text-[11px] text-slate-400 mt-0.5">
              Click products or scan a barcode/IMEI to add
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
