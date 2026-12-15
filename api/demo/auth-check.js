import { handlePreflight, sendJson } from '../_lib/http.js';

function maskToken(value) {
  if (!value) return '';
  if (value.length <= 6) return '***';
  return `${value.slice(0, 3)}...${value.slice(-3)} (${value.length} chars)`;
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, {
      error: 'MethodNotAllowed',
      message: `Method ${req.method} not allowed`,
      statusCode: 405,
    });
    return;
  }

  const authHeader = req.headers?.authorization || '';
  const apiKey = req.headers?.['x-api-key'] || '';

  if (typeof authHeader === 'string' && /^Bearer\s+\S+/i.test(authHeader.trim())) {
    const token = authHeader.trim().replace(/^Bearer\s+/i, '');
    sendJson(res, 200, {
      authenticated: true,
      scheme: 'Bearer',
      headerUsed: 'Authorization',
      tokenPreview: maskToken(token),
      checkedAt: new Date().toISOString(),
    });
    return;
  }

  if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
    sendJson(res, 200, {
      authenticated: true,
      scheme: 'ApiKey',
      headerUsed: 'X-API-Key',
      tokenPreview: maskToken(apiKey.trim()),
      checkedAt: new Date().toISOString(),
    });
    return;
  }

  sendJson(res, 401, {
    error: 'Unauthorized',
    message:
      'Missing credentials. Open the Auth tab and set a Bearer token (e.g. demo-token-123) or an X-API-Key header.',
    statusCode: 401,
  });
}
