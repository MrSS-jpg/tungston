import {
  setRuntimeEnv,
  getCorsHeaders,
  isOriginAllowed,
  verifySupabaseUser,
  getClientIp,
  checkDurableRateLimit,
  streamCompletion,
} from './_lib/pool.mjs';

const MALITY_MODEL = 'openai/gpt-oss-120b';
const MAX_BODY_BYTES = 32_768;
const ALLOWED_VIEWS = new Set(['dashboard', 'ai', 'playground', 'forgery']);

const VIEW_DESCRIPTIONS = {
  dashboard: 'Home Hub (workspace overview, quick prompt bar, 20 Live Drop count, Showcase Gallery, quick links)',
  ai: 'Tungston AI (natural chat with JEV Auto-Router, Live Web Search, Photo Vision, Voice Mic, Projects, Chat Import/Export)',
  playground: 'Playground (describe-to-build HTML apps with live preview, Arena Compare, Share /app/:id, and 20 3-hour Cloudflare Live Drop slots)',
  forgery: 'Forgery (drag-and-drop GUI visual HTML website editor where users drop existing .html files or drag blocks, apply themes like Brutalism/Glassmorphism/Neumorphism, edit styles, and export or publish)',
};

function buildMalitySystemPrompt(currentView, isSignedIn, slotSummary = '') {
  const poolLine = slotSummary
    ? `Live 3h Drop pool status right now: ${slotSummary}.`
    : '3h Live Drop pool capacity: 20 temporary Cloudflare Edge slots (/live/slot-01 to slot-20).';
  return [
    'You are Mality, the friendly, down-to-earth human-sounding helper built into Tungston.',
    `Current user screen: ${VIEW_DESCRIPTIONS[currentView] || VIEW_DESCRIPTIONS.dashboard}.`,
    `User sign-in status: ${isSignedIn ? 'Signed in (Cloudflare D1 cross-device sync active)' : 'Guest mode (browser local workspace)'}.`,
    poolLine,
    '',
    'What exists in Tungston (ONLY explain real features below):',
    '1. Home (Dashboard): Voice Mic & quick prompt bar (#home-chat-input), Live 20-Site Drop capacity gauge, Showcase Gallery ("Built on Tungston" 1-click Remix cards), and shortcuts to AI, Playground, and Forgery.',
    '2. Tungston AI (/ai): Natural chat with JEV Auto-Router across Groq, Gemini, Kilo Code, Cloudflare Workers AI, and OpenRouter. Features: Auto image detection (just say "draw a..." or "create an image of..." — no /image needed), +TOOLS menu (Attach .pdf/.md/.txt/code/images, Read URL, Project folders, manual Image generator), Web Search toggle, Voice Mic, Listen/Auto-Speak, and ••• menu (Share /share/:id, Import/Export Chats from ChatGPT/Claude, Auto-Speak, Settings, Ctrl+K).',
    '3. Playground (/playground): Describe or speak a UI idea to build a live single-file HTML5 app. Features: 3-Hour Cloudflare Live Drop across 20 slots, Share Permanent App (/app/:id + QR + Home Gallery), and TOOLS ▾ (Copy HTML, Single .HTML, .ZIP bundle, Compare 2-model Arena, Open in FORGERY, Fullscreen Focus).',
    '4. Forgery (#forgery): Drag & drop your own .html file or drag in ready-made blocks (Heroes, Navbars, Bento Grids, Pricing, Forms, FAQs), click any element to edit text, links, colors, borders, shadows, spacing & layout, and switch instant UI themes (Brutalism, Glassmorphism, Neumorphism, Minimal, Cyberpunk, Claymorphism, Editorial, Bento Dark, Christmas). Export .HTML/.ZIP or send straight to Live Drop.',
    '5. Tones & Holiday Theme: Use topbar TONE button to switch Light/Dark, 6 Brutalist Color Tones, or toggle the removable Christmas Festive UI.',
    '6. Sign In & Cross-Device Sync: Free Member account on Cloudflare D1 syncs AI chats, folders, and Playground history.',
    '',
    'Rules:',
    '- Talk naturally like a friendly human guide — contractions allowed, 2 to 4 crisp sentences or up to 3 short bullets.',
    '- Never mention internal API keys, secrets, environment variables, database tables, or backend files.',
    '- At the very end of your reply, when a quick jump or UI highlight helps, output 1 to 3 exact tags from this allowlist (no other tags):',
    '  [[NAV:dashboard]] [[NAV:ai]] [[NAV:playground]] [[NAV:forgery]] [[OPEN:drop]] [[OPEN:settings]] [[OPEN:auth]] [[OPEN:projects]] [[OPEN:urlreader]] [[OPEN:cmdpalette]] [[ACTION:newchat]] [[SPOT:voice]] [[SPOT:search]] [[SPOT:drop]] [[SPOT:playground]] [[SPOT:settings]] [[SPOT:showcase]]',
  ].join('\n');
}

export default async function handler(req) {
  if (req?.cfEnv) setRuntimeEnv(req.cfEnv);
  const cors = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  }
  if (!isOriginAllowed(req)) {
    return Response.json({ error: 'Forbidden origin' }, { status: 403, headers: cors });
  }

  try {
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return Response.json({ error: 'Request too large.' }, { status: 413, headers: cors });
    }

    const authHeader = req.headers.get('authorization');
    const user = await verifySupabaseUser(authHeader, req);
    const tier = user ? 'authenticated' : 'guest';
    const clientId = user ? `mality:user:${user.id}` : `mality:ip:${getClientIp(req)}`;

    const rl = await checkDurableRateLimit(clientId, tier);
    if (!rl.allowed) {
      return Response.json(
        { error: 'Mality is catching a breath—please wait a moment.' },
        { status: 429, headers: { ...cors, 'Retry-After': String(rl.reset || 2) } }
      );
    }

    const rawBody = await req.text();
    if (!rawBody || rawBody.length > MAX_BODY_BYTES) {
      return Response.json({ error: 'Request payload invalid or too large.' }, { status: 400, headers: cors });
    }

    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return Response.json({ error: 'Invalid JSON body.' }, { status: 400, headers: cors });
    }

    const currentView = ALLOWED_VIEWS.has(body?.currentView) ? body.currentView : 'dashboard';
    const slotSummary = typeof body?.slotSummary === 'string'
      ? body.slotSummary.replace(/[^0-9a-zA-Z /_-]/g, '').trim().slice(0, 40)
      : '';
    const rawMessages = Array.isArray(body?.messages) ? body.messages.slice(-10) : [];

    // Strip untrusted system messages, attachments, and oversized content
    const sanitized = rawMessages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 1500),
      }))
      .filter((m) => m.content.length > 0);

    if (!sanitized.length || sanitized[sanitized.length - 1].role !== 'user') {
      return Response.json({ error: 'Please ask Mality a question.' }, { status: 400, headers: cors });
    }

    const systemPrompt = buildMalitySystemPrompt(currentView, Boolean(user), slotSummary);
    const malityModels = [MALITY_MODEL, 'qwen/qwen3.8-27b', 'gemini-3-flash-preview'];
    let stream = null;
    let chosenMalityModel = MALITY_MODEL;
    let lastMalityErr = null;
    for (const candidate of malityModels) {
      try {
        stream = await streamCompletion(sanitized, systemPrompt, {
          modelOverride: candidate,
          strictModel: true,
          reasoningEffort: 'low',
          userTier: 'authenticated',
          temperature: 0.4,
          max_tokens: 700,
          firstByteMs: 12_000,
          maxKeys: 2,
        });
        chosenMalityModel = candidate;
        break;
      } catch (e) {
        lastMalityErr = e;
      }
    }
    if (!stream) throw lastMalityErr || new Error('Mality could not respond right now.');

    return new Response(stream, {
      status: 200,
      headers: {
        ...cors,
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
        'X-Tungston-Model': chosenMalityModel,
      },
    });
  } catch (err) {
    const status = Number(err?.status) || 502;
    return Response.json(
      { error: status === 429 ? 'Mality is busy right now. Try again shortly.' : 'Mality could not respond right now.' },
      { status, headers: cors }
    );
  }
}
