/**
 * Tungston Element 74 — Zero-Dependency Edge Runtime Core
 * Shared Groq LPU Pool, Tavily Search Pool, Supabase Auth Verifier, & Sliding-Window Limiter
 */

let runtimeEnv = null;
let runtimeReq = null;

export function setRuntimeEnv(env, req = null) {
  if (env) runtimeEnv = env;
  if (req !== undefined) runtimeReq = req;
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
    || /<base\b[^>]*href\s*=/i.test(htmlCode)
  ) {
    return 'External redirects, base-URL hijacks, and cross-origin form submissions are blocked for security.';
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
  if (!secret) {
    // Fail closed when the front end is configured to render Turnstile (site key present)
    // but the server secret is missing — never silently disable bot protection.
    const siteKey = readEnv('TURNSTILE_SITE_KEY', envOverride).trim();
    if (siteKey) {
      return { ok: false, error: 'Human verification is not configured on the server. Please try again later.' };
    }
    // Neither key is configured (local/CI): allow so development keeps working.
    return { ok: true, bypassed: true };
  }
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
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-byok-key, x-byok-provider, x-tavily-key, x-admin-key, x-app-viewer-token',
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
  const method = (req?.method || '').toUpperCase();
  if (!origin) {
    // Reject cross-site browser requests that omit Origin
    if (secFetchSite === 'cross-site') return false;
    // Block non-browser/untrusted scripts hitting mutating API endpoints without Origin or same-origin Sec-Fetch-Site
    if (method && method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      return secFetchSite === 'same-origin' || secFetchSite === 'same-site';
    }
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

const ALLOWED_BYOK_PROVIDERS = new Set(['groq', 'openrouter', 'cerebras', 'gemini', 'kilo']);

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
  if (provider === 'kilo') return key.startsWith('kilo_') && key.length >= 24;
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
const kiloCooldowns = new Map();
const poolIndices = {
  groq: 0,
  tavily: 0,
  gemini: 0,
  openrouter: 0,
  kilo: 0,
};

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
  // Never fall back to third-party provider / service-role keys for JWT HMAC signing.
  return (
    readEnv('AUTH_JWT_SECRET') ||
    readEnv('SUPABASE_JWT_SECRET') ||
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

async function deriveAesKey(usage) {
  const secret = getAuthSecret();
  if (!secret) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`tungston-aes:${secret}`));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, usage);
}

/**
 * Encrypts sensitive service tokens at rest in D1 using AES-GCM derived from AUTH_JWT_SECRET.
 */
export async function encryptSecretAtRest(plaintext) {
  if (typeof plaintext !== 'string' || !plaintext) return plaintext || '';
  if (plaintext.startsWith('enc:v1:')) return plaintext;
  const key = await deriveAesKey(['encrypt']);
  if (!key) return plaintext;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
  return `enc:v1:${b64UrlEncode(iv)}:${b64UrlEncode(new Uint8Array(ct))}`;
}

/**
 * Decrypts AES-GCM tokens at rest, falling back cleanly for legacy plaintext rows.
 */
export async function decryptSecretAtRest(stored) {
  if (typeof stored !== 'string' || !stored) return '';
  if (!stored.startsWith('enc:v1:')) return stored;
  const parts = stored.split(':');
  if (parts.length !== 4) return '';
  const key = await deriveAesKey(['decrypt']);
  if (!key) return '';
  try {
    const iv = b64UrlDecode(parts[2]);
    const ct = b64UrlDecode(parts[3]);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(pt);
  } catch {
    return '';
  }
}

/**
 * Mints a short-lived HMAC-signed viewer token bound to a single published app ID.
 */
export async function signAppViewerToken(appId, ttlSeconds = 21_600) {
  if (!getAuthSecret() || !appId) return '';
  const nowSec = Math.floor(Date.now() / 1000);
  return signD1Jwt({ sub: String(appId), scope: 'app_viewer', iat: nowSec, exp: nowSec + ttlSeconds });
}

/**
 * Verifies an app viewer token against the exact target app ID.
 */
export async function verifyAppViewerToken(token, expectedAppId) {
  if (!token || !expectedAppId) return false;
  const claims = await verifyD1Jwt(token);
  return Boolean(claims && claims.scope === 'app_viewer' && claims.sub === String(expectedAppId));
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

export const SESSION_COOKIE_NAME = 'tg_session';

export function parseCookies(req) {
  const map = {};
  const raw = req?.headers?.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map[k] = v;
  }
  return map;
}

export function buildSessionCookie(value, origin, maxAgeSec = 1209600) {
  const sec = String(origin || '').startsWith('https://') ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${sec}`;
}

function summarizeDeviceLabel(req) {
  const ua = String(req?.headers?.get('User-Agent') || '').slice(0, 240);
  if (!ua) return 'Browser';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
  let os = 'Web';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';
  return `${browser} · ${os}`;
}

function maskIpHint(ip) {
  const s = String(ip || '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.split('.').slice(0, 3).join('.') + '.x';
  if (s.includes(':')) return s.split(':').slice(0, 3).join(':') + '::';
  return '';
}

export async function ensureSessionTable(db) {
  if (!db) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS user_sessions (
        session_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        auth_provider TEXT NOT NULL DEFAULT 'password',
        user_agent TEXT,
        ip_hint TEXT,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        revoked_at INTEGER
      );`
    )
    .run();
  try {
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, expires_at DESC);').run();
  } catch {}
}

export async function createCloudSession(db, req, user, origin) {
  await ensureSessionTable(db);
  const sid = 'ses_' + crypto.randomUUID();
  const now = Date.now();
  const maxAgeSec = 60 * 60 * 24 * 14;
  const expiresAt = now + maxAgeSec * 1000;
  const device = summarizeDeviceLabel(req);
  const ipHint = maskIpHint(getClientIp(req));
  const authProvider = String(user.auth_provider || 'password').slice(0, 24);

  await db
    .prepare(
      'INSERT INTO user_sessions (session_id, user_id, auth_provider, user_agent, ip_hint, created_at, last_seen_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)'
    )
    .bind(sid, user.id, authProvider, device, ipHint, now, now, expiresAt)
    .run();

  // Keep cloud session table lean per account (max 10 active, prune expired)
  try {
    await db
      .prepare('DELETE FROM user_sessions WHERE user_id = ? AND (expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?))')
      .bind(user.id, now, now - 86_400_000)
      .run();
    await db
      .prepare(
        `DELETE FROM user_sessions WHERE user_id = ? AND session_id NOT IN (
          SELECT session_id FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_seen_at DESC LIMIT 10
        )`
      )
      .bind(user.id, user.id)
      .run();
  } catch {}

  const token = await signD1Jwt({
    typ: 'cookie_sess',
    sid,
    sub: user.id,
    email: user.email,
    name: user.name || '',
    auth_provider: authProvider,
    jti: sid,
    iat: Math.floor(now / 1000),
    exp: Math.floor(expiresAt / 1000),
  });
  return { sessionId: sid, token, cookie: buildSessionCookie(token, origin, maxAgeSec), expiresAt };
}

export async function listCloudSessions(db, userId, currentSid = null) {
  await ensureSessionTable(db);
  const now = Date.now();
  const res = await db
    .prepare(
      'SELECT session_id, auth_provider, user_agent, ip_hint, created_at, last_seen_at, expires_at FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY last_seen_at DESC LIMIT 10'
    )
    .bind(userId, now)
    .all();
  return (res?.results || []).map((r) => ({
    id: r.session_id,
    auth_provider: r.auth_provider || 'password',
    device: r.user_agent || 'Browser',
    ip_hint: r.ip_hint || '',
    created_at: Number(r.created_at),
    last_seen_at: Number(r.last_seen_at),
    is_current: Boolean(currentSid && r.session_id === currentSid),
  }));
}

export async function revokeCloudSession(db, sessionId, userId = null) {
  if (!db || !sessionId) return;
  await ensureSessionTable(db);
  const now = Date.now();
  if (userId) {
    await db
      .prepare('UPDATE user_sessions SET revoked_at = ? WHERE session_id = ? AND user_id = ?')
      .bind(now, sessionId, userId)
      .run();
  } else {
    await db.prepare('UPDATE user_sessions SET revoked_at = ? WHERE session_id = ?').bind(now, sessionId).run();
  }
}

export async function revokeAllCloudSessions(db, userId) {
  if (!db || !userId) return;
  await ensureSessionTable(db);
  await db
    .prepare('UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .bind(Date.now(), userId)
    .run();
}

export async function verifySupabaseUser(authHeader, req = null) {
  const effectiveReq = req || runtimeReq;
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const candidate = authHeader.slice(7).trim();
    if (candidate && candidate !== 'guest' && candidate !== 'undefined') token = candidate;
  }
  if (!token && effectiveReq) {
    token = parseCookies(effectiveReq)[SESSION_COOKIE_NAME] || '';
  }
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
    if (!claims?.sub || claims.scope) return null;
    try {
      if (claims.sid) {
        try {
          const ses = await db
            .prepare('SELECT session_id, user_id, last_seen_at, expires_at, revoked_at FROM user_sessions WHERE session_id = ?')
            .bind(claims.sid)
            .first();
          const now = Date.now();
          if (!ses || ses.user_id !== claims.sub || ses.revoked_at || now > Number(ses.expires_at)) {
            return null;
          }
          if (now - Number(ses.last_seen_at) > 300_000) {
            db.prepare('UPDATE user_sessions SET last_seen_at = ? WHERE session_id = ?').bind(now, claims.sid).run().catch(() => {});
          }
        } catch (sesErr) {
          if (!/no such table/i.test(sesErr?.message || '')) return null;
        }
      }
      if (claims.jti) {
        try {
          const rev = await db.prepare('SELECT jti FROM revoked_tokens WHERE jti = ?').bind(claims.jti).first();
          if (rev) return null;
        } catch (revErr) {
          if (!/no such table/i.test(revErr?.message || '')) return null;
        }
      }
      let row = null;
      try {
        row = await db
          .prepare('SELECT id, email, auth_provider, display_name, email_verified FROM users WHERE id = ?')
          .bind(claims.sub)
          .first();
      } catch (colErr) {
        if (/no such column/i.test(colErr?.message || '')) {
          row = await db.prepare('SELECT id, email FROM users WHERE id = ?').bind(claims.sub).first();
        } else {
          throw colErr;
        }
      }
      const verifyRequired = Boolean(readEnv('RESEND_API_KEY').trim());
      return row?.id
        ? {
            id: row.id,
            email: row.email,
            name: row.display_name || claims.name || null,
            auth_provider: row.auth_provider || claims.auth_provider || 'password',
            email_confirmed_at: !verifyRequired || row.email_verified === undefined || Number(row.email_verified) === 1 ? 'verified' : null,
            provider: 'd1',
            sid: claims.sid || null,
            jti: claims.jti || null,
            exp: claims.exp,
          }
        : null;
    } catch {
      return null;
    }
  }

  return null;
}

export function checkRateLimit(clientId, tier = 'guest', customOpts = null) {
  const now = Date.now();
  const limitMax = customOpts?.limitMax ?? (tier === 'authenticated' ? 100 : 25);
  const windowMs = customOpts?.windowMs ?? (tier === 'authenticated' ? 3_600_000 : 900_000);
  const minIntervalMs = customOpts?.minIntervalMs ?? 1200;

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

  if (minIntervalMs > 0 && rec.lastRequest && now - rec.lastRequest < minIntervalMs) {
    return {
      allowed: false,
      reason: 'burst',
      limit: limitMax,
      remaining: Math.max(0, limitMax - rec.timestamps.length),
      reset: Math.max(1, Math.ceil(minIntervalMs / 1000)),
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

let ensuredRateLimitsD1Ref = null;

async function ensureRateLimitsTable(db) {
  if (!db || ensuredRateLimitsD1Ref === db) return;
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS rate_limits (bucket TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL, updated_at INTEGER NOT NULL);'
    )
    .run();
  ensuredRateLimitsD1Ref = db;
}

/**
 * Durable D1-backed sliding/fixed window rate limiter with fast in-isolate burst guard.
 * Falls back cleanly to in-memory limiting when D1 is unbound (local/unit tests).
 */
export async function checkDurableRateLimit(clientId, tier = 'guest', customOpts = null) {
  const local = checkRateLimit(clientId, tier, customOpts);
  if (!local.allowed) return local;

  const db = getD1();
  if (!db) return local;

  const limitMax = customOpts?.limitMax ?? (tier === 'authenticated' ? 100 : 25);
  const windowMs = customOpts?.windowMs ?? (tier === 'authenticated' ? 3_600_000 : 900_000);
  const now = Date.now();

  try {
    await ensureRateLimitsTable(db);
    if (Math.random() < 0.02) {
      db.prepare('DELETE FROM rate_limits WHERE updated_at < ?').bind(now - 86_400_000).run().catch(() => {});
    }
    const row = await db
      .prepare(
        `INSERT INTO rate_limits (bucket, window_start, count, updated_at)
         VALUES (?1, ?2, 1, ?2)
         ON CONFLICT(bucket) DO UPDATE SET
           window_start = CASE WHEN ?2 - rate_limits.window_start >= ?3 THEN ?2 ELSE rate_limits.window_start END,
           count = CASE WHEN ?2 - rate_limits.window_start >= ?3 THEN 1 ELSE rate_limits.count + 1 END,
           updated_at = ?2
         RETURNING count, window_start;`
      )
      .bind(String(clientId).slice(0, 180), now, windowMs)
      .first();

    if (row && typeof row.count === 'number') {
      if (row.count > limitMax) {
        const reset = Math.max(1, Math.ceil((Number(row.window_start) + windowMs - now) / 1000));
        return { allowed: false, reason: 'quota', limit: limitMax, remaining: 0, reset };
      }
      return {
        allowed: true,
        limit: limitMax,
        remaining: Math.max(0, limitMax - row.count),
        reset: 0,
      };
    }
  } catch {
    // Degrade gracefully to per-isolate limiter on transient D1 issues
  }
  return local;
}

const DEFAULT_PROVIDER_DAILY_BUDGETS = {
  groq: 4000,
  gemini: 1500,
  tavily: 500,
  cloudflare: 1500,
  openrouter: 1000,
  kilo: 1000,
};

/**
 * Enforces a global daily request budget across shared server API pools (never throttles BYOK keys).
 */
export async function checkProviderDailyBudget(provider) {
  const name = String(provider || '').toLowerCase();
  const envKey = `DAILY_BUDGET_${name.toUpperCase()}`;
  const rawLimit = readEnv(envKey).trim();
  const limitMax = rawLimit ? Number.parseInt(rawLimit, 10) : (DEFAULT_PROVIDER_DAILY_BUDGETS[name] || 1500);
  if (!Number.isFinite(limitMax) || limitMax <= 0) return { allowed: true };

  const today = new Date().toISOString().slice(0, 10);
  const bucket = `budget:utc:${today}:${name}`;
  return checkDurableRateLimit(bucket, 'authenticated', {
    limitMax,
    windowMs: 86_400_000,
    minIntervalMs: 0,
  });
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

export function getKiloKeys() {
  return parseKeys(
    readEnv('KILO_API_KEYS'),
    'KILO_API_KEY',
    readEnv('KILO_API_KEY'),
    'kilo_'
  );
}

function getOrderedKeys(keys, cooldownMap, poolType) {
  if (!keys.length) return [];
  const now = Date.now();
  for (const [k, exp] of cooldownMap.entries()) {
    if (now > exp) cooldownMap.delete(k);
  }

  const idx = (poolIndices[poolType] = (poolIndices[poolType] || 0) + 1) - 1;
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
export const ACTIVE_KILO_MODELS = [
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'kilo-auto/free',
];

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

export function isKiloModel(requested) {
  if (!requested) return false;
  const trimmed = requested.trim();
  return ACTIVE_KILO_MODELS.includes(trimmed) || trimmed.startsWith('kilo-auto/') || trimmed.endsWith(':free');
}

export function isJevAutoModel(requested) {
  return !requested || requested.trim().toLowerCase() === 'jev-auto';
}

function isPoolHealthy(keys, cooldownMap) {
  if (!keys.length) return false;
  const now = Date.now();
  return keys.some((k) => {
    const exp = cooldownMap.get(k);
    return !exp || now > exp;
  });
}

function getProviderAvailability() {
  return {
    groq: isPoolHealthy(getGroqKeys(), groqCooldowns) || getGroqKeys().length > 0,
    gemini: isPoolHealthy(getGeminiKeys(), geminiCooldowns) || getGeminiKeys().length > 0,
    kilo: isPoolHealthy(getKiloKeys(), kiloCooldowns),
    openrouter: isPoolHealthy(getOpenRouterKeys(), openrouterCooldowns),
    cloudflare: Boolean(getCloudflareAi() || (readEnv('CLOUDFLARE_AI_TOKEN').trim() && readEnv('CLOUDFLARE_ACCOUNT_ID').trim())),
  };
}

function detectProviderForModel(modelId) {
  if (isCloudflareAiModel(modelId)) return { provider: 'cloudflare', label: 'Cloudflare Workers AI' };
  if (isGeminiModel(modelId)) return { provider: 'gemini', label: 'Google Gemini' };
  if (isKiloModel(modelId)) return { provider: 'kilo', label: 'Kilo Code Gateway' };
  if (isOpenRouterModel(modelId)) return { provider: 'openrouter', label: 'OpenRouter' };
  return { provider: 'groq', label: 'Groq LPU' };
}

/**
 * Classifies prompt intent + attachments + context size and returns a ranked fallback plan
 * across all healthy configured Tungston providers ("Jev" Auto-Router).
 */
export function selectJevRoutePlan(messages = [], options = {}) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const promptText = (lastUser?.content || '').trim();
  const totalChars = messages.reduce((sum, m) => sum + (m.content?.length || 0), 0);
  const avail = getProviderAvailability();

  let tier = 'FAST';
  let rankedModels = [];

  if (options.hasImages) {
    tier = 'VISION';
    rankedModels = [
      'gemini-3-flash-preview',
      'gemini-flash-latest',
      'nvidia/nemotron-3.5-super-vl:free',
      'openrouter/free',
    ];
  } else if (options.hasProjectContext || totalChars > 18000) {
    tier = 'LONG-CTX';
    rankedModels = [
      'gemini-3-flash-preview',
      'gemini-flash-latest',
      'qwen/qwen3.8-27b',
      'nvidia/nemotron-3.5-lightning:free',
      '@cf/zai-org/glm-4.7-flash',
    ];
  } else if (
    /```[\s\S]*```/.test(promptText) ||
    /\b(code|bug|debug|fix|refactor|function|class|component|react|next\.?js|python|rust|golang|typescript|javascript|sql|regex|api|endpoint|docker|kubernetes|css|html|tailwind|algorithm|error|stacktrace|traceback|compile|build)\b/i.test(promptText)
  ) {
    tier = 'CODE';
    rankedModels = [
      'qwen/qwen3.8-27b',
      'gemini-3-flash-preview',
      'openai/gpt-oss-120b',
      'nvidia/nemotron-3.5-lightning:free',
      '@cf/zai-org/glm-4.7-flash',
      'openrouter/free',
    ];
  } else if (
    promptText.length > 420 ||
    /\b(prove|derive|math|equation|calculus|theorem|probability|architecture|tradeoff|compare|analyze|strategy|roadmap|step[- ]by[- ]step|first[- ]principles|why does|explain deeply)\b/i.test(promptText)
  ) {
    tier = 'DEEP';
    rankedModels = [
      'openai/gpt-oss-120b',
      'gemini-3-flash-preview',
      'qwen/qwen3.8-27b',
      'nvidia/nemotron-3.5-lightning:free',
      '@cf/zai-org/glm-4.7-flash',
      'openrouter/free',
    ];
  } else if (options.hasSearchResults) {
    tier = 'SEARCH';
    rankedModels = [
      'qwen/qwen3.8-27b',
      'gemini-flash-latest',
      'openai/gpt-oss-20b',
      '@cf/zai-org/glm-4.7-flash',
      'openrouter/free',
    ];
  } else if (
    /\b(write|story|poem|essay|script|caption|headline|rewrite|polish|summarize|translate|tone|email|blog|marketing)\b/i.test(promptText)
  ) {
    tier = 'WRITE';
    rankedModels = [
      'gemini-flash-latest',
      'qwen/qwen3.8-27b',
      'openrouter/free',
      '@cf/zai-org/glm-4.7-flash',
      'nvidia/nemotron-3.5-lightning:free',
    ];
  } else {
    tier = 'FAST';
    rankedModels = [
      'openai/gpt-oss-20b',
      'gemini-flash-lite-latest',
      '@cf/zai-org/glm-4.7-flash',
      'openrouter/free',
      'nvidia/nemotron-3.5-lightning:free',
    ];
  }

  const allDefaults = [
    ...rankedModels,
    'qwen/qwen3.8-27b',
    'gemini-flash-lite-latest',
    'openai/gpt-oss-20b',
    '@cf/zai-org/glm-4.7-flash',
    'openrouter/free',
    'nvidia/nemotron-3.5-lightning:free',
  ];

  const seen = new Set();
  const candidates = [];
  for (const model of allDefaults) {
    if (seen.has(model)) continue;
    seen.add(model);
    const meta = detectProviderForModel(model);
    if (avail[meta.provider]) {
      candidates.push({ model, provider: meta.provider, label: meta.label, tier });
    }
  }
  return { tier, candidates };
}

export function selectPlaygroundJevPlan(prompt = '', isRefine = false, isFix = false, excludeModels = []) {
  const avail = getProviderAvailability();
  const excluded = new Set(Array.isArray(excludeModels) ? excludeModels.map((m) => String(m || '').trim()).filter(Boolean) : []);
  const text = String(prompt || '').toLowerCase();
  let tier = 'BUILD';
  // Prioritize complete, fast HTML builders first; keep flash-lite/flash-latest as trailing fallbacks
  // because they have higher mid-stream truncation/thinking-stall rates on full single-file apps.
  let ranked = ['gemini-3-flash-preview', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];

  if (isFix) {
    tier = 'FIX';
    ranked = ['openai/gpt-oss-120b', 'gemini-3-flash-preview', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
  } else if (isRefine || /\b(3d|webgl|three\.js|canvas|game|synth|audio|physics|particle|dashboard|editor|studio)\b/.test(text)) {
    tier = 'STUDIO';
    ranked = ['gemini-3-flash-preview', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'nvidia/nemotron-3.5-lightning:free'];
  }

  const seen = new Set();
  const candidates = [];
  for (const model of [...ranked, 'gemini-3-flash-preview', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'nvidia/nemotron-3.5-lightning:free', 'gemini-flash-lite-latest']) {
    if (seen.has(model) || excluded.has(model)) continue;
    seen.add(model);
    const meta = detectProviderForModel(model);
    if (avail[meta.provider]) candidates.push({ model, provider: meta.provider, tier });
  }
  return { tier, candidates };
}

const AUTO_IMG_CREATE_VERBS = '(?:generate|create|make|draw|paint|sketch|render|illustrate|design|craft|produce|imagine|visualize|visualise|depict)';
const AUTO_IMG_VISUAL_NOUNS = '(?:images?|pictures?|pics?|photos?|photographs?|illustrations?|paintings?|drawings?|sketches?|artworks?|portraits?|avatars?|pfps?|wallpapers?|banners?|posters?|logos?|icons?|stickers?|memes?|thumbnails?|concept\\s*art|3d\\s*renders?|digital\\s*art)';

export function shouldAutoGenerateImage(prompt, attachments = [], modelId = 'jev-auto') {
  if ((modelId || 'jev-auto').trim().toLowerCase() !== 'jev-auto') return false;
  const raw = String(prompt || '').trim();
  if (!raw || raw.length < 4 || raw.length > 500) return false;
  if (raw.startsWith('/')) return false;
  if (/```[\s\S]*```/.test(raw)) return false;
  if (Array.isArray(attachments) && attachments.some((a) => a && (a.dataUrl || String(a.mimeType || '').startsWith('image/')))) {
    return false;
  }

  const lower = raw.toLowerCase();
  if (/\b(website|webpage|web\s*app|webapp|landing\s*page|portfolio|dashboard|html|css|javascript|typescript|python|react|vue|svelte|tailwind|regex|sql|api|script|code|function|component|tag|<img>|ascii|mermaid|flowchart|codebase|markdown|latex|equation|spreadsheet)\b/i.test(lower)) {
    return false;
  }
  if (/^\s*(?:how\s+(?:do|to|can|does)|what\s+(?:is|are|does)|why\s+(?:is|are|do|does)|when\s+|where\s+|who\s+|explain|describe|analyze|analyse|summarize|compare|identify|inspect|detect|classify|find\s+(?:an?\s+)?(?:image|picture|photo)|search\s+(?:for\s+)?(?:images?|pictures?|photos?)|resize|compress|convert|crop|upscale|encode|decode|base64)\b/i.test(lower)) {
    return false;
  }
  if (/\b(?:draw\s+(?:conclusions?|comparisons?|parallels?|lines?\s+between|attention)|paint\s+(?:a\s+)?(?:clear\s+)?picture\s+of\s+(?:the\s+)?(?:economy|situation|market)|big\s+picture|mental\s+picture|(?:in|from|on)\s+this\s+(?:image|photo|picture)|attached\s+(?:image|photo|picture)|uploaded\s+(?:image|photo|picture))\b/i.test(lower)) {
    return false;
  }

  if (new RegExp(`\\b${AUTO_IMG_CREATE_VERBS}\\s+(?:me\\s+)?(?:an?\\s+|some\\s+|more\\s+|another\\s+)?(?:[a-z0-9-]+\\s+){0,4}${AUTO_IMG_VISUAL_NOUNS}\\b`, 'i').test(lower)) {
    return true;
  }
  if (/^(?:(?:can|could|would)\s+you\s+(?:please\s+)?)?(?:please\s+|pls\s+|just\s+|now\s+)?(?:draw|paint|sketch|illustrate|visualize|visualise)\s+(?:me\s+)?(?:an?\s+|the\s+)?\S+/i.test(lower)) {
    return true;
  }
  if (new RegExp(`^(?:(?:i\\s+(?:want|need)|give\\s+me|show\\s+me|let'?s\\s+(?:make|create|generate|see)|can\\s+i\\s+get)\\s+)?(?:an?\\s+)?(?:[a-z0-9-]+\\s+){0,3}${AUTO_IMG_VISUAL_NOUNS}\\s+(?:of|for|showing|with|featuring|depicting|about)\\b`, 'i').test(lower)) {
    return true;
  }
  if (new RegExp(`^${AUTO_IMG_VISUAL_NOUNS}\\s*[:\\-]\\s*\\S+`, 'i').test(lower)) {
    return true;
  }
  return false;
}

export function extractAutoImagePrompt(prompt) {
  let out = String(prompt || '').trim();
  out = out.replace(/^(?:(?:hey|hi)\s+(?:tungston|ai)[,!\s]+)?(?:can|could|would|will)\s+you\s+(?:please\s+)?|(?:please|pls)\s+/i, '').trim();
  out = out.replace(/^(?:i\s+(?:want|need)|give\s+me|show\s+me|can\s+i\s+get|let'?s\s+(?:make|create|generate))\s+/i, '').trim();
  out = out.replace(
    /^(?:(?:generate|create|make|draw|paint|sketch|render|illustrate|design|craft|produce|imagine|visualize|visualise|depict)\s+(?:me\s+)?)?(?:an?\s+|some\s+)?(?:images?|pictures?|pics?|photos?|photographs?|artworks?)\s+(?:of|showing|with|featuring|depicting|about)\s+/i,
    ''
  ).trim();
  out = out.replace(/^(?:generate|create|make|draw|design|craft|produce|render|imagine|visualize|visualise|depict)\s+(?:me\s+)?/i, '').trim();
  out = out.replace(/[?.!]+$/, '').trim();
  return out || String(prompt || '').trim();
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
  if (!byokGroqKey) {
    const budget = await checkProviderDailyBudget('groq');
    if (!budget.allowed) return cleanDirect;
  }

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
  const isByok = Boolean(customKey && customKey.startsWith('tvly-'));
  const keys = isByok
    ? [customKey]
    : getOrderedKeys(getTavilyKeys(), tavilyCooldowns, 'tavily');

  if (!keys.length) {
    throw new Error('NO_TAVILY_KEYS: Search service keys are not configured.');
  }
  if (!isByok) {
    const budget = await checkProviderDailyBudget('tavily');
    if (!budget.allowed) {
      throw new Error('Daily shared web-search budget reached. Add your own Tavily BYOK key in Settings or retry tomorrow.');
    }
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
  const isByok = Boolean(customKey && customKey.startsWith('tvly-'));
  const keys = isByok
    ? [customKey]
    : getOrderedKeys(getTavilyKeys(), tavilyCooldowns, 'tavily');

  if (!keys.length) {
    throw new Error('NO_TAVILY_KEYS: Web extraction keys are not configured.');
  }
  if (!isByok) {
    const budget = await checkProviderDailyBudget('tavily');
    if (!budget.allowed) {
      throw new Error('Daily shared URL extraction budget reached. Add your own Tavily BYOK key in Settings or retry tomorrow.');
    }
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

async function readStreamChunkWithTimeout(reader, timeoutMs = 22_000) {
  let timer = null;
  try {
    return await Promise.race([
      reader.read(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Upstream stream idle timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function pipeSseTextStream(rawBody, onEvent, idleMs = 22_000) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const reader = rawBody.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const emitLine = (rawLine) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') return;
        let data;
        try {
          data = JSON.parse(jsonStr);
        } catch {
          return;
        }
        onEvent(data, (text) => {
          if (text) controller.enqueue(encoder.encode(text));
        });
      };

      try {
        while (true) {
          const { done, value } = await readStreamChunkWithTimeout(reader, idleMs);
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              for (const rem of buffer.split(/\r?\n/)) emitLine(rem);
            }
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const line of lines) emitLine(line);
        }
      } catch {
        reader.cancel().catch(() => {});
        controller.enqueue(encoder.encode('\n\n[stream error: connection interrupted]'));
      } finally {
        controller.close();
      }
    },
  });
}

async function streamGeminiCompletion(messages, system, options = {}) {
  const byokKey = options.byokApiKey?.trim();
  const orderedKeys = byokKey ? [byokKey] : getOrderedKeys(getGeminiKeys(), geminiCooldowns, 'gemini');
  const candidateKeys = options.maxKeys > 0 ? orderedKeys.slice(0, options.maxKeys) : orderedKeys;
  if (!candidateKeys.length) {
    throw new Error('Gemini API keys are not configured.');
  }
  if (!byokKey) {
    const budget = await checkProviderDailyBudget('gemini');
    if (!budget.allowed) {
      throw new Error('Shared daily Gemini budget reached. Add a Gemini BYOK key in Settings or switch models.');
    }
  }

  const chosen = resolveGeminiModel(options.modelOverride, 'gemini-3-flash-preview');
  const candidateModels = options.strictModel
    ? [chosen]
    : [chosen, ...ACTIVE_GEMINI_MODELS.filter((x) => x !== chosen)];
  const contents = toGeminiContents(messages);
  const firstByteMs = Number(options.firstByteMs) > 0 ? Number(options.firstByteMs) : 18_000;

  let activeRes = null;
  let lastErr = '';

  for (const modelToTry of candidateModels) {
    for (const keyToTry of candidateKeys) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelToTry)}:streamGenerateContent?alt=sse`;
        const payload = {
          contents,
          generationConfig: {
            temperature: options.temperature ?? 0.6,
            maxOutputTokens: options.max_tokens ?? 4096,
          },
        };
        if (system) payload.systemInstruction = { parts: [{ text: system }] };

        const firstByteController = new AbortController();
        const firstByteTimer = setTimeout(() => firstByteController.abort(), firstByteMs);
        let res;
        try {
          res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': keyToTry },
            body: JSON.stringify(payload),
            signal: firstByteController.signal,
          });
        } finally {
          clearTimeout(firstByteTimer);
        }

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

  return pipeSseTextStream(activeRes.body, (data, emit) => {
    if (data?.error?.message) throw new Error(String(data.error.message));
    const cand = data?.candidates?.[0];
    const parts = cand?.content?.parts || [];
    for (const part of parts) {
      if (!part?.thought && typeof part?.text === 'string' && part.text) emit(part.text);
    }
    if (cand?.finishReason && ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII'].includes(cand.finishReason)) {
      throw new Error(`Gemini stopped: ${cand.finishReason}`);
    }
  });
}

async function streamCloudflareAiCompletion(messages, system, options = {}) {
  const ai = getCloudflareAi();
  const cfToken = readEnv('CLOUDFLARE_AI_TOKEN').trim();
  const cfAccId = readEnv('CLOUDFLARE_ACCOUNT_ID').trim();
  if (!ai && (!cfToken || !cfAccId)) {
    throw new Error('Cloudflare Workers AI requires the AI binding or CLOUDFLARE_AI_TOKEN.');
  }
  const budget = await checkProviderDailyBudget('cloudflare');
  if (!budget.allowed) {
    throw new Error('Shared daily Cloudflare Workers AI neuron budget reached. Try another model or retry tomorrow.');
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
          signal: AbortSignal.timeout(18_000),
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

  return pipeSseTextStream(rawStream, (data, emit) => {
    const delta = data?.response ?? data?.result?.response ?? data?.choices?.[0]?.delta?.content;
    if (delta) emit(delta);
  });
}

function resolveOpenAiProviderConfig(options, hasImages) {
  const byokKey = options.byokApiKey?.trim();
  const byokProvider = (options.byokProvider || 'groq').toLowerCase();
  const requested = (options.modelOverride || '').trim();

  if (byokKey) {
    if (byokProvider === 'openrouter') {
      return {
        provider: 'openrouter',
        baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
        candidateKeys: [byokKey],
        cooldowns: openrouterCooldowns,
        candidateModels: hasImages
          ? ['openai/gpt-4o-mini', 'google/gemini-2.0-flash-001', 'meta-llama/llama-3.2-11b-vision-instruct:free']
          : ['openrouter/free', 'openai/gpt-4o-mini', 'meta-llama/llama-3.3-70b-instruct:free'],
        extraHeaders: { 'HTTP-Referer': 'https://tungston.pages.dev', 'X-Title': 'Tungston AI' },
        supportsVision: true,
        emptyErr: 'OpenRouter API key is missing.',
      };
    }
    if (byokProvider === 'kilo') {
      return {
        provider: 'kilo',
        baseUrl: 'https://api.kilo.ai/api/gateway/chat/completions',
        candidateKeys: [byokKey],
        cooldowns: kiloCooldowns,
        candidateModels: ACTIVE_KILO_MODELS,
        extraHeaders: { 'X-KiloCode-Version': '1.0', 'HTTP-Referer': 'https://tungston.pages.dev', 'X-Title': 'Tungston AI' },
        supportsVision: true,
        emptyErr: 'Kilo Code API key is missing.',
      };
    }
    if (byokProvider === 'cerebras') {
      return {
        provider: 'cerebras',
        baseUrl: 'https://api.cerebras.ai/v1/chat/completions',
        candidateKeys: [byokKey],
        cooldowns: new Map(),
        candidateModels: ['gpt-oss-120b', 'qwen-3.8-27b'],
        extraHeaders: {},
        supportsVision: false,
        emptyErr: 'Cerebras API key is missing.',
      };
    }
    const m = resolveGroqModel(requested, 'qwen/qwen3.8-27b');
    return {
      provider: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
      candidateKeys: [byokKey],
      cooldowns: groqCooldowns,
      candidateModels: options.strictModel ? [m] : [m, ...ACTIVE_GROQ_MODELS.filter((x) => x !== m)],
      extraHeaders: {},
      supportsVision: false,
      emptyErr: 'Groq API key is missing.',
    };
  }

  if (isKiloModel(requested)) {
    const chosen = ACTIVE_KILO_MODELS.includes(requested) ? requested : ACTIVE_KILO_MODELS[0];
    return {
      provider: 'kilo',
      baseUrl: 'https://api.kilo.ai/api/gateway/chat/completions',
      candidateKeys: getOrderedKeys(getKiloKeys(), kiloCooldowns, 'kilo'),
      cooldowns: kiloCooldowns,
      candidateModels: options.strictModel ? [chosen] : [chosen, ...ACTIVE_KILO_MODELS.filter((x) => x !== chosen)],
      extraHeaders: { 'X-KiloCode-Version': '1.0', 'HTTP-Referer': 'https://tungston.pages.dev', 'X-Title': 'Tungston AI' },
      supportsVision: chosen.includes('super-vl'),
      emptyErr: 'Kilo Code API keys are not configured.',
    };
  }

  if (isOpenRouterModel(requested)) {
    return {
      provider: 'openrouter',
      baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
      candidateKeys: getOrderedKeys(getOpenRouterKeys(), openrouterCooldowns, 'openrouter'),
      cooldowns: openrouterCooldowns,
      candidateModels: ACTIVE_OPENROUTER_MODELS,
      extraHeaders: { 'HTTP-Referer': 'https://tungston.pages.dev', 'X-Title': 'Tungston AI' },
      supportsVision: true,
      emptyErr: 'OpenRouter API keys are not configured.',
    };
  }

  const defaultM = options.userTier === 'authenticated' ? 'qwen/qwen3.8-27b' : 'openai/gpt-oss-20b';
  const chosen = resolveGroqModel(requested, defaultM);
  return {
    provider: 'groq',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    candidateKeys: getOrderedKeys(getGroqKeys(), groqCooldowns, 'groq'),
    cooldowns: groqCooldowns,
    candidateModels: options.strictModel ? [chosen] : [chosen, ...ACTIVE_GROQ_MODELS.filter((x) => x !== chosen)],
    extraHeaders: {},
    supportsVision: false,
    emptyErr: 'Groq API keys are not configured.',
  };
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

  const cfg = resolveOpenAiProviderConfig(options, hasImages);
  const candidateKeys = options.maxKeys > 0 ? cfg.candidateKeys.slice(0, options.maxKeys) : cfg.candidateKeys;
  if (!candidateKeys.length) {
    throw new Error(cfg.emptyErr);
  }
  if (!byokKey) {
    const budget = await checkProviderDailyBudget(cfg.provider);
    if (!budget.allowed) {
      throw new Error(`Shared daily ${cfg.provider} pool budget reached. Add your own BYOK key in Settings or switch models.`);
    }
  }

  const wire = system ? [{ role: 'system', content: system }, ...messages] : messages;
  const payloadMessages = toOpenAIMessages(wire, cfg.supportsVision);
  const firstByteMs = Number(options.firstByteMs) > 0 ? Number(options.firstByteMs) : 22_000;

  let activeRes = null;
  let lastErr = '';

  for (const modelToTry of cfg.candidateModels) {
    const wireModel = cfg.mapWireModel ? cfg.mapWireModel(modelToTry) : modelToTry;
    for (const keyToTry of candidateKeys) {
      try {
        // Abort only while waiting for response headers (first byte). A fixed
        // AbortSignal.timeout would otherwise kill long streaming bodies mid-answer.
        const firstByteController = new AbortController();
        const firstByteTimer = setTimeout(() => firstByteController.abort(), firstByteMs);
        let res;
        try {
          res = await fetch(cfg.baseUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${keyToTry}`,
              ...cfg.extraHeaders,
            },
            body: JSON.stringify({
              model: wireModel,
              stream: true,
              temperature: options.temperature ?? 0.6,
              max_tokens: options.max_tokens ?? 4096,
              ...(wireModel.startsWith('openai/gpt-oss') ? { reasoning_effort: options.reasoningEffort || 'low' } : {}),
              messages: payloadMessages,
            }),
            signal: firstByteController.signal,
          });
        } finally {
          clearTimeout(firstByteTimer);
        }

        if (res.ok && res.body) {
          activeRes = res;
          break;
        }

        const errTxt = await res.text().catch(() => '');
        void errTxt;
        lastErr = `Upstream ${cfg.provider} status ${res.status}`;
        if (res.status === 429) {
          cfg.cooldowns.set(keyToTry, Date.now() + 60_000);
          continue;
        }
        if (res.status === 401 || res.status === 402 || res.status === 403) {
          cfg.cooldowns.set(keyToTry, Date.now() + 3_600_000);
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
    throw new Error(lastErr || `All ${cfg.provider} key pool accounts exhausted.`);
  }

  return pipeSseTextStream(activeRes.body, (data, emit) => {
    if (data?.error?.message) throw new Error(String(data.error.message));
    const delta = data?.choices?.[0]?.delta?.content;
    if (delta) emit(delta);
  });
}

export async function streamWithJevAuto(messages, system, options = {}) {
  const hasImages = messages.some((m) => (m.attachments || []).some((a) => a?.dataUrl && a?.mimeType?.startsWith('image/')));
  const plan = selectJevRoutePlan(messages, { ...options, hasImages });
  let lastErr = null;
  for (const cand of plan.candidates) {
    try {
      const stream = await streamCompletion(messages, system, {
        ...options,
        modelOverride: cand.model,
        strictModel: true,
      });
      return { stream, chosen: cand, tier: plan.tier };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('All JEV Auto-Router providers temporarily unavailable.');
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
