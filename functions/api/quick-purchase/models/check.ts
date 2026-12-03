import { runCfModelsCheck } from '../models.ts';

interface CfCheckContext {
  request: Request;
  env?: {
    GEMINI_API_KEY?: string;
  };
}

export const onRequestPost = async (context: CfCheckContext): Promise<Response> => {
  try {
    const body: any = await context.request.json().catch(() => ({}));
    const runLiveProbe = body?.runLiveProbe !== false;
    const check = await runCfModelsCheck({
      apiKey: context.env?.GEMINI_API_KEY || '',
      runLiveProbe,
    });
    return new Response(
      JSON.stringify({
        ok: true,
        ...check,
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
        error: err?.message || 'Failed to check Gemini model availability.',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
};
