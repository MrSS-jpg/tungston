import {
  checkDurableRateLimit,
  decryptSecretAtRest,
  encryptSecretAtRest,
  getClientIp,
  getCorsHeaders,
  getD1,
  isOriginAllowed,
  readEnv,
  savePublishedAppToD1,
  validatePublishableHtml,
  verifySupabaseUser,
  verifyTurnstileToken,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

export const DROP_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours
const MAX_DROP_HTML_BYTES = 512 * 1024;
const SLOT_PORTS = [8791, 8792, 8793, 8794, 8795];
const VERCEL_TOKEN_ENDPOINT = 'https://api.vercel.com/login/oauth/token';

let ensuredDropDbRef = null;

export function buildBlankSlotHtml(slot, hostUrl = '') {
  const label = String(slot?.label || slot?.slot_id || 'SLOT-01').toUpperCase();
  const isVercel = slot?.provider === 'vercel';
  const portNote = slot?.port
    ? `LOCAL PORT :${slot.port}`
    : isVercel
      ? 'EPHEMERAL VERCEL SLOT'
      : 'CLOUDFLARE EDGE 3H SLOT';
  const headingSuffix = isVercel ? 'EMPTY VERCEL SLOT' : 'EMPTY LIVE SLOT';
  const targetHref = hostUrl || 'https://tungston.pages.dev/playground';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${label} // Blank Site — Tungston Drop</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      background: #0B0C0D;
      color: #EEEEE6;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .box {
      max-width: 520px;
      width: 100%;
      background: #15171B;
      border: 2px solid #343942;
      padding: 28px;
      box-shadow: 6px 6px 0 #000;
    }
    .tag {
      display: inline-block;
      background: #16A34A;
      color: #FFFFFF;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.08em;
      padding: 4px 10px;
      margin-bottom: 14px;
    }
    h1 { font-size: 20px; margin-bottom: 10px; letter-spacing: 0.03em; }
    p { font-size: 13px; line-height: 1.65; color: #9A9B94; }
    .meta {
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid #2A2E35;
      font-size: 11px;
      color: #FFB800;
      display: flex;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
  </style>
</head>
<body>
  <div class="box">
    <span class="tag">STATUS: BLANK &amp; READY</span>
    <h1>${label} // ${headingSuffix}</h1>
    <p>This temporary standalone website slot is currently empty. When a frontend is deployed here from Tungston, it stays live for <strong>3 hours</strong> before automatically deleting itself back to this blank state.</p>
    <div class="meta">
      <span>${portNote}</span>
      <span>TTL LIMIT: 3H AUTO-RESET</span>
    </div>
    <a href="${targetHref}" style="display:inline-block;margin-top:18px;padding:10px 18px;background:#FFB800;color:#0B0C0D;font-weight:800;text-decoration:none;border:2px solid #0B0C0D;box-shadow:4px 4px 0 #000;">OPEN TUNGSTON PLAYGROUND →</a>
  </div>
</body>
</html>`;
}

function renderLiveSlotHtml(htmlCode) {
  const safeJson = JSON.stringify(String(htmlCode || '')).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tungston Live Drop</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body, iframe { width: 100%; height: 100%; border: none; display: block; overflow: hidden; background: #fff; }
  </style>
</head>
<body>
  <iframe id="liveFrame" sandbox="allow-scripts allow-forms allow-downloads allow-popups"></iframe>
  <script id="liveSlotData" type="application/json">${safeJson}</script>
  <script>
    try {
      document.getElementById('liveFrame').srcdoc = JSON.parse(document.getElementById('liveSlotData').textContent || '""');
    } catch (_) {}
  </script>
</body>
</html>`;
}
function parseConfiguredVercelSlots(rawJson) {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && (item.projectId || item.id) && item.url)
      .map((item, idx) => ({
        slot_id: String(item.slotId || `slot-${String(idx + 1).padStart(2, '0')}`),
        label: String(item.label || item.name || `tungston-drop-${String(idx + 1).padStart(2, '0')}`),
        provider: 'vercel',
        vercel_project_id: String(item.projectId || item.id),
        port: null,
        public_url: String(item.url).replace(/\/+$/, ''),
      }));
  } catch {
    return [];
  }
}

export async function ensureDropTables(db, envOverride) {
  if (!db || ensuredDropDbRef === db) return;
  const stmts = [
    `CREATE TABLE IF NOT EXISTS drop_slots (
      slot_id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'cloudflare',
      vercel_project_id TEXT,
      port INTEGER,
      public_url TEXT,
      status TEXT NOT NULL DEFAULT 'free',
      app_title TEXT,
      html_code TEXT,
      claimed_by TEXT,
      claimed_at INTEGER,
      expires_at INTEGER,
      deploy_count INTEGER NOT NULL DEFAULT 0
    );`,
    'CREATE INDEX IF NOT EXISTS idx_drop_slots_status_exp ON drop_slots (status, expires_at);',
    `CREATE TABLE IF NOT EXISTS service_oauth (
      provider TEXT PRIMARY KEY,
      access_token TEXT NOT NULL,
      refresh_token TEXT,
      expires_at INTEGER,
      updated_at INTEGER NOT NULL
    );`,
  ];
  if (typeof db.batch === 'function') {
    await db.batch(stmts.map((s) => db.prepare(s)));
  } else {
    for (const s of stmts) await db.prepare(s).run();
  }
  try { await db.prepare('ALTER TABLE drop_slots ADD COLUMN extended INTEGER NOT NULL DEFAULT 0').run(); } catch {}

  if (readEnv('LOCAL_SLOT_SIMULATOR', envOverride) === '1') {
    const seedStmts = SLOT_PORTS.map((port, idx) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO drop_slots (slot_id, label, provider, vercel_project_id, port, public_url, status, deploy_count)
           VALUES (?, ?, 'local-sim', NULL, ?, NULL, 'free', 0)`
        )
        .bind(`slot-${String(idx + 1).padStart(2, '0')}`, `tungston-slot-${String(idx + 1).padStart(2, '0')}`, port)
    );
    if (typeof db.batch === 'function') await db.batch(seedStmts);
    else for (const q of seedStmts) await q.run();
    ensuredDropDbRef = db;
    return;
  }

  const useVercelEngine = readEnv('DROP_ENGINE', envOverride).trim().toLowerCase() === 'vercel';
  const configured = useVercelEngine ? parseConfiguredVercelSlots(readEnv('VERCEL_DROP_PROJECTS', envOverride)) : [];
  if (useVercelEngine && configured.length > 0) {
    await db.prepare("DELETE FROM drop_slots WHERE provider = 'local-sim'").run();
    const vStmts = configured.map((s) =>
      db
        .prepare(
          `INSERT INTO drop_slots (slot_id, label, provider, vercel_project_id, port, public_url, status, deploy_count)
           VALUES (?, ?, 'vercel', ?, NULL, ?, 'free', 0)
           ON CONFLICT(slot_id) DO UPDATE SET
             label = excluded.label,
             provider = 'vercel',
             vercel_project_id = excluded.vercel_project_id,
             port = NULL,
             public_url = excluded.public_url`
        )
        .bind(s.slot_id, s.label, s.vercel_project_id, s.public_url)
    );
    if (typeof db.batch === 'function') await db.batch(vStmts);
    else for (const q of vStmts) await q.run();
    ensuredDropDbRef = db;
    return;
  }

  // Default: Cloudflare Native 20 Instant Live Slots (/live/slot-01 .. /live/slot-20) — zero Hobby TOS or 100/day Vercel caps
  const cfStmts = [db.prepare("DELETE FROM drop_slots WHERE provider = 'local-sim'")];
  for (let i = 1; i <= 20; i++) {
    const num = String(i).padStart(2, '0');
    const slotId = `slot-${num}`;
    cfStmts.push(
      db
        .prepare(
          `INSERT INTO drop_slots (slot_id, label, provider, vercel_project_id, port, public_url, status, deploy_count)
           VALUES (?, ?, 'cloudflare', NULL, NULL, ?, 'free', 0)
           ON CONFLICT(slot_id) DO UPDATE SET
             label = excluded.label,
             provider = 'cloudflare',
             vercel_project_id = NULL,
             port = NULL,
             public_url = excluded.public_url`
        )
        .bind(slotId, `tungston-live-${num}`, `/live/${slotId}`)
    );
  }
  if (typeof db.batch === 'function') await db.batch(cfStmts);
  else for (const q of cfStmts) await q.run();
  ensuredDropDbRef = db;
}

async function getStoredVercelCreds(db, envOverride) {
  const envAccess = readEnv('VERCEL_TOKEN', envOverride).trim();
  const envRefresh = readEnv('VERCEL_REFRESH_TOKEN', envOverride).trim();
  const teamId = readEnv('VERCEL_TEAM_ID', envOverride).trim();
  let accessToken = envAccess;
  let refreshToken = envRefresh;

  try {
    const row = await db
      .prepare("SELECT access_token, refresh_token, expires_at FROM service_oauth WHERE provider = 'vercel'")
      .first();
    if (row?.access_token) {
      // Use persisted D1 rotated token if present and not clearly expired
      const decAccess = await decryptSecretAtRest(row.access_token);
      const decRefresh = await decryptSecretAtRest(row.refresh_token);
      if (decAccess && (!row.expires_at || row.expires_at > Date.now() + 30_000 || !envAccess)) {
        accessToken = decAccess;
      }
      if (decRefresh) refreshToken = decRefresh;
    }
  } catch {}

  return { accessToken, refreshToken, teamId };
}

async function refreshVercelOAuthToken(db, refreshToken, envOverride) {
  if (!refreshToken) return null;
  const clientId = readEnv('VERCEL_OAUTH_CLIENT_ID', envOverride).trim() || 'cl_HYyOPBNtFMfHhaUn9L4QPfTZz6TP47bp';
  const res = await fetch(VERCEL_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    return null;
  }
  const now = Date.now();
  const expiresAt = typeof json.expires_in === 'number' ? now + json.expires_in * 1000 : null;
  const nextRefresh = json.refresh_token || refreshToken;
  try {
    const encAccess = await encryptSecretAtRest(json.access_token);
    const encRefresh = await encryptSecretAtRest(nextRefresh);
    await db
      .prepare(
        `INSERT INTO service_oauth (provider, access_token, refresh_token, expires_at, updated_at)
         VALUES ('vercel', ?, ?, ?, ?)
         ON CONFLICT(provider) DO UPDATE SET
           access_token = excluded.access_token,
           refresh_token = excluded.refresh_token,
           expires_at = excluded.expires_at,
           updated_at = excluded.updated_at`
      )
      .bind(encAccess, encRefresh, expiresAt, now)
      .run();
  } catch {}
  return json.access_token;
}

async function deployToVercelProject(db, { projectName, vercelProjectId, html }, envOverride) {
  const { accessToken, refreshToken, teamId } = await getStoredVercelCreds(db, envOverride);
  if (!accessToken) {
    throw new Error('Vercel deployment token missing.');
  }

  const sendDeploy = async (token) => {
    const qs = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
    return await fetch(`https://api.vercel.com/v13/deployments${qs}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: projectName,
        project: vercelProjectId,
        target: 'production',
        files: [{ file: 'index.html', data: String(html || '') }],
        projectSettings: { framework: null },
      }),
    });
  };

  let res = await sendDeploy(accessToken);
  if ((res.status === 401 || res.status === 403) && refreshToken) {
    const fresh = await refreshVercelOAuthToken(db, refreshToken);
    if (fresh) {
      res = await sendDeploy(fresh);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Vercel deploy failed (${res.status}): ${errText.slice(0, 120)}`);
  }
  return await res.json();
}

export async function reapExpiredSlots(db, envOverride) {
  if (!db) return [];
  const now = Date.now();
  const expiredRes = await db
    .prepare(
      `SELECT slot_id, label, provider, vercel_project_id, port, expires_at
       FROM drop_slots
       WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?`
    )
    .bind(now)
    .all();
  const rows = Array.isArray(expiredRes?.results) ? expiredRes.results : [];
  if (!rows.length) return [];

  for (const row of rows) {
    await db
      .prepare(
        `UPDATE drop_slots
         SET status = 'free', app_title = NULL, html_code = NULL, claimed_by = NULL, claimed_at = NULL, expires_at = NULL, extended = 0
         WHERE slot_id = ?`
      )
      .bind(row.slot_id)
      .run();

    if (row.provider === 'vercel' && row.vercel_project_id) {
      try {
        await deployToVercelProject(
          db,
          {
            projectName: row.label,
            vercelProjectId: row.vercel_project_id,
            html: buildBlankSlotHtml(row),
          },
          envOverride
        );
      } catch (_) {}
    }
  }
  return rows.map((r) => r.slot_id);
}

function resolveSlotUrl(slot, requestUrl) {
  if (slot.provider === 'vercel' && slot.public_url) {
    return slot.public_url;
  }
  try {
    const u = new URL(requestUrl);
    if (slot.provider === 'cloudflare') {
      return `${u.origin}/live/${slot.slot_id}`;
    }
    if (slot.port) return `${u.protocol}//${u.hostname}:${slot.port}`;
  } catch {}
  return slot.public_url || '';
}

function formatPublicSlot(slot, requestUrl, viewerKey) {
  const now = Date.now();
  const isActive = slot.status === 'active' && slot.expires_at && slot.expires_at > now;
  return {
    slot_id: slot.slot_id,
    label: slot.label,
    provider: slot.provider,
    port: slot.port,
    status: isActive ? 'active' : 'free',
    app_title: isActive ? slot.app_title : null,
    claimed_at: isActive ? slot.claimed_at : null,
    expires_at: isActive ? slot.expires_at : null,
    remaining_ms: isActive ? Math.max(0, slot.expires_at - now) : 0,
    owned_by_me: Boolean(isActive && viewerKey && slot.claimed_by === viewerKey),
    extended: Boolean(isActive && slot.extended),
    url: resolveSlotUrl(slot, requestUrl),
    deploy_count: Number(slot.deploy_count || 0),
  };
}

function validateGeneratedFrontendHtml(htmlCode) {
  return validatePublishableHtml(htmlCode);
}

export default async function handler(request) {
  const cors = getCorsHeaders(request);
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const db = getD1();

  // 0. GET/HEAD /live/:slotId -> serve public ephemeral site BEFORE origin check so WhatsApp/Discord/X links work!
  const liveMatch = path.match(/^\/live\/(slot-\d{2})$/i);
  if (liveMatch && (request.method === 'GET' || request.method === 'HEAD')) {
    if (!db) {
      return new Response('Live hosting storage is temporarily unavailable.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    await ensureDropTables(db);
    await reapExpiredSlots(db);
    const slotId = liveMatch[1].toLowerCase();
    const row = await db.prepare('SELECT * FROM drop_slots WHERE slot_id = ?').bind(slotId).first();
    if (!row) {
      return new Response('Live slot not found.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    const now = Date.now();
    const isActive = row.status === 'active' && row.expires_at && row.expires_at > now && Boolean(row.html_code);
    const bodyHtml = isActive ? renderLiveSlotHtml(row.html_code) : buildBlankSlotHtml(row, `${url.origin}/playground`);
    return new Response(bodyHtml, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com; style-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
      },
    });
  }

  if (!isOriginAllowed(request)) {
    return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  }
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  if (!db) {
    return Response.json({ error: 'Live hosting storage is temporarily unavailable.' }, { status: 503, headers: cors });
  }

  const isLocalSim = readEnv('LOCAL_SLOT_SIMULATOR') === '1';

  await ensureDropTables(db);
  await reapExpiredSlots(db);

  const ip = getClientIp(request);
  const user = await verifySupabaseUser(request.headers.get('Authorization'), request).catch(() => null);
  const callerKey = user?.id ? `usr:${user.id}` : `ip:${ip}`;

  // 1. GET /api/drop/slots
  if (path === '/api/drop/slots' && request.method === 'GET') {
    const res = await db.prepare('SELECT * FROM drop_slots ORDER BY slot_id ASC').all();
    const rows = Array.isArray(res?.results) ? res.results : [];
    const hasVercelPool = rows.some((r) => r.provider === 'vercel');
    return Response.json(
      {
        ok: true,
        ttlMs: DROP_TTL_MS,
        engine: hasVercelPool ? 'vercel' : isLocalSim ? 'local-sim' : 'cloudflare',
        simulator: isLocalSim,
        requiresAuth: !isLocalSim,
        authenticated: Boolean(user?.id),
        slots: rows.map((s) => formatPublicSlot(s, request.url, callerKey)),
      },
      { headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  // 2. POST /api/drop/deploy
  if (path === '/api/drop/deploy' && request.method === 'POST') {
    if (!isLocalSim && !user?.id) {
      return Response.json(
        { error: 'Please sign in (free Member account) before launching a 3-hour live website.', requiresAuth: true },
        { status: 401, headers: cors }
      );
    }

    const limit = await checkDurableRateLimit(`drop:${user?.id || ip}`, user ? 'authenticated' : 'guest');
    if (!limit.allowed) {
      return Response.json(
        { error: `Drop cooldown active. Retry in ${limit.reset}s.` },
        { status: 429, headers: cors }
      );
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_DROP_HTML_BYTES + 4096) {
      return Response.json({ error: 'App payload exceeds 512KB limit.' }, { status: 413, headers: cors });
    }
    let body = null;
    try { body = JSON.parse(rawBody); } catch {
      return Response.json({ error: 'Invalid JSON body.' }, { status: 400, headers: cors });
    }

    if (!isLocalSim) {
      const ts = await verifyTurnstileToken(body?.turnstileToken, ip);
      if (!ts.ok) {
        return Response.json({ error: ts.error, turnstileRequired: true }, { status: 403, headers: cors });
      }
    }

    const htmlCode = typeof body?.html === 'string' ? body.html.trim() : '';
    if (!htmlCode || htmlCode.length < 20) {
      return Response.json({ error: 'Missing generated HTML frontend to deploy.' }, { status: 400, headers: cors });
    }
    if (htmlCode.length > MAX_DROP_HTML_BYTES) {
      return Response.json({ error: 'HTML frontend exceeds 512KB limit.' }, { status: 413, headers: cors });
    }
    const htmlErr = validateGeneratedFrontendHtml(htmlCode);
    if (htmlErr) {
      return Response.json({ error: htmlErr }, { status: 400, headers: cors });
    }

    const title = typeof body?.title === 'string' && body.title.trim()
      ? body.title.trim().slice(0, 80)
      : 'Tungston Frontend';
    const requestedSlotId = typeof body?.slotId === 'string' ? body.slotId.trim() : '';

    let targetSlot = null;
    if (requestedSlotId) {
      const candidate = await db.prepare('SELECT * FROM drop_slots WHERE slot_id = ?').bind(requestedSlotId).first();
      if (!candidate) return Response.json({ error: 'Requested slot not found.' }, { status: 404, headers: cors });
      if (candidate.status === 'active' && candidate.claimed_by !== callerKey && !isLocalSim) {
        return Response.json({ error: 'That live slot is currently used by another member.' }, { status: 409, headers: cors });
      }
      // One active slot per member: an explicit slotId must not let a single
      // account claim the entire 20-slot pool.
      if (!isLocalSim && user?.id && candidate.claimed_by !== callerKey) {
        const owned = await db
          .prepare("SELECT slot_id FROM drop_slots WHERE status = 'active' AND claimed_by = ? LIMIT 1")
          .bind(callerKey)
          .first();
        if (owned) {
          return Response.json(
            { error: `You already have an active live site (${owned.slot_id}). Reuse it or wait for it to expire.`, ownedSlot: owned.slot_id },
            { status: 409, headers: cors }
          );
        }
      }
      targetSlot = candidate;
    } else {
      // Reuse caller's existing active slot in production so one member cannot monopolize all 20 spare sites
      if (!isLocalSim && user?.id) {
        targetSlot = await db
          .prepare("SELECT * FROM drop_slots WHERE status = 'active' AND claimed_by = ? ORDER BY slot_id ASC LIMIT 1")
          .bind(callerKey)
          .first();
      }
      if (!targetSlot) {
        targetSlot = await db
          .prepare("SELECT * FROM drop_slots WHERE status = 'free' ORDER BY slot_id ASC LIMIT 1")
          .first();
      }
    }

    if (!targetSlot) {
      return Response.json(
        { error: 'All 20 live temporary hosting slots are currently busy. Wait for a 3-hour slot to reset.' },
        { status: 429, headers: cors }
      );
    }

    if (targetSlot.provider === 'vercel') {
      if (!targetSlot.vercel_project_id) {
        return Response.json({ error: 'Vercel slot project ID missing.' }, { status: 503, headers: cors });
      }
      try {
        await deployToVercelProject(db, {
          projectName: targetSlot.label,
          vercelProjectId: targetSlot.vercel_project_id,
          html: htmlCode,
        });
      } catch {
        return Response.json({ error: 'Vercel deployment failed. Please retry shortly.' }, { status: 502, headers: cors });
      }
    }

    const now = Date.now();
    const expiresAt = now + DROP_TTL_MS;
    await db
      .prepare(
        `UPDATE drop_slots
         SET status = 'active', app_title = ?, html_code = ?, claimed_by = ?, claimed_at = ?, expires_at = ?, extended = 0, deploy_count = deploy_count + 1
         WHERE slot_id = ? AND (status = 'free' OR claimed_by = ? OR ? = 1)`
      )
      .bind(
        title,
        targetSlot.provider === 'vercel' ? null : htmlCode,
        callerKey,
        now,
        expiresAt,
        targetSlot.slot_id,
        callerKey,
        isLocalSim ? 1 : 0
      )
      .run();

    const updated = await db.prepare('SELECT * FROM drop_slots WHERE slot_id = ?').bind(targetSlot.slot_id).first();
    if (!updated || updated.status !== 'active' || updated.claimed_at !== now) {
      return Response.json({ error: 'Slot claimed concurrently; please retry.' }, { status: 409, headers: cors });
    }

    const listRes = await db.prepare('SELECT * FROM drop_slots ORDER BY slot_id ASC').all();
    return Response.json(
      {
        ok: true,
        ttlMs: DROP_TTL_MS,
        slot: formatPublicSlot(updated, request.url, callerKey),
        slots: (listRes?.results || []).map((s) => formatPublicSlot(s, request.url, callerKey)),
      },
      { status: 201, headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  // 3. POST /api/drop/release -> reset slot back to blank immediately
  if (path === '/api/drop/release' && request.method === 'POST') {
    if (!isLocalSim && !user?.id) {
      return Response.json({ error: 'Sign in required to release a live slot.' }, { status: 401, headers: cors });
    }
    const rl = await checkDurableRateLimit(`drop_act:${callerKey}`, user ? 'authenticated' : 'guest');
    if (!rl.allowed) return Response.json({ error: `Drop action cooldown (${rl.reset}s).` }, { status: 429, headers: cors });
    let body = null;
    try { body = JSON.parse(await request.text()); } catch {}
    const slotId = typeof body?.slotId === 'string' ? body.slotId.trim() : '';
    if (!slotId) return Response.json({ error: 'Missing slotId.' }, { status: 400, headers: cors });

    const existing = await db.prepare('SELECT * FROM drop_slots WHERE slot_id = ?').bind(slotId).first();
    if (!existing) return Response.json({ error: 'Slot not found.' }, { status: 404, headers: cors });
    if (existing.status === 'active' && existing.claimed_by !== callerKey && !isLocalSim) {
      return Response.json({ error: 'You can only wipe your own active site slot.' }, { status: 403, headers: cors });
    }

    await db
      .prepare(
        `UPDATE drop_slots
         SET status = 'free', app_title = NULL, html_code = NULL, claimed_by = NULL, claimed_at = NULL, expires_at = NULL, extended = 0
         WHERE slot_id = ?`
      )
      .bind(slotId)
      .run();

    if (existing.provider === 'vercel' && existing.vercel_project_id) {
      try {
        await deployToVercelProject(db, {
          projectName: existing.label,
          vercelProjectId: existing.vercel_project_id,
          html: buildBlankSlotHtml(existing),
        });
      } catch {
        return Response.json({ error: 'Failed to blank Vercel deployment.' }, { status: 502, headers: cors });
      }
    }

    const listRes = await db.prepare('SELECT * FROM drop_slots ORDER BY slot_id ASC').all();
    return Response.json(
      { ok: true, released: slotId, slots: (listRes?.results || []).map((s) => formatPublicSlot(s, request.url, callerKey)) },
      { headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  // 3b. POST /api/drop/extend -> allow single +3h renewal when pool is not crowded
  if (path === '/api/drop/extend' && request.method === 'POST') {
    if (!isLocalSim && !user?.id) {
      return Response.json({ error: 'Sign in required to extend a live site.' }, { status: 401, headers: cors });
    }
    const rl = await checkDurableRateLimit(`drop_act:${callerKey}`, user ? 'authenticated' : 'guest');
    if (!rl.allowed) return Response.json({ error: `Drop action cooldown (${rl.reset}s).` }, { status: 429, headers: cors });
    let body = null;
    try { body = JSON.parse(await request.text()); } catch {}
    const slotId = typeof body?.slotId === 'string' ? body.slotId.trim() : '';
    if (!slotId) return Response.json({ error: 'Missing slotId.' }, { status: 400, headers: cors });

    const existing = await db.prepare('SELECT * FROM drop_slots WHERE slot_id = ?').bind(slotId).first();
    if (!existing || existing.status !== 'active') {
      return Response.json({ error: 'Active slot not found.' }, { status: 404, headers: cors });
    }
    if (existing.claimed_by !== callerKey && !isLocalSim) {
      return Response.json({ error: 'You can only extend your own live site.' }, { status: 403, headers: cors });
    }
    if (Number(existing.extended) === 1) {
      return Response.json({ error: 'This site already used its single +3h renewal.' }, { status: 409, headers: cors });
    }

    const activeRow = await db.prepare("SELECT count(*) AS cnt FROM drop_slots WHERE status = 'active'").first();
    if (Number(activeRow?.cnt || 0) >= 18) {
      return Response.json({ error: 'Pool is busy (>= 18 active). Save to Permanent (/app/:id) instead.' }, { status: 409, headers: cors });
    }

    const baseExp = Math.max(Number(existing.expires_at) || Date.now(), Date.now());
    const nextExp = baseExp + DROP_TTL_MS;
    await db.prepare('UPDATE drop_slots SET expires_at = ?, extended = 1 WHERE slot_id = ?').bind(nextExp, slotId).run();

    const listRes = await db.prepare('SELECT * FROM drop_slots ORDER BY slot_id ASC').all();
    return Response.json(
      { ok: true, extended: slotId, slots: (listRes?.results || []).map((s) => formatPublicSlot(s, request.url, callerKey)) },
      { headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  // 3c. POST /api/drop/promote -> snapshot expiring Drop HTML into permanent /app/:id hosting
  if (path === '/api/drop/promote' && request.method === 'POST') {
    if (!isLocalSim && !user?.id) {
      return Response.json({ error: 'Sign in required to save a site permanently.' }, { status: 401, headers: cors });
    }
    const rl = await checkDurableRateLimit(`drop_act:${callerKey}`, user ? 'authenticated' : 'guest');
    if (!rl.allowed) return Response.json({ error: `Drop action cooldown (${rl.reset}s).` }, { status: 429, headers: cors });
    let body = null;
    try { body = JSON.parse(await request.text()); } catch {}
    const slotId = typeof body?.slotId === 'string' ? body.slotId.trim() : '';
    if (!slotId) return Response.json({ error: 'Missing slotId.' }, { status: 400, headers: cors });

    const existing = await db.prepare('SELECT * FROM drop_slots WHERE slot_id = ?').bind(slotId).first();
    if (!existing || existing.status !== 'active') {
      return Response.json({ error: 'Active slot not found.' }, { status: 404, headers: cors });
    }
    if (existing.claimed_by !== callerKey && !isLocalSim) {
      return Response.json({ error: 'You can only promote your own active site.' }, { status: 403, headers: cors });
    }

    let htmlCode = typeof existing.html_code === 'string' && existing.html_code.trim() ? existing.html_code : '';
    if (!htmlCode && existing.provider === 'vercel' && existing.public_url) {
      try {
        const safeSlotUrl = new URL(existing.public_url);
        if (safeSlotUrl.protocol === 'https:' && safeSlotUrl.hostname.endsWith('.vercel.app')) {
          const res = await fetch(safeSlotUrl.toString(), { redirect: 'error', signal: AbortSignal.timeout(8000) });
          if (res.ok) htmlCode = await res.text();
        }
      } catch {}
    }
    if (!htmlCode || htmlCode.length > MAX_DROP_HTML_BYTES || validatePublishableHtml(htmlCode)) {
      return Response.json({ error: 'Could not read valid HTML snapshot from live slot.' }, { status: 502, headers: cors });
    }

    const saved = await savePublishedAppToD1(db, {
      title: existing.app_title || existing.label,
      htmlCode,
      creatorId: user?.id || null,
      showcase: Boolean(body?.showcase),
      promptHint: String(existing.app_title || '').slice(0, 180),
    });

    const origin = url.origin;
    return Response.json(
      {
        ok: true,
        id: saved.id,
        title: saved.title,
        url: `${origin}/app/${saved.id}`,
        adminUrl: `${origin}/app/${saved.id}/admin#key=${saved.adminKey}`,
        adminKey: saved.adminKey,
      },
      { status: 201, headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  // 4. POST /api/drop/test-expire -> Simulator-only endpoint
  if (path === '/api/drop/test-expire' && request.method === 'POST') {
    if (!isLocalSim) {
      return Response.json({ error: 'Disabled outside local simulator.' }, { status: 403, headers: cors });
    }
    let body = null;
    try { body = JSON.parse(await request.text()); } catch {}
    const slotId = typeof body?.slotId === 'string' ? body.slotId.trim() : '';
    const pastTs = Date.now() - 1000;
    if (slotId) {
      await db.prepare("UPDATE drop_slots SET expires_at = ? WHERE slot_id = ? AND status = 'active'").bind(pastTs, slotId).run();
    } else {
      await db.prepare("UPDATE drop_slots SET expires_at = ? WHERE status = 'active'").bind(pastTs).run();
    }
    const reaped = await reapExpiredSlots(db);
    const listRes = await db.prepare('SELECT * FROM drop_slots ORDER BY slot_id ASC').all();
    return Response.json(
      { ok: true, reaped, slots: (listRes?.results || []).map((s) => formatPublicSlot(s, request.url, callerKey)) },
      { headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  return Response.json({ error: 'Drop route not found' }, { status: 404, headers: cors });
}
