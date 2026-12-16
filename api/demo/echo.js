import { getPathname, getQuery, handlePreflight, readRawBody, sendJson } from '../_lib/http.js';

const REDACTED_HEADERS = new Set(['cookie', 'proxy-authorization']);

function safeHeaders(rawHeaders = {}) {
  const out = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    const lower = key.toLowerCase();
    if (REDACTED_HEADERS.has(lower)) {
      out[lower] = '[redacted]';
    } else if (lower === 'authorization') {
      const str = Array.isArray(value) ? value[0] : String(value ?? '');
      const scheme = str.split(' ')[0] || 'Unknown';
      out[lower] = `${scheme} [present, ${str.length} chars]`;
    } else {
      out[lower] = Array.isArray(value) ? value.join(', ') : String(value ?? '');
    }
  }
  return out;
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  const query = getQuery(req);
  const statusParam = query.status ? Number(query.status) : 200;
  const simulatedStatus =
    Number.isInteger(statusParam) && statusParam >= 200 && statusParam <= 599 ? statusParam : 200;
  const delayParam = query.delay ? Number(query.delay) : 0;
  const delayMs = Number.isFinite(delayParam) ? Math.min(Math.max(0, Math.floor(delayParam)), 3000) : 0;

  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      const raw = await readRawBody(req, 512 * 1024);
      if (raw.trim()) {
        try {
          body = JSON.parse(raw);
        } catch {
          body = raw;
        }
      }
    } catch {
      sendJson(res, 413, {
        error: 'PayloadTooLarge',
        message: 'Echo payload exceeds 512 KB limit.',
        statusCode: 413,
      });
      return;
    }
  }

  sendJson(
    res,
    simulatedStatus,
    {
      method: req.method,
      path: getPathname(req),
      query,
      headers: safeHeaders(req.headers),
      body,
      simulatedStatus,
      delayMs,
      timestamp: new Date().toISOString(),
    },
    { 'X-Demo-Mode': 'echo' }
  );
}
