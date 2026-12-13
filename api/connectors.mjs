import {
  checkDurableRateLimit,
  decryptSecretAtRest,
  encryptSecretAtRest,
  getAuthSecret,
  getClientIp,
  getCorsHeaders,
  getD1,
  isOriginAllowed,
  parseCookies,
  readEnv,
  sanitizeHeaderToken,
  verifySupabaseUser,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

const CONNECTOR_OAUTH_COOKIE = 'tg_conn_oauth';
const MAX_PULL_CHARS = 14_000;

const CONNECTORS_CATALOG = {
  gmail: {
    id: 'gmail',
    name: 'Gmail',
    authType: 'google_oauth',
    scope: 'https://www.googleapis.com/auth/gmail.readonly',
    readOnly: true,
    hint: 'Read recent or matching emails (subjects, senders & snippets).',
  },
  gcal: {
    id: 'gcal',
    name: 'Google Calendar',
    authType: 'google_oauth',
    scope: 'https://www.googleapis.com/auth/calendar.readonly',
    readOnly: true,
    hint: 'Read upcoming meetings, times & event summaries.',
  },
  gdrive: {
    id: 'gdrive',
    name: 'Google Drive',
    authType: 'google_oauth',
    scope: 'https://www.googleapis.com/auth/drive.readonly',
    readOnly: true,
    hint: 'Search Drive files and pull readable Google Docs text.',
  },
  github: {
    id: 'github',
    name: 'GitHub',
    authType: 'token',
    readOnly: true,
    hint: 'Read your repositories, recent issues & pull requests via a read-only PAT.',
  },
  notion: {
    id: 'notion',
    name: 'Notion',
    authType: 'token',
    readOnly: true,
    hint: 'Search & read pages shared with your Notion integration token.',
  },
};

const ALLOWED_ORIGINS_RE = /^(?:tungston\.pages\.dev|[a-z0-9-]+\.tungston\.pages\.dev|tungston\.saisaran-llt723\.workers\.dev|tungston-hazel\.vercel\.app)$/i;

function getTrustedOrigin(url) {
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return url.origin;
  if (ALLOWED_ORIGINS_RE.test(url.hostname)) return `https://${url.hostname}`;
  return 'https://tungston.pages.dev';
}

function cookieAttrs(origin, maxAgeSec) {
  const isHttps = origin.startsWith('https://');
  return `Path=/; HttpOnly; SameSite=Lax; ${isHttps ? 'Secure; ' : ''}Max-Age=${maxAgeSec}`;
}

function toB64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromB64Url(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signStateCookie(obj, secret) {
  const payload = toB64Url(new TextEncoder().encode(JSON.stringify(obj)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return `${payload}.${toB64Url(new Uint8Array(sig))}`;
}

async function verifyStateCookie(raw, secret) {
  if (!raw || !secret || typeof raw !== 'string') return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  try {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('HMAC', key, fromB64Url(parts[1]), new TextEncoder().encode(parts[0]));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64Url(parts[0])));
    if (!data?.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

let ensuredConnectorsDbRef = null;

async function ensureConnectorsTable(db) {
  if (!db || ensuredConnectorsDbRef === db) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS user_connectors (
        user_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        scope TEXT DEFAULT '',
        access_token_enc TEXT NOT NULL,
        refresh_token_enc TEXT DEFAULT '',
        expires_at INTEGER,
        account_label TEXT DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, provider)
      );`
    )
    .run();
  ensuredConnectorsDbRef = db;
}

function redirectWithCookies(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}

async function upsertConnector(db, { userId, provider, scope, accessToken, refreshToken, expiresAt, accountLabel }) {
  const now = Date.now();
  const encAccess = await encryptSecretAtRest(accessToken);
  const encRefresh = refreshToken ? await encryptSecretAtRest(refreshToken) : '';
  await db
    .prepare(
      `INSERT INTO user_connectors (user_id, provider, scope, access_token_enc, refresh_token_enc, expires_at, account_label, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, provider) DO UPDATE SET
         scope = excluded.scope,
         access_token_enc = excluded.access_token_enc,
         refresh_token_enc = CASE WHEN excluded.refresh_token_enc != '' THEN excluded.refresh_token_enc ELSE user_connectors.refresh_token_enc END,
         expires_at = excluded.expires_at,
         account_label = CASE WHEN excluded.account_label != '' THEN excluded.account_label ELSE user_connectors.account_label END,
         updated_at = excluded.updated_at`
    )
    .bind(userId, provider, scope || '', encAccess, encRefresh, expiresAt || null, (accountLabel || '').slice(0, 120), now, now)
    .run();
}

async function getValidGoogleConnectorToken(db, row) {
  let accessToken = await decryptSecretAtRest(row.access_token_enc);
  const refreshToken = await decryptSecretAtRest(row.refresh_token_enc);
  const expired = row.expires_at && Date.now() > Number(row.expires_at) - 60_000;

  if ((!accessToken || expired) && refreshToken) {
    const clientId = readEnv('GOOGLE_CLIENT_ID').trim();
    const clientSecret = readEnv('GOOGLE_CLIENT_SECRET').trim();
    if (clientId && clientSecret) {
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
        signal: AbortSignal.timeout(8000),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.access_token) {
        accessToken = json.access_token;
        const nextExp = typeof json.expires_in === 'number' ? Date.now() + json.expires_in * 1000 : null;
        await upsertConnector(db, {
          userId: row.user_id,
          provider: row.provider,
          scope: row.scope,
          accessToken,
          refreshToken: json.refresh_token || refreshToken,
          expiresAt: nextExp,
          accountLabel: row.account_label,
        });
      }
    }
  }
  return accessToken;
}

function getHeader(headers, name) {
  if (!Array.isArray(headers)) return '';
  const target = name.toLowerCase();
  return String(headers.find((h) => String(h?.name || '').toLowerCase() === target)?.value || '');
}

async function pullGmail(token, query) {
  const q = query ? `?maxResults=6&q=${encodeURIComponent(query)}` : '?maxResults=6';
  const listRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages${q}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!listRes.ok) throw new Error(`Gmail read failed (HTTP ${listRes.status}). Reconnect Gmail if expired.`);
  const listJson = await listRes.json().catch(() => ({}));
  const msgs = Array.isArray(listJson?.messages) ? listJson.messages.slice(0, 6) : [];
  if (!msgs.length) return { title: 'Gmail (No matching emails)', text: 'No emails matched your filter.' };

  const details = await Promise.all(
    msgs.map(async (m) => {
      const r = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) }
      );
      if (!r.ok) return null;
      return r.json().catch(() => null);
    })
  );

  const lines = details
    .filter(Boolean)
    .map((d, i) => {
      const hdrs = d?.payload?.headers;
      const subj = getHeader(hdrs, 'Subject') || '(No Subject)';
      const from = getHeader(hdrs, 'From') || 'Unknown';
      const date = getHeader(hdrs, 'Date') || '';
      const snippet = String(d?.snippet || '').replace(/\s+/g, ' ').trim();
      return `[${i + 1}] Subject: ${subj}\nFrom: ${from}${date ? `\nDate: ${date}` : ''}\nSnippet: ${snippet}`;
    });

  return {
    title: `Gmail (${lines.length} emails)`,
    text: lines.join('\n\n---\n\n').slice(0, MAX_PULL_CHARS),
  };
}

async function pullCalendar(token, query) {
  const nowIso = new Date().toISOString();
  const params = new URLSearchParams({
    timeMin: nowIso,
    maxResults: '10',
    singleEvents: 'true',
    orderBy: 'startTime',
  });
  if (query) params.set('q', query);
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Google Calendar read failed (HTTP ${res.status}). Reconnect if expired.`);
  const json = await res.json().catch(() => ({}));
  const items = Array.isArray(json?.items) ? json.items : [];
  if (!items.length) return { title: 'Google Calendar (No upcoming events)', text: 'No upcoming events matched your filter.' };

  const lines = items.map((ev, i) => {
    const start = ev?.start?.dateTime || ev?.start?.date || '';
    const end = ev?.end?.dateTime || ev?.end?.date || '';
    const desc = String(ev?.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 280);
    return `[${i + 1}] ${ev.summary || '(Untitled event)'}\nWhen: ${start}${end ? ` -> ${end}` : ''}${ev.location ? `\nWhere: ${ev.location}` : ''}${desc ? `\nNotes: ${desc}` : ''}`;
  });

  return {
    title: `Google Calendar (${lines.length} events)`,
    text: lines.join('\n\n---\n\n').slice(0, MAX_PULL_CHARS),
  };
}

async function pullDrive(token, query) {
  const params = new URLSearchParams({
    pageSize: '8',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
  });
  const safeQ = query ? query.replace(/['\\]/g, '') : '';
  params.set('q', safeQ ? `trashed = false and name contains '${safeQ}'` : 'trashed = false');
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Google Drive read failed (HTTP ${res.status}). Reconnect if expired.`);
  const json = await res.json().catch(() => ({}));
  const files = Array.isArray(json?.files) ? json.files : [];
  if (!files.length) return { title: 'Google Drive (No matching files)', text: 'No Drive files matched your filter.' };

  const chunks = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    let preview = '';
    if (i < 2 && f.mimeType === 'application/vnd.google-apps.document') {
      try {
        const exp = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}/export?mimeType=text/plain`,
          { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) }
        );
        if (exp.ok) preview = (await exp.text()).trim().slice(0, 2200);
      } catch {}
    }
    chunks.push(
      `[${i + 1}] ${f.name} (${f.mimeType})\nModified: ${f.modifiedTime || ''}${preview ? `\nPreview:\n${preview}` : ''}`
    );
  }

  return {
    title: `Google Drive (${files.length} files)`,
    text: chunks.join('\n\n---\n\n').slice(0, MAX_PULL_CHARS),
  };
}

async function pullGitHub(token, query) {
  const hdrs = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Tungston-Connectors/1.0',
  };
  if (query) {
    const res = await fetch(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=6`,
      { headers: hdrs, signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) throw new Error(`GitHub read failed (HTTP ${res.status}).`);
    const json = await res.json().catch(() => ({}));
    const items = Array.isArray(json?.items) ? json.items : [];
    if (!items.length) return { title: 'GitHub (No matching repos)', text: 'No repositories matched your search.' };
    const text = items
      .map((r, i) => `[${i + 1}] ${r.full_name} (★ ${r.stargazers_count})\n${r.description || 'No description'}\nUpdated: ${r.updated_at}`)
      .join('\n\n---\n\n');
    return { title: `GitHub Search (${items.length} repos)`, text: text.slice(0, MAX_PULL_CHARS) };
  }

  const [reposRes, issuesRes] = await Promise.all([
    fetch('https://api.github.com/user/repos?sort=updated&per_page=6', { headers: hdrs, signal: AbortSignal.timeout(8000) }),
    fetch('https://api.github.com/issues?filter=all&state=open&per_page=6', { headers: hdrs, signal: AbortSignal.timeout(8000) }),
  ]);
  if (!reposRes.ok) throw new Error(`GitHub read failed (HTTP ${reposRes.status}). Check your token.`);
  const repos = await reposRes.json().catch(() => []);
  const issues = issuesRes.ok ? await issuesRes.json().catch(() => []) : [];
  const parts = [];
  if (Array.isArray(repos) && repos.length) {
    parts.push(
      'RECENT REPOSITORIES:\n' +
        repos.map((r, i) => `[${i + 1}] ${r.full_name} (${r.private ? 'private' : 'public'}) — ${r.description || 'No description'}`).join('\n')
    );
  }
  if (Array.isArray(issues) && issues.length) {
    parts.push(
      'OPEN ISSUES & PRs:\n' +
        issues.map((it, i) => `[${i + 1}] #${it.number} ${it.title} (${it.repository?.full_name || ''})`).join('\n')
    );
  }
  return {
    title: 'GitHub Workspace Snapshot',
    text: (parts.join('\n\n') || 'No repositories or open issues found.').slice(0, MAX_PULL_CHARS),
  };
}

async function pullNotion(token, query) {
  const hdrs = {
    Authorization: `Bearer ${token}`,
    'Notion-Version': '2022-06-28',
    'Content-Type': 'application/json',
  };
  const body = { page_size: 6, sort: { direction: 'descending', timestamp: 'last_edited_time' } };
  if (query) body.query = query;

  const res = await fetch('https://api.notion.com/v1/search', {
    method: 'POST',
    headers: hdrs,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Notion read failed (HTTP ${res.status}). Ensure pages are shared with your integration.`);
  const json = await res.json().catch(() => ({}));
  const results = Array.isArray(json?.results) ? json.results : [];
  if (!results.length) return { title: 'Notion (No shared pages found)', text: 'No shared Notion pages matched. Make sure you shared pages with your integration in Notion.' };

  const blocks = [];
  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    let title = item.id;
    if (item.properties) {
      for (const prop of Object.values(item.properties)) {
        if (prop?.type === 'title' && Array.isArray(prop.title)) {
          title = prop.title.map((t) => t.plain_text || '').join('') || title;
          break;
        }
      }
    } else if (Array.isArray(item.title)) {
      title = item.title.map((t) => t.plain_text || '').join('') || title;
    }

    let excerpt = '';
    if (i < 2 && item.object === 'page') {
      try {
        const blkRes = await fetch(`https://api.notion.com/v1/blocks/${encodeURIComponent(item.id)}/children?page_size=20`, {
          headers: hdrs,
          signal: AbortSignal.timeout(5000),
        });
        if (blkRes.ok) {
          const blkJson = await blkRes.json().catch(() => ({}));
          excerpt = (blkJson?.results || [])
            .map((b) => {
              const rich = b?.[b.type]?.rich_text;
              return Array.isArray(rich) ? rich.map((t) => t.plain_text || '').join('') : '';
            })
            .filter(Boolean)
            .join('\n')
            .slice(0, 2200);
        }
      } catch {}
    }
    blocks.push(`[${i + 1}] ${title} (${item.object})\nEdited: ${item.last_edited_time || ''}${excerpt ? `\n${excerpt}` : ''}`);
  }

  return {
    title: `Notion (${results.length} items)`,
    text: blocks.join('\n\n---\n\n').slice(0, MAX_PULL_CHARS),
  };
}

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '').toLowerCase();
  const origin = getTrustedOrigin(url);

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const db = getD1();
  if (!db) return Response.json({ error: 'Database unavailable.' }, { status: 503, headers: cors });
  await ensureConnectorsTable(db);

  // 1. Google incremental OAuth start: GET /api/connectors/oauth/google?provider=gmail|gcal|gdrive
  if (req.method === 'GET' && path === '/api/connectors/oauth/google') {
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    if (!user?.id) return redirectWithCookies(`${origin}/#connector-auth-required`);

    const provider = String(url.searchParams.get('provider') || '').toLowerCase();
    const meta = CONNECTORS_CATALOG[provider];
    if (!meta || meta.authType !== 'google_oauth') {
      return redirectWithCookies(`${origin}/#connector-error`);
    }

    const clientId = readEnv('GOOGLE_CLIENT_ID').trim();
    const clientSecret = readEnv('GOOGLE_CLIENT_SECRET').trim();
    const secret = getAuthSecret();
    if (!clientId || !clientSecret || !secret) {
      return redirectWithCookies(`${origin}/#connector-setup-needed`);
    }

    const state = toB64Url(crypto.getRandomValues(new Uint8Array(24)));
    const verifier = toB64Url(crypto.getRandomValues(new Uint8Array(32)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = toB64Url(new Uint8Array(digest));

    const signed = await signStateCookie(
      { state, verifier, provider, userId: user.id, exp: Date.now() + 600_000 },
      secret
    );

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', `${origin}/api/connectors/oauth/google/callback`);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', `openid email ${meta.scope}`);
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent select_account');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');

    return redirectWithCookies(authUrl.toString(), [`${CONNECTOR_OAUTH_COOKIE}=${signed}; ${cookieAttrs(origin, 600)}`]);
  }

  // 2. Google incremental OAuth callback
  if (req.method === 'GET' && path === '/api/connectors/oauth/google/callback') {
    const clearCookie = `${CONNECTOR_OAUTH_COOKIE}=; ${cookieAttrs(origin, 0)}`;
    if (url.searchParams.get('error')) {
      return redirectWithCookies(`${origin}/#connector-cancelled`, [clearCookie]);
    }
    const secret = getAuthSecret();
    const cookies = parseCookies(req);
    const saved = await verifyStateCookie(cookies[CONNECTOR_OAUTH_COOKIE], secret);
    const code = url.searchParams.get('code') || '';
    const state = url.searchParams.get('state') || '';
    if (!saved || !code || saved.state !== state || !CONNECTORS_CATALOG[saved.provider]) {
      return redirectWithCookies(`${origin}/#connector-error`, [clearCookie]);
    }

    const user = await verifySupabaseUser(null, req);
    if (!user?.id || user.id !== saved.userId) {
      return redirectWithCookies(`${origin}/#connector-auth-required`, [clearCookie]);
    }

    const clientId = readEnv('GOOGLE_CLIENT_ID').trim();
    const clientSecret = readEnv('GOOGLE_CLIENT_SECRET').trim();
    const tokRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/connectors/oauth/google/callback`,
        grant_type: 'authorization_code',
        code_verifier: saved.verifier,
      }),
    });
    const tokJson = await tokRes.json().catch(() => ({}));
    if (!tokRes.ok || !tokJson.access_token) {
      return redirectWithCookies(`${origin}/#connector-error`, [clearCookie]);
    }

    let label = user.email || '';
    try {
      const uiRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokJson.access_token}` },
      });
      if (uiRes.ok) {
        const ui = await uiRes.json().catch(() => ({}));
        if (ui?.email) label = ui.email;
      }
    } catch {}

    const exp = typeof tokJson.expires_in === 'number' ? Date.now() + tokJson.expires_in * 1000 : null;
    await upsertConnector(db, {
      userId: user.id,
      provider: saved.provider,
      scope: CONNECTORS_CATALOG[saved.provider].scope,
      accessToken: tokJson.access_token,
      refreshToken: tokJson.refresh_token || '',
      expiresAt: exp,
      accountLabel: label,
    });

    return redirectWithCookies(`${origin}/#connector-ok=${saved.provider}`, [clearCookie]);
  }

  if (!isOriginAllowed(req)) {
    return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  }

  const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
  if (!user?.id) {
    return Response.json({ error: 'Sign in (free Member account) to use App Connectors.' }, { status: 401, headers: cors });
  }

  const ip = getClientIp(req);

  // 3. GET /api/connectors -> catalog + current user's connection status
  if (req.method === 'GET' && path === '/api/connectors') {
    const rl = await checkDurableRateLimit(`conn_list:${user.id}`, 'authenticated');
    if (!rl.allowed) return Response.json({ error: 'Rate limit active.' }, { status: 429, headers: cors });

    const res = await db
      .prepare('SELECT provider, account_label, updated_at FROM user_connectors WHERE user_id = ?')
      .bind(user.id)
      .all();
    const connectedMap = new Map((res?.results || []).map((r) => [r.provider, r]));
    const googleOAuthReady = Boolean(readEnv('GOOGLE_CLIENT_ID').trim() && readEnv('GOOGLE_CLIENT_SECRET').trim() && getAuthSecret());

    const connectors = Object.values(CONNECTORS_CATALOG).map((c) => {
      const row = connectedMap.get(c.id);
      return {
        id: c.id,
        name: c.name,
        authType: c.authType,
        readOnly: c.readOnly,
        hint: c.hint,
        ready: c.authType === 'token' || googleOAuthReady,
        connected: Boolean(row),
        accountLabel: row?.account_label || '',
        updatedAt: row?.updated_at || null,
      };
    });

    return Response.json({ ok: true, connectors }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  }

  const rawBody = await req.text();
  if (rawBody.length > 8192) {
    return Response.json({ error: 'Payload too large.' }, { status: 413, headers: cors });
  }
  let body = null;
  try { body = JSON.parse(rawBody); } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400, headers: cors });
  }

  const provider = String(body?.provider || '').trim().toLowerCase();
  const meta = CONNECTORS_CATALOG[provider];
  if (!meta) {
    return Response.json({ error: 'Unknown connector provider.' }, { status: 400, headers: cors });
  }

  // 4. POST /api/connectors/token -> validate & save PAT-based connector (GitHub / Notion)
  if (path === '/api/connectors/token') {
    const rl = await checkDurableRateLimit(`conn_tok:${user.id}:${ip}`, 'guest');
    if (!rl.allowed) return Response.json({ error: `Rate limit active (${rl.reset}s).` }, { status: 429, headers: cors });
    if (meta.authType !== 'token') {
      return Response.json({ error: `${meta.name} uses one-click Google OAuth.` }, { status: 400, headers: cors });
    }
    const token = sanitizeHeaderToken(body?.token);
    if (!token || token.length < 16) {
      return Response.json({ error: 'Enter a valid access token.' }, { status: 400, headers: cors });
    }

    let label = '';
    if (provider === 'github') {
      const check = await fetch('https://api.github.com/user', {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'Tungston-Connectors/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!check.ok) return Response.json({ error: 'GitHub rejected that token.' }, { status: 400, headers: cors });
      const u = await check.json().catch(() => ({}));
      label = u?.login ? `@${u.login}` : 'GitHub';
    } else if (provider === 'notion') {
      const check = await fetch('https://api.notion.com/v1/users/me', {
        headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28' },
        signal: AbortSignal.timeout(6000),
      });
      if (!check.ok) return Response.json({ error: 'Notion rejected that integration token.' }, { status: 400, headers: cors });
      const u = await check.json().catch(() => ({}));
      label = u?.name || 'Notion Integration';
    }

    await upsertConnector(db, {
      userId: user.id,
      provider,
      scope: 'readonly',
      accessToken: token,
      refreshToken: '',
      expiresAt: null,
      accountLabel: label,
    });

    return Response.json({ ok: true, provider, accountLabel: label }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  // 5. POST /api/connectors/disconnect
  if (path === '/api/connectors/disconnect') {
    const rl = await checkDurableRateLimit(`conn_disc:${user.id}`, 'authenticated');
    if (!rl.allowed) return Response.json({ error: 'Rate limit active.' }, { status: 429, headers: cors });
    await db.prepare('DELETE FROM user_connectors WHERE user_id = ? AND provider = ?').bind(user.id, provider).run();
    return Response.json({ ok: true, provider }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  // 6. POST /api/connectors/fetch -> pull capped read-only context for chat attachment
  if (path === '/api/connectors/fetch') {
    const rl = await checkDurableRateLimit(`conn_fetch:${user.id}:${ip}`, 'authenticated', {
      limitMax: 40,
      windowMs: 3_600_000,
      minIntervalMs: 1200,
    });
    if (!rl.allowed) {
      return Response.json({ error: `Connector cooldown active (${rl.reset}s).` }, { status: 429, headers: cors });
    }

    const row = await db
      .prepare('SELECT * FROM user_connectors WHERE user_id = ? AND provider = ?')
      .bind(user.id, provider)
      .first();
    if (!row) {
      return Response.json({ error: `${meta.name} is not connected yet.` }, { status: 404, headers: cors });
    }

    const query = typeof body?.query === 'string' ? body.query.trim().slice(0, 160) : '';
    try {
      let result;
      if (meta.authType === 'google_oauth') {
        const accessToken = await getValidGoogleConnectorToken(db, row);
        if (!accessToken) throw new Error(`${meta.name} authorization expired. Please reconnect.`);
        if (provider === 'gmail') result = await pullGmail(accessToken, query);
        else if (provider === 'gcal') result = await pullCalendar(accessToken, query);
        else result = await pullDrive(accessToken, query);
      } else {
        const token = await decryptSecretAtRest(row.access_token_enc);
        if (!token) throw new Error(`${meta.name} token missing. Please reconnect.`);
        if (provider === 'github') result = await pullGitHub(token, query);
        else result = await pullNotion(token, query);
      }

      return Response.json(
        {
          ok: true,
          provider,
          fileName: `${provider}-${Date.now().toString(36)}.md`,
          title: result.title,
          content: result.text,
        },
        { headers: { ...cors, 'Cache-Control': 'no-store' } }
      );
    } catch (err) {
      return Response.json({ error: err?.message || `Failed to read ${meta.name}.` }, { status: 502, headers: cors });
    }
  }

  return Response.json({ error: 'Unknown connector route.' }, { status: 404, headers: cors });
}
