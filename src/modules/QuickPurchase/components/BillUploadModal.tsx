import React, { useState, useRef, useEffect, useMemo } from 'react';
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
  Plus,
  ShieldCheck,
} from 'lucide-react';
import type { Product } from '../../../types';
import { formatBHD } from '../../../services/storage';
import {
  QuickPurchaseRow,
  ExtractedBillItemInput,
  matchExtractedItemsToCatalog,
  calculateQuickPurchaseRowAmounts,
  calculateQuickPurchaseTotals,
  createEmptyQuickPurchaseRow,
} from '../utils/quickPurchaseHelpers';

export interface UploadedBillPayload {
  sourceFileNames: string[];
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

interface TempFileSummary {
  id: string;
  name: string;
  mimeType: string;
  size: number;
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
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function normalizeBillMime(file: File): string {
  const rawMime = (file.type || '').toLowerCase();
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  let mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!mime) {
    if (ext === 'pdf') mime = 'application/pdf';
    else if (ext === 'png') mime = 'image/png';
    else if (ext === 'jpg' || ext === 'jpeg') mime = 'image/jpeg';
    else if (ext === 'webp') mime = 'image/webp';
  }
  return mime;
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

  // Only lightweight file metadata is retained briefly in UI state for display;
  // raw base64 file bytes exist strictly inside extractFilesFromMemory() and are cleared immediately once extraction finishes.
  const [tempFileSummaries, setTempFileSummaries] = useState<TempFileSummary[]>([]);
  const [tempPreviewUrls, setTempPreviewUrls] = useState<Array<{ name: string; mimeType: string; objectUrl: string }>>([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState<number>(0);

  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [hasExtracted, setHasExtracted] = useState(false);

  // Editable extracted header fields
  const [supplierName, setSupplierName] = useState<string>('');
  const [billNumber, setBillNumber] = useState<string>('');
  const [billDate, setBillDate] = useState<string>('');
  const [currencyDetected, setCurrencyDetected] = useState<string>('');
  const [vatRateDetected, setVatRateDetected] = useState<number | null>(null);
  const [isVatInclusive, setIsVatInclusive] = useState<boolean>(false);
  const [overallDiscount, setOverallDiscount] = useState<string>('');
  const [shippingFreight, setShippingFreight] = useState<string>('');
  const [billDetectedSummary, setBillDetectedSummary] = useState<{
    subtotal: number | null;
    vat: number | null;
    grandTotal: number | null;
    pageCount: number;
  } | null>(null);
  const [extractedRows, setExtractedRows] = useState<QuickPurchaseRow[]>([]);
  const [replaceExistingRows, setReplaceExistingRows] = useState<boolean>(true);

  const revokePreviewUrls = (urls: Array<{ objectUrl: string }>) => {
    for (const u of urls) {
      try {
        URL.revokeObjectURL(u.objectUrl);
      } catch {
        // ignore cleanup error
      }
    }
  };

  const resetModalState = () => {
    revokePreviewUrls(tempPreviewUrls);
    setTempPreviewUrls([]);
    setTempFileSummaries([]);
    setActivePreviewIdx(0);
    setIsExtracting(false);
    setExtractError(null);
    setHasExtracted(false);
    setSupplierName('');
    setBillNumber('');
    setBillDate('');
    setCurrencyDetected('');
    setVatRateDetected(null);
    setIsVatInclusive(false);
    setOverallDiscount('');
    setShippingFreight('');
    setBillDetectedSummary(null);
    setExtractedRows([]);
  };

  // Ensure temporary object URLs and in-memory state are purged on close or unmount
  useEffect(() => {
    if (!isOpen) {
      revokePreviewUrls(tempPreviewUrls);
      if (tempPreviewUrls.length > 0 || tempFileSummaries.length > 0) {
        setTempPreviewUrls([]);
        setTempFileSummaries([]);
      }
    }
    return () => {
      revokePreviewUrls(tempPreviewUrls);
    };
  }, [isOpen]);

  const supplierVatOn = vatRateDetected === 0 ? false : true;
  const vatPricingMode: 'exclusive' | 'inclusive' = isVatInclusive ? 'inclusive' : 'exclusive';

  const calculatedPreviewTotals = useMemo(
    () =>
      calculateQuickPurchaseTotals({
        rows: extractedRows,
        supplierVatOn,
        vatPricingMode,
        orderDiscountInput: overallDiscount,
        shippingFreightInput: shippingFreight,
        adjustmentInput: '0',
        paymentChoice: 'paid',
        paidAmountInput: '',
      }),
    [extractedRows, supplierVatOn, vatPricingMode, overallDiscount, shippingFreight]
  );

  if (!isOpen) return null;

  const handleClose = () => {
    resetModalState();
    onClose();
  };

  const handleFilesPicked = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const pickedFiles = Array.from(fileList).slice(0, 10);
    const validFiles: Array<{ file: File; mimeType: string }> = [];
    let totalBytes = 0;

    for (const file of pickedFiles) {
      const mimeType = normalizeBillMime(file);
      if (!ACCEPTED_MIME_TYPES.has(mimeType)) {
        setExtractError(
          `Unsupported file format (${file.name}). Please upload PDF, PNG, JPG/JPEG, or WebP bills.`
        );
        return;
      }
      totalBytes += file.size;
      validFiles.push({ file, mimeType });
    }

    if (totalBytes > 20 * 1024 * 1024) {
      setExtractError('Selected bill file(s) exceed 20 MB total limit. Please upload smaller files.');
      return;
    }

    // Revoke any previous preview URLs before creating temporary in-memory previews for review
    revokePreviewUrls(tempPreviewUrls);

    const summaries: TempFileSummary[] = validFiles.map(({ file, mimeType }, idx) => ({
      id: `tmp_${Date.now()}_${idx}`,
      name: file.name || `supplier-bill-page-${idx + 1}`,
      mimeType,
      size: file.size,
    }));

    const previews = validFiles.map(({ file, mimeType }) => ({
      name: file.name,
      mimeType,
      objectUrl: URL.createObjectURL(file),
    }));

    setTempFileSummaries(summaries);
    setTempPreviewUrls(previews);
    setActivePreviewIdx(0);
    setExtractError(null);
    setHasExtracted(false);
    setIsExtracting(true);

    // Read into ephemeral local variables only, send to server API, then immediately drop references
    let encodedPayloads: Array<{ fileData: string; mimeType: string; fileName: string }> = [];
    try {
      encodedPayloads = await Promise.all(
        validFiles.map(async ({ file, mimeType }) => ({
          fileData: await readFileAsDataUrl(file),
          mimeType,
          fileName: file.name,
        }))
      );

      const resp = await fetch('/api/quick-purchase/extract-bill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: encodedPayloads }),
      });

      // Clear raw base64 payloads from local array immediately after request dispatch/response
      encodedPayloads.length = 0;

      const payload = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setExtractError(
          payload?.error ||
            'Automatic bill reading failed. No files were saved — please try clearer images or use Manual Purchase.'
        );
        setIsExtracting(false);
        return;
      }

      setSupplierName(payload.supplierName || '');
      setBillNumber(payload.billNumber || '');
      setBillDate(payload.billDate || '');
      setCurrencyDetected(payload.currency || '');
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
      setBillDetectedSummary({
        subtotal: typeof payload.subtotalDetected === 'number' ? payload.subtotalDetected : null,
        vat: typeof payload.vatAmountDetected === 'number' ? payload.vatAmountDetected : null,
        grandTotal: typeof payload.grandTotalDetected === 'number' ? payload.grandTotalDetected : null,
        pageCount: typeof payload.pageCount === 'number' ? payload.pageCount : validFiles.length,
      });

      const itemsList: ExtractedBillItemInput[] = Array.isArray(payload.items) ? payload.items : [];
      const rowDefaultVat: '10' | '0' =
        payload.vatRateDetected === 0 ? '0' : payload.vatRateDetected === 10 ? '10' : defaultVatRate;

      // Strict 'ai_bill' mode: leaves Sale Price & Warranty EMPTY and never guesses unclear qty/cost
      const matched = matchExtractedItemsToCatalog({
        extractedItems: itemsList,
        catalogProducts,
        shopId,
        defaultVatRate: rowDefaultVat,
        mode: 'ai_bill',
      });

      setExtractedRows(matched);
      setHasExtracted(true);
    } catch (err: any) {
      encodedPayloads.length = 0;
      setExtractError(
        err?.message ||
          'Network error while reading supplier bill. Temporary file data has been discarded.'
      );
    } finally {
      encodedPayloads.length = 0;
      setIsExtracting(false);
    }
  };

  const handleApplyExtracted = () => {
    const fileNames = tempFileSummaries.map((f) => f.name);
    onApplyBill({
      sourceFileNames: fileNames,
      supplierName: supplierName.trim() || null,
      billNumber: billNumber.trim() || null,
      billDate: billDate.trim() || null,
      vatRateDetected,
      isVatInclusive,
      overallDiscount: overallDiscount ? parseFloat(overallDiscount) || null : null,
      shippingFreight: shippingFreight ? parseFloat(shippingFreight) || null : null,
      // Guarantee Sale Price and Warranty are empty strings on applied AI rows
      rows: extractedRows.map((r) => ({
        ...r,
        salePriceInput: '',
        warranty: '',
      })),
      replaceExistingRows,
    });
    // Purge all temporary file previews & state immediately after applying
    resetModalState();
    onClose();
  };

  const updateExtractedRow = (idx: number, patch: Partial<QuickPurchaseRow>) => {
    setExtractedRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeExtractedRow = (idx: number) => {
    setExtractedRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const matchedCount = extractedRows.filter((r) => Boolean(r.productId)).length;
  const needsReviewCount = extractedRows.filter(
    (r) =>
      r.matchConfidence === 'low' ||
      !r.quantity ||
      r.quantity <= 0 ||
      !r.purchaseCostInput ||
      parseFloat(r.purchaseCostInput) < 0
  ).length;
  const activePreview = tempPreviewUrls[activePreviewIdx] || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-[96vw] xl:max-w-[1440px] max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/25 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight">
                AI Supplier Bill Extraction (PDF, PNG, JPG &amp; Multi-Page)
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Extracts items, quantities, purchase costs &amp; VAT for review. Sale price &amp; warranty remain blank for manual entry.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
            aria-label="Close bill upload"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Privacy & Temporary Processing Guarantee Strip */}
        <div className="px-5 py-2 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 shrink-0">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Temporary in-memory processing only — bill images/PDFs are never uploaded to Firebase Storage or saved in browser/device storage and are cleared when closed or cancelled.
            </span>
          </div>
          {tempFileSummaries.length > 0 && (
            <button
              type="button"
              onClick={resetModalState}
              className="text-xs font-bold text-rose-700 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Temporary File(s)</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50">
          {tempFileSummaries.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-indigo-300 rounded-2xl p-10 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <FileText className="w-8 h-8" />
              </div>
              <div className="max-w-xl mx-auto">
                <h3 className="text-base font-bold text-slate-900">
                  Upload Supplier Bill (PDF, PNG, JPG, or Multiple Page Photos)
                </h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  Select a single or multi-page PDF, or select multiple bill photos at once. Unclear amounts stay blank and flagged so nothing is guessed.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Upload className="w-4 h-4" />
                  <span>Choose PDF / Image(s)</span>
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Camera className="w-4 h-4" />
                  <span>Take Photo (Camera)</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left: Temporary In-Memory Preview Panel */}
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {tempFileSummaries.length === 1
                        ? tempFileSummaries[0].name
                        : `${tempFileSummaries.length} Pages / Files Selected`}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {(
                        tempFileSummaries.reduce((s, f) => s + f.size, 0) / 1024
                      ).toFixed(0)}{' '}
                      KB · Temporary Preview Only
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isExtracting}
                    className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    Upload New
                  </button>
                </div>

                {tempPreviewUrls.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {tempPreviewUrls.map((p, i) => (
                      <button
                        key={p.objectUrl}
                        type="button"
                        onClick={() => setActivePreviewIdx(i)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                          activePreviewIdx === i
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        Page {i + 1}
                      </button>
                    ))}
                  </div>
                )}

                {activePreview && activePreview.mimeType.startsWith('image/') ? (
                  <div className="min-h-[300px] max-h-[480px] bg-slate-100 rounded-lg border border-slate-200 overflow-hidden flex items-center justify-center">
                    <img
                      src={activePreview.objectUrl}
                      alt={activePreview.name}
                      className="max-w-full max-h-[460px] object-contain"
                    />
                  </div>
                ) : activePreview && activePreview.mimeType === 'application/pdf' ? (
                  <div className="min-h-[300px] bg-slate-100 rounded-lg border border-slate-200 overflow-hidden flex flex-col">
                    <iframe
                      src={activePreview.objectUrl}
                      title={activePreview.name}
                      className="w-full h-[380px] border-0 bg-white"
                    />
                  </div>
                ) : (
                  <div className="min-h-[260px] bg-slate-100 rounded-lg border border-slate-200 flex flex-col items-center justify-center p-4 text-center">
                    <FileText className="w-12 h-12 text-indigo-500 mb-2" />
                    <div className="text-xs font-bold text-slate-800">
                      {tempFileSummaries[0]?.name}
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Extracted Bill Data Review & Correction */}
              <div className="lg:col-span-8 space-y-3">
                {isExtracting && (
                  <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center gap-3 text-indigo-950">
                    <Loader2 className="w-5 h-5 animate-spin text-indigo-600 shrink-0" />
                    <div>
                      <div className="text-sm font-bold">Reading supplier bill pages with AI...</div>
                      <div className="text-xs text-indigo-700">
                        Extracting item names, quantities, unit cost prices, line amounts &amp; VAT. Nothing is stored permanently.
                      </div>
                    </div>
                  </div>
                )}

                {extractError && (
                  <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-2.5 text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs space-y-1">
                      <div className="font-bold">Extraction Notice</div>
                      <div>{extractError}</div>
                    </div>
                  </div>
                )}

                {hasExtracted && (
                  <>
                    {/* Header verification */}
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>Review &amp; Correct Extracted Bill Details</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          <span>{matchedCount} matched in catalog</span>
                          <span aria-hidden="true">·</span>
                          <span>{extractedRows.length - matchedCount} new items</span>
                          {billDetectedSummary?.pageCount ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{billDetectedSummary.pageCount} file(s)</span>
                            </>
                          ) : null}
                          {needsReviewCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-bold text-amber-700">
                                {needsReviewCount} row(s) flagged for manual verification
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Supplier Name
                          </label>
                          <input
                            type="text"
                            value={supplierName}
                            onChange={(e) => setSupplierName(e.target.value)}
                            placeholder="Not detected"
                            className="w-full px-2.5 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg font-semibold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Bill Number
                          </label>
                          <input
                            type="text"
                            value={billNumber}
                            onChange={(e) => setBillNumber(e.target.value)}
                            placeholder="Not detected"
                            className="w-full px-2.5 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg font-mono font-semibold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Bill Date
                          </label>
                          <input
                            type="date"
                            value={billDate}
                            onChange={(e) => setBillDate(e.target.value)}
                            className="w-full px-2.5 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg font-mono text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Detected VAT Mode
                          </label>
                          <select
                            value={
                              vatRateDetected === 0
                                ? 'no_vat'
                                : isVatInclusive
                                ? 'inclusive'
                                : 'exclusive'
                            }
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v === 'no_vat') {
                                setVatRateDetected(0);
                                setIsVatInclusive(false);
                              } else if (v === 'inclusive') {
                                setVatRateDetected(10);
                                setIsVatInclusive(true);
                              } else {
                                setVatRateDetected(10);
                                setIsVatInclusive(false);
                              }
                            }}
                            className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900"
                          >
                            <option value="exclusive">Excl. VAT (10%)</option>
                            <option value="inclusive">Incl. VAT (10%)</option>
                            <option value="no_vat">No VAT (0%)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Extracted Line Items Editable Verification Table */}
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-slate-900">
                            Extracted Items ({extractedRows.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExtractedRows((prev) => [
                                ...prev,
                                createEmptyQuickPurchaseRow(prev.length, supplierVatOn ? '10' : '0'),
                              ])
                            }
                            className="px-2 py-1 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add Row</span>
                          </button>
                        </div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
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
                        <div className="p-8 text-center text-xs text-slate-500">
                          No line items were clearly detected. Use Add Row above or close to enter items manually.
                        </div>
                      ) : (
                        <div className="max-h-[340px] overflow-auto">
                          <table className="w-full text-left border-collapse text-xs min-w-[740px]">
                            <thead className="bg-slate-50 text-[11px] uppercase text-slate-600 font-bold border-b border-slate-200 sticky top-0 z-10">
                              <tr>
                                <th className="py-2.5 px-2.5 w-10 text-center">#</th>
                                <th className="py-2.5 px-2.5">Item / Product Name</th>
                                <th className="py-2.5 px-2 w-28">Barcode/SKU</th>
                                <th className="py-2.5 px-2 w-20 text-center">Qty</th>
                                <th className="py-2.5 px-2 w-28 text-right">Unit Cost</th>
                                <th className="py-2.5 px-2 w-20 text-center">VAT</th>
                                <th className="py-2.5 px-2.5 w-28 text-right">Amount</th>
                                <th className="py-2.5 px-2 w-9"></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {extractedRows.map((row, idx) => {
                                const missingQty = !row.quantity || row.quantity <= 0;
                                const missingCost =
                                  row.purchaseCostInput === '' ||
                                  isNaN(parseFloat(row.purchaseCostInput)) ||
                                  parseFloat(row.purchaseCostInput) < 0;
                                const calc = calculateQuickPurchaseRowAmounts(
                                  row,
                                  supplierVatOn,
                                  vatPricingMode
                                );
                                const lineMismatch =
                                  typeof row.extractedLineAmount === 'number' &&
                                  row.extractedLineAmount > 0 &&
                                  !missingQty &&
                                  !missingCost &&
                                  Math.abs(calc.lineTotal - row.extractedLineAmount) > 0.02;

                                return (
                                  <tr
                                    key={row.rowId}
                                    className={
                                      missingQty || missingCost
                                        ? 'bg-amber-50/40'
                                        : 'hover:bg-slate-50/70'
                                    }
                                  >
                                    <td className="py-2 px-2.5 text-center font-mono text-slate-500 tabular-nums">
                                      <div>{idx + 1}</div>
                                      {row.pageNumber && row.pageNumber > 1 && (
                                        <div className="text-[10px] text-slate-400">p.{row.pageNumber}</div>
                                      )}
                                    </td>
                                    <td className="py-2 px-2.5">
                                      <input
                                        type="text"
                                        value={row.name}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, { name: e.target.value })
                                        }
                                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 focus:border-indigo-500 rounded-lg font-semibold text-slate-900"
                                      />
                                      <div className="flex items-center gap-2 mt-1 flex-wrap text-[11px]">
                                        {row.productId ? (
                                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                            <PackageCheck className="w-3.5 h-3.5" />
                                            <span>Catalog Match ({row.matchStatus?.replace('_', ' ')})</span>
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                                            <PackagePlus className="w-3.5 h-3.5" />
                                            <span>New Item</span>
                                          </span>
                                        )}
                                        {(row.matchConfidence === 'low' || row.uncertaintyReason) && (
                                          <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                            <span>{row.uncertaintyReason || 'Verify unclear text/amount'}</span>
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="text"
                                        value={row.barcode || row.sku}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, { barcode: e.target.value })
                                        }
                                        placeholder="Optional"
                                        className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-mono text-xs"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="number"
                                        min="1"
                                        value={
                                          row.quantityInput !== undefined
                                            ? row.quantityInput
                                            : row.quantity > 0
                                            ? String(row.quantity)
                                            : ''
                                        }
                                        onChange={(e) => {
                                          const raw = e.target.value;
                                          const num = parseInt(raw, 10);
                                          updateExtractedRow(idx, {
                                            quantityInput: raw,
                                            quantity: !isNaN(num) && num > 0 ? num : 0,
                                          });
                                        }}
                                        placeholder="?"
                                        className={`w-full px-2 py-1.5 rounded-lg text-center font-mono font-bold tabular-nums border ${
                                          missingQty
                                            ? 'bg-amber-50 border-amber-400 text-amber-900'
                                            : 'bg-white border-slate-200 text-slate-900'
                                        }`}
                                      />
                                    </td>
                                    <td className="py-2 px-2">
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
                                        placeholder="?"
                                        className={`w-full px-2 py-1.5 rounded-lg text-right font-mono font-bold tabular-nums border ${
                                          missingCost
                                            ? 'bg-amber-50 border-amber-400 text-amber-900'
                                            : 'bg-white border-slate-200 text-slate-900'
                                        }`}
                                      />
                                    </td>
                                    <td className="py-2 px-2 text-center">
                                      <select
                                        value={supplierVatOn ? row.vatRate : '0'}
                                        disabled={!supplierVatOn}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, {
                                            vatRate: e.target.value === '0' ? '0' : '10',
                                          })
                                        }
                                        className="w-full px-1.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                                      >
                                        <option value="10">10%</option>
                                        <option value="0">0%</option>
                                      </select>
                                    </td>
                                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                                      <div className="font-bold text-slate-900">
                                        {missingQty || missingCost ? '—' : formatBHD(calc.lineTotal)}
                                      </div>
                                      {typeof row.extractedLineAmount === 'number' && (
                                        <div
                                          className={`text-[10px] ${
                                            lineMismatch ? 'text-amber-700 font-bold' : 'text-slate-500'
                                          }`}
                                        >
                                          Bill: {formatBHD(row.extractedLineAmount)}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2 px-2 text-center">
                                      <button
                                        type="button"
                                        onClick={() => removeExtractedRow(idx)}
                                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                        title="Remove row"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Calculated vs Bill Totals Strip */}
                      <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="text-slate-600">
                          Sale Price &amp; Warranty remain <strong>blank</strong> for manual entry after applying.
                        </div>
                        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums font-bold text-slate-800">
                          <span>
                            Subtotal: {formatBHD(calculatedPreviewTotals.netSubtotalAfterOrderDiscount)}
                          </span>
                          <span className="text-emerald-700">
                            VAT: {formatBHD(calculatedPreviewTotals.finalVatTotal)}
                          </span>
                          <span className="text-blue-700">
                            Calculated Total: {formatBHD(calculatedPreviewTotals.grandTotal)}
                            {currencyDetected ? ` (${currencyDetected})` : ''}
                          </span>
                          {billDetectedSummary?.grandTotal !== null &&
                            billDetectedSummary?.grandTotal !== undefined && (
                              <span className="text-slate-500">
                                Bill Printed Total: {formatBHD(billDetectedSummary.grandTotal)}
                              </span>
                            )}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Hidden File Inputs (multiple pages supported) */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={(e) => {
              void handleFilesPicked(e.target.files);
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
              void handleFilesPicked(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-xs text-slate-600">
            Temporary file data is cleared automatically when you close, cancel, or apply.
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel &amp; Clear
            </button>
            {tempFileSummaries.length > 0 && extractedRows.length > 0 && (
              <button
                type="button"
                onClick={handleApplyExtracted}
                disabled={isExtracting}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Apply {extractedRows.length} Items to Quick Purchase</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
