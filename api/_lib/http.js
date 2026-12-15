// Shared HTTP utilities for Vercel serverless functions and Vite dev middleware.

export function getQuery(req) {
  const host = req.headers?.host || 'localhost';
  const url = new URL(req.url || '/', `http://${host}`);
  const out = {};
  for (const [k, v] of url.searchParams.entries()) {
    out[k] = v;
  }
  if (req.query && typeof req.query === 'object') {
    for (const [k, v] of Object.entries(req.query)) {
      if (v !== undefined) {
        out[k] = Array.isArray(v) ? v[0] : String(v);
      }
    }
  }
  return out;
}

export function getPathname(req) {
  const host = req.headers?.host || 'localhost';
  const url = new URL(req.url || '/', `http://${host}`);
  return url.pathname;
}

export function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-API-Key, X-Request-ID'
  );
  res.setHeader('Access-Control-Expose-Headers', 'X-Request-ID, X-Demo-Mode');
}

export function sendJson(res, status, data, extraHeaders = {}) {
  setCorsHeaders(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  res.end(JSON.stringify(data, null, 2));
}

export function handlePreflight(req, res) {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export async function readRawBody(req, maxBytes = 1024 * 1024) {
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
      throw new Error('Request body exceeds limit');
    }
    return req.body;
  }
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > maxBytes) {
      throw new Error('Request body exceeds limit');
    }
    return req.body.toString('utf8');
  }
  if (req.body && typeof req.body === 'object') {
    const str = JSON.stringify(req.body);
    if (Buffer.byteLength(str, 'utf8') > maxBytes) {
      throw new Error('Request body exceeds limit');
    }
    return str;
  }

  return await new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Request body exceeds limit'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const raw = await readRawBody(req, maxBytes);
  if (!raw.trim()) return { ok: true, value: null, raw: '' };
  try {
    return { ok: true, value: JSON.parse(raw), raw };
  } catch {
    return { ok: false, error: 'Invalid JSON payload', raw };
  }
}

export function randomId(prefix = 'req') {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}
