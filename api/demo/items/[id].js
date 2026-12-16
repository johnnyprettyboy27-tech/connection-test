import { DEMO_ITEMS } from '../../_lib/data.js';
import { getPathname, getQuery, handlePreflight, readJsonBody, sendJson } from '../../_lib/http.js';

function resolveId(req) {
  const query = getQuery(req);
  if (query.id) return query.id;
  const parts = getPathname(req).split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  const id = resolveId(req);
  const existing = DEMO_ITEMS.find((entry) => entry.id === id);

  if (!existing) {
    sendJson(res, 404, {
      error: 'NotFound',
      message: `No service found with id "${id}". Try one of: ${DEMO_ITEMS.map((i) => i.id).join(', ')}`,
      statusCode: 404,
    });
    return;
  }

  if (req.method === 'GET') {
    sendJson(res, 200, existing, { 'X-Demo-Mode': 'live' });
    return;
  }

  if (req.method === 'PUT') {
    const parsed = await readJsonBody(req);
    if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) {
      sendJson(res, 400, {
        error: 'BadRequest',
        message: parsed.ok ? 'Expected a JSON object body.' : parsed.error,
        statusCode: 400,
      });
      return;
    }

    const patch = parsed.value;
    const updated = {
      ...existing,
      ...(typeof patch.name === 'string' ? { name: patch.name.trim() } : {}),
      ...(typeof patch.status === 'string' ? { status: patch.status } : {}),
      ...(typeof patch.version === 'string' ? { version: patch.version } : {}),
      ...(Array.isArray(patch.tags) ? { tags: patch.tags.map((t) => String(t)) } : {}),
      updatedAt: new Date().toISOString(),
    };

    sendJson(
      res,
      200,
      {
        item: updated,
        persisted: false,
        note: 'Stateless serverless demo: update merged and echoed without modifying catalog state.',
      },
      { 'X-Demo-Mode': 'stateless-echo' }
    );
    return;
  }

  if (req.method === 'DELETE') {
    sendJson(
      res,
      200,
      {
        deleted: true,
        id: existing.id,
        persisted: false,
        timestamp: new Date().toISOString(),
      },
      { 'X-Demo-Mode': 'stateless-echo' }
    );
    return;
  }

  sendJson(res, 405, {
    error: 'MethodNotAllowed',
    message: `Method ${req.method} not allowed`,
    statusCode: 405,
  });
}
