import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_BILL_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function normalizeMimeType(rawMime: string): string {
  const clean = String(rawMime || '').trim().toLowerCase();
  if (clean === 'image/jpg') return 'image/jpeg';
  return clean;
}

function stripDataUrlPrefix(rawData: string): { base64: string; detectedMime?: string } {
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
}

const BILL_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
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
  required: ['items'],
};

const BILL_EXTRACTION_PROMPT = [
  'You are a high-precision supplier invoice / purchase bill OCR parser for a retail POS and electronics inventory system.',
  'Analyze ALL attached pages and images from page 1 through the final page completely and combine every line item in order.',
  'Extract ONLY values that are explicitly printed and clearly legible on the supplier bill.',
  'STRICT ACCURACY RULES:',
  '1. NEVER guess, estimate, or hallucinate unclear text, numbers, quantities, or prices. If any quantity, unitCost, lineTotal, billNumber, billDate, barcodeOrSku, or VAT rate is blurry, cut off, missing, or ambiguous, return null for that field.',
  '2. NEVER output retail/selling prices or warranty terms (do NOT invent or copy them).',
  '3. unitCost MUST be the unit supplier cost price shown on the bill for that item.',
  '4. lineTotal MUST be the exact line amount printed on that item row (not guessed).',
  '5. If quantity is unreadable or ambiguous, return null (do NOT default to 1), set confidence to "low", and explain why in uncertaintyReason.',
  '6. If unitCost is unreadable or ambiguous, return null (do NOT default to 0), set confidence to "low", and explain why in uncertaintyReason.',
  '7. Normalize billDate to YYYY-MM-DD ONLY if full day, month, and year are clearly legible; otherwise return null.',
  '8. For multi-page documents or multiple attached page photos, set pageNumber (1-based) on each item row and extract items from every page.',
  '9. Extract subtotalDetected, vatAmountDetected, and grandTotalDetected from the bill summary when printed.',
  '10. Return valid JSON strictly matching the response schema.',
].join('\n');

export function createApp() {
  const app = express();

  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'quick-bill-api' });
  });

  app.post('/api/quick-purchase/extract-bill', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const incomingFiles: Array<{ fileData: string; mimeType?: string; fileName?: string }> =
        Array.isArray(body.files) && body.files.length > 0
          ? body.files
          : typeof body.fileData === 'string' && body.fileData.trim().length > 0
          ? [{ fileData: body.fileData, mimeType: body.mimeType, fileName: body.fileName }]
          : [];

      if (incomingFiles.length === 0) {
        return res.status(400).json({
          error: 'No bill file data was received. Please select a PDF, PNG, or JPG file.',
        });
      }

      if (incomingFiles.length > 10) {
        return res.status(400).json({
          error: 'Too many files in one upload. Please upload up to 10 pages/files at a time.',
        });
      }

      const inlineParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
      let totalBase64Chars = 0;

      for (const f of incomingFiles) {
        const rawData = typeof f?.fileData === 'string' ? f.fileData : '';
        const requestedMime = normalizeMimeType(typeof f?.mimeType === 'string' ? f.mimeType : '');
        const { base64, detectedMime } = stripDataUrlPrefix(rawData);
        const mimeType = requestedMime || detectedMime || '';

        if (!base64 || base64.length < 16) {
          return res.status(400).json({
            error: `Empty or invalid file data${f?.fileName ? ` for "${f.fileName}"` : ''}. Please select a valid PDF, PNG, or JPG file.`,
          });
        }

        if (!ALLOWED_BILL_MIME_TYPES.has(mimeType)) {
          return res.status(400).json({
            error: 'Unsupported bill file format. Allowed formats: PDF, PNG, JPG/JPEG, WebP.',
          });
        }

        totalBase64Chars += base64.length;
        inlineParts.push({
          inlineData: {
            mimeType,
            data: base64,
          },
        });
      }

      // Limit aggregate payload size (~22 MB binary / 30M base64 chars)
      if (totalBase64Chars > 30 * 1024 * 1024) {
        return res.status(413).json({
          error: 'Uploaded bill file(s) are too large. Please keep total size under 20 MB.',
        });
      }

      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(503).json({
          error:
            'Bill extraction AI is unavailable because GEMINI_API_KEY is not configured on the server. Check Settings > Secrets or continue with Manual Purchase.',
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          ...inlineParts,
          { text: BILL_EXTRACTION_PROMPT },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: BILL_EXTRACTION_SCHEMA,
        },
      });

      const rawText = (response.text || '').trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'The document parser returned an empty response. Please review and enter items manually.',
        });
      }

      let parsed: ExtractedBillResponse;
      try {
        parsed = JSON.parse(rawText) as ExtractedBillResponse;
      } catch {
        return res.status(502).json({
          error: 'Could not parse structured bill data from this document. Please check file clarity or enter items manually.',
        });
      }

      const safeNumOrNull = (val: unknown, allowZero: boolean = true): number | null => {
        if (typeof val !== 'number' || isNaN(val) || !isFinite(val)) return null;
        if (allowZero ? val < 0 : val <= 0) return null;
        return val;
      };

      const safeItems: ExtractedBillItemPayload[] = Array.isArray(parsed.items)
        ? parsed.items
            .filter((it) => it && typeof it.productName === 'string' && it.productName.trim().length > 0)
            .map((it) => ({
              productName: it.productName.trim(),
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
            }))
        : [];

      const result: ExtractedBillResponse = {
        supplierName: parsed.supplierName ? String(parsed.supplierName).trim() : null,
        supplierPhone: parsed.supplierPhone ? String(parsed.supplierPhone).trim() : null,
        supplierTrn: parsed.supplierTrn ? String(parsed.supplierTrn).trim() : null,
        billNumber: parsed.billNumber ? String(parsed.billNumber).trim() : null,
        billDate:
          parsed.billDate && /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.billDate).trim())
            ? String(parsed.billDate).trim()
            : null,
        currency: parsed.currency ? String(parsed.currency).trim() : null,
        vatRateDetected: safeNumOrNull(parsed.vatRateDetected, true),
        isVatInclusive: typeof parsed.isVatInclusive === 'boolean' ? parsed.isVatInclusive : null,
        subtotalDetected: safeNumOrNull(parsed.subtotalDetected, true),
        vatAmountDetected: safeNumOrNull(parsed.vatAmountDetected, true),
        grandTotalDetected: safeNumOrNull(parsed.grandTotalDetected, true),
        overallDiscount: safeNumOrNull(parsed.overallDiscount, true),
        shippingFreight: safeNumOrNull(parsed.shippingFreight, true),
        pageCount: inlineParts.length,
        notes: parsed.notes ? String(parsed.notes).trim() : null,
        items: safeItems,
      };

      return res.json(result);
    } catch (err: any) {
      console.error('[QuickPurchase] Bill extraction error:', err?.message || err);
      return res.status(500).json({
        error: err?.message || 'Unexpected error while extracting supplier bill details.',
      });
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[QuickBill Server] Listening on http://0.0.0.0:${port}`);
  });
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isEntryPoint) {
  startServer().catch((err) => {
    console.error('[QuickBill Server] Failed to start:', err);
    process.exit(1);
  });
}
