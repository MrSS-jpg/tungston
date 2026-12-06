import {
  checkRateLimit,
  getClientIp,
  getCorsHeaders,
  getD1,
  isOriginAllowed,
  signD1Jwt,
  verifySupabaseUser,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

async function ensureUsersTable(db) {
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL);'
    )
    .run();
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
    return Response.json({ user }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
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

    if (!EMAIL_RE.test(email) || email.length > 160) {
      return Response.json({ error: 'Enter a valid email address.' }, { status: 400, headers: cors });
    }

    await ensureUsersTable(db);

    if (action === 'signup') {
      if (password.length < 8 || password.length > 128) {
        return Response.json({ error: 'Password must be 8–128 characters.' }, { status: 400, headers: cors });
      }
      const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
      if (existing) {
        return Response.json({ error: 'An account with this email already exists.' }, { status: 409, headers: cors });
      }

      const id = 'usr_' + crypto.randomUUID();
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await hashPassword(password, salt);
      await db
        .prepare('INSERT INTO users (id, email, password_hash, salt, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(id, email, toHex(hash), toHex(salt), Date.now())
        .run();

      const access_token = await signD1Jwt({
        sub: id,
        email,
        exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14,
      });
      return Response.json(
        { access_token, user: { id, email, email_confirmed_at: 'verified' } },
        { headers: { ...cors, 'Cache-Control': 'no-store' } }
      );
    }

    if (action === 'signin') {
      if (password.length < 6) {
        return Response.json({ error: 'Invalid email or password.' }, { status: 401, headers: cors });
      }
      const row = await db
        .prepare('SELECT id, email, password_hash, salt FROM users WHERE email = ?')
        .bind(email)
        .first();
      if (!row) {
        return Response.json({ error: 'Invalid email or password.' }, { status: 401, headers: cors });
      }
      const computed = await hashPassword(password, fromHex(row.salt));
      if (!timingSafeEqual(computed, fromHex(row.password_hash))) {
        return Response.json({ error: 'Invalid email or password.' }, { status: 401, headers: cors });
      }
      const access_token = await signD1Jwt({
        sub: row.id,
        email: row.email,
        exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14,
      });
      return Response.json(
        { access_token, user: { id: row.id, email: row.email, email_confirmed_at: 'verified' } },
        { headers: { ...cors, 'Cache-Control': 'no-store' } }
      );
    }

    return Response.json({ error: 'Unknown auth action.' }, { status: 404, headers: cors });
  } catch (err) {
    return Response.json({ error: err?.message || 'Authentication failed.' }, { status: 500, headers: cors });
  }
}
