import crypto from 'node:crypto';
import {
  getPathname,
  getQuery,
  handlePreflight,
  parseCookies,
  readFormOrJsonBody,
  sendHtml,
  sendJson,
} from '../_lib/http.js';
import {
  AUTH_CODE_TTL_SEC,
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  getOAuthConfig,
  isAllowedRedirectUri,
  isCodeConsumed,
  isConfidentialClient,
  isKnownClient,
  isPublicClient,
  issueTokenPair,
  markCodeConsumed,
  markTokenRevoked,
  normalizeScopes,
  parseBasicClientAuth,
  renderConsentPage,
  renderErrorPage,
  signJwt,
  timingSafeEqualStr,
  verifyJwt,
  verifyPkceS256,
} from '../_lib/oauth.js';

const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };

function resolveAction(req) {
  const query = getQuery(req);
  if (query.action) return String(query.action);
  const parts = getPathname(req).split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

function redirectWithParams(res, redirectUri, params) {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  res.statusCode = 302;
  res.setHeader('Location', url.toString());
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

function authenticateConfidentialClient(req, body, config) {
  const basic = parseBasicClientAuth(req);
  const clientId = basic?.clientId || (typeof body.client_id === 'string' ? body.client_id : '');
  const clientSecret =
    basic?.clientSecret || (typeof body.client_secret === 'string' ? body.client_secret : '');
  if (!config.clientId || !config.clientSecret) {
    return { ok: false, error: 'server_error', description: 'OAUTH_CLIENT_ID / OAUTH_CLIENT_SECRET are not configured in env.' };
  }
  if (
    !timingSafeEqualStr(clientId, config.clientId) ||
    !timingSafeEqualStr(clientSecret, config.clientSecret)
  ) {
    return { ok: false, error: 'invalid_client', description: 'Invalid client_id or client_secret.' };
  }
  return { ok: true, clientId };
}

async function handleAuthorize(req, res, config) {
  if (!config.signingSecret || !config.demoPasscode) {
    sendHtml(
      res,
      503,
      renderErrorPage(
        'OAuth 2.1 Not Configured',
        'Set OAUTH_SIGNING_SECRET, OAUTH_DEMO_PASSCODE, and OAUTH_REDIRECT_URIS in environment variables before using /api/oauth/authorize.'
      )
    );
    return;
  }

  if (req.method === 'GET') {
    const q = getQuery(req);
    const responseType = q.response_type || '';
    const clientId = q.client_id || '';
    const redirectUri = q.redirect_uri || '';
    const state = q.state || '';
    const codeChallenge = q.code_challenge || '';
    const codeChallengeMethod = q.code_challenge_method || '';
    const scope = normalizeScopes(q.scope);

    if (!isKnownClient(config, clientId)) {
      sendHtml(res, 400, renderErrorPage('Invalid Client', `Unknown client_id "${clientId}".`));
      return;
    }
    if (!isAllowedRedirectUri(config, redirectUri)) {
      sendHtml(
        res,
        400,
        renderErrorPage(
          'Invalid Redirect URI',
          `Redirect URI "${redirectUri}" is not in the exact OAUTH_REDIRECT_URIS allowlist.`
        )
      );
      return;
    }
    if (responseType !== 'code') {
      redirectWithParams(res, redirectUri, {
        error: 'unsupported_response_type',
        error_description: 'OAuth 2.1 only permits response_type=code (implicit grant is disabled).',
        state,
      });
      return;
    }
    if (!codeChallenge || codeChallengeMethod !== 'S256') {
      redirectWithParams(res, redirectUri, {
        error: 'invalid_request',
        error_description: 'OAuth 2.1 requires PKCE with code_challenge_method=S256 (plain is disallowed).',
        state,
      });
      return;
    }

    const csrfToken = crypto.randomBytes(24).toString('base64url');
    const isSecure = config.issuer.startsWith('https://');
    const cookie = `speclab_csrf=${csrfToken}; HttpOnly; SameSite=Lax; Path=/api/oauth; Max-Age=600${isSecure ? '; Secure' : ''}`;

    sendHtml(
      res,
      200,
      renderConsentPage({
        title: 'Authorize — SpecProbe OAuth 2.1',
        clientId,
        redirectUri,
        scope,
        state,
        codeChallenge,
        codeChallengeMethod,
        csrfToken,
        error: '',
      }),
      { 'Set-Cookie': cookie }
    );
    return;
  }

  if (req.method === 'POST') {
    const parsed = await readFormOrJsonBody(req);
    if (!parsed.ok) {
      sendHtml(res, 400, renderErrorPage('Invalid Request', parsed.error));
      return;
    }
    const b = parsed.value;
    const clientId = String(b.client_id || '');
    const redirectUri = String(b.redirect_uri || '');
    const scope = normalizeScopes(String(b.scope || 'read'));
    const state = String(b.state || '');
    const codeChallenge = String(b.code_challenge || '');
    const codeChallengeMethod = String(b.code_challenge_method || '');
    const decision = String(b.decision || 'deny');
    const subject = String(b.subject || 'user').trim().slice(0, 120) || 'user';
    const passcode = String(b.passcode || '');
    const csrfField = String(b._csrf || '');
    const cookies = parseCookies(req);

    if (!isKnownClient(config, clientId) || !isAllowedRedirectUri(config, redirectUri)) {
      sendHtml(res, 400, renderErrorPage('Invalid Client or Redirect URI', 'Exact client_id and redirect_uri match required.'));
      return;
    }
    if (!codeChallenge || codeChallengeMethod !== 'S256') {
      redirectWithParams(res, redirectUri, {
        error: 'invalid_request',
        error_description: 'PKCE S256 is required.',
        state,
      });
      return;
    }
    if (!csrfField || !cookies.speclab_csrf || !timingSafeEqualStr(csrfField, cookies.speclab_csrf)) {
      sendHtml(res, 403, renderErrorPage('Invalid CSRF Token', 'Session verification failed. Start the authorization flow again.'));
      return;
    }
    if (decision !== 'approve') {
      redirectWithParams(res, redirectUri, {
        error: 'access_denied',
        error_description: 'The user denied the authorization request.',
        state,
      });
      return;
    }
    if (!timingSafeEqualStr(passcode, config.demoPasscode)) {
      sendHtml(
        res,
        401,
        renderConsentPage({
          title: 'Authorize — SpecProbe OAuth 2.1',
          clientId,
          redirectUri,
          scope,
          state,
          codeChallenge,
          codeChallengeMethod,
          csrfToken: cookies.speclab_csrf,
          error: 'Incorrect passcode. Check OAUTH_DEMO_PASSCODE in your environment variables.',
        })
      );
      return;
    }

    const now = Math.floor(Date.now() / 1000);
    const code = signJwt(
      {
        iss: config.issuer,
        typ: 'auth_code',
        jti: crypto.randomUUID(),
        sub: subject,
        client_id: clientId,
        redirect_uri: redirectUri,
        scope,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        iat: now,
        exp: now + AUTH_CODE_TTL_SEC,
      },
      config.signingSecret
    );

    const isSecure = config.issuer.startsWith('https://');
    res.setHeader(
      'Set-Cookie',
      `speclab_csrf=; HttpOnly; SameSite=Lax; Path=/api/oauth; Max-Age=0${isSecure ? '; Secure' : ''}`
    );
    redirectWithParams(res, redirectUri, { code, state });
    return;
  }

  sendJson(res, 405, { error: 'invalid_request', error_description: 'Use GET or POST.' }, NO_STORE);
}

async function handleToken(req, res, config) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'invalid_request', error_description: 'Use POST.' }, NO_STORE);
    return;
  }
  if (!config.signingSecret) {
    sendJson(
      res,
      503,
      { error: 'server_error', error_description: 'OAUTH_SIGNING_SECRET is not configured in environment variables.' },
      NO_STORE
    );
    return;
  }

  const parsed = await readFormOrJsonBody(req);
  if (!parsed.ok) {
    sendJson(res, 400, { error: 'invalid_request', error_description: parsed.error }, NO_STORE);
    return;
  }
  const b = parsed.value;
  const grantType = String(b.grant_type || '');

  if (grantType === 'password') {
    sendJson(
      res,
      400,
      {
        error: 'unsupported_grant_type',
        error_description: 'Resource Owner Password Credentials grant is removed in OAuth 2.1. Use authorization_code with PKCE S256 or client_credentials.',
      },
      NO_STORE
    );
    return;
  }

  if (grantType === 'client_credentials') {
    const auth = authenticateConfidentialClient(req, b, config);
    if (!auth.ok) {
      sendJson(
        res,
        auth.error === 'server_error' ? 503 : 401,
        { error: auth.error, error_description: auth.description },
        { ...NO_STORE, 'WWW-Authenticate': 'Basic realm="SpecProbe OAuth"' }
      );
      return;
    }
    const scope = normalizeScopes(String(b.scope || 'read write'));
    const tokens = issueTokenPair({
      config,
      sub: `client:${auth.clientId}`,
      clientId: auth.clientId,
      scope,
      includeRefresh: false,
    });
    sendJson(res, 200, tokens, NO_STORE);
    return;
  }

  if (grantType === 'authorization_code') {
    const code = String(b.code || '');
    const redirectUri = String(b.redirect_uri || '');
    const codeVerifier = String(b.code_verifier || '');
    const basic = parseBasicClientAuth(req);
    const clientId = basic?.clientId || String(b.client_id || '');

    if (!code || !redirectUri || !codeVerifier) {
      sendJson(
        res,
        400,
        {
          error: 'invalid_request',
          error_description: 'OAuth 2.1 requires code, redirect_uri, and PKCE code_verifier.',
        },
        NO_STORE
      );
      return;
    }

    const verified = verifyJwt(code, config.signingSecret, {
      expectedType: 'auth_code',
      expectedIssuer: config.issuer,
    });
    if (!verified.valid) {
      sendJson(res, 400, { error: 'invalid_grant', error_description: verified.error }, NO_STORE);
      return;
    }

    const claims = verified.payload;
    if (isCodeConsumed(claims.jti)) {
      sendJson(
        res,
        400,
        { error: 'invalid_grant', error_description: 'Authorization code has already been used.' },
        NO_STORE
      );
      return;
    }

    if (claims.redirect_uri !== redirectUri) {
      sendJson(
        res,
        400,
        { error: 'invalid_grant', error_description: 'redirect_uri does not match authorization request.' },
        NO_STORE
      );
      return;
    }

    const effectiveClientId = clientId || claims.client_id;
    if (!timingSafeEqualStr(effectiveClientId, claims.client_id)) {
      sendJson(res, 401, { error: 'invalid_client', error_description: 'client_id mismatch.' }, NO_STORE);
      return;
    }

    if (isConfidentialClient(config, effectiveClientId) && !isPublicClient(config, effectiveClientId)) {
      const auth = authenticateConfidentialClient(req, b, config);
      if (!auth.ok) {
        sendJson(res, 401, { error: auth.error, error_description: auth.description }, NO_STORE);
        return;
      }
    } else if (!isPublicClient(config, effectiveClientId)) {
      sendJson(res, 401, { error: 'invalid_client', error_description: 'Unrecognized client.' }, NO_STORE);
      return;
    }

    if (!verifyPkceS256(codeVerifier, claims.code_challenge)) {
      sendJson(
        res,
        400,
        { error: 'invalid_grant', error_description: 'PKCE S256 code_verifier verification failed.' },
        NO_STORE
      );
      return;
    }

    markCodeConsumed(claims.jti);
    const tokens = issueTokenPair({
      config,
      sub: claims.sub,
      clientId: claims.client_id,
      scope: claims.scope,
      includeRefresh: true,
    });
    sendJson(res, 200, tokens, NO_STORE);
    return;
  }

  if (grantType === 'refresh_token') {
    const refreshToken = String(b.refresh_token || '');
    if (!refreshToken) {
      sendJson(res, 400, { error: 'invalid_request', error_description: 'Missing refresh_token.' }, NO_STORE);
      return;
    }
    const verified = verifyJwt(refreshToken, config.signingSecret, {
      expectedType: 'refresh',
      expectedIssuer: config.issuer,
    });
    if (!verified.valid) {
      sendJson(res, 400, { error: 'invalid_grant', error_description: verified.error }, NO_STORE);
      return;
    }

    const claims = verified.payload;
    if (isConfidentialClient(config, claims.client_id) && !isPublicClient(config, claims.client_id)) {
      const auth = authenticateConfidentialClient(req, b, config);
      if (!auth.ok) {
        sendJson(res, 401, { error: auth.error, error_description: auth.description }, NO_STORE);
        return;
      }
    }

    // Rotate refresh token per OAuth 2.1 sender-constrained / rotation rules
    markTokenRevoked(claims.jti);
    const tokens = issueTokenPair({
      config,
      sub: claims.sub,
      clientId: claims.client_id,
      scope: claims.scope,
      includeRefresh: true,
    });
    sendJson(res, 200, tokens, NO_STORE);
    return;
  }

  sendJson(
    res,
    400,
    {
      error: 'unsupported_grant_type',
      error_description: 'Supported OAuth 2.1 grant_types: authorization_code, client_credentials, refresh_token.',
    },
    NO_STORE
  );
}

async function handleRevoke(req, res, config) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'invalid_request', error_description: 'Use POST.' }, NO_STORE);
    return;
  }
  const parsed = await readFormOrJsonBody(req);
  const token = parsed.ok ? String(parsed.value.token || '') : '';
  if (token && config.signingSecret) {
    const check = verifyJwt(token, config.signingSecret, {});
    if (check.valid && check.payload?.jti) {
      markTokenRevoked(check.payload.jti);
    }
  }
  // Per RFC 7009 §2.2, always respond 200 even if token is unknown/expired.
  sendJson(res, 200, { revoked: true }, NO_STORE);
}

async function handleIntrospect(req, res, config) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'invalid_request', error_description: 'Use POST.' }, NO_STORE);
    return;
  }
  const parsed = await readFormOrJsonBody(req);
  if (!parsed.ok) {
    sendJson(res, 400, { error: 'invalid_request', error_description: parsed.error }, NO_STORE);
    return;
  }

  const apiKeyHeader = req.headers?.['x-api-key'];
  const validApiKey =
    Boolean(config.apiKey) && typeof apiKeyHeader === 'string' && timingSafeEqualStr(apiKeyHeader.trim(), config.apiKey);
  if (!validApiKey) {
    const auth = authenticateConfidentialClient(req, parsed.value, config);
    if (!auth.ok) {
      sendJson(
        res,
        auth.error === 'server_error' ? 503 : 401,
        { error: auth.error, error_description: 'Authenticate with confidential client credentials or X-API-Key.' },
        NO_STORE
      );
      return;
    }
  }

  const token = String(parsed.value.token || '');
  if (!token || !config.signingSecret) {
    sendJson(res, 200, { active: false }, NO_STORE);
    return;
  }
  const check = verifyJwt(token, config.signingSecret, { expectedIssuer: config.issuer });
  if (!check.valid || (check.payload.typ !== 'access' && check.payload.typ !== 'refresh')) {
    sendJson(res, 200, { active: false }, NO_STORE);
    return;
  }
  const p = check.payload;
  sendJson(
    res,
    200,
    {
      active: true,
      token_type: 'Bearer',
      typ: p.typ,
      sub: p.sub,
      client_id: p.client_id,
      scope: p.scope,
      iss: p.iss,
      iat: p.iat,
      exp: p.exp,
      jti: p.jti,
    },
    NO_STORE
  );
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  const config = getOAuthConfig(req);
  const action = resolveAction(req);

  if (action === 'authorization-server') {
    sendJson(res, 200, buildAuthorizationServerMetadata(config.issuer));
    return;
  }
  if (action === 'protected-resource') {
    sendJson(res, 200, buildProtectedResourceMetadata(config.issuer));
    return;
  }
  if (action === 'authorize') {
    await handleAuthorize(req, res, config);
    return;
  }
  if (action === 'token') {
    await handleToken(req, res, config);
    return;
  }
  if (action === 'revoke') {
    await handleRevoke(req, res, config);
    return;
  }
  if (action === 'introspect') {
    await handleIntrospect(req, res, config);
    return;
  }

  sendJson(res, 404, {
    error: 'not_found',
    error_description: `Unknown OAuth endpoint action: "${action}".`,
  }, NO_STORE);
}
