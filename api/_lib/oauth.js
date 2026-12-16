import crypto from 'node:crypto';
import { getOrigin } from './http.js';

// Bounded in-process caches for warm serverless instances.
// For strict cross-instance single-use replay/revocation tracking, back with Redis or Supabase.
const MAX_TRACKED_JTIS = 5000;
const consumedAuthCodes = new Set();
const revokedTokenJtis = new Set();

function trackJti(set, jti) {
  if (!jti) return;
  if (set.size >= MAX_TRACKED_JTIS) {
    const first = set.values().next().value;
    set.delete(first);
  }
  set.add(jti);
}

export function markCodeConsumed(jti) {
  trackJti(consumedAuthCodes, jti);
}

export function isCodeConsumed(jti) {
  return Boolean(jti && consumedAuthCodes.has(jti));
}

export function markTokenRevoked(jti) {
  trackJti(revokedTokenJtis, jti);
}

export function isTokenRevoked(jti) {
  return Boolean(jti && revokedTokenJtis.has(jti));
}

export const SUPPORTED_SCOPES = ['read', 'write', 'demo:admin'];
export const ACCESS_TOKEN_TTL_SEC = 3600;
export const REFRESH_TOKEN_TTL_SEC = 86400;
export const AUTH_CODE_TTL_SEC = 180;

export function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(str) {
  let padded = String(str).replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4) padded += '=';
  return Buffer.from(padded, 'base64');
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function getOAuthConfig(req) {
  const signingSecret = (process.env.OAUTH_SIGNING_SECRET || '').trim();
  const clientId = (process.env.OAUTH_CLIENT_ID || '').trim();
  const clientSecret = (process.env.OAUTH_CLIENT_SECRET || '').trim();
  const publicClientIds = (process.env.OAUTH_PUBLIC_CLIENT_IDS || 'speclab-spa')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const redirectUris = (process.env.OAUTH_REDIRECT_URIS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const demoPasscode = (process.env.OAUTH_DEMO_PASSCODE || '').trim();
  const apiKey = (process.env.API_KEY || '').trim();
  const issuer = (process.env.OAUTH_ISSUER || getOrigin(req) || 'https://localhost').replace(/\/+$/, '');

  return {
    signingSecret,
    clientId,
    clientSecret,
    publicClientIds,
    redirectUris,
    demoPasscode,
    apiKey,
    issuer,
    scopes: SUPPORTED_SCOPES,
  };
}

export function isKnownClient(config, clientId) {
  if (!clientId) return false;
  if (config.clientId && timingSafeEqualStr(clientId, config.clientId)) return true;
  return config.publicClientIds.some((id) => timingSafeEqualStr(clientId, id));
}

export function isPublicClient(config, clientId) {
  return Boolean(clientId && config.publicClientIds.some((id) => timingSafeEqualStr(clientId, id)));
}

export function isConfidentialClient(config, clientId) {
  return Boolean(config.clientId && clientId && timingSafeEqualStr(clientId, config.clientId));
}

export function isAllowedRedirectUri(config, uri) {
  if (!uri || typeof uri !== 'string') return false;
  // Strictly disallow fragments per OAuth 2.1
  if (uri.includes('#')) return false;
  return config.redirectUris.some((allowed) => allowed === uri);
}

export function signJwt(payload, secret) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());
  return `${data}.${sig}`;
}

export function verifyJwt(token, secret, options = {}) {
  if (!token || typeof token !== 'string' || !secret) {
    return { valid: false, error: 'Missing token or signing secret.' };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, error: 'Malformed JWT structure.' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
  } catch {
    return { valid: false, error: 'JWT could not be decoded.' };
  }

  if (header?.alg !== 'HS256') {
    return { valid: false, error: 'Unsupported JWT signing algorithm.' };
  }

  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(`${headerB64}.${payloadB64}`).digest()
  );
  if (!timingSafeEqualStr(sigB64, expectedSig)) {
    return { valid: false, error: 'Invalid JWT signature.' };
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= now) {
    return { valid: false, error: 'Token has expired.' };
  }

  if (options.expectedType && payload.typ !== options.expectedType) {
    return { valid: false, error: `Expected token type "${options.expectedType}".` };
  }

  if (options.expectedIssuer && payload.iss !== options.expectedIssuer) {
    return { valid: false, error: 'Token issuer mismatch.' };
  }

  if (isTokenRevoked(payload.jti)) {
    return { valid: false, error: 'Token has been revoked.' };
  }

  return { valid: true, payload };
}

export function verifyPkceS256(verifier, challenge) {
  if (typeof verifier !== 'string' || typeof challenge !== 'string') return false;
  // RFC 7636 verifier length & charset rules
  if (verifier.length < 43 || verifier.length > 128) return false;
  if (!/^[A-Za-z0-9._~-]+$/.test(verifier)) return false;
  const computed = base64UrlEncode(crypto.createHash('sha256').update(verifier, 'ascii').digest());
  return timingSafeEqualStr(computed, challenge);
}

export function parseBasicClientAuth(req) {
  const header = req.headers?.authorization || '';
  if (typeof header !== 'string' || !/^Basic\s+/i.test(header.trim())) {
    return null;
  }
  const encoded = header.trim().replace(/^Basic\s+/i, '');
  let decoded;
  try {
    decoded = Buffer.from(encoded, 'base64').toString('utf8');
  } catch {
    return null;
  }
  const idx = decoded.indexOf(':');
  if (idx === -1) return null;
  const safeDecode = (s) => {
    try {
      return decodeURIComponent(s.replace(/\+/g, '%20'));
    } catch {
      return s;
    }
  };
  return {
    clientId: safeDecode(decoded.slice(0, idx)),
    clientSecret: safeDecode(decoded.slice(idx + 1)),
  };
}

export function normalizeScopes(rawScope) {
  if (!rawScope || typeof rawScope !== 'string') return 'read';
  const requested = rawScope
    .trim()
    .split(/\s+/)
    .filter((s) => SUPPORTED_SCOPES.includes(s));
  return requested.length > 0 ? Array.from(new Set(requested)).join(' ') : 'read';
}

export function issueTokenPair({ config, sub, clientId, scope, includeRefresh = true }) {
  const now = Math.floor(Date.now() / 1000);
  const accessJti = crypto.randomUUID();
  const accessToken = signJwt(
    {
      iss: config.issuer,
      aud: config.issuer,
      sub,
      client_id: clientId,
      scope,
      typ: 'access',
      jti: accessJti,
      iat: now,
      exp: now + ACCESS_TOKEN_TTL_SEC,
    },
    config.signingSecret
  );

  const response = {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SEC,
    scope,
  };

  if (includeRefresh) {
    const refreshJti = crypto.randomUUID();
    response.refresh_token = signJwt(
      {
        iss: config.issuer,
        aud: config.issuer,
        sub,
        client_id: clientId,
        scope,
        typ: 'refresh',
        jti: refreshJti,
        iat: now,
        exp: now + REFRESH_TOKEN_TTL_SEC,
      },
      config.signingSecret
    );
  }

  return response;
}

export function buildAuthorizationServerMetadata(issuer) {
  return {
    issuer,
    authorization_endpoint: `${issuer}/api/oauth/authorize`,
    token_endpoint: `${issuer}/api/oauth/token`,
    revocation_endpoint: `${issuer}/api/oauth/revoke`,
    introspection_endpoint: `${issuer}/api/oauth/introspect`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'client_credentials', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'none'],
    scopes_supported: SUPPORTED_SCOPES,
    revocation_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'none'],
    introspection_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
    service_documentation: `${issuer}/api/openapi.json`,
  };
}

export function buildProtectedResourceMetadata(issuer) {
  return {
    resource: issuer,
    authorization_servers: [issuer],
    scopes_supported: SUPPORTED_SCOPES,
    bearer_methods_supported: ['header'],
    resource_documentation: `${issuer}/api/openapi.json`,
  };
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderConsentPage({
  title,
  clientId,
  redirectUri,
  scope,
  state,
  codeChallenge,
  codeChallengeMethod,
  csrfToken,
  error,
}) {
  const scopes = scope.split(/\s+/).filter(Boolean);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #f8fafc;
      color: #0f172a;
    }
    .card {
      width: min(440px, 100%);
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 26px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
    }
    .badge {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.03em;
      background: #eff6ff;
      color: #1d4ed8;
      border: 1px solid #bfdbfe;
      margin-bottom: 12px;
    }
    h1 { margin: 0 0 6px; font-size: 20px; letter-spacing: -0.02em; }
    p.sub { margin: 0 0 18px; font-size: 13px; color: #475569; line-height: 1.5; }
    .meta {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 16px;
      font-size: 12.5px;
    }
    .meta-row { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 6px; }
    .meta-row:last-child { margin-bottom: 0; }
    .meta-key { color: #64748b; }
    .meta-val { font-family: ui-monospace, Menlo, monospace; font-weight: 600; word-break: break-all; text-align: right; }
    .scopes { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
    .scope-chip {
      padding: 2px 8px;
      border-radius: 6px;
      background: #ecfdf5;
      color: #047857;
      border: 1px solid #a7f3d0;
      font-family: ui-monospace, Menlo, monospace;
      font-size: 11.5px;
      font-weight: 600;
    }
    label { display: block; font-size: 12.5px; font-weight: 600; margin-bottom: 5px; color: #334155; }
    input[type="text"], input[type="password"] {
      width: 100%;
      padding: 9px 11px;
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      font-size: 13.5px;
      margin-bottom: 14px;
      outline: none;
    }
    input:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14); }
    .error {
      background: #fff1f2;
      color: #be123c;
      border: 1px solid #fecdd3;
      border-radius: 8px;
      padding: 9px 12px;
      font-size: 12.5px;
      margin-bottom: 14px;
    }
    .actions { display: flex; gap: 10px; margin-top: 6px; }
    button {
      flex: 1;
      height: 38px;
      border-radius: 8px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
    }
    button.primary {
      background: #2563eb;
      border-color: #2563eb;
      color: #ffffff;
    }
    button.primary:hover { background: #1d4ed8; }
    .foot { margin-top: 14px; font-size: 11.5px; color: #64748b; text-align: center; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">OAuth 2.1 · PKCE S256</span>
    <h1>Authorize ${escapeHtml(clientId)}</h1>
    <p class="sub">Sign in with your configured <code>OAUTH_DEMO_PASSCODE</code> to issue an authorization code bound to your PKCE challenge.</p>
    ${error ? `<div class="error">${escapeHtml(error)}</div>` : ''}
    <div class="meta">
      <div class="meta-row"><span class="meta-key">Client ID</span><span class="meta-val">${escapeHtml(clientId)}</span></div>
      <div class="meta-row"><span class="meta-key">Redirect URI</span><span class="meta-val">${escapeHtml(redirectUri)}</span></div>
      <div class="meta-row"><span class="meta-key">PKCE</span><span class="meta-val">${escapeHtml(codeChallengeMethod)}</span></div>
      <div class="meta-row" style="flex-direction:column;gap:4px;">
        <span class="meta-key">Requested Scopes</span>
        <div class="scopes">${scopes.map((s) => `<span class="scope-chip">${escapeHtml(s)}</span>`).join('')}</div>
      </div>
    </div>
    <form method="POST" action="/api/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}" />
      <input type="hidden" name="scope" value="${escapeHtml(scope)}" />
      <input type="hidden" name="state" value="${escapeHtml(state)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(codeChallengeMethod)}" />
      <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}" />
      <label for="subject">Subject / Username</label>
      <input id="subject" name="subject" type="text" value="developer@specprobe.local" required autocomplete="username" />
      <label for="passcode">Passcode (OAUTH_DEMO_PASSCODE)</label>
      <input id="passcode" name="passcode" type="password" placeholder="Enter passcode from Vercel env" required autocomplete="current-password" />
      <div class="actions">
        <button type="submit" name="decision" value="deny" formnovalidate>Deny</button>
        <button type="submit" name="decision" value="approve" class="primary">Authorize</button>
      </div>
    </form>
    <p class="foot">Authorization code expires in ${AUTH_CODE_TTL_SEC}s and requires your matching S256 code_verifier.</p>
  </main>
</body>
</html>`;
}

export function renderErrorPage(title, message) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; color: #0f172a; }
    .card { width: min(440px, 100%); background: #fff; border: 1px solid #fecdd3; border-left: 4px solid #be123c; border-radius: 10px; padding: 22px; }
    h1 { margin: 0 0 8px; font-size: 18px; color: #be123c; }
    p { margin: 0; font-size: 13.5px; color: #334155; line-height: 1.5; }
  </style>
</head>
<body>
  <main class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
  </main>
</body>
</html>`;
}
