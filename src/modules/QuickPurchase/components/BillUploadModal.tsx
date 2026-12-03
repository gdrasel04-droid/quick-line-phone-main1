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
  RefreshCw,
  Paperclip,
  SlidersHorizontal,
} from 'lucide-react';
import type { AiExtractionSettings, Product } from '../../../types';
import { formatBHD } from '../../../services/storage';
import {
  QuickPurchaseRow,
  ExtractedBillItemInput,
  matchExtractedItemsToCatalog,
  calculateQuickPurchaseRowAmounts,
  calculateQuickPurchaseTotals,
  createEmptyQuickPurchaseRow,
} from '../utils/quickPurchaseHelpers';
import {
  createDefaultAiExtractionSettings,
  getOrderedActiveModels,
  type AiExtractionAttemptRecord,
} from '../../../utils/aiExtractionModels';
import { AiModelSettingsPanel } from './AiModelSettingsPanel';

export interface PendingAttachedBillData {
  fileName: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
  extractedSupplierName?: string | null;
  extractedBillNumber?: string | null;
  extractedBillDate?: string | null;
}

export interface UploadedBillPayload {
  sourceFileNames: string[];
  supplierName: string | null;
  supplierTrn: string | null;
  supplierPhone: string | null;
  billNumber: string | null;
  billDate: string | null;
  vatRateDetected: number | null;
  isVatInclusive: boolean | null;
  overallDiscount: number | null;
  shippingFreight: number | null;
  rows: QuickPurchaseRow[];
  replaceExistingRows: boolean;
  modelUsed?: string | null;
  attachBillForPoSave?: PendingAttachedBillData | null;
}

interface BillUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalogProducts: Product[];
  shopId: string;
  defaultVatRate: '10' | '0';
  aiSettings?: AiExtractionSettings;
  canEditModels?: boolean;
  onUpdateAiSettings?: (next: AiExtractionSettings) => void;
  onRecordAttempts?: (attempts: AiExtractionAttemptRecord[]) => void;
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

async function prepareFileDataUrlForApi(
  file: File,
  mimeType: string
): Promise<{ fileData: string; mimeType: string; fileName: string }> {
  const rawUrl = await readFileAsDataUrl(file);
  // Optimize oversized mobile camera photos (> 2.2 MB) down to crisp max 2200px JPEG so API latency & limits are clean
  if (
    mimeType.startsWith('image/') &&
    file.size > 2.2 * 1024 * 1024 &&
    typeof document !== 'undefined' &&
    typeof Image !== 'undefined'
  ) {
    const resized = await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 2200;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(null);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const out = canvas.toDataURL('image/jpeg', 0.88);
          resolve(out.length < rawUrl.length ? out : null);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = rawUrl;
    });
    if (resized) {
      return { fileData: resized, mimeType: 'image/jpeg', fileName: file.name };
    }
  }
  return { fileData: rawUrl, mimeType, fileName: file.name };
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
  aiSettings,
  canEditModels = false,
  onUpdateAiSettings,
  onRecordAttempts,
  onApplyBill,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Ephemeral in-memory references ONLY (purged completely on Close / Cancel / Reset / Unmount)
  const selectedFilesRef = useRef<Array<{ file: File; mimeType: string }>>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef<boolean>(false);

  const [tempFileSummaries, setTempFileSummaries] = useState<TempFileSummary[]>([]);
  const [tempPreviewUrls, setTempPreviewUrls] = useState<
    Array<{ name: string; mimeType: string; objectUrl: string }>
  >([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState<number>(0);

  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractErrorCategory, setExtractErrorCategory] = useState<string | null>(null);
  const [hasExtracted, setHasExtracted] = useState(false);
  const [showModelSettingsDrawer, setShowModelSettingsDrawer] = useState(false);

  // Extraction model telemetry & warnings
  const [modelUsedInfo, setModelUsedInfo] = useState<{
    modelId: string;
    displayName: string;
    fallbackUsed: boolean;
  } | null>(null);
  const [attemptHistory, setAttemptHistory] = useState<AiExtractionAttemptRecord[]>([]);
  const [triedModelsThisFile, setTriedModelsThisFile] = useState<string[]>([]);
  const [mathWarnings, setMathWarnings] = useState<string[]>([]);

  // Optional keep original attached when PO is saved
  const [keepAttachmentOnPoSave, setKeepAttachmentOnPoSave] = useState<boolean>(false);

  // Editable extracted header fields
  const [supplierName, setSupplierName] = useState<string>('');
  const [supplierPhone, setSupplierPhone] = useState<string>('');
  const [supplierTrn, setSupplierTrn] = useState<string>('');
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

  const activeAiSettings = useMemo(
    () => aiSettings || createDefaultAiExtractionSettings(),
    [aiSettings]
  );
  const activeOrderedModels = useMemo(
    () => getOrderedActiveModels(activeAiSettings),
    [activeAiSettings]
  );

  const revokePreviewUrls = (urls: Array<{ objectUrl: string }>) => {
    for (const u of urls) {
      try {
        URL.revokeObjectURL(u.objectUrl);
      } catch {
        // ignore cleanup error
      }
    }
  };

  const abortActiveExtraction = () => {
    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {
        // ignore abort error
      }
      abortControllerRef.current = null;
    }
    inFlightRef.current = false;
  };

  const resetModalState = () => {
    abortActiveExtraction();
    selectedFilesRef.current = [];
    revokePreviewUrls(tempPreviewUrls);
    setTempPreviewUrls([]);
    setTempFileSummaries([]);
    setActivePreviewIdx(0);
    setIsExtracting(false);
    setExtractError(null);
    setExtractErrorCategory(null);
    setHasExtracted(false);
    setModelUsedInfo(null);
    setAttemptHistory([]);
    setTriedModelsThisFile([]);
    setMathWarnings([]);
    setKeepAttachmentOnPoSave(false);
    setSupplierName('');
    setSupplierPhone('');
    setSupplierTrn('');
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

  // Ensure temporary object URLs and in-memory file references are purged on close or unmount
  useEffect(() => {
    if (!isOpen) {
      abortActiveExtraction();
      selectedFilesRef.current = [];
      revokePreviewUrls(tempPreviewUrls);
      if (tempPreviewUrls.length > 0 || tempFileSummaries.length > 0) {
        setTempPreviewUrls([]);
        setTempFileSummaries([]);
      }
    }
    return () => {
      abortActiveExtraction();
      selectedFilesRef.current = [];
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

  const runExtractionOnFiles = async (
    filesToRead: Array<{ file: File; mimeType: string }>,
    excludeModelIds: string[] = []
  ) => {
    if (filesToRead.length === 0) return;
    if (inFlightRef.current) return;

    const orderedCandidates = getOrderedActiveModels(activeAiSettings, excludeModelIds);
    if (orderedCandidates.length === 0) {
      setExtractError(
        'No enabled Gemini models remaining to try. Open Model Settings to enable a model, Retry from Primary, or use Attach File Only (Manual Entry).'
      );
      return;
    }

    inFlightRef.current = true;
    setIsExtracting(true);
    setExtractError(null);
    setExtractErrorCategory(null);
    setMathWarnings([]);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutHandle = setTimeout(() => {
      try {
        controller.abort();
      } catch {
        // ignore
      }
    }, 165000);

    let encodedPayloads: Array<{ fileData: string; mimeType: string; fileName: string }> = [];
    try {
      encodedPayloads = await Promise.all(
        filesToRead.map(({ file, mimeType }) => prepareFileDataUrlForApi(file, mimeType))
      );

      const apiBase = String((import.meta as any).env?.VITE_API_BASE_URL || '')
        .trim()
        .replace(/\/+$/, '');
      const resp = await fetch(`${apiBase}/api/quick-purchase/extract-bill`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          files: encodedPayloads,
          modelPreferences: {
            orderedModelIds: orderedCandidates.map((m) => m.modelId),
            excludeModelIds,
            autoFallbackEnabled: activeAiSettings.autoFallbackEnabled !== false,
          },
        }),
      });

      // Clear raw base64 payloads from local closure array immediately after dispatch
      encodedPayloads.length = 0;

      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      let payload: any = {};
      let nonJsonEndpointIssue: string | null = null;
      if (contentType.includes('application/json')) {
        payload = await resp.json().catch(() => ({}));
      } else {
        const rawText = await resp.text().catch(() => '');
        if (
          resp.status === 405 ||
          resp.status === 404 ||
          rawText.trimStart().startsWith('<')
        ) {
          nonJsonEndpointIssue = `The AI bill extraction backend (/api/quick-purchase/extract-bill) is not active on this host (HTTP ${resp.status}). Ensure Cloudflare Pages Functions or Express backend and GEMINI_API_KEY are configured, or use Attach File Only (Manual Entry).`;
        }
      }

      const attempts: AiExtractionAttemptRecord[] = Array.isArray(payload?.attempts)
        ? payload.attempts
        : [];
      setAttemptHistory(attempts);

      if (attempts.length > 0 && onRecordAttempts) {
        onRecordAttempts(attempts);
      }

      if (!resp.ok || nonJsonEndpointIssue) {
        const failedIds = attempts.map((a) => a.modelId).filter(Boolean);
        setTriedModelsThisFile((prev) => Array.from(new Set([...prev, ...failedIds])));
        setExtractErrorCategory(
          payload?.errorCategory ||
            (nonJsonEndpointIssue ? 'server_endpoint_unavailable' : `http_${resp.status}`)
        );
        setExtractError(
          payload?.error ||
            nonJsonEndpointIssue ||
            `Automatic bill reading failed (HTTP ${resp.status}). You can Retry with Backup Model or use Attach File Only (Manual Entry).`
        );
        return;
      }

      if (payload.modelUsed) {
        setModelUsedInfo({
          modelId: payload.modelUsed,
          displayName: payload.modelDisplayName || payload.modelUsed,
          fallbackUsed: Boolean(payload.fallbackUsed),
        });
        setTriedModelsThisFile((prev) =>
          Array.from(new Set([...prev, payload.modelUsed]))
        );
      }
      if (Array.isArray(payload.mathWarnings)) {
        setMathWarnings(payload.mathWarnings);
      }

      setSupplierName(payload.supplierName || '');
      setSupplierPhone(payload.supplierPhone || '');
      setSupplierTrn(payload.supplierTrn || '');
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
        pageCount: typeof payload.pageCount === 'number' ? payload.pageCount : filesToRead.length,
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
      const isAbort = err?.name === 'AbortError';
      setExtractErrorCategory(isAbort ? 'timeout' : 'network');
      setExtractError(
        isAbort
          ? 'Bill extraction timed out waiting for AI response. Click Retry / Re-Read or use Attach File Only (Manual Entry).'
          : err?.message ||
              'Network error while reading supplier bill. Click Retry or use Attach File Only (Manual Entry).'
      );
    } finally {
      clearTimeout(timeoutHandle);
      encodedPayloads.length = 0;
      abortControllerRef.current = null;
      inFlightRef.current = false;
      setIsExtracting(false);
    }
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

    abortActiveExtraction();
    revokePreviewUrls(tempPreviewUrls);
    selectedFilesRef.current = validFiles;
    setTriedModelsThisFile([]);
    setModelUsedInfo(null);
    setAttemptHistory([]);
    setHasExtracted(false);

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

    await runExtractionOnFiles(validFiles, []);
  };

  const handleRetrySameOrder = async () => {
    if (selectedFilesRef.current.length === 0) return;
    setTriedModelsThisFile([]);
    await runExtractionOnFiles(selectedFilesRef.current, []);
  };

  const handleRetryNextBackupModel = async () => {
    if (selectedFilesRef.current.length === 0) return;
    const excludeIds = modelUsedInfo?.modelId
      ? Array.from(new Set([...triedModelsThisFile, modelUsedInfo.modelId]))
      : triedModelsThisFile;
    const remaining = getOrderedActiveModels(activeAiSettings, excludeIds);
    const effectiveExcludes = remaining.length > 0 ? excludeIds : [];
    if (remaining.length === 0) {
      setTriedModelsThisFile([]);
    }
    await runExtractionOnFiles(selectedFilesRef.current, effectiveExcludes);
  };

  const buildPendingAttachmentForPo = async (): Promise<PendingAttachedBillData | null> => {
    const first = selectedFilesRef.current[0];
    if (!first) return null;
    try {
      const prepared = await prepareFileDataUrlForApi(first.file, first.mimeType);
      return {
        fileName: first.file.name || 'supplier-bill',
        mimeType: prepared.mimeType,
        fileSize: first.file.size,
        dataUrl: prepared.fileData,
        extractedSupplierName: supplierName.trim() || null,
        extractedBillNumber: billNumber.trim() || null,
        extractedBillDate: billDate.trim() || null,
      };
    } catch {
      return null;
    }
  };

  const handleApplyExtracted = async () => {
    const fileNames = tempFileSummaries.map((f) => f.name);
    const attachPayload = keepAttachmentOnPoSave ? await buildPendingAttachmentForPo() : null;
    onApplyBill({
      sourceFileNames: fileNames,
      supplierName: supplierName.trim() || null,
      supplierTrn: supplierTrn.trim() || null,
      supplierPhone: supplierPhone.trim() || null,
      billNumber: billNumber.trim() || null,
      billDate: billDate.trim() || null,
      vatRateDetected,
      isVatInclusive,
      overallDiscount: overallDiscount ? parseFloat(overallDiscount) || null : null,
      shippingFreight: shippingFreight ? parseFloat(shippingFreight) || null : null,
      modelUsed: modelUsedInfo?.displayName || modelUsedInfo?.modelId || null,
      attachBillForPoSave: attachPayload,
      // Guarantee Sale Price and Warranty are empty strings on applied AI rows
      rows: extractedRows.map((r) => ({
        ...r,
        salePriceInput: '',
        warranty: '',
      })),
      replaceExistingRows,
    });
    resetModalState();
    onClose();
  };

  const handleAttachFileOnlyManualEntry = async () => {
    const fileNames = tempFileSummaries.map((f) => f.name);
    const attachPayload = await buildPendingAttachmentForPo();
    onApplyBill({
      sourceFileNames: fileNames,
      supplierName: supplierName.trim() || null,
      supplierTrn: supplierTrn.trim() || null,
      supplierPhone: supplierPhone.trim() || null,
      billNumber: billNumber.trim() || null,
      billDate: billDate.trim() || null,
      vatRateDetected,
      isVatInclusive,
      overallDiscount: null,
      shippingFreight: null,
      rows: [],
      replaceExistingRows: false,
      attachBillForPoSave: attachPayload,
    });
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
  const primaryModelLabel = activeOrderedModels[0]?.displayName || 'Gemini AI';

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
                4-model sequential Gemini backup ({primaryModelLabel} primary + auto-failover). Sale price &amp; warranty remain blank for manual entry.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowModelSettingsDrawer((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 border border-slate-700 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>AI Models ({activeOrderedModels.length}/4)</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
              aria-label="Close bill upload"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Privacy & Temporary Processing Guarantee Strip */}
        <div className="px-5 py-2 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 shrink-0">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              In-memory scan — temporary uploads are NEVER saved to Firebase Storage, Firestore, IndexedDB, or localStorage unless you explicitly attach a file to a saved Purchase Order.
            </span>
          </div>
          {tempFileSummaries.length > 0 && (
            <button
              type="button"
              onClick={resetModalState}
              className="text-xs font-bold text-rose-700 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear File(s)</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50">
          {showModelSettingsDrawer && (
            <AiModelSettingsPanel
              settings={activeAiSettings}
              canEdit={canEditModels}
              compact={true}
              onChange={(next) => {
                if (onUpdateAiSettings) onUpdateAiSettings(next);
              }}
            />
          )}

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
                  Select a single or multi-page PDF, PNG, JPG, or take a camera photo. Unclear amounts stay blank and flagged so nothing is guessed.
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
                      {(tempFileSummaries.reduce((s, f) => s + f.size, 0) / 1024).toFixed(0)} KB · In-Memory Preview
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
                  <div className="min-h-[280px] max-h-[440px] bg-slate-100 rounded-lg border border-slate-200 overflow-hidden flex items-center justify-center">
                    <img
                      src={activePreview.objectUrl}
                      alt={activePreview.name}
                      className="max-w-full max-h-[420px] object-contain"
                    />
                  </div>
                ) : activePreview && activePreview.mimeType === 'application/pdf' ? (
                  <div className="min-h-[280px] bg-slate-100 rounded-lg border border-slate-200 overflow-hidden flex flex-col">
                    <iframe
                      src={activePreview.objectUrl}
                      title={activePreview.name}
                      className="w-full h-[360px] border-0 bg-white"
                    />
                  </div>
                ) : (
                  <div className="min-h-[240px] bg-slate-100 rounded-lg border border-slate-200 flex flex-col items-center justify-center p-4 text-center">
                    <FileText className="w-12 h-12 text-indigo-500 mb-2" />
                    <div className="text-xs font-bold text-slate-800">
                      {tempFileSummaries[0]?.name}
                    </div>
                  </div>
                )}

                {/* Attachment actions for manual entry or PO save */}
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <label className="flex items-start gap-2 cursor-pointer text-slate-700 font-semibold">
                    <input
                      type="checkbox"
                      checked={keepAttachmentOnPoSave}
                      onChange={(e) => setKeepAttachmentOnPoSave(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600"
                    />
                    <span>Attach original bill file when Purchase Order is saved</span>
                  </label>
                  <button
                    type="button"
                    disabled={isExtracting}
                    onClick={() => void handleAttachFileOnlyManualEntry()}
                    className="w-full py-2 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Paperclip className="w-3.5 h-3.5 text-slate-600" />
                    <span>Attach File Only (Manual Entry)</span>
                  </button>
                </div>
              </div>

              {/* Right: Extracted Bill Data Review & Correction */}
              <div className="lg:col-span-8 space-y-3">
                {isExtracting && (
                  <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center gap-3 text-indigo-950">
                    <Loader2 className="w-5 h-5 animate-spin text-indigo-600 shrink-0" />
                    <div>
                      <div className="text-sm font-bold">
                        Reading supplier bill with {primaryModelLabel} (sequential backup enabled)...
                      </div>
                      <div className="text-xs text-indigo-700">
                        Extracting supplier, TRN, invoice details, item names, descriptions, quantities, costs &amp; VAT.
                      </div>
                    </div>
                  </div>
                )}

                {extractError && (
                  <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl space-y-3 text-amber-950">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="text-xs space-y-1 flex-1">
                        <div className="font-bold text-sm">
                          Automatic Extraction Failed
                          {extractErrorCategory ? ` (${extractErrorCategory.replace(/_/g, ' ')})` : ''}
                        </div>
                        <div className="leading-relaxed">{extractError}</div>
                      </div>
                    </div>

                    {attemptHistory.length > 0 && (
                      <div className="bg-white/80 border border-amber-200 rounded-lg p-2.5 space-y-1 text-[11px]">
                        <div className="font-bold text-slate-700">Models Attempted:</div>
                        {attemptHistory.map((att, idx) => (
                          <div key={`${att.modelId}-${idx}`} className="flex items-center justify-between gap-2 text-slate-600">
                            <span>
                              <strong>{att.displayName}</strong> (<code className="font-mono">{att.modelId}</code>)
                            </span>
                            <span className="font-mono">
                              {att.status.toUpperCase()}
                              {att.errorStatus ? ` (${att.errorStatus})` : ''} · {att.durationMs}ms
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isExtracting}
                        onClick={() => void handleRetrySameOrder()}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry / Re-Read</span>
                      </button>
                      <button
                        type="button"
                        disabled={isExtracting}
                        onClick={() => void handleAttachFileOnlyManualEntry()}
                        className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 border border-amber-400 text-amber-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Attach File Only (Manual Entry)</span>
                      </button>
                    </div>
                  </div>
                )}

                {hasExtracted && (
                  <>
                    {/* Model Success Telemetry & Math Warning Strip */}
                    {modelUsedInfo && (
                      <div className="px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>
                              Extracted with {modelUsedInfo.displayName} ({modelUsedInfo.modelId})
                            </span>
                          </span>
                          {modelUsedInfo.fallbackUsed && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[11px]">
                              Automatic Backup Fallback Used
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isExtracting}
                            onClick={() => void handleRetryNextBackupModel()}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Re-Read with Next Backup Model</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {mathWarnings.length > 0 && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Verification Check Notices ({mathWarnings.length})</span>
                        </div>
                        <ul className="list-disc list-inside text-[11px] space-y-0.5 pl-1">
                          {mathWarnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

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
                                {needsReviewCount} row(s) flagged
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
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
                            Supplier TRN / VAT No.
                          </label>
                          <input
                            type="text"
                            value={supplierTrn}
                            onChange={(e) => setSupplierTrn(e.target.value)}
                            placeholder="Optional"
                            className="w-full px-2.5 py-2 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg font-mono text-slate-900"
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
                          No line items were clearly detected. Use Add Row above or click Attach File Only (Manual Entry).
                        </div>
                      ) : (
                        <div className="max-h-[340px] overflow-auto">
                          <table className="w-full text-left border-collapse text-xs min-w-[760px]">
                            <thead className="bg-slate-50 text-[11px] uppercase text-slate-600 font-bold border-b border-slate-200 sticky top-0 z-10">
                              <tr>
                                <th className="py-2.5 px-2.5 w-10 text-center">#</th>
                                <th className="py-2.5 px-2.5">Item Name &amp; Description</th>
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
                                    <td className="py-2 px-2.5 space-y-1">
                                      <input
                                        type="text"
                                        value={row.name}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, { name: e.target.value })
                                        }
                                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 focus:border-indigo-500 rounded-lg font-semibold text-slate-900"
                                      />
                                      <input
                                        type="text"
                                        value={row.description || ''}
                                        onChange={(e) =>
                                          updateExtractedRow(idx, { description: e.target.value })
                                        }
                                        placeholder="Optional spec / description"
                                        className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-700"
                                      />
                                      <div className="flex items-center gap-2 flex-wrap text-[11px]">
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
                onClick={() => void handleApplyExtracted()}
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
