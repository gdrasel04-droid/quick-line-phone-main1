import React, { useState } from 'react';
import { X, History, Barcode, Paperclip, FileText, Download, Search, ExternalLink } from 'lucide-react';
import type { PurchaseOrder } from '../../../types';
import { formatBHD } from '../../../services/storage';
import { idbStorage } from '../../../services/idbStorage';
import type { BarcodePrintItem } from '../../Purchases/components/BarcodePrintModal';

interface QuickPurchaseHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  purchases: PurchaseOrder[];
  onPrintBarcodes: (po: PurchaseOrder, items: BarcodePrintItem[]) => void;
}

export const QuickPurchaseHistoryModal: React.FC<QuickPurchaseHistoryModalProps> = ({
  isOpen,
  onClose,
  purchases,
  onPrintBarcodes,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingAttachment, setViewingAttachment] = useState<{
    fileName: string;
    mimeType: string;
    dataUrl: string;
  } | null>(null);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const filtered = purchases.filter((po) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (po.purchaseNumber || '').toLowerCase().includes(q) ||
      (po.supplierInvoiceNo || '').toLowerCase().includes(q) ||
      (po.supplierName || '').toLowerCase().includes(q) ||
      (po.date || '').toLowerCase().includes(q)
    );
  });

  const handleOpenAttachment = async (po: PurchaseOrder) => {
    if (!po.attachedBill) return;
    setAttachmentNotice(null);
    const fullRecord = await idbStorage.getPurchaseAttachment(po.attachedBill.id);
    const dataUrl = fullRecord?.dataUrl || po.attachedBill.previewDataUrl;
    if (!dataUrl) {
      setAttachmentNotice(
        `Original file "${po.attachedBill.fileName}" is stored on the device where it was uploaded.`
      );
      return;
    }
    setViewingAttachment({
      fileName: po.attachedBill.fileName,
      mimeType: po.attachedBill.mimeType,
      dataUrl,
    });
  };

  const handlePrepareBarcodePrint = (po: PurchaseOrder) => {
    const items: BarcodePrintItem[] = (po.items || []).map((it) => ({
      productId: it.productId,
      name: it.productName || it.name || 'Item',
      sku: it.sku,
      barcode: it.barcode || '',
      sellingPrice: it.sellingPrice || 0,
      purchaseQuantity: it.quantity || 1,
      labelQuantity: it.quantity || 1,
      category: typeof it.category === 'string' ? it.category : undefined,
    }));
    onPrintBarcodes(po, items);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-blue-400" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight">
                Purchase History &amp; Attached Bills
              </h2>
              <p className="text-[11px] text-slate-400">
                View saved purchases, open attached supplier bills, and print or edit barcodes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PO number, supplier name, bill number..."
              className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-hidden focus:border-blue-500"
            />
          </div>
          <span className="text-xs font-bold text-slate-500">{filtered.length} Purchases</span>
        </div>

        {attachmentNotice && (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs font-semibold text-amber-800">
            {attachmentNotice}
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No purchase records found matching your search.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100 text-[10px] uppercase text-slate-600 font-bold border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-2.5 px-3">PO / Bill #</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3 text-center">Items</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((po) => (
                  <tr key={po.id} className="hover:bg-blue-50/40">
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold text-slate-900">{po.purchaseNumber}</div>
                      {po.supplierInvoiceNo && (
                        <div className="text-[10px] text-slate-500 font-mono">
                          Bill: {po.supplierInvoiceNo}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 font-mono text-[11px]">{po.date}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800">{po.supplierName}</td>
                    <td className="py-2.5 px-3 text-center font-mono">
                      {(po.items || []).reduce((sum, i) => sum + (i.quantity || 0), 0)} pcs
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                      {formatBHD(po.grandTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          po.paymentStatus === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : po.paymentStatus === 'partial'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {po.paymentStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {po.attachedBill && (
                          <button
                            type="button"
                            onClick={() => handleOpenAttachment(po)}
                            className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            title={po.attachedBill.fileName}
                          >
                            <Paperclip className="w-3 h-3" />
                            <span>Bill</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePrepareBarcodePrint(po)}
                          className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Barcode className="w-3 h-3" />
                          <span>Barcodes</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Attachment Viewer Overlay */}
        {viewingAttachment && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
              <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold truncate">
                  <FileText className="w-4 h-4 text-indigo-400" />
                  <span className="truncate">{viewingAttachment.fileName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={viewingAttachment.dataUrl}
                    download={viewingAttachment.fileName}
                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setViewingAttachment(null)}
                    className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-auto p-4 bg-slate-100 flex items-center justify-center min-h-[360px]">
                {viewingAttachment.mimeType.startsWith('image/') ? (
                  <img
                    src={viewingAttachment.dataUrl}
                    alt={viewingAttachment.fileName}
                    className="max-w-full max-h-[70vh] object-contain rounded shadow"
                  />
                ) : (
                  <div className="text-center space-y-3">
                    <FileText className="w-14 h-14 text-rose-500 mx-auto" />
                    <div className="text-xs font-bold text-slate-800">
                      {viewingAttachment.fileName}
                    </div>
                    <a
                      href={viewingAttachment.dataUrl}
                      download={viewingAttachment.fileName}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Download PDF Bill</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
