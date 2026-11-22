import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  Camera,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Loader2,
  Trash2,
  PackageCheck,
  PackagePlus,
  Paperclip,
} from 'lucide-react';
import type { Product } from '../../../types';
import {
  QuickPurchaseRow,
  ExtractedBillItemInput,
  matchExtractedItemsToCatalog,
  createCompactBillPreviewDataUrl,
} from '../utils/quickPurchaseHelpers';

export interface UploadedBillPayload {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
  previewDataUrl?: string;
  uploadedAt: string;
  supplierName: string | null;
  billNumber: string | null;
  billDate: string | null;
  vatRateDetected: number | null;
  isVatInclusive: boolean | null;
  overallDiscount: number | null;
  shippingFreight: number | null;
  rows: QuickPurchaseRow[];
  replaceExistingRows: boolean;
}

interface BillUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalogProducts: Product[];
  shopId: string;
  defaultVatRate: '10' | '0';
  onApplyBill: (payload: UploadedBillPayload) => void;
}

const ACCEPTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export const BillUploadModal: React.FC<BillUploadModalProps> = ({
  isOpen,
  onClose,
  catalogProducts,
  shopId,
  defaultVatRate,
  onApplyBill,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [selectedFileMeta, setSelectedFileMeta] = useState<{
    id: string;
    name: string;
    mimeType: string;
    size: number;
    dataUrl: string;
    previewDataUrl?: string;
    uploadedAt: string;
  } | null>(null);

  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [hasExtracted, setHasExtracted] = useState(false);

  // Editable extracted header fields
  const [supplierName, setSupplierName] = useState<string>('');
  const [billNumber, setBillNumber] = useState<string>('');
  const [billDate, setBillDate] = useState<string>('');
  const [vatRateDetected, setVatRateDetected] = useState<number | null>(null);
  const [isVatInclusive, setIsVatInclusive] = useState<boolean>(false);
  const [overallDiscount, setOverallDiscount] = useState<string>('');
  const [shippingFreight, setShippingFreight] = useState<string>('');
  const [extractedRows, setExtractedRows] = useState<QuickPurchaseRow[]>([]);
  const [replaceExistingRows, setReplaceExistingRows] = useState<boolean>(true);

  if (!isOpen) return null;

  const resetModalState = () => {
    setSelectedFileMeta(null);
    setIsExtracting(false);
    setExtractError(null);
    setHasExtracted(false);
    setSupplierName('');
    setBillNumber('');
    setBillDate('');
    setVatRateDetected(null);
    setIsVatInclusive(false);
    setOverallDiscount('');
    setShippingFreight('');
    setExtractedRows([]);
  };

  const handleClose = () => {
    resetModalState();
    onClose();
  };

  const handleFilePicked = async (file: File | undefined | null) => {
    if (!file) return;
    const rawMime = (file.type || '').toLowerCase();
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    let normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!normalizedMime) {
      if (ext === 'pdf') normalizedMime = 'application/pdf';
      else if (ext === 'png') normalizedMime = 'image/png';
      else if (ext === 'jpg' || ext === 'jpeg') normalizedMime = 'image/jpeg';
      else if (ext === 'webp') normalizedMime = 'image/webp';
    }

    if (!ACCEPTED_MIME_TYPES.has(normalizedMime)) {
      setExtractError('Unsupported file format. Please upload a PDF, PNG, JPG/JPEG, or WebP bill.');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setExtractError('File exceeds 15 MB limit. Please upload a smaller scan or photo.');
      return;
    }

    setExtractError(null);
    setHasExtracted(false);

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const previewDataUrl = await createCompactBillPreviewDataUrl(dataUrl, normalizedMime);
      const meta = {
        id: `bill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name || `supplier-bill-${Date.now()}.${ext || 'jpg'}`,
        mimeType: normalizedMime,
        size: file.size,
        dataUrl,
        previewDataUrl,
        uploadedAt: new Date().toISOString(),
      };
      setSelectedFileMeta(meta);

      // Automatically trigger server-side bill reading
      await runBillExtraction(meta.dataUrl, meta.mimeType, meta.name);
    } catch (err: any) {
      setExtractError(err?.message || 'Unable to read uploaded file.');
    }
  };

  const runBillExtraction = async (dataUrl: string, mimeType: string, fileName: string) => {
    setIsExtracting(true);
    setExtractError(null);

    try {
      const resp = await fetch('/api/quick-purchase/extract-bill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileData: dataUrl,
          mimeType,
          fileName,
        }),
      });

      const payload = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setExtractError(
          payload?.error ||
            'Automatic reading failed. You can still attach this bill and enter items manually.'
        );
        setIsExtracting(false);
        return;
      }

      setSupplierName(payload.supplierName || '');
      setBillNumber(payload.billNumber || '');
      setBillDate(payload.billDate || '');
      setVatRateDetected(
        typeof payload.vatRateDetected === 'number' ? payload.vatRateDetected : null
      );
      setIsVatInclusive(Boolean(payload.isVatInclusive));
      setOverallDiscount(
        typeof payload.overallDiscount === 'number' && payload.overallDiscount > 0
          ? payload.overallDiscount.toFixed(3)
          : ''
      );
      setShippingFreight(
        typeof payload.shippingFreight === 'number' && payload.shippingFreight > 0
          ? payload.shippingFreight.toFixed(3)
          : ''
      );

      const itemsList: ExtractedBillItemInput[] = Array.isArray(payload.items) ? payload.items : [];
      const rowDefaultVat: '10' | '0' =
        payload.vatRateDetected === 0 ? '0' : payload.vatRateDetected === 10 ? '10' : defaultVatRate;

      const matched = matchExtractedItemsToCatalog({
        extractedItems: itemsList,
        catalogProducts,
        shopId,
        defaultVatRate: rowDefaultVat,
      });

      setExtractedRows(matched);
      setHasExtracted(true);
    } catch (err: any) {
      setExtractError(
        err?.message ||
          'Network error while reading supplier bill. File remains attached for manual entry.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleApplyExtracted = (attachOnly: boolean) => {
    if (!selectedFileMeta) return;
    onApplyBill({
      attachmentId: selectedFileMeta.id,
      fileName: selectedFileMeta.name,
      mimeType: selectedFileMeta.mimeType,
      fileSize: selectedFileMeta.size,
      dataUrl: selectedFileMeta.dataUrl,
      previewDataUrl: selectedFileMeta.previewDataUrl,
      uploadedAt: selectedFileMeta.uploadedAt,
      supplierName: supplierName.trim() || null,
      billNumber: billNumber.trim() || null,
      billDate: billDate.trim() || null,
      vatRateDetected,
      isVatInclusive,
      overallDiscount: overallDiscount ? parseFloat(overallDiscount) || null : null,
      shippingFreight: shippingFreight ? parseFloat(shippingFreight) || null : null,
      rows: attachOnly ? [] : extractedRows,
      replaceExistingRows: attachOnly ? false : replaceExistingRows,
    });
    handleClose();
  };

  const updateExtractedRow = (idx: number, patch: Partial<QuickPurchaseRow>) => {
    setExtractedRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeExtractedRow = (idx: number) => {
    setExtractedRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const matchedCount = extractedRows.filter((r) => Boolean(r.productId)).length;
  const missingCostCount = extractedRows.filter(
    (r) => !r.purchaseCostInput || parseFloat(r.purchaseCostInput) <= 0
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/25 border border-indigo-400/30 text-indigo-300 flex items-center justify-center">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight">
                Upload Supplier Bill (PDF, Image, or Camera)
              </h2>
              <p className="text-[11px] text-slate-400">
                Reads supplier items, quantities, purchase costs, bill number &amp; VAT without creating duplicates. Missing fields stay blank for manual review.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50">
          {/* File Dropzone / Camera Triggers */}
          {!selectedFileMeta ? (
            <div className="bg-white border-2 border-dashed border-indigo-300 rounded-2xl p-8 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <FileText className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Select a Supplier Invoice / Bill to Read &amp; Attach
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Supports PDF documents, PNG, JPG / JPEG photos, or direct camera capture
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Choose PDF / Image File</span>
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Take Photo (Camera)</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Preview Column */}
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>{selectedFileMeta.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {selectedFileMeta.mimeType} • {(selectedFileMeta.size / 1024).toFixed(0)} KB
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        runBillExtraction(
                          selectedFileMeta.dataUrl,
                          selectedFileMeta.mimeType,
                          selectedFileMeta.name
                        )
                      }
                      disabled={isExtracting}
                      className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Re-Read</span>
                    </button>
                    <button
                      type="button"
                      onClick={resetModalState}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                      title="Remove file"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {selectedFileMeta.mimeType.startsWith('image/') ? (
                  <div className="flex-1 min-h-[260px] max-h-[420px] bg-slate-100 rounded-lg border border-slate-200 overflow-hidden flex items-center justify-center">
                    <img
                      src={selectedFileMeta.dataUrl}
                      alt={selectedFileMeta.name}
                      className="max-w-full max-h-[400px] object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex-1 min-h-[260px] bg-slate-100 rounded-lg border border-slate-200 flex flex-col items-center justify-center p-4 text-center">
                    <FileText className="w-12 h-12 text-rose-500 mb-2" />
                    <div className="text-xs font-bold text-slate-800">{selectedFileMeta.name}</div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      PDF Document ready to attach to purchase record
                    </div>
                  </div>
                )}
              </div>

              {/* Right Extraction & Verification Column */}
              <div className="lg:col-span-8 space-y-3">
                {isExtracting && (
                  <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center gap-3 text-indigo-900">
                    <Loader2 className="w-5 h-5 animate-spin text-indigo-600 shrink-0" />
                    <div>
                      <div className="text-xs font-extrabold">Reading supplier bill...</div>
                      <div className="text-[11px] text-indigo-700">
                        Extracting product names, quantities, purchase costs, invoice number, and VAT.
                      </div>
                    </div>
                  </div>
                )}

                {extractError && (
                  <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-2.5 text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs space-y-1">
                      <div className="font-bold">Could not auto-extract all fields</div>
                      <div>{extractError}</div>
                    </div>
                  </div>
                )}

                {hasExtracted && (
                  <>
                    {/* Header verification */}
                    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>Review Extracted Header</span>
                        </span>
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                            {matchedCount} Matched in Catalog
                          </span>
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                            {extractedRows.length - matchedCount} New Items
                          </span>
                          {missingCostCount > 0 && (
                            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                              {missingCostCount} Need Cost Review
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                            Supplier Name
                          </label>
                          <input
                            type="text"
                            value={supplierName}
                            onChange={(e) => setSupplierName(e.target.value)}
                            placeholder="Not detected"
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                            Bill Number
                          </label>
                          <input
                            type="text"
                            value={billNumber}
                            onChange={(e) => setBillNumber(e.target.value)}
                            placeholder="Not detected"
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-semibold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                            Bill Date
                          </label>
                          <input
                            type="date"
                            value={billDate}
                            onChange={(e) => setBillDate(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5">
                            Detected VAT Mode
                          </label>
                          <select
                            value={isVatInclusive ? 'inclusive' : 'exclusive'}
                            onChange={(e) => setIsVatInclusive(e.target.value === 'inclusive')}
                            className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900"
                          >
                            <option value="exclusive">Excl. VAT ({vatRateDetected ?? 10}%)</option>
                            <option value="inclusive">Incl. VAT ({vatRateDetected ?? 10}%)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Extracted Line Items Editable Verification Table */}
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800">
                          Extracted Items ({extractedRows.length}) — Edit before applying
                        </span>
                        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={replaceExistingRows}
                            onChange={(e) => setReplaceExistingRows(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>Replace empty/current table rows</span>
                        </label>
                      </div>

                      {extractedRows.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          No line items were clearly detected. You can still attach this bill and enter items manually.
                        </div>
                      ) : (
                        <div className="max-h-64 overflow-y-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 font-bold border-b border-slate-200 sticky top-0">
                              <tr>
                                <th className="py-2 px-2.5">Product Name &amp; Match</th>
                                <th className="py-2 px-2 w-28">Barcode/SKU</th>
                                <th className="py-2 px-2 w-16 text-center">Qty</th>
                                <th className="py-2 px-2 w-24 text-right">Purchase Cost</th>
                                <th className="py-2 px-2 w-20 text-center">VAT</th>
                                <th className="py-2 px-2 w-8"></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {extractedRows.map((row, idx) => {
                                const missingCost =
                                  !row.purchaseCostInput || parseFloat(row.purchaseCostInput) <= 0;
                                return (
                                  <tr key={row.rowId} className="hover:bg-slate-50/70">
                                    <td className="py-1.5 px-2.5">
                                      <input
                                        type="text"
                                        value={row.name}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, { name: e.target.value })
                                        }
                                        className="w-full px-2 py-1 bg-white border border-slate-200 rounded font-bold text-slate-900"
                                      />
                                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                        {row.productId ? (
                                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                                            <PackageCheck className="w-3 h-3" />
                                            <span>
                                              Matched Existing ({row.matchStatus?.replace('_', ' ')})
                                            </span>
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                                            <PackagePlus className="w-3 h-3" />
                                            <span>New Item</span>
                                          </span>
                                        )}
                                        {row.matchConfidence === 'low' && (
                                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded">
                                            <AlertCircle className="w-3 h-3" />
                                            <span>{row.uncertaintyReason || 'Verify clarity'}</span>
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={row.barcode || row.sku}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, { barcode: e.target.value })
                                        }
                                        placeholder="Optional"
                                        className="w-full px-2 py-1 bg-white border border-slate-200 rounded font-mono text-[11px]"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="number"
                                        min="1"
                                        value={row.quantity}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, {
                                            quantity: Math.max(1, parseInt(e.target.value) || 1),
                                          })
                                        }
                                        className="w-full px-1.5 py-1 bg-white border border-slate-200 rounded text-center font-mono font-bold"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="number"
                                        step="0.001"
                                        min="0"
                                        value={row.purchaseCostInput}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, {
                                            purchaseCostInput: e.target.value,
                                          })
                                        }
                                        placeholder="Enter cost"
                                        className={`w-full px-2 py-1 rounded text-right font-mono font-bold border ${
                                          missingCost
                                            ? 'bg-amber-50 border-amber-400 text-amber-900'
                                            : 'bg-white border-slate-200 text-slate-900'
                                        }`}
                                      />
                                    </td>
                                    <td className="py-1.5 px-2 text-center">
                                      <select
                                        value={row.vatRate}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, {
                                            vatRate: e.target.value === '0' ? '0' : '10',
                                          })
                                        }
                                        className="px-1.5 py-1 bg-white border border-slate-200 rounded text-[11px] font-bold"
                                      >
                                        <option value="10">10%</option>
                                        <option value="0">0%</option>
                                      </select>
                                    </td>
                                    <td className="py-1.5 px-2 text-center">
                                      <button
                                        type="button"
                                        onClick={() => removeExtractedRow(idx)}
                                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Hidden File Inputs */}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              void handleFilePicked(f);
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const f = e.target.files?.[0];
              void handleFilePicked(f);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500">
            Original uploaded bill stays attached to the saved purchase record.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            {selectedFileMeta && (
              <button
                type="button"
                onClick={() => handleApplyExtracted(true)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Attach File Only (Manual Entry)
              </button>
            )}
            {selectedFileMeta && extractedRows.length > 0 && (
              <button
                type="button"
                onClick={() => handleApplyExtracted(false)}
                disabled={isExtracting}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Apply {extractedRows.length} Items &amp; Attach Bill</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
