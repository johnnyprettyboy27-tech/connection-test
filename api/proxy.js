import { handlePreflight, readJsonBody, sendJson } from './_lib/http.js';
import { validateProxyTarget } from './_lib/ssrf.js';

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const STRIP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'accept-encoding',
  'origin',
  'referer',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-speclab-proxy',
]);
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 12000;

async function readStreamWithLimit(response, maxBytes) {
  if (!response.body) return { text: '', truncated: false, byteLength: 0 };
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    if (total + value.byteLength > maxBytes) {
      const remaining = maxBytes - total;
      if (remaining > 0) chunks.push(value.subarray(0, remaining));
      total = maxBytes;
      truncated = true;
      await reader.cancel();
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder('utf-8', { fatal: false }).decode(combined);
  return { text, truncated, byteLength: total };
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, {
      error: 'MethodNotAllowed',
      message: 'Use POST /api/proxy with JSON body { url, method, headers, body }.',
      statusCode: 405,
    });
    return;
  }

  if (req.headers?.['x-speclab-proxy']) {
    sendJson(res, 400, {
      error: 'LoopDetected',
      message: 'Recursive proxy calls are blocked.',
      statusCode: 400,
    });
    return;
  }

  let parsed;
  try {
    parsed = await readJsonBody(req, 1024 * 1024);
  } catch {
    sendJson(res, 413, {
      error: 'PayloadTooLarge',
      message: 'Proxy request payload exceeds 1 MB.',
      statusCode: 413,
    });
    return;
  }

  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') {
    sendJson(res, 400, {
      error: 'BadRequest',
      message: 'Expected JSON body with { url, method?, headers?, body? }.',
      statusCode: 400,
    });
    return;
  }

  const { url: targetUrl, method: rawMethod = 'GET', headers: rawHeaders = {}, body } = parsed.value;
  const method = String(rawMethod).toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    sendJson(res, 400, {
      error: 'BadRequest',
      message: `HTTP method "${method}" is not supported by proxy.`,
      statusCode: 400,
    });
    return;
  }

  if (typeof targetUrl !== 'string' || !targetUrl.trim()) {
    sendJson(res, 400, {
      error: 'BadRequest',
      message: 'Missing required "url" field.',
      statusCode: 400,
    });
    return;
  }

  const safeHeaders = {};
  if (rawHeaders && typeof rawHeaders === 'object') {
    for (const [k, v] of Object.entries(rawHeaders)) {
      const lower = k.toLowerCase();
      if (!STRIP_REQUEST_HEADERS.has(lower) && typeof v === 'string') {
        safeHeaders[k] = v;
      }
    }
  }
  safeHeaders['x-speclab-proxy'] = '1';

  const hasBody = method !== 'GET' && method !== 'HEAD' && body !== undefined && body !== null && body !== '';
  const bodyPayload = hasBody
    ? typeof body === 'string'
      ? body
      : JSON.stringify(body)
    : undefined;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const startedAt = Date.now();

  try {
    let currentUrl = targetUrl.trim();
    let currentMethod = method;
    let currentBody = bodyPayload;
    let response = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const check = await validateProxyTarget(currentUrl);
      if (!check.ok) {
        sendJson(res, 403, {
          error: 'BlockedTarget',
          message: check.error,
          statusCode: 403,
        });
        return;
      }

      response = await fetch(check.url.toString(), {
        method: currentMethod,
        headers: safeHeaders,
        body: currentMethod !== 'GET' && currentMethod !== 'HEAD' ? currentBody : undefined,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) break;
        currentUrl = new URL(location, check.url).toString();
        if (response.status === 303 || ((response.status === 301 || response.status === 302) && currentMethod === 'POST')) {
          currentMethod = 'GET';
          currentBody = undefined;
        }
        continue;
      }
      break;
    }

    const durationMs = Date.now() - startedAt;
    const responseHeaders = {};
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });

    const { text, truncated, byteLength } = await readStreamWithLimit(response, MAX_RESPONSE_BYTES);

    sendJson(res, 200, {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      finalUrl: currentUrl,
      durationMs,
      sizeBytes: byteLength,
      truncated,
      headers: responseHeaders,
      body: text,
    });
  } catch (err) {
    const isAbort = err && err.name === 'AbortError';
    sendJson(res, isAbort ? 504 : 502, {
      error: isAbort ? 'GatewayTimeout' : 'ProxyError',
      message: isAbort
        ? `Upstream request timed out after ${TIMEOUT_MS}ms.`
        : `Failed to reach upstream server: ${err?.message || 'Unknown error'}`,
      statusCode: isAbort ? 504 : 502,
    });
  } finally {
    clearTimeout(timer);
  }
}
