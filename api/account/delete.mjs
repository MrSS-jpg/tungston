import { SUPABASE_ANON_KEY, SUPABASE_URL, checkRateLimit, getClientIp, getCorsHeaders, isOriginAllowed, verifySupabaseUser } from '../_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });

  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`del:${ip}`, 'guest');
    if (!limit.allowed) {
      return Response.json({ error: `Rate limit active. Retry in ${limit.reset}s.` }, { status: 429, headers: cors });
    }

    const authHeader = req.headers.get('Authorization');
    const user = await verifySupabaseUser(authHeader);
    if (!user) {
      return Response.json({ error: 'Unauthorized: Invalid session token.' }, { status: 401, headers: cors });
    }

    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceRoleKey) {
      return Response.json(
        { error: 'Account deletion is not configured on the server (missing SUPABASE_SERVICE_ROLE_KEY).' },
        { status: 501, headers: cors }
      );
    }

    const delRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(user.id)}`, {
      method: 'DELETE',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    });
    if (!delRes.ok) {
      return Response.json({ error: `Upstream auth purge failed (HTTP ${delRes.status}).` }, { status: 502, headers: cors });
    }

    return Response.json(
      { success: true, message: 'Account permanently deleted.' },
      { headers: cors }
    );
  } catch (err) {
    return Response.json({ error: err?.message || 'Account deletion failed' }, { status: 500, headers: cors });
  }
}
