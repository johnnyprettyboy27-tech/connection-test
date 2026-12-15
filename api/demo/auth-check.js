import { handlePreflight, sendJson } from '../_lib/http.js';
import { getOAuthConfig, timingSafeEqualStr, verifyJwt } from '../_lib/oauth.js';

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

  const config = getOAuthConfig(req);
  const challengeHeader = `Bearer realm="SpecProbe", resource_metadata="${config.issuer}/.well-known/oauth-protected-resource"`;
  const authHeader = req.headers?.authorization || '';
  const apiKey = req.headers?.['x-api-key'] || '';

  // 1. OAuth 2.1 Bearer JWT verification
  if (typeof authHeader === 'string' && /^Bearer\s+\S+/i.test(authHeader.trim())) {
    const token = authHeader.trim().replace(/^Bearer\s+/i, '');
    if (!config.signingSecret) {
      sendJson(res, 503, {
        error: 'ServerMisconfigured',
        message: 'OAUTH_SIGNING_SECRET is not set in environment variables.',
        statusCode: 503,
      });
      return;
    }
    const verified = verifyJwt(token, config.signingSecret, {
      expectedType: 'access',
      expectedIssuer: config.issuer,
    });
    if (!verified.valid) {
      sendJson(
        res,
        401,
        {
          error: 'Unauthorized',
          message: `Invalid Bearer token: ${verified.error}`,
          statusCode: 401,
        },
        { 'WWW-Authenticate': `${challengeHeader}, error="invalid_token"` }
      );
      return;
    }
    const p = verified.payload;
    sendJson(res, 200, {
      authenticated: true,
      scheme: 'OAuth2.1-Bearer-JWT',
      headerUsed: 'Authorization',
      tokenPreview: maskToken(token),
      subject: p.sub,
      clientId: p.client_id,
      scope: p.scope,
      expiresAt: new Date(p.exp * 1000).toISOString(),
      checkedAt: new Date().toISOString(),
    });
    return;
  }

  // 2. Environment-backed X-API-Key verification
  if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
    if (!config.apiKey) {
      sendJson(res, 503, {
        error: 'ServerMisconfigured',
        message: 'API_KEY is not set in environment variables.',
        statusCode: 503,
      });
      return;
    }
    if (!timingSafeEqualStr(apiKey.trim(), config.apiKey)) {
      sendJson(
        res,
        401,
        {
          error: 'Unauthorized',
          message: 'Invalid X-API-Key value.',
          statusCode: 401,
        },
        { 'WWW-Authenticate': challengeHeader }
      );
      return;
    }
    sendJson(res, 200, {
      authenticated: true,
      scheme: 'ApiKey',
      headerUsed: 'X-API-Key',
      tokenPreview: maskToken(apiKey.trim()),
      checkedAt: new Date().toISOString(),
    });
    return;
  }

  sendJson(
    res,
    401,
    {
      error: 'Unauthorized',
      message:
        'Missing credentials. Use the Auth tab -> OAuth 2.1 (PKCE S256 or Client Credentials) to obtain a signed Bearer JWT, or pass the configured X-API-Key.',
      statusCode: 401,
    },
    { 'WWW-Authenticate': challengeHeader }
  );
}
