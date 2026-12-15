import { handlePreflight, sendJson } from '../_lib/http.js';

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

  // Deliberately drifts from ContractTarget schema in api/_lib/data.js so the
  // OpenAPI response validator highlights real mismatches right out of the box.
  sendJson(
    res,
    200,
    {
      id: 'not-a-valid-uuid',
      email: 'broken-email-format',
      tier: 'platinum',
      active: 'yes',
      score: 142,
      unexpectedField: 'drift-detected',
    },
    { 'X-Demo-Mode': 'mismatch-probe' }
  );
}
