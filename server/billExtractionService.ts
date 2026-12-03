import crypto from 'crypto';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import {
  ALLOWED_AI_MODEL_IDS,
  createDefaultAiExtractionSettings,
  getOrderedActiveModels,
  type AiExtractionAttemptRecord,
} from '../src/utils/aiExtractionModels.ts';
import type { AiExtractionModelId, AiExtractionModelSlot, AiModelAvailabilityStatus } from '../src/types/index.ts';

export const ALLOWED_BILL_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export function normalizeMimeType(rawMime: string): string {
  const clean = String(rawMime || '').trim().toLowerCase();
  if (clean === 'image/jpg') return 'image/jpeg';
  return clean;
}

export function stripDataUrlPrefix(rawData: string): { base64: string; detectedMime?: string } {
  const trimmed = String(rawData || '').trim();
  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    return {
      detectedMime: normalizeMimeType(match[1]),
      base64: match[2].replace(/\s+/g, ''),
    };
  }
  return {
    base64: trimmed.replace(/\s+/g, ''),
  };
}

export interface ExtractedBillItemPayload {
  productName: string;
  description: string | null;
  barcodeOrSku: string | null;
  quantity: number | null;
  unit: string | null;
  unitCost: number | null;
  lineDiscount: number | null;
  lineVatRate: number | null;
  lineTotal: number | null;
  pageNumber: number | null;
  confidence: 'high' | 'medium' | 'low';
  uncertaintyReason: string | null;
}

export interface ExtractedBillResponse {
  supplierName: string | null;
  supplierPhone: string | null;
  supplierTrn: string | null;
  billNumber: string | null;
  billDate: string | null;
  currency: string | null;
  vatRateDetected: number | null;
  isVatInclusive: boolean | null;
  subtotalDetected: number | null;
  vatAmountDetected: number | null;
  grandTotalDetected: number | null;
  overallDiscount: number | null;
  shippingFreight: number | null;
  pageCount: number;
  notes: string | null;
  items: ExtractedBillItemPayload[];
  modelUsed: string;
  modelDisplayName: string;
  fallbackUsed: boolean;
  attempts: AiExtractionAttemptRecord[];
  mathWarnings: string[];
  tokenUsage?: {
    promptTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
  };
}

export const BILL_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isReadableDocument: { type: Type.BOOLEAN },
    unreadableReason: { type: Type.STRING, nullable: true },
    supplierName: { type: Type.STRING, nullable: true },
    supplierPhone: { type: Type.STRING, nullable: true },
    supplierTrn: { type: Type.STRING, nullable: true },
    billNumber: { type: Type.STRING, nullable: true },
    billDate: { type: Type.STRING, nullable: true },
    currency: { type: Type.STRING, nullable: true },
    vatRateDetected: { type: Type.NUMBER, nullable: true },
    isVatInclusive: { type: Type.BOOLEAN, nullable: true },
    subtotalDetected: { type: Type.NUMBER, nullable: true },
    vatAmountDetected: { type: Type.NUMBER, nullable: true },
    grandTotalDetected: { type: Type.NUMBER, nullable: true },
    overallDiscount: { type: Type.NUMBER, nullable: true },
    shippingFreight: { type: Type.NUMBER, nullable: true },
    notes: { type: Type.STRING, nullable: true },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          productName: { type: Type.STRING },
          description: { type: Type.STRING, nullable: true },
          barcodeOrSku: { type: Type.STRING, nullable: true },
          quantity: { type: Type.NUMBER, nullable: true },
          unit: { type: Type.STRING, nullable: true },
          unitCost: { type: Type.NUMBER, nullable: true },
          lineDiscount: { type: Type.NUMBER, nullable: true },
          lineVatRate: { type: Type.NUMBER, nullable: true },
          lineTotal: { type: Type.NUMBER, nullable: true },
          pageNumber: { type: Type.INTEGER, nullable: true },
          confidence: { type: Type.STRING },
          uncertaintyReason: { type: Type.STRING, nullable: true },
        },
        required: ['productName', 'confidence'],
      },
    },
  },
  required: ['isReadableDocument', 'items'],
};

export const BILL_EXTRACTION_PROMPT = [
  'You are a literal document OCR parser for supplier purchase invoices and receipts.',
  'Step 1 — Legibility Gate: First inspect the attached file(s) strictly as visual pixels/pages.',
  'If the image or PDF is blank, solid white/black, empty, severely blurred, or contains NO visible printed or handwritten invoice/receipt text, you MUST set "isReadableDocument": false, "items": [], all header fields to null, and explain why in "unreadableReason".',
  'NEVER fabricate, guess, or recall example products, brand names, phone numbers, TRNs, or invoice numbers from memory when the image does not show them.',
  'Step 2 — Multi-page Line Extraction: Only when legible invoice/receipt text IS visually present ("isReadableDocument": true), analyze ALL attached pages and images from page 1 through the final page completely and extract every visible line item in order.',
  'STRICT ACCURACY RULES:',
  '1. NEVER guess, estimate, or hallucinate unclear text, numbers, quantities, or prices. If any quantity, unitCost, lineTotal, billNumber, billDate, supplierTrn, barcodeOrSku, or VAT rate is blurry, cut off, missing, or ambiguous, return null for that field.',
  '2. NEVER output retail/selling prices or warranty terms.',
  '3. unitCost MUST be the supplier unit cost price shown on the bill for that item.',
  '4. lineTotal MUST be the exact line amount printed on that item row (not guessed).',
  '5. Separate concise productName from optional item description/specification notes if shown.',
  '6. Extract supplierTrn (VAT/TRN registration number), supplierName, supplierPhone, billNumber, and billDate ONLY when physically printed.',
  '7. If quantity is unreadable or ambiguous, return null (do NOT default to 1), set confidence to "low", and explain why in uncertaintyReason.',
  '8. If unitCost is unreadable or ambiguous, return null (do NOT default to 0), set confidence to "low", and explain why in uncertaintyReason.',
  '9. Normalize billDate to YYYY-MM-DD ONLY if full day, month, and year are clearly legible; otherwise return null.',
  '10. For multi-page documents or multiple attached page photos, set pageNumber (1-based) on each item row and extract items from every page.',
  '11. Extract subtotalDetected, overallDiscount, shippingFreight, vatRateDetected, isVatInclusive, vatAmountDetected, and grandTotalDetected from the bill summary when printed.',
  '12. Return valid JSON strictly matching the response schema.',
].join('\n');

export type ClassifiedErrorCategory =
  | 'quota_exceeded'
  | 'rate_limited'
  | 'unsupported_model'
  | 'invalid_api_key'
  | 'bad_request'
  | 'timeout'
  | 'empty_or_unreadable'
  | 'unknown';

export interface ClassifiedGeminiError {
  category: ClassifiedErrorCategory;
  httpStatus: number;
  errorCode: string;
  userMessage: string;
  rawMessage: string;
  fatalForRun: boolean;
  retryableSameModel: boolean;
  shouldFallback: boolean;
  isThinkingParamError: boolean;
}

export function classifyGeminiError(err: any): ClassifiedGeminiError {
  const rawStatus =
    typeof err?.status === 'number'
      ? err.status
      : typeof err?.code === 'number'
      ? err.code
      : typeof err?.response?.status === 'number'
      ? err.response.status
      : 0;
  const rawMsg = String(err?.message || err || 'Unknown error').trim();
  const upperMsg = rawMsg.toUpperCase();

  // Extract embedded JSON error if SDK stringifies API payload into message
  let nestedStatus = rawStatus;
  let nestedCode = String(err?.errorCode || err?.statusText || '');
  let nestedMessage = rawMsg;
  const jsonStart = rawMsg.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMsg.slice(jsonStart));
      const eObj = parsed?.error || parsed;
      if (typeof eObj?.code === 'number') nestedStatus = eObj.code;
      if (typeof eObj?.status === 'string') nestedCode = eObj.status;
      if (typeof eObj?.message === 'string') nestedMessage = eObj.message;
    } catch {
      // ignore non-JSON tail
    }
  }

  const upperCode = nestedCode.toUpperCase();
  const checkStr = `${upperCode} ${upperMsg}`;

  if (
    nestedStatus === 401 ||
    nestedStatus === 403 ||
    checkStr.includes('API_KEY_INVALID') ||
    checkStr.includes('API KEY NOT VALID') ||
    checkStr.includes('API KEY EXPIRED') ||
    checkStr.includes('UNAUTHENTICATED') ||
    checkStr.includes('PERMISSION_DENIED')
  ) {
    return {
      category: 'invalid_api_key',
      httpStatus: nestedStatus === 401 || nestedStatus === 403 ? nestedStatus : 403,
      errorCode: upperCode || 'INVALID_API_KEY',
      userMessage:
        'Gemini API authentication failed (invalid, expired, or unauthorized GEMINI_API_KEY). Check server secret configuration or continue with Manual Entry.',
      rawMessage: nestedMessage,
      fatalForRun: true,
      retryableSameModel: false,
      shouldFallback: false,
      isThinkingParamError: false,
    };
  }

  if (
    nestedStatus === 429 ||
    checkStr.includes('RESOURCE_EXHAUSTED') ||
    checkStr.includes('QUOTA') ||
    checkStr.includes('RATE LIMIT')
  ) {
    return {
      category: 'quota_exceeded',
      httpStatus: 429,
      errorCode: upperCode || 'RESOURCE_EXHAUSTED',
      userMessage: 'API quota or rate limit exceeded for this Gemini model.',
      rawMessage: nestedMessage,
      fatalForRun: false,
      retryableSameModel: false,
      shouldFallback: true,
      isThinkingParamError: false,
    };
  }

  if (
    nestedStatus === 404 ||
    checkStr.includes('NOT_FOUND') ||
    checkStr.includes('IS NOT FOUND FOR API VERSION') ||
    checkStr.includes('NOT SUPPORTED FOR GENERATECONTENT') ||
    checkStr.includes('DEPRECATED')
  ) {
    return {
      category: 'unsupported_model',
      httpStatus: 404,
      errorCode: upperCode || 'MODEL_UNAVAILABLE',
      userMessage: 'Model is unavailable or unsupported on the configured Gemini API version.',
      rawMessage: nestedMessage,
      fatalForRun: false,
      retryableSameModel: false,
      shouldFallback: true,
      isThinkingParamError: false,
    };
  }

  if (
    nestedStatus === 504 ||
    checkStr.includes('DEADLINE_EXCEEDED') ||
    checkStr.includes('TIMEOUT') ||
    checkStr.includes('TIMED OUT') ||
    checkStr.includes('ABORT')
  ) {
    return {
      category: 'timeout',
      httpStatus: 504,
      errorCode: upperCode || 'TIMEOUT',
      userMessage: 'Gemini request timed out while reading the bill.',
      rawMessage: nestedMessage,
      fatalForRun: false,
      retryableSameModel: true,
      shouldFallback: true,
      isThinkingParamError: false,
    };
  }

  if (
    nestedStatus === 503 ||
    nestedStatus === 500 ||
    nestedStatus === 502 ||
    checkStr.includes('UNAVAILABLE') ||
    checkStr.includes('HIGH DEMAND') ||
    checkStr.includes('OVERLOADED') ||
    checkStr.includes('INTERNAL')
  ) {
    return {
      category: 'rate_limited',
      httpStatus: nestedStatus || 503,
      errorCode: upperCode || 'MODEL_OVERLOADED',
      userMessage: 'Model is temporarily experiencing high demand (503).',
      rawMessage: nestedMessage,
      fatalForRun: false,
      retryableSameModel: true,
      shouldFallback: true,
      isThinkingParamError: false,
    };
  }

  const isThinkingParamError =
    nestedStatus === 400 &&
    (checkStr.includes('THINKING') || checkStr.includes('UNKNOWN NAME "THINKINGCONFIG"'));

  if (nestedStatus === 400 || checkStr.includes('INVALID_ARGUMENT')) {
    const isFileCorruptError =
      checkStr.includes('UNABLE TO PROCESS INPUT IMAGE') ||
      checkStr.includes('THE DOCUMENT HAS NO PAGES') ||
      checkStr.includes('UNSUPPORTED MIME') ||
      checkStr.includes('REQUEST PAYLOAD SIZE EXCEEDS');
    return {
      category: 'bad_request',
      httpStatus: 400,
      errorCode: upperCode || 'INVALID_ARGUMENT',
      userMessage: isFileCorruptError
        ? 'The uploaded bill file appears corrupted, blank, or in an unreadable format. Please re-upload a clearer PDF, PNG, or JPG.'
        : `Request error from Gemini API: ${nestedMessage}`,
      rawMessage: nestedMessage,
      fatalForRun: isFileCorruptError,
      retryableSameModel: isThinkingParamError,
      shouldFallback: !isFileCorruptError,
      isThinkingParamError,
    };
  }

  return {
    category: 'unknown',
    httpStatus: nestedStatus || 500,
    errorCode: upperCode || 'EXTRACTION_ERROR',
    userMessage: nestedMessage || 'Failed to read supplier bill.',
    rawMessage: nestedMessage,
    fatalForRun: false,
    retryableSameModel: false,
    shouldFallback: true,
    isThinkingParamError: false,
  };
}

export interface InlineBillPart {
  inlineData: {
    mimeType: string;
    data: string;
  };
}

export type GenerateContentFn = (params: {
  model: string;
  contents: any[];
  config: Record<string, any>;
}) => Promise<{
  text?: string;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}>;

export interface ExtractBillServiceParams {
  inlineParts: InlineBillPart[];
  orderedModels: AiExtractionModelSlot[];
  apiKey?: string;
  generateContentFn?: GenerateContentFn;
  timeoutMsPerModel?: number;
}

export type ExtractBillServiceResult =
  | { ok: true; status: 200; data: ExtractedBillResponse }
  | {
      ok: false;
      status: number;
      error: string;
      errorCategory: ClassifiedErrorCategory;
      attempts: AiExtractionAttemptRecord[];
    };

const inFlightExtractions = new Map<string, Promise<ExtractBillServiceResult>>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseAndValidateBillJson(
  rawText: string,
  pageCount: number,
  modelSlot: AiExtractionModelSlot,
  fallbackUsed: boolean,
  attempts: AiExtractionAttemptRecord[],
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  }
): { ok: true; data: ExtractedBillResponse } | { ok: false; reason: string } {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { ok: false, reason: 'Model returned an empty response.' };
  }

  // Strip accidental markdown fences if any model returns ```json ... ```
  const cleanJson = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed: any;
  try {
    parsed = JSON.parse(cleanJson);
  } catch {
    return { ok: false, reason: 'Model response was not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
    return { ok: false, reason: 'Model JSON lacked the expected items array.' };
  }

  // Respect explicit blank/unreadable flag and discard any items the model might have emitted alongside it
  if (parsed.isReadableDocument === false) {
    const unreadMsg = parsed.unreadableReason
      ? String(parsed.unreadableReason).trim()
      : 'Document appears blank or contains no readable supplier bill text.';
    return {
      ok: true,
      data: {
        supplierName: null,
        supplierPhone: null,
        supplierTrn: null,
        billNumber: null,
        billDate: null,
        currency: null,
        vatRateDetected: null,
        isVatInclusive: null,
        subtotalDetected: null,
        vatAmountDetected: null,
        grandTotalDetected: null,
        overallDiscount: null,
        shippingFreight: null,
        pageCount,
        notes: unreadMsg,
        items: [],
        modelUsed: modelSlot.modelId,
        modelDisplayName: modelSlot.displayName,
        fallbackUsed,
        attempts,
        mathWarnings: [unreadMsg],
        tokenUsage: usageMetadata
          ? {
              promptTokens: usageMetadata.promptTokenCount ?? null,
              outputTokens: usageMetadata.candidatesTokenCount ?? null,
              totalTokens: usageMetadata.totalTokenCount ?? null,
            }
          : undefined,
      },
    };
  }

  const safeNumOrNull = (val: unknown, allowZero = true): number | null => {
    if (typeof val !== 'number' || isNaN(val) || !isFinite(val)) return null;
    if (allowZero ? val < 0 : val <= 0) return null;
    return val;
  };

  const safeItems: ExtractedBillItemPayload[] = parsed.items
    .filter((it: any) => it && typeof it.productName === 'string' && it.productName.trim().length > 0)
    .map((it: any) => ({
      productName: it.productName.trim(),
      description: it.description ? String(it.description).trim() : null,
      barcodeOrSku: it.barcodeOrSku ? String(it.barcodeOrSku).trim() : null,
      quantity: safeNumOrNull(it.quantity, false),
      unit: it.unit ? String(it.unit).trim() : null,
      unitCost: safeNumOrNull(it.unitCost, true),
      lineDiscount: safeNumOrNull(it.lineDiscount, true),
      lineVatRate: safeNumOrNull(it.lineVatRate, true),
      lineTotal: safeNumOrNull(it.lineTotal, true),
      pageNumber:
        typeof it.pageNumber === 'number' && !isNaN(it.pageNumber) && it.pageNumber >= 1
          ? Math.round(it.pageNumber)
          : null,
      confidence:
        it.confidence === 'high' || it.confidence === 'medium' || it.confidence === 'low'
          ? it.confidence
          : 'medium',
      uncertaintyReason: it.uncertaintyReason ? String(it.uncertaintyReason).trim() : null,
    }));

  const vatRateDetected = safeNumOrNull(parsed.vatRateDetected, true);
  const subtotalDetected = safeNumOrNull(parsed.subtotalDetected, true);
  const vatAmountDetected = safeNumOrNull(parsed.vatAmountDetected, true);
  const grandTotalDetected = safeNumOrNull(parsed.grandTotalDetected, true);
  const overallDiscount = safeNumOrNull(parsed.overallDiscount, true);
  const shippingFreight = safeNumOrNull(parsed.shippingFreight, true);

  // Math validation & discrepancy warnings
  const mathWarnings: string[] = [];
  if (safeItems.length === 0) {
    mathWarnings.push('No readable line items were detected on the uploaded bill.');
  }
  const hasUnclearRows = safeItems.some((it) => it.quantity === null || it.unitCost === null);
  if (hasUnclearRows) {
    mathWarnings.push('One or more items had unclear quantity or unit cost and were left blank.');
  }

  let summedPrintedLines = 0;
  let allLinesHaveTotal = safeItems.length > 0;
  for (const it of safeItems) {
    if (typeof it.lineTotal === 'number') {
      summedPrintedLines += it.lineTotal;
    } else {
      allLinesHaveTotal = false;
    }
    if (
      typeof it.quantity === 'number' &&
      typeof it.unitCost === 'number' &&
      typeof it.lineTotal === 'number'
    ) {
      const disc = typeof it.lineDiscount === 'number' ? it.lineDiscount : 0;
      const expectedExcl = Math.max(0, it.quantity * it.unitCost - disc);
      const rate = typeof it.lineVatRate === 'number' ? it.lineVatRate : vatRateDetected ?? 0;
      const expectedIncl = expectedExcl * (1 + rate / 100);
      if (
        Math.abs(expectedExcl - it.lineTotal) > 0.05 &&
        Math.abs(expectedIncl - it.lineTotal) > 0.05
      ) {
        mathWarnings.push(
          `Line amount check for "${it.productName}": printed ${it.lineTotal.toFixed(3)} vs qty×cost ${expectedExcl.toFixed(3)}.`
        );
      }
    }
  }

  if (
    allLinesHaveTotal &&
    typeof grandTotalDetected === 'number' &&
    grandTotalDetected > 0 &&
    typeof subtotalDetected === 'number'
  ) {
    const expectedGrand = Math.max(
      0,
      subtotalDetected - (overallDiscount || 0) + (vatAmountDetected || 0) + (shippingFreight || 0)
    );
    if (Math.abs(expectedGrand - grandTotalDetected) > 0.15 && Math.abs(summedPrintedLines - grandTotalDetected) > 0.15) {
      mathWarnings.push(
        `Summary mismatch: printed Grand Total (${grandTotalDetected.toFixed(3)}) differs slightly from subtotal + VAT (${expectedGrand.toFixed(3)}). Please verify before saving.`
      );
    }
  }

  const data: ExtractedBillResponse = {
    supplierName: parsed.supplierName ? String(parsed.supplierName).trim() : null,
    supplierPhone: parsed.supplierPhone ? String(parsed.supplierPhone).trim() : null,
    supplierTrn: parsed.supplierTrn ? String(parsed.supplierTrn).trim() : null,
    billNumber: parsed.billNumber ? String(parsed.billNumber).trim() : null,
    billDate:
      parsed.billDate && /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.billDate).trim())
        ? String(parsed.billDate).trim()
        : null,
    currency: parsed.currency ? String(parsed.currency).trim() : null,
    vatRateDetected,
    isVatInclusive: typeof parsed.isVatInclusive === 'boolean' ? parsed.isVatInclusive : null,
    subtotalDetected,
    vatAmountDetected,
    grandTotalDetected,
    overallDiscount,
    shippingFreight,
    pageCount,
    notes: parsed.notes ? String(parsed.notes).trim() : null,
    items: safeItems,
    modelUsed: modelSlot.modelId,
    modelDisplayName: modelSlot.displayName,
    fallbackUsed,
    attempts,
    mathWarnings,
    tokenUsage: usageMetadata
      ? {
          promptTokens: usageMetadata.promptTokenCount ?? null,
          outputTokens: usageMetadata.candidatesTokenCount ?? null,
          totalTokens: usageMetadata.totalTokenCount ?? null,
        }
      : undefined,
  };

  return { ok: true, data };
}

function buildConfigForModel(modelId: AiExtractionModelId | string, allowThinkingConfig = true): Record<string, any> {
  const cfg: Record<string, any> = {
    responseMimeType: 'application/json',
    responseSchema: BILL_EXTRACTION_SCHEMA,
  };
  // Do not pass temperature to gemini-4-hydrogen / gemini-4-neon / gemini-4-argon / gemini-4-carbon
  if (!String(modelId).startsWith('gemini-4-')) {
    cfg.temperature = 0;
  }
  // Use LOW thinking level on reasoning-heavy models where default HIGH adds excessive latency;
  // keep gemini-3.1-flash-lite at native default so multi-page structured JSON completes cleanly.
  if (
    allowThinkingConfig &&
    (modelId === 'gemini-4-hydrogen' || modelId === 'gemini-3.8-flash')
  ) {
    cfg.thinkingConfig = {
      thinkingLevel: ThinkingLevel.LOW,
    };
  }
  return cfg;
}

export function resolveOrderedModelsFromPreferences(preferences?: {
  orderedModelIds?: string[];
  excludeModelIds?: string[];
  autoFallbackEnabled?: boolean;
}): AiExtractionModelSlot[] {
  const defaults = createDefaultAiExtractionSettings();
  const byId = new Map(defaults.slots.map((s) => [s.modelId, s]));
  const excluded = new Set((preferences?.excludeModelIds || []).map((id) => String(id).trim()));

  if (Array.isArray(preferences?.orderedModelIds) && preferences.orderedModelIds.length > 0) {
    const resolved: AiExtractionModelSlot[] = [];
    const seen = new Set<string>();
    for (const rawId of preferences.orderedModelIds) {
      const id = String(rawId || '').trim() as AiExtractionModelId;
      if (!ALLOWED_AI_MODEL_IDS.has(id) || seen.has(id) || excluded.has(id)) continue;
      seen.add(id);
      const slot = byId.get(id);
      if (slot) resolved.push({ ...slot, priority: resolved.length + 1, isPrimary: resolved.length === 0 });
    }
    if (preferences.autoFallbackEnabled === false && resolved.length > 1) {
      return [resolved[0]];
    }
    return resolved;
  }

  return getOrderedActiveModels(defaults, Array.from(excluded));
}

export async function extractSupplierBillWithFallback(
  params: ExtractBillServiceParams
): Promise<ExtractBillServiceResult> {
  const {
    inlineParts,
    orderedModels,
    apiKey = (process.env.GEMINI_API_KEY || '').trim(),
    generateContentFn,
    timeoutMsPerModel,
  } = params;

  const resolvedTimeoutMs =
    typeof timeoutMsPerModel === 'number' && timeoutMsPerModel > 0
      ? timeoutMsPerModel
      : orderedModels.length === 1
      ? 45000
      : 35000;

  if (!inlineParts || inlineParts.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'No bill file data was received. Please select a PDF, PNG, or JPG file.',
      errorCategory: 'bad_request',
      attempts: [],
    };
  }

  if (!generateContentFn && !apiKey) {
    return {
      ok: false,
      status: 503,
      error:
        'Bill extraction AI is unavailable because GEMINI_API_KEY is not configured on the server. Use Attach File Only (Manual Entry).',
      errorCategory: 'invalid_api_key',
      attempts: [],
    };
  }

  if (!orderedModels || orderedModels.length === 0) {
    return {
      ok: false,
      status: 400,
      error:
        'No Gemini AI models are currently enabled or remaining for bill extraction. Enable a model in AI Model Settings or use Attach File Only (Manual Entry).',
      errorCategory: 'unsupported_model',
      attempts: [],
    };
  }

  // Deduplicate simultaneous identical extraction requests (hash of files + model list)
  const dedupHash = !generateContentFn
    ? crypto
        .createHash('sha256')
        .update(orderedModels.map((m) => m.modelId).join(','))
        .update('|')
        .update(inlineParts.map((p) => `${p.inlineData.mimeType}:${p.inlineData.data.slice(0, 256)}:${p.inlineData.data.length}`).join(';'))
        .digest('hex')
    : '';

  if (dedupHash && inFlightExtractions.has(dedupHash)) {
    return inFlightExtractions.get(dedupHash)!;
  }

  const executeSequential = async (): Promise<ExtractBillServiceResult> => {
    const effectiveTimeout = Math.max(10000, resolvedTimeoutMs);
    const ai = generateContentFn
      ? null
      : new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: { 'User-Agent': 'aistudio-build' },
            timeout: effectiveTimeout,
          },
        });

    const invokeModel: GenerateContentFn =
      generateContentFn ||
      (async ({ model, contents, config }) => {
        const resp = await ai!.models.generateContent({
          model,
          contents,
          config: {
            ...config,
            abortSignal: AbortSignal.timeout(effectiveTimeout),
          },
        });
        return {
          text: resp.text,
          usageMetadata: resp.usageMetadata as any,
        };
      });

    const attempts: AiExtractionAttemptRecord[] = [];
    let lastErrorCategory: ClassifiedErrorCategory = 'unknown';

    for (let idx = 0; idx < orderedModels.length; idx++) {
      const slot = orderedModels[idx];
      const fallbackUsed = idx > 0;
      const attemptStart = Date.now();
      let allowThinking = true;

      // Retry at most once ONLY for single-model transient 503/504 OR if a model rejects thinkingConfig
      const maxAttemptsForThisModel = orderedModels.length === 1 ? 2 : 1;

      for (let subTry = 0; subTry < 2; subTry++) {
        try {
          const response = await invokeModel({
            model: slot.modelId,
            contents: [...inlineParts, { text: BILL_EXTRACTION_PROMPT }],
            config: buildConfigForModel(slot.modelId, allowThinking),
          });

          const parsed = parseAndValidateBillJson(
            response.text || '',
            inlineParts.length,
            slot,
            fallbackUsed,
            [
              ...attempts,
              {
                modelId: slot.modelId,
                displayName: slot.displayName,
                slotId: slot.slotId,
                status: 'success',
                durationMs: Date.now() - attemptStart,
              },
            ],
            response.usageMetadata
          );

          if (parsed.ok && 'data' in parsed) {
            return { ok: true, status: 200, data: parsed.data };
          }

          attempts.push({
            modelId: slot.modelId,
            displayName: slot.displayName,
            slotId: slot.slotId,
            status: 'failed',
            durationMs: Date.now() - attemptStart,
            errorCategory: 'empty_or_unreadable',
            errorCode: 'EMPTY_OR_INVALID_JSON',
            errorStatus: 502,
            errorMessage: 'reason' in parsed ? parsed.reason : 'Model returned invalid response.',
          });
          lastErrorCategory = 'empty_or_unreadable';
          break; // advance to next backup model
        } catch (err: any) {
          const classified = classifyGeminiError(err);

          // If thinkingConfig isn't accepted by this model, retry immediately once without thinkingConfig
          if (classified.isThinkingParamError && allowThinking && subTry === 0) {
            allowThinking = false;
            continue;
          }

          // Transient single-model retry with short backoff (never exceeds 1 extra attempt)
          if (
            subTry + 1 < maxAttemptsForThisModel &&
            classified.retryableSameModel &&
            !classified.fatalForRun
          ) {
            await sleep(500);
            continue;
          }

          attempts.push({
            modelId: slot.modelId,
            displayName: slot.displayName,
            slotId: slot.slotId,
            status: 'failed',
            durationMs: Date.now() - attemptStart,
            errorCategory: classified.category,
            errorCode: classified.errorCode,
            errorStatus: classified.httpStatus,
            errorMessage: classified.userMessage,
          });
          lastErrorCategory = classified.category;

          if (classified.fatalForRun) {
            return {
              ok: false,
              status: classified.httpStatus,
              error: classified.userMessage,
              errorCategory: classified.category,
              attempts,
            };
          }

          break; // Sequential move to next backup model
        }
      }
    }

    const summaryReasons = attempts
      .map((a) => `${a.displayName}: ${a.errorMessage || a.errorCode || 'failed'}`)
      .join(' | ');

    const allQuota = attempts.length > 0 && attempts.every((a) => a.errorCategory === 'quota_exceeded');
    const allRateLimited =
      attempts.length > 0 &&
      attempts.every((a) => a.errorCategory === 'rate_limited' || a.errorCategory === 'timeout');
    const allUnsupported =
      attempts.length > 0 && attempts.every((a) => a.errorCategory === 'unsupported_model');

    let friendlyHeadline = 'All configured Gemini AI models failed to read this bill automatically.';
    let finalHttpStatus = 502;

    if (allQuota) {
      friendlyHeadline =
        'All configured Gemini models reached their API quota limit. Wait briefly, check API quota, or use Attach File Only (Manual Entry).';
      finalHttpStatus = 429;
    } else if (allRateLimited) {
      friendlyHeadline =
        'All configured Gemini models are currently busy or timed out due to temporary high demand. Click Retry / Re-Read or use Attach File Only (Manual Entry).';
      finalHttpStatus = 503;
    } else if (allUnsupported) {
      friendlyHeadline =
        'The configured Gemini models are currently unavailable/unsupported on this API key. Review AI Model Settings or use Attach File Only (Manual Entry).';
      finalHttpStatus = 404;
    } else if (attempts.length > 0) {
      friendlyHeadline = `Could not auto-extract bill fields after trying ${attempts.length} Gemini model(s). Click Retry with Backup Model or use Attach File Only (Manual Entry).`;
    }

    return {
      ok: false,
      status: finalHttpStatus,
      error: `${friendlyHeadline} Details: ${summaryReasons}`,
      errorCategory: lastErrorCategory,
      attempts,
    };
  };

  const promise = executeSequential();
  if (dedupHash) {
    inFlightExtractions.set(dedupHash, promise);
    promise.finally(() => {
      inFlightExtractions.delete(dedupHash);
    });
  }
  return promise;
}

export interface LiveModelCheckResult {
  modelId: AiExtractionModelId;
  displayName: string;
  listedInCatalog: boolean;
  availabilityStatus: AiModelAvailabilityStatus;
  latencyMs: number | null;
  checkedAt: string;
  errorStatus: number | null;
  errorCode: string | null;
  errorMessage: string | null;
}

export async function checkAllConfiguredModelsAvailability(params: {
  apiKey?: string;
  runLiveProbe?: boolean;
}): Promise<{
  apiKeyConfigured: boolean;
  checkedAt: string;
  catalogModelIds: string[];
  results: LiveModelCheckResult[];
}> {
  const apiKey = (params.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
  const checkedAt = new Date().toISOString();
  const defaults = createDefaultAiExtractionSettings();

  if (!apiKey) {
    return {
      apiKeyConfigured: false,
      checkedAt,
      catalogModelIds: [],
      results: defaults.slots.map((s) => ({
        modelId: s.modelId,
        displayName: s.displayName,
        listedInCatalog: false,
        availabilityStatus: 'unavailable',
        latencyMs: null,
        checkedAt,
        errorStatus: 503,
        errorCode: 'MISSING_API_KEY',
        errorMessage: 'GEMINI_API_KEY is not configured on the server.',
      })),
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 15000,
    },
  });

  const listedIds = new Set<string>();
  try {
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    for await (const m of pager) {
      const cleanName = String(m.name || '').replace(/^models\//, '');
      if (cleanName) listedIds.add(cleanName);
    }
  } catch (err: any) {
    const classified = classifyGeminiError(err);
    return {
      apiKeyConfigured: classified.category !== 'invalid_api_key',
      checkedAt,
      catalogModelIds: [],
      results: defaults.slots.map((s) => ({
        modelId: s.modelId,
        displayName: s.displayName,
        listedInCatalog: false,
        availabilityStatus: 'unavailable',
        latencyMs: null,
        checkedAt,
        errorStatus: classified.httpStatus,
        errorCode: classified.errorCode,
        errorMessage: classified.userMessage,
      })),
    };
  }

  const results: LiveModelCheckResult[] = await Promise.all(
    defaults.slots.map(async (slot): Promise<LiveModelCheckResult> => {
      const inCatalog = listedIds.has(slot.modelId);
      if (!inCatalog) {
        return {
          modelId: slot.modelId,
          displayName: slot.displayName,
          listedInCatalog: false,
          availabilityStatus: 'unavailable',
          latencyMs: null,
          checkedAt,
          errorStatus: 404,
          errorCode: 'NOT_IN_CATALOG',
          errorMessage: `Model "${slot.modelId}" was not found in the active Gemini API catalog.`,
        };
      }

      if (!params.runLiveProbe) {
        return {
          modelId: slot.modelId,
          displayName: slot.displayName,
          listedInCatalog: true,
          availabilityStatus: 'available',
          latencyMs: null,
          checkedAt,
          errorStatus: null,
          errorCode: null,
          errorMessage: null,
        };
      }

      const t0 = Date.now();
      try {
        const probeCfg: Record<string, any> = {
          responseMimeType: 'application/json',
          abortSignal: AbortSignal.timeout(12000),
        };
        if (slot.modelId === 'gemini-4-hydrogen' || slot.modelId === 'gemini-3.8-flash') {
          probeCfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }
        await ai.models.generateContent({
          model: slot.modelId,
          contents: [{ text: 'Return JSON {"ok":true}' }],
          config: probeCfg,
        });
        return {
          modelId: slot.modelId,
          displayName: slot.displayName,
          listedInCatalog: true,
          availabilityStatus: 'available',
          latencyMs: Date.now() - t0,
          checkedAt,
          errorStatus: null,
          errorCode: null,
          errorMessage: null,
        };
      } catch (err: any) {
        const classified = classifyGeminiError(err);
        let status: AiModelAvailabilityStatus = 'unavailable';
        if (classified.category === 'quota_exceeded') status = 'quota_exhausted';
        else if (classified.category === 'rate_limited' || classified.category === 'timeout')
          status = 'rate_limited';
        else if (classified.category === 'unsupported_model') status = 'unavailable';

        return {
          modelId: slot.modelId,
          displayName: slot.displayName,
          listedInCatalog: true,
          availabilityStatus: status,
          latencyMs: Date.now() - t0,
          checkedAt,
          errorStatus: classified.httpStatus,
          errorCode: classified.errorCode,
          errorMessage: classified.userMessage,
        };
      }
    })
  );

  return {
    apiKeyConfigured: true,
    checkedAt,
    catalogModelIds: Array.from(listedIds).filter((id) => id.includes('gemini')),
    results,
  };
}
