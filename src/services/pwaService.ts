import { registerSW } from 'virtual:pwa-register';
import { isDesktopApp } from './desktopBridgeService';

export type PWARuntimeContext = 'dev_preview' | 'desktop_app' | 'production_web';

export interface PWAAssetChecks {
  indexHtml: boolean;
  manifest: boolean;
  appScripts: boolean;
  styles: boolean;
  icons: boolean;
}

export interface PWAOfflineStatus {
  runtimeContext: PWARuntimeContext;
  supported: boolean;
  registered: boolean;
  controllerActive: boolean;
  offlineCacheReady: boolean;
  verificationStatus: 'verified' | 'incomplete' | 'unverified' | 'unsupported';
  cachedAssetCount: number;
  cacheNames: string[];
  assetChecks: PWAAssetChecks;
  missingAssets: string[];
  updateAvailable: boolean;
  registrationState: 'active' | 'installing' | 'waiting' | 'unregistered' | 'unsupported' | 'error';
  lastCheckedAt: string | null;
  error: string | null;
}

type PWAListener = (status: PWAOfflineStatus) => void;

const APP_SHELL_CACHE_NAME = 'quickbill-app-shell-v5';
const STALE_CACHE_NAMES = [
  'quickbill-app-shell-v1',
  'quickbill-app-shell-v2',
  'quickbill-app-shell-v3',
  'quickbill-app-shell-v4',
  'quickbill-app-assets-v1',
  'quickbill-app-assets-v2',
  'quickbill-app-assets-v3',
  'quickbill-app-assets-v4',
];

const CORE_STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/quick-bill-logo.png',
  '/favicon.ico',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

function isCacheEligibleSameOriginPath(rawUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.origin !== window.location.origin) return false;
    const p = parsed.pathname;
    if (
      p.startsWith('/api/') ||
      p.startsWith('/__/') ||
      p.startsWith('/assets/aistudio/') ||
      p.includes('/@vite/client') ||
      p.includes('/@react-refresh') ||
      p.endsWith('sw.js')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function resolveRuntimeContext(): PWARuntimeContext {
  if (typeof window !== 'undefined') {
    if (isDesktopApp() || window.location?.protocol === 'file:') {
      return 'desktop_app';
    }
  }
  if (import.meta.env.DEV) {
    return 'dev_preview';
  }
  return 'production_web';
}

class PWAService {
  private initialRuntimeContext: PWARuntimeContext = resolveRuntimeContext();

  private status: PWAOfflineStatus = {
    runtimeContext: this.initialRuntimeContext,
    supported:
      this.initialRuntimeContext === 'desktop_app' ||
      (typeof window !== 'undefined' &&
        'serviceWorker' in navigator &&
        'caches' in window),
    registered: this.initialRuntimeContext === 'desktop_app',
    controllerActive:
      this.initialRuntimeContext === 'desktop_app' ||
      (typeof navigator !== 'undefined' &&
        'serviceWorker' in navigator &&
        Boolean(navigator.serviceWorker?.controller)),
    offlineCacheReady: this.initialRuntimeContext === 'desktop_app',
    verificationStatus:
      this.initialRuntimeContext === 'desktop_app'
        ? 'verified'
        : typeof window !== 'undefined' && 'serviceWorker' in navigator && 'caches' in window
        ? 'unverified'
        : 'unsupported',
    cachedAssetCount: 0,
    cacheNames: [],
    assetChecks: {
      indexHtml: this.initialRuntimeContext === 'desktop_app',
      manifest: this.initialRuntimeContext === 'desktop_app',
      appScripts: this.initialRuntimeContext === 'desktop_app',
      styles: this.initialRuntimeContext === 'desktop_app',
      icons: this.initialRuntimeContext === 'desktop_app',
    },
    missingAssets: [],
    updateAvailable: false,
    registrationState:
      this.initialRuntimeContext === 'desktop_app'
        ? 'active'
        : typeof window !== 'undefined' && 'serviceWorker' in navigator
        ? 'unregistered'
        : 'unsupported',
    lastCheckedAt: null,
    error: null,
  };

  private listeners: Set<PWAListener> = new Set();
  private swRegistration: ServiceWorkerRegistration | null = null;
  private updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
  private initialized: boolean = false;
  private warmingPromise: Promise<void> | null = null;

  public subscribe(listener: PWAListener): () => void {
    this.listeners.add(listener);
    listener({ ...this.status });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const snapshot = {
      ...this.status,
      assetChecks: { ...this.status.assetChecks },
      missingAssets: [...this.status.missingAssets],
      cacheNames: [...this.status.cacheNames],
    };
    this.listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {
        // ignore listener error
      }
    });
  }

  public getStatus(): PWAOfflineStatus {
    return {
      ...this.status,
      assetChecks: { ...this.status.assetChecks },
      missingAssets: [...this.status.missingAssets],
      cacheNames: [...this.status.cacheNames],
    };
  }

  public init() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    const runtimeContext = resolveRuntimeContext();

    if (runtimeContext === 'desktop_app') {
      this.status = {
        ...this.status,
        runtimeContext: 'desktop_app',
        supported: true,
        registered: true,
        controllerActive: true,
        offlineCacheReady: true,
        verificationStatus: 'verified',
        cachedAssetCount: 0,
        cacheNames: [],
        assetChecks: {
          indexHtml: true,
          manifest: true,
          appScripts: true,
          styles: true,
          icons: true,
        },
        missingAssets: [],
        registrationState: 'active',
        lastCheckedAt: new Date().toISOString(),
        error: null,
      };
      this.notify();
      return;
    }

    if (runtimeContext === 'dev_preview') {
      void this.cleanupDevServiceWorkers();
      this.status = {
        ...this.status,
        runtimeContext: 'dev_preview',
        supported: true,
        registered: false,
        controllerActive: false,
        offlineCacheReady: false,
        verificationStatus: 'unverified',
        cachedAssetCount: 0,
        cacheNames: [],
        missingAssets: [],
        registrationState: 'unregistered',
        lastCheckedAt: new Date().toISOString(),
        error: null,
      };
      this.notify();
      return;
    }

    if (!('serviceWorker' in navigator) || !('caches' in window)) {
      this.status = {
        ...this.status,
        runtimeContext: 'production_web',
        supported: false,
        verificationStatus: 'unsupported',
        registrationState: 'unsupported',
        lastCheckedAt: new Date().toISOString(),
      };
      this.notify();
      return;
    }

    try {
      void this.cleanupStaleAppCaches();

      this.updateSWFn = registerSW({
        immediate: true,
        onNeedRefresh: () => {
          this.status.updateAvailable = true;
          void this.checkStatus();
        },
        onOfflineReady: () => {
          void this.warmAndVerifyOfflineCache();
        },
        onRegisteredSW: (_swUrl, reg) => {
          if (reg) {
            this.swRegistration = reg;
            void reg.update().catch(() => {});
            const pendingWorker = reg.installing || reg.waiting;
            if (pendingWorker) {
              pendingWorker.addEventListener('statechange', () => {
                if (pendingWorker.state === 'activated') {
                  void this.cleanupStaleAppCaches();
                  void this.warmAndVerifyOfflineCache();
                } else {
                  void this.checkStatus();
                }
              });
            }
          }
          void this.cleanupStaleAppCaches();
          void this.warmAndVerifyOfflineCache();
        },
        onRegisterError: (err) => {
          this.status.error = err instanceof Error ? err.message : String(err || 'SW registration error');
          this.status.registrationState = 'error';
          this.status.verificationStatus = 'incomplete';
          this.status.lastCheckedAt = new Date().toISOString();
          this.notify();
        },
      });

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        void this.cleanupStaleAppCaches();
        void this.warmAndVerifyOfflineCache();
      });

      // Wait briefly for initial SW registration/activation then warm & verify offline cache
      setTimeout(() => {
        if (navigator.onLine) {
          void this.warmAndVerifyOfflineCache();
        } else {
          void this.checkStatus();
        }
      }, 1200);
    } catch (err: any) {
      this.status.error = err?.message || 'Service Worker initialization failed.';
      this.status.registrationState = 'error';
      this.status.verificationStatus = 'incomplete';
      this.status.lastCheckedAt = new Date().toISOString();
      this.notify();
    }
  }

  private async cleanupDevServiceWorkers(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter(
              (name) =>
                name.startsWith('quickbill-app-') ||
                name.startsWith('workbox-precache-')
            )
            .map((name) => caches.delete(name).catch(() => false))
        );
      }
    } catch {
      // ignore dev cleanup errors
    }
  }

  private async cleanupStaleAppCaches(): Promise<void> {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((name) => STALE_CACHE_NAMES.includes(name))
          .map((name) => caches.delete(name))
      );
    } catch {
      // ignore stale cache cleanup errors
    }
  }

  private collectEssentialDomAndRuntimeUrls(): {
    allUrls: string[];
    scriptUrls: string[];
    styleUrls: string[];
  } {
    const allSet = new Set<string>(CORE_STATIC_ASSETS);
    const scriptSet = new Set<string>();
    const styleSet = new Set<string>();
    let hasDevMainScript = false;

    if (typeof document !== 'undefined') {
      document.querySelectorAll('script[src]').forEach((el) => {
        const src = el.getAttribute('src');
        if (src && isCacheEligibleSameOriginPath(src)) {
          const parsed = new URL(src, window.location.origin);
          const url = parsed.pathname + parsed.search;
          allSet.add(url);
          scriptSet.add(url);
          if (parsed.pathname.includes('/src/main.')) {
            hasDevMainScript = true;
          }
        }
      });

      document.querySelectorAll('link[rel="stylesheet"][href]').forEach((el) => {
        const href = el.getAttribute('href');
        if (href && isCacheEligibleSameOriginPath(href)) {
          const parsed = new URL(href, window.location.origin);
          const url = parsed.pathname + parsed.search;
          allSet.add(url);
          styleSet.add(url);
        }
      });

      document.querySelectorAll('link[rel="modulepreload"][href]').forEach((el) => {
        const href = el.getAttribute('href');
        if (href && isCacheEligibleSameOriginPath(href)) {
          const parsed = new URL(href, window.location.origin);
          const url = parsed.pathname + parsed.search;
          allSet.add(url);
          scriptSet.add(url);
        }
      });
    }

    if (hasDevMainScript) {
      allSet.add('/src/index.css');
      styleSet.add('/src/index.css');
    }

    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      try {
        const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        for (const entry of entries) {
          const name = entry?.name;
          if (!name || !isCacheEligibleSameOriginPath(name)) continue;
          const parsed = new URL(name, window.location.origin);
          const rel = parsed.pathname + parsed.search;
          const pLower = parsed.pathname.toLowerCase();
          if (
            pLower.startsWith('/assets/') ||
            pLower.startsWith('/src/') ||
            pLower.startsWith('/node_modules/.vite/') ||
            /\.(js|mjs|css|tsx|ts|json|svg|png|ico|woff2?)$/i.test(pLower)
          ) {
            allSet.add(rel);
            if (pLower.endsWith('.css') || pLower.includes('index.css')) {
              styleSet.add(rel);
            } else if (
              pLower.endsWith('.js') ||
              pLower.endsWith('.mjs') ||
              pLower.endsWith('.tsx') ||
              pLower.endsWith('.ts')
            ) {
              scriptSet.add(rel);
            }
          }
        }
      } catch {
        // ignore performance API edge cases
      }
    }

    return {
      allUrls: Array.from(allSet),
      scriptUrls: Array.from(scriptSet),
      styleUrls: Array.from(styleSet),
    };
  }

  private async matchCachedAsset(url: string): Promise<Response | undefined> {
    const cleanPath = url.split('?')[0].toLowerCase();
    const expectsNonHtml = /\.(js|mjs|css|json|png|svg|ico|woff2?)$/i.test(cleanPath);
    const isValidResponse = (res?: Response): Response | undefined => {
      if (!res) return undefined;
      if (expectsNonHtml) {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) return undefined;
      }
      return res;
    };

    try {
      const appShellCache = await caches.open(APP_SHELL_CACHE_NAME);
      const fromShell =
        isValidResponse(await appShellCache.match(url)) ||
        isValidResponse(await appShellCache.match(url, { ignoreSearch: true }));
      if (fromShell) return fromShell;
    } catch {}

    return (
      isValidResponse(await caches.match(url)) ||
      isValidResponse(await caches.match(url, { ignoreSearch: true })) ||
      undefined
    );
  }

  private async warmEssentialShellAssets(): Promise<void> {
    if (
      typeof window === 'undefined' ||
      !('caches' in window) ||
      (typeof navigator !== 'undefined' && !navigator.onLine)
    ) {
      return;
    }

    if (this.warmingPromise) {
      return await this.warmingPromise;
    }

    this.warmingPromise = (async () => {
      try {
        const cache = await caches.open(APP_SHELL_CACHE_NAME);
        const { allUrls } = this.collectEssentialDomAndRuntimeUrls();

        const batchSize = 8;
        for (let i = 0; i < allUrls.length; i += batchSize) {
          const batch = allUrls.slice(i, i + batchSize);
          await Promise.all(
            batch.map(async (relUrl) => {
              try {
                const alreadyCached = await this.matchCachedAsset(relUrl);
                if (alreadyCached) {
                  // Ensure stale HTML fallback is never stored for a non-HTML asset
                  const cachedCt = (alreadyCached.headers.get('content-type') || '').toLowerCase();
                  const cleanPath = relUrl.split('?')[0].toLowerCase();
                  const expectsNonHtml = /\.(js|mjs|css|json|png|svg|ico|woff2?)$/i.test(cleanPath);
                  if (!expectsNonHtml || !cachedCt.includes('text/html')) {
                    return;
                  }
                }

                const res = await fetch(relUrl, {
                  method: 'GET',
                  credentials: 'same-origin',
                  cache: 'no-cache',
                });
                if (!res || !res.ok || res.status !== 200) return;

                const ct = (res.headers.get('content-type') || '').toLowerCase();
                const cleanPath = relUrl.split('?')[0].toLowerCase();
                if (
                  (cleanPath.endsWith('.js') ||
                    cleanPath.endsWith('.css') ||
                    cleanPath.endsWith('.json') ||
                    cleanPath.endsWith('.png') ||
                    cleanPath.endsWith('.svg')) &&
                  ct.includes('text/html')
                ) {
                  return;
                }
                await cache.put(relUrl, res.clone());
              } catch {
                // individual fetch failure will be surfaced honestly by checkStatus() missingAssets
              }
            })
          );
        }
      } catch {
        // ignore CacheStorage write error; checkStatus() verifies real state afterwards
      } finally {
        this.warmingPromise = null;
      }
    })();

    return await this.warmingPromise;
  }

  public async warmAndVerifyOfflineCache(): Promise<PWAOfflineStatus> {
    const runtimeContext = resolveRuntimeContext();
    if (runtimeContext === 'desktop_app') {
      return await this.checkStatus();
    }
    if (runtimeContext === 'dev_preview') {
      await this.cleanupDevServiceWorkers();
      return await this.checkStatus();
    }
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      try {
        await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((resolve) => setTimeout(resolve, 2500)),
        ]);
      } catch {}
    }
    await this.warmEssentialShellAssets();
    return await this.checkStatus();
  }

  public async checkStatus(): Promise<PWAOfflineStatus> {
    if (typeof window === 'undefined') {
      return this.getStatus();
    }

    const runtimeContext = resolveRuntimeContext();

    if (runtimeContext === 'desktop_app') {
      this.status = {
        ...this.status,
        runtimeContext: 'desktop_app',
        supported: true,
        registered: true,
        controllerActive: true,
        offlineCacheReady: true,
        verificationStatus: 'verified',
        cachedAssetCount: 0,
        cacheNames: [],
        assetChecks: {
          indexHtml: true,
          manifest: true,
          appScripts: true,
          styles: true,
          icons: true,
        },
        missingAssets: [],
        registrationState: 'active',
        lastCheckedAt: new Date().toISOString(),
        error: null,
      };
      this.notify();
      return this.getStatus();
    }

    if (runtimeContext === 'dev_preview') {
      this.status = {
        ...this.status,
        runtimeContext: 'dev_preview',
        supported: true,
        registered: false,
        controllerActive: false,
        offlineCacheReady: false,
        verificationStatus: 'unverified',
        cachedAssetCount: 0,
        cacheNames: [],
        missingAssets: [],
        registrationState: 'unregistered',
        lastCheckedAt: new Date().toISOString(),
        error: null,
      };
      this.notify();
      return this.getStatus();
    }

    if (!('serviceWorker' in navigator) || !('caches' in window)) {
      return this.getStatus();
    }

    try {
      const reg = this.swRegistration || (await navigator.serviceWorker.getRegistration('/'));
      if (reg) {
        this.swRegistration = reg;
      }

      const controllerActive = Boolean(navigator.serviceWorker.controller);
      let regState: PWAOfflineStatus['registrationState'] = 'unregistered';
      if (reg?.active) regState = 'active';
      else if (reg?.waiting) regState = 'waiting';
      else if (reg?.installing) regState = 'installing';

      const cacheNames = await caches.keys();
      const uniqueCachedPaths = new Set<string>();

      for (const name of cacheNames) {
        try {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          for (const req of keys) {
            try {
              const u = new URL(req.url);
              uniqueCachedPaths.add(u.pathname + u.search);
            } catch {
              uniqueCachedPaths.add(req.url);
            }
          }
        } catch {
          // ignore unreadable cache
        }
      }

      const cachedAssetCount = uniqueCachedPaths.size;

      // Verification of required shell assets supporting Workbox revisioned query parameters (?__WB_REVISION__)
      const hasIndexHtml = Boolean(
        (await this.matchCachedAsset('/index.html')) ||
          (await this.matchCachedAsset('/'))
      );

      const hasManifest = Boolean(await this.matchCachedAsset('/manifest.json'));
      const hasPrimaryIcon = Boolean(await this.matchCachedAsset('/pwa-192x192.png'));
      const hasMainLogo = Boolean(await this.matchCachedAsset('/quick-bill-logo.png'));
      const hasIcons = hasPrimaryIcon && hasMainLogo;

      const { scriptUrls, styleUrls } = this.collectEssentialDomAndRuntimeUrls();
      const cachedScriptsInStorage = Array.from(uniqueCachedPaths).filter((p) => {
        const pathOnly = p.split('?')[0].toLowerCase();
        return (
          !pathOnly.endsWith('sw.js') &&
          !pathOnly.includes('workbox-') &&
          (pathOnly.endsWith('.js') || pathOnly.endsWith('.mjs') || pathOnly.endsWith('.tsx'))
        );
      });
      const cachedStylesInStorage = Array.from(uniqueCachedPaths).filter((p) => {
        const pathOnly = p.split('?')[0].toLowerCase();
        return pathOnly.endsWith('.css') || pathOnly.includes('index.css');
      });

      const missingAssets: string[] = [];
      if (!hasIndexHtml) missingAssets.push('/index.html');
      if (!hasManifest) missingAssets.push('/manifest.json');
      if (!hasPrimaryIcon) missingAssets.push('/pwa-192x192.png');
      if (!hasMainLogo) missingAssets.push('/quick-bill-logo.png');

      let allActiveScriptsCached = cachedScriptsInStorage.length > 0 || scriptUrls.length > 0;
      for (const sUrl of scriptUrls) {
        const hit = await this.matchCachedAsset(sUrl);
        if (!hit) {
          allActiveScriptsCached = false;
          missingAssets.push(sUrl);
        }
      }
      if (scriptUrls.length === 0 && cachedScriptsInStorage.length === 0) {
        allActiveScriptsCached = false;
        missingAssets.push('Application JS bundle');
      }

      let allActiveStylesCached = true;
      for (const cssUrl of styleUrls) {
        const hit = await this.matchCachedAsset(cssUrl);
        if (!hit) {
          allActiveStylesCached = false;
          missingAssets.push(cssUrl);
        }
      }
      if (styleUrls.length === 0 && cachedStylesInStorage.length === 0) {
        allActiveStylesCached = false;
        missingAssets.push('Application CSS stylesheet');
      }

      const assetChecks: PWAAssetChecks = {
        indexHtml: hasIndexHtml,
        manifest: hasManifest,
        appScripts: allActiveScriptsCached,
        styles: allActiveStylesCached,
        icons: hasIcons,
      };

      const isSwReady = Boolean(reg?.active || controllerActive);
      const allChecksPass =
        isSwReady &&
        assetChecks.indexHtml &&
        assetChecks.manifest &&
        assetChecks.appScripts &&
        assetChecks.styles &&
        assetChecks.icons &&
        missingAssets.length === 0 &&
        cachedAssetCount >= 5;

      this.status = {
        ...this.status,
        supported: true,
        registered: Boolean(reg),
        controllerActive,
        offlineCacheReady: allChecksPass,
        verificationStatus: allChecksPass ? 'verified' : 'incomplete',
        cachedAssetCount,
        cacheNames,
        assetChecks,
        missingAssets,
        registrationState: regState,
        lastCheckedAt: new Date().toISOString(),
        error: !isSwReady
          ? 'Service Worker not yet active.'
          : missingAssets.length > 0
          ? `Incomplete offline cache (${missingAssets.length} essential asset${missingAssets.length === 1 ? '' : 's'} missing).`
          : null,
      };
    } catch (err: any) {
      this.status = {
        ...this.status,
        offlineCacheReady: false,
        verificationStatus: 'incomplete',
        lastCheckedAt: new Date().toISOString(),
        error: err?.message || 'Failed to inspect Service Worker status.',
      };
    }

    this.notify();
    return this.getStatus();
  }

  public async refreshOfflineCache(): Promise<PWAOfflineStatus> {
    const runtimeContext = resolveRuntimeContext();
    if (runtimeContext === 'desktop_app') {
      return await this.checkStatus();
    }
    if (runtimeContext === 'dev_preview') {
      await this.cleanupDevServiceWorkers();
      return await this.checkStatus();
    }
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return this.getStatus();
    }
    try {
      const reg = this.swRegistration || (await navigator.serviceWorker.getRegistration('/'));
      if (reg) {
        await reg.update();
      }
      if (this.status.updateAvailable && this.updateSWFn) {
        await this.updateSWFn(true);
      }
      await this.warmEssentialShellAssets();
    } catch (err: any) {
      this.status.error = err?.message || 'Cache verification failed.';
    }
    return await this.checkStatus();
  }
}

export const pwaService = new PWAService();
