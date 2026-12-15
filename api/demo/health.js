import { handlePreflight, sendJson } from '../_lib/http.js';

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

  sendJson(
    res,
    200,
    {
      status: 'ok',
      service: 'SpecProbe Demo API',
      openapiVersion: '3.1.0',
      timestamp: new Date().toISOString(),
      region: process.env.VERCEL_REGION || 'local',
      nodeVersion: process.version,
      endpoints: 6,
    },
    { 'X-Demo-Mode': 'live' }
  );
}
