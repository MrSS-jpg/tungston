/**
 * Tungston Local Prototype Server + 5-Origin Ephemeral Vercel Slot Emulator
 * Usage: node scripts/local-dev.mjs
 *
 * Main App:        http://0.0.0.0:8787  (LAN IP + localhost)
 * Blank Site Pool: http://0.0.0.0:8791 .. :8795 (3-hour auto-expiring sites)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import worker from '../worker.entry.mjs';
import { ensureDropTables, reapExpiredSlots, buildBlankSlotHtml } from '../api/drop.mjs';
import { setRuntimeEnv } from '../api/_lib/pool.mjs';

const ROOT = process.cwd();
const MAIN_PORT = Number(process.env.PORT || 8787);
const SLOT_PORTS = [8791, 8792, 8793, 8794, 8795];

const PUBLIC_FILES = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/ai', 'ai.html'],
  ['/ai.html', 'ai.html'],
  ['/chat', 'chat.html'],
  ['/chat.html', 'chat.html'],
  ['/playground', 'playground.html'],
  ['/playground.html', 'playground.html'],
  ['/builder', 'builder.html'],
  ['/builder.html', 'builder.html'],
  ['/forgery', 'forgery.html'],
  ['/forgery.html', 'forgery.html'],
  ['/tailwind.css', 'tailwind.css'],
  ['/style.css', 'style.css'],
  ['/script.js', 'script.js'],
  ['/forgery.js', 'forgery.js'],
  ['/license', 'LICENSE'],
  ['/readme.md', 'README.md'],
]);

function contentTypeFor(filePath) {
  if (filePath.endsWith('.html')) return 'text/html; charset=utf-8';
  if (filePath.endsWith('.css')) return 'text/css; charset=utf-8';
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (filePath.endsWith('.md')) return 'text/markdown; charset=utf-8';
  return 'text/plain; charset=utf-8';
}

function parseDotEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && val) out[key] = val;
  }
  return out;
}

function loadLocalEnv(dbWrapper) {
  const localEnv = {
    LOCAL_SLOT_SIMULATOR: '1',
    DB: dbWrapper,
  };

  const candidates = [
    path.join(ROOT, '.env.local'),
    path.join(ROOT, '.env'),
    path.resolve(ROOT, '../../tungston-ai/.env.local'),
  ];
  for (const file of candidates) {
    const parsed = parseDotEnvFile(file);
    for (const [k, v] of Object.entries(parsed)) {
      if (!localEnv[k] && v) localEnv[k] = v;
    }
  }
  for (const [k, v] of Object.entries(process.env)) {
    if (v && !localEnv[k]) localEnv[k] = v;
  }

  // Load any local Gemini/Groq/Tavily keys from Archive keys file strictly in-memory
  if (!localEnv.GEMINI_API_KEYS || !localEnv.GROQ_API_KEYS || !localEnv.TAVILY_API_KEYS) {
    const keysFile = '/home/MrSS/Archive/API_KEYS/keys.txt';
    if (fs.existsSync(keysFile)) {
      const txt = fs.readFileSync(keysFile, 'utf8');
      if (!localEnv.GEMINI_API_KEYS) {
        const gem = Array.from(new Set(txt.match(/AIza[0-9A-Za-z_-]{20,}/g) || []));
        if (gem.length) localEnv.GEMINI_API_KEYS = gem.join(',');
      }
      if (!localEnv.GROQ_API_KEYS) {
        const groq = Array.from(new Set(txt.match(/gsk_[0-9A-Za-z_-]{20,}/g) || []));
        if (groq.length) localEnv.GROQ_API_KEYS = groq.join(',');
      }
      if (!localEnv.TAVILY_API_KEYS) {
        const tav = Array.from(new Set(txt.match(/tvly-[0-9A-Za-z_-]{16,}/g) || []));
        if (tav.length) localEnv.TAVILY_API_KEYS = tav.join(',');
      }
    }
  }

  if (!localEnv.AUTH_JWT_SECRET) {
    localEnv.AUTH_JWT_SECRET = crypto.randomBytes(32).toString('hex');
  }
  return localEnv;
}

class LocalD1Prepared {
  constructor(sqlite, sql, params = []) {
    this.sqlite = sqlite;
    this.sql = sql;
    this.params = params;
  }
  bind(...args) {
    const norm = args.map((v) => (v === undefined ? null : v));
    return new LocalD1Prepared(this.sqlite, this.sql, norm);
  }
  async first() {
    const row = this.sqlite.prepare(this.sql).get(...this.params);
    return row ? { ...row } : null;
  }
  async all() {
    const rows = this.sqlite.prepare(this.sql).all(...this.params);
    return { results: rows.map((r) => ({ ...r })) };
  }
  async run() {
    const info = this.sqlite.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: info.changes } };
  }
}

function createLocalD1(dbFilePath) {
  const sqlite = new DatabaseSync(dbFilePath);
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  return {
    prepare(sql) {
      return new LocalD1Prepared(sqlite, sql);
    },
    async batch(stmts) {
      const out = [];
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        for (const s of stmts) {
          out.push(await s.run());
        }
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
      return out;
    },
  };
}

function createLocalAssetsFetcher() {
  return {
    async fetch(req) {
      const url = new URL(req.url);
      let reqPath = url.pathname.replace(/\/+$/, '').toLowerCase() || '/';
      let rel = PUBLIC_FILES.get(reqPath);
      if (!rel) {
        // Never fall back to HTML for a missing static asset — that would be served
        // as text/html and be refused by the browser's strict MIME checks.
        if (/\.[a-z0-9]+$/i.test(reqPath) && !/\.html?$/i.test(reqPath)) {
          return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        }
        // Cloudflare Pages SPA fallback to index.html for unknown non-api paths
        rel = 'index.html';
      }
      const fullPath = path.join(ROOT, rel);
      if (!fs.existsSync(fullPath)) {
        return new Response('Not found', { status: 404 });
      }
      const data = fs.readFileSync(fullPath);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': contentTypeFor(fullPath),
          'Cache-Control': 'no-store',
        },
      });
    },
  };
}

async function readIncomingBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function sendWebResponse(nodeRes, webRes, stripTlsUpgrade = true) {
  const headers = {};
  webRes.headers.forEach((value, key) => {
    const k = key.toLowerCase();
    if (stripTlsUpgrade && (k === 'strict-transport-security' || k === 'cross-origin-opener-policy')) return;
    if (stripTlsUpgrade && k === 'content-security-policy') {
      headers[key] = value.replace(/;\s*upgrade-insecure-requests/gi, '');
      return;
    }
    headers[key] = value;
  });
  nodeRes.writeHead(webRes.status, headers);
  if (!webRes.body) {
    nodeRes.end();
    return;
  }
  const reader = webRes.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength) nodeRes.write(Buffer.from(value));
    }
  } finally {
    nodeRes.end();
  }
}

function getLanIpv4List() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const ifaces of Object.values(nets)) {
    for (const iface of ifaces || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return Array.from(new Set(ips));
}

const dbFile = path.join(ROOT, '.local-tungston.sqlite');
const db = createLocalD1(dbFile);
const env = loadLocalEnv(db);
env.ASSETS = createLocalAssetsFetcher();
setRuntimeEnv(env);

await ensureDropTables(db, env);
await reapExpiredSlots(db, env);

// Periodic auto-reaper checking for 3-hour TTL expiry
setInterval(async () => {
  try {
    setRuntimeEnv(env);
    const reaped = await reapExpiredSlots(db, env);
    if (reaped.length) {
      console.log(`[TUNGSTON DROP] 3h TTL expired -> reset to blank: ${reaped.join(', ')}`);
    }
  } catch (err) {
    console.warn('[TUNGSTON DROP] Reaper error:', err?.message || err);
  }
}, 5000);

// Main Tungston Web Server
const mainServer = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || `127.0.0.1:${MAIN_PORT}`;
    const fullUrl = `http://${host}${req.url || '/'}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) headers.set(k, v.join(', '));
      else if (typeof v === 'string') headers.set(k, v);
    }
    const remoteIp = (req.socket?.remoteAddress || '127.0.0.1').replace(/^::ffff:/, '');
    if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', remoteIp);

    const body = await readIncomingBody(req);
    const webReq = new Request(fullUrl, {
      method: req.method,
      headers,
      body,
    });
    const webRes = await worker.fetch(webReq, env);
    await sendWebResponse(res, webRes, true);
  } catch (err) {
    console.error('[LOCAL-DEV] Request error:', err);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Local dev server error' }));
  }
});

// 5 Standalone Blank "Vercel" Website Servers (:8791..:8795)
function startSlotServer(port) {
  const srv = http.createServer(async (req, res) => {
    try {
      setRuntimeEnv(env);
      await reapExpiredSlots(db, env);
      const slot = await db.prepare('SELECT * FROM drop_slots WHERE port = ?').bind(port).first();
      const hostName = (req.headers.host || `127.0.0.1:${port}`).split(':')[0];
      const mainHostUrl = `http://${hostName}:${MAIN_PORT}/playground`;

      if (!slot || slot.status !== 'active' || !slot.html_code || (slot.expires_at && slot.expires_at <= Date.now())) {
        const blank = buildBlankSlotHtml(slot || { label: `PORT-${port}`, port }, mainHostUrl);
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Tungston-Drop-Status': 'blank',
        });
        res.end(blank);
        return;
      }

      const remSec = Math.max(0, Math.floor((slot.expires_at - Date.now()) / 1000));
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'X-Tungston-Drop-Slot': slot.slot_id,
        'X-Tungston-Drop-Remaining-Seconds': String(remSec),
      });
      res.end(slot.html_code);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Slot host error');
    }
  });
  return new Promise((resolve) => srv.listen(port, '0.0.0.0', () => resolve(srv)));
}

await new Promise((resolve) => mainServer.listen(MAIN_PORT, '0.0.0.0', resolve));
for (const p of SLOT_PORTS) await startSlotServer(p);

const lanIps = getLanIpv4List();
const gemCount = env.GEMINI_API_KEYS ? env.GEMINI_API_KEYS.split(',').filter(Boolean).length : 0;
const groqCount = env.GROQ_API_KEYS ? env.GROQ_API_KEYS.split(',').filter(Boolean).length : 0;
console.log('======================================================');
console.log('⚡ TUNGSTON LOCAL MODEL + 3H VERCEL SLOT SIMULATOR LIVE');
console.log('======================================================');
console.log(`Localhost UI : http://127.0.0.1:${MAIN_PORT}/playground`);
for (const ip of lanIps) {
  console.log(`LAN Network  : http://${ip}:${MAIN_PORT}/playground`);
}
console.log(`Blank Sites  : Ports ${SLOT_PORTS[0]}..${SLOT_PORTS[SLOT_PORTS.length - 1]} (0.0.0.0, 3h auto-wipe)`);
console.log(`Loaded Pools : Gemini keys=${gemCount}, Groq keys=${groqCount}, SQLite DB=.local-tungston.sqlite`);
console.log('======================================================');
