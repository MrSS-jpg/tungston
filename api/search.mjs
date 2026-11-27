import {
  CORS_HEADERS,
  checkRateLimit,
  extractDomain,
  formulateSearchQuery,
  getClientIp,
  searchWithTavilyPool,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: CORS_HEADERS });

  try {
    const ip = getClientIp(req);
    const byokTavilyKey = req.headers.get('x-tavily-key')?.trim() || undefined;
    if (!byokTavilyKey) {
      const limit = checkRateLimit(`search:${ip}`, 'guest');
      if (!limit.allowed) {
        return Response.json({ error: `Search cooldown active. Retry in ${limit.reset}s.` }, { status: 429, headers: CORS_HEADERS });
      }
    }

    const body = await req.json().catch(() => null);
    const rawQuery = typeof body?.query === 'string' ? body.query.trim() : '';
    if (!rawQuery) {
      return Response.json({ error: 'A search query is required.' }, { status: 400, headers: CORS_HEADERS });
    }

    const query = body?.refine !== false ? await formulateSearchQuery(rawQuery) : rawQuery;
    const searchRes = await searchWithTavilyPool(query, {
      maxResults: Number(body?.maxResults) || 5,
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
      { headers: CORS_HEADERS }
    );
  } catch (err) {
    return Response.json({ error: err?.message || 'Web search failed.' }, { status: 500, headers: CORS_HEADERS });
  }
}
