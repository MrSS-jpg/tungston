import {
  checkDurableRateLimit,
  getClientIp,
  getCorsHeaders,
  isGeminiModel,
  isOriginAllowed,
  isValidByokKeyFormat,
  sanitizeByokProvider,
  sanitizeHeaderToken,
  selectPlaygroundJevPlan,
  streamCompletion,
  verifySupabaseUser,
} from '../_lib/pool.mjs';

export const config = { runtime: 'edge' };

const PLAYGROUND_SYSTEM_PROMPT = `You are Tungston Playground, an elite UI/UX engineer that builds complete, production-grade, self-contained single-file HTML applications according to the user's specifications.

CRITICAL OUTPUT SPECIFICATIONS:
1. PURE CODE ONLY: Output ONLY the complete, working HTML5 document starting strictly with <!DOCTYPE html> and ending with </html>.
2. NO MARKDOWN FENCES: Do NOT wrap output in \`\`\`html or \`\`\`. Output raw executable HTML code directly so it can render immediately in an iframe.
3. ZERO CONVERSATIONAL FLUFF: Do NOT include greetings, preamble, or explanations. Start at <!DOCTYPE html> and stop at </html>.
4. SINGLE-FILE SELF-CONTAINED:
   - Include Tailwind CSS via CDN: <script src="https://cdn.tailwindcss.com"></script>
   - Add custom animations or overrides inside <style> tags.
   - Write complete, robust JavaScript inside <script> tags before </body>.
5. DESIGN & QUALITY:
   - High visual craftsmanship: bold Element 74 brutalist aesthetic (crisp 2px borders, hard box shadows, monospace/display typography, vibrant accent highlights like #FFB800 or clean monochromatic contrast).
   - Fully interactive and functional: inputs, timers, filters, calculations, and animations must actually work.
   - Fully responsive on both mobile (375px) and desktop (1200px+).
6. BUILT-IN CLOUD DATABASE (TUNGSTON DB):
   - When the app benefits from saving user submissions, forms, votes, scores, tasks, or shared records, use the built-in async \`window.Tungston\` helper (automatically provided in Playground preview and published \`/app/:id\` apps):
     * \`await Tungston.save(collection, data)\` -> saves JSON \`data\` to \`collection\` (string, e.g. \`'submissions'\`) and resolves to \`{ id, collection, data, created_at }\`.
     * \`await Tungston.load(collection)\` -> resolves to an array of records \`[{ id, collection, data, created_at }, ...]\` ordered newest-first; access fields via \`record.data\`.
     * Always wrap \`Tungston.save\` / \`Tungston.load\` calls in \`try/catch\` with user feedback and guard \`if (window.Tungston)\` cleanly.
7. INTERNAL NAVIGATION & LOGOS:
   - For navbar brand logos, links, and section buttons inside a single-file app, ALWAYS use \`#top\`, \`#section-id\`, or JavaScript view state. NEVER use \`href="/"\`, \`href="index.html"\`, or relative multi-page paths like \`/about\`.
8. CONCISE COMPLETE EXECUTION:
   - Keep the entire HTML document concise, focused, and clean (~180-450 lines) without redundant boilerplate or huge inline SVG blocks so the response builds quickly and ALWAYS closes cleanly with </body></html>.

ITERATIVE REVISIONS:
If the user provides existing HTML with an update request, modify and enhance that existing HTML precisely according to their instruction while preserving existing functional features. Always output the entire updated <!DOCTYPE html> document.`;

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });

  try {
    const ip = getClientIp(req);
    const user = await verifySupabaseUser(req.headers.get('Authorization'), req);
    const userTier = user ? 'authenticated' : 'guest';

    const rawByok = req.headers.get('x-byok-key');
    const byokKey = sanitizeHeaderToken(rawByok);
    const byokProvider = sanitizeByokProvider(req.headers.get('x-byok-provider'));

    if ((rawByok && !byokKey) || (byokKey && !isValidByokKeyFormat(byokKey, byokProvider))) {
      return Response.json({ error: 'Invalid BYOK API key format.' }, { status: 400, headers: cors });
    }

    const rateId = byokKey ? `byok:pg:${ip}` : user ? `pg:usr:${user.id}` : `pg:ip:${ip}`;
    const limit = await checkDurableRateLimit(rateId, byokKey ? 'authenticated' : userTier);
    if (!limit.allowed) {
      const errorMsg =
        limit.reason === 'burst'
          ? `Cooldown active: wait ${limit.reset}s before generating again.`
          : `Playground quota reached (${limit.limit} builds / ${userTier === 'authenticated' || byokKey ? 'hr' : '15m'}). Resets in ${limit.reset}s.`;
      return Response.json(
        { error: errorMsg, rate_limited: true, reset: limit.reset },
        { status: 429, headers: { ...cors, 'Retry-After': String(limit.reset) } }
      );
    }

    const rawBody = await req.text();
    if (rawBody.length > 96 * 1024) {
      return Response.json({ error: 'Payload too large (max 96KB).' }, { status: 413, headers: cors });
    }
    let body = null;
    try { body = JSON.parse(rawBody); } catch {}

    if (!body || typeof body.prompt !== 'string' || !body.prompt.trim()) {
      return Response.json({ error: "Missing or invalid 'prompt' field." }, { status: 400, headers: cors });
    }

    const userPrompt = body.prompt.trim().slice(0, 4000);
    const fixError = typeof body.fixError === 'string' ? body.fixError.trim().slice(0, 800) : '';
    const existingHtml = typeof body.existingHtml === 'string' ? body.existingHtml.slice(0, 80000) : '';
    const ALLOWED_PG_MODELS = new Set([
      'gemini-3-flash-preview',
      'openai/gpt-oss-120b',
      'qwen/qwen3.8-27b',
      'openai/gpt-oss-20b',
      'nvidia/nemotron-3.5-lightning:free',
      'gemini-flash-lite-latest',
      'gemini-flash-latest',
    ]);
    const useJev = !byokKey && (!body.model || body.model === 'jev-auto');
    const chosenModel = ALLOWED_PG_MODELS.has(body.model) ? body.model : 'gemini-3-flash-preview';
    const excludeModels = Array.isArray(body.excludeModels)
      ? body.excludeModels.slice(0, 8).map((m) => String(m || '').trim()).filter(Boolean)
      : [];
    const messages = [];

    if (existingHtml && fixError) {
      messages.push({
        role: 'user',
        content: `Here is the current HTML app:\n\n${existingHtml}\n\nFix this runtime browser error completely without breaking existing UI/features:\n${fixError}\n\nRemember: Output ONLY the complete repaired HTML document from <!DOCTYPE html> to </html>.`,
      });
    } else if (existingHtml) {
      messages.push({
        role: 'user',
        content: `Here is the current working HTML app:\n\n${existingHtml}\n\nPlease update and enhance this app according to this request: ${userPrompt}\n\nRemember: Output ONLY the complete updated HTML document from <!DOCTYPE html> to </html>. Zero markdown, zero preamble.`,
      });
    } else {
      messages.push({
        role: 'user',
        content: `Build a complete, standalone, production-ready single-file HTML application for: ${userPrompt}\n\nRemember: Output ONLY the raw executable HTML from <!DOCTYPE html> to </html> with embedded Tailwind CSS and interactive JavaScript. Zero markdown fences, zero explanation.`,
      });
    }

    let stream = null;
    let routedModel = chosenModel;
    if (useJev) {
      const plan = selectPlaygroundJevPlan(
        userPrompt,
        Boolean(existingHtml && !fixError),
        Boolean(existingHtml && fixError),
        excludeModels
      );
      let lastErr = null;
      for (const cand of plan.candidates) {
        try {
          stream = await streamCompletion(messages, PLAYGROUND_SYSTEM_PROMPT, {
            userTier,
            modelOverride: cand.model,
            strictModel: true,
            temperature: 0.4,
            max_tokens: isGeminiModel(cand.model) ? 16384 : 8192,
            firstByteMs: isGeminiModel(cand.model) ? 10_000 : 18_000,
            maxKeys: 2,
          });
          routedModel = cand.model;
          break;
        } catch (e) {
          lastErr = e;
        }
      }
      if (!stream) throw lastErr || new Error('Playground JEV routing unavailable');
    } else {
      stream = await streamCompletion(messages, PLAYGROUND_SYSTEM_PROMPT, {
        userTier,
        modelOverride: chosenModel,
        byokApiKey: byokKey,
        byokProvider,
        temperature: 0.4,
        max_tokens: isGeminiModel(chosenModel) || byokProvider === 'gemini' ? 16384 : 8192,
      });
    }

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Jev-Model': routedModel,
        ...cors,
      },
    });
  } catch (err) {
    const safeMsg = /All .* exhausted/i.test(err?.message || '')
      ? 'Playground engine busy; please retry in a moment.'
      : 'Playground generation failed.';
    return Response.json({ error: safeMsg }, { status: 500, headers: cors });
  }
}
