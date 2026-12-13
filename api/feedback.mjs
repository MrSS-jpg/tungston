import {
  getD1,
  getCorsHeaders,
  isOriginAllowed,
  getClientIp,
  checkDurableRateLimit,
  verifyTurnstileToken,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

const MIN_MESSAGE_CHARS = 4;
const MAX_MESSAGE_CHARS = 1200;
const MAX_NAME_CHARS = 48;
const MAX_EMAIL_CHARS = 160;
const MAX_BODY_BYTES = 8 * 1024;
const DEFAULT_LIST_LIMIT = 24;
const MAX_LIST_LIMIT = 60;
const MAX_SUBMISSIONS_PER_DAY = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

let ensuredFeedbackDbRef = null;

async function ensureFeedbackTable(db) {
  if (ensuredFeedbackDbRef === db) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS site_feedback (
        id TEXT PRIMARY KEY,
        rating INTEGER NOT NULL,
        message TEXT NOT NULL,
        name TEXT,
        email TEXT,
        page TEXT,
        user_id TEXT,
        ip_hash TEXT,
        status TEXT NOT NULL DEFAULT 'published',
        created_at INTEGER NOT NULL
      );`
    )
    .run();
  try {
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_site_feedback_created ON site_feedback(created_at DESC);').run();
  } catch {}
  ensuredFeedbackDbRef = db;
}

function makeFeedbackId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return 'fb_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashIp(ip) {
  try {
    const data = new TextEncoder().encode(`tungston-feedback:${ip || 'unknown'}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest).slice(0, 10), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

function cleanText(raw, maxChars) {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxChars);
}

function publicReview(row) {
  return {
    id: row.id,
    rating: Number(row.rating) || 0,
    message: row.message || '',
    name: row.name || '',
    createdAt: Number(row.created_at) || 0,
  };
}

async function readFeedbackWall(db, limit) {
  const [recent, aggregate, distribution] = await Promise.all([
    db
      .prepare(
        `SELECT id, rating, message, name, created_at
           FROM site_feedback
          WHERE status = 'published' AND message <> ''
          ORDER BY created_at DESC
          LIMIT ?`
      )
      .bind(limit)
      .all(),
    db
      .prepare(`SELECT count(*) AS cnt, avg(rating) AS avg_rating FROM site_feedback WHERE status = 'published'`)
      .first(),
    db
      .prepare(`SELECT rating, count(*) AS cnt FROM site_feedback WHERE status = 'published' GROUP BY rating`)
      .all(),
  ]);

  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of distribution?.results || []) {
    const key = Number(row.rating);
    if (counts[key] !== undefined) counts[key] = Number(row.cnt) || 0;
  }

  const count = Number(aggregate?.cnt) || 0;
  const average = count ? Math.round((Number(aggregate?.avg_rating) || 0) * 10) / 10 : 0;

  return {
    count,
    average,
    distribution: counts,
    reviews: (recent?.results || []).map(publicReview),
  };
}

export default async function handler(req) {
  const url = new URL(req.url);
  const cors = getCorsHeaders(req);
  const db = getD1();

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (!db) return Response.json({ error: 'Feedback store unavailable.' }, { status: 503, headers: cors });

  if (req.method === 'GET') {
    const rawLimit = Number(url.searchParams.get('limit'));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(MAX_LIST_LIMIT, Math.floor(rawLimit)) : DEFAULT_LIST_LIMIT;
    try {
      await ensureFeedbackTable(db);
      const wall = await readFeedbackWall(db, limit);
      return Response.json({ ok: true, ...wall }, { headers: { ...cors, 'Cache-Control': 'no-store' } });
    } catch {
      return Response.json({ error: 'Could not load feedback right now.' }, { status: 500, headers: cors });
    }
  }

  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });

  try {
    const ip = getClientIp(req);
    const limit = await checkDurableRateLimit(`feedback:${ip}`, 'guest');
    if (!limit.allowed) {
      return Response.json(
        { error: `Feedback cooldown active. Retry in ${limit.reset}s.` },
        { status: 429, headers: cors }
      );
    }

    const declaredLen = Number(req.headers.get('content-length') || 0);
    if (declaredLen > MAX_BODY_BYTES) {
      return Response.json({ error: 'Feedback payload too large.' }, { status: 413, headers: cors });
    }

    const rawBody = await req.text();
    if (!rawBody || rawBody.length > MAX_BODY_BYTES) {
      return Response.json({ error: 'Feedback payload too large.' }, { status: 413, headers: cors });
    }

    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return Response.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: cors });
    }

    const rating = Number(body?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return Response.json({ error: 'Pick a rating from 1 to 5 stars.' }, { status: 400, headers: cors });
    }

    const message = cleanText(body?.message, MAX_MESSAGE_CHARS);
    if (message.length < MIN_MESSAGE_CHARS) {
      return Response.json(
        { error: `Write at least ${MIN_MESSAGE_CHARS} characters of feedback.` },
        { status: 400, headers: cors }
      );
    }

    const name = cleanText(body?.name, MAX_NAME_CHARS);
    const email = cleanText(body?.email, MAX_EMAIL_CHARS);
    if (email && !EMAIL_RE.test(email)) {
      return Response.json({ error: 'That email address looks invalid.' }, { status: 400, headers: cors });
    }

    const page = cleanText(body?.page, 24).toLowerCase();

    const turnstile = await verifyTurnstileToken(body?.turnstileToken, ip);
    if (!turnstile.ok) {
      return Response.json({ error: turnstile.error || 'Human verification failed.' }, { status: 403, headers: cors });
    }

    await ensureFeedbackTable(db);

    const ipHash = await hashIp(ip);
    if (ipHash) {
      try {
        const recent = await db
          .prepare('SELECT count(*) AS cnt FROM site_feedback WHERE ip_hash = ? AND created_at > ?')
          .bind(ipHash, Date.now() - 86_400_000)
          .first();
        if (Number(recent?.cnt) >= MAX_SUBMISSIONS_PER_DAY) {
          return Response.json(
            { error: 'You have already sent plenty of feedback today. Thank you — try again tomorrow.' },
            { status: 429, headers: cors }
          );
        }
      } catch {}
    }

    const id = makeFeedbackId();
    const createdAt = Date.now();
    await db
      .prepare(
        `INSERT INTO site_feedback (id, rating, message, name, email, page, user_id, ip_hash, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`
      )
      .bind(id, rating, message, name || null, email || null, page || null, null, ipHash, createdAt)
      .run();

    const wall = await readFeedbackWall(db, DEFAULT_LIST_LIMIT);
    return Response.json(
      {
        ok: true,
        review: publicReview({ id, rating, message, name, created_at: createdAt }),
        ...wall,
      },
      { status: 201, headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  } catch {
    return Response.json({ error: 'Could not save feedback right now. Please retry.' }, { status: 500, headers: cors });
  }
}
