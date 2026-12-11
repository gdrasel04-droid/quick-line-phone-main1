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
import { runAskQuickBillAssistant } from './server/askQuickBillService.ts';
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

  app.get('/api/desktop/latest', async (req: Request, res: Response) => {
    const rawRepo = String(
      req.query?.repo ||
        process.env.GITHUB_RELEASE_REPO ||
        process.env.VITE_GITHUB_REPO ||
        'gdrasel04-droid/quick-line-phone-main1'
    )
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');
    const parts = rawRepo.split('/').filter(Boolean);
    const repo = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : '';

    if (!repo) {
      return res.status(400).json({ ok: false, error: 'GitHub repository is not configured.' });
    }

    const pickSetup = (
      assets: Array<{ name?: string; browser_download_url?: string; url?: string }>
    ) =>
      assets.find((a) => /^QUICK-BILL-Setup-.*\.exe$/i.test(String(a?.name || ''))) ||
      assets.find((a) => /setup.*\.exe$/i.test(String(a?.name || ''))) ||
      assets.find((a) => /\.exe$/i.test(String(a?.name || '')) && !/portable/i.test(String(a?.name || ''))) ||
      assets.find((a) => /\.exe$/i.test(String(a?.name || '')));

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'QuickBill-Release-Resolver/1.0',
    };
    const token = String(process.env.GITHUB_TOKEN || '').trim();
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const apiResp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers });
      if (apiResp.ok) {
        const data: any = await apiResp.json();
        const tag = String(data?.tag_name || '').replace(/^v/i, '');
        const assets: any[] = Array.isArray(data?.assets) ? data.assets : [];
        const setup = pickSetup(assets);
        const portable = assets.find((a) => /portable.*\.exe$/i.test(String(a?.name || '')));
        let downloadUrl = String(setup?.browser_download_url || '');
        if (token && setup?.url) {
          try {
            const signedResp = await fetch(String(setup.url), {
              redirect: 'manual',
              headers: {
                Accept: 'application/octet-stream',
                Authorization: `Bearer ${token}`,
                'User-Agent': 'QuickBill-Release-Resolver/1.0',
              },
            });
            const loc = signedResp.headers.get('location');
            if (loc) downloadUrl = loc;
          } catch {}
        }
        if (downloadUrl) {
          return res.json({
            ok: true,
            version: tag || '1.0.0',
            fileName: setup?.name || `QUICK-BILL-Setup-${tag || '1.0.0'}.exe`,
            downloadUrl,
            portableDownloadUrl: portable?.browser_download_url || '',
            releasePageUrl: data?.html_url || `https://github.com/${repo}/releases/latest`,
            isDirectAsset: true,
          });
        }
      }

      // Fallback: GitHub HTML redirect + expanded_assets (no API rate limit)
      const latestResp = await fetch(`https://github.com/${repo}/releases/latest`, {
        redirect: 'follow',
        headers: { 'User-Agent': 'QuickBill-Release-Resolver/1.0' },
      });
      if (latestResp.ok) {
        const finalUrl = latestResp.url || `https://github.com/${repo}/releases/latest`;
        const tagMatch = finalUrl.match(/\/releases\/tag\/([^/?#]+)/i);
        const tagName = tagMatch ? decodeURIComponent(tagMatch[1]) : '';
        if (tagName) {
          const expResp = await fetch(
            `https://github.com/${repo}/releases/expanded_assets/${encodeURIComponent(tagName)}`,
            { headers: { 'User-Agent': 'QuickBill-Release-Resolver/1.0' } }
          );
          if (expResp.ok) {
            const html = await expResp.text();
            const hrefMatches = Array.from(
              html.matchAll(/href="(\/[^"]+\/releases\/download\/[^"]+\.exe)"/gi)
            );
            const assets = hrefMatches.map((m) => ({
              name: decodeURIComponent(m[1].split('/').pop() || ''),
              browser_download_url: `https://github.com${m[1]}`,
            }));
            const setup = pickSetup(assets);
            const portable = assets.find((a) => /portable.*\.exe$/i.test(a.name));
            if (setup?.browser_download_url) {
              return res.json({
                ok: true,
                version: tagName.replace(/^v/i, ''),
                fileName: setup.name,
                downloadUrl: setup.browser_download_url,
                portableDownloadUrl: portable?.browser_download_url || '',
                releasePageUrl: finalUrl,
                isDirectAsset: true,
              });
            }
          }
        }
      }

      return res.status(404).json({
        ok: false,
        error: 'No published public GitHub Release (.exe) found yet, or the repository is private.',
        releasePageUrl: `https://github.com/${repo}/releases/latest`,
        isDirectAsset: false,
      });
    } catch (err: any) {
      return res.status(502).json({
        ok: false,
        error: err?.message || 'Failed to resolve GitHub Release asset.',
        releasePageUrl: `https://github.com/${repo}/releases/latest`,
        isDirectAsset: false,
      });
    }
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

  app.post('/api/ask-quick-bill', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const history = Array.isArray(body.history) ? body.history : [];
      const snapshot = body.snapshot;

      if (!message) {
        return res.status(400).json({ error: 'Please enter a message for Ask Quick Bill.' });
      }
      if (message.length > 2000) {
        return res.status(400).json({ error: 'Question is too long. Please keep under 2000 characters.' });
      }
      if (!snapshot || typeof snapshot !== 'object' || !snapshot.shopMeta) {
        return res.status(400).json({ error: 'Missing active shop snapshot.' });
      }

      const result = await runAskQuickBillAssistant({
        message,
        history,
        snapshot,
      });

      if ('error' in result) {
        return res.status(result.status).json({ error: result.error });
      }

      return res.json({
        ok: true,
        answerText: result.answerText,
        actions: result.actions,
        usedTools: result.usedTools,
        refusedForSecurity: Boolean(result.refusedForSecurity),
      });
    } catch (err: any) {
      console.error('[AskQuickBill] API error:', err?.message || err);
      return res.status(500).json({
        error: err?.message || 'Unexpected error while running Ask Quick Bill assistant.',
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
    // Ensure Vite middleware mode never starts a side-channel HMR WebSocket server (:24678)
    // which is unreachable behind Cloud Run / AI Studio preview proxies.
    process.env.DISABLE_HMR = 'true';

    const devCleanupSw = `
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('fetch', (event) => {
  event.respondWith(fetch(event.request));
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      await self.clients.claim();
    } catch {}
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
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.send(devCleanupSw);
    });

    // Prevent stale cached HTML in AI Studio preview and never serve index.html for missing hashed bundle assets
    app.use((req: Request, res: Response, next) => {
      const reqPath = (req.path || '').toLowerCase();
      if (
        reqPath.startsWith('/assets/') &&
        !reqPath.startsWith('/assets/aistudio/') &&
        /\.(js|mjs|css|map)$/i.test(reqPath)
      ) {
        res.status(404).type('text/plain').send('Not found in dev mode');
        return;
      }
      if (reqPath === '/' || reqPath === '/index.html') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.setHeader('Clear-Site-Data', '"cache"');
      }
      next();
    });

    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.send(`
const sheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
const cspNonce = typeof document !== 'undefined' ? document.querySelector('meta[property=csp-nonce]')?.nonce : undefined;
let lastInsertedStyle;
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (cspNonce) style.setAttribute('nonce', cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
    acceptDeps: noop,
    decline: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null, allowedHosts: true },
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
