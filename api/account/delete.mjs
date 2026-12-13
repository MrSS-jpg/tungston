import {
  buildSessionCookie,
  checkDurableRateLimit,
  getClientIp,
  getCorsHeaders,
  getD1,
  getSupabaseConfig,
  isOriginAllowed,
  readEnv,
  revokeAllCloudSessions,
  revokeD1Token,
  verifySupabaseUser,
} from '../_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });

  try {
    const ip = getClientIp(req);
    const limit = await checkDurableRateLimit(`del:${ip}`, 'guest');
    if (!limit.allowed) {
      return Response.json({ error: `Rate limit active. Retry in ${limit.reset}s.` }, { status: 429, headers: cors });
    }

    const authHeader = req.headers.get('Authorization');
    const user = await verifySupabaseUser(authHeader, req);
    if (!user) {
      return Response.json({ error: 'Unauthorized: Invalid session token.' }, { status: 401, headers: cors });
    }

    if (user.provider === 'd1') {
      const db = getD1();
      if (!db) return Response.json({ error: 'Database unavailable.' }, { status: 500, headers: cors });
      if (user.jti) await revokeD1Token(user.jti, user.exp);
      await revokeAllCloudSessions(db, user.id);
      try { await db.prepare('DELETE FROM user_sessions WHERE user_id = ?').bind(user.id).run(); } catch {}
      await db.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();
      try { await db.prepare('DELETE FROM user_threads WHERE user_id = ?').bind(user.id).run(); } catch {}
      try { await db.prepare('DELETE FROM user_work_state WHERE user_id = ?').bind(user.id).run(); } catch {}
      try { await db.prepare('DELETE FROM user_connectors WHERE user_id = ?').bind(user.id).run(); } catch {}
      // Cascade-delete the user's published apps so none stay live after account removal.
      try {
        const owned = await db.prepare('SELECT app_id FROM published_app_meta WHERE creator_id = ?').bind(user.id).all();
        const appIds = (owned?.results || []).map((r) => r.app_id).filter(Boolean);
        for (const appId of appIds) {
          await db.prepare('DELETE FROM app_records WHERE app_id = ?').bind(appId).run();
          await db.prepare('DELETE FROM published_apps WHERE id = ?').bind(appId).run();
          await db.prepare('DELETE FROM published_app_meta WHERE app_id = ?').bind(appId).run();
        }
      } catch {}
      try { await db.prepare('UPDATE chat_shares SET creator_id = NULL WHERE creator_id = ?').bind(user.id).run(); } catch {}
      const reqUrl = new URL(req.url);
      const headers = new Headers({ ...cors, 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
      headers.append('Set-Cookie', buildSessionCookie('', reqUrl.origin, 0));
      return new Response(JSON.stringify({ success: true, message: 'Account permanently deleted.' }), { status: 200, headers });
    }

    const supa = getSupabaseConfig();
    const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
    if (!supa.ready || !serviceRoleKey) {
      return Response.json(
        { error: 'Account deletion is not configured on the server (missing SUPABASE_SERVICE_ROLE_KEY).' },
        { status: 501, headers: cors }
      );
    }

    const delRes = await fetch(`${supa.url}/auth/v1/admin/users/${encodeURIComponent(user.id)}`, {
      method: 'DELETE',
      headers: {
        apikey: supa.anonKey,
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
  } catch {
    return Response.json({ error: 'Account deletion failed.' }, { status: 500, headers: cors });
  }
}
