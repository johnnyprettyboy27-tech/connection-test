import { buildOpenApiSpec } from './_lib/data.js';
import { handlePreflight, sendJson } from './_lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, {
      error: 'MethodNotAllowed',
      message: `Method ${req.method} not allowed`,
      statusCode: 405,
    });
    return;
  }

  const proto = req.headers?.['x-forwarded-proto'] || 'https';
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host || '';
  const origin = host ? `${proto}://${host}` : '';
  sendJson(res, 200, buildOpenApiSpec(origin), { 'X-Demo-Mode': 'live' });
}
