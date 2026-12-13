import {
  setRuntimeEnv,
  getCorsHeaders,
  isOriginAllowed,
  verifySupabaseUser,
  getClientIp,
  checkDurableRateLimit,
  sanitizeHeaderToken,
  sanitizeByokProvider,
  isValidByokKeyFormat,
  transcribeAudioWithGroqPool,
} from './_lib/pool.mjs';

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MIN_AUDIO_BYTES = 64;

/**
 * Verifies container/stream magic bytes rather than trusting the client MIME string.
 */
function detectAudioFormat(bytes) {
  if (!bytes || bytes.byteLength < 12) return null;

  // WebM / Matroska (EBML header: 1A 45 DF A3)
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { ext: 'webm', mime: 'audio/webm' };
  }
  // Ogg container ("OggS")
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return { ext: 'ogg', mime: 'audio/ogg' };
  }
  // WAV ("RIFF....WAVE")
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45
  ) {
    return { ext: 'wav', mime: 'audio/wav' };
  }
  // MP4 / M4A ("....ftyp")
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return { ext: 'm4a', mime: 'audio/mp4' };
  }
  // FLAC ("fLaC")
  if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
    return { ext: 'flac', mime: 'audio/flac' };
  }
  // MP3 ("ID3" tag or MPEG frame sync 0xFF 0xE0+)
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  ) {
    return { ext: 'mp3', mime: 'audio/mpeg' };
  }

  return null;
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
    const authHeader = req.headers.get('authorization');
    const user = await verifySupabaseUser(authHeader, req);
    const tier = user ? 'authenticated' : 'guest';
    const clientId = user ? `stt:user:${user.id}` : `stt:ip:${getClientIp(req)}`;

    const rl = await checkDurableRateLimit(clientId, tier);
    if (!rl.allowed) {
      return Response.json(
        { error: 'Too many voice requests. Please pause briefly.' },
        { status: 429, headers: { ...cors, 'Retry-After': String(rl.reset || 2) } }
      );
    }

    const rawByok = sanitizeHeaderToken(req.headers.get('x-byok-key'));
    const rawProvider = sanitizeByokProvider(req.headers.get('x-byok-provider'));
    if (rawByok) {
      const targetProvider = req.headers.has('x-byok-provider') ? rawProvider : 'groq';
      if (targetProvider !== 'groq' || !isValidByokKeyFormat(rawByok, 'groq')) {
        return Response.json(
          { error: 'Invalid Groq API key format for speech-to-text.' },
          { status: 400, headers: cors }
        );
      }
    }

    const contentLength = Number(req.headers.get('content-length') || 0);
    if (contentLength > MAX_AUDIO_BYTES) {
      return Response.json({ error: 'Audio clip exceeds the 8 MB limit.' }, { status: 413, headers: cors });
    }

    let formData;
    try {
      formData = await req.formData();
    } catch {
      return Response.json({ error: 'Expected multipart/form-data with audio file.' }, { status: 400, headers: cors });
    }

    const file = formData.get('audio') || formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return Response.json({ error: 'Missing audio recording.' }, { status: 400, headers: cors });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength < MIN_AUDIO_BYTES) {
      return Response.json({ error: 'Recording is empty or too short.' }, { status: 400, headers: cors });
    }
    if (bytes.byteLength > MAX_AUDIO_BYTES) {
      return Response.json({ error: 'Audio clip exceeds the 8 MB limit.' }, { status: 413, headers: cors });
    }

    const detected = detectAudioFormat(bytes);
    if (!detected) {
      return Response.json(
        { error: 'Unsupported or corrupted audio format.' },
        { status: 415, headers: cors }
      );
    }

    const rawLang = formData.get('language');
    const language = typeof rawLang === 'string' && /^[a-z]{2}(-[A-Z]{2})?$/i.test(rawLang.trim())
      ? rawLang.trim()
      : undefined;

    const cleanBlob = new Blob([bytes], { type: detected.mime });
    const result = await transcribeAudioWithGroqPool(cleanBlob, `voice.${detected.ext}`, {
      byokApiKey: rawByok || undefined,
      language,
    });

    return Response.json(
      {
        ok: true,
        text: result.text,
        model: result.model,
      },
      { status: 200, headers: cors }
    );
  } catch (err) {
    const status = Number(err?.status) || 502;
    const message = status >= 500
      ? 'Speech-to-text service is temporarily unavailable.'
      : (err?.message || 'Could not transcribe audio.');
    return Response.json({ error: message }, { status, headers: cors });
  }
}
