import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ALLOWED_BILL_MIME_TYPES,
  checkAllConfiguredModelsAvailability,
  extractSupplierBillWithFallback,
  normalizeMimeType,
  resolveOrderedModelsFromPreferences,
  stripDataUrlPrefix,
  type InlineBillPart,
} from './server/billExtractionService.ts';
import { createDefaultAiExtractionSettings } from './src/utils/aiExtractionModels.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'quick-bill-api',
      geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    });
  });

  app.get('/api/quick-purchase/models', async (_req: Request, res: Response) => {
    try {
      const defaults = createDefaultAiExtractionSettings();
      const check = await checkAllConfiguredModelsAvailability({ runLiveProbe: false });
      return res.json({
        ok: true,
        apiKeyConfigured: check.apiKeyConfigured,
        checkedAt: check.checkedAt,
        defaultSlots: defaults.slots,
        liveStatus: check.results,
      });
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        error: err?.message || 'Failed to retrieve model configuration.',
      });
    }
  });

  app.post('/api/quick-purchase/models/check', async (req: Request, res: Response) => {
    try {
      const runLiveProbe = req.body?.runLiveProbe !== false;
      const check = await checkAllConfiguredModelsAvailability({ runLiveProbe });
      return res.json({
        ok: true,
        ...check,
      });
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        error: err?.message || 'Failed to check Gemini model availability.',
      });
    }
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
          errorCategory: 'bad_request',
        });
      }

      if (incomingFiles.length > 10) {
        return res.status(400).json({
          error: 'Too many files in one upload. Please upload up to 10 pages/files at a time.',
          errorCategory: 'bad_request',
        });
      }

      const inlineParts: InlineBillPart[] = [];
      let totalBase64Chars = 0;

      for (const f of incomingFiles) {
        const rawData = typeof f?.fileData === 'string' ? f.fileData : '';
        const requestedMime = normalizeMimeType(typeof f?.mimeType === 'string' ? f.mimeType : '');
        const { base64, detectedMime } = stripDataUrlPrefix(rawData);
        const mimeType = requestedMime || detectedMime || '';

        if (!base64 || base64.length < 16) {
          return res.status(400).json({
            error: `Empty or invalid file data${f?.fileName ? ` for "${f.fileName}"` : ''}. Please select a valid PDF, PNG, or JPG file.`,
            errorCategory: 'bad_request',
          });
        }

        if (!ALLOWED_BILL_MIME_TYPES.has(mimeType)) {
          return res.status(400).json({
            error: 'Unsupported bill file format. Allowed formats: PDF, PNG, JPG/JPEG, WebP.',
            errorCategory: 'bad_request',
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
          errorCategory: 'bad_request',
        });
      }

      const orderedModels = resolveOrderedModelsFromPreferences(body.modelPreferences);
      const outcome = await extractSupplierBillWithFallback({
        inlineParts,
        orderedModels,
      });

      if ('error' in outcome) {
        return res.status(outcome.status).json({
          error: outcome.error,
          errorCategory: outcome.errorCategory,
          attempts: outcome.attempts,
        });
      }

      return res.json(outcome.data);
    } catch (err: any) {
      console.error('[QuickPurchase] Bill extraction error:', err?.message || err);
      return res.status(500).json({
        error: err?.message || 'Unexpected error while extracting supplier bill details.',
        errorCategory: 'unknown',
        attempts: [],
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
    const devCleanupSw = `
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {}
    try {
      await self.registration.unregister();
    } catch {}
    try {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((client) => {
        try {
          if (client.url && 'navigate' in client) {
            client.navigate(client.url);
          }
        } catch {}
      });
    } catch {}
  })());
});
`;
    app.get(['/dev-sw.js', '/sw.js'], (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.send(devCleanupSw);
    });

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
