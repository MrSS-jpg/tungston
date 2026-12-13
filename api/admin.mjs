import {
  setRuntimeEnv,
  readEnv,
  getAuthSecret,
  getClientIp,
  checkDurableRateLimit,
  getCorsHeaders,
  isOriginAllowed,
  getD1,
  getGroqKeys,
  getGeminiKeys,
  getTavilyKeys,
  getKiloKeys,
  getOpenRouterKeys,
  getCloudflareAi,
  getSupabaseConfig,
  getTurnstileSiteKey,
  sanitizeHeaderToken,
  timingSafeStringEqual,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

async function safeCount(db, table) {
  try {
    const r = await db.prepare(`SELECT count(*) AS cnt FROM ${table}`).first();
    return Number(r?.cnt || 0);
  } catch {
    return 0;
  }
}

export default async function handler(req) {
  if (req?.cfEnv) setRuntimeEnv(req.cfEnv);
  const cors = getCorsHeaders(req);

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });

  const rl = await checkDurableRateLimit(`owner_adm:${getClientIp(req)}`, 'guest');
  if (!rl.allowed) return Response.json({ error: `Admin rate limit active (${rl.reset}s).` }, { status: 429, headers: cors });

  const expectedKey = readEnv('ADMIN_DASHBOARD_KEY').trim();
  const providedKey = sanitizeHeaderToken(req.headers.get('x-admin-key'));
  if (!expectedKey || !providedKey || !timingSafeStringEqual(providedKey, expectedKey)) {
    return Response.json({ error: 'Valid owner admin key required.' }, { status: 403, headers: cors });
  }

  const db = getD1();
  const supa = getSupabaseConfig();

  const tables = db
    ? {
        users: await safeCount(db, 'users'),
        userSessions: await safeCount(db, 'user_sessions'),
        userThreads: await safeCount(db, 'user_threads'),
        userWorkState: await safeCount(db, 'user_work_state'),
        chatShares: await safeCount(db, 'chat_shares'),
        dropSlots: await safeCount(db, 'drop_slots'),
        publishedApps: await safeCount(db, 'published_apps'),
        appRecords: await safeCount(db, 'app_records'),
        revokedTokens: await safeCount(db, 'revoked_tokens'),
        authLockouts: await safeCount(db, 'auth_lockouts'),
        siteFeedback: await safeCount(db, 'site_feedback'),
      }
    : null;

  let dropSummary = { total: 0, free: 0, active: 0, slots: [] };
  if (db) {
    try {
      const now = Date.now();
      const rows = await db
        .prepare('SELECT slot_id, label, status, app_title, expires_at FROM drop_slots ORDER BY slot_id ASC')
        .all();
      const list = rows?.results || [];
      const activeList = list.filter((s) => s.status === 'active' && Number(s.expires_at) > now);
      dropSummary = {
        total: list.length,
        free: list.length - activeList.length,
        active: activeList.length,
        slots: list.map((s) => ({
          slot_id: s.slot_id,
          label: s.label,
          status: s.status === 'active' && Number(s.expires_at) > now ? 'active' : 'free',
          app_title: s.app_title || '',
          expires_at: Number(s.expires_at) || null,
        })),
      };
    } catch {}
  }

  return Response.json(
    {
      ok: true,
      timestamp: Date.now(),
      auth: {
        activeProvider: supa.ready ? 'supabase' : db ? 'd1' : 'none',
        supabaseReady: supa.ready,
        d1Ready: Boolean(db),
        googleAuthReady: Boolean(db && readEnv('GOOGLE_CLIENT_ID').trim() && readEnv('GOOGLE_CLIENT_SECRET').trim() && getAuthSecret()),
        turnstileActive: Boolean(getTurnstileSiteKey() && readEnv('TURNSTILE_SECRET_KEY')),
      },
      pools: {
        groqKeyCount: getGroqKeys().length,
        geminiKeyCount: getGeminiKeys().length,
        tavilyKeyCount: getTavilyKeys().length,
        kiloKeyCount: getKiloKeys().length,
        openRouterKeyCount: getOpenRouterKeys().length,
        cloudflareAiReady: Boolean(getCloudflareAi() || readEnv('CLOUDFLARE_AI_TOKEN').trim()),
        dropEngine: readEnv('DROP_ENGINE').trim().toLowerCase() === 'vercel' ? 'vercel' : 'cloudflare',
        vercelTeamConfigured: Boolean(readEnv('VERCEL_TEAM_ID')),
      },
      tables,
      dropSummary,
    },
    { status: 200, headers: { ...cors, 'Cache-Control': 'no-store' } }
  );
}
