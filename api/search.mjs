import {
  checkDurableRateLimit,
  extractDomain,
  formulateSearchQuery,
  getClientIp,
  getCorsHeaders,
  isOriginAllowed,
  isValidByokKeyFormat,
  sanitizeHeaderToken,
  searchWithTavilyPool,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });

  try {
    const ip = getClientIp(req);
    const rawTavilyHeader = req.headers.get('x-tavily-key');
    const byokTavilyKey = sanitizeHeaderToken(rawTavilyHeader);
    if ((rawTavilyHeader && !byokTavilyKey) || (byokTavilyKey && !isValidByokKeyFormat(byokTavilyKey, 'tavily'))) {
      return Response.json({ error: 'Invalid Tavily API key format.' }, { status: 400, headers: cors });
    }

    const limit = await checkDurableRateLimit(byokTavilyKey ? `byok:search:${ip}` : `search:${ip}`, byokTavilyKey ? 'authenticated' : 'guest');
    if (!limit.allowed) {
      return Response.json({ error: `Search cooldown active. Retry in ${limit.reset}s.` }, { status: 429, headers: cors });
    }

    const rawBody = await req.text();
    if (rawBody.length > 8192) {
      return Response.json({ error: 'Payload too large (max 8KB).' }, { status: 413, headers: cors });
    }
    let body = null;
    try { body = JSON.parse(rawBody); } catch {}

    const rawQuery = typeof body?.query === 'string' ? body.query.trim().slice(0, 400) : '';
    if (!rawQuery) {
      return Response.json({ error: 'A search query is required.' }, { status: 400, headers: cors });
    }

    const query =
      body?.refine !== false && !byokTavilyKey ? await formulateSearchQuery(rawQuery) : rawQuery;
    const maxResults = Math.min(Math.max(parseInt(body?.maxResults, 10) || 5, 1), 8);
    const searchRes = await searchWithTavilyPool(query, {
      maxResults,
      searchDepth: body?.depth === 'advanced' ? 'advanced' : 'basic',
      includeAnswer: true,
      byokTavilyKey,
    });

    return Response.json(
      {
        query: searchRes.query,
        answer: searchRes.answer || null,
        results: searchRes.results.map((r, idx) => ({
          index: idx + 1,
          title: r.title,
          url: r.url,
          domain: extractDomain(r.url),
          snippet: r.content,
          publishedDate: r.published_date || null,
        })),
      },
      { headers: cors }
    );
  } catch {
    return Response.json({ error: 'Web search failed.' }, { status: 500, headers: cors });
  }
}
