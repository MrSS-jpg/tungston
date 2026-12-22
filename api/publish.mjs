import {
  checkDurableRateLimit,
  ensurePublishedAppsSchema,
  getAuthSecret,
  getClientIp,
  getCorsHeaders,
  getD1,
  isOriginAllowed,
  sanitizeHeaderToken,
  savePublishedAppToD1,
  signAppViewerToken,
  timingSafeStringEqual,
  validatePublishableHtml,
  verifyAppViewerToken,
  verifySupabaseUser,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };
const MAX_HTML_BYTES = 512 * 1024; // 512KB cap per shared app
const MAX_RECORD_BODY_BYTES = 64 * 1024; // 64KB request cap
const MAX_RECORD_DATA_BYTES = 48 * 1024; // 48KB JSON cap per record
const MAX_APP_RECORDS = 5000; // rows per published app
const MAX_APP_RECORD_BYTES = 5 * 1024 * 1024; // 5MB total JSON per published app
const SLUG_RE = /^[a-z0-9_-]{4,24}$/i;
const COLLECTION_RE = /^[a-zA-Z0-9 _.-]{1,64}$/;

async function ensurePublishedAppsTable(db) {
  return ensurePublishedAppsSchema(db);
}

function sanitizeCollectionName(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !COLLECTION_RE.test(trimmed)) return null;
  return trimmed;
}

async function checkAppDataRateLimit(clientKey, maxCount, windowMs = 60_000) {
  return checkDurableRateLimit(clientKey, 'guest', { limitMax: maxCount, windowMs, minIntervalMs: 0 });
}

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const TUNGSTON_CLIENT_SHIM = `<script>(function(){var p=new Map(),s=0;window.addEventListener('message',function(e){var m=e&&e.data;if(!m||m.__tungston_db_res!==true)return;var entry=p.get(m.reqId);if(!entry)return;p.delete(m.reqId);clearTimeout(entry.t);if(m.ok)entry.res(m.result);else entry.rej(new Error(m.error||'Tungston DB error'));});function callHost(action,col,data,opts){return new Promise(function(resolve,reject){if(typeof col!=='string'||!col.trim()){reject(new Error('Collection name must be a non-empty string.'));return;}var cleanCol=col.trim();var payloadData=undefined;if(action==='save'){if(data===undefined){reject(new Error('Tungston.save requires data to save.'));return;}try{payloadData=data===null?null:JSON.parse(JSON.stringify(data));}catch(err){reject(new Error('Data must be JSON-serializable.'));return;}}if(!window.parent||window.parent===window){try{var k='tungston_local_db:'+cleanCol;var list=JSON.parse(localStorage.getItem(k)||'[]');if(!Array.isArray(list))list=[];if(action==='save'){var rec={id:'rec_'+Date.now()+'_'+Math.random().toString(36).slice(2,8),collection:cleanCol,data:payloadData,created_at:Date.now()};list.unshift(rec);localStorage.setItem(k,JSON.stringify(list.slice(0,500)));resolve(rec);}else{resolve(list);}}catch(e){reject(e);}return;}var reqId='tdb_'+(++s)+'_'+Math.random().toString(36).slice(2,7);var t=setTimeout(function(){if(p.has(reqId)){p.delete(reqId);reject(new Error('Tungston DB request timed out.'));}},15000);p.set(reqId,{res:resolve,rej:reject,t:t});window.parent.postMessage({__tungston_db:true,reqId:reqId,action:action,collection:cleanCol,data:payloadData,options:opts||null},'*');});}window.Tungston={save:function(collection,data){return callHost('save',collection,data);},load:function(collection,options){return callHost('load',collection,undefined,options);}};})();<\/script>`;

function injectTungstonClientShim(htmlCode) {
  const html = String(htmlCode || '');
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (m) => m + TUNGSTON_CLIENT_SHIM);
  }
  if (/<html\b[^>]*>/i.test(html)) {
    return html.replace(/<html\b[^>]*>/i, (m) => m + TUNGSTON_CLIENT_SHIM);
  }
  if (/<!doctype\b[^>]*>/i.test(html)) {
    return html.replace(/<!doctype\b[^>]*>/i, (m) => m + TUNGSTON_CLIENT_SHIM);
  }
  return TUNGSTON_CLIENT_SHIM + html;
}

async function verifyAdminAccess(request, db, appId) {
  const meta = await db
    .prepare('SELECT admin_key, creator_id FROM published_app_meta WHERE app_id = ?')
    .bind(appId)
    .first();
  if (!meta || !meta.admin_key) {
    return { authorized: false, meta: null };
  }

  const providedKey = sanitizeHeaderToken(request.headers.get('x-admin-key'));
  if (providedKey && timingSafeStringEqual(providedKey, meta.admin_key)) {
    return { authorized: true, meta };
  }

  if (meta.creator_id) {
    const user = await verifySupabaseUser(request.headers.get('Authorization'), request);
    if (user?.id && user.id === meta.creator_id) {
      return { authorized: true, meta };
    }
  }

  return { authorized: false, meta };
}

// A published app's own viewer page (/app/:id) is the only public consumer of its
// data collections. Requiring a matching same-origin Referer stops arbitrary
// third-party sites or bare API scrapers from reading saved app data by slug.
function isSameAppViewer(request, appId) {
  try {
    const referer = request.headers.get('referer');
    if (!referer) return false;
    const ref = new URL(referer);
    const reqUrl = new URL(request.url);
    return ref.host === reqUrl.host && ref.pathname.toLowerCase() === `/app/${String(appId).toLowerCase()}`;
  } catch {
    return false;
  }
}

// Authorizes the published app's own viewer shell via HMAC-signed viewer token
// (keeping strict `Referrer-Policy: no-referrer` working while stopping script Referer spoofing).
async function isAuthorizedAppViewer(request, db, appId) {
  const adminAuth = await verifyAdminAccess(request, db, appId);
  if (adminAuth.authorized) return true;

  const viewerToken = sanitizeHeaderToken(request.headers.get('x-app-viewer-token'));
  if (getAuthSecret()) {
    return verifyAppViewerToken(viewerToken, appId);
  }
  return isSameAppViewer(request, appId);
}

function renderViewerPage(appRow, origin, viewerToken = '') {
  const safeTitle = escapeHtmlAttr(appRow.title || 'Tungston App');
  const safeAppId = escapeHtmlAttr(appRow.id || '');
  const injectedHtml = injectTungstonClientShim(String(appRow.html_code || ''));
  // Encode HTML safely inside a JSON script tag so </script> inside user code cannot break the page
  const safeJsonHtml = JSON.stringify(injectedHtml).replace(/</g, '\\u003c');
  const safeJsonAppMeta = JSON.stringify({
    appId: String(appRow.id || ''),
    viewerToken: String(viewerToken || ''),
  }).replace(/</g, '\\u003c');
  const safeOrigin = escapeHtmlAttr(origin || '/');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle} — Tungston</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { height: 100%; width: 100%; background: #0b0c0d; color: #eeeee6; font-family: system-ui, -apple-system, sans-serif; overflow: hidden; }
  .shell { display: flex; flex-direction: column; height: 100vh; width: 100vw; }
  iframe { flex: 1; width: 100%; height: 100%; border: none; background: #ffffff; }
  .bar {
    height: 40px;
    background: #0b0c0d;
    border-top: 2px solid #26292e;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 14px;
    font-size: 12px;
    letter-spacing: 0.04em;
  }
  .brand { display: flex; align-items: center; gap: 8px; color: #eeeee6; font-weight: 700; min-width: 0; }
  .brand-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .badge { background: #ffb800; color: #0b0c0d; padding: 2px 6px; font-weight: 800; font-size: 10px; flex-shrink: 0; }
  .cta {
    color: #ffb800;
    text-decoration: none;
    font-weight: 700;
    border: 1px solid #ffb800;
    padding: 4px 10px;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .cta:hover { background: #ffb800; color: #0b0c0d; }
</style>
</head>
<body>
<div class="shell" data-app-id="${safeAppId}">
  <iframe id="appFrame" sandbox="allow-scripts allow-forms allow-downloads allow-popups"></iframe>
  <div class="bar">
    <div class="brand">
      <span class="badge">W-74</span>
      <span class="brand-title">${safeTitle}</span>
    </div>
    <a class="cta" href="${safeOrigin}/playground">MAKE YOUR OWN ON TUNGSTON →</a>
    <button type="button" id="reportBtn" class="cta" style="background:none;cursor:pointer;margin-left:8px;">REPORT</button>
  </div>
</div>
<script id="tungstonAppData" type="application/json">${safeJsonHtml}</script>
<script id="tungstonAppMeta" type="application/json">${safeJsonAppMeta}</script>
<script>
  const appFrame = document.getElementById('appFrame');
  const appMetaRaw = JSON.parse(document.getElementById('tungstonAppMeta').textContent || '{}');
  const appId = typeof appMetaRaw === 'string' ? appMetaRaw : String(appMetaRaw && appMetaRaw.appId ? appMetaRaw.appId : '');
  const viewerToken = typeof appMetaRaw === 'object' && appMetaRaw && appMetaRaw.viewerToken ? String(appMetaRaw.viewerToken) : '';
  const rawHtml = JSON.parse(document.getElementById('tungstonAppData').textContent || '""');

  window.addEventListener('message', async (ev) => {
    if (!appFrame || ev.source !== appFrame.contentWindow) return;
    const msg = ev.data;
    if (!msg || msg.__tungston_db !== true || !msg.reqId) return;

    const reply = (ok, result, error) => {
      try {
        appFrame.contentWindow.postMessage(
          { __tungston_db_res: true, reqId: msg.reqId, ok, result, error },
          '*'
        );
      } catch {}
    };

    try {
      const col = typeof msg.collection === 'string' ? msg.collection.trim() : '';
      if (!col) return reply(false, null, 'Collection name is required.');

      if (msg.action === 'save') {
        const saveHeaders = { 'Content-Type': 'application/json' };
        if (viewerToken) saveHeaders['x-app-viewer-token'] = viewerToken;
        const res = await fetch('/api/app/' + encodeURIComponent(appId) + '/data', {
          method: 'POST',
          headers: saveHeaders,
          body: JSON.stringify({ collection: col, data: msg.data }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) return reply(false, null, json.error || 'Failed to save record.');
        return reply(true, {
          id: json.id,
          collection: json.collection,
          data: json.data,
          created_at: json.created_at,
        });
      }

      if (msg.action === 'load') {
        const params = new URLSearchParams({ collection: col });
        if (msg.options && typeof msg.options.limit === 'number') {
          params.set('limit', String(msg.options.limit));
        }
        if (msg.options && typeof msg.options.order === 'string') {
          params.set('order', msg.options.order);
        }
        const loadHeaders = {};
        if (viewerToken) loadHeaders['x-app-viewer-token'] = viewerToken;
        const res = await fetch('/api/app/' + encodeURIComponent(appId) + '/data?' + params.toString(), {
          headers: loadHeaders,
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) return reply(false, null, json.error || 'Failed to load records.');
        return reply(true, Array.isArray(json.records) ? json.records : []);
      }

      return reply(false, null, 'Unsupported Tungston DB action.');
    } catch (err) {
      return reply(false, null, err && err.message ? err.message : 'Database request failed.');
    }
  });

  document.getElementById('reportBtn')?.addEventListener('click', async () => {
    const reason = window.prompt('Report this app (abuse, phishing, illegal content):', '');
    if (reason === null) return;
    try {
      const res = await fetch('/api/app/' + encodeURIComponent(appId) + '/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: String(reason).slice(0, 1000) }),
      });
      window.alert(res.ok ? 'Thanks — report submitted.' : 'Could not submit report right now.');
    } catch {
      window.alert('Could not submit report right now.');
    }
  });

  appFrame.srcdoc = rawHtml;
</script>
</body>
</html>`;
}

function renderAdminPage(appRow, origin, scriptNonce = '') {
  const safeTitle = escapeHtmlAttr(appRow.title || 'Tungston App');
  const safeAppId = escapeHtmlAttr(appRow.id || '');
  const safeOrigin = escapeHtmlAttr(origin || '/');
  const safeNonce = escapeHtmlAttr(scriptNonce || '');
  const safeJsonMeta = JSON.stringify({
    id: String(appRow.id || ''),
    title: String(appRow.title || 'Tungston App'),
    created_at: Number(appRow.created_at || 0),
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle} // Admin — Tungston</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap" rel="stylesheet" />
<style>
  :root {
    --bg: #0b0c0d;
    --surface: #141619;
    --surface2: #1c1f24;
    --ink: #eeeee6;
    --muted: #9a9b94;
    --line: #343942;
    --amber: #ffb800;
    --danger: #ff3b30;
    --ok: #22c55e;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: var(--bg);
    color: var(--ink);
    font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    line-height: 1.45;
    min-height: 100vh;
  }
  a { color: inherit; text-decoration: none; }
  button, input, select { font-family: inherit; }
  .topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 20px;
    background: var(--surface);
    border-bottom: 2px solid var(--line);
    position: sticky;
    top: 0;
    z-index: 20;
  }
  .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .badge {
    background: var(--amber);
    color: #0b0c0d;
    font-weight: 800;
    font-size: 11px;
    padding: 3px 8px;
    letter-spacing: 0.06em;
    flex-shrink: 0;
  }
  .title-wrap { min-width: 0; }
  .title { font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .subtitle { font-size: 11px; color: var(--muted); }
  .nav-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: 2px solid var(--line);
    background: var(--surface2);
    color: var(--ink);
    padding: 6px 11px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    cursor: pointer;
  }
  .btn:hover { border-color: var(--amber); color: var(--amber); }
  .btn--amber { background: var(--amber); color: #0b0c0d; border-color: var(--amber); }
  .btn--amber:hover { background: #ffc933; color: #0b0c0d; border-color: #ffc933; }
  .btn--danger { color: var(--danger); border-color: rgba(255,59,48,0.45); }
  .btn--danger:hover { background: var(--danger); color: #fff; border-color: var(--danger); }
  .wrap { max-width: 1280px; margin: 0 auto; padding: 20px; display: flex; flex-direction: column; gap: 16px; }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 12px;
  }
  .stat-card {
    border: 2px solid var(--line);
    background: var(--surface);
    padding: 12px 14px;
    box-shadow: 3px 3px 0 #000;
  }
  .stat-label { font-size: 10px; color: var(--muted); font-weight: 700; letter-spacing: 0.08em; }
  .stat-val { font-size: 20px; font-weight: 800; color: var(--amber); margin-top: 4px; }
  .stat-val--sm { font-size: 13px; color: var(--ink); margin-top: 8px; }
  .panel {
    border: 2px solid var(--line);
    background: var(--surface);
    padding: 14px;
    box-shadow: 4px 4px 0 #000;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: flex-end;
    justify-content: space-between;
  }
  .filter-group { display: flex; flex-wrap: wrap; gap: 10px; flex: 1; min-width: 260px; }
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 140px; }
  .field--grow { flex: 1; min-width: 210px; }
  .field label { font-size: 10px; color: var(--muted); font-weight: 700; letter-spacing: 0.06em; }
  .input, .select {
    background: var(--bg);
    color: var(--ink);
    border: 2px solid var(--line);
    padding: 7px 10px;
    font-size: 12px;
    outline: none;
  }
  .input:focus, .select:focus { border-color: var(--amber); }
  .export-group { display: flex; flex-wrap: wrap; gap: 8px; }
  .table-wrap {
    overflow-x: auto;
    border: 2px solid var(--line);
    background: var(--surface);
    box-shadow: 4px 4px 0 #000;
  }
  table { width: 100%; border-collapse: collapse; font-size: 12px; text-align: left; }
  th, td {
    padding: 10px 12px;
    border-bottom: 1px solid var(--line);
    border-right: 1px solid rgba(52,57,66,0.55);
    vertical-align: top;
    max-width: 280px;
  }
  th {
    background: var(--surface2);
    color: var(--amber);
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  tr:hover td { background: rgba(255,184,0,0.04); }
  .cell-truncate {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 240px;
    display: block;
  }
  .col-pill {
    display: inline-block;
    border: 1px solid var(--amber);
    color: var(--amber);
    padding: 1px 6px;
    font-size: 10px;
    font-weight: 700;
    white-space: nowrap;
  }
  .empty {
    padding: 40px 20px;
    text-align: center;
    color: var(--muted);
    font-size: 12px;
  }
  .empty code {
    display: inline-block;
    margin-top: 10px;
    background: var(--bg);
    border: 1px solid var(--line);
    padding: 6px 10px;
    color: var(--amber);
  }
  .gate {
    max-width: 460px;
    margin: 48px auto;
    border: 2px solid var(--amber);
    background: var(--surface);
    padding: 24px;
    box-shadow: 6px 6px 0 #000;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .gate h2 { font-size: 15px; color: var(--amber); }
  .gate p { font-size: 12px; color: var(--muted); }
  .err { color: var(--danger); font-size: 11px; font-weight: 700; }
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.78);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 16px;
    z-index: 50;
  }
  .modal-backdrop.open { display: flex; }
  .modal-box {
    width: 100%;
    max-width: 680px;
    max-height: 85vh;
    display: flex;
    flex-direction: column;
    border: 2px solid var(--amber);
    background: var(--surface);
    box-shadow: 6px 6px 0 #000;
  }
  .modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    border-bottom: 2px solid var(--line);
    background: var(--surface2);
    font-size: 12px;
    font-weight: 700;
  }
  .modal-body { padding: 14px; overflow: auto; }
  .modal-pre {
    background: var(--bg);
    border: 1px solid var(--line);
    padding: 12px;
    font-size: 12px;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .toast {
    position: fixed;
    right: 16px;
    bottom: 16px;
    background: var(--amber);
    color: #0b0c0d;
    font-weight: 800;
    font-size: 11px;
    padding: 8px 14px;
    border: 2px solid #000;
    box-shadow: 3px 3px 0 #000;
    z-index: 60;
    display: none;
  }
</style>
</head>
<body>
<header class="topbar">
  <div class="brand">
    <span class="badge">W-74 // ADMIN</span>
    <div class="title-wrap">
      <div class="title" id="app-title">${safeTitle}</div>
      <div class="subtitle">APP ID: ${safeAppId}</div>
    </div>
  </div>
  <div class="nav-actions">
    <a class="btn" href="${safeOrigin}/app/${safeAppId}" target="_blank" rel="noopener">OPEN APP ↗</a>
    <a class="btn" href="${safeOrigin}/playground">PLAYGROUND</a>
    <button type="button" id="refresh-btn" class="btn btn--amber">REFRESH</button>
    <button type="button" id="delete-app-btn" class="btn btn--danger">DELETE APP</button>
  </div>
</header>

<main class="wrap">
  <section id="unlock-gate" class="gate" style="display:none;">
    <h2>CREATOR ADMIN KEY REQUIRED</h2>
    <p>Enter the admin key generated when this app was published (or open the full Admin Link from Tungston Playground).</p>
    <input id="admin-key-input" type="password" class="input" placeholder="Paste 32-char admin key..." autocomplete="off" />
    <div id="gate-error" class="err" style="display:none;"></div>
    <button type="button" id="unlock-btn" class="btn btn--amber">UNLOCK RECORDS</button>
  </section>

  <div id="admin-workspace" style="display:none; flex-direction:column; gap:16px;">
    <section class="stats">
      <div class="stat-card">
        <div class="stat-label">TOTAL RECORDS</div>
        <div class="stat-val" id="stat-total">0</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">FILTERED ROWS</div>
        <div class="stat-val" id="stat-filtered">0</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">COLLECTIONS</div>
        <div class="stat-val" id="stat-collections">0</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">LATEST SUBMISSION</div>
        <div class="stat-val stat-val--sm" id="stat-latest">—</div>
      </div>
    </section>

    <section class="panel">
      <div class="controls">
        <div class="filter-group">
          <div class="field">
            <label for="filter-collection">COLLECTION</label>
            <select id="filter-collection" class="select">
              <option value="all">ALL COLLECTIONS</option>
            </select>
          </div>
          <div class="field field--grow">
            <label for="filter-query">SEARCH RECORDS</label>
            <input id="filter-query" type="text" class="input" placeholder="Filter by any field, value, or ID..." />
          </div>
          <div class="field">
            <label for="filter-from">FROM DATE</label>
            <input id="filter-from" type="date" class="input" />
          </div>
          <div class="field">
            <label for="filter-to">TO DATE</label>
            <input id="filter-to" type="date" class="input" />
          </div>
          <div class="field">
            <label for="filter-sort">ORDER</label>
            <select id="filter-sort" class="select">
              <option value="desc">NEWEST FIRST</option>
              <option value="asc">OLDEST FIRST</option>
            </select>
          </div>
          <div class="field">
            <label>&nbsp;</label>
            <button type="button" id="clear-filters-btn" class="btn">CLEAR</button>
          </div>
        </div>

        <div class="export-group">
          <button type="button" id="export-csv-btn" class="btn btn--amber">EXPORT CSV</button>
          <button type="button" id="export-json-btn" class="btn">EXPORT JSON</button>
        </div>
      </div>
    </section>

    <section class="table-wrap" id="table-container"></section>
  </div>
</main>

<div id="inspect-modal" class="modal-backdrop" role="dialog" aria-modal="true">
  <div class="modal-box">
    <div class="modal-head">
      <span id="inspect-title">RECORD DETAILS</span>
      <div style="display:flex;gap:8px;">
        <button type="button" id="inspect-copy-btn" class="btn btn--amber">COPY JSON</button>
        <button type="button" id="inspect-close-btn" class="btn">[X]</button>
      </div>
    </div>
    <div class="modal-body">
      <pre id="inspect-pre" class="modal-pre"></pre>
    </div>
  </div>
</div>

<div id="admin-toast" class="toast"></div>

<script id="adminMetaData" type="application/json">${safeJsonMeta}</script>
<script${safeNonce ? ` nonce="${safeNonce}"` : ''}>
  (function () {
    const meta = JSON.parse(document.getElementById('adminMetaData').textContent || '{}');
    const appId = meta.id;
    const STORAGE_KEY = 'tungston:app_admin:' + appId;
    const D1_SESSION_KEY = 'tungston:d1_session';

    let allRecords = [];
    let allCollections = [];
    let filteredRecords = [];
    let currentInspectJson = '';
    let armedDeleteId = null;
    let armedTimer = null;

    const gateEl = document.getElementById('unlock-gate');
    const wsEl = document.getElementById('admin-workspace');
    const gateErr = document.getElementById('gate-error');
    const keyInput = document.getElementById('admin-key-input');

    const colSel = document.getElementById('filter-collection');
    const queryInp = document.getElementById('filter-query');
    const fromInp = document.getElementById('filter-from');
    const toInp = document.getElementById('filter-to');
    const sortSel = document.getElementById('filter-sort');
    const tableWrap = document.getElementById('table-container');

    function showToast(msg) {
      const t = document.getElementById('admin-toast');
      if (!t) return;
      t.textContent = msg;
      t.style.display = 'block';
      clearTimeout(t._timer);
      t._timer = setTimeout(() => { t.style.display = 'none'; }, 2400);
    }

    function escHtml(v) {
      return String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    function getStoredKey() {
      try { return localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; }
    }

    function setStoredKey(k) {
      try {
        if (k) localStorage.setItem(STORAGE_KEY, k);
        else localStorage.removeItem(STORAGE_KEY);
      } catch {}
    }

    function getSessionToken() {
      try {
        const s = JSON.parse(localStorage.getItem(D1_SESSION_KEY) || 'null');
        return s && s.access_token ? s.access_token : '';
      } catch { return ''; }
    }

    function initKeyFromUrl() {
      try {
        const u = new URL(window.location.href);
        const hashParams = new URLSearchParams(u.hash ? u.hash.slice(1) : '');
        const hKey = (hashParams.get('key') || '').trim();
        const qKey = (u.searchParams.get('key') || '').trim();
        const found = hKey || qKey;
        if (found) {
          setStoredKey(found);
          u.searchParams.delete('key');
          hashParams.delete('key');
          const nextHash = hashParams.toString();
          history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + (nextHash ? '#' + nextHash : ''));
        }
      } catch {}
    }

    function buildAuthHeaders() {
      const headers = {};
      const k = getStoredKey();
      const tok = getSessionToken();
      if (k) headers['x-admin-key'] = k;
      if (tok) headers['Authorization'] = 'Bearer ' + tok;
      return headers;
    }

    function formatTime(ts) {
      if (!ts) return '—';
      try {
        return new Date(Number(ts)).toLocaleString();
      } catch {
        return String(ts);
      }
    }

    function formatCellVal(v) {
      if (v === null || v === undefined) return '—';
      if (typeof v === 'object') return JSON.stringify(v);
      return String(v);
    }

    async function loadRecords(manualKey) {
      if (manualKey !== undefined) {
        setStoredKey(manualKey.trim());
      }
      if (gateErr) { gateErr.style.display = 'none'; gateErr.textContent = ''; }

      try {
        const res = await fetch('/api/app/' + encodeURIComponent(appId) + '/records?limit=1000', {
          headers: buildAuthHeaders(),
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));

        if (res.status === 401 || res.status === 403) {
          if (wsEl) wsEl.style.display = 'none';
          if (gateEl) gateEl.style.display = 'flex';
          if (manualKey !== undefined && gateErr) {
            gateErr.textContent = json.error || 'Invalid admin key.';
            gateErr.style.display = 'block';
          }
          return;
        }
        if (!res.ok) {
          throw new Error(json.error || 'Failed to load records.');
        }

        if (gateEl) gateEl.style.display = 'none';
        if (wsEl) wsEl.style.display = 'flex';

        allRecords = Array.isArray(json.records) ? json.records : [];
        allCollections = Array.isArray(json.collections) ? json.collections : [];

        populateCollectionFilter();
        applyFiltersAndRender();
      } catch (err) {
        showToast(err && err.message ? err.message : 'Load failed');
      }
    }

    function populateCollectionFilter() {
      if (!colSel) return;
      const prev = colSel.value || 'all';
      colSel.innerHTML = '<option value="all">ALL COLLECTIONS (' + allRecords.length + ')</option>';
      allCollections.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c.collection;
        opt.textContent = c.collection + ' (' + c.count + ')';
        colSel.appendChild(opt);
      });
      const hasPrev = Array.from(colSel.options).some((o) => o.value === prev);
      colSel.value = hasPrev ? prev : 'all';
    }

    function applyFiltersAndRender() {
      const col = colSel ? colSel.value : 'all';
      const q = (queryInp ? queryInp.value : '').trim().toLowerCase();
      const fromVal = fromInp && fromInp.value ? new Date(fromInp.value + 'T00:00:00').getTime() : null;
      const toVal = toInp && toInp.value ? new Date(toInp.value + 'T23:59:59.999').getTime() : null;
      const order = sortSel ? sortSel.value : 'desc';

      filteredRecords = allRecords.filter((rec) => {
        if (col !== 'all' && rec.collection !== col) return false;
        const ts = Number(rec.created_at || 0);
        if (fromVal !== null && Number.isFinite(fromVal) && ts < fromVal) return false;
        if (toVal !== null && Number.isFinite(toVal) && ts > toVal) return false;
        if (q) {
          const hay = (
            String(rec.id || '') + ' ' +
            String(rec.collection || '') + ' ' +
            formatTime(ts) + ' ' +
            JSON.stringify(rec.data ?? '')
          ).toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      filteredRecords.sort((a, b) => {
        const diff = Number(a.created_at || 0) - Number(b.created_at || 0);
        return order === 'asc' ? diff : -diff;
      });

      updateStats();
      renderTable();
    }

    function updateStats() {
      document.getElementById('stat-total').textContent = String(allRecords.length);
      document.getElementById('stat-filtered').textContent = String(filteredRecords.length);
      document.getElementById('stat-collections').textContent = String(allCollections.length);
      const latest = allRecords.reduce((max, r) => Math.max(max, Number(r.created_at || 0)), 0);
      document.getElementById('stat-latest').textContent = latest ? formatTime(latest) : '—';
    }

    function collectDataColumns(records) {
      const counts = new Map();
      let hasNonObject = false;
      records.forEach((r) => {
        const d = r.data;
        if (d && typeof d === 'object' && !Array.isArray(d)) {
          Object.keys(d).forEach((k) => counts.set(k, (counts.get(k) || 0) + 1));
        } else {
          hasNonObject = true;
        }
      });
      const keys = Array.from(counts.keys()).slice(0, 10);
      return { keys, hasNonObject };
    }

    function renderTable() {
      if (!tableWrap) return;
      if (!allRecords.length) {
        tableWrap.innerHTML =
          '<div class="empty">No records submitted to this app yet.<br><code>await Tungston.save(\\'submissions\\', { name: \\'Ada\\' })</code></div>';
        return;
      }
      if (!filteredRecords.length) {
        tableWrap.innerHTML = '<div class="empty">No records match the current filters.</div>';
        return;
      }

      const { keys, hasNonObject } = collectDataColumns(filteredRecords);
      let html = '<table><thead><tr>';
      html += '<th>#</th><th>SUBMITTED</th><th>COLLECTION</th>';
      keys.forEach((k) => { html += '<th>' + escHtml(k) + '</th>'; });
      if (hasNonObject && !keys.length) html += '<th>VALUE</th>';
      html += '<th>ACTIONS</th></tr></thead><tbody>';

      filteredRecords.forEach((rec, idx) => {
        const d = rec.data;
        const isObj = Boolean(d && typeof d === 'object' && !Array.isArray(d));
        html += '<tr>';
        html += '<td>' + (idx + 1) + '</td>';
        html += '<td style="white-space:nowrap;">' + escHtml(formatTime(rec.created_at)) + '</td>';
        html += '<td><span class="col-pill">' + escHtml(rec.collection) + '</span></td>';

        keys.forEach((k) => {
          const raw = isObj && Object.prototype.hasOwnProperty.call(d, k) ? formatCellVal(d[k]) : '—';
          html += '<td><span class="cell-truncate" title="' + escHtml(raw) + '">' + escHtml(raw) + '</span></td>';
        });
        if (hasNonObject && !keys.length) {
          const raw = formatCellVal(d);
          html += '<td><span class="cell-truncate" title="' + escHtml(raw) + '">' + escHtml(raw) + '</span></td>';
        }

        const isArmed = armedDeleteId === rec.id;
        html += '<td style="white-space:nowrap;">';
        html += '<button type="button" class="btn" data-action="inspect" data-idx="' + idx + '">VIEW</button> ';
        html += '<button type="button" class="btn btn--danger" data-action="delete" data-id="' + escHtml(rec.id) + '">' + (isArmed ? 'CONFIRM' : 'DEL') + '</button>';
        html += '</td></tr>';
      });

      html += '</tbody></table>';
      tableWrap.innerHTML = html;

      tableWrap.querySelectorAll('[data-action="inspect"]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rec = filteredRecords[Number(btn.dataset.idx)];
          if (rec) openInspectModal(rec);
        });
      });

      tableWrap.querySelectorAll('[data-action="delete"]').forEach((btn) => {
        btn.addEventListener('click', () => handleDeleteRecord(btn.dataset.id));
      });
    }

    async function handleDeleteRecord(recordId) {
      if (!recordId) return;
      if (armedDeleteId !== recordId) {
        armedDeleteId = recordId;
        clearTimeout(armedTimer);
        armedTimer = setTimeout(() => { armedDeleteId = null; renderTable(); }, 3000);
        renderTable();
        return;
      }
      clearTimeout(armedTimer);
      armedDeleteId = null;
      try {
        const res = await fetch('/api/app/' + encodeURIComponent(appId) + '/records/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...buildAuthHeaders() },
          body: JSON.stringify({ recordId }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Delete failed.');
        showToast('Record deleted');
        await loadRecords();
      } catch (err) {
        showToast(err && err.message ? err.message : 'Delete failed');
      }
    }

    function openInspectModal(rec) {
      const modal = document.getElementById('inspect-modal');
      const title = document.getElementById('inspect-title');
      const pre = document.getElementById('inspect-pre');
      currentInspectJson = JSON.stringify(rec, null, 2);
      if (title) title.textContent = rec.collection + ' // ' + rec.id;
      if (pre) pre.textContent = currentInspectJson;
      if (modal) modal.classList.add('open');
    }

    function closeInspectModal() {
      document.getElementById('inspect-modal')?.classList.remove('open');
    }

    function csvCell(val) {
      const s = String(val ?? '');
      const safe = /^[=+\\-@]/.test(s) ? "'" + s : s;
      return '"' + safe.replace(/"/g, '""') + '"';
    }

    function exportCsv() {
      if (!filteredRecords.length) return showToast('No records to export');
      const keySet = new Set();
      let hasPrimitive = false;
      filteredRecords.forEach((r) => {
        if (r.data && typeof r.data === 'object' && !Array.isArray(r.data)) {
          Object.keys(r.data).forEach((k) => keySet.add(k));
        } else {
          hasPrimitive = true;
        }
      });
      const dataKeys = Array.from(keySet);
      const headers = ['id', 'collection', 'created_at', 'submitted_iso', ...dataKeys];
      if (hasPrimitive) headers.push('value');

      const lines = [headers.map(csvCell).join(',')];
      filteredRecords.forEach((r) => {
        const isObj = Boolean(r.data && typeof r.data === 'object' && !Array.isArray(r.data));
        const row = [
          r.id,
          r.collection,
          r.created_at,
          r.created_at ? new Date(Number(r.created_at)).toISOString() : '',
        ];
        dataKeys.forEach((k) => {
          row.push(isObj && Object.prototype.hasOwnProperty.call(r.data, k) ? formatCellVal(r.data[k]) : '');
        });
        if (hasPrimitive) row.push(isObj ? '' : formatCellVal(r.data));
        lines.push(row.map(csvCell).join(','));
      });

      triggerDownload(appId + '-records.csv', lines.join('\\r\\n'), 'text/csv;charset=utf-8;');
      showToast('Exported ' + filteredRecords.length + ' rows (.csv)');
    }

    function exportJson() {
      if (!filteredRecords.length) return showToast('No records to export');
      triggerDownload(appId + '-records.json', JSON.stringify(filteredRecords, null, 2), 'application/json;charset=utf-8;');
      showToast('Exported ' + filteredRecords.length + ' rows (.json)');
    }

    function triggerDownload(filename, content, mime) {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }

    document.getElementById('unlock-btn')?.addEventListener('click', () => {
      loadRecords(keyInput ? keyInput.value : '');
    });
    keyInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loadRecords(keyInput.value);
    });
    document.getElementById('refresh-btn')?.addEventListener('click', () => loadRecords());
    document.getElementById('delete-app-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'CONFIRM DELETE';
        setTimeout(() => { if (btn) { btn.dataset.armed = '0'; btn.textContent = 'DELETE APP'; } }, 4000);
        return;
      }
      btn.disabled = true;
      try {
        const res = await fetch('/api/app/' + encodeURIComponent(appId) + '/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...buildAuthHeaders() },
          body: '{}',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || 'Delete failed');
          btn.disabled = false;
          btn.dataset.armed = '0';
          btn.textContent = 'DELETE APP';
          return;
        }
        showToast('App deleted');
        setTimeout(() => { window.location.href = (meta.origin || '') + '/'; }, 900);
      } catch {
        showToast('Delete failed');
        btn.disabled = false;
      }
    });
    colSel?.addEventListener('change', applyFiltersAndRender);
    queryInp?.addEventListener('input', applyFiltersAndRender);
    fromInp?.addEventListener('change', applyFiltersAndRender);
    toInp?.addEventListener('change', applyFiltersAndRender);
    sortSel?.addEventListener('change', applyFiltersAndRender);
    document.getElementById('clear-filters-btn')?.addEventListener('click', () => {
      if (colSel) colSel.value = 'all';
      if (queryInp) queryInp.value = '';
      if (fromInp) fromInp.value = '';
      if (toInp) toInp.value = '';
      if (sortSel) sortSel.value = 'desc';
      applyFiltersAndRender();
    });
    document.getElementById('export-csv-btn')?.addEventListener('click', exportCsv);
    document.getElementById('export-json-btn')?.addEventListener('click', exportJson);
    document.getElementById('inspect-close-btn')?.addEventListener('click', closeInspectModal);
    document.getElementById('inspect-modal')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'inspect-modal') closeInspectModal();
    });
    document.getElementById('inspect-copy-btn')?.addEventListener('click', () => {
      navigator.clipboard.writeText(currentInspectJson).then(() => showToast('JSON copied'));
    });

    initKeyFromUrl();
    loadRecords();
  })();
</script>
</body>
</html>`;
}

export default async function handler(request) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const cors = getCorsHeaders(request);

  // 0. GET /api/showcase -> list recent opt-in Remix apps or fetch single showcase app HTML
  //    POST /api/showcase -> allow creator with valid adminKey to toggle public Showcase listing
  if (path === '/api/showcase') {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!isOriginAllowed(request)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
    const db = getD1();
    if (!db) return Response.json({ error: 'Database unavailable.' }, { status: 503, headers: cors });
    await ensurePublishedAppsTable(db);

    if (request.method === 'POST') {
      const ip = getClientIp(request);
      const rl = await checkAppDataRateLimit(`showcase_act:${ip}`, 15, 60_000);
      if (!rl.allowed) {
        return Response.json({ error: `Gallery update cooldown (${rl.reset}s).` }, { status: 429, headers: cors });
      }
      let body = null;
      try { body = JSON.parse(await request.text()); } catch {}
      const appId = typeof body?.id === 'string' ? body.id.trim() : '';
      const adminKey = typeof body?.adminKey === 'string' ? body.adminKey.trim() : '';
      if (!SLUG_RE.test(appId) || !adminKey) {
        return Response.json({ error: 'Missing valid app ID or admin key.' }, { status: 400, headers: cors });
      }
      const meta = await db.prepare('SELECT admin_key FROM published_app_meta WHERE app_id = ?').bind(appId).first();
      if (!meta || !timingSafeStringEqual(adminKey, meta.admin_key)) {
        return Response.json({ error: 'Invalid creator admin key.' }, { status: 403, headers: cors });
      }
      const nextVal = body?.showcase === false ? 0 : 1;
      if (nextVal === 1) {
        const pubQuota = await checkAppDataRateLimit(`showcase_add:${ip}`, 5, 3_600_000);
        if (!pubQuota.allowed) {
          return Response.json({ error: `Home Gallery posting limit reached (${pubQuota.reset}s).` }, { status: 429, headers: cors });
        }
      }
      await db.prepare('UPDATE published_apps SET is_showcase = ? WHERE id = ?').bind(nextVal, appId).run();
      return Response.json({ ok: true, id: appId, showcase: Boolean(nextVal) }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
    }

    if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });

    const remId = (url.searchParams.get('id') || '').trim();
    if (remId) {
      if (!SLUG_RE.test(remId)) return Response.json({ error: 'Invalid app ID.' }, { status: 400, headers: cors });
      const row = await db
        .prepare('SELECT id, title, prompt_hint, html_code, created_at FROM published_apps WHERE id = ? AND is_showcase = 1')
        .bind(remId)
        .first();
      if (!row) return Response.json({ error: 'Showcase app not found.' }, { status: 404, headers: cors });
      return Response.json(
        { id: row.id, title: row.title, promptHint: row.prompt_hint || '', html: row.html_code, created_at: row.created_at },
        { headers: { ...cors, 'Cache-Control': 'public, max-age=120' } }
      );
    }

    const listRes = await db
      .prepare('SELECT id, title, prompt_hint, created_at FROM published_apps WHERE is_showcase = 1 ORDER BY created_at DESC LIMIT 12')
      .all();
    const origin = url.origin;
    const apps = (listRes?.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      promptHint: r.prompt_hint || '',
      created_at: r.created_at,
      url: `${origin}/app/${r.id}`,
    }));
    return Response.json({ ok: true, apps }, { headers: { ...cors, 'Cache-Control': 'public, max-age=60' } });
  }

  // 1. POST /api/publish -> saves HTML to D1 and returns shareable + admin links
  if (path === '/api/publish') {
    if (!isOriginAllowed(request)) {
      return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
    }

    const db = getD1();
    if (!db) {
      return Response.json({ error: 'Cloudflare D1 database (DB) is not bound.' }, { status: 503, headers: cors });
    }

    const ip = getClientIp(request);
    const limit = await checkDurableRateLimit(`pub:${ip}`, 'guest');
    if (!limit.allowed) {
      return Response.json(
        { error: `Publish cooldown active. Retry in ${limit.reset}s.` },
        { status: 429, headers: cors }
      );
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_HTML_BYTES + 4096) {
      return Response.json({ error: 'App code too large (max 512KB).' }, { status: 413, headers: cors });
    }

    let body = null;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return Response.json({ error: 'Invalid JSON body.' }, { status: 400, headers: cors });
    }

    const htmlCode = typeof body?.html === 'string' ? body.html.trim() : typeof body?.html_code === 'string' ? body.html_code.trim() : '';
    if (!htmlCode || htmlCode.length < 20) {
      return Response.json({ error: 'Missing HTML code to publish.' }, { status: 400, headers: cors });
    }
    if (htmlCode.length > MAX_HTML_BYTES) {
      return Response.json({ error: 'HTML exceeds 512KB limit.' }, { status: 413, headers: cors });
    }
    if (validatePublishableHtml(htmlCode)) {
      return Response.json({ error: 'Invalid or unsafe HTML payload.' }, { status: 400, headers: cors });
    }

    const rawTitle = typeof body?.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 80) : 'Tungston App';
    const showcase = Boolean(body?.showcase);
    if (showcase) {
      const scQuota = await checkAppDataRateLimit(`showcase_add:${ip}`, 5, 3_600_000);
      if (!scQuota.allowed) {
        return Response.json({ error: `Home Gallery posting limit reached (${scQuota.reset}s).` }, { status: 429, headers: cors });
      }
    }
    const promptHint = typeof body?.promptHint === 'string' ? body.promptHint.trim().slice(0, 180) : '';
    const user = await verifySupabaseUser(request.headers.get('Authorization'), request).catch(() => null);

    const saved = await savePublishedAppToD1(db, {
      title: rawTitle,
      htmlCode,
      creatorId: user?.id || null,
      showcase,
      promptHint,
    });

    const origin = new URL(request.url).origin;
    const shareUrl = `${origin}/app/${saved.id}`;
    const adminUrl = `${origin}/app/${saved.id}/admin#key=${saved.adminKey}`;

    return Response.json(
      { id: saved.id, url: shareUrl, adminUrl, adminKey: saved.adminKey, title: saved.title, showcase },
      { status: 201, headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  // 2. POST/GET /api/app/:id/data -> built-in Tungston.save / Tungston.load backend
  const dataMatch = path.match(/^\/api\/app\/([a-z0-9_-]{4,24})\/data$/i);
  if (dataMatch) {
    if (!isOriginAllowed(request)) {
      return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const appId = dataMatch[1];
    if (!SLUG_RE.test(appId)) {
      return Response.json({ error: 'Invalid app ID.' }, { status: 400, headers: cors });
    }

    const db = getD1();
    if (!db) {
      return Response.json({ error: 'Cloudflare D1 database (DB) is not bound.' }, { status: 503, headers: cors });
    }

    await ensurePublishedAppsTable(db);
    const appExists = await db.prepare('SELECT id FROM published_apps WHERE id = ?').bind(appId).first();
    if (!appExists) {
      return Response.json({ error: 'Published app not found.' }, { status: 404, headers: cors });
    }

    const ip = getClientIp(request);

    if (request.method === 'POST') {
      const limit = await checkAppDataRateLimit(`appdata:w:${ip}:${appId}`, 60, 60_000);
      if (!limit.allowed) {
        return Response.json(
          { error: `Write rate limit reached. Retry in ${limit.reset}s.` },
          { status: 429, headers: cors }
        );
      }
      if (!(await isAuthorizedAppViewer(request, db, appId))) {
        return Response.json(
          { error: 'App viewer authorization required.' },
          { status: 403, headers: { ...cors, 'Cache-Control': 'no-store' } }
        );
      }

      const rawBody = await request.text();
      if (rawBody.length > MAX_RECORD_BODY_BYTES) {
        return Response.json({ error: 'Record payload too large (max 64KB).' }, { status: 413, headers: cors });
      }

      let body = null;
      try {
        body = JSON.parse(rawBody);
      } catch {
        return Response.json({ error: 'Invalid JSON body.' }, { status: 400, headers: cors });
      }

      const collection = sanitizeCollectionName(body?.collection);
      if (!collection) {
        return Response.json(
          { error: 'Invalid collection name (1-64 chars: letters, numbers, space, _, ., -).' },
          { status: 400, headers: cors }
        );
      }

      if (body?.data === undefined) {
        return Response.json({ error: "Missing 'data' field." }, { status: 400, headers: cors });
      }

      let dataJson = '';
      try {
        dataJson = JSON.stringify(body.data);
      } catch {
        return Response.json({ error: 'Record data must be JSON-serializable.' }, { status: 400, headers: cors });
      }
      if (typeof dataJson !== 'string' || dataJson.length > MAX_RECORD_DATA_BYTES) {
        return Response.json({ error: 'Record data exceeds 48KB limit.' }, { status: 413, headers: cors });
      }

      const recId = `rec_${crypto.randomUUID()}`;
      const createdAt = Date.now();

      const usage = await db
        .prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(LENGTH(data_json)), 0) AS bytes FROM app_records WHERE app_id = ?')
        .bind(appId)
        .first();
      const usedRows = Number(usage?.cnt || 0);
      const usedBytes = Number(usage?.bytes || 0);
      if (usedRows >= MAX_APP_RECORDS) {
        return Response.json(
          { error: 'This app has reached its storage limit (5000 records).' },
          { status: 429, headers: cors }
        );
      }
      if (usedBytes + dataJson.length > MAX_APP_RECORD_BYTES) {
        return Response.json(
          { error: 'This app has reached its storage size limit (5MB).' },
          { status: 429, headers: cors }
        );
      }

      await db
        .prepare('INSERT INTO app_records (id, app_id, collection, data_json, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(recId, appId, collection, dataJson, createdAt)
        .run();

      return Response.json(
        { ok: true, id: recId, collection, data: body.data, created_at: createdAt },
        { status: 201, headers: { ...cors, 'Cache-Control': 'no-store' } }
      );
    }

    if (request.method === 'GET') {
      const limit = await checkAppDataRateLimit(`appdata:r:${ip}:${appId}`, 180, 60_000);
      if (!limit.allowed) {
        return Response.json(
          { error: `Read rate limit reached. Retry in ${limit.reset}s.` },
          { status: 429, headers: cors }
        );
      }

      // Private-by-default reads: owner or signed viewer shell (/app/:id).
      if (!(await isAuthorizedAppViewer(request, db, appId))) {
        return Response.json(
          { error: 'App data is private. Open the app at /app/' + appId + ' or supply the creator admin key.' },
          { status: 403, headers: { ...cors, 'Cache-Control': 'no-store' } }
        );
      }

      const url = new URL(request.url);
      const collection = sanitizeCollectionName(url.searchParams.get('collection'));
      if (!collection) {
        return Response.json({ error: 'Valid collection query parameter is required.' }, { status: 400, headers: cors });
      }

      const maxRows = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '200', 10) || 200, 1), 500);
      const orderDir = (url.searchParams.get('order') || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

      const stmt = db.prepare(
        `SELECT id, collection, data_json, created_at FROM app_records WHERE app_id = ? AND collection = ? ORDER BY created_at ${orderDir} LIMIT ?`
      );
      const res = await stmt.bind(appId, collection, maxRows).all();
      const rows = Array.isArray(res?.results) ? res.results : [];
      const records = rows.map((r) => {
        let parsed = null;
        try { parsed = JSON.parse(r.data_json); } catch { parsed = r.data_json; }
        return {
          id: r.id,
          collection: r.collection,
          data: parsed,
          created_at: r.created_at,
        };
      });

      return Response.json(
        { ok: true, collection, records },
        { headers: { ...cors, 'Cache-Control': 'no-store' } }
      );
    }

    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  }

  // 3. GET /api/app/:id/records -> admin table data endpoint
  const recordsMatch = path.match(/^\/api\/app\/([a-z0-9_-]{4,24})\/records$/i);
  if (recordsMatch) {
    if (!isOriginAllowed(request)) {
      return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'GET') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
    }

    const appId = recordsMatch[1];
    if (!SLUG_RE.test(appId)) {
      return Response.json({ error: 'Invalid app ID.' }, { status: 400, headers: cors });
    }

    const db = getD1();
    if (!db) {
      return Response.json({ error: 'Cloudflare D1 database (DB) is not bound.' }, { status: 503, headers: cors });
    }

    const ip = getClientIp(request);
    const admReadRl = await checkAppDataRateLimit(`adm_read:${ip}:${appId}`, 60, 60_000);
    if (!admReadRl.allowed) {
      return Response.json({ error: `Admin rate limit reached (${admReadRl.reset}s).` }, { status: 429, headers: cors });
    }

    await ensurePublishedAppsTable(db);
    const appRow = await db.prepare('SELECT id, title, created_at FROM published_apps WHERE id = ?').bind(appId).first();
    if (!appRow) {
      return Response.json({ error: 'Published app not found.' }, { status: 404, headers: cors });
    }

    const auth = await verifyAdminAccess(request, db, appId);
    if (!auth.authorized) {
      return Response.json(
        { error: 'Valid creator admin key required.', needsKey: true },
        { status: 401, headers: { ...cors, 'Cache-Control': 'no-store' } }
      );
    }

    const url = new URL(request.url);
    const colParam = url.searchParams.get('collection');
    const filterCol = colParam && colParam !== 'all' ? sanitizeCollectionName(colParam) : null;
    const maxRows = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '500', 10) || 500, 1), 1000);

    const colsRes = await db
      .prepare('SELECT collection, COUNT(*) AS cnt FROM app_records WHERE app_id = ? GROUP BY collection ORDER BY collection ASC')
      .bind(appId)
      .all();
    const collections = (Array.isArray(colsRes?.results) ? colsRes.results : []).map((c) => ({
      collection: c.collection,
      count: Number(c.cnt || 0),
    }));

    const recRes = filterCol
      ? await db
          .prepare('SELECT id, collection, data_json, created_at FROM app_records WHERE app_id = ? AND collection = ? ORDER BY created_at DESC LIMIT ?')
          .bind(appId, filterCol, maxRows)
          .all()
      : await db
          .prepare('SELECT id, collection, data_json, created_at FROM app_records WHERE app_id = ? ORDER BY created_at DESC LIMIT ?')
          .bind(appId, maxRows)
          .all();

    const records = (Array.isArray(recRes?.results) ? recRes.results : []).map((r) => {
      let parsed = null;
      try { parsed = JSON.parse(r.data_json); } catch { parsed = r.data_json; }
      return {
        id: r.id,
        collection: r.collection,
        data: parsed,
        created_at: r.created_at,
      };
    });

    return Response.json(
      {
        ok: true,
        app: { id: appRow.id, title: appRow.title, created_at: appRow.created_at },
        collections,
        records,
        total: records.length,
      },
      { headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }

  // 4. POST /api/app/:id/records/delete -> admin single-record delete
  const deleteMatch = path.match(/^\/api\/app\/([a-z0-9_-]{4,24})\/records\/delete$/i);
  if (deleteMatch) {
    if (!isOriginAllowed(request)) {
      return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
    }

    const appId = deleteMatch[1];
    if (!SLUG_RE.test(appId)) {
      return Response.json({ error: 'Invalid app ID.' }, { status: 400, headers: cors });
    }

    const db = getD1();
    if (!db) {
      return Response.json({ error: 'Cloudflare D1 database (DB) is not bound.' }, { status: 503, headers: cors });
    }

    const ip = getClientIp(request);
    const admDelRl = await checkAppDataRateLimit(`adm_del:${ip}:${appId}`, 30, 60_000);
    if (!admDelRl.allowed) {
      return Response.json({ error: `Delete cooldown active (${admDelRl.reset}s).` }, { status: 429, headers: cors });
    }

    await ensurePublishedAppsTable(db);
    const auth = await verifyAdminAccess(request, db, appId);
    if (!auth.authorized) {
      return Response.json({ error: 'Valid creator admin key required.' }, { status: 401, headers: cors });
    }

    let body = null;
    try { body = JSON.parse(await request.text()); } catch {}
    const recordId = typeof body?.recordId === 'string' ? body.recordId.trim().slice(0, 80) : '';
    if (!recordId) {
      return Response.json({ error: 'Missing recordId.' }, { status: 400, headers: cors });
    }

    await db.prepare('DELETE FROM app_records WHERE id = ? AND app_id = ?').bind(recordId, appId).run();
    return Response.json({ ok: true, deletedId: recordId }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  // 4b. POST /api/app/:id/delete -> owner deletes a published app and all of its records
  const appDeleteMatch = path.match(/^\/api\/app\/([a-z0-9_-]{4,24})\/delete$/i);
  if (appDeleteMatch) {
    if (!isOriginAllowed(request)) {
      return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
    }

    const appId = appDeleteMatch[1];
    if (!SLUG_RE.test(appId)) {
      return Response.json({ error: 'Invalid app ID.' }, { status: 400, headers: cors });
    }

    const db = getD1();
    if (!db) {
      return Response.json({ error: 'Cloudflare D1 database (DB) is not bound.' }, { status: 503, headers: cors });
    }

    const ip = getClientIp(request);
    const delRl = await checkAppDataRateLimit(`appdel:${ip}:${appId}`, 10, 60_000);
    if (!delRl.allowed) {
      return Response.json({ error: `Delete cooldown active (${delRl.reset}s).` }, { status: 429, headers: cors });
    }

    await ensurePublishedAppsTable(db);
    const auth = await verifyAdminAccess(request, db, appId);
    if (!auth.authorized) {
      return Response.json({ error: 'Valid creator admin key or signed-in owner required.' }, { status: 401, headers: cors });
    }

    await db.prepare('DELETE FROM app_records WHERE app_id = ?').bind(appId).run();
    await db.prepare('DELETE FROM published_app_meta WHERE app_id = ?').bind(appId).run();
    await db.prepare('DELETE FROM published_apps WHERE id = ?').bind(appId).run();

    return Response.json({ ok: true, deletedId: appId }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  // 4c. POST /api/app/:id/report -> public abuse / takedown report
  const reportMatch = path.match(/^\/api\/app\/([a-z0-9_-]{4,24})\/report$/i);
  if (reportMatch) {
    if (!isOriginAllowed(request)) {
      return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
    }

    const appId = reportMatch[1];
    if (!SLUG_RE.test(appId)) {
      return Response.json({ error: 'Invalid app ID.' }, { status: 400, headers: cors });
    }

    const db = getD1();
    if (!db) {
      return Response.json({ error: 'Cloudflare D1 database (DB) is not bound.' }, { status: 503, headers: cors });
    }

    const ip = getClientIp(request);
    const repRl = await checkAppDataRateLimit(`appreport:${ip}`, 5, 3_600_000);
    if (!repRl.allowed) {
      return Response.json({ error: `Report limit reached (${repRl.reset}s).` }, { status: 429, headers: cors });
    }

    let body = null;
    try { body = JSON.parse(await request.text()); } catch {}
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 1000) : '';

    await ensurePublishedAppsTable(db);
    await db
      .prepare('CREATE TABLE IF NOT EXISTS app_reports (id TEXT PRIMARY KEY, app_id TEXT NOT NULL, reason TEXT, reporter_ip TEXT, created_at INTEGER NOT NULL)')
      .run();
    const exists = await db.prepare('SELECT id FROM published_apps WHERE id = ?').bind(appId).first();
    if (!exists) {
      return Response.json({ error: 'Published app not found.' }, { status: 404, headers: cors });
    }

    await db
      .prepare('INSERT INTO app_reports (id, app_id, reason, reporter_ip, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(`rep_${crypto.randomUUID()}`, appId, reason, ip, Date.now())
      .run();

    return Response.json({ ok: true }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  // 5. GET /app/:id/admin -> creator admin dashboard
  const adminMatch = path.match(/^\/app\/([a-z0-9_-]{4,24})\/admin$/i);
  if (adminMatch) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405 });
    }
    const id = adminMatch[1];
    if (!SLUG_RE.test(id)) {
      return new Response('Invalid app link.', { status: 400 });
    }

    const db = getD1();
    if (!db) {
      return new Response('Database not bound.', { status: 503 });
    }

    await ensurePublishedAppsTable(db);
    const row = await db.prepare('SELECT id, title, created_at FROM published_apps WHERE id = ?').bind(id).first();
    if (!row) {
      return new Response(
        '<!DOCTYPE html><html><body style="background:#0b0c0d;color:#eeeee6;font-family:sans-serif;padding:40px;"><h2>App not found</h2><p>This shared Tungston link does not exist or was removed.</p><a href="/" style="color:#ffb800;">Back to Tungston</a></body></html>',
        { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }

    const origin = new URL(request.url).origin;
    const nonceBytes = crypto.getRandomValues(new Uint8Array(16));
    const nonce = btoa(String.fromCharCode(...nonceBytes));
    return new Response(renderAdminPage(row, origin, nonce), {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      },
    });
  }

  // 6. GET /app/:id -> renders the saved app in a sandboxed iframe with Tungston DB bridge
  const match = path.match(/^\/app\/([a-z0-9_-]{4,24})$/i);
  if (match) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405 });
    }
    const id = match[1];
    if (!SLUG_RE.test(id)) {
      return new Response('Invalid app link.', { status: 400 });
    }

    const db = getD1();
    if (!db) {
      return new Response('Database not bound.', { status: 503 });
    }

    await ensurePublishedAppsTable(db);
    const row = await db.prepare('SELECT id, title, html_code FROM published_apps WHERE id = ?').bind(id).first();

    if (!row) {
      return new Response(
        '<!DOCTYPE html><html><body style="background:#0b0c0d;color:#eeeee6;font-family:sans-serif;padding:40px;"><h2>App not found</h2><p>This shared Tungston link does not exist or was removed.</p><a href="/" style="color:#ffb800;">Back to Tungston</a></body></html>',
        { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }

    const origin = new URL(request.url).origin;
    const viewerToken = await signAppViewerToken(row.id);
    return new Response(renderViewerPage(row, origin, viewerToken), {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': viewerToken ? 'no-referrer' : 'same-origin',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com; style-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
      },
    });
  }

  return null;
};
