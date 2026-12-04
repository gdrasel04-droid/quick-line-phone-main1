export interface DesktopReleaseConfig {
  version: string;
  githubRepo: string; // e.g. "owner/repo"
  setupExePrefix: string;
  portableExePrefix: string;
}

export interface ResolvedDesktopReleaseAsset {
  version: string;
  downloadUrl: string;
  portableDownloadUrl?: string;
  releasePageUrl: string;
  fileName: string;
  isDirectAsset: boolean;
  error?: string;
}

const DESKTOP_REPO_STORAGE_KEY = 'quickbill_github_release_repo_v1';
const DESKTOP_LIVE_URL_STORAGE_KEY = 'quickbill_desktop_live_web_url_v1';

export const DEFAULT_DESKTOP_VERSION = '1.0.0';
export const DEFAULT_GITHUB_REPO = 'gdrasel04-droid/quick-line-phone-main1';
export const DEFAULT_LIVE_WEB_URL = 'https://quick-line-phone-main1.pages.dev/';

export function normalizeGithubRepoSlug(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  return `${parts[0]}/${parts[1]}`;
}

export function normalizeLiveWebUrl(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  if (!/^https?:\/\//i.test(cleaned)) {
    return `https://${cleaned.replace(/^\/+/, '')}`;
  }
  return cleaned;
}

export function getConfiguredGithubRepo(): string {
  const envRepo = String((import.meta as any).env?.VITE_GITHUB_REPO || '').trim();
  const normalizedEnv = normalizeGithubRepoSlug(envRepo);
  if (normalizedEnv) {
    return normalizedEnv;
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = String(localStorage.getItem(DESKTOP_REPO_STORAGE_KEY) || '').trim();
      const normalizedSaved = normalizeGithubRepoSlug(saved);
      if (normalizedSaved) {
        return normalizedSaved;
      }
    } catch {
      // ignore
    }
  }
  return DEFAULT_GITHUB_REPO;
}

export function saveConfiguredGithubRepo(repo: string): string {
  const clean = normalizeGithubRepoSlug(repo);
  if (typeof localStorage !== 'undefined') {
    try {
      if (clean) localStorage.setItem(DESKTOP_REPO_STORAGE_KEY, clean);
      else localStorage.removeItem(DESKTOP_REPO_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return clean || DEFAULT_GITHUB_REPO;
}

export function getConfiguredLiveWebUrl(): string {
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = String(localStorage.getItem(DESKTOP_LIVE_URL_STORAGE_KEY) || '').trim();
      const normalizedSaved = normalizeLiveWebUrl(saved);
      if (normalizedSaved) {
        return normalizedSaved;
      }
    } catch {
      // ignore
    }
  }
  return DEFAULT_LIVE_WEB_URL;
}

export function saveConfiguredLiveWebUrl(url: string): string {
  const clean = normalizeLiveWebUrl(url);
  if (typeof localStorage !== 'undefined') {
    try {
      if (clean) localStorage.setItem(DESKTOP_LIVE_URL_STORAGE_KEY, clean);
      else localStorage.removeItem(DESKTOP_LIVE_URL_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return clean || DEFAULT_LIVE_WEB_URL;
}

export function formatFriendlyDesktopUpdateError(rawError?: string | null): string {
  const raw = String(rawError || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (
    lower.includes('404') ||
    lower.includes('releases.atom') ||
    lower.includes('latest.yml') ||
    lower.includes('no published versions') ||
    lower.includes('cannot find latest') ||
    lower.includes('unable to find latest')
  ) {
    return 'No desktop release is published on GitHub Releases yet. Build with BUILD-PORTABLE-EXE.bat and publish Setup .exe + latest.yml first.';
  }
  if (
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('econnrefused') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('network')
  ) {
    return 'Unable to reach GitHub Releases right now. Check your internet connection and try again.';
  }
  const firstLine = raw.split(/\r?\n/)[0].replace(/<[^>]*>/g, '').trim();
  if (!firstLine || firstLine.length > 180 || firstLine.includes('<!DOCTYPE') || firstLine.includes('<?xml')) {
    return 'Unable to check for desktop updates right now.';
  }
  return firstLine;
}

export function getGithubReleasesPageUrl(repoOverride?: string): string {
  const repo = normalizeGithubRepoSlug(repoOverride || getConfiguredGithubRepo());
  if (!repo) return '';
  return `https://github.com/${repo}/releases/latest`;
}

function pickSetupAsset(assets: any[]) {
  return (
    assets.find((a) => /^QUICK-BILL-Setup-.*\.exe$/i.test(String(a?.name || ''))) ||
    assets.find((a) => /setup.*\.exe$/i.test(String(a?.name || ''))) ||
    assets.find(
      (a) => /\.exe$/i.test(String(a?.name || '')) && !/portable/i.test(String(a?.name || ''))
    ) ||
    assets.find((a) => /\.exe$/i.test(String(a?.name || '')))
  );
}

export async function fetchLatestDesktopReleaseAsset(
  repoOverride?: string
): Promise<ResolvedDesktopReleaseAsset | null> {
  const repo = normalizeGithubRepoSlug(repoOverride || getConfiguredGithubRepo());
  const fallbackPage = repo ? `https://github.com/${repo}/releases/latest` : '';

  // 1. Try server / Cloudflare Pages resolver first (avoids GitHub API rate limits & supports optional env repo)
  try {
    const query = repo ? `?repo=${encodeURIComponent(repo)}` : '';
    const apiResp = await fetch(`/api/desktop/latest${query}`, {
      headers: { Accept: 'application/json' },
    });
    if (apiResp.ok) {
      const data: any = await apiResp.json();
      if (data?.ok && data?.downloadUrl && data?.isDirectAsset) {
        return {
          version: String(data.version || DEFAULT_DESKTOP_VERSION),
          downloadUrl: String(data.downloadUrl),
          portableDownloadUrl: String(data.portableDownloadUrl || ''),
          releasePageUrl: String(data.releasePageUrl || fallbackPage),
          fileName: String(
            data.fileName || `QUICK-BILL-Setup-${data.version || DEFAULT_DESKTOP_VERSION}.exe`
          ),
          isDirectAsset: true,
        };
      }
    }
  } catch {
    // Fall through to direct GitHub REST API lookup
  }

  if (!repo) return null;

  // 2. Direct browser lookup against GitHub Releases API
  try {
    const resp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!resp.ok) {
      return {
        version: DEFAULT_DESKTOP_VERSION,
        downloadUrl: '',
        releasePageUrl: fallbackPage,
        fileName: `QUICK-BILL-Setup-${DEFAULT_DESKTOP_VERSION}.exe`,
        isDirectAsset: false,
        error:
          resp.status === 404
            ? 'No published public GitHub Release (.exe) found yet, or the repository is private.'
            : `GitHub API returned HTTP ${resp.status}.`,
      };
    }
    const data: any = await resp.json();
    const tag = String(data?.tag_name || DEFAULT_DESKTOP_VERSION).replace(/^v/i, '');
    const assets: any[] = Array.isArray(data?.assets) ? data.assets : [];
    const setupAsset = pickSetupAsset(assets);
    const portableAsset = assets.find((a) => /portable.*\.exe$/i.test(String(a?.name || '')));
    const directUrl = String(setupAsset?.browser_download_url || '');

    return {
      version: tag || DEFAULT_DESKTOP_VERSION,
      downloadUrl: directUrl,
      portableDownloadUrl: String(portableAsset?.browser_download_url || ''),
      releasePageUrl: data?.html_url || fallbackPage,
      fileName: setupAsset?.name || `QUICK-BILL-Setup-${tag || DEFAULT_DESKTOP_VERSION}.exe`,
      isDirectAsset: Boolean(directUrl),
      error: directUrl ? undefined : 'No .exe asset attached to the latest GitHub Release.',
    };
  } catch {
    return {
      version: DEFAULT_DESKTOP_VERSION,
      downloadUrl: '',
      releasePageUrl: fallbackPage,
      fileName: `QUICK-BILL-Setup-${DEFAULT_DESKTOP_VERSION}.exe`,
      isDirectAsset: false,
      error: 'Unable to reach GitHub Releases right now.',
    };
  }
}
