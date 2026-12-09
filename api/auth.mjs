import {
  checkRateLimit,
  getClientIp,
  getCorsHeaders,
  getD1,
  isOriginAllowed,
  revokeD1Token,
  signD1Jwt,
  verifySupabaseUser,
  verifyTurnstileToken,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const DUMMY_SALT = new Uint8Array([11, 22, 33, 44, 55, 66, 77, 88, 99, 100, 111, 122, 133, 144, 155, 166]);

function toHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hashPassword(password, saltBytes) {
  const keyMat = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMat,
    256
  );
  return new Uint8Array(bits);
}

async function ensureAuthTables(db) {
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL);'
    )
    .run();
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS auth_lockouts (key TEXT PRIMARY KEY, fails INTEGER NOT NULL, window_start INTEGER NOT NULL, locked_until INTEGER NOT NULL);'
    )
    .run();
}

async function checkD1Lockout(db, key) {
  try {
    const now = Date.now();
    const row = await db.prepare('SELECT fails, window_start, locked_until FROM auth_lockouts WHERE key = ?').bind(key).first();
    if (!row) return { blocked: false, reset: 0 };
    if (row.locked_until && now < row.locked_until) {
      return { blocked: true, reset: Math.max(1, Math.ceil((row.locked_until - now) / 1000)) };
    }
    return { blocked: false, reset: 0 };
  } catch {
    return { blocked: false, reset: 0 };
  }
}

async function recordD1AuthFailure(db, key, maxFails = 8, lockMs = 900_000) {
  try {
    const now = Date.now();
    const row = await db.prepare('SELECT fails, window_start, locked_until FROM auth_lockouts WHERE key = ?').bind(key).first();
    const windowExpired = !row || now - row.window_start > lockMs;
    const fails = windowExpired ? 1 : row.fails + 1;
    const windowStart = windowExpired ? now : row.window_start;
    const lockedUntil = fails >= maxFails ? now + lockMs : 0;
    await db
      .prepare('INSERT OR REPLACE INTO auth_lockouts (key, fails, window_start, locked_until) VALUES (?, ?, ?, ?)')
      .bind(key, fails, windowStart, lockedUntil)
      .run();
  } catch {}
}

async function clearD1Lockout(db, key) {
  try {
    await db.prepare('DELETE FROM auth_lockouts WHERE key = ?').bind(key).run();
  } catch {}
}

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const url = new URL(req.url);
  const action = url.pathname.replace(/^\/api\/auth\/?/, '').toLowerCase();

  if (req.method === 'GET' && action === 'me') {
    const user = await verifySupabaseUser(req.headers.get('Authorization'));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: cors });
    return Response.json(
      { user: { id: user.id, email: user.email, email_confirmed_at: user.email_confirmed_at, provider: user.provider } },
      { headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  }

  if (action === 'signout') {
    const user = await verifySupabaseUser(req.headers.get('Authorization'));
    if (user?.provider === 'd1' && user.jti) {
      await revokeD1Token(user.jti, user.exp);
    }
    return Response.json({ success: true }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  const db = getD1();
  if (!db) {
    return Response.json({ error: 'Auth database not configured.' }, { status: 503, headers: cors });
  }

  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`auth:${ip}`, 'guest');
    if (!limit.allowed) {
      return Response.json({ error: `Rate limit active. Retry in ${limit.reset}s.` }, { status: 429, headers: cors });
    }

    const rawBody = await req.text();
    if (rawBody.length > 8192) {
      return Response.json({ error: 'Payload too large.' }, { status: 413, headers: cors });
    }
    let body = null;
    try { body = JSON.parse(rawBody); } catch {}
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');

    if (!EMAIL_RE.test(email) || email.length > 160 || /[\x00-\x1f\x7f]/.test(email)) {
      return Response.json({ error: 'Enter a valid email address.' }, { status: 400, headers: cors });
    }
    if (password.includes('\0') || password.length > 128) {
      return Response.json({ error: 'Invalid credential format.' }, { status: 400, headers: cors });
    }

    await ensureAuthTables(db);

    if (action === 'signup') {
      const ipLock = await checkD1Lockout(db, `signup:${ip}`);
      if (ipLock.blocked) {
        return Response.json({ error: `Too many signup attempts. Retry in ${ipLock.reset}s.` }, { status: 429, headers: cors });
      }
      const turnstile = await verifyTurnstileToken(body?.turnstileToken, ip);
      if (!turnstile.ok) {
        return Response.json({ error: turnstile.error, turnstileRequired: true }, { status: 403, headers: cors });
      }
      if (password.length < 8) {
        return Response.json({ error: 'Password must be 8–128 characters.' }, { status: 400, headers: cors });
      }
      const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
      if (existing) {
        await recordD1AuthFailure(db, `signup:${ip}`, 12, 900_000);
        return Response.json({ error: 'An account with this email already exists.' }, { status: 409, headers: cors });
      }

      const id = 'usr_' + crypto.randomUUID();
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await hashPassword(password, salt);
      await db
        .prepare('INSERT INTO users (id, email, password_hash, salt, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(id, email, toHex(hash), toHex(salt), Date.now())
        .run();

      const nowSec = Math.floor(Date.now() / 1000);
      const access_token = await signD1Jwt({
        sub: id,
        email,
        jti: crypto.randomUUID(),
        iat: nowSec,
        exp: nowSec + 60 * 60 * 24 * 14,
      });
      return Response.json(
        { access_token, user: { id, email, email_confirmed_at: 'verified' } },
        { headers: { ...cors, 'Cache-Control': 'no-store' } }
      );
    }

    if (action === 'signin') {
      const lockKey = `signin:${ip}:${email}`;
      const lock = await checkD1Lockout(db, lockKey);
      if (lock.blocked) {
        return Response.json({ error: `Too many failed sign-in attempts. Retry in ${lock.reset}s.` }, { status: 429, headers: cors });
      }
      if (password.length < 6) {
        await recordD1AuthFailure(db, lockKey);
        return Response.json({ error: 'Invalid email or password.' }, { status: 401, headers: cors });
      }
      const row = await db
        .prepare('SELECT id, email, password_hash, salt FROM users WHERE email = ?')
        .bind(email)
        .first();
      if (!row) {
        // Equal PBKDF2 work prevents email existence timing side-channel
        await hashPassword(password, DUMMY_SALT);
        await recordD1AuthFailure(db, lockKey);
        return Response.json({ error: 'Invalid email or password.' }, { status: 401, headers: cors });
      }
      const computed = await hashPassword(password, fromHex(row.salt));
      if (!timingSafeEqual(computed, fromHex(row.password_hash))) {
        await recordD1AuthFailure(db, lockKey);
        return Response.json({ error: 'Invalid email or password.' }, { status: 401, headers: cors });
      }
      await clearD1Lockout(db, lockKey);
      const nowSec = Math.floor(Date.now() / 1000);
      const access_token = await signD1Jwt({
        sub: row.id,
        email: row.email,
        jti: crypto.randomUUID(),
        iat: nowSec,
        exp: nowSec + 60 * 60 * 24 * 14,
      });
      return Response.json(
        { access_token, user: { id: row.id, email: row.email, email_confirmed_at: 'verified' } },
        { headers: { ...cors, 'Cache-Control': 'no-store' } }
      );
    }

    return Response.json({ error: 'Unknown auth action.' }, { status: 404, headers: cors });
  } catch {
    return Response.json({ error: 'Authentication service error.' }, { status: 500, headers: cors });
  }
}
