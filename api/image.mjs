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
  searchWithTavilyPool,
} from './_lib/pool.mjs';

const CF_FLUX_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const CF_FLUX2_EDIT_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const GROQ_PROMPT_MODELS = ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b'];
const EDIT_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]{16,1600000})$/i;
const MAX_EDIT_IMAGES = 3;
const MAX_EDIT_BODY_BYTES = 5 * 1024 * 1024;

function dataUrlToImagePart(dataUrl) {
  const m = String(dataUrl || '').match(EDIT_DATA_URL_RE);
  if (!m) return null;
  const sub = m[1].toLowerCase();
  const mimeType = `image/${sub}`;
  const base64Data = m[2];
  const ext = sub === 'jpeg' ? 'jpg' : sub;
  const raw = atob(base64Data);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return {
    mimeType,
    base64Data,
    ext,
    blob: new Blob([bytes], { type: mimeType }),
  };
}

function parseInputImages(rawList) {
  if (!Array.isArray(rawList) || !rawList.length) return { parts: [], error: null };
  const parts = [];
  for (const item of rawList.slice(0, MAX_EDIT_IMAGES)) {
    const part = dataUrlToImagePart(item);
    if (!part) {
      return { parts: [], error: 'Invalid input image format (use PNG, JPEG, or WebP up to 1.2MB).' };
    }
    parts.push(part);
  }
  return { parts, error: null };
}

async function editImageWithCloudflareFlux2(prompt, imageParts) {
  const buildForm = () => {
    const form = new FormData();
    form.append('prompt', prompt);
    form.append('width', '768');
    form.append('height', '768');
    imageParts.forEach((p, idx) => {
      form.append(`input_image_${idx}`, p.blob, `input_${idx}.${p.ext}`);
    });
    return form;
  };

  const ai = getCloudflareAi();
  if (ai) {
    try {
      const formRes = new Response(buildForm());
      const contentType = formRes.headers.get('content-type') || 'multipart/form-data';
      const out = await ai.run(CF_FLUX2_EDIT_MODEL, {
        multipart: {
          body: formRes.body,
          contentType,
        },
      });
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
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccId}/ai/run/${CF_FLUX2_EDIT_MODEL}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfToken}` },
      body: buildForm(),
      signal: AbortSignal.timeout(25000),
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

async function editImageWithGemini(prompt, imageParts, geminiKeys) {
  for (const geminiKey of geminiKeys.slice(0, 3)) {
    try {
      const parts = [
        ...imageParts.map((p) => ({ inlineData: { mimeType: p.mimeType, data: p.base64Data } })),
        { text: `Edit this image as instructed. Preserve everything else accurately unless asked to change it: ${prompt}` },
      ];
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseModalities: ['IMAGE'] },
          }),
          signal: AbortSignal.timeout(20000),
        }
      );
      if (res.ok) {
        const json = await res.json();
        const outParts = json?.candidates?.[0]?.content?.parts || [];
        const imgs = outParts
          .filter((p) => p?.inlineData?.data && /^image\/(png|jpeg|webp|gif)$/i.test(p.inlineData.mimeType || 'image/png'))
          .map((p) => `data:${p.inlineData.mimeType || 'image/png'};base64,${p.inlineData.data}`);
        if (imgs.length) return imgs;
      }
    } catch {}
  }
  return null;
}

function shouldSearchForImage(prompt, webSearchFlag) {
  if (webSearchFlag === 'off' || webSearchFlag === false) return false;
  if (webSearchFlag === 'on' || webSearchFlag === true || /^\/search\b/i.test(prompt)) return true;
  return /\b(202[0-9]|2030|latest|current|recent|new\s+[a-z0-9]+|real[\s-]*life|actual|look\s+like|appearance|design\s+of|logo\s+of|jersey|flag\s+of|skyline|stadium|iphone|tesla|spacex|starship|cybertruck)\b/i.test(prompt);
}

async function refineImagePromptWithGroq(userPrompt, webFacts, groqKeys, preferredModel = '') {
  if (!groqKeys.length) return userPrompt;
  const models = GROQ_PROMPT_MODELS.includes(preferredModel)
    ? [preferredModel, ...GROQ_PROMPT_MODELS.filter((m) => m !== preferredModel)]
    : GROQ_PROMPT_MODELS;

  const sysMsg =
    'You are an expert visual prompt engineer for FLUX.1 image generation. ' +
    'Convert the user request and any live web reference facts into ONE vivid, accurate visual prompt (max 420 chars). ' +
    'Describe concrete physical shapes, colors, materials, lighting, and composition. Output ONLY the prompt text, zero quotes or explanation.';
  const usrMsg = webFacts
    ? `User request: ${userPrompt}\n\nLive web reference facts:\n${webFacts}\n\nWrite the visual image prompt:`
    : `User request: ${userPrompt}\n\nWrite the visual image prompt:`;

  for (const model of models.slice(0, 2)) {
    for (const key of groqKeys.slice(0, 3)) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model,
            temperature: 0.4,
            max_tokens: 180,
            messages: [
              { role: 'system', content: sysMsg },
              { role: 'user', content: usrMsg },
            ],
          }),
          signal: AbortSignal.timeout(7000),
        });
        if (res.ok) {
          const json = await res.json().catch(() => ({}));
          const raw = String(json?.choices?.[0]?.message?.content || '')
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .trim()
            .replace(/^["']|["']$/g, '');
          if (raw && raw.length >= 12) return raw.slice(0, 480);
        }
      } catch {}
    }
  }
  return userPrompt;
}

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

    const rawTavily = req.headers.get('x-tavily-key');
    const byokTavilyKey = sanitizeHeaderToken(rawTavily);
    if ((rawTavily && !byokTavilyKey) || (byokTavilyKey && !isValidByokKeyFormat(byokTavilyKey, 'tavily'))) {
      return Response.json({ error: 'Invalid Tavily API key format.' }, { status: 400, headers: cors });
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
    if (rawBody.length > MAX_EDIT_BODY_BYTES) {
      return Response.json({ error: 'Payload too large (max 5MB for image edits).' }, { status: 413, headers: cors });
    }
    let body = {};
    try { body = JSON.parse(rawBody); } catch {
      return Response.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: cors });
    }
    const { prompt } = body || {};
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return Response.json({ error: 'A text prompt is required.' }, { status: 400, headers: cors });
    }

    const { parts: inputImages, error: imgInputErr } = parseInputImages(body?.inputImages);
    if (imgInputErr) {
      return Response.json({ error: imgInputErr }, { status: 400, headers: cors });
    }
    const isEditMode = inputImages.length > 0;
    if (!isEditMode && rawBody.length > 16 * 1024) {
      return Response.json({ error: 'Payload too large (max 16KB).' }, { status: 413, headers: cors });
    }

    const cleanPrompt = prompt.trim().replace(/^\/(?:search|edit)\s+/i, '').slice(0, 800);
    const requestedEngine = ['auto', 'cloudflare', 'gemini', 'svg'].includes(String(body?.engine || '').toLowerCase())
      ? String(body.engine).toLowerCase()
      : 'auto';
    const preferredGroqModel = typeof body?.groqModel === 'string' ? body.groqModel.trim() : '';

    // ---- IMAGE EDITING PATH (FLUX.2 Klein 4B -> Gemini 2.5 Flash Image) ----
    if (isEditMode) {
      if (requestedEngine === 'svg') {
        return Response.json({ error: 'SVG mode does not support editing pasted images. Switch Image Engine to Auto, Cloudflare, or Gemini.' }, { status: 400, headers: cors });
      }
      if (!isByokGemini && !isByokGroq && (requestedEngine === 'auto' || requestedEngine === 'cloudflare')) {
        const cfBudget = await checkProviderDailyBudget('cloudflare').catch(() => ({ allowed: true }));
        const cfEdited = cfBudget.allowed ? await editImageWithCloudflareFlux2(cleanPrompt, inputImages) : null;
        if (cfEdited) {
          return Response.json(
            { images: [cfEdited], engine: 'cloudflare-flux-2-edit', edited: true },
            { headers: cors }
          );
        }
      }
      if (requestedEngine === 'auto' || requestedEngine === 'gemini' || isByokGemini) {
        const geminiAllowed = isByokGemini || (!isByokGroq && (await checkProviderDailyBudget('gemini')).allowed);
        const geminiKeys = isByokGemini ? [byokKey] : geminiAllowed ? getGeminiKeys() : [];
        if (geminiKeys.length) {
          const gemImgs = await editImageWithGemini(cleanPrompt, inputImages, geminiKeys);
          if (gemImgs?.length) {
            return Response.json(
              { images: gemImgs, engine: 'gemini-image-edit', edited: true },
              { headers: cors }
            );
          }
        }
      }
      return Response.json(
        { error: 'Image editing models are temporarily unavailable. Please try again in a moment.' },
        { status: 503, headers: cors }
      );
    }

    const groqPromptKeys = isByokGroq ? [byokKey] : getGroqKeys();
    let finalPrompt = cleanPrompt;
    let webGrounded = false;
    let groqRefined = false;

    if (requestedEngine !== 'svg' && shouldSearchForImage(prompt, body?.webSearch)) {
      try {
        const searchRes = await searchWithTavilyPool(cleanPrompt, {
          maxResults: 3,
          searchDepth: 'basic',
          includeAnswer: true,
          byokTavilyKey,
          timeoutMs: 5500,
        });
        const snippets = [
          searchRes.answer ? `Summary: ${searchRes.answer}` : '',
          ...(searchRes.results || []).slice(0, 3).map((r) => `- ${r.title}: ${r.content.slice(0, 220)}`),
        ].filter(Boolean).join('\n').slice(0, 1200);

        if (snippets) {
          webGrounded = true;
          const canRefine = isByokGroq || (await checkProviderDailyBudget('groq')).allowed;
          if (canRefine) {
            const rewritten = await refineImagePromptWithGroq(cleanPrompt, snippets, groqPromptKeys, preferredGroqModel);
            if (rewritten && rewritten !== cleanPrompt) {
              finalPrompt = rewritten;
              groqRefined = true;
            }
          }
        }
      } catch {}
    }

    // Strictly isolate BYOK keys: never fall back to server keys when caller supplies BYOK
    if (!isByokGemini && !isByokGroq && (requestedEngine === 'auto' || requestedEngine === 'cloudflare')) {
      const cfBudget = await checkProviderDailyBudget('cloudflare').catch(() => ({ allowed: true }));
      const cfImg = cfBudget.allowed ? await generateCloudflareFluxImage(finalPrompt) : null;
      if (cfImg) {
        return Response.json(
          { images: [cfImg], engine: 'cloudflare-flux', webGrounded, refinedPrompt: groqRefined ? finalPrompt : undefined },
          { headers: cors }
        );
      }
    }

    if (requestedEngine === 'auto' || requestedEngine === 'gemini' || isByokGemini) {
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
                contents: [{ parts: [{ text: `Generate image: ${finalPrompt}` }] }],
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
            if (imgs.length) {
              return Response.json(
                { images: imgs, engine: 'gemini-image', webGrounded, refinedPrompt: groqRefined ? finalPrompt : undefined },
                { headers: cors }
              );
            }
          }
        } catch {}
      }
    }

    if (requestedEngine === 'cloudflare' || requestedEngine === 'gemini') {
      return Response.json({ error: `Requested image engine (${requestedEngine}) unavailable right now.` }, { status: 503, headers: cors });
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
          if (s !== -1 && e !== -1 && e > s) {
            raw = sanitizeSvg(raw.slice(s, e + 6));
            const bytes = new TextEncoder().encode(raw);
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            return Response.json(
              {
                images: [`data:image/svg+xml;base64,${btoa(bin)}`],
                engine: 'svg-diagram',
                webGrounded,
                refinedPrompt: groqRefined ? finalPrompt : undefined,
              },
              { headers: cors }
            );
          }
        }
      } catch {}
    }

    return Response.json({ error: 'Visual synthesis engines temporarily busy.' }, { status: 500, headers: cors });
  } catch {
    return Response.json({ error: 'Image synthesis failed.' }, { status: 500, headers: cors });
  }
}
