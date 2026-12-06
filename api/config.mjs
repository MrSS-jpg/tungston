import {
  ACTIVE_GEMINI_MODELS,
  ACTIVE_GROQ_MODELS,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  getCorsHeaders,
  getGeminiKeys,
  getGroqKeys,
  getTavilyKeys,
  isOriginAllowed,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) {
    return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  }
  return Response.json(
    {
      provider: 'groq+gemini',
      contextWindowTokens: 128000,
      groqReady: getGroqKeys().length > 0,
      geminiReady: getGeminiKeys().length > 0,
      webSearch: getTavilyKeys().length > 0,
      supabaseReady: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY),
      supabaseUrl: SUPABASE_URL || null,
      supabaseAnonKey: SUPABASE_ANON_KEY || null,
      models: [...ACTIVE_GROQ_MODELS, ...ACTIVE_GEMINI_MODELS].map((id) => ({ id })),
    },
    {
      headers: {
        ...cors,
        'Cache-Control': 'no-store',
      },
    }
  );
}
