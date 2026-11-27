import { CORS_HEADERS, SUPABASE_ANON_KEY, SUPABASE_URL, verifySupabaseUser } from '../_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: CORS_HEADERS });

  try {
    const authHeader = req.headers.get('Authorization');
    const user = await verifySupabaseUser(authHeader);
    if (!user) {
      return Response.json({ error: 'Unauthorized: Invalid session token.' }, { status: 401, headers: CORS_HEADERS });
    }

    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (serviceRoleKey) {
      await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
        method: 'DELETE',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      });
    }

    return Response.json(
      { success: true, message: `Account for ${user.email} purged.` },
      { headers: CORS_HEADERS }
    );
  } catch (err) {
    return Response.json({ error: err?.message || 'Account deletion failed' }, { status: 500, headers: CORS_HEADERS });
  }
}
