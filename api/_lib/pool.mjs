/**
 * Tungston Element 74 — Zero-Dependency Edge Runtime Core
 * Shared Groq LPU Pool, Tavily Search Pool, Supabase Auth Verifier, & Sliding-Window Limiter
 */

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://vhubdozlyjqpvpqcacdv.supabase.co';
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZodWJkb3pseWpxcHZwcWNhY2R2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE0NTc2MzksImV4cCI6MjEwNzAzMzYzOX0.SJCXi2CLCcyz7NtOl9IVmJBbHVxKoGHa9jES4rThUFM';

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://tungston-hazel.vercel.app',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-byok-key, x-byok-provider, x-tavily-key',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
};

const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/tungston-hazel\.vercel\.app$/i,
  /^https:\/\/tungston[a-z0-9-]*\.vercel\.app$/i,
  /^http:\/\/localhost(?::\d+)?$/i,
  /^http:\/\/127\.0\.0\.1(?::\d+)?$/i,
];

export function isOriginAllowed(req) {
  const origin = req?.headers?.get('origin');
  if (!origin) return true; // Same-origin navigations or direct non-browser CLI clients
  return ALLOWED_ORIGIN_PATTERNS.some((rx) => rx.test(origin));
}

export function getCorsHeaders(req) {
  const origin = req?.headers?.get('origin');
  if (origin && isOriginAllowed(req)) {
    return { ...CORS_HEADERS, 'Access-Control-Allow-Origin': origin };
  }
  const { 'Access-Control-Allow-Origin': _omit, ...noCorsOrigin } = CORS_HEADERS;
  return noCorsOrigin;
}

const ALLOWED_BYOK_PROVIDERS = new Set(['groq', 'openrouter', 'cerebras']);

export function sanitizeHeaderToken(raw) {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256) return undefined;
  // Prevent CR/LF or non-printable HTTP header injection
  if (/[\r\n\x00-\x1f\x7f]/.test(trimmed)) return undefined;
  return trimmed;
}

export function sanitizeByokProvider(raw) {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : 'groq';
  return ALLOWED_BYOK_PROVIDERS.has(clean) ? clean : 'groq';
}

const groqCooldowns = new Map();
const tavilyCooldowns = new Map();
let groqIdx = 0;
let tavilyIdx = 0;

// In-memory sliding-window burst + quota store
const rateStore = new Map();

export function getClientIp(req) {
  // Prefer Vercel-controlled edge IP headers; avoid trusting client-spoofable headers first
  const vercelChain = req.headers.get('x-vercel-forwarded-for');
  if (vercelChain) {
    const first = vercelChain.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const tail = xff.split(',').pop()?.trim();
    if (tail) return tail.slice(0, 64);
  }
  return '127.0.0.1';
}

export async function verifySupabaseUser(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token === 'guest' || token === 'undefined') return null;

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id ? user : null;
  } catch {
    return null;
  }
}

export function checkRateLimit(clientId, tier = 'guest') {
  const now = Date.now();
  const limitMax = tier === 'authenticated' ? 100 : 25;
  const windowMs = tier === 'authenticated' ? 3_600_000 : 900_000;
  const minIntervalMs = 1200;

  if (rateStore.size > 4000) {
    for (const [k, v] of rateStore.entries()) {
      if (!v.lastRequest || now - v.lastRequest > 3_600_000) rateStore.delete(k);
    }
    if (rateStore.size > 4000) rateStore.clear();
  }

  let rec = rateStore.get(clientId);
  if (!rec) {
    rec = { timestamps: [], lastRequest: 0 };
    rateStore.set(clientId, rec);
  }

  if (rec.lastRequest && now - rec.lastRequest < minIntervalMs) {
    return {
      allowed: false,
      reason: 'burst',
      limit: limitMax,
      remaining: Math.max(0, limitMax - rec.timestamps.length),
      reset: 2,
    };
  }

  rec.timestamps = rec.timestamps.filter((t) => now - t < windowMs);
  if (rec.timestamps.length >= limitMax) {
    const oldest = rec.timestamps[0];
    return {
      allowed: false,
      reason: 'quota',
      limit: limitMax,
      remaining: 0,
      reset: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    };
  }

  rec.timestamps.push(now);
  rec.lastRequest = now;
  return { allowed: true, limit: limitMax, remaining: limitMax - rec.timestamps.length, reset: 0 };
}

function parseKeys(combinedEnv, numberedPrefix, singleEnv, requiredPrefix) {
  const raw = [];
  if (combinedEnv) {
    for (const part of combinedEnv.split(/[\s,;]+/)) raw.push(part);
  }
  for (let i = 1; i <= 20; i++) raw.push(process.env[`${numberedPrefix}_${i}`]);
  raw.push(singleEnv);

  return Array.from(
    new Set(
      raw
        .map((k) => k?.trim())
        .filter((k) => Boolean(k && k.startsWith(requiredPrefix) && k.length > 16))
    )
  );
}

export function getGroqKeys() {
  return parseKeys(process.env.GROQ_API_KEYS, 'GROQ_API_KEY', process.env.GROQ_API_KEY, 'gsk_');
}

export function getTavilyKeys() {
  return parseKeys(process.env.TAVILY_API_KEYS, 'TAVILY_API_KEY', process.env.TAVILY_API_KEY, 'tvly-');
}

function getOrderedKeys(keys, cooldownMap, isGroq) {
  if (!keys.length) return [];
  const now = Date.now();
  for (const [k, exp] of cooldownMap.entries()) {
    if (now > exp) cooldownMap.delete(k);
  }

  const idx = isGroq ? groqIdx++ : tavilyIdx++;
  const start = idx % keys.length;
  const ordered = [];
  for (let i = 0; i < keys.length; i++) ordered.push(keys[(start + i) % keys.length]);

  const healthy = ordered.filter((k) => !cooldownMap.has(k));
  const throttled = ordered.filter((k) => cooldownMap.has(k));
  return [...healthy, ...throttled];
}

export const ACTIVE_GROQ_MODELS = ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b'];

const MODEL_ALIASES = {
  'qwen-2.5-72b': 'qwen/qwen3.8-27b',
  'qwen-27b': 'qwen/qwen3.8-27b',
  'qwen/qwen3.8-27b': 'qwen/qwen3.8-27b',
  'llama-3.3-70b': 'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
  'gpt-120b': 'openai/gpt-oss-120b',
  'openai/gpt-oss-120b': 'openai/gpt-oss-120b',
  'gpt-20b': 'openai/gpt-oss-20b',
  'openai/gpt-oss-20b': 'openai/gpt-oss-20b',
};

export function resolveGroqModel(requested, fallback = 'qwen/qwen3.8-27b') {
  if (!requested) return fallback;
  const trimmed = requested.trim();
  if (MODEL_ALIASES[trimmed]) return MODEL_ALIASES[trimmed];
  if (ACTIVE_GROQ_MODELS.includes(trimmed)) return trimmed;
  return fallback;
}

export function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}

export async function formulateSearchQuery(userPrompt, history = [], byokGroqKey) {
  const cleanDirect = userPrompt.replace(/^\/search\s+/i, '').trim().slice(0, 280);
  if (cleanDirect.length <= 4) return cleanDirect;

  const keys = byokGroqKey ? [byokGroqKey] : getOrderedKeys(getGroqKeys(), groqCooldowns, true);
  if (!keys.length) return cleanDirect;

  const recentUserCtx = history
    .filter((m) => m.role === 'user')
    .slice(-3, -1)
    .map((m) => String(m.content || '').slice(0, 120))
    .join(' | ');

  const today = new Date().toISOString().slice(0, 10);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keys[0]}`,
      },
      body: JSON.stringify({
        model: 'qwen/qwen3.8-27b',
        temperature: 0.1,
        max_tokens: 64,
        messages: [
          {
            role: 'system',
            content:
              `Convert the user prompt into a concise web search engine query (3 to 9 words, no quotes, no explanation). Current date: ${today}. ` +
              (recentUserCtx ? `Prior topic: ${recentUserCtx}` : ''),
          },
          { role: 'user', content: cleanDirect },
        ],
      }),
      signal: AbortSignal.timeout(2500),
    });

    if (res.ok) {
      const json = await res.json();
      const rawRefined = json?.choices?.[0]?.message?.content || '';
      const refined = rawRefined.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^["']|["']$/g, '');
      if (refined && refined.length >= 3 && refined.length <= 200) return refined;
    }
  } catch {
    // Silent fallback to direct clean prompt
  }
  return cleanDirect;
}

export async function searchWithTavilyPool(query, options = {}) {
  const cleanQuery = query.trim().slice(0, 400);
  if (!cleanQuery) throw new Error('Search query cannot be empty.');

  const customKey = options.byokTavilyKey?.trim();
  const keys = customKey && customKey.startsWith('tvly-')
    ? [customKey]
    : getOrderedKeys(getTavilyKeys(), tavilyCooldowns, false);

  if (!keys.length) {
    throw new Error('NO_TAVILY_KEYS: Add TAVILY_API_KEYS in Vercel Environment Variables.');
  }

  let lastErr = '';
  for (const key of keys) {
    try {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: key,
          query: cleanQuery,
          search_depth: options.searchDepth || 'basic',
          include_answer: options.includeAnswer ?? true,
          max_results: Math.min(Math.max(options.maxResults || 5, 1), 8),
          include_raw_content: false,
        }),
        signal: AbortSignal.timeout(options.timeoutMs || 7500),
      });

      if (res.ok) {
        const data = await res.json();
        const rawResults = Array.isArray(data?.results) ? data.results : [];
        return {
          query: cleanQuery,
          answer: typeof data?.answer === 'string' ? data.answer : undefined,
          results: rawResults.map((r) => ({
            title: String(r?.title || extractDomain(String(r?.url || ''))).slice(0, 180),
            url: String(r?.url || ''),
            content: String(r?.content || '').slice(0, 1200),
            published_date: typeof r?.published_date === 'string' ? r.published_date : undefined,
          })),
        };
      }

      const status = res.status;
      lastErr = `Tavily HTTP ${status}`;
      if (status === 429 || status === 432 || status === 402) {
        tavilyCooldowns.set(key, Date.now() + 300_000);
        continue;
      }
      if (status === 401 || status === 403) {
        tavilyCooldowns.set(key, Date.now() + 3_600_000);
        continue;
      }
      if (status >= 500) continue;
      throw new Error(lastErr);
    } catch (err) {
      lastErr = err?.message || 'Network error contacting Tavily';
      continue;
    }
  }
  throw new Error(`All Tavily keys exhausted or unreachable. ${lastErr}`);
}

function toOpenAIMessages(messages, supportsVision = false) {
  return messages.map((m) => {
    const imgs = (m.attachments || []).filter((a) => a && (a.dataUrl || a.mimeType?.startsWith('image/')));
    if (!imgs.length) return { role: m.role, content: m.content };
    if (!supportsVision) {
      const names = imgs.map((a) => a.name || a.mimeType || 'image').join(', ');
      const note = `\n\n[Attached image file(s): ${names}. Note: Active default Groq models are text-only and cannot inspect pixel contents directly; switch to OpenRouter vision BYOK in Settings for image analysis.]`;
      return { role: m.role, content: `${m.content || ''}${note}`.trim() };
    }
    const validVisionImgs = imgs.filter((a) => a.dataUrl && a.mimeType?.startsWith('image/'));
    if (!validVisionImgs.length) return { role: m.role, content: m.content };
    return {
      role: m.role,
      content: [
        ...(m.content ? [{ type: 'text', text: m.content }] : []),
        ...validVisionImgs.map((a) => ({ type: 'image_url', image_url: { url: a.dataUrl } })),
      ],
    };
  });
}

export async function streamCompletion(messages, system, options = {}) {
  const byokKey = options.byokApiKey?.trim();
  const byokProvider = (options.byokProvider || 'groq').toLowerCase();
  const hasImages = messages.some((m) => (m.attachments || []).some((a) => a?.dataUrl && a?.mimeType?.startsWith('image/')));

  let baseUrl = 'https://api.groq.com/openai/v1/chat/completions';
  let candidateKeys = getOrderedKeys(getGroqKeys(), groqCooldowns, true);
  let candidateModels = [];
  const extraHeaders = {};

  if (byokKey) {
    candidateKeys = [byokKey];
    if (byokProvider === 'openrouter') {
      baseUrl = 'https://openrouter.ai/api/v1/chat/completions';
      candidateModels = hasImages
        ? ['openai/gpt-4o-mini', 'google/gemini-2.0-flash-001', 'meta-llama/llama-3.2-11b-vision-instruct:free']
        : ['openai/gpt-4o-mini', 'meta-llama/llama-3.3-70b-instruct:free', 'meta-llama/llama-3.1-8b-instruct:free'];
      extraHeaders['HTTP-Referer'] = 'https://tungston-hazel.vercel.app';
      extraHeaders['X-Title'] = 'Tungston AI';
    } else if (byokProvider === 'cerebras') {
      baseUrl = 'https://api.cerebras.ai/v1/chat/completions';
      candidateModels = ['llama-3.3-70b', 'llama3.1-8b'];
    } else {
      const m = resolveGroqModel(options.modelOverride, 'qwen/qwen3.8-27b');
      candidateModels = [m, ...ACTIVE_GROQ_MODELS.filter((x) => x !== m)];
    }
  } else {
    const defaultM = options.userTier === 'authenticated' ? 'qwen/qwen3.8-27b' : 'openai/gpt-oss-20b';
    const chosen = resolveGroqModel(options.modelOverride, defaultM);
    candidateModels = [chosen, ...ACTIVE_GROQ_MODELS.filter((x) => x !== chosen)];
  }

  if (!candidateKeys.length) {
    throw new Error('No Groq API keys configured in Vercel Environment Variables (GROQ_API_KEYS or GROQ_API_KEY_1..4).');
  }

  const supportsVision = Boolean(byokKey && byokProvider === 'openrouter');
  const wire = system ? [{ role: 'system', content: system }, ...messages] : messages;
  const payloadMessages = toOpenAIMessages(wire, supportsVision);

  let activeRes = null;
  let lastErr = '';

  for (const modelToTry of candidateModels) {
    for (const keyToTry of candidateKeys) {
      try {
        const res = await fetch(baseUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${keyToTry}`,
            ...extraHeaders,
          },
          body: JSON.stringify({
            model: modelToTry,
            stream: true,
            temperature: options.temperature ?? 0.6,
            max_tokens: options.max_tokens ?? 4096,
            ...(modelToTry === 'openai/gpt-oss-20b' ? { reasoning_effort: 'low' } : {}),
            messages: payloadMessages,
          }),
        });

        if (res.ok && res.body) {
          activeRes = res;
          break;
        }

        await res.text().catch(() => '');
        lastErr = `Upstream model status ${res.status}`;
        if (res.status === 429) {
          groqCooldowns.set(keyToTry, Date.now() + 60_000);
          continue;
        }
        if (res.status === 401) {
          groqCooldowns.set(keyToTry, Date.now() + 3_600_000);
          continue;
        }
        if (res.status === 404 || res.status === 400) break;
      } catch (err) {
        lastErr = err?.message || 'Upstream error';
        continue;
      }
    }
    if (activeRes) break;
  }

  if (!activeRes?.body) {
    throw new Error(lastErr || 'All Groq key pool accounts exhausted.');
  }

  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const reader = activeRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
            try {
              const data = JSON.parse(line.slice(6));
              const delta = data?.choices?.[0]?.delta?.content;
              if (delta) controller.enqueue(encoder.encode(delta));
            } catch {}
          }
        }
      } catch (err) {
        controller.enqueue(encoder.encode(`\n\n[stream error: ${err?.message || 'interrupted'}]`));
      } finally {
        controller.close();
      }
    },
  });
}
