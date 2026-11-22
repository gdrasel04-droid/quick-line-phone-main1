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
  warranty: string | null;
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
  overallDiscount: number | null;
  shippingFreight: number | null;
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
          warranty: { type: Type.STRING, nullable: true },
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
  'You are an invoice and supplier purchase-bill OCR parser for a retail POS & electronics shop.',
  'Extract ONLY information that is explicitly and legibly present in the attached supplier bill (PDF or image).',
  'STRICT ACCURACY RULES:',
  '1. NEVER guess, hallucinate, or estimate missing numbers. If unitCost, quantity, billNumber, billDate, barcodeOrSku, or VAT rate is unreadable, cut off, or absent, set that field to null.',
  '2. For billDate, normalize to YYYY-MM-DD only when the full day, month, and year are legible; otherwise return null.',
  '3. unitCost must be the supplier purchase price per unit shown on the bill (do NOT invent retail/selling prices).',
  '4. If a line item has a visible VAT rate (for example 10 or 0) set lineVatRate to that number; if VAT rate is ambiguous, return null.',
  '5. Indicate confidence as "high", "medium", or "low" for every item row, and provide uncertaintyReason if any value is blurry or incomplete.',
  '6. Return JSON strictly matching the requested schema.',
].join('\n');

export function createApp() {
  const app = express();

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'quick-bill-api' });
  });

  app.post('/api/quick-purchase/extract-bill', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const rawData = typeof body.fileData === 'string' ? body.fileData : '';
      const requestedMime = normalizeMimeType(typeof body.mimeType === 'string' ? body.mimeType : '');
      const { base64, detectedMime } = stripDataUrlPrefix(rawData);
      const mimeType = requestedMime || detectedMime || '';

      if (!base64 || base64.length < 16) {
        return res.status(400).json({
          error: 'No bill file data was received. Please select a PDF, PNG, or JPG file.',
        });
      }

      if (!ALLOWED_BILL_MIME_TYPES.has(mimeType)) {
        return res.status(400).json({
          error: 'Unsupported bill file format. Allowed formats: PDF, PNG, JPG/JPEG, WebP.',
        });
      }

      // Limit decoded file size to ~15MB (20M base64 chars)
      if (base64.length > 20 * 1024 * 1024) {
        return res.status(413).json({
          error: 'Uploaded bill file is too large. Please upload a file under 15 MB.',
        });
      }

      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return res.status(503).json({
          error:
            'Bill extraction AI is unavailable because GEMINI_API_KEY is not configured on the server. You can continue using Manual Purchase or attach the file directly.',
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
          {
            inlineData: {
              mimeType,
              data: base64,
            },
          },
          BILL_EXTRACTION_PROMPT,
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: BILL_EXTRACTION_SCHEMA,
          temperature: 0.1,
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

      const safeItems: ExtractedBillItemPayload[] = Array.isArray(parsed.items)
        ? parsed.items
            .filter((it) => it && typeof it.productName === 'string' && it.productName.trim().length > 0)
            .map((it) => ({
              productName: it.productName.trim(),
              barcodeOrSku: it.barcodeOrSku ? String(it.barcodeOrSku).trim() : null,
              quantity: typeof it.quantity === 'number' && !isNaN(it.quantity) && it.quantity > 0 ? it.quantity : null,
              unit: it.unit ? String(it.unit).trim() : null,
              unitCost: typeof it.unitCost === 'number' && !isNaN(it.unitCost) && it.unitCost >= 0 ? it.unitCost : null,
              lineDiscount:
                typeof it.lineDiscount === 'number' && !isNaN(it.lineDiscount) && it.lineDiscount >= 0
                  ? it.lineDiscount
                  : null,
              lineVatRate:
                typeof it.lineVatRate === 'number' && !isNaN(it.lineVatRate) && it.lineVatRate >= 0
                  ? it.lineVatRate
                  : null,
              lineTotal:
                typeof it.lineTotal === 'number' && !isNaN(it.lineTotal) && it.lineTotal >= 0 ? it.lineTotal : null,
              warranty: it.warranty ? String(it.warranty).trim() : null,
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
        vatRateDetected:
          typeof parsed.vatRateDetected === 'number' && !isNaN(parsed.vatRateDetected)
            ? parsed.vatRateDetected
            : null,
        isVatInclusive: typeof parsed.isVatInclusive === 'boolean' ? parsed.isVatInclusive : null,
        overallDiscount:
          typeof parsed.overallDiscount === 'number' && !isNaN(parsed.overallDiscount) && parsed.overallDiscount >= 0
            ? parsed.overallDiscount
            : null,
        shippingFreight:
          typeof parsed.shippingFreight === 'number' && !isNaN(parsed.shippingFreight) && parsed.shippingFreight >= 0
            ? parsed.shippingFreight
            : null,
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
