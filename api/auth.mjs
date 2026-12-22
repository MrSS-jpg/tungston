import {
  buildSessionCookie,
  checkDurableRateLimit,
  createCloudSession,
  getAuthSecret,
  getClientIp,
  getCorsHeaders,
  getD1,
  isOriginAllowed,
  listCloudSessions,
  parseCookies,
  readEnv,
  revokeAllCloudSessions,
  revokeCloudSession,
  revokeD1Token,
  verifySupabaseUser,
  verifyTurnstileToken,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const DUMMY_SALT = new Uint8Array([11, 22, 33, 44, 55, 66, 77, 88, 99, 100, 111, 122, 133, 144, 155, 166]);
const ALLOWED_HOSTS_RE = /^(?:tungston\.pages\.dev|[a-z0-9-]+\.tungston\.pages\.dev|tungston\.saisaran-llt723\.workers\.dev|tungston-hazel\.vercel\.app)$/i;
const OAUTH_STATE_COOKIE = 'tg_oauth_state';
const OAUTH_HANDOFF_COOKIE = 'tg_oauth_handoff';

function jsonWithCookies(data, status, baseHeaders, cookies = []) {
  const headers = new Headers({ ...baseHeaders, 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(JSON.stringify(data), { status, headers });
}

function toB64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(str) {
  const padded = String(str || '').replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(str || '').length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function getTrustedSiteOrigin(url) {
  const host = (url.hostname || '').toLowerCase();
  if (ALLOWED_HOSTS_RE.test(host)) return `https://${url.host}`;
  if (host === 'localhost' || host === '127.0.0.1') return `${url.protocol}//${url.host}`;
  return 'https://tungston.pages.dev';
}

function cookieAttrs(origin, maxAgeSec) {
  const sec = origin.startsWith('https://') ? '; Secure' : '';
  return `Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${sec}`;
}

async function signCookieValue(payloadObj, secret) {
  const body = toB64Url(new TextEncoder().encode(JSON.stringify(payloadObj)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return `${body}.${toB64Url(new Uint8Array(sig))}`;
}

async function verifyCookieValue(token, secret) {
  if (!token || !secret || typeof token !== 'string' || token.length > 4096) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);
  try {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('HMAC', key, fromB64Url(sigB64), new TextEncoder().encode(body));
    if (!ok) return null;
    const parsed = JSON.parse(new TextDecoder().decode(fromB64Url(body)));
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function redirectWithCookies(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}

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

let ensuredAuthDbRef = null;

async function ensureAuthTables(db) {
  if (!db || ensuredAuthDbRef === db) return;
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL, auth_provider TEXT DEFAULT \'password\', google_sub TEXT, display_name TEXT);'
    )
    .run();
  for (const alterSql of [
    "ALTER TABLE users ADD COLUMN auth_provider TEXT DEFAULT 'password'",
    'ALTER TABLE users ADD COLUMN google_sub TEXT',
    'ALTER TABLE users ADD COLUMN display_name TEXT',
    'ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0',
  ]) {
    try { await db.prepare(alterSql).run(); } catch {}
  }
  try { await db.prepare('CREATE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub)').run(); } catch {}
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS auth_lockouts (key TEXT PRIMARY KEY, fails INTEGER NOT NULL, window_start INTEGER NOT NULL, locked_until INTEGER NOT NULL);'
    )
    .run();
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS auth_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, email TEXT NOT NULL, kind TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER);'
    )
    .run();
  ensuredAuthDbRef = db;
}

async function sha256Hex(raw) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(raw || '')));
  return toHex(new Uint8Array(digest));
}

async function issueAuthToken(db, { userId, email, kind, ttlMs }) {
  const rawToken = toB64Url(crypto.getRandomValues(new Uint8Array(24)));
  const tokenHash = await sha256Hex(rawToken);
  await db
    .prepare('INSERT INTO auth_tokens (token_hash, user_id, email, kind, expires_at, used_at) VALUES (?, ?, ?, ?, ?, NULL)')
    .bind(tokenHash, userId, email, kind, Date.now() + ttlMs)
    .run();
  return rawToken;
}

async function sendAuthEmail(to, subject, html) {
  const apiKey = readEnv('RESEND_API_KEY').trim();
  if (!apiKey) return { sent: false, reason: 'missing_key' };
  const from = readEnv('RESEND_FROM_EMAIL').trim() || 'Tungston <noreply@tungston.pages.dev>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [to], subject, html }),
      signal: AbortSignal.timeout(6000),
    });
    return { sent: res.ok };
  } catch {
    return { sent: false, reason: 'network' };
  }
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
  const url = new URL(req.url);
  const action = url.pathname.replace(/^\/api\/auth\/?/, '').replace(/\/+$/, '').toLowerCase();
  const origin = getTrustedSiteOrigin(url);

  // Top-level OAuth browser GET navigations (protected by HMAC state + PKCE cookie, not cross-site Origin headers)
  if (req.method === 'GET' && action === 'google') {
    const clientId = readEnv('GOOGLE_CLIENT_ID').trim();
    const clientSecret = readEnv('GOOGLE_CLIENT_SECRET').trim();
    const secret = getAuthSecret();
    const db = getD1();
    if (!clientId || !clientSecret || !secret || !db) {
      return redirectWithCookies(`${origin}/#google-setup-needed`);
    }
    const rawView = (url.searchParams.get('view') || 'ai').toLowerCase();
    const view = ['dashboard', 'ai', 'playground', 'forgery'].includes(rawView) ? rawView : 'ai';
    const state = toB64Url(crypto.getRandomValues(new Uint8Array(24)));
    const verifier = toB64Url(crypto.getRandomValues(new Uint8Array(32)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = toB64Url(new Uint8Array(digest));

    const signedState = await signCookieValue({ state, verifier, view, exp: Date.now() + 600_000 }, secret);
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', `${origin}/api/auth/google/callback`);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('prompt', 'select_account');

    return redirectWithCookies(authUrl.toString(), [`${OAUTH_STATE_COOKIE}=${signedState}; ${cookieAttrs(origin, 600)}`]);
  }

  if (req.method === 'GET' && action === 'google/callback') {
    const clearStateCookie = `${OAUTH_STATE_COOKIE}=; ${cookieAttrs(origin, 0)}`;
    const errParam = url.searchParams.get('error');
    if (errParam) {
      return redirectWithCookies(
        `${origin}/#${errParam === 'access_denied' ? 'google-auth-cancelled' : 'google-auth-error'}`,
        [clearStateCookie]
      );
    }

    const clientId = readEnv('GOOGLE_CLIENT_ID').trim();
    const clientSecret = readEnv('GOOGLE_CLIENT_SECRET').trim();
    const secret = getAuthSecret();
    const db = getD1();
    if (!clientId || !clientSecret || !secret || !db) {
      return redirectWithCookies(`${origin}/#google-setup-needed`, [clearStateCookie]);
    }

    const cookies = parseCookies(req);
    const cookieData = await verifyCookieValue(cookies[OAUTH_STATE_COOKIE], secret);
    const code = url.searchParams.get('code') || '';
    const state = url.searchParams.get('state') || '';
    if (!cookieData || !code || !state) {
      return redirectWithCookies(`${origin}/#google-auth-error`, [clearStateCookie]);
    }
    const te = new TextEncoder();
    if (!timingSafeEqual(te.encode(state), te.encode(String(cookieData.state || '')))) {
      return redirectWithCookies(`${origin}/#google-auth-error`, [clearStateCookie]);
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: `${origin}/api/auth/google/callback`,
          grant_type: 'authorization_code',
          code_verifier: cookieData.verifier,
        }),
        signal: AbortSignal.timeout(6500),
      });
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData?.access_token) {
        return redirectWithCookies(`${origin}/#google-auth-error`, [clearStateCookie]);
      }

      const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
        signal: AbortSignal.timeout(5500),
      });
      const profile = await infoRes.json().catch(() => ({}));
      const email = String(profile?.email || '').trim().toLowerCase();
      const googleSub = String(profile?.sub || '').trim();
      const displayName = String(profile?.name || email.split('@')[0] || 'Member')
        .replace(/[\x00-\x1f\x7f]/g, '')
        .slice(0, 80);

      if (!infoRes.ok || !googleSub || !profile?.email_verified || !EMAIL_RE.test(email)) {
        return redirectWithCookies(`${origin}/#google-auth-error`, [clearStateCookie]);
      }

      await ensureAuthTables(db);
      let existing = await db
        .prepare('SELECT id, email, google_sub, password_hash FROM users WHERE google_sub = ?')
        .bind(googleSub)
        .first();
      if (!existing) {
        existing = await db
          .prepare('SELECT id, email, google_sub, password_hash FROM users WHERE email = ?')
          .bind(email)
          .first();
      }

      let userId;
      if (existing) {
        if (existing.google_sub && existing.google_sub !== googleSub) {
          return redirectWithCookies(`${origin}/#google-auth-error`, [clearStateCookie]);
        }
        userId = existing.id;
        await db
          .prepare('UPDATE users SET google_sub = ?, display_name = ?, auth_provider = ?, email_verified = 1 WHERE id = ?')
          .bind(googleSub, displayName, 'google', userId)
          .run();
        // Account pre-hijacking defense: if this email already had a password account,
        // Google's verified ownership supersedes it. Convert to Google-only and revoke
        // any sessions an attacker may have created via unverified password signup.
        if (existing.password_hash && existing.password_hash !== '!GOOGLE_OAUTH!') {
          await db
            .prepare("UPDATE users SET password_hash = '!GOOGLE_OAUTH!', salt = '!GOOGLE!' WHERE id = ?")
            .bind(userId)
            .run();
          try { await revokeAllCloudSessions(db, userId); } catch {}
        }
      } else {
        userId = 'usr_' + crypto.randomUUID();
        await db
          .prepare('INSERT INTO users (id, email, password_hash, salt, created_at, auth_provider, google_sub, display_name, email_verified) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)')
          .bind(userId, email, '!GOOGLE_OAUTH!', '!GOOGLE!', Date.now(), 'google', googleSub, displayName)
          .run();
      }

      const handoff = await signCookieValue(
        {
          hid: 'hnd_' + crypto.randomUUID(),
          user: { id: userId, email, name: displayName, auth_provider: 'google', provider: 'd1', email_confirmed_at: 'verified' },
          view: cookieData.view || 'ai',
          exp: Date.now() + 90_000,
        },
        secret
      );
      return redirectWithCookies(`${origin}/#google-auth=ready`, [
        clearStateCookie,
        `${OAUTH_HANDOFF_COOKIE}=${handoff}; ${cookieAttrs(origin, 90)}`,
      ]);
    } catch {
      return redirectWithCookies(`${origin}/#google-auth-error`, [clearStateCookie]);
    }
  }

  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  if (req.method === 'GET' && action === 'me') {
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: cors });
    return Response.json(
      {
        user: {
          id: user.id,
          email: user.email,
          name: user.name || null,
          auth_provider: user.auth_provider || 'password',
          email_confirmed_at: user.email_confirmed_at,
          provider: user.provider,
        },
        sessionId: user.sid || null,
      },
      { headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  if (req.method === 'GET' && action === 'sessions') {
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: cors });
    const db = getD1();
    if (!db) return Response.json({ error: 'Session database unavailable.' }, { status: 503, headers: cors });
    const sessions = await listCloudSessions(db, user.id, user.sid || null);
    return Response.json({ ok: true, sessions }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  }

  if (action === 'google/exchange') {
    const ip = getClientIp(req);
    const limit = await checkDurableRateLimit(`gex:${ip}`, 'guest');
    const clearHandoff = `${OAUTH_HANDOFF_COOKIE}=; ${cookieAttrs(origin, 0)}`;
    if (!limit.allowed) {
      return jsonWithCookies({ error: `Rate limit active. Retry in ${limit.reset}s.` }, 429, cors, [clearHandoff]);
    }
    const secret = getAuthSecret();
    const cookies = parseCookies(req);
    const handoff = await verifyCookieValue(cookies[OAUTH_HANDOFF_COOKIE], secret);
    if (!handoff?.user?.id || !handoff?.hid) {
      return jsonWithCookies({ error: 'Google sign-in session expired. Please try again.' }, 401, cors, [clearHandoff]);
    }
    const db = getD1();
    if (!db) {
      return jsonWithCookies({ error: 'Auth database not configured.' }, 503, cors, [clearHandoff]);
    }
    try {
      await db.prepare('CREATE TABLE IF NOT EXISTS revoked_tokens (jti TEXT PRIMARY KEY, exp INTEGER NOT NULL);').run();
      await db.prepare('INSERT INTO revoked_tokens (jti, exp) VALUES (?, ?)').bind(handoff.hid, Math.ceil(handoff.exp / 1000)).run();
    } catch {
      return jsonWithCookies({ error: 'Google sign-in link already used. Please sign in again.' }, 401, cors, [clearHandoff]);
    }
    const cloudSes = await createCloudSession(db, req, handoff.user, origin);
    return jsonWithCookies(
      { ok: true, sessionId: cloudSes.sessionId, user: handoff.user, view: handoff.view || 'ai' },
      200,
      cors,
      [clearHandoff, cloudSes.cookie]
    );
  }

  if (action === 'signout') {
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    const db = getD1();
    if (user?.provider === 'd1') {
      if (user.sid && db) await revokeCloudSession(db, user.sid, user.id);
      if (user.jti) await revokeD1Token(user.jti, user.exp);
    }
    return jsonWithCookies({ success: true }, 200, cors, [buildSessionCookie('', origin, 0)]);
  }

  if (action === 'signout-all') {
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: cors });
    const db = getD1();
    if (db) await revokeAllCloudSessions(db, user.id);
    if (user.jti) await revokeD1Token(user.jti, user.exp);
    return jsonWithCookies({ success: true }, 200, cors, [buildSessionCookie('', origin, 0)]);
  }

  if (action === 'sessions/revoke') {
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: cors });
    const db = getD1();
    if (!db) return Response.json({ error: 'Session database unavailable.' }, { status: 503, headers: cors });
    const body = await req.json().catch(() => ({}));
    const targetSid = typeof body?.sessionId === 'string' ? body.sessionId.trim().slice(0, 80) : '';
    if (!targetSid) return Response.json({ error: 'Missing sessionId.' }, { status: 400, headers: cors });
    await revokeCloudSession(db, targetSid, user.id);
    await revokeD1Token(targetSid);
    const clearCookies = targetSid === user.sid ? [buildSessionCookie('', origin, 0)] : [];
    return jsonWithCookies({ ok: true, revokedCurrent: targetSid === user.sid }, 200, cors, clearCookies);
  }

  if (action === 'resend-verification') {
    const ip = getClientIp(req);
    const limit = await checkDurableRateLimit(`resend:${ip}`, 'guest');
    if (!limit.allowed) return Response.json({ error: `Rate limit active (${limit.reset}s).` }, { status: 429, headers: cors });
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    if (!user?.id || user.provider !== 'd1') return Response.json({ error: 'Sign in required.' }, { status: 401, headers: cors });
    if (!readEnv('RESEND_API_KEY').trim()) {
      return Response.json({ error: 'Verification email delivery is temporarily unavailable. Try Google Sign-In for instant verified access.' }, { status: 503, headers: cors });
    }
    const db = getD1();
    if (!db) return Response.json({ error: 'Auth database unavailable.' }, { status: 503, headers: cors });
    await ensureAuthTables(db);
    const rawToken = await issueAuthToken(db, { userId: user.id, email: user.email, kind: 'verify', ttlMs: 86_400_000 });
    const link = `${origin}/#verify-email=${encodeURIComponent(rawToken)}`;
    const sent = await sendAuthEmail(
      user.email,
      'Verify your Tungston Member email',
      `<p>Click below to verify your Tungston email address:</p><p><a href="${link}">${link}</a></p><p>Expires in 24 hours.</p>`
    );
    if (!sent.sent) return Response.json({ error: 'Could not send verification email right now.' }, { status: 502, headers: cors });
    return Response.json({ ok: true }, { headers: cors });
  }

  const db = getD1();
  if (!db) {
    return Response.json({ error: 'Auth database not configured.' }, { status: 503, headers: cors });
  }

  try {
    const ip = getClientIp(req);
    const limit = await checkDurableRateLimit(`auth:${ip}`, 'guest');
    if (!limit.allowed) {
      return Response.json({ error: `Rate limit active. Retry in ${limit.reset}s.` }, { status: 429, headers: cors });
    }

    const rawBody = await req.text();
    if (rawBody.length > 8192) {
      return Response.json({ error: 'Payload too large.' }, { status: 413, headers: cors });
    }
    let body = null;
    try { body = JSON.parse(rawBody); } catch {}

    await ensureAuthTables(db);

    if (action === 'verify-email') {
      const token = typeof body?.token === 'string' ? body.token.trim() : '';
      if (!token || token.length > 256) return Response.json({ error: 'Invalid verification token.' }, { status: 400, headers: cors });
      const tokenHash = await sha256Hex(token);
      const row = await db
        .prepare("SELECT token_hash, user_id, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND kind = 'verify'")
        .bind(tokenHash)
        .first();
      if (!row || row.used_at || Date.now() > Number(row.expires_at)) {
        return Response.json({ error: 'Verification link expired or already used.' }, { status: 400, headers: cors });
      }
      await db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').bind(row.user_id).run();
      await db.prepare('UPDATE auth_tokens SET used_at = ? WHERE token_hash = ?').bind(Date.now(), tokenHash).run();
      return Response.json({ ok: true }, { headers: cors });
    }

    if (action === 'update-password') {
      const token = typeof body?.token === 'string' ? body.token.trim() : '';
      const newPassword = String(body?.password || '');
      if (!token || token.length > 256) return Response.json({ error: 'Missing or invalid reset token.' }, { status: 400, headers: cors });
      if (newPassword.includes('\0') || newPassword.length < 8 || newPassword.length > 128) {
        return Response.json({ error: 'Password must be 8–128 characters.' }, { status: 400, headers: cors });
      }
      const tokenHash = await sha256Hex(token);
      const row = await db
        .prepare("SELECT token_hash, user_id, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND kind = 'reset'")
        .bind(tokenHash)
        .first();
      if (!row || row.used_at || Date.now() > Number(row.expires_at)) {
        return Response.json({ error: 'Password reset link expired or already used.' }, { status: 400, headers: cors });
      }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await hashPassword(newPassword, salt);
      await db
        .prepare("UPDATE users SET password_hash = ?, salt = ?, auth_provider = 'password', email_verified = 1 WHERE id = ?")
        .bind(toHex(hash), toHex(salt), row.user_id)
        .run();
      await db.prepare('UPDATE auth_tokens SET used_at = ? WHERE token_hash = ?').bind(Date.now(), tokenHash).run();
      await revokeAllCloudSessions(db, row.user_id);
      return jsonWithCookies({ ok: true }, 200, cors, [buildSessionCookie('', origin, 0)]);
    }

    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');

    if (!EMAIL_RE.test(email) || email.length > 160 || /[\x00-\x1f\x7f]/.test(email)) {
      return Response.json({ error: 'Enter a valid email address.' }, { status: 400, headers: cors });
    }

    if (action === 'reset') {
      if (!readEnv('RESEND_API_KEY').trim()) {
        return Response.json(
          { error: 'Password reset emails are temporarily unavailable. Try signing in with Google or retry later.' },
          { status: 503, headers: cors }
        );
      }
      const row = await db
        .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
        .bind(email)
        .first();
      if (row?.id && row.password_hash !== '!GOOGLE_OAUTH!') {
        const rawToken = await issueAuthToken(db, { userId: row.id, email: row.email, kind: 'reset', ttlMs: 1_800_000 });
        const link = `${origin}/#reset-token=${encodeURIComponent(rawToken)}`;
        await sendAuthEmail(
          row.email,
          'Reset your Tungston password',
          `<p>Click below to set a new password for your Tungston account:</p><p><a href="${link}">${link}</a></p><p>Expires in 30 minutes.</p>`
        );
      }
      return Response.json(
        { ok: true, message: 'If an account matches that email, a password reset link has been sent.' },
        { headers: cors }
      );
    }

    if (password.includes('\0') || password.length > 128) {
      return Response.json({ error: 'Invalid credential format.' }, { status: 400, headers: cors });
    }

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
        // Equal PBKDF2 work + generic message eliminates signup email enumeration (S10)
        await hashPassword(password, DUMMY_SALT);
        await recordD1AuthFailure(db, `signup:${ip}`, 12, 900_000);
        return Response.json(
          { error: 'Unable to create account with these details. Already registered? Use Sign In or Continue with Google.' },
          { status: 400, headers: cors }
        );
      }

      const id = 'usr_' + crypto.randomUUID();
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await hashPassword(password, salt);
      const emailVerifyEnabled = Boolean(readEnv('RESEND_API_KEY').trim());
      await db
        .prepare('INSERT INTO users (id, email, password_hash, salt, created_at, email_verified) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, email, toHex(hash), toHex(salt), Date.now(), emailVerifyEnabled ? 0 : 1)
        .run();

      let verificationSent = false;
      if (emailVerifyEnabled) {
        const rawToken = await issueAuthToken(db, { userId: id, email, kind: 'verify', ttlMs: 86_400_000 });
        const link = `${origin}/#verify-email=${encodeURIComponent(rawToken)}`;
        const mailRes = await sendAuthEmail(
          email,
          'Verify your Tungston Member email',
          `<p>Welcome to Tungston! Click below to verify your email address:</p><p><a href="${link}">${link}</a></p><p>Expires in 24 hours.</p>`
        );
        verificationSent = mailRes.sent;
      }

      const userObj = { id, email, auth_provider: 'password', email_confirmed_at: emailVerifyEnabled ? null : 'verified' };
      const cloudSes = await createCloudSession(db, req, userObj, origin);
      return jsonWithCookies(
        { ok: true, verificationSent, sessionId: cloudSes.sessionId, user: userObj },
        200,
        cors,
        [cloudSes.cookie]
      );
    }

    if (action === 'signin') {
      const lockKey = `signin:${ip}:${email}`;
      const acctLockKey = `signin_acct:${email}`;
      const [lock, acctLock] = await Promise.all([
        checkD1Lockout(db, lockKey),
        checkD1Lockout(db, acctLockKey),
      ]);
      if (lock.blocked || acctLock.blocked) {
        const waitSec = Math.max(lock.reset || 0, acctLock.reset || 0);
        return Response.json({ error: `Too many failed sign-in attempts. Retry in ${waitSec}s.` }, { status: 429, headers: cors });
      }
      if (password.length < 6) {
        await Promise.all([
          recordD1AuthFailure(db, lockKey),
          recordD1AuthFailure(db, acctLockKey, 20, 1_800_000),
        ]);
        return Response.json({ error: 'Invalid email or password.' }, { status: 401, headers: cors });
      }
      const row = await db
        .prepare('SELECT id, email, password_hash, salt, display_name, auth_provider, email_verified FROM users WHERE email = ?')
        .bind(email)
        .first();
      if (!row) {
        // Equal PBKDF2 work prevents email existence timing side-channel
        await hashPassword(password, DUMMY_SALT);
        await Promise.all([
          recordD1AuthFailure(db, lockKey),
          recordD1AuthFailure(db, acctLockKey, 20, 1_800_000),
        ]);
        return Response.json({ error: 'Invalid email or password.' }, { status: 401, headers: cors });
      }
      if (row.password_hash === '!GOOGLE_OAUTH!') {
        await hashPassword(password, DUMMY_SALT);
        await Promise.all([
          recordD1AuthFailure(db, lockKey),
          recordD1AuthFailure(db, acctLockKey, 20, 1_800_000),
        ]);
        return Response.json({ error: 'Invalid email or password. If you signed up with Google, click "Continue with Google".' }, { status: 401, headers: cors });
      }
      const computed = await hashPassword(password, fromHex(row.salt));
      if (!timingSafeEqual(computed, fromHex(row.password_hash))) {
        await Promise.all([
          recordD1AuthFailure(db, lockKey),
          recordD1AuthFailure(db, acctLockKey, 20, 1_800_000),
        ]);
        return Response.json({ error: 'Invalid email or password.' }, { status: 401, headers: cors });
      }
      await Promise.all([clearD1Lockout(db, lockKey), clearD1Lockout(db, acctLockKey)]);
      const emailVerifyEnabled = Boolean(readEnv('RESEND_API_KEY').trim());
      const userObj = {
        id: row.id,
        email: row.email,
        name: row.display_name || null,
        auth_provider: row.auth_provider || 'password',
        email_confirmed_at: !emailVerifyEnabled || Number(row.email_verified) === 1 ? 'verified' : null,
      };
      const cloudSes = await createCloudSession(db, req, userObj, origin);
      return jsonWithCookies(
        { ok: true, sessionId: cloudSes.sessionId, user: userObj },
        200,
        cors,
        [cloudSes.cookie]
      );
    }

    return Response.json({ error: 'Unknown auth action.' }, { status: 404, headers: cors });
  } catch {
    return Response.json({ error: 'Authentication service error.' }, { status: 500, headers: cors });
  }
}
