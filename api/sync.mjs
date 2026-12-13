import {
  setRuntimeEnv,
  getCorsHeaders,
  isOriginAllowed,
  verifySupabaseUser,
  getD1,
  checkDurableRateLimit,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

const MAX_THREADS_PER_USER = 35;
const MAX_THREAD_BYTES = 96 * 1024;
const MAX_WORK_BYTES = 160 * 1024;

let ensuredSyncDbRef = null;

async function ensureSyncTables(db) {
  if (ensuredSyncDbRef === db) return;
  const stmts = [
    `CREATE TABLE IF NOT EXISTS user_threads (
      user_id TEXT NOT NULL,
      thread_id TEXT NOT NULL,
      title TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      PRIMARY KEY (user_id, thread_id)
    );`,
    'CREATE INDEX IF NOT EXISTS idx_user_threads_user_time ON user_threads (user_id, updated_at DESC);',
    `CREATE TABLE IF NOT EXISTS user_work_state (
      user_id TEXT PRIMARY KEY,
      projects_json TEXT,
      playground_json TEXT,
      updated_at INTEGER NOT NULL
    );`,
  ];
  if (typeof db.batch === 'function') {
    await db.batch(stmts.map((s) => db.prepare(s)));
  } else {
    for (const s of stmts) await db.prepare(s).run();
  }
  ensuredSyncDbRef = db;
}

/**
 * Strips bulky base64 raster payloads before cloud storage so 500 MB D1 stays lean.
 */
function compactThreadForSync(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const threadId = typeof raw.id === 'string' ? raw.id.trim().slice(0, 80) : '';
  if (!/^[a-zA-Z0-9_.-]{4,80}$/.test(threadId)) return null;

  const title = String(raw.title || 'Untitled Session').trim().slice(0, 140) || 'Untitled Session';
  const createdAt = Number(raw.createdAt) || Date.now();
  const updatedAt = Number(raw.updatedAt) || Date.now();
  const msgs = Array.isArray(raw.messages) ? raw.messages.slice(-45) : [];

  const compactMsgs = msgs.map((m) => {
    const clean = {
      role: m?.role === 'assistant' ? 'assistant' : 'user',
      content: String(m?.content || '').slice(0, 24_000),
      time: typeof m?.time === 'string' ? m.time.slice(0, 32) : '',
    };
    if (m?.model) clean.model = String(m.model).slice(0, 64);
    if (Array.isArray(m?.sources) && m.sources.length) {
      clean.sources = m.sources.slice(0, 8).map((s) => ({
        title: String(s?.title || '').slice(0, 120),
        url: String(s?.url || '').slice(0, 300),
        domain: String(s?.domain || '').slice(0, 80),
      }));
    }
    if (Array.isArray(m?.attachments) && m.attachments.length) {
      clean.attachments = m.attachments.slice(0, 5).map((a) => ({
        name: String(a?.name || 'file').slice(0, 80),
        kind: a?.dataUrl ? 'image-local' : String(a?.kind || 'text').slice(0, 24),
      }));
    }
    return clean;
  });

  const payload = { id: threadId, title, createdAt, updatedAt, messages: compactMsgs };
  let json = JSON.stringify(payload);
  while (json.length > MAX_THREAD_BYTES && payload.messages.length > 2) {
    payload.messages.shift();
    json = JSON.stringify(payload);
  }
  if (json.length > MAX_THREAD_BYTES) return null;
  return { threadId, title, updatedAt, json };
}

export default async function handler(req) {
  if (req?.cfEnv) setRuntimeEnv(req.cfEnv);
  const cors = getCorsHeaders(req);

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });

  const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
  if (!user?.id) {
    return Response.json({ error: 'Sign in required for cloud sync.' }, { status: 401, headers: cors });
  }

  const db = getD1();
  if (!db) {
    return Response.json({ error: 'Cloud sync database unavailable.' }, { status: 503, headers: cors });
  }

  try {
    await ensureSyncTables(db);
    const url = new URL(req.url);

    if (req.method === 'GET') {
      const rl = await checkDurableRateLimit(`sync_read:${user.id}`, 'authenticated');
      if (!rl.allowed) {
        return Response.json({ error: 'Sync rate limit reached.' }, { status: 429, headers: cors });
      }

      const since = Math.max(0, Number(url.searchParams.get('since') || 0));
      const rowsRes = await db
        .prepare(
          'SELECT thread_id, title, updated_at, payload_json FROM user_threads WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?'
        )
        .bind(user.id, MAX_THREADS_PER_USER)
        .all();

      const threads = [];
      const threadIds = [];
      for (const row of rowsRes?.results || []) {
        threadIds.push(row.thread_id);
        if (!since || Number(row.updated_at) > since) {
          try {
            threads.push(JSON.parse(row.payload_json));
          } catch {}
        }
      }

      const workRow = await db
        .prepare('SELECT projects_json, playground_json, updated_at FROM user_work_state WHERE user_id = ?')
        .bind(user.id)
        .first();

      let projects = null;
      let playground = null;
      if (workRow && (!since || Number(workRow.updated_at) > since)) {
        try { if (workRow.projects_json) projects = JSON.parse(workRow.projects_json); } catch {}
        try { if (workRow.playground_json) playground = JSON.parse(workRow.playground_json); } catch {}
      }

      return Response.json(
        {
          ok: true,
          serverTime: Date.now(),
          threadIds,
          threads,
          projects,
          playground,
        },
        { headers: { ...cors, 'Cache-Control': 'no-store' } }
      );
    }

    if (req.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
    }

    const rawBody = await req.text();
    if (!rawBody || rawBody.length > MAX_WORK_BYTES + 16_384) {
      return Response.json({ error: 'Sync payload too large.' }, { status: 413, headers: cors });
    }

    let body;
    try { body = JSON.parse(rawBody); } catch {
      return Response.json({ error: 'Invalid sync JSON.' }, { status: 400, headers: cors });
    }

    const action = String(body?.action || '').trim();
    const rlBucket = action === 'upsert_work' ? `sync_work:${user.id}` : `sync_write:${user.id}`;
    const rl = await checkDurableRateLimit(rlBucket, 'authenticated');
    if (!rl.allowed) {
      return Response.json({ error: 'Sync cooling down briefly.' }, { status: 429, headers: cors });
    }

    if (action === 'upsert_thread') {
      const compact = compactThreadForSync(body?.thread);
      if (!compact) {
        return Response.json({ error: 'Thread invalid or exceeds sync size cap.' }, { status: 400, headers: cors });
      }
      await db
        .prepare(
          `INSERT INTO user_threads (user_id, thread_id, title, updated_at, payload_json)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id, thread_id) DO UPDATE SET
             title = excluded.title,
             updated_at = excluded.updated_at,
             payload_json = excluded.payload_json`
        )
        .bind(user.id, compact.threadId, compact.title, compact.updatedAt, compact.json)
        .run();

      // Auto-prune beyond MAX_THREADS_PER_USER so D1 storage stays bounded per account
      await db
        .prepare(
          `DELETE FROM user_threads
           WHERE user_id = ? AND thread_id NOT IN (
             SELECT thread_id FROM user_threads WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?
           )`
        )
        .bind(user.id, user.id, MAX_THREADS_PER_USER)
        .run();

      return Response.json({ ok: true, syncedAt: Date.now() }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
    }

    if (action === 'delete_thread') {
      const threadId = typeof body?.threadId === 'string' ? body.threadId.trim() : '';
      if (!threadId) return Response.json({ error: 'Missing threadId.' }, { status: 400, headers: cors });
      await db.prepare('DELETE FROM user_threads WHERE user_id = ? AND thread_id = ?').bind(user.id, threadId).run();
      return Response.json({ ok: true }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
    }

    if (action === 'purge_threads') {
      await db.prepare('DELETE FROM user_threads WHERE user_id = ?').bind(user.id).run();
      return Response.json({ ok: true }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
    }

    if (action === 'upsert_work') {
      let projectsJson = null;
      if (Array.isArray(body?.projects)) {
        const cleanProjects = body.projects.slice(0, 12).map((p) => ({
          id: String(p?.id || '').slice(0, 64),
          name: String(p?.name || 'Workspace').slice(0, 80),
          files: Array.isArray(p?.files)
            ? p.files.slice(0, 5).map((f) => ({
                name: String(f?.name || 'doc.md').slice(0, 80),
                content: String(f?.content || '').slice(0, 8000),
              }))
            : [],
        }));
        const s = JSON.stringify(cleanProjects);
        if (s.length <= 64 * 1024) projectsJson = s;
      }

      let playgroundJson = null;
      if (body?.playground && typeof body.playground === 'object') {
        const pg = {
          currentHtml: String(body.playground.currentHtml || '').slice(0, 90_000),
          history: Array.isArray(body.playground.history)
            ? body.playground.history.slice(0, 3).map((r) => ({
                version: Number(r?.version) || 1,
                prompt: String(r?.prompt || '').slice(0, 500),
                mode: String(r?.mode || 'fresh').slice(0, 20),
                html: String(r?.html || '').slice(0, 32_000),
              }))
            : [],
        };
        const s = JSON.stringify(pg);
        if (s.length <= MAX_WORK_BYTES) playgroundJson = s;
      }

      const now = Date.now();
      const existing = await db
        .prepare('SELECT projects_json, playground_json FROM user_work_state WHERE user_id = ?')
        .bind(user.id)
        .first();
      await db
        .prepare(
          `INSERT INTO user_work_state (user_id, projects_json, playground_json, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             projects_json = excluded.projects_json,
             playground_json = excluded.playground_json,
             updated_at = excluded.updated_at`
        )
        .bind(
          user.id,
          projectsJson !== null ? projectsJson : existing?.projects_json || null,
          playgroundJson !== null ? playgroundJson : existing?.playground_json || null,
          now
        )
        .run();

      return Response.json({ ok: true, syncedAt: now }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
    }

    return Response.json({ error: 'Unknown sync action.' }, { status: 400, headers: cors });
  } catch {
    return Response.json({ error: 'Cloud sync failed.' }, { status: 500, headers: cors });
  }
}
