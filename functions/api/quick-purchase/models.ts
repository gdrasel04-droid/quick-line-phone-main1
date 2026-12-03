import { createDefaultAiExtractionSettings } from '../../../src/utils/aiExtractionModels.ts';
import { classifyGeminiError } from '../../../src/utils/billExtractionCore.ts';
import type { AiModelAvailabilityStatus } from '../../../src/types/index.ts';

export interface CfEnv {
  GEMINI_API_KEY?: string;
  GOOGLE_GEMINI_API_KEY?: string;
  GOOGLE_API_KEY?: string;
  API_KEY?: string;
}

export function resolveCfGeminiApiKey(env?: CfEnv): string {
  return String(
    env?.GEMINI_API_KEY ||
      env?.GOOGLE_GEMINI_API_KEY ||
      env?.GOOGLE_API_KEY ||
      env?.API_KEY ||
      ''
  ).trim();
}

export interface LiveModelCheckResult {
  modelId: string;
  displayName: string;
  listedInCatalog: boolean;
  availabilityStatus: AiModelAvailabilityStatus;
  latencyMs: number | null;
  checkedAt: string;
  errorStatus: number | null;
  errorCode: string | null;
  errorMessage: string | null;
}

async function fetchGeminiCatalog(apiKey: string): Promise<Set<string>> {
  const listed = new Set<string>();
  const url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      'x-goog-api-key': apiKey,
      'User-Agent': 'aistudio-build',
    },
    signal: AbortSignal.timeout(12000),
  });
  const data: any = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data?.error?.message || `Gemini API HTTP ${resp.status}`) as any;
    err.status = resp.status;
    err.errorCode = data?.error?.status;
    throw err;
  }
  const models = Array.isArray(data?.models) ? data.models : [];
  for (const m of models) {
    const clean = String(m?.name || '').replace(/^models\//, '');
    if (clean) listed.add(clean);
  }
  return listed;
}

export async function runCfModelsCheck(params: {
  apiKey: string;
  runLiveProbe: boolean;
}) {
  const apiKey = String(params.apiKey || '').trim();
  const checkedAt = new Date().toISOString();
  const defaults = createDefaultAiExtractionSettings();

  if (!apiKey) {
    return {
      apiKeyConfigured: false,
      checkedAt,
      catalogModelIds: [] as string[],
      results: defaults.slots.map((s) => ({
        modelId: s.modelId,
        displayName: s.displayName,
        listedInCatalog: false,
        availabilityStatus: 'unavailable' as AiModelAvailabilityStatus,
        latencyMs: null,
        checkedAt,
        errorStatus: 503,
        errorCode: 'MISSING_API_KEY',
        errorMessage: 'GEMINI_API_KEY is not configured in Cloudflare Pages Environment Variables.',
      })),
    };
  }

  let listedIds: Set<string>;
  try {
    listedIds = await fetchGeminiCatalog(apiKey);
  } catch (err: any) {
    const classified = classifyGeminiError(err);
    return {
      apiKeyConfigured: classified.category !== 'invalid_api_key',
      checkedAt,
      catalogModelIds: [] as string[],
      results: defaults.slots.map((s) => ({
        modelId: s.modelId,
        displayName: s.displayName,
        listedInCatalog: false,
        availabilityStatus: 'unavailable' as AiModelAvailabilityStatus,
        latencyMs: null,
        checkedAt,
        errorStatus: classified.httpStatus,
        errorCode: classified.errorCode,
        errorMessage: classified.userMessage,
      })),
    };
  }

  const results = await Promise.all(
    defaults.slots.map(async (slot): Promise<LiveModelCheckResult> => {
      const inCatalog = listedIds.has(slot.modelId);
      if (!inCatalog) {
        return {
          modelId: slot.modelId,
          displayName: slot.displayName,
          listedInCatalog: false,
          availabilityStatus: 'unavailable',
          latencyMs: null,
          checkedAt,
          errorStatus: 404,
          errorCode: 'NOT_IN_CATALOG',
          errorMessage: `Model "${slot.modelId}" was not found in the active Gemini API catalog.`,
        };
      }

      if (!params.runLiveProbe) {
        return {
          modelId: slot.modelId,
          displayName: slot.displayName,
          listedInCatalog: true,
          availabilityStatus: 'available',
          latencyMs: null,
          checkedAt,
          errorStatus: null,
          errorCode: null,
          errorMessage: null,
        };
      }

      const t0 = Date.now();
      try {
        const generationConfig: Record<string, any> = {
          responseMimeType: 'application/json',
        };
        if (slot.modelId === 'gemini-4-hydrogen' || slot.modelId === 'gemini-3.8-flash') {
          generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
        }
        const probeResp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(slot.modelId)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
              'User-Agent': 'aistudio-build',
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: 'Return JSON {"ok":true}' }] }],
              generationConfig,
            }),
            signal: AbortSignal.timeout(12000),
          }
        );
        const probeData: any = await probeResp.json().catch(() => ({}));
        if (!probeResp.ok) {
          const err = new Error(probeData?.error?.message || `HTTP ${probeResp.status}`) as any;
          err.status = probeResp.status;
          err.errorCode = probeData?.error?.status;
          throw err;
        }
        return {
          modelId: slot.modelId,
          displayName: slot.displayName,
          listedInCatalog: true,
          availabilityStatus: 'available',
          latencyMs: Date.now() - t0,
          checkedAt,
          errorStatus: null,
          errorCode: null,
          errorMessage: null,
        };
      } catch (err: any) {
        const classified = classifyGeminiError(err);
        let status: AiModelAvailabilityStatus = 'unavailable';
        if (classified.category === 'quota_exceeded') status = 'quota_exhausted';
        else if (classified.category === 'rate_limited' || classified.category === 'timeout') {
          status = 'rate_limited';
        }
        return {
          modelId: slot.modelId,
          displayName: slot.displayName,
          listedInCatalog: true,
          availabilityStatus: status,
          latencyMs: Date.now() - t0,
          checkedAt,
          errorStatus: classified.httpStatus,
          errorCode: classified.errorCode,
          errorMessage: classified.userMessage,
        };
      }
    })
  );

  return {
    apiKeyConfigured: true,
    checkedAt,
    catalogModelIds: Array.from(listedIds).filter((id) => id.includes('gemini')),
    results,
  };
}

export const onRequestGet = async (context: { env?: CfEnv }): Promise<Response> => {
  try {
    const defaults = createDefaultAiExtractionSettings();
    const check = await runCfModelsCheck({
      apiKey: resolveCfGeminiApiKey(context.env),
      runLiveProbe: false,
    });
    return new Response(
      JSON.stringify({
        ok: true,
        apiKeyConfigured: check.apiKeyConfigured,
        checkedAt: check.checkedAt,
        defaultSlots: defaults.slots,
        liveStatus: check.results,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err?.message || 'Failed to retrieve model configuration.',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
};
