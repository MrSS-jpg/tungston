import { CORS_HEADERS, checkRateLimit, getClientIp, getGroqKeys } from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: CORS_HEADERS });

  try {
    const ip = getClientIp(req);
    const byokKey = req.headers.get('x-byok-key')?.trim() || undefined;
    if (!byokKey) {
      const limit = checkRateLimit(`img:${ip}`, 'guest');
      if (!limit.allowed) {
        return Response.json({ error: `Image cooldown active. Retry in ${limit.reset}s.` }, { status: 429, headers: CORS_HEADERS });
      }
    }

    const { prompt } = await req.json().catch(() => ({}));
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return Response.json({ error: 'A text prompt is required.' }, { status: 400, headers: CORS_HEADERS });
    }
    const cleanPrompt = prompt.trim().slice(0, 800);

    // Optional Gemini Imagen/Image key if configured
    const geminiKey = byokKey?.startsWith('AIza') ? byokKey : process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${geminiKey}`,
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
            .filter((p) => p?.inlineData?.data)
            .map((p) => `data:${p.inlineData.mimeType || 'image/png'};base64,${p.inlineData.data}`);
          if (imgs.length) return Response.json({ images: imgs }, { headers: CORS_HEADERS });
        }
      } catch {}
    }

    const groqKeys = byokKey?.startsWith('gsk_') ? [byokKey] : getGroqKeys();
    if (!groqKeys.length) {
      return Response.json({ error: 'No Groq API keys configured in Vercel Environment Variables.' }, { status: 500, headers: CORS_HEADERS });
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
            raw = raw.slice(s, e + 6);
            const bytes = new TextEncoder().encode(raw);
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            return Response.json({ images: [`data:image/svg+xml;base64,${btoa(bin)}`] }, { headers: CORS_HEADERS });
          }
        }
      } catch {}
    }

    return Response.json({ error: 'Visual synthesis engines temporarily busy.' }, { status: 500, headers: CORS_HEADERS });
  } catch (err) {
    return Response.json({ error: err?.message || 'Image synthesis failed.' }, { status: 500, headers: CORS_HEADERS });
  }
}
