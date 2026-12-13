import {
  setRuntimeEnv,
  getCorsHeaders,
  isOriginAllowed,
  verifySupabaseUser,
  getD1,
  getClientIp,
  checkDurableRateLimit,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

const MAX_SHARE_BYTES = 72 * 1024;
const SLUG_RE = /^[a-z0-9_-]{6,20}$/i;

let ensuredShareDbRef = null;

async function ensureShareTable(db) {
  if (ensuredShareDbRef === db) return;
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS chat_shares (id TEXT PRIMARY KEY, title TEXT NOT NULL, messages_json TEXT NOT NULL, creator_id TEXT, created_at INTEGER NOT NULL);'
    )
    .run();
  ensuredShareDbRef = db;
}

function makeShareSlug() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSharePage(row) {
  let messages = [];
  try { messages = JSON.parse(row.messages_json || '[]'); } catch {}
  const dateStr = new Date(Number(row.created_at) || Date.now()).toISOString().slice(0, 10);

  const cardsHtml = messages
    .map((m) => {
      const isUser = m.role === 'user';
      const label = isUser ? 'YOU' : `TUNGSTON AI${m.model ? ` · ${m.model}` : ''}`;
      return `<article class="msg ${isUser ? 'msg-u' : 'msg-a'}">
        <div class="msg-head"><span>${escapeHtml(label)}</span><span>${escapeHtml(m.time || '')}</span></div>
        <pre class="msg-body">${escapeHtml(m.content || '')}</pre>
      </article>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(row.title || 'Shared Chat')} — Tungston AI Snapshot</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#EEEEE6;color:#0B0C0D;font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace}
  .bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;border-bottom:2px solid #0B0C0D;background:#FFB800}
  .brand{font-weight:900;letter-spacing:.05em}
  .cta{border:2px solid #0B0C0D;background:#0B0C0D;color:#FFB800;text-decoration:none;font-weight:900;font-size:12px;padding:6px 11px}
  main{max-width:860px;margin:24px auto;padding:0 16px}
  .meta{border:2px solid #0B0C0D;background:#E4E4DC;padding:12px 14px;margin-bottom:18px;box-shadow:4px 4px 0 #0B0C0D}
  .meta h1{margin:0 0 4px;font-size:17px}
  .sub{font-size:12px;color:#595951;font-weight:700}
  .msg{border:2px solid #0B0C0D;padding:12px 14px;margin-bottom:14px;box-shadow:3px 3px 0 #0B0C0D}
  .msg-u{background:#FFF8DF}
  .msg-a{background:#FFFFFF}
  .msg-head{display:flex;justify-content:space-between;font-size:11px;font-weight:900;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #D8D8CF}
  .msg-body{margin:0;white-space:pre-wrap;word-break:break-word;font-family:inherit;font-size:13px}
</style>
</head>
<body>
  <header class="bar">
    <span class="brand">W-74 // TUNGSTON SHARED CHAT</span>
    <a class="cta" href="/">OPEN TUNGSTON ↗</a>
  </header>
  <main>
    <section class="meta">
      <h1>${escapeHtml(row.title || 'Shared Tungston Session')}</h1>
      <div class="sub">READ-ONLY SNAPSHOT · SAVED ${escapeHtml(dateStr)} · ${messages.length} MESSAGES</div>
    </section>
    ${cardsHtml || '<div class="meta">Empty conversation snapshot.</div>'}
  </main>
</body>
</html>`;
}

export default async function handler(req) {
  if (req?.cfEnv) setRuntimeEnv(req.cfEnv);
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');
  const cors = getCorsHeaders(req);

  const shareMatch = path.match(/^\/share\/([^/]+)$/i);
  if (shareMatch && req.method === 'GET') {
    const slug = shareMatch[1];
    if (!SLUG_RE.test(slug)) {
      return new Response('Invalid share link.', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    const db = getD1();
    if (!db) return new Response('Share store unavailable.', { status: 503 });
    await ensureShareTable(db);
    const row = await db.prepare('SELECT id, title, messages_json, created_at FROM chat_shares WHERE id = ?').bind(slug).first();
    if (!row) return new Response('Shared chat not found.', { status: 404 });
    return new Response(renderSharePage(row), {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
      },
    });
  }

  if (path !== '/api/share') return null;

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });

  const db = getD1();
  if (!db) return Response.json({ error: 'Database unavailable.' }, { status: 503, headers: cors });

  try {
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    const rl = await checkDurableRateLimit(user ? `share:${user.id}` : `share:ip:${getClientIp(req)}`, user ? 'authenticated' : 'guest');
    if (!rl.allowed) {
      return Response.json({ error: `Share cooldown active. Retry in ${rl.reset}s.` }, { status: 429, headers: cors });
    }

    const rawBody = await req.text();
    if (!rawBody || rawBody.length > MAX_SHARE_BYTES) {
      return Response.json({ error: 'Chat snapshot too large (max 72 KB).' }, { status: 413, headers: cors });
    }

    let body;
    try { body = JSON.parse(rawBody); } catch {
      return Response.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: cors });
    }

    const title = String(body?.title || 'Tungston Chat Snapshot').trim().slice(0, 120) || 'Tungston Chat Snapshot';
    const rawMsgs = Array.isArray(body?.messages) ? body.messages.slice(-40) : [];
    const cleanMsgs = rawMsgs
      .filter((m) => m && typeof m.content === 'string' && m.content.trim())
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content.trim().slice(0, 12_000),
        time: typeof m.time === 'string' ? m.time.slice(0, 24) : '',
        model: typeof m.model === 'string' ? m.model.slice(0, 48) : '',
      }));

    if (!cleanMsgs.length) {
      return Response.json({ error: 'Send at least one message before sharing.' }, { status: 400, headers: cors });
    }

    await ensureShareTable(db);
    const id = makeShareSlug();
    await db
      .prepare('INSERT INTO chat_shares (id, title, messages_json, creator_id, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, title, JSON.stringify(cleanMsgs), user?.id || null, Date.now())
      .run();

    return Response.json(
      { ok: true, id, url: `${url.origin}/share/${id}` },
      { status: 201, headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  } catch {
    return Response.json({ error: 'Failed to create share link.' }, { status: 500, headers: cors });
  }
}
