import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { classifyGeminiError } from './billExtractionService.ts';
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
  type AskQuickBillServiceError,
  type AskQuickBillServiceResponse,
  type AskQuickBillShopSnapshot,
} from '../src/utils/askQuickBillCore.ts';

export * from '../src/utils/askQuickBillCore.ts';

export async function runAskQuickBillAssistant(params: {
  message: string;
  history?: AskQuickBillHistoryMessage[];
  snapshot: AskQuickBillShopSnapshot;
  apiKey?: string;
}): Promise<AskQuickBillServiceResponse | AskQuickBillServiceError> {
  const message = String(params.message || '').trim();
  const snapshot = params.snapshot;
  const apiKey = (params.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();

  if (!message) {
    return { ok: false, status: 400, error: 'Please enter a question for Ask Quick Bill.' };
  }

  if (!snapshot || !snapshot.shopMeta || !snapshot.shopMeta.shopName) {
    return { ok: false, status: 400, error: 'Shop context is missing.' };
  }

  if (containsRestrictedSecurityTopic(message)) {
    return {
      ok: true,
      answerText: buildSecurityRefusalText(message, snapshot.shopMeta.shopName),
      actions: [],
      usedTools: [],
      refusedForSecurity: true,
    };
  }

  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error:
        'Ask Quick Bill AI is currently unavailable because GEMINI_API_KEY is not configured on the server.',
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 12000,
    },
  });

  const safeHistory = sanitizeAskQuickBillHistory(params.history);
  const systemInstruction = buildAskQuickBillSystemInstruction(snapshot);
  let lastError: { status: number; message: string } = {
    status: 503,
    message: 'Ask Quick Bill is temporarily busy. Please try again in a moment.',
  };

  const orderedModels = getPrioritizedAskQuickBillModels();
  const requestStartedAt = Date.now();
  const MAX_TOTAL_BUDGET_MS = 26000;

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

      let response: any;
      try {
        const cfg: Record<string, any> = {
          systemInstruction,
          tools: [{ functionDeclarations: ASK_QUICK_BILL_REST_TOOLS as any }],
          abortSignal: AbortSignal.timeout(10000),
        };
        if (allowThinking) {
          cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        response = await ai.models.generateContent({
          model: modelId,
          contents,
          config: cfg,
        });
      } catch (err: any) {
        const classified = classifyGeminiError(err);
        if (classified.isThinkingParamError && allowThinking) {
          allowThinking = false;
          round -= 1;
          continue;
        }
        if (classified.fatalForRun) {
          return {
            ok: false,
            status: classified.httpStatus || 403,
            error: classified.userMessage || 'Gemini API authentication error.',
          };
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

      const fnCalls = Array.isArray(response?.functionCalls) ? response.functionCalls : [];
      const modelContent = response?.candidates?.[0]?.content;

      if (fnCalls.length === 0) {
        const finalAnswer = sanitizeAskQuickBillAnswerText(
          String(response?.text || ''),
          message,
          snapshot
        );
        return {
          ok: true,
          answerText:
            finalAnswer || buildFallbackActionAnswer(snapshot.shopMeta.shopName, collectedActions),
          actions: collectedActions,
          usedTools,
        };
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
            id: call?.id,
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
      return {
        ok: true,
        answerText: `Completed requested actions for **${snapshot.shopMeta.shopName}**.`,
        actions: collectedActions,
        usedTools,
      };
    }
  }

  return {
    ok: false,
    status: lastError.status,
    error: lastError.message,
  };
}
