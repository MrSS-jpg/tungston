/**
 * Tungston Element 74 — Zero-Dependency Edge Runtime Core
 * Shared Groq LPU Pool, Tavily Search Pool, Supabase Auth Verifier, & Sliding-Window Limiter
 */

let runtimeEnv = null;

export function setRuntimeEnv(env) {
  if (env) runtimeEnv = env;
}

export function readEnv(key, envOverride) {
  const src = envOverride || runtimeEnv;
  if (src && src[key] !== undefined && src[key] !== null) return String(src[key]);
  if (typeof process !== 'undefined' && process.env && process.env[key] !== undefined) {
    return String(process.env[key]);
  }
  return '';
}

export function getD1(envOverride) {
  const src = envOverride || runtimeEnv;
  return src && src.DB && typeof src.DB.prepare === 'function' ? src.DB : null;
}

export function getCloudflareAi(envOverride) {
  const src = envOverride || runtimeEnv;
  return src && src.AI && typeof src.AI.run === 'function' ? src.AI : null;
}

export function getSupabaseConfig(envOverride) {
  const url = (readEnv('SUPABASE_URL', envOverride) || readEnv('NEXT_PUBLIC_SUPABASE_URL', envOverride)).trim();
  const anonKey = (readEnv('SUPABASE_ANON_KEY', envOverride) || readEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', envOverride)).trim();
  return { url, anonKey, ready: Boolean(url && anonKey) };
}

export function getTurnstileSiteKey(envOverride) {
  return readEnv('TURNSTILE_SITE_KEY', envOverride).trim() || null;
}

export function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Validates generated HTML apps against external form phishing and meta redirects.
 */
export function validatePublishableHtml(htmlCode) {
  if (!/<(?:!doctype\s+html|html)\b/i.test(htmlCode)) {
    return 'Frontend must be a valid HTML document starting with <!DOCTYPE html> or <html>.';
  }
  if (
    /<(?:form|button|input)\b[^>]*(?:form)?action\s*=\s*["']?\s*(?:https?:|\/\/|javascript:|data:)/i.test(htmlCode)
    || /<meta\b[^>]*http-equiv\s*=\s*["']?refresh\b/i.test(htmlCode)
  ) {
    return 'External redirects and cross-origin form submissions are blocked for security.';
  }
  return null;
}

let ensuredPubD1Ref = null;

export async function ensurePublishedAppsSchema(db) {
  if (!db || ensuredPubD1Ref === db) return;
  const stmts = [
    "CREATE TABLE IF NOT EXISTS published_apps (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT 'Tungston App', html_code TEXT NOT NULL, created_at INTEGER NOT NULL, is_showcase INTEGER NOT NULL DEFAULT 0, prompt_hint TEXT DEFAULT '');",
    'CREATE TABLE IF NOT EXISTS published_app_meta (app_id TEXT PRIMARY KEY, admin_key TEXT NOT NULL, creator_id TEXT);',
    'CREATE TABLE IF NOT EXISTS app_records (id TEXT PRIMARY KEY, app_id TEXT NOT NULL, collection TEXT NOT NULL, data_json TEXT NOT NULL, created_at INTEGER NOT NULL);',
    'CREATE INDEX IF NOT EXISTS idx_app_records_app_col_time ON app_records (app_id, collection, created_at DESC);',
    'CREATE INDEX IF NOT EXISTS idx_app_records_app_time ON app_records (app_id, created_at DESC);',
  ];
  if (typeof db.batch === 'function') {
    await db.batch(stmts.map((s) => db.prepare(s)));
  } else {
    for (const s of stmts) await db.prepare(s).run();
  }
  try { await db.prepare('ALTER TABLE published_apps ADD COLUMN is_showcase INTEGER NOT NULL DEFAULT 0').run(); } catch {}
  try { await db.prepare("ALTER TABLE published_apps ADD COLUMN prompt_hint TEXT DEFAULT ''").run(); } catch {}
  try { await db.prepare('CREATE INDEX IF NOT EXISTS idx_pub_apps_showcase ON published_apps (is_showcase, created_at DESC)').run(); } catch {}
  ensuredPubD1Ref = db;
}

function makePubSlug(len = 7) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function makeHexSecret(lenBytes = 16) {
  const bytes = crypto.getRandomValues(new Uint8Array(lenBytes));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function savePublishedAppToD1(db, { title, htmlCode, creatorId = null, showcase = false, promptHint = '' }) {
  await ensurePublishedAppsSchema(db);
  let slug = makePubSlug(7);
  for (let i = 0; i < 5; i++) {
    const exists = await db.prepare('SELECT id FROM published_apps WHERE id = ?').bind(slug).first();
    if (!exists) break;
    slug = makePubSlug(7);
  }
  const adminKey = makeHexSecret(16);
  const cleanTitle = String(title || 'Tungston App').trim().slice(0, 80) || 'Tungston App';
  const cleanHint = String(promptHint || '').trim().slice(0, 180);

  await db
    .prepare('INSERT INTO published_apps (id, title, html_code, created_at, is_showcase, prompt_hint) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(slug, cleanTitle, htmlCode, Date.now(), showcase ? 1 : 0, cleanHint)
    .run();
  await db
    .prepare('INSERT OR REPLACE INTO published_app_meta (app_id, admin_key, creator_id) VALUES (?, ?, ?)')
    .bind(slug, adminKey, creatorId || null)
    .run();

  return { id: slug, title: cleanTitle, adminKey };
}

/**
 * Verifies a Cloudflare Turnstile response token when TURNSTILE_SECRET_KEY is configured.
 */
export async function verifyTurnstileToken(token, remoteIp, envOverride) {
  const secret = readEnv('TURNSTILE_SECRET_KEY', envOverride).trim();
  if (!secret) return { ok: true, bypassed: true };
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanToken || cleanToken.length > 2048) {
    return { ok: false, error: 'Please complete the quick human verification check.' };
  }
  try {
    const body = new URLSearchParams({ secret, response: cleanToken });
    if (remoteIp && remoteIp !== 'unknown') body.set('remoteip', remoteIp);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(5000),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success) return { ok: true };
    return { ok: false, error: 'Human verification failed or expired. Please try again.' };
  } catch {
    return { ok: false, error: 'Could not verify human check right now. Please retry.' };
  }
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://tungston.pages.dev',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-byok-key, x-byok-provider, x-tavily-key, x-admin-key',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
};

const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/tungston\.pages\.dev$/i,
  /^https:\/\/[a-z0-9-]+\.tungston\.pages\.dev$/i,
  /^https:\/\/tungston\.saisaran-llt723\.workers\.dev$/i,
  /^https:\/\/tungston-hazel\.vercel\.app$/i,
];

function isLoopbackHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

export function isOriginAllowed(req) {
  const origin = req?.headers?.get('origin');
  const secFetchSite = (req?.headers?.get('sec-fetch-site') || '').toLowerCase();
  if (!origin) {
    // Reject cross-site browser requests that omit Origin
    if (secFetchSite === 'cross-site') return false;
    return true;
  }
  try {
    const oUrl = new URL(origin);
    if (req?.url) {
      const rUrl = new URL(req.url);
      if (oUrl.origin === rUrl.origin) return true;
      // Only trust loopback browser origins when the request itself targets loopback dev
      if (oUrl.protocol === 'http:' && isLoopbackHost(oUrl.hostname) && isLoopbackHost(rUrl.hostname)) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return ALLOWED_ORIGIN_PATTERNS.some((rx) => rx.test(origin));
}

export function getCorsHeaders(req) {
  const origin = req?.headers?.get('origin');
  if (origin && isOriginAllowed(req)) {
    return { ...CORS_HEADERS, 'Access-Control-Allow-Origin': origin };
  }
  const { 'Access-Control-Allow-Origin': _omit, ...noCorsOrigin } = CORS_HEADERS;
  return noCorsOrigin;
}

const ALLOWED_BYOK_PROVIDERS = new Set(['groq', 'openrouter', 'cerebras', 'gemini']);

export function sanitizeHeaderToken(raw) {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256) return undefined;
  // Prevent CR/LF or non-printable HTTP header injection
  if (/[\r\n\x00-\x1f\x7f]/.test(trimmed)) return undefined;
  return trimmed;
}

export function isValidByokKeyFormat(key, provider) {
  if (!key || typeof key !== 'string' || /\s/.test(key) || key.length < 20 || key.length > 256) return false;
  if (provider === 'groq') return key.startsWith('gsk_') && key.length >= 24;
  if (provider === 'gemini') return (key.startsWith('AIza') || key.startsWith('AQ.')) && key.length >= 24;
  if (provider === 'tavily') return key.startsWith('tvly-') && key.length >= 20;
  return true;
}

export function sanitizeByokProvider(raw) {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : 'groq';
  return ALLOWED_BYOK_PROVIDERS.has(clean) ? clean : 'groq';
}

const groqCooldowns = new Map();
const tavilyCooldowns = new Map();
const geminiCooldowns = new Map();
const openrouterCooldowns = new Map();
let groqIdx = 0;
let tavilyIdx = 0;
let geminiIdx = 0;
let openrouterIdx = 0;

// In-memory sliding-window burst + quota store
const rateStore = new Map();

function cleanIpCandidate(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 64) return '';
  return /^[0-9a-fA-F:.%]+$/.test(trimmed) ? trimmed : '';
}

export function getClientIp(req) {
  // Prefer Cloudflare / Vercel edge-verified IP headers; never trust spoofable X-Real-IP over edge headers
  if (req.headers.get('cf-ray') || getD1()) {
    const cfIp = cleanIpCandidate(req.headers.get('cf-connecting-ip'));
    if (cfIp) return cfIp;
  }
  const vercelChain = req.headers.get('x-vercel-forwarded-for');
  if (vercelChain) {
    const first = cleanIpCandidate(vercelChain.split(',')[0]);
    if (first) return first;
  }
  const realIp = cleanIpCandidate(req.headers.get('x-real-ip'));
  if (realIp) return realIp;
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const tail = cleanIpCandidate(xff.split(',').pop());
    if (tail) return tail;
  }
  return '127.0.0.1';
}

function b64UrlEncode(bytes) {
  let bin = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function getAuthSecret() {
  // Never fall back to third-party AI provider API keys for JWT HMAC signing
  return (
    readEnv('AUTH_JWT_SECRET') ||
    readEnv('SUPABASE_JWT_SECRET') ||
    readEnv('SUPABASE_SERVICE_ROLE_KEY') ||
    ''
  ).slice(0, 128);
}

export async function signD1Jwt(payload) {
  const secret = getAuthSecret();
  if (!secret) throw new Error('AUTH_JWT_SECRET not configured');
  const headerB64 = b64UrlEncode(new TextEncoder().encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const bodyB64 = b64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const data = `${headerB64}.${bodyB64}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return `${data}.${b64UrlEncode(new Uint8Array(sig))}`;
}

export async function verifyD1Jwt(token) {
  const secret = getAuthSecret();
  if (!secret || !token || typeof token !== 'string' || token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, bodyB64, sigB64] = parts;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64UrlDecode(headerB64)));
    if (header?.alg !== 'HS256' || header?.typ !== 'JWT') return null;

    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      b64UrlDecode(sigB64),
      new TextEncoder().encode(`${headerB64}.${bodyB64}`)
    );
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64UrlDecode(bodyB64)));
    if (
      !payload?.sub ||
      typeof payload.sub !== 'string' ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp) ||
      Date.now() / 1000 > payload.exp
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function revokeD1Token(jti, exp) {
  const db = getD1();
  if (!db || !jti) return;
  try {
    await db
      .prepare('CREATE TABLE IF NOT EXISTS revoked_tokens (jti TEXT PRIMARY KEY, exp INTEGER NOT NULL);')
      .run();
    const safeExp = typeof exp === 'number' && Number.isFinite(exp) ? Math.floor(exp) : Math.floor(Date.now() / 1000) + 1209600;
    await db.prepare('INSERT OR REPLACE INTO revoked_tokens (jti, exp) VALUES (?, ?)').bind(String(jti).slice(0, 128), safeExp).run();
    await db.prepare('DELETE FROM revoked_tokens WHERE exp < ?').bind(Math.floor(Date.now() / 1000)).run();
  } catch {}
}

export async function verifySupabaseUser(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token === 'guest' || token === 'undefined') return null;

  const supa = getSupabaseConfig();
  if (supa.ready) {
    try {
      const res = await fetch(`${supa.url}/auth/v1/user`, {
        headers: {
          apikey: supa.anonKey,
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) return null;
      const user = await res.json();
      return user?.id ? { ...user, provider: 'supabase' } : null;
    } catch {
      return null;
    }
  }

  const db = getD1();
  if (db) {
    const claims = await verifyD1Jwt(token);
    if (!claims?.sub) return null;
    try {
      if (claims.jti) {
        try {
          const rev = await db.prepare('SELECT jti FROM revoked_tokens WHERE jti = ?').bind(claims.jti).first();
          if (rev) return null;
        } catch {}
      }
      const row = await db.prepare('SELECT id, email FROM users WHERE id = ?').bind(claims.sub).first();
      return row?.id
        ? { id: row.id, email: row.email, email_confirmed_at: 'verified', provider: 'd1', jti: claims.jti || null, exp: claims.exp }
        : null;
    } catch {
      return null;
    }
  }

  return null;
}

export function checkRateLimit(clientId, tier = 'guest') {
  const now = Date.now();
  const limitMax = tier === 'authenticated' ? 100 : 25;
  const windowMs = tier === 'authenticated' ? 3_600_000 : 900_000;
  const minIntervalMs = 1200;

  if (rateStore.size > 4000) {
    for (const [k, v] of rateStore.entries()) {
      if (!v.lastRequest || now - v.lastRequest > 3_600_000) rateStore.delete(k);
    }
    if (rateStore.size > 4000) rateStore.clear();
  }

  let rec = rateStore.get(clientId);
  if (!rec) {
    rec = { timestamps: [], lastRequest: 0 };
    rateStore.set(clientId, rec);
  }

  if (rec.lastRequest && now - rec.lastRequest < minIntervalMs) {
    return {
      allowed: false,
      reason: 'burst',
      limit: limitMax,
      remaining: Math.max(0, limitMax - rec.timestamps.length),
      reset: 2,
    };
  }

  rec.timestamps = rec.timestamps.filter((t) => now - t < windowMs);
  if (rec.timestamps.length >= limitMax) {
    const oldest = rec.timestamps[0];
    return {
      allowed: false,
      reason: 'quota',
      limit: limitMax,
      remaining: 0,
      reset: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    };
  }

  rec.timestamps.push(now);
  rec.lastRequest = now;
  return { allowed: true, limit: limitMax, remaining: limitMax - rec.timestamps.length, reset: 0 };
}

function parseKeys(combinedEnv, numberedPrefix, singleEnv, requiredPrefixes) {
  const prefixes = Array.isArray(requiredPrefixes) ? requiredPrefixes : [requiredPrefixes];
  const raw = [];
  if (combinedEnv) {
    for (const part of combinedEnv.split(/[\s,;]+/)) raw.push(part);
  }
  for (let i = 1; i <= 25; i++) raw.push(readEnv(`${numberedPrefix}_${i}`));
  raw.push(singleEnv);

  return Array.from(
    new Set(
      raw
        .map((k) => k?.trim())
        .filter((k) => Boolean(k && k.length > 16 && prefixes.some((p) => k.startsWith(p))))
    )
  );
}

export function getGroqKeys() {
  return parseKeys(readEnv('GROQ_API_KEYS'), 'GROQ_API_KEY', readEnv('GROQ_API_KEY'), 'gsk_');
}

export function getTavilyKeys() {
  return parseKeys(readEnv('TAVILY_API_KEYS'), 'TAVILY_API_KEY', readEnv('TAVILY_API_KEY'), 'tvly-');
}

export function getGeminiKeys() {
  return parseKeys(
    readEnv('GEMINI_API_KEYS') || readEnv('GOOGLE_API_KEYS'),
    'GEMINI_API_KEY',
    readEnv('GEMINI_API_KEY') || readEnv('GOOGLE_API_KEY'),
    ['AIza', 'AQ.']
  );
}

export function getOpenRouterKeys() {
  return parseKeys(
    readEnv('OPENROUTER_API_KEYS'),
    'OPENROUTER_API_KEY',
    readEnv('OPENROUTER_API_KEY'),
    'sk-or-'
  );
}

function getOrderedKeys(keys, cooldownMap, poolType) {
  if (!keys.length) return [];
  const now = Date.now();
  for (const [k, exp] of cooldownMap.entries()) {
    if (now > exp) cooldownMap.delete(k);
  }

  const idx = poolType === 'groq'
    ? groqIdx++
    : poolType === 'gemini'
      ? geminiIdx++
      : poolType === 'openrouter'
        ? openrouterIdx++
        : tavilyIdx++;
  const start = idx % keys.length;
  const ordered = [];
  for (let i = 0; i < keys.length; i++) ordered.push(keys[(start + i) % keys.length]);

  const healthy = ordered.filter((k) => !cooldownMap.has(k));
  const throttled = ordered.filter((k) => cooldownMap.has(k));
  return [...healthy, ...throttled];
}

export const ACTIVE_GROQ_MODELS = ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b'];
export const ACTIVE_GEMINI_MODELS = [
  'gemini-3-flash-preview',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
];
export const ACTIVE_CLOUDFLARE_MODELS = ['@cf/zai-org/glm-4.7-flash', '@cf/meta/llama-3.2-3b-instruct'];
export const ACTIVE_OPENROUTER_MODELS = ['openrouter/free'];

const MODEL_ALIASES = {
  'qwen-2.5-72b': 'qwen/qwen3.8-27b',
  'qwen-27b': 'qwen/qwen3.8-27b',
  'qwen/qwen3.8-27b': 'qwen/qwen3.8-27b',
  'llama-3.3-70b': 'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
  'gpt-120b': 'openai/gpt-oss-120b',
  'openai/gpt-oss-120b': 'openai/gpt-oss-120b',
  'gpt-20b': 'openai/gpt-oss-20b',
  'openai/gpt-oss-20b': 'openai/gpt-oss-20b',
  'gemini-2.5-flash': 'gemini-3-flash-preview',
  'gemini-2.5-flash-lite': 'gemini-flash-lite-latest',
  'gemini-3-flash': 'gemini-3-flash-preview',
  'gemini-3-flash-preview': 'gemini-3-flash-preview',
  'gemini-flash-lite': 'gemini-flash-lite-latest',
  'gemini-flash-lite-latest': 'gemini-flash-lite-latest',
  'gemini-flash': 'gemini-flash-latest',
  'gemini-flash-latest': 'gemini-flash-latest',
};

export function isGeminiModel(requested) {
  if (!requested) return false;
  const trimmed = requested.trim().toLowerCase();
  return trimmed.startsWith('gemini');
}

export function isCloudflareAiModel(requested) {
  if (!requested) return false;
  return requested.trim().startsWith('@cf/');
}

export function isOpenRouterModel(requested) {
  if (!requested) return false;
  const trimmed = requested.trim().toLowerCase();
  return trimmed === 'openrouter/free';
}

export function resolveGroqModel(requested, fallback = 'qwen/qwen3.8-27b') {
  if (!requested) return fallback;
  const trimmed = requested.trim();
  const mapped = MODEL_ALIASES[trimmed];
  if (mapped && ACTIVE_GROQ_MODELS.includes(mapped)) return mapped;
  if (ACTIVE_GROQ_MODELS.includes(trimmed)) return trimmed;
  return fallback;
}

export function resolveGeminiModel(requested, fallback = 'gemini-3-flash-preview') {
  if (!requested) return fallback;
  const trimmed = requested.trim();
  const mapped = MODEL_ALIASES[trimmed];
  if (mapped && ACTIVE_GEMINI_MODELS.includes(mapped)) return mapped;
  if (ACTIVE_GEMINI_MODELS.includes(trimmed)) return trimmed;
  return fallback;
}

export function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}

export async function formulateSearchQuery(userPrompt, history = [], byokGroqKey) {
  const cleanDirect = userPrompt.replace(/^\/search\s+/i, '').trim().slice(0, 280);
  if (cleanDirect.length <= 4) return cleanDirect;

  const keys = byokGroqKey ? [byokGroqKey] : getOrderedKeys(getGroqKeys(), groqCooldowns, 'groq');
  if (!keys.length) return cleanDirect;

  const recentUserCtx = history
    .filter((m) => m.role === 'user')
    .slice(-3, -1)
    .map((m) => String(m.content || '').slice(0, 120))
    .join(' | ');

  const today = new Date().toISOString().slice(0, 10);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keys[0]}`,
      },
      body: JSON.stringify({
        model: 'qwen/qwen3.8-27b',
        temperature: 0.1,
        max_tokens: 64,
        messages: [
          {
            role: 'system',
            content:
              `Convert the user prompt into a concise web search engine query (3 to 9 words, no quotes, no explanation). Current date: ${today}. ` +
              (recentUserCtx ? `Prior topic: ${recentUserCtx}` : ''),
          },
          { role: 'user', content: cleanDirect },
        ],
      }),
      signal: AbortSignal.timeout(2500),
    });

    if (res.ok) {
      const json = await res.json();
      const rawRefined = json?.choices?.[0]?.message?.content || '';
      const refined = rawRefined.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^["']|["']$/g, '');
      if (refined && refined.length >= 3 && refined.length <= 200) return refined;
    }
  } catch {
    // Silent fallback to direct clean prompt
  }
  return cleanDirect;
}

export async function searchWithTavilyPool(query, options = {}) {
  const cleanQuery = query.trim().slice(0, 400);
  if (!cleanQuery) throw new Error('Search query cannot be empty.');

  const customKey = options.byokTavilyKey?.trim();
  const keys = customKey && customKey.startsWith('tvly-')
    ? [customKey]
    : getOrderedKeys(getTavilyKeys(), tavilyCooldowns, 'tavily');

  if (!keys.length) {
    throw new Error('NO_TAVILY_KEYS: Search service keys are not configured.');
  }

  let lastErr = '';
  for (const key of keys) {
    try {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: key,
          query: cleanQuery,
          search_depth: options.searchDepth || 'basic',
          include_answer: options.includeAnswer ?? true,
          max_results: Math.min(Math.max(options.maxResults || 5, 1), 8),
          include_raw_content: false,
        }),
        signal: AbortSignal.timeout(options.timeoutMs || 7500),
      });

      if (res.ok) {
        const data = await res.json();
        const rawResults = Array.isArray(data?.results) ? data.results : [];
        return {
          query: cleanQuery,
          answer: typeof data?.answer === 'string' ? data.answer : undefined,
          results: rawResults.map((r) => ({
            title: String(r?.title || extractDomain(String(r?.url || ''))).slice(0, 180),
            url: String(r?.url || ''),
            content: String(r?.content || '').slice(0, 1200),
            published_date: typeof r?.published_date === 'string' ? r.published_date : undefined,
          })),
        };
      }

      const status = res.status;
      lastErr = `Tavily HTTP ${status}`;
      if (status === 429 || status === 432 || status === 402) {
        tavilyCooldowns.set(key, Date.now() + 300_000);
        continue;
      }
      if (status === 401 || status === 403) {
        tavilyCooldowns.set(key, Date.now() + 3_600_000);
        continue;
      }
      if (status >= 500) continue;
      throw new Error(lastErr);
    } catch (err) {
      lastErr = err?.message || 'Network error contacting Tavily';
      continue;
    }
  }
  throw new Error(`All Tavily keys exhausted or unreachable. ${lastErr}`);
}

/**
 * Extracts readable page content via Tavily Extract API with key rotation.
 */
export async function extractWithTavilyPool(targetUrl, options = {}) {
  const cleanUrl = String(targetUrl || '').trim().slice(0, 1200);
  if (!cleanUrl) throw new Error('Target URL is required.');

  const customKey = options.byokTavilyKey?.trim();
  const keys = customKey && customKey.startsWith('tvly-')
    ? [customKey]
    : getOrderedKeys(getTavilyKeys(), tavilyCooldowns, 'tavily');

  if (!keys.length) {
    throw new Error('NO_TAVILY_KEYS: Web extraction keys are not configured.');
  }

  let lastErr = '';
  for (const key of keys) {
    try {
      const res = await fetch('https://api.tavily.com/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: key,
          urls: [cleanUrl],
        }),
        signal: AbortSignal.timeout(options.timeoutMs || 10000),
      });

      if (res.ok) {
        const data = await res.json();
        const item = Array.isArray(data?.results) ? data.results[0] : null;
        const content = String(item?.raw_content || item?.content || '').trim();
        if (!content) {
          throw new Error('Could not extract readable text from that page.');
        }
        return {
          url: String(item?.url || cleanUrl),
          domain: extractDomain(String(item?.url || cleanUrl)),
          content: content.slice(0, 16000),
        };
      }

      const status = res.status;
      lastErr = `Tavily Extract HTTP ${status}`;
      if (status === 429 || status === 432 || status === 402) {
        tavilyCooldowns.set(key, Date.now() + 300_000);
        continue;
      }
      if (status === 401 || status === 403) {
        tavilyCooldowns.set(key, Date.now() + 3_600_000);
        continue;
      }
      if (status >= 500) continue;
      throw new Error(lastErr);
    } catch (err) {
      lastErr = err?.message || 'Could not reach extraction service';
      if (/extract readable text/i.test(lastErr)) throw err;
      continue;
    }
  }
  throw new Error(lastErr || 'URL extraction failed.');
}

const RASTER_DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/;

function toOpenAIMessages(messages, supportsVision = false) {
  return messages.map((m) => {
    const imgs = (m.attachments || []).filter((a) => a && (a.dataUrl || a.mimeType?.startsWith('image/')));
    if (!imgs.length) return { role: m.role, content: m.content };
    if (!supportsVision) {
      const names = imgs.map((a) => a.name || a.mimeType || 'image').join(', ');
      const note = `\n\n[Attached image file(s): ${names}. Note: Active default Groq models are text-only and cannot inspect pixel contents directly; switch to a Google Gemini model in the selector or OpenRouter vision BYOK in Settings for image analysis.]`;
      return { role: m.role, content: `${m.content || ''}${note}`.trim() };
    }
    const validVisionImgs = imgs.filter((a) => RASTER_DATA_URL_RE.test(String(a.dataUrl || '')));
    if (!validVisionImgs.length) return { role: m.role, content: m.content };
    return {
      role: m.role,
      content: [
        ...(m.content ? [{ type: 'text', text: m.content }] : []),
        ...validVisionImgs.map((a) => ({ type: 'image_url', image_url: { url: a.dataUrl } })),
      ],
    };
  });
}

function toGeminiContents(messages) {
  return messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      const parts = [];
      if (m.content) parts.push({ text: m.content });
      const imgs = (m.attachments || []).filter((a) => a?.dataUrl);
      for (const img of imgs) {
        const match = String(img.dataUrl).match(RASTER_DATA_URL_RE);
        if (match) {
          parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
        }
      }
      if (!parts.length) parts.push({ text: ' ' });
      return { role: m.role === 'assistant' ? 'model' : 'user', parts };
    });
}

async function streamGeminiCompletion(messages, system, options = {}) {
  const byokKey = options.byokApiKey?.trim();
  const candidateKeys = byokKey ? [byokKey] : getOrderedKeys(getGeminiKeys(), geminiCooldowns, 'gemini');
  if (!candidateKeys.length) {
    throw new Error('Gemini API keys are not configured.');
  }

  const chosen = resolveGeminiModel(options.modelOverride, 'gemini-3-flash-preview');
  const candidateModels = [chosen, ...ACTIVE_GEMINI_MODELS.filter((x) => x !== chosen)];
  const contents = toGeminiContents(messages);

  let activeRes = null;
  let lastErr = '';

  for (const modelToTry of candidateModels) {
    for (const keyToTry of candidateKeys) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelToTry)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(keyToTry)}`;
        const payload = {
          contents,
          generationConfig: {
            temperature: options.temperature ?? 0.6,
            maxOutputTokens: options.max_tokens ?? 4096,
          },
        };
        if (system) payload.systemInstruction = { parts: [{ text: system }] };

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (res.ok && res.body) {
          activeRes = res;
          break;
        }

        await res.text().catch(() => '');
        lastErr = `Gemini model status ${res.status}`;
        if (res.status === 429 || res.status === 503) {
          geminiCooldowns.set(keyToTry, Date.now() + 60_000);
          continue;
        }
        if (res.status === 401 || res.status === 403) {
          geminiCooldowns.set(keyToTry, Date.now() + 3_600_000);
          continue;
        }
        if (res.status === 404 || res.status === 400) break;
      } catch (err) {
        lastErr = err?.message || 'Upstream Gemini error';
        continue;
      }
    }
    if (activeRes) break;
  }

  if (!activeRes?.body) {
    throw new Error(lastErr || 'All Gemini key pool accounts exhausted.');
  }

  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const reader = activeRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const jsonStr = line.slice(6).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;
            try {
              const data = JSON.parse(jsonStr);
              const parts = data?.candidates?.[0]?.content?.parts || [];
              for (const part of parts) {
                if (!part?.thought && typeof part?.text === 'string' && part.text) {
                  controller.enqueue(encoder.encode(part.text));
                }
              }
            } catch {}
          }
        }
      } catch {
        controller.enqueue(encoder.encode('\n\n[stream error: connection interrupted]'));
      } finally {
        controller.close();
      }
    },
  });
}

async function streamCloudflareAiCompletion(messages, system, options = {}) {
  const ai = getCloudflareAi();
  const cfToken = readEnv('CLOUDFLARE_AI_TOKEN').trim();
  const cfAccId = readEnv('CLOUDFLARE_ACCOUNT_ID').trim();
  if (!ai && (!cfToken || !cfAccId)) {
    throw new Error('Cloudflare Workers AI requires the AI binding or CLOUDFLARE_AI_TOKEN.');
  }

  const wire = system ? [{ role: 'system', content: system }, ...messages] : messages;
  const payloadMessages = toOpenAIMessages(wire, false);
  const requested = (options.modelOverride || '').trim();
  const models = ACTIVE_CLOUDFLARE_MODELS.includes(requested)
    ? [requested, ...ACTIVE_CLOUDFLARE_MODELS.filter((m) => m !== requested)]
    : ACTIVE_CLOUDFLARE_MODELS;

  let rawStream = null;
  let lastErr = '';

  for (const model of models) {
    try {
      const payload = {
        messages: payloadMessages,
        stream: true,
        max_tokens: options.max_tokens ?? 2048,
        temperature: options.temperature ?? 0.6,
      };
      if (ai) {
        const res = await ai.run(model, payload);
        if (res && typeof res.getReader === 'function') {
          rawStream = res;
          break;
        }
        if (res && typeof res === 'object') {
          const text = res.response || res.choices?.[0]?.message?.content || '';
          if (text) {
            return new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode(text));
                controller.close();
              },
            });
          }
        }
      } else {
        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccId}/ai/run/${model}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${cfToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok && res.body) {
          rawStream = res.body;
          break;
        }
        lastErr = `CF AI HTTP ${res.status}`;
      }
    } catch (err) {
      lastErr = err?.message || 'CF AI run failed';
    }
  }

  if (!rawStream) {
    throw new Error(lastErr || 'Cloudflare Workers AI temporarily unavailable.');
  }

  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const reader = rawStream.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:') || line === 'data: [DONE]' || line === 'data:[DONE]') continue;
            try {
              const data = JSON.parse(line.slice(5).trim());
              const delta = data?.response ?? data?.result?.response ?? data?.choices?.[0]?.delta?.content;
              if (delta) controller.enqueue(encoder.encode(delta));
            } catch {}
          }
        }
      } catch {
        controller.enqueue(encoder.encode('\n\n[stream error: connection interrupted]'));
      } finally {
        controller.close();
      }
    },
  });
}

export async function streamCompletion(messages, system, options = {}) {
  const byokKey = options.byokApiKey?.trim();
  const byokProvider = (options.byokProvider || 'groq').toLowerCase();
  const hasImages = messages.some((m) => (m.attachments || []).some((a) => a?.dataUrl && a?.mimeType?.startsWith('image/')));

  if (!byokKey && isCloudflareAiModel(options.modelOverride)) {
    return streamCloudflareAiCompletion(messages, system, options);
  }
  if ((byokKey && byokProvider === 'gemini') || (!byokKey && isGeminiModel(options.modelOverride))) {
    return streamGeminiCompletion(messages, system, options);
  }

  let baseUrl = 'https://api.groq.com/openai/v1/chat/completions';
  let candidateKeys = getOrderedKeys(getGroqKeys(), groqCooldowns, 'groq');
  let activeCooldowns = groqCooldowns;
  let candidateModels = [];
  const extraHeaders = {};

  if (byokKey) {
    candidateKeys = [byokKey];
    if (byokProvider === 'openrouter') {
      baseUrl = 'https://openrouter.ai/api/v1/chat/completions';
      candidateModels = hasImages
        ? ['openai/gpt-4o-mini', 'google/gemini-2.0-flash-001', 'meta-llama/llama-3.2-11b-vision-instruct:free']
        : ['openrouter/free', 'openai/gpt-4o-mini', 'meta-llama/llama-3.3-70b-instruct:free'];
      extraHeaders['HTTP-Referer'] = 'https://tungston.pages.dev';
      extraHeaders['X-Title'] = 'Tungston AI';
    } else if (byokProvider === 'cerebras') {
      baseUrl = 'https://api.cerebras.ai/v1/chat/completions';
      candidateModels = ['gpt-oss-120b', 'qwen-3.8-27b'];
    } else {
      const m = resolveGroqModel(options.modelOverride, 'qwen/qwen3.8-27b');
      candidateModels = options.strictModel ? [m] : [m, ...ACTIVE_GROQ_MODELS.filter((x) => x !== m)];
    }
  } else if (isOpenRouterModel(options.modelOverride)) {
    baseUrl = 'https://openrouter.ai/api/v1/chat/completions';
    candidateKeys = getOrderedKeys(getOpenRouterKeys(), openrouterCooldowns, 'openrouter');
    activeCooldowns = openrouterCooldowns;
    candidateModels = ACTIVE_OPENROUTER_MODELS;
    extraHeaders['HTTP-Referer'] = 'https://tungston.pages.dev';
    extraHeaders['X-Title'] = 'Tungston AI';
    if (!candidateKeys.length) {
      throw new Error('OpenRouter API keys are not configured.');
    }
  } else {
    const defaultM = options.userTier === 'authenticated' ? 'qwen/qwen3.8-27b' : 'openai/gpt-oss-20b';
    const chosen = resolveGroqModel(options.modelOverride, defaultM);
    candidateModels = options.strictModel ? [chosen] : [chosen, ...ACTIVE_GROQ_MODELS.filter((x) => x !== chosen)];
  }

  if (!candidateKeys.length) {
    throw new Error('Groq API keys are not configured.');
  }

  const supportsVision = Boolean((byokKey && byokProvider === 'openrouter') || (!byokKey && isOpenRouterModel(options.modelOverride)));
  const wire = system ? [{ role: 'system', content: system }, ...messages] : messages;
  const payloadMessages = toOpenAIMessages(wire, supportsVision);

  let activeRes = null;
  let lastErr = '';

  for (const modelToTry of candidateModels) {
    for (const keyToTry of candidateKeys) {
      try {
        const res = await fetch(baseUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${keyToTry}`,
            ...extraHeaders,
          },
          body: JSON.stringify({
            model: modelToTry,
            stream: true,
            temperature: options.temperature ?? 0.6,
            max_tokens: options.max_tokens ?? 4096,
            ...(modelToTry.startsWith('openai/gpt-oss') ? { reasoning_effort: options.reasoningEffort || 'low' } : {}),
            messages: payloadMessages,
          }),
        });

        if (res.ok && res.body) {
          activeRes = res;
          break;
        }

        await res.text().catch(() => '');
        lastErr = `Upstream model status ${res.status}`;
        if (res.status === 429) {
          activeCooldowns.set(keyToTry, Date.now() + 60_000);
          continue;
        }
        if (res.status === 401 || res.status === 402 || res.status === 403) {
          activeCooldowns.set(keyToTry, Date.now() + 3_600_000);
          continue;
        }
        if (res.status === 404 || res.status === 400) break;
      } catch (err) {
        lastErr = err?.message || 'Upstream error';
        continue;
      }
    }
    if (activeRes) break;
  }

  if (!activeRes?.body) {
    throw new Error(lastErr || 'All Groq key pool accounts exhausted.');
  }

  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const reader = activeRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:') || line === 'data: [DONE]' || line === 'data:[DONE]') continue;
            try {
              const data = JSON.parse(line.slice(5).trim());
              const delta = data?.choices?.[0]?.delta?.content;
              if (delta) controller.enqueue(encoder.encode(delta));
            } catch {}
          }
        }
      } catch {
        controller.enqueue(encoder.encode('\n\n[stream error: connection interrupted]'));
      } finally {
        controller.close();
      }
    },
  });
}

/**
 * Transcribes an uploaded audio clip using Groq Whisper with pooled key rotation.
 */
export async function transcribeAudioWithGroqPool(fileBlob, filename = 'voice.webm', options = {}) {
  const byokKey = options.byokApiKey?.trim();
  const candidateKeys = byokKey ? [byokKey] : getOrderedKeys(getGroqKeys(), groqCooldowns, 'groq');
  if (!candidateKeys.length) {
    const err = new Error('Groq speech-to-text keys are not configured.');
    err.status = 503;
    throw err;
  }

  const models = ['whisper-large-v3-turbo', 'whisper-large-v3'];
  let lastStatus = 502;

  for (const model of models) {
    for (const keyToTry of candidateKeys) {
      const form = new FormData();
      form.append('file', fileBlob, filename);
      form.append('model', model);
      form.append('response_format', 'json');
      form.append('temperature', '0');
      if (typeof options.language === 'string' && /^[a-z]{2}(-[a-z]{2})?$/i.test(options.language.trim())) {
        form.append('language', options.language.trim().slice(0, 2).toLowerCase());
      }

      const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(25_000)
        : options.signal;

      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${keyToTry}` },
        body: form,
        signal,
      });

      if (res.ok) {
        const data = await res.json();
        return {
          text: String(data?.text || '').trim(),
          model,
        };
      }

      lastStatus = res.status;
      if (res.status === 400) {
        const err = new Error('Audio could not be transcribed. Please record again clearly.');
        err.status = 400;
        throw err;
      }
      if (res.status === 429 && !byokKey) {
        groqCooldowns.set(keyToTry, Date.now() + 60_000);
      } else if ((res.status === 401 || res.status === 403) && !byokKey) {
        groqCooldowns.set(keyToTry, Date.now() + 3_600_000);
      } else if (byokKey && (res.status === 401 || res.status === 403)) {
        const err = new Error('Invalid Groq BYOK key for speech-to-text.');
        err.status = 401;
        throw err;
      }
    }
  }

  const err = new Error(
    lastStatus === 429
      ? 'Speech-to-text quota temporarily busy. Try again in a moment.'
      : 'Speech-to-text service temporarily unavailable.'
  );
  err.status = lastStatus === 429 ? 429 : 502;
  throw err;
}
