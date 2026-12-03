export interface DesktopReleaseConfig {
  version: string;
  githubRepo: string; // e.g. "owner/repo"
  setupExePrefix: string;
  portableExePrefix: string;
}

const DESKTOP_REPO_STORAGE_KEY = 'quickbill_github_release_repo_v1';

export const DEFAULT_DESKTOP_VERSION = '1.0.0';

export function getConfiguredGithubRepo(): string {
  const envRepo = String((import.meta as any).env?.VITE_GITHUB_REPO || '').trim();
  if (envRepo && envRepo.includes('/')) {
    return envRepo.replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = String(localStorage.getItem(DESKTOP_REPO_STORAGE_KEY) || '').trim();
      if (saved && saved.includes('/')) {
        return saved.replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
      }
    } catch {
      // ignore
    }
  }
  return '';
}

export function saveConfiguredGithubRepo(repo: string): string {
  const clean = String(repo || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (typeof localStorage !== 'undefined') {
    try {
      if (clean) localStorage.setItem(DESKTOP_REPO_STORAGE_KEY, clean);
      else localStorage.removeItem(DESKTOP_REPO_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return clean;
}

export function getGithubReleasesPageUrl(repoOverride?: string): string {
  const repo = (repoOverride || getConfiguredGithubRepo()).trim();
  if (!repo) return '';
  return `https://github.com/${repo}/releases/latest`;
}

export async function fetchLatestDesktopReleaseAsset(repoOverride?: string): Promise<{
  version: string;
  downloadUrl: string;
  releasePageUrl: string;
  fileName: string;
} | null> {
  const repo = (repoOverride || getConfiguredGithubRepo()).trim();
  if (!repo || !repo.includes('/')) return null;
  const fallbackPage = `https://github.com/${repo}/releases/latest`;

  try {
    const resp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!resp.ok) {
      return {
        version: DEFAULT_DESKTOP_VERSION,
        downloadUrl: fallbackPage,
        releasePageUrl: fallbackPage,
        fileName: `QUICK-BILL-Setup-${DEFAULT_DESKTOP_VERSION}.exe`,
      };
    }
    const data: any = await resp.json();
    const tag = String(data?.tag_name || DEFAULT_DESKTOP_VERSION).replace(/^v/i, '');
    const assets: any[] = Array.isArray(data?.assets) ? data.assets : [];
    const setupAsset =
      assets.find((a) => /setup.*\.exe$/i.test(String(a?.name || ''))) ||
      assets.find((a) => /\.exe$/i.test(String(a?.name || '')));
    return {
      version: tag || DEFAULT_DESKTOP_VERSION,
      downloadUrl: setupAsset?.browser_download_url || data?.html_url || fallbackPage,
      releasePageUrl: data?.html_url || fallbackPage,
      fileName: setupAsset?.name || `QUICK-BILL-Setup-${tag || DEFAULT_DESKTOP_VERSION}.exe`,
    };
  } catch {
    return {
      version: DEFAULT_DESKTOP_VERSION,
      downloadUrl: fallbackPage,
      releasePageUrl: fallbackPage,
      fileName: `QUICK-BILL-Setup-${DEFAULT_DESKTOP_VERSION}.exe`,
    };
  }
}
