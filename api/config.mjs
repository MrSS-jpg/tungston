import {
  ACTIVE_CLOUDFLARE_MODELS,
  ACTIVE_GEMINI_MODELS,
  ACTIVE_GROQ_MODELS,
  ACTIVE_KILO_MODELS,
  ACTIVE_OPENCODE_MODELS,
  ACTIVE_OPENROUTER_MODELS,
  getAuthSecret,
  getCloudflareAi,
  getCorsHeaders,
  getD1,
  getGeminiKeys,
  getGroqKeys,
  getKiloKeys,
  getOpenCodeKeys,
  getOpenRouterKeys,
  getSupabaseConfig,
  getTavilyKeys,
  getTurnstileSiteKey,
  isOriginAllowed,
  readEnv,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) {
    return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  }
  const supa = getSupabaseConfig();
  const d1Ready = Boolean(getD1());
  const googleAuthReady = Boolean(
    d1Ready &&
      readEnv('GOOGLE_CLIENT_ID').trim() &&
      readEnv('GOOGLE_CLIENT_SECRET').trim() &&
      getAuthSecret()
  );
  const cfAiReady = Boolean(getCloudflareAi() || (readEnv('CLOUDFLARE_AI_TOKEN').trim() && readEnv('CLOUDFLARE_ACCOUNT_ID').trim()));
  return Response.json(
    {
      provider: 'jev+groq+gemini+kilo+opencode+cloudflare+openrouter',
      contextWindowTokens: 128000,
      jevAutoReady: true,
      groqReady: getGroqKeys().length > 0,
      geminiReady: getGeminiKeys().length > 0,
      kiloReady: getKiloKeys().length > 0,
      openCodeReady: getOpenCodeKeys().length > 0,
      openRouterReady: getOpenRouterKeys().length > 0,
      cloudflareAiReady: cfAiReady,
      webSearch: getTavilyKeys().length > 0,
      extractReady: getTavilyKeys().length > 0,
      supabaseReady: supa.ready,
      d1AuthReady: d1Ready,
      googleAuthReady,
      syncReady: d1Ready,
      shareReady: d1Ready,
      turnstileSiteKey: getTurnstileSiteKey(),
      authProvider: supa.ready ? 'supabase' : d1Ready ? 'd1' : 'none',
      supabaseUrl: supa.ready ? supa.url : null,
      supabaseAnonKey: supa.ready ? supa.anonKey : null,
      models: [
        'jev-auto',
        ...ACTIVE_GROQ_MODELS,
        ...ACTIVE_GEMINI_MODELS,
        ...ACTIVE_KILO_MODELS,
        ...ACTIVE_OPENCODE_MODELS,
        ...ACTIVE_OPENROUTER_MODELS,
        ...ACTIVE_CLOUDFLARE_MODELS,
      ].map((id) => ({ id })),
    },
    {
      headers: {
        ...cors,
        'Cache-Control': 'no-store',
      },
    }
  );
}
