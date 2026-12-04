import { checkRateLimit, getClientIp, getCorsHeaders, isOriginAllowed } from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

const MAX_INLINE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_UPLOAD_BYTES = 12 * 1024 * 1024;
const ALLOWED_RASTER_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_TEXT_EXT_RE = /\.(md|txt|json|csv|js|ts|tsx|py|html|css)$/i;

function sanitizeFileName(name) {
  return String(name || 'file').replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'file';
}

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const CHUNK_SIZE = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.byteLength));
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

export default async function handler(req) {
  const cors = getCorsHeaders(req);
  if (!isOriginAllowed(req)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });

  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`upload:${ip}`, 'guest');
    if (!limit.allowed) {
      return Response.json({ error: `Upload cooldown active. Retry in ${limit.reset}s.` }, { status: 429, headers: cors });
    }

    const declaredLen = Number(req.headers.get('content-length') || 0);
    if (declaredLen > MAX_TOTAL_UPLOAD_BYTES) {
      return Response.json({ error: 'Upload payload exceeds 12MB safety cap.' }, { status: 413, headers: cors });
    }

    const form = await req.formData();
    const rawFiles = form.getAll('files');
    const singleFile = form.get('file');
    const files = (rawFiles.length ? rawFiles : singleFile ? [singleFile] : []).filter((f) => f instanceof File);

    if (!files.length) {
      return Response.json({ error: 'No file provided.' }, { status: 400, headers: cors });
    }

    const attachments = [];
    let totalBytes = 0;
    for (const file of files.slice(0, 5)) {
      const safeName = sanitizeFileName(file.name);
      const rawType = (file.type || '').toLowerCase();
      const isAllowedRaster = ALLOWED_RASTER_IMAGE_MIMES.has(rawType);
      const isAllowedText = (rawType.startsWith('text/') && rawType !== 'text/html') || ALLOWED_TEXT_EXT_RE.test(safeName);

      if (!isAllowedRaster && !isAllowedText) {
        return Response.json({ error: `Unsupported or unsafe file type for "${safeName}".` }, { status: 415, headers: cors });
      }
      if (file.size > MAX_INLINE_BYTES) {
        return Response.json({ error: `File "${safeName}" exceeds 5MB limit.` }, { status: 413, headers: cors });
      }
      if (isAllowedText && !isAllowedRaster && file.size > 48 * 1024) {
        return Response.json({ error: `Text file "${safeName}" exceeds 48KB safety cap.` }, { status: 413, headers: cors });
      }
      totalBytes += file.size;
      if (totalBytes > MAX_TOTAL_UPLOAD_BYTES) {
        return Response.json({ error: 'Combined files exceed 12MB limit.' }, { status: 413, headers: cors });
      }

      const safeMime = isAllowedRaster ? rawType : 'text/plain';
      const buf = await file.arrayBuffer();
      const dataUrl = `data:${safeMime};base64,${arrayBufferToBase64(buf)}`;
      attachments.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: safeName,
        mimeType: safeMime,
        dataUrl,
        sizeBytes: file.size,
      });
    }

    return Response.json({ attachments, ...attachments[0] }, { headers: cors });
  } catch (err) {
    return Response.json({ error: err?.message || 'Upload failed' }, { status: 500, headers: cors });
  }
}
