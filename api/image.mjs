import {
  checkDurableRateLimit,
  checkProviderDailyBudget,
  getClientIp,
  getCloudflareAi,
  getCorsHeaders,
  getGeminiKeys,
  getGroqKeys,
  isOriginAllowed,
  isValidByokKeyFormat,
  readEnv,
  sanitizeHeaderToken,
} from './_lib/pool.mjs';

const CF_FLUX_MODEL = '@cf/black-forest-labs/flux-1-schnell';

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(bin);
}

async function generateCloudflareFluxImage(prompt) {
  const ai = getCloudflareAi();
  if (ai) {
    try {
      const out = await ai.run(CF_FLUX_MODEL, { prompt, steps: 4 });
      if (typeof out?.image === 'string' && out.image) {
        return `data:image/jpeg;base64,${out.image}`;
      }
      if (out instanceof ReadableStream || out instanceof Uint8Array || out instanceof ArrayBuffer) {
        const buf = out instanceof ReadableStream ? await new Response(out).arrayBuffer() : out;
        const b64 = bytesToBase64(new Uint8Array(buf));
        if (b64) return `data:image/png;base64,${b64}`;
      }
    } catch {}
  }

  const cfToken = readEnv('CLOUDFLARE_AI_TOKEN').trim();
  const cfAccId = readEnv('CLOUDFLARE_ACCOUNT_ID').trim();
  if (!cfToken || !cfAccId) return null;

  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccId}/ai/run/${CF_FLUX_MODEL}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt, steps: 4 }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.startsWith('image/')) {
      const b64 = bytesToBase64(new Uint8Array(await res.arrayBuffer()));
      return b64 ? `data:${ct.split(';')[0]};base64,${b64}` : null;
    }
    const json = await res.json().catch(() => ({}));
    const imgB64 = json?.result?.image || json?.image;
    return typeof imgB64 === 'string' && imgB64 ? `data:image/jpeg;base64,${imgB64}` : null;
  } catch {
    return null;
  }
}

export const config = { runtime: 'edge' };

const DANGEROUS_SVG_TAGS_RE = /<\s*(script|foreignobject|iframe|object|embed|style|animate|animatetransform|animatemotion|animatecolor|set|handler|listener|use|image|feimage|a|audio|video|meta|link)\b[\s\S]*?(?:<\s*\/\s*\1\b[^>]*>|\/\s*>|$)/gi;
const DANGEROUS_SVG_SELF_RE = /<\/?\s*(?:script|foreignobject|iframe|object|embed|style|animate|animatetransform|animatemotion|animatecolor|set|handler|listener|use|image|feimage|a|audio|video|meta|link)\b[^>]*>/gi;

function sanitizeSvg(svgRaw) {
  let s = String(svgRaw || '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST)[\s\S]*?>/gi, '');
  // Loop until fixed point to defeat nested tag reassembly like <scr<script>ipt>
  let prev;
  do {
    prev = s;
    s = s.replace(DANGEROUS_SVG_TAGS_RE, '');
    s = s.replace(DANGEROUS_SVG_SELF_RE, '');
  } while (s !== prev);

  s = s.replace(/\s+on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/\s+(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  return s;
}

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });

  try {
    const ip = getClientIp(req);
    const rawByok = req.headers.get('x-byok-key');
    const byokKey = sanitizeHeaderToken(rawByok);
    const isByokGemini = Boolean(byokKey && isValidByokKeyFormat(byokKey, 'gemini'));
    const isByokGroq = Boolean(byokKey && isValidByokKeyFormat(byokKey, 'groq'));

    if (rawByok && !isByokGemini && !isByokGroq) {
      return Response.json({ error: 'Invalid BYOK key format for visual synthesis.' }, { status: 400, headers: cors });
    }

    // Generous testing allowance for image generation
    const limit = await checkDurableRateLimit(
      byokKey ? `byok:img:${ip}` : `img:${ip}`,
      'authenticated',
      { limitMax: 1000, windowMs: 3_600_000, minIntervalMs: 400 }
    );
    if (!limit.allowed) {
      return Response.json({ error: `Image cooldown active. Retry in ${limit.reset}s.` }, { status: 429, headers: cors });
    }

    const rawBody = await req.text();
    if (rawBody.length > 16 * 1024) {
      return Response.json({ error: 'Payload too large (max 16KB).' }, { status: 413, headers: cors });
    }
    let body = {};
    try { body = JSON.parse(rawBody); } catch {}
    const { prompt } = body || {};
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return Response.json({ error: 'A text prompt is required.' }, { status: 400, headers: cors });
    }
    const cleanPrompt = prompt.trim().slice(0, 800);

    // Strictly isolate BYOK keys: never fall back to server keys when caller supplies BYOK
    if (!isByokGemini && !isByokGroq) {
      const cfImg = await generateCloudflareFluxImage(cleanPrompt);
      if (cfImg) {
        return Response.json({ images: [cfImg], engine: 'cloudflare-flux' }, { headers: cors });
      }
    }

    const geminiAllowed = isByokGemini || (!isByokGroq && (await checkProviderDailyBudget('gemini')).allowed);
    const geminiKeys = isByokGemini ? [byokKey] : geminiAllowed ? getGeminiKeys() : [];
    for (const geminiKey of geminiKeys.slice(0, 3)) {
      try {
        const res = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `Generate image: ${cleanPrompt}` }] }],
              generationConfig: { responseModalities: ['IMAGE'] },
            }),
            signal: AbortSignal.timeout(12000),
          }
        );
        if (res.ok) {
          const json = await res.json();
          const parts = json?.candidates?.[0]?.content?.parts || [];
          const imgs = parts
            .filter((p) => p?.inlineData?.data && /^image\/(png|jpeg|webp|gif)$/i.test(p.inlineData.mimeType || 'image/png'))
            .map((p) => `data:${p.inlineData.mimeType || 'image/png'};base64,${p.inlineData.data}`);
          if (imgs.length) return Response.json({ images: imgs }, { headers: cors });
        }
      } catch {}
    }

    const groqAllowed = isByokGroq || (!isByokGemini && (await checkProviderDailyBudget('groq')).allowed);
    const groqKeys = isByokGroq ? [byokKey] : groqAllowed ? getGroqKeys() : [];
    if (!groqKeys.length) {
      return Response.json({ error: 'Visual synthesis engines unavailable.' }, { status: 503, headers: cors });
    }

    const svgPrompt =
      `Create an intricate, museum-grade Swiss Brutalist / Industrial schematic SVG illustration representing: "${cleanPrompt}".\n` +
      'REQUIREMENTS:\n' +
      '- Output ONLY valid raw <svg viewBox="0 0 800 600" xmlns="http://www.w3.org/2000/svg">...</svg> code. Zero markdown fences or explanation.\n' +
      '- Aesthetic: High-contrast obsidian black (#0B0C0D), concrete beige (#EEEEE6), filament amber (#FFB800), precision blueprint grids, geometric primitives, crisp technical labels, and architectural linework.';

    for (const key of groqKeys.slice(0, 4)) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model: 'openai/gpt-oss-120b',
            temperature: 0.5,
            max_tokens: 3000,
            messages: [
              { role: 'system', content: 'You output pure valid standalone SVG markup starting with <svg and ending with </svg>. Zero prose.' },
              { role: 'user', content: svgPrompt },
            ],
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (res.ok) {
          const json = await res.json();
          let raw = String(json?.choices?.[0]?.message?.content || '').trim();
          const s = raw.indexOf('<svg');
          const e = raw.lastIndexOf('</svg>');
          if (s !== -1 && e !== -1) {
            raw = sanitizeSvg(raw.slice(s, e + 6));
            const bytes = new TextEncoder().encode(raw);
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            return Response.json({ images: [`data:image/svg+xml;base64,${btoa(bin)}`] }, { headers: cors });
          }
        }
      } catch {}
    }

    return Response.json({ error: 'Visual synthesis engines temporarily busy.' }, { status: 500, headers: cors });
  } catch {
    return Response.json({ error: 'Image synthesis failed.' }, { status: 500, headers: cors });
  }
}
