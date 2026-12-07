import { setRuntimeEnv } from './api/_lib/pool.mjs';
import { ensureDropTables, reapExpiredSlots } from './api/drop.mjs';

export default {
  async scheduled(_controller, env, _ctx) {
    setRuntimeEnv(env);
    if (!env.DB) return;
    await ensureDropTables(env.DB, env);
    await reapExpiredSlots(env.DB, env);
  },

  async fetch(request, env) {
    setRuntimeEnv(env);
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'tungston-drop-reaper' });
    }
    return new Response('Tungston Drop 3H Cron Reaper active.', { status: 200 });
  },
};
