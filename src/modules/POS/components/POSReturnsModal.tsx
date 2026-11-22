import React, { useState, useMemo } from 'react';
import { Sale } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { RotateCcw, Search, Printer, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { formatBHD } from '../../../services/storage';
import { formatDateTime12h } from '../../../utils/dateUtils';

interface POSReturnsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReprintInvoice: (sale: Sale) => void;
}

export const POSReturnsModal: React.FC<POSReturnsModalProps> = ({
  isOpen,
  onClose,
  onReprintInvoice,
}) => {
  const { state, storage } = useStorage();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [confirmRefundModal, setConfirmRefundModal] = useState<Sale | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const filteredSales = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return state.sales.filter((s) => {
      if (!q) return true;
      return (
        s.invoiceNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        (s.customerPhone && s.customerPhone.includes(q)) ||
        s.items.some(
          (it) =>
            it.productName.toLowerCase().includes(q) ||
            (it.imeiNumbers && it.imeiNumbers.some((im) => im.includes(q)))
        )
      );
    });
  }, [state.sales, searchTerm]);

  if (!isOpen) return null;

  const handleRefundSubmit = () => {
    if (!confirmRefundModal) return;

    storage.refundSale(confirmRefundModal.id);
    setSuccessMessage(`Invoice ${confirmRefundModal.invoiceNumber} has been successfully refunded. Items returned to inventory and IMEI status updated to IN STOCK.`);
    setConfirmRefundModal(null);
    setSelectedSale(null);

    setTimeout(() => {
      setSuccessMessage(null);
    }, 5000);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-4xl w-full h-[85vh] shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm">Recent Sales &amp; Returns / Refunds</h3>
              <p className="text-[11px] text-slate-400">
                Audit transactions, reprint receipts, or process inventory-reversing refunds
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Success Alert */}
        {successMessage && (
          <div className="m-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Body (Dual Pane: Sales list on left, detailed view on right) */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          {/* Left: Search & Sales List */}
          <div className="w-full md:w-1/2 border-r border-slate-200 flex flex-col bg-slate-50/50">
            {/* Search Input */}
            <div className="p-3 border-b border-slate-200 bg-white">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search invoice #, customer, phone, or IMEI..."
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Sales List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1.5">
              {filteredSales.map((sale) => {
                const isSelected = selectedSale?.id === sale.id;
                const isRefunded = sale.status === 'refunded';

                return (
                  <button
                    key={sale.id}
                    type="button"
                    onClick={() => setSelectedSale(sale)}
                    className={`w-full p-3 rounded-xl text-left transition-all border ${
                      isSelected
                        ? 'bg-blue-50/80 border-blue-400 shadow-xs'
                        : isRefunded
                        ? 'bg-slate-100/70 border-slate-200 opacity-75'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-xs text-blue-700">
                        {sale.invoiceNumber}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          isRefunded
                            ? 'bg-rose-100 text-rose-800'
                            : sale.dueAmount > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isRefunded ? 'REFUNDED' : sale.dueAmount > 0 ? 'PARTIAL DUE' : 'PAID'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between mt-1 text-xs">
                      <span className="font-semibold text-slate-800">{sale.customerName}</span>
                      <span className="font-mono font-black text-slate-900">
                        {formatBHD(sale.grandTotal)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1 font-mono">
                      <span>{formatDateTime12h(sale.date || sale.createdAt)}</span>
                      <span className="capitalize">{sale.paymentMethod.replace('_', ' ')}</span>
                    </div>
                  </button>
                );
              })}

              {filteredSales.length === 0 && (
                <div className="py-12 text-center text-slate-400 text-xs">
                  No sales found matching your criteria.
                </div>
              )}
            </div>
          </div>

          {/* Right: Selected Sale Inspection & Actions */}
          <div className="w-full md:w-1/2 flex flex-col bg-white overflow-y-auto p-4">
            {selectedSale ? (
              <div className="space-y-4">
                {/* Details Header */}
                <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-start justify-between">
                  <div>
                    <div className="font-mono font-bold text-sm text-slate-900">
                      {selectedSale.invoiceNumber}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Date: <span className="font-mono text-slate-700">{formatDateTime12h(selectedSale.date || selectedSale.createdAt)}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Cashier: <span className="font-semibold text-slate-700">{selectedSale.cashierName}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Total Sale</div>
                    <div className="font-mono font-black text-blue-600 text-base">
                      {formatBHD(selectedSale.grandTotal)}
                    </div>
                    {storage.hasSpecialPermission('viewProfitAndCost') && (
                      <div className="text-[10px] text-emerald-700 font-semibold font-mono">
                        Profit: +{formatBHD(selectedSale.grossProfit || 0)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Customer Information */}
                <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 text-xs space-y-1">
                  <div className="font-bold text-slate-900">Customer Details</div>
                  <div className="flex justify-between text-slate-600">
                    <span>Name:</span>
                    <span className="font-semibold text-slate-800">{selectedSale.customerName}</span>
                  </div>
                  {selectedSale.customerPhone && (
                    <div className="flex justify-between text-slate-600">
                      <span>Phone:</span>
                      <span className="font-mono text-slate-800">{selectedSale.customerPhone}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>Payment Method:</span>
                    <span className="font-semibold uppercase text-slate-800">
                      {selectedSale.paymentMethod.replace('_', ' ')}
                    </span>
                  </div>
                </div>

                {/* Itemized lines */}
                <div>
                  <div className="text-xs font-bold text-slate-800 mb-2">Sold Items:</div>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden text-xs">
                    {selectedSale.items.map((item, idx) => (
                      <div key={idx} className="p-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 break-words [overflow-wrap:anywhere]">{item.productName}</div>
                          {item.imeiNumbers && item.imeiNumbers.length > 0 && (
                            <div className="text-[10px] font-mono text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded inline-block mt-0.5 break-all [overflow-wrap:anywhere]">
                              IMEI: {item.imeiNumbers.join(', ')}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Qty: {item.quantity} × {formatBHD(item.unitPrice)}
                          </div>
                        </div>
                        <div className="text-right font-mono font-bold text-slate-900 shrink-0">
                          {formatBHD(item.total)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions Toolbar */}
                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onReprintInvoice(selectedSale)}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Printer className="w-4 h-4 text-blue-600" />
                    <span>View / Print Receipt</span>
                  </button>

                  {selectedSale.status !== 'refunded' ? (
                    <button
                      type="button"
                      onClick={() => setConfirmRefundModal(selectedSale)}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Refund / Return Sale</span>
                    </button>
                  ) : (
                    <div className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                      Already Refunded
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs">
                <Search className="w-8 h-8 text-slate-300 mb-2" />
                <span>Select a sale from the left list to view details or process a return.</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation Sub-Modal for Refund */}
      {confirmRefundModal && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-600 mb-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-slate-900">Confirm Sale Refund &amp; Return</h4>
                <p className="text-[11px] text-slate-500 font-mono">
                  Invoice: {confirmRefundModal.invoiceNumber}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Are you sure you want to refund this sale of{' '}
              <strong className="text-slate-900 font-mono">
                {formatBHD(confirmRefundModal.grandTotal)}
              </strong>
              ?
              <br />
              <br />
              <strong>Automated actions that will take place:</strong>
              <ul className="list-disc pl-4 mt-1.5 space-y-1 text-slate-500">
                <li>Physical items will be returned to stock (+quantity)</li>
                <li>Sold mobile phone IMEIs will be restored to <strong>IN STOCK</strong></li>
                <li>Customer due balance will be reversed (if on credit)</li>
                <li>A traceable <em>return_in</em> movement will be recorded in the audit log</li>
              </ul>
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmRefundModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRefundSubmit}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs"
              >
                Confirm Refund &amp; Restock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
