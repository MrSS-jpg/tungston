import { ACTIVE_GROQ_MODELS, getCorsHeaders, getGroqKeys, getTavilyKeys, isOriginAllowed } from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) {
    return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  }
  return Response.json(
    {
      provider: 'groq',
      contextWindowTokens: 128000,
      groqReady: getGroqKeys().length > 0,
      webSearch: getTavilyKeys().length > 0,
      models: ACTIVE_GROQ_MODELS.map((id) => ({ id })),
    },
    {
      headers: {
        ...cors,
        'Cache-Control': 'no-store',
      },
    }
  );
}
