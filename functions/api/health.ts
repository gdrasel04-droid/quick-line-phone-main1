interface CfContext {
  env?: {
    GEMINI_API_KEY?: string;
  };
}

export const onRequestGet = async (context: CfContext): Promise<Response> => {
  const configured = Boolean(String(context.env?.GEMINI_API_KEY || '').trim());
  return new Response(
    JSON.stringify({
      ok: true,
      service: 'quick-bill-api-cf',
      geminiConfigured: configured,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
};
