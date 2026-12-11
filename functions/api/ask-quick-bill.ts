import {
  ASK_QUICK_BILL_REST_TOOLS,
  buildAskQuickBillSystemInstruction,
  buildFallbackActionAnswer,
  buildSecurityRefusalText,
  containsRestrictedSecurityTopic,
  executeToolCall,
  getPrioritizedAskQuickBillModels,
  markAskQuickBillModelCooldown,
  sanitizeAskQuickBillAnswerText,
  sanitizeAskQuickBillHistory,
  type AskQuickBillAction,
  type AskQuickBillHistoryMessage,
  type AskQuickBillShopSnapshot,
} from '../../src/utils/askQuickBillCore.ts';
import { classifyGeminiError } from '../../src/utils/billExtractionCore.ts';

interface CfAskContext {
  request: Request;
  env?: {
    GEMINI_API_KEY?: string;
    GOOGLE_GEMINI_API_KEY?: string;
    GOOGLE_API_KEY?: string;
    API_KEY?: string;
  };
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Accept,Authorization',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

export const onRequestOptions = async (): Promise<Response> => {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
};

export const onRequestPost = async (context: CfAskContext): Promise<Response> => {
  try {
    const body: any = await context.request.json().catch(() => ({}));
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    const history: AskQuickBillHistoryMessage[] = Array.isArray(body?.history) ? body.history : [];
    const snapshot: AskQuickBillShopSnapshot | undefined = body?.snapshot;

    if (!message) {
      return jsonResponse({ ok: false, error: 'Please enter a message for Ask Quick Bill.' }, 400);
    }
    if (message.length > 2000) {
      return jsonResponse(
        { ok: false, error: 'Question is too long. Please keep under 2000 characters.' },
        400
      );
    }
    if (!snapshot || typeof snapshot !== 'object' || !snapshot.shopMeta || !snapshot.shopMeta.shopName) {
      return jsonResponse({ ok: false, error: 'Missing active shop snapshot.' }, 400);
    }

    if (containsRestrictedSecurityTopic(message)) {
      return jsonResponse(
        {
          ok: true,
          answerText: buildSecurityRefusalText(message, snapshot.shopMeta.shopName),
          actions: [],
          usedTools: [],
          refusedForSecurity: true,
        },
        200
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
          ok: false,
          error:
            'Ask Quick Bill AI is currently unavailable because GEMINI_API_KEY is not configured in Cloudflare Pages Environment Variables.',
        },
        503
      );
    }

    const safeHistory = sanitizeAskQuickBillHistory(history);
    const systemInstructionText = buildAskQuickBillSystemInstruction(snapshot);
    const orderedModels = getPrioritizedAskQuickBillModels();
    const requestStartedAt = Date.now();
    const MAX_TOTAL_BUDGET_MS = 25000;

    let lastError: { status: number; message: string } = {
      status: 503,
      message: 'Ask Quick Bill is temporarily busy. Please try again in a moment.',
    };

    for (const modelId of orderedModels) {
      if (Date.now() - requestStartedAt > MAX_TOTAL_BUDGET_MS) {
        break;
      }

      const contents: any[] = [...safeHistory, { role: 'user', parts: [{ text: message }] }];
      const collectedActions: AskQuickBillAction[] = [];
      const usedTools: string[] = [];
      let allowThinking = modelId === 'gemini-4-hydrogen';
      let modelFailed = false;

      for (let round = 0; round < 5; round++) {
        if (Date.now() - requestStartedAt > MAX_TOTAL_BUDGET_MS) {
          modelFailed = true;
          lastError = {
            status: 504,
            message: 'Ask Quick Bill took too long to respond. Please try again.',
          };
          break;
        }

        let rawJson: any;
        try {
          const requestPayload: Record<string, any> = {
            systemInstruction: { parts: [{ text: systemInstructionText }] },
            tools: [{ functionDeclarations: ASK_QUICK_BILL_REST_TOOLS }],
            contents,
          };
          if (allowThinking) {
            requestPayload.generationConfig = {
              thinkingConfig: { thinkingLevel: 'LOW' },
            };
          }

          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
                'User-Agent': 'aistudio-build',
              },
              body: JSON.stringify(requestPayload),
              signal: AbortSignal.timeout(10000),
            }
          );

          rawJson = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            const err = new Error(
              rawJson?.error?.message || `Gemini API returned HTTP ${resp.status}`
            ) as any;
            err.status = resp.status;
            err.errorCode = rawJson?.error?.status;
            throw err;
          }
        } catch (err: any) {
          const classified = classifyGeminiError(err);
          if (classified.isThinkingParamError && allowThinking) {
            allowThinking = false;
            round -= 1;
            continue;
          }
          if (classified.fatalForRun) {
            return jsonResponse(
              { ok: false, error: classified.userMessage || 'Gemini API authentication error.' },
              classified.httpStatus || 403
            );
          }
          if (
            classified.category === 'rate_limited' ||
            classified.category === 'quota_exceeded' ||
            classified.category === 'timeout'
          ) {
            markAskQuickBillModelCooldown(modelId, 120_000);
          } else if (classified.category === 'unsupported_model') {
            markAskQuickBillModelCooldown(modelId, 300_000);
          }
          lastError = {
            status: classified.httpStatus || 503,
            message: classified.userMessage || 'Ask Quick Bill encountered an AI service error.',
          };
          modelFailed = true;
          break;
        }

        const modelContent = rawJson?.candidates?.[0]?.content;
        const parts = Array.isArray(modelContent?.parts) ? modelContent.parts : [];
        const fnCalls = parts
          .filter((p: any) => p && typeof p.functionCall === 'object' && p.functionCall)
          .map((p: any) => p.functionCall);

        if (fnCalls.length === 0) {
          const textOutput = sanitizeAskQuickBillAnswerText(
            parts.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join(''),
            message,
            snapshot
          );
          return jsonResponse(
            {
              ok: true,
              answerText:
                textOutput || buildFallbackActionAnswer(snapshot.shopMeta.shopName, collectedActions),
              actions: collectedActions,
              usedTools,
              refusedForSecurity: false,
            },
            200
          );
        }

        if (modelContent) {
          contents.push(modelContent);
        }

        const functionResponseParts = fnCalls.map((call: any) => {
          const fnName = String(call?.name || '');
          const fnArgs = (call?.args && typeof call.args === 'object' ? call.args : {}) as Record<
            string,
            any
          >;
          if (fnName && !usedTools.includes(fnName)) {
            usedTools.push(fnName);
          }
          const output = executeToolCall(fnName, fnArgs, snapshot, collectedActions);
          return {
            functionResponse: {
              name: fnName,
              response: { output },
            },
          };
        });

        contents.push({
          role: 'user',
          parts: functionResponseParts,
        });
      }

      if (!modelFailed) {
        return jsonResponse(
          {
            ok: true,
            answerText: `Completed requested actions for **${snapshot.shopMeta.shopName}**.`,
            actions: collectedActions,
            usedTools,
            refusedForSecurity: false,
          },
          200
        );
      }
    }

    return jsonResponse({ ok: false, error: lastError.message }, lastError.status);
  } catch (err: any) {
    return jsonResponse(
      {
        ok: false,
        error: err?.message || 'Unexpected error while running Ask Quick Bill assistant.',
      },
      500
    );
  }
};
