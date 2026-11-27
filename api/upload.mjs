import { CORS_HEADERS } from './_lib/pool.mjs';

export const config = { runtime: 'edge' };

const MAX_INLINE_BYTES = 10 * 1024 * 1024;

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
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: CORS_HEADERS });

  try {
    const form = await req.formData();
    const rawFiles = form.getAll('files');
    const singleFile = form.get('file');
    const files = (rawFiles.length ? rawFiles : singleFile ? [singleFile] : []).filter((f) => f instanceof File);

    if (!files.length) {
      return Response.json({ error: 'No file provided.' }, { status: 400, headers: CORS_HEADERS });
    }

    const attachments = [];
    for (const file of files.slice(0, 5)) {
      if (file.size > MAX_INLINE_BYTES) {
        return Response.json({ error: `File "${file.name}" exceeds 10MB limit.` }, { status: 413, headers: CORS_HEADERS });
      }
      const isText = file.type.startsWith('text/') || /\.(md|txt|json|csv|js|ts|tsx|py|html|css)$/i.test(file.name);
      if (isText && file.size > 48 * 1024) {
        return Response.json({ error: `Text file "${file.name}" exceeds 48KB safety cap.` }, { status: 413, headers: CORS_HEADERS });
      }
      const buf = await file.arrayBuffer();
      const dataUrl = `data:${file.type || 'text/plain'};base64,${arrayBufferToBase64(buf)}`;
      attachments.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        mimeType: file.type || 'text/plain',
        dataUrl,
        sizeBytes: file.size,
      });
    }

    return Response.json({ attachments, ...attachments[0] }, { headers: CORS_HEADERS });
  } catch (err) {
    return Response.json({ error: err?.message || 'Upload failed' }, { status: 500, headers: CORS_HEADERS });
  }
}
