import {
  setRuntimeEnv,
  getCorsHeaders,
  isOriginAllowed,
  verifySupabaseUser,
  getClientIp,
  checkDurableRateLimit,
  sanitizeHeaderToken,
  isValidByokKeyFormat,
  extractWithTavilyPool,
} from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

function isPrivateOrUnsafeHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h.includes(':')) return true; // Block direct IPv6 literals for SSRF hygiene
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return !h.includes('.');
}

function validatePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') return null;
  if (isPrivateOrUnsafeHost(parsed.hostname)) return null;
  return parsed.toString();
}

export default async function handler(req) {
  if (req?.cfEnv) setRuntimeEnv(req.cfEnv);
  const cors = getCorsHeaders(req);

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });

  try {
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    const ip = getClientIp(req);

    const rawTavily = req.headers.get('x-tavily-key');
    const byokTavilyKey = sanitizeHeaderToken(rawTavily);
    if ((rawTavily && !byokTavilyKey) || (byokTavilyKey && !isValidByokKeyFormat(byokTavilyKey, 'tavily'))) {
      return Response.json({ error: 'Invalid Tavily API key format.' }, { status: 400, headers: cors });
    }

    const rl = await checkDurableRateLimit(user ? `ext:usr:${user.id}` : `ext:ip:${ip}`, user || byokTavilyKey ? 'authenticated' : 'guest');
    if (!rl.allowed) {
      return Response.json({ error: `Extraction cooldown active (${rl.reset}s).` }, { status: 429, headers: cors });
    }

    const rawBody = await req.text();
    if (!rawBody || rawBody.length > 4096) {
      return Response.json({ error: 'Request invalid or too large.' }, { status: 400, headers: cors });
    }

    let body;
    try { body = JSON.parse(rawBody); } catch {
      return Response.json({ error: 'Invalid JSON body.' }, { status: 400, headers: cors });
    }

    const safeUrl = validatePublicUrl(body?.url);
    if (!safeUrl) {
      return Response.json({ error: 'Enter a valid public https:// webpage URL.' }, { status: 400, headers: cors });
    }

    const extracted = await extractWithTavilyPool(safeUrl, { byokTavilyKey });
    return Response.json(
      { ok: true, url: extracted.url, domain: extracted.domain, content: extracted.content },
      { status: 200, headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return Response.json(
      { error: /readable text/i.test(err?.message || '') ? err.message : 'Could not read webpage content.' },
      { status: 502, headers: cors }
    );
  }
}
