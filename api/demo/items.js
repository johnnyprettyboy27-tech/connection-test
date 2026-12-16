import { DEMO_ITEMS } from '../_lib/data.js';
import { getQuery, handlePreflight, randomId, readJsonBody, sendJson } from '../_lib/http.js';

const VALID_CATEGORIES = new Set(['finance', 'security', 'logistics', 'messaging', 'analytics']);
const VALID_STATUSES = new Set(['active', 'degraded', 'deprecated']);
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  if (req.method === 'GET') {
    const query = getQuery(req);
    const q = (query.q || '').trim().toLowerCase();
    const category = (query.category || '').trim().toLowerCase();
    const status = (query.status || '').trim().toLowerCase();
    const limitRaw = query.limit ? Number(query.limit) : 10;
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(1, Math.floor(limitRaw)), 50) : 10;

    let results = DEMO_ITEMS.slice();
    if (q) {
      results = results.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q)) ||
          item.category.toLowerCase().includes(q)
      );
    }
    if (category) {
      results = results.filter((item) => item.category === category);
    }
    if (status) {
      results = results.filter((item) => item.status === status);
    }

    const sliced = results.slice(0, limit);
    sendJson(
      res,
      200,
      {
        items: sliced,
        total: DEMO_ITEMS.length,
        filtered: results.length,
        appliedFilters: {
          q: q || null,
          category: category || null,
          status: status || null,
          limit,
        },
      },
      { 'X-Demo-Mode': 'live' }
    );
    return;
  }

  if (req.method === 'POST') {
    const parsed = await readJsonBody(req);
    if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) {
      sendJson(res, 400, {
        error: 'BadRequest',
        message: parsed.ok ? 'Expected a JSON object body.' : parsed.error,
        statusCode: 400,
      });
      return;
    }

    const body = parsed.value;
    const details = [];
    if (typeof body.name !== 'string' || body.name.trim().length < 2) {
      details.push('name must be a string with at least 2 characters');
    }
    if (!VALID_CATEGORIES.has(body.category)) {
      details.push(`category must be one of: ${Array.from(VALID_CATEGORIES).join(', ')}`);
    }
    if (body.status !== undefined && !VALID_STATUSES.has(body.status)) {
      details.push(`status must be one of: ${Array.from(VALID_STATUSES).join(', ')}`);
    }
    if (typeof body.version !== 'string' || !SEMVER_RE.test(body.version)) {
      details.push('version must follow semver format (e.g. 1.0.0)');
    }
    if (typeof body.ownerEmail !== 'string' || !EMAIL_RE.test(body.ownerEmail)) {
      details.push('ownerEmail must be a valid email address');
    }
    if (typeof body.endpointUrl !== 'string') {
      details.push('endpointUrl must be a valid URI');
    } else {
      try {
        new URL(body.endpointUrl);
      } catch {
        details.push('endpointUrl must be a valid URI');
      }
    }

    if (details.length > 0) {
      sendJson(res, 400, {
        error: 'ValidationError',
        message: 'Request body failed validation against CreateServiceInput.',
        statusCode: 400,
        details,
      });
      return;
    }

    const created = {
      id: randomId('itm'),
      name: body.name.trim(),
      category: body.category,
      status: body.status || 'active',
      version: body.version,
      ownerEmail: body.ownerEmail,
      endpointUrl: body.endpointUrl,
      latencyMs: 37,
      tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t)) : [],
      updatedAt: new Date().toISOString(),
    };

    sendJson(
      res,
      201,
      {
        item: created,
        persisted: false,
        note: 'Stateless serverless demo: payload validated and echoed without database persistence.',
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
