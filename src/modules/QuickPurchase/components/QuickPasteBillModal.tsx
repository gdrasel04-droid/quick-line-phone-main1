import React, { useState, useMemo } from 'react';
import { X, ClipboardPaste, CheckCircle2, PackageCheck, PackagePlus } from 'lucide-react';
import type { Product } from '../../../types';
import { QuickPurchaseRow, parseQuickPasteBillText } from '../utils/quickPurchaseHelpers';

interface QuickPasteBillModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalogProducts: Product[];
  shopId: string;
  defaultVatRate: '10' | '0';
  onApplyRows: (rows: QuickPurchaseRow[], replaceExisting: boolean) => void;
}

export const QuickPasteBillModal: React.FC<QuickPasteBillModalProps> = ({
  isOpen,
  onClose,
  catalogProducts,
  shopId,
  defaultVatRate,
  onApplyRows,
}) => {
  const [pasteText, setPasteText] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);

  const parsedRows = useMemo(() => {
    if (!pasteText.trim()) return [];
    return parseQuickPasteBillText(pasteText, catalogProducts, shopId, defaultVatRate);
  }, [pasteText, catalogProducts, shopId, defaultVatRate]);

  if (!isOpen) return null;

  const handleApply = () => {
    if (parsedRows.length === 0) return;
    onApplyRows(parsedRows, replaceExisting);
    setPasteText('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 bg-emerald-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ClipboardPaste className="w-5 h-5 text-emerald-300" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight">
                Quick Paste Bill
              </h2>
              <p className="text-[11px] text-emerald-200">
                Paste multiple items from Excel, WhatsApp, or supplier text bills
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-emerald-200 hover:text-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 space-y-1">
            <div className="font-bold text-slate-800">Supported Formats (one line per product):</div>
            <div className="font-mono text-slate-700">
              Item Name | Qty | Cost | Optional Sale Price | Optional Barcode | Optional Warranty
            </div>
            <div className="font-mono text-slate-500">
              Or: iPhone 15 Case x10 @ 1.500 &nbsp;•&nbsp; Tab/Comma-separated from Excel
            </div>
          </div>

          <textarea
            rows={6}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={`Example:\nUSB-C Cable 2m | 10 | 1.250 | 2.500 | | 6 Months\nTempered Glass iPhone 16 | 25 | 0.400`}
            className="w-full p-3 bg-white border border-slate-300 focus:border-emerald-600 rounded-xl font-mono text-xs text-slate-900 focus:outline-hidden"
          />

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600"
            />
            <span>Replace current rows instead of appending</span>
          </label>

          {parsedRows.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 text-xs font-bold text-slate-800 border-b border-slate-200">
                Preview ({parsedRows.length} items detected)
              </div>
              <div className="max-h-48 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-1.5 px-2.5">Item</th>
                      <th className="py-1.5 px-2 text-center">Match</th>
                      <th className="py-1.5 px-2 text-center">Qty</th>
                      <th className="py-1.5 px-2 text-right">Cost</th>
                      <th className="py-1.5 px-2 text-right">Sale Price</th>
                      <th className="py-1.5 px-2">Warranty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.map((r) => (
                      <tr key={r.rowId}>
                        <td className="py-1.5 px-2.5 font-bold text-slate-900">{r.name}</td>
                        <td className="py-1.5 px-2 text-center">
                          {r.productId ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                              <PackageCheck className="w-3 h-3" />
                              Catalog
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                              <PackagePlus className="w-3 h-3" />
                              New
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono font-bold">{r.quantity}</td>
                        <td className="py-1.5 px-2 text-right font-mono">
                          {r.purchaseCostInput || '—'}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-slate-600">
                          {r.salePriceInput || 'Optional'}
                        </td>
                        <td className="py-1.5 px-2 text-slate-600">{r.warranty || 'None'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={parsedRows.length === 0}
            className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Insert {parsedRows.length} Items</span>
          </button>
        </div>
      </div>
    </div>
  );
};
