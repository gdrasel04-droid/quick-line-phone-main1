export interface DesktopWhatsAppStatus {
  shopId: string;
  state: 'disconnected' | 'connecting' | 'qr_ready' | 'connected';
  connected: boolean;
  hasSavedSession: boolean;
  phone: string;
  pushName: string;
  qrDataUrl: string;
  lastError: string;
  updatedAt: string;
}

export interface DesktopEmailConfig {
  configured: boolean;
  hasPassword: boolean;
  provider: 'gmail' | 'custom';
  host: string;
  port: number;
  secure: boolean;
  user: string;
  fromName: string;
  updatedAt: string | null;
}

export interface DesktopUpdateStatus {
  checking: boolean;
  available: boolean;
  downloaded: boolean;
  upToDate?: boolean;
  version: string;
  latestVersion: string;
  progressPercent: number;
  error: string;
}

export interface DesktopRuntimeInfo {
  isDesktop: boolean;
  version: string;
  productName: string;
  localServerUrl: string;
  localEngineUrl?: string;
  githubOwner: string;
  githubRepo: string;
  liveWebUrl: string;
  loadLiveWebWhenOnline: boolean;
  updateStatus: DesktopUpdateStatus;
}

export interface DesktopEngineStatus {
  active: boolean;
  viaIpc: boolean;
  url: string;
  version?: string;
}

export const DEFAULT_LOCAL_ENGINE_URL = 'http://127.0.0.1:3877';
const CUSTOM_ENGINE_URL_STORAGE_KEY = 'qb_custom_engine_url';

let cachedEngineReachable = false;
let cachedEngineUrl = DEFAULT_LOCAL_ENGINE_URL;
let cachedEngineVersion = '';
let lastProbeTimestamp = 0;

function getApi(): any | null {
  if (typeof window === 'undefined') return null;
  const api = (window as any).electronAPI;
  if (!api || !api.isDesktop) return null;
  return api;
}

export function isDesktopApp(): boolean {
  return Boolean(getApi());
}

export function normalizeEngineUrl(raw?: string | null): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_LOCAL_ENGINE_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function getCustomEngineServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(CUSTOM_ENGINE_URL_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setCustomEngineServerUrl(rawUrl: string): string {
  const cleaned = rawUrl.trim() ? normalizeEngineUrl(rawUrl) : '';
  if (typeof window !== 'undefined') {
    try {
      if (cleaned) {
        window.localStorage.setItem(CUSTOM_ENGINE_URL_STORAGE_KEY, cleaned);
      } else {
        window.localStorage.removeItem(CUSTOM_ENGINE_URL_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }
  cachedEngineUrl = cleaned || DEFAULT_LOCAL_ENGINE_URL;
  lastProbeTimestamp = 0;
  return cleaned;
}

export function getActiveEngineBaseUrl(): string {
  const custom = getCustomEngineServerUrl();
  return custom ? normalizeEngineUrl(custom) : DEFAULT_LOCAL_ENGINE_URL;
}

export function isDesktopEngineAvailable(): boolean {
  return isDesktopApp() || cachedEngineReachable;
}

export function getCachedDesktopEngineStatus(): DesktopEngineStatus {
  if (isDesktopApp()) {
    return {
      active: true,
      viaIpc: true,
      url: DEFAULT_LOCAL_ENGINE_URL,
      version: cachedEngineVersion || undefined,
    };
  }
  return {
    active: cachedEngineReachable,
    viaIpc: false,
    url: cachedEngineUrl || getActiveEngineBaseUrl(),
    version: cachedEngineVersion || undefined,
  };
}

async function fetchEngineJson<T = any>(
  path: string,
  options?: { method?: 'GET' | 'POST'; body?: any; timeoutMs?: number; overrideBaseUrl?: string }
): Promise<T> {
  const baseUrl = normalizeEngineUrl(options?.overrideBaseUrl || getActiveEngineBaseUrl());
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutMs = options?.timeoutMs ?? 8000;
  const timer =
    controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const resp = await fetch(`${baseUrl}${path}`, {
      method: options?.method || 'GET',
      headers:
        options?.method === 'POST'
          ? { 'Content-Type': 'application/json' }
          : undefined,
      body: options?.method === 'POST' ? JSON.stringify(options?.body || {}) : undefined,
      signal: controller?.signal,
    });
    if (!resp.ok) {
      let errMsg = `Local Engine HTTP ${resp.status}`;
      try {
        const errJson = await resp.json();
        if (errJson?.error) errMsg = String(errJson.error);
      } catch {
        // ignore JSON parse failure
      }
      throw new Error(errMsg);
    }
    return (await resp.json()) as T;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function probeDesktopEngine(forceRefresh = false): Promise<DesktopEngineStatus> {
  if (isDesktopApp()) {
    cachedEngineReachable = true;
    return {
      active: true,
      viaIpc: true,
      url: DEFAULT_LOCAL_ENGINE_URL,
      version: cachedEngineVersion || undefined,
    };
  }

  const now = Date.now();
  const ttl = cachedEngineReachable ? 12000 : 2500;
  if (!forceRefresh && lastProbeTimestamp > 0 && now - lastProbeTimestamp < ttl) {
    return getCachedDesktopEngineStatus();
  }

  const targetUrl = getActiveEngineBaseUrl();
  try {
    const data = await fetchEngineJson<{ ok?: boolean; desktop?: boolean; version?: string }>(
      '/health',
      { method: 'GET', timeoutMs: 1800, overrideBaseUrl: targetUrl }
    );
    const active = Boolean(data?.ok);
    cachedEngineReachable = active;
    cachedEngineUrl = targetUrl;
    cachedEngineVersion = data?.version ? String(data.version) : '';
    lastProbeTimestamp = Date.now();
    return {
      active,
      viaIpc: false,
      url: targetUrl,
      version: cachedEngineVersion || undefined,
    };
  } catch {
    cachedEngineReachable = false;
    cachedEngineUrl = targetUrl;
    lastProbeTimestamp = Date.now();
    return {
      active: false,
      viaIpc: false,
      url: targetUrl,
    };
  }
}

export async function ensureDesktopEngineReachable(): Promise<boolean> {
  if (isDesktopApp()) return true;
  const st = await probeDesktopEngine(false);
  return st.active;
}

export async function getDesktopInfo(): Promise<DesktopRuntimeInfo | null> {
  const api = getApi();
  if (!api?.getDesktopInfo) return null;
  return await api.getDesktopInfo();
}

export async function setDesktopRuntimePrefs(prefs: Record<string, any>): Promise<boolean> {
  const api = getApi();
  if (!api?.setDesktopRuntimePrefs) return false;
  await api.setDesktopRuntimePrefs(prefs);
  return true;
}

export async function checkDesktopUpdates(): Promise<{ ok: boolean; status?: DesktopUpdateStatus; error?: string }> {
  const api = getApi();
  if (!api?.checkForUpdates) return { ok: false, error: 'Desktop updater is only available inside the Windows Desktop App.' };
  return await api.checkForUpdates();
}

export async function installDesktopUpdate(): Promise<void> {
  const api = getApi();
  if (api?.installUpdate) {
    await api.installUpdate();
  }
}

export function subscribeDesktopUpdates(cb: (status: DesktopUpdateStatus) => void): () => void {
  const api = getApi();
  if (!api?.onUpdateEvent) return () => {};
  return api.onUpdateEvent(cb);
}

// ---------- Desktop WhatsApp QR Linked Session (IPC + Local Engine 127.0.0.1:3877) ----------

export async function startDesktopWhatsAppQr(shopId: string): Promise<DesktopWhatsAppStatus | null> {
  const api = getApi();
  if (api?.whatsappStartQr) {
    return await api.whatsappStartQr(shopId);
  }
  try {
    const res = await fetchEngineJson<DesktopWhatsAppStatus>('/whatsapp/start-qr', {
      method: 'POST',
      body: { shopId },
      timeoutMs: 20000,
    });
    cachedEngineReachable = true;
    return res;
  } catch {
    return null;
  }
}

export async function getDesktopWhatsAppStatus(shopId: string): Promise<DesktopWhatsAppStatus | null> {
  const api = getApi();
  if (api?.whatsappGetStatus) {
    return await api.whatsappGetStatus(shopId);
  }
  try {
    const res = await fetchEngineJson<DesktopWhatsAppStatus>(
      `/whatsapp/status?shopId=${encodeURIComponent(shopId || 'branch_1')}`,
      { method: 'GET', timeoutMs: 2500 }
    );
    cachedEngineReachable = true;
    return res;
  } catch {
    return null;
  }
}

export async function disconnectDesktopWhatsApp(shopId: string): Promise<DesktopWhatsAppStatus | null> {
  const api = getApi();
  if (api?.whatsappDisconnect) {
    return await api.whatsappDisconnect(shopId);
  }
  try {
    const res = await fetchEngineJson<DesktopWhatsAppStatus>('/whatsapp/disconnect', {
      method: 'POST',
      body: { shopId },
      timeoutMs: 12000,
    });
    cachedEngineReachable = true;
    return res;
  } catch {
    return null;
  }
}

export async function sendDesktopWhatsAppPng(params: {
  shopId: string;
  recipientDigits: string;
  pngBase64: string;
  caption?: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const api = getApi();
  if (api?.whatsappSendPng) {
    return await api.whatsappSendPng(params);
  }
  try {
    const res = await fetchEngineJson<{ success: boolean; messageId?: string; error?: string }>(
      '/whatsapp/send-png',
      {
        method: 'POST',
        body: params,
        timeoutMs: 30000,
      }
    );
    cachedEngineReachable = true;
    return res;
  } catch (err: any) {
    return {
      success: false,
      error:
        err?.message ||
        `Background WhatsApp engine (${getActiveEngineBaseUrl()}) is not reachable. Start QUICK BILL Desktop App first.`,
    };
  }
}

export async function sendDesktopWhatsAppPdf(params: {
  shopId: string;
  recipientDigits: string;
  fileBase64: string;
  fileName: string;
  mimeType?: string;
  caption?: string;
}): Promise<{ success: boolean; messageId?: string; unsupportedRoute?: boolean; error?: string }> {
  const api = getApi();
  if (api?.whatsappSendPdf) {
    return await api.whatsappSendPdf(params);
  }
  try {
    const res = await fetchEngineJson<{ success: boolean; messageId?: string; error?: string }>(
      '/whatsapp/send-pdf',
      {
        method: 'POST',
        body: params,
        timeoutMs: 35000,
      }
    );
    cachedEngineReachable = true;
    return res;
  } catch (err: any) {
    const msg = String(err?.message || '');
    const unsupportedRoute = /HTTP\s*404/i.test(msg);
    return {
      success: false,
      unsupportedRoute,
      error:
        msg ||
        `Background WhatsApp engine (${getActiveEngineBaseUrl()}) is not reachable. Start QUICK BILL Desktop App first.`,
    };
  }
}

export function subscribeDesktopWhatsAppEvents(cb: (status: DesktopWhatsAppStatus) => void): () => void {
  const api = getApi();
  if (!api?.onWhatsappEvent) return () => {};
  return api.onWhatsappEvent(cb);
}

// ---------- Desktop Background Shop SMTP Email (IPC + Local Engine 127.0.0.1:3877) ----------

export async function getDesktopEmailConfig(shopId: string): Promise<DesktopEmailConfig | null> {
  const api = getApi();
  if (api?.emailGetConfig) {
    return await api.emailGetConfig(shopId);
  }
  try {
    const res = await fetchEngineJson<DesktopEmailConfig>(
      `/email/config?shopId=${encodeURIComponent(shopId || 'branch_1')}`,
      { method: 'GET', timeoutMs: 2500 }
    );
    cachedEngineReachable = true;
    return res;
  } catch {
    return null;
  }
}

export async function saveDesktopEmailConfig(payload: {
  shopId: string;
  provider: 'gmail' | 'custom';
  host?: string;
  port?: number;
  secure?: boolean;
  user: string;
  password?: string;
  fromName?: string;
}): Promise<DesktopEmailConfig | null> {
  const api = getApi();
  if (api?.emailSaveConfig) {
    return await api.emailSaveConfig(payload);
  }
  try {
    return await fetchEngineJson<DesktopEmailConfig>('/email/save-config', {
      method: 'POST',
      body: payload,
      timeoutMs: 6000,
    });
  } catch {
    return null;
  }
}

export async function testDesktopEmailConnection(params: {
  shopId: string;
  testToEmail?: string;
}): Promise<{ success: boolean; error?: string }> {
  const api = getApi();
  if (api?.emailTestConnection) {
    return await api.emailTestConnection(params);
  }
  try {
    return await fetchEngineJson<{ success: boolean; error?: string }>('/email/test', {
      method: 'POST',
      body: params,
      timeoutMs: 20000,
    });
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Desktop SMTP service is only active when QUICK BILL Desktop App is running.',
    };
  }
}

export async function sendDesktopEmailPdf(params: {
  shopId: string;
  toEmail: string;
  subject: string;
  text: string;
  pdfBase64: string;
  pdfFilename: string;
}): Promise<{ success: boolean; messageId?: string; fromEmail?: string; error?: string }> {
  const api = getApi();
  if (api?.emailSendPdf) {
    return await api.emailSendPdf(params);
  }
  try {
    return await fetchEngineJson<{ success: boolean; messageId?: string; fromEmail?: string; error?: string }>(
      '/email/send-pdf',
      {
        method: 'POST',
        body: params,
        timeoutMs: 30000,
      }
    );
  } catch (err: any) {
    return {
      success: false,
      error:
        err?.message ||
        `Silent background email sending requires QUICK BILL Desktop App (${getActiveEngineBaseUrl()}).`,
    };
  }
}

export async function blobToBase64DataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode attachment blob.'));
    reader.readAsDataURL(blob);
  });
}
