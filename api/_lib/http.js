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

export function getOrigin(req) {
  const protoHeader = req.headers?.['x-forwarded-proto'];
  const hostHeader = req.headers?.['x-forwarded-host'] || req.headers?.host || '';
  const host = typeof hostHeader === 'string' ? hostHeader.split(',')[0].trim() : '';
  if (!host) return '';
  let proto;
  if (typeof protoHeader === 'string' && protoHeader.trim()) {
    proto = protoHeader.split(',')[0].trim();
  } else if (req.socket?.encrypted) {
    proto = 'https';
  } else if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)) {
    proto = 'http';
  } else {
    proto = 'https';
  }
  const safeProto = proto === 'http' || proto === 'https' ? proto : 'https';
  return `${safeProto}://${host}`;
}

export function parseCookies(req) {
  const raw = req.headers?.cookie;
  const out = {};
  if (typeof raw !== 'string' || !raw) return out;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-API-Key, X-Request-ID'
  );
  res.setHeader('Access-Control-Expose-Headers', 'X-Request-ID, X-Demo-Mode, WWW-Authenticate');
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

export function sendHtml(res, status, html, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [key, value] of Object.entries(extraHeaders)) {
    res.setHeader(key, value);
  }
  res.end(html);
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

export async function readFormOrJsonBody(req, maxBytes = 256 * 1024) {
  // Vercel parses application/x-www-form-urlencoded into req.body object automatically
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return { ok: true, value: req.body };
  }
  const contentType = String(req.headers?.['content-type'] || '').toLowerCase();
  const raw = await readRawBody(req, maxBytes);
  if (!raw.trim()) return { ok: true, value: {} };

  if (contentType.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(raw);
    const out = {};
    for (const [k, v] of params.entries()) out[k] = v;
    return { ok: true, value: out };
  }

  if (contentType.includes('application/json') || raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? { ok: true, value: parsed }
        : { ok: false, error: 'Expected JSON object body.' };
    } catch {
      return { ok: false, error: 'Invalid JSON payload.' };
    }
  }

  // Fallback: attempt form-urlencoded parsing
  const params = new URLSearchParams(raw);
  const out = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return { ok: true, value: out };
}

export function randomId(prefix = 'req') {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}
