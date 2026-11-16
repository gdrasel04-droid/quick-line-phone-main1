import firebaseConfig from '../../firebase-applet-config.json';

const DEFAULT_PUBLIC_PRODUCTION_ORIGIN = firebaseConfig?.projectId
  ? `https://${firebaseConfig.projectId}.web.app`
  : 'https://spherical-minutia-pcbh2.web.app';

const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export interface PublicInvoiceCredentials {
  publicQrId: string;
  publicQrToken: string;
}

/**
 * Returns true when a URL points to a temporary local server or AI Studio workspace/preview proxy
 * that enforces third-party/workspace security cookies on customer phones.
 */
export function isWorkspaceOrProxyUrl(rawUrl?: string | null): boolean {
  const clean = String(rawUrl || '').trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    if (!host) return true;
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local')
    ) {
      return true;
    }
    if (host === 'aistudio.google.com' || host.endsWith('.aistudio.google.com')) {
      return true;
    }
    // AI Studio dev/preview Cloud Run proxy hosts (trigger cookie check on mobile Safari/Chrome)
    if (/^ais-(dev|pre)-/i.test(host)) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Validates and normalizes a production HTTPS origin suitable for unauthenticated customer QR scans.
 */
export function normalizePublicProductionBaseUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed || !trimmed.startsWith('https://')) return null;
  if (isWorkspaceOrProxyUrl(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getDefaultPublicProductionOrigin(): string {
  return DEFAULT_PUBLIC_PRODUCTION_ORIGIN;
}

export function sanitizePublicIdSegment(raw?: string | null, maxLength: number = 24): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return 'x';
  return cleaned.slice(0, maxLength);
}

/**
 * Multi-round deterministic hash producing an alphanumeric digest suitable for
 * consistent fallback IDs and verification tokens when a legacy sale lacks stored credentials.
 */
function deterministicAlphaDigest(seed: string, length: number = 20): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;

  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i * 7), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (c * 31 + i), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ ((c << 3) + i * 13), 0x27d4eb2f) >>> 0;
  }

  let out = '';
  const state = [h1, h2, h3, h4];
  for (let i = 0; i < length; i++) {
    const idx = i % state.length;
    state[idx] = Math.imul(state[idx] ^ (state[(idx + 1) % 4] + i * 17 + 0x9e3779b9), 0x45d9f3b) >>> 0;
    out += alphabet[state[idx] % alphabet.length];
  }
  return out;
}

function randomAlphaString(length: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      const bytes = new Uint8Array(length);
      globalThis.crypto.getRandomValues(bytes);
      let out = '';
      for (let i = 0; i < length; i++) {
        out += alphabet[bytes[i] % alphabet.length];
      }
      return out;
    }
  } catch {
    // fallback below
  }
  return deterministicAlphaDigest(
    `${Date.now()}_${Math.random().toString(36)}_${Math.random().toString(36)}`,
    length
  );
}

/**
 * Generates fresh high-entropy credentials persisted on newly completed sales.
 */
export function createRandomPublicQrCredentials(
  shopId: string,
  saleId: string,
  invoiceNumber: string
): PublicInvoiceCredentials {
  const shopSlug = sanitizePublicIdSegment(shopId || 'branch_1', 18);
  const invSlug = sanitizePublicIdSegment(invoiceNumber || 'inv', 16);
  const saleHash = deterministicAlphaDigest(`${shopId}|${saleId}|${invoiceNumber}`, 8);
  const nonce = randomAlphaString(14);
  const publicQrId = sanitizePublicIdSegment(`inv_${shopSlug}_${invSlug}_${saleHash}_${nonce}`, 96);
  const publicQrToken = randomAlphaString(24);
  return { publicQrId, publicQrToken };
}

/**
 * Resolves stable credentials for an invoice:
 * - Returns saved `publicQrId` & `publicQrToken` whenever present and valid.
 * - Otherwise derives deterministic high-entropy credentials tied to (shopId, saleId, invoiceNumber)
 *   so repeated prints/exports/reloads produce the exact same QR URL even for historical invoices.
 */
export function resolvePublicInvoiceCredentials(params: {
  shopId?: string;
  saleId?: string;
  invoiceNumber: string;
  dateSeed?: string;
  publicQrId?: string;
  publicQrToken?: string;
}): PublicInvoiceCredentials {
  const savedId = (params.publicQrId || '').trim();
  const savedToken = (params.publicQrToken || '').trim();

  if (
    savedId.length >= 12 &&
    savedId.length <= 128 &&
    VALID_ID_REGEX.test(savedId) &&
    savedToken.length >= 12 &&
    savedToken.length <= 128 &&
    VALID_ID_REGEX.test(savedToken)
  ) {
    return {
      publicQrId: savedId,
      publicQrToken: savedToken,
    };
  }

  const cleanShop = (params.shopId || 'branch_1').trim() || 'branch_1';
  const cleanSaleId = (params.saleId || params.invoiceNumber || 'sale').trim();
  const cleanInv = (params.invoiceNumber || 'INV').trim();

  const seed = `qb_bahrain_vat_v1|${cleanShop}|${cleanSaleId}|${cleanInv}`;
  const shopSlug = sanitizePublicIdSegment(cleanShop, 18);
  const invSlug = sanitizePublicIdSegment(cleanInv, 16);
  const idDigest = deterministicAlphaDigest(`${seed}|id`, 20);
  const tokenDigest = deterministicAlphaDigest(`${seed}|tok|quickline`, 24);

  return {
    publicQrId: sanitizePublicIdSegment(`inv_${shopSlug}_${invSlug}_${idDigest}`, 96),
    publicQrToken: tokenDigest,
  };
}

/**
 * Resolves the active public HTTPS base URL for customer QR links.
 * Explicitly excludes AI Studio preview/dev proxy hosts and localhost so mobile Safari/Chrome
 * never encounter workspace security cookie challenges when scanning an invoice QR code.
 */
export function resolvePublicAppBaseUrl(explicitBaseUrl?: string): string {
  const explicitOrigin = normalizePublicProductionBaseUrl(explicitBaseUrl);
  if (explicitOrigin) {
    return explicitOrigin;
  }

  try {
    const viteEnvUrl =
      typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_PUBLIC_APP_URL
        ? String((import.meta as any).env.VITE_PUBLIC_APP_URL)
        : '';
    const envOrigin = normalizePublicProductionBaseUrl(viteEnvUrl);
    if (envOrigin) {
      return envOrigin;
    }
  } catch {
    // ignore
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    const runtimeOrigin = normalizePublicProductionBaseUrl(window.location.origin);
    if (runtimeOrigin) {
      return runtimeOrigin;
    }
  }

  return DEFAULT_PUBLIC_PRODUCTION_ORIGIN;
}

/**
 * Builds the exact read-only HTTPS URL encoded inside the VAT invoice QR code.
 */
export function buildPublicInvoiceUrl(
  publicQrId: string,
  publicQrToken: string,
  explicitBaseUrl?: string
): string {
  const baseUrl = resolvePublicAppBaseUrl(explicitBaseUrl);
  return `${baseUrl}/?invoice=${encodeURIComponent(publicQrId)}&t=${encodeURIComponent(publicQrToken)}`;
}

/**
 * Extracts public invoice route parameters from URL search or hash.
 */
export function parsePublicInvoiceParamsFromLocation(
  search?: string,
  hash?: string
): { publicInvoiceId: string; accessToken: string } | null {
  const s = search !== undefined ? search : typeof window !== 'undefined' ? window.location.search : '';
  const h = hash !== undefined ? hash : typeof window !== 'undefined' ? window.location.hash : '';

  try {
    const searchParams = new URLSearchParams(s);
    const idFromQuery = (
      searchParams.get('invoice') ||
      searchParams.get('public_invoice') ||
      ''
    ).trim();
    const tokenFromQuery = (
      searchParams.get('t') ||
      searchParams.get('token') ||
      ''
    ).trim();

    if (idFromQuery) {
      return {
        publicInvoiceId: idFromQuery,
        accessToken: tokenFromQuery,
      };
    }
  } catch {
    // ignore malformed query
  }

  if (h) {
    const cleanHash = h.replace(/^#\/?/, '');
    if (cleanHash.startsWith('invoice/')) {
      const [pathPart, queryPart = ''] = cleanHash.split('?');
      const id = decodeURIComponent(pathPart.slice('invoice/'.length)).trim();
      const hp = new URLSearchParams(queryPart);
      const token = (hp.get('t') || hp.get('token') || '').trim();
      if (id) {
        return {
          publicInvoiceId: id,
          accessToken: token,
        };
      }
    }
  }

  return null;
}

export function isValidPublicInvoiceId(id?: string | null): boolean {
  if (!id) return false;
  const clean = id.trim();
  return clean.length >= 1 && clean.length <= 128 && VALID_ID_REGEX.test(clean);
}
