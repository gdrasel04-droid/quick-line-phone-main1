import type { AiExtractionAttemptRecord } from '../../../src/utils/aiExtractionModels.ts';
import {
  BILL_EXTRACTION_PROMPT,
  BILL_EXTRACTION_REST_SCHEMA,
  buildFailureSummary,
  classifyGeminiError,
  isGemini4SeriesModel,
  parseAndValidateBillJson,
  parseIncomingBillFiles,
  resolveOrderedModelsFromPreferences,
  type ClassifiedErrorCategory,
} from '../../../src/utils/billExtractionCore.ts';

interface CfExtractContext {
  request: Request;
  env?: {
    GEMINI_API_KEY?: string;
    GOOGLE_GEMINI_API_KEY?: string;
    GOOGLE_API_KEY?: string;
    API_KEY?: string;
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const onRequestPost = async (context: CfExtractContext): Promise<Response> => {
  try {
    const body: any = await context.request.json().catch(() => ({}));
    const parsedFiles = parseIncomingBillFiles(body);
    if ('error' in parsedFiles) {
      return jsonResponse(
        {
          error: parsedFiles.error,
          errorCategory: 'bad_request',
          attempts: [],
        },
        parsedFiles.status
      );
    }

    const apiKey = String(
      context.env?.GEMINI_API_KEY ||
        context.env?.GOOGLE_GEMINI_API_KEY ||
        context.env?.GOOGLE_API_KEY ||
        context.env?.API_KEY ||
        ''
    ).trim();
    if (!apiKey) {
      return jsonResponse(
        {
          error:
            'Bill extraction AI is unavailable because GEMINI_API_KEY is not configured in Cloudflare Pages Environment Variables. Set GEMINI_API_KEY in Cloudflare (Production & Preview) and redeploy, or use Attach File Only (Manual Entry).',
          errorCategory: 'invalid_api_key',
          attempts: [],
        },
        503
      );
    }

    const orderedModels = resolveOrderedModelsFromPreferences(body?.modelPreferences);
    if (orderedModels.length === 0) {
      return jsonResponse(
        {
          error:
            'No Gemini AI models are currently enabled or remaining for bill extraction. Enable a model in AI Model Settings or use Attach File Only (Manual Entry).',
          errorCategory: 'unsupported_model',
          attempts: [],
        },
        400
      );
    }

    const timeoutMsPerModel = orderedModels.length === 1 ? 45000 : 35000;
    const attempts: AiExtractionAttemptRecord[] = [];
    let lastErrorCategory: ClassifiedErrorCategory = 'unknown';

    for (let idx = 0; idx < orderedModels.length; idx++) {
      const slot = orderedModels[idx];
      const fallbackUsed = idx > 0;
      const attemptStart = Date.now();
      let allowThinking = true;
      const maxAttemptsForThisModel = orderedModels.length === 1 ? 2 : 1;

      for (let subTry = 0; subTry < 2; subTry++) {
        try {
          const generationConfig: Record<string, any> = {
            responseMimeType: 'application/json',
            responseSchema: BILL_EXTRACTION_REST_SCHEMA,
          };
          if (!isGemini4SeriesModel(slot.modelId)) {
            generationConfig.temperature = 0;
          }
          if (
            allowThinking &&
            (slot.modelId === 'gemini-4-hydrogen' || slot.modelId === 'gemini-3.8-flash')
          ) {
            generationConfig.thinkingConfig = {
              thinkingLevel: 'LOW',
            };
          }

          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(slot.modelId)}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
                'User-Agent': 'aistudio-build',
              },
              body: JSON.stringify({
                contents: [
                  {
                    role: 'user',
                    parts: [
                      ...parsedFiles.inlineParts,
                      { text: BILL_EXTRACTION_PROMPT },
                    ],
                  },
                ],
                generationConfig,
              }),
              signal: AbortSignal.timeout(timeoutMsPerModel),
            }
          );

          const rawJson: any = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            const err = new Error(
              rawJson?.error?.message || `Gemini API returned HTTP ${resp.status}`
            ) as any;
            err.status = resp.status;
            err.errorCode = rawJson?.error?.status;
            throw err;
          }

          const parts = rawJson?.candidates?.[0]?.content?.parts;
          const textOutput = Array.isArray(parts)
            ? parts.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('')
            : '';

          const parsed = parseAndValidateBillJson(
            textOutput,
            parsedFiles.inlineParts.length,
            slot,
            fallbackUsed,
            [
              ...attempts,
              {
                modelId: slot.modelId,
                displayName: slot.displayName,
                slotId: slot.slotId,
                status: 'success',
                durationMs: Date.now() - attemptStart,
              },
            ],
            rawJson?.usageMetadata
          );

          if (parsed.ok && 'data' in parsed) {
            return jsonResponse(parsed.data, 200);
          }

          attempts.push({
            modelId: slot.modelId,
            displayName: slot.displayName,
            slotId: slot.slotId,
            status: 'failed',
            durationMs: Date.now() - attemptStart,
            errorCategory: 'empty_or_unreadable',
            errorCode: 'EMPTY_OR_INVALID_JSON',
            errorStatus: 502,
            errorMessage: 'reason' in parsed ? parsed.reason : 'Model returned invalid response.',
          });
          lastErrorCategory = 'empty_or_unreadable';
          break;
        } catch (err: any) {
          const classified = classifyGeminiError(err);

          if (classified.isThinkingParamError && allowThinking && subTry === 0) {
            allowThinking = false;
            continue;
          }

          if (
            subTry + 1 < maxAttemptsForThisModel &&
            classified.retryableSameModel &&
            !classified.fatalForRun
          ) {
            await sleep(500);
            continue;
          }

          attempts.push({
            modelId: slot.modelId,
            displayName: slot.displayName,
            slotId: slot.slotId,
            status: 'failed',
            durationMs: Date.now() - attemptStart,
            errorCategory: classified.category,
            errorCode: classified.errorCode,
            errorStatus: classified.httpStatus,
            errorMessage: classified.userMessage,
          });
          lastErrorCategory = classified.category;

          if (classified.fatalForRun) {
            return jsonResponse(
              {
                error: classified.userMessage,
                errorCategory: classified.category,
                attempts,
              },
              classified.httpStatus
            );
          }

          break;
        }
      }
    }

    const summary = buildFailureSummary(attempts, lastErrorCategory);
    return jsonResponse(
      {
        error: summary.error,
        errorCategory: summary.errorCategory,
        attempts: summary.attempts,
      },
      summary.status
    );
  } catch (err: any) {
    return jsonResponse(
      {
        error: err?.message || 'Unexpected error while extracting supplier bill details.',
        errorCategory: 'unknown',
        attempts: [],
      },
      500
    );
  }
};
