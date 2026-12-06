import { checkRateLimit, getClientIp, getCorsHeaders, getGeminiKeys, getGroqKeys, isOriginAllowed, sanitizeHeaderToken } from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

function sanitizeSvg(svgRaw) {
  let s = String(svgRaw || '');
  s = s.replace(/<script\b[\s\S]*?<\/script>/gi, '');
  s = s.replace(/<script\b[^>]*\/?>/gi, '');
  s = s.replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '');
  s = s.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/(href|xlink:href)\s*=\s*(?:"\s*(?:javascript:|data:text\/html|https?:\/\/)[^"]*"|'\s*(?:javascript:|data:text\/html|https?:\/\/)[^']*')/gi, '$1="#"');
  return s;
}

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });

  try {
    const ip = getClientIp(req);
    const byokKey = sanitizeHeaderToken(req.headers.get('x-byok-key'));
    if (!byokKey) {
      const limit = checkRateLimit(`img:${ip}`, 'guest');
      if (!limit.allowed) {
        return Response.json({ error: `Image cooldown active. Retry in ${limit.reset}s.` }, { status: 429, headers: cors });
      }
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

    // Optional Gemini Imagen/Image key pool if configured
    const geminiKeys = (byokKey?.startsWith('AIza') || byokKey?.startsWith('AQ.')) ? [byokKey] : getGeminiKeys();
    for (const geminiKey of geminiKeys.slice(0, 3)) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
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

    const groqKeys = byokKey?.startsWith('gsk_') ? [byokKey] : getGroqKeys();
    if (!groqKeys.length) {
      return Response.json({ error: 'No Groq API keys configured in Vercel Environment Variables.' }, { status: 500, headers: cors });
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
  } catch (err) {
    return Response.json({ error: err?.message || 'Image synthesis failed.' }, { status: 500, headers: cors });
  }
}
