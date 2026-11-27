import { ACTIVE_GROQ_MODELS, CORS_HEADERS, getGroqKeys, getTavilyKeys } from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler() {
  return Response.json(
    {
      provider: 'groq',
      contextWindowTokens: 128000,
      groqPoolCount: getGroqKeys().length,
      webSearch: getTavilyKeys().length > 0,
      tavilyPoolCount: getTavilyKeys().length,
      models: ACTIVE_GROQ_MODELS.map((id) => ({ id })),
    },
    {
      headers: {
        ...CORS_HEADERS,
        'Cache-Control': 'no-store',
      },
    }
  );
}
