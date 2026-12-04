interface CfContext {
  request: Request;
  env?: {
    GITHUB_RELEASE_REPO?: string;
    VITE_GITHUB_REPO?: string;
    GITHUB_TOKEN?: string;
  };
}

function normalizeGithubRepo(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  return `${parts[0]}/${parts[1]}`;
}

function pickSetupAsset(
  assets: Array<{ name?: string; browser_download_url?: string; url?: string }>
) {
  return (
    assets.find((a) => /^QUICK-BILL-Setup-.*\.exe$/i.test(String(a?.name || ''))) ||
    assets.find((a) => /setup.*\.exe$/i.test(String(a?.name || ''))) ||
    assets.find((a) => /\.exe$/i.test(String(a?.name || '')) && !/portable/i.test(String(a?.name || ''))) ||
    assets.find((a) => /\.exe$/i.test(String(a?.name || '')))
  );
}

async function resolveViaGithubHtml(repo: string) {
  const latestUrl = `https://github.com/${repo}/releases/latest`;
  const headResp = await fetch(latestUrl, {
    method: 'GET',
    redirect: 'follow',
    headers: { 'User-Agent': 'QuickBill-Release-Resolver/1.0' },
  });
  if (!headResp.ok) return null;

  const finalUrl = headResp.url || latestUrl;
  const tagMatch = finalUrl.match(/\/releases\/tag\/([^/?#]+)/i);
  const tagName = tagMatch ? decodeURIComponent(tagMatch[1]) : '';
  if (!tagName) return null;

  const expandedUrl = `https://github.com/${repo}/releases/expanded_assets/${encodeURIComponent(tagName)}`;
  const expResp = await fetch(expandedUrl, {
    headers: { 'User-Agent': 'QuickBill-Release-Resolver/1.0' },
  });
  if (!expResp.ok) return null;

  const html = await expResp.text();
  const hrefMatches = Array.from(
    html.matchAll(/href="(\/[^"]+\/releases\/download\/[^"]+\.exe)"/gi)
  );
  const assets = hrefMatches.map((m) => {
    const relPath = m[1];
    const fileName = decodeURIComponent(relPath.split('/').pop() || '');
    return {
      name: fileName,
      browser_download_url: `https://github.com${relPath}`,
    };
  });

  const setup = pickSetupAsset(assets);
  if (!setup?.browser_download_url) return null;

  const portable = assets.find((a) => /portable.*\.exe$/i.test(a.name));
  return {
    ok: true,
    version: tagName.replace(/^v/i, ''),
    fileName: setup.name,
    downloadUrl: setup.browser_download_url,
    portableDownloadUrl: portable?.browser_download_url || '',
    releasePageUrl: finalUrl,
    isDirectAsset: true,
  };
}

export const onRequestGet = async (context: CfContext): Promise<Response> => {
  const url = new URL(context.request.url);
  const rawRepo =
    url.searchParams.get('repo') ||
    context.env?.GITHUB_RELEASE_REPO ||
    context.env?.VITE_GITHUB_REPO ||
    'gdrasel04-droid/quick-line-phone-main1';
  const repo = normalizeGithubRepo(rawRepo);

  if (!repo) {
    return new Response(
      JSON.stringify({ ok: false, error: 'GitHub repository is not configured.' }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'QuickBill-Release-Resolver/1.0',
  };
  const token = String(context.env?.GITHUB_TOKEN || '').trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const apiResp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers,
    });

    if (apiResp.ok) {
      const data: any = await apiResp.json();
      const tag = String(data?.tag_name || '').replace(/^v/i, '');
      const assets: any[] = Array.isArray(data?.assets) ? data.assets : [];
      const setup = pickSetupAsset(assets);
      const portable = assets.find((a) => /portable.*\.exe$/i.test(String(a?.name || '')));

      let downloadUrl = String(setup?.browser_download_url || '');
      // If private repo with GITHUB_TOKEN, obtain a temporary signed direct download URL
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
        } catch {
          // keep browser_download_url
        }
      }

      if (downloadUrl) {
        return new Response(
          JSON.stringify({
            ok: true,
            version: tag || '1.0.0',
            fileName: setup?.name || `QUICK-BILL-Setup-${tag || '1.0.0'}.exe`,
            downloadUrl,
            portableDownloadUrl: portable?.browser_download_url || '',
            releasePageUrl: data?.html_url || `https://github.com/${repo}/releases/latest`,
            isDirectAsset: true,
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
          }
        );
      }
    }

    // Fallback: resolve public release via GitHub HTML expanded_assets (bypasses GitHub API rate limits)
    const htmlResolved = await resolveViaGithubHtml(repo);
    if (htmlResolved) {
      return new Response(JSON.stringify(htmlResolved), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    return new Response(
      JSON.stringify({
        ok: false,
        error:
          apiResp.status === 404
            ? 'No published public GitHub Release (.exe) found yet, or the repository is private.'
            : `Unable to resolve latest release asset (HTTP ${apiResp.status}).`,
        releasePageUrl: `https://github.com/${repo}/releases/latest`,
        isDirectAsset: false,
      }),
      {
        status: 404,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err?.message || 'Failed to resolve GitHub Release asset.',
        releasePageUrl: `https://github.com/${repo}/releases/latest`,
        isDirectAsset: false,
      }),
      {
        status: 502,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  }
};
