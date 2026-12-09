import {
  ACTIVE_GEMINI_MODELS,
  ACTIVE_GROQ_MODELS,
  getCorsHeaders,
  getD1,
  getGeminiKeys,
  getGroqKeys,
  getSupabaseConfig,
  getTavilyKeys,
  getTurnstileSiteKey,
  isOriginAllowed,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) {
    return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  }
  const supa = getSupabaseConfig();
  const d1Ready = Boolean(getD1());
  return Response.json(
    {
      provider: 'groq+gemini',
      contextWindowTokens: 128000,
      groqReady: getGroqKeys().length > 0,
      geminiReady: getGeminiKeys().length > 0,
      webSearch: getTavilyKeys().length > 0,
      extractReady: getTavilyKeys().length > 0,
      supabaseReady: supa.ready,
      d1AuthReady: d1Ready,
      syncReady: d1Ready,
      shareReady: d1Ready,
      turnstileSiteKey: getTurnstileSiteKey(),
      authProvider: supa.ready ? 'supabase' : d1Ready ? 'd1' : 'none',
      supabaseUrl: supa.ready ? supa.url : null,
      supabaseAnonKey: supa.ready ? supa.anonKey : null,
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
