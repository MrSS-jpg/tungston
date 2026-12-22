import { setRuntimeEnv } from './api/_lib/pool.mjs';
import configHandler from './api/config.mjs';
import chatHandler from './api/chat.mjs';
import searchHandler from './api/search.mjs';
import playgroundHandler from './api/playground/generate.mjs';
import imageHandler from './api/image.mjs';
import uploadHandler from './api/upload.mjs';
import authHandler from './api/auth.mjs';
import deleteAccountHandler from './api/account/delete.mjs';
import publishHandler from './api/publish.mjs';
import dropHandler from './api/drop.mjs';
import transcribeHandler from './api/transcribe.mjs';
import malityHandler from './api/mality.mjs';
import syncHandler from './api/sync.mjs';
import shareHandler from './api/share.mjs';
import extractHandler from './api/extract.mjs';
import adminHandler from './api/admin.mjs';
import feedbackHandler from './api/feedback.mjs';
import connectorsHandler from './api/connectors.mjs';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'X-XSS-Protection': '1; mode=block',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdn.tailwindcss.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://cdn.tailwindcss.com; font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net data:; img-src 'self' data: blob:; connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com; frame-src 'self' blob: https://challenges.cloudflare.com; worker-src 'self' blob: https://cdn.jsdelivr.net; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; upgrade-insecure-requests",
};

function withSecurityHeaders(res, noStore = false) {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  if (noStore && !headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export default {
  async fetch(request, env, ctx) {
    setRuntimeEnv(env, request);
    const url = new URL(request.url);
    const rawPath = url.pathname.replace(/\/+$/, '') || '/';
    const path = rawPath.toLowerCase();

    try {
      if (path === '/api/config') return withSecurityHeaders(await configHandler(request), true);
      if (path === '/api/chat') return withSecurityHeaders(await chatHandler(request), true);
      if (path === '/api/search') return withSecurityHeaders(await searchHandler(request), true);
      if (path === '/api/playground/generate') return withSecurityHeaders(await playgroundHandler(request), true);
      if (path === '/api/image') return withSecurityHeaders(await imageHandler(request), true);
      if (path === '/api/upload') return withSecurityHeaders(await uploadHandler(request), true);
      if (path === '/api/auth' || path.startsWith('/api/auth/')) return withSecurityHeaders(await authHandler(request), true);
      if (path === '/api/account/delete') return withSecurityHeaders(await deleteAccountHandler(request), true);
      if (path === '/api/drop' || path.startsWith('/api/drop/') || /^\/live\/[^/]+$/i.test(rawPath)) {
        return withSecurityHeaders(await dropHandler(request), true);
      }
      if (path === '/api/transcribe') return withSecurityHeaders(await transcribeHandler(request), true);
      if (path === '/api/mality') return withSecurityHeaders(await malityHandler(request), true);
      if (path === '/api/sync') return withSecurityHeaders(await syncHandler(request), true);
      if (path === '/api/extract') return withSecurityHeaders(await extractHandler(request), true);
      if (path === '/api/admin') return withSecurityHeaders(await adminHandler(request), true);
      if (path === '/api/feedback') return withSecurityHeaders(await feedbackHandler(request), true);
      if (path === '/api/connectors' || path.startsWith('/api/connectors/')) return withSecurityHeaders(await connectorsHandler(request), true);
      if (path === '/api/share' || /^\/share\/[^/]+$/i.test(rawPath)) {
        const sRes = await shareHandler(request);
        if (sRes) return withSecurityHeaders(sRes, path === '/api/share');
      }
      if (
        path === '/api/publish' ||
        path === '/api/showcase' ||
        /^\/app\/[^/]+(?:\/admin)?$/i.test(rawPath) ||
        /^\/api\/app\/[^/]+\/(?:data|records(?:\/delete)?|delete|report)$/i.test(rawPath)
      ) {
        const appRes = await publishHandler(request);
        if (appRes) return withSecurityHeaders(appRes, true);
      }
      if (path.startsWith('/api/')) {
        return withSecurityHeaders(Response.json({ error: 'API route not found' }, { status: 404 }), true);
      }
    } catch (err) {
      return withSecurityHeaders(Response.json({ error: 'Internal server error.' }, { status: 500 }), true);
    }

    if (env.ASSETS) {
      // Cloudflare Pages serves *.html at extensionless paths and 308-redirects *.html -> extensionless.
      // Fetch extensionless routes directly so Pretty URLs does not trigger a self-redirect loop.
      const targetReq = rawPath !== path
        ? new Request(new URL(`${path}${url.search}`, url.origin).toString(), request)
        : request;
      let res = await env.ASSETS.fetch(targetReq);
      if (res.status === 404 && ['/ai', '/chat', '/playground', '/builder', '/forgery'].includes(path)) {
        res = await env.ASSETS.fetch(
          new Request(new URL(`${path}.html${url.search}`, url.origin).toString(), request)
        );
      }
      return withSecurityHeaders(res);
    }

    return new Response('Tungston Worker online — ASSETS binding not attached.', { status: 404 });
  },
};
