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
  githubOwner: string;
  githubRepo: string;
  liveWebUrl: string;
  loadLiveWebWhenOnline: boolean;
  updateStatus: DesktopUpdateStatus;
}

function getApi(): any | null {
  if (typeof window === 'undefined') return null;
  const api = (window as any).electronAPI;
  if (!api || !api.isDesktop) return null;
  return api;
}

export function isDesktopApp(): boolean {
  return Boolean(getApi());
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

// ---------- Desktop WhatsApp QR Linked Session (PC Only) ----------

export async function startDesktopWhatsAppQr(shopId: string): Promise<DesktopWhatsAppStatus | null> {
  const api = getApi();
  if (!api?.whatsappStartQr) return null;
  return await api.whatsappStartQr(shopId);
}

export async function getDesktopWhatsAppStatus(shopId: string): Promise<DesktopWhatsAppStatus | null> {
  const api = getApi();
  if (!api?.whatsappGetStatus) return null;
  return await api.whatsappGetStatus(shopId);
}

export async function disconnectDesktopWhatsApp(shopId: string): Promise<DesktopWhatsAppStatus | null> {
  const api = getApi();
  if (!api?.whatsappDisconnect) return null;
  return await api.whatsappDisconnect(shopId);
}

export async function sendDesktopWhatsAppPng(params: {
  shopId: string;
  recipientDigits: string;
  pngBase64: string;
  caption?: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const api = getApi();
  if (!api?.whatsappSendPng) {
    return {
      success: false,
      error: 'Background WhatsApp QR sending is only available inside the QUICK BILL Windows Desktop App.',
    };
  }
  return await api.whatsappSendPng(params);
}

export function subscribeDesktopWhatsAppEvents(cb: (status: DesktopWhatsAppStatus) => void): () => void {
  const api = getApi();
  if (!api?.onWhatsappEvent) return () => {};
  return api.onWhatsappEvent(cb);
}

// ---------- Desktop Background Shop SMTP Email (PDF) ----------

export async function getDesktopEmailConfig(shopId: string): Promise<DesktopEmailConfig | null> {
  const api = getApi();
  if (!api?.emailGetConfig) return null;
  return await api.emailGetConfig(shopId);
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
  if (!api?.emailSaveConfig) return null;
  return await api.emailSaveConfig(payload);
}

export async function testDesktopEmailConnection(params: {
  shopId: string;
  testToEmail?: string;
}): Promise<{ success: boolean; error?: string }> {
  const api = getApi();
  if (!api?.emailTestConnection) {
    return { success: false, error: 'Desktop SMTP service is only active in the Windows Desktop App.' };
  }
  return await api.emailTestConnection(params);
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
  if (!api?.emailSendPdf) {
    return {
      success: false,
      error: 'Silent background email sending runs inside the QUICK BILL Windows Desktop App.',
    };
  }
  return await api.emailSendPdf(params);
}

export async function blobToBase64DataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode attachment blob.'));
    reader.readAsDataURL(blob);
  });
}
