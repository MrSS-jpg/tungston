import {
  setRuntimeEnv,
  getCorsHeaders,
  isOriginAllowed,
  verifySupabaseUser,
  getClientIp,
  checkRateLimit,
  streamCompletion,
} from './_lib/pool.mjs';

const MALITY_MODEL = 'openai/gpt-oss-120b';
const MAX_BODY_BYTES = 32_768;
const ALLOWED_VIEWS = new Set(['dashboard', 'ai', 'playground']);

const VIEW_DESCRIPTIONS = {
  dashboard: 'Home Hub (workspace overview, saved folders, cloud sync, quick cards to Tungston AI and Playground)',
  ai: 'Tungston AI (chat workspace with model picker, live Web Search, Code/Media Studio, Upload, Voice Mic, New Chat, Publish)',
  playground: 'Playground (describe-to-build frontend app generator with live preview, device toggles, Voice Mic, Share Static App, and 3-hour Vercel Drop across 20 spare blank slots)',
};

function buildMalitySystemPrompt(currentView, isSignedIn) {
  return [
    'You are Mality, the friendly, fast navigation helper built into Tungston.',
    `Current user screen: ${VIEW_DESCRIPTIONS[currentView] || VIEW_DESCRIPTIONS.dashboard}.`,
    `User sign-in status: ${isSignedIn ? 'Signed in (cloud history synced)' : 'Guest mode (browser local workspace)'}.`,
    '',
    'What exists in Tungston (ONLY explain real features below):',
    '1. Home (Dashboard): Shows recent workspace projects, quick launch buttons for Tungston AI and Playground, and account sync.',
    '2. Tungston AI (/ai): Chat with pooled AI models or your own BYOK keys. Includes Web Search toggle, Upload (+) for images/files, Voice Mic button (Groq Whisper speech-to-text) inside the prompt bar, Code/Media Studio side panel, New Chat, and Publish.',
    '3. Playground (/playground): Type or speak a UI idea to build a full single-file frontend website with live preview, Desktop/Tablet/Mobile viewport checks, Voice Mic inside both the Playground prompt and Drop modal, Share Static (/app/:id), and "3-Hour Vercel Drop" (deploys to 1 of 20 spare blank Vercel sites for 3 hours before auto-wiping back to blank).',
    '4. Folders / Projects sidebar: Organize Tungston AI chats into workspace folders.',
    '5. Settings (API Keys / Models): Add personal BYOK keys (Groq / Gemini / Tavily) or inspect pooled usage.',
    '6. Sign In / Sync: Sign in cleanly with email or account modal to save history across devices.',
    '',
    'Rules:',
    '- Be warm, ultra-concise, plain English for beginners (2 to 4 short sentences or up to 3 crisp bullets).',
    '- Never mention internal API keys, secrets, environment variables, database tables, or backend files.',
    '- At the very end of your reply, when a quick jump button would help the user, output 1 to 3 exact tags from this allowlist (no other tags):',
    '  [[NAV:dashboard]] [[NAV:ai]] [[NAV:playground]] [[OPEN:drop]] [[OPEN:settings]] [[OPEN:auth]] [[OPEN:projects]] [[ACTION:newchat]]',
  ].join('\n');
}

export default async function handler(req) {
  setRuntimeEnv(req?.cfEnv);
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
    const user = await verifySupabaseUser(authHeader);
    const tier = user ? 'authenticated' : 'guest';
    const clientId = user ? `mality:user:${user.id}` : `mality:ip:${getClientIp(req)}`;

    const rl = checkRateLimit(clientId, tier);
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

    const systemPrompt = buildMalitySystemPrompt(currentView, Boolean(user));
    const stream = await streamCompletion(sanitized, systemPrompt, {
      modelOverride: MALITY_MODEL,
      strictModel: true,
      reasoningEffort: 'low',
      userTier: 'authenticated',
      temperature: 0.4,
      max_tokens: 700,
    });

    return new Response(stream, {
      status: 200,
      headers: {
        ...cors,
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
        'X-Tungston-Model': MALITY_MODEL,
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
