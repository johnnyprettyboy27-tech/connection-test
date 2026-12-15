import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { buildOpenApiSpec, DEMO_ITEMS } from '../api/_lib/data.js';
import { base64UrlEncode, verifyPkceS256 } from '../api/_lib/oauth.js';
import { isBlockedIp, validateProxyTarget } from '../api/_lib/ssrf.js';
import healthHandler from '../api/demo/health.js';
import itemsHandler from '../api/demo/items.js';
import itemByIdHandler from '../api/demo/items/[id].js';
import authCheckHandler from '../api/demo/auth-check.js';
import mismatchHandler from '../api/demo/mismatch.js';
import openapiHandler from '../api/openapi.js';
import oauthHandler from '../api/oauth/[action].js';

function mockRes() {
  const headers = {};
  let body = '';
  return {
    statusCode: 200,
    headers,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk = '') {
      body += chunk;
    },
    text() {
      return body;
    },
    json() {
      return JSON.parse(body);
    },
  };
}

function setupTestEnv() {
  process.env.OAUTH_SIGNING_SECRET = 'test-signing-secret-0123456789abcdef0123456789abcdef';
  process.env.OAUTH_CLIENT_ID = 'test-confidential-client';
  process.env.OAUTH_CLIENT_SECRET = 'test-confidential-secret';
  process.env.OAUTH_PUBLIC_CLIENT_IDS = 'speclab-spa';
  process.env.OAUTH_REDIRECT_URIS = 'https://demo.vercel.app/oauth/callback';
  process.env.OAUTH_DEMO_PASSCODE = 'test-passcode-99';
  process.env.API_KEY = 'sk_test_env_key_12345';
}

const BASE_HEADERS = {
  host: 'demo.vercel.app',
  'x-forwarded-proto': 'https',
};

test('OpenAPI spec builds valid 3.1.0 document with OAuth 2.1 schemes and paths', () => {
  const spec = buildOpenApiSpec('https://example.vercel.app');
  assert.equal(spec.openapi, '3.1.0');
  assert.equal(spec.servers[0].url, 'https://example.vercel.app');
  assert.ok(spec.paths['/api/demo/health']);
  assert.ok(spec.paths['/api/oauth/token']);
  assert.ok(spec.paths['/.well-known/oauth-authorization-server']);
  assert.ok(spec.components.securitySchemes.OAuth2AuthCodePKCE);
  assert.ok(spec.components.securitySchemes.OAuth2ClientCredentials);
});

test('SSRF guard blocks private, loopback, link-local, metadata, and IPv6 local addresses', async () => {
  assert.equal(isBlockedIp('127.0.0.1'), true);
  assert.equal(isBlockedIp('10.0.0.5'), true);
  assert.equal(isBlockedIp('172.16.12.1'), true);
  assert.equal(isBlockedIp('192.168.1.10'), true);
  assert.equal(isBlockedIp('169.254.169.254'), true);
  assert.equal(isBlockedIp('::1'), true);
  assert.equal(isBlockedIp('fc00::1'), true);
  assert.equal(isBlockedIp('fe80::1'), true);
  assert.equal(isBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIp('93.184.216.34'), false);

  assert.equal((await validateProxyTarget('http://127.0.0.1:8080/secret')).ok, false);
  assert.equal((await validateProxyTarget('http://localhost/admin')).ok, false);
  assert.equal((await validateProxyTarget('http://169.254.169.254/latest/meta-data/')).ok, false);
  assert.equal((await validateProxyTarget('file:///etc/passwd')).ok, false);
  assert.equal((await validateProxyTarget('https://user:pass@example.com')).ok, false);
});

test('OAuth 2.1 discovery endpoints publish strict S256 & non-implicit metadata', async () => {
  setupTestEnv();
  const asRes = mockRes();
  await oauthHandler({ method: 'GET', url: '/.well-known/oauth-authorization-server', query: { action: 'authorization-server' }, headers: BASE_HEADERS }, asRes);
  assert.equal(asRes.statusCode, 200);
  const as = asRes.json();
  assert.equal(as.issuer, 'https://demo.vercel.app');
  assert.deepEqual(as.response_types_supported, ['code']);
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  assert.ok(!as.grant_types_supported.includes('password'));

  const prRes = mockRes();
  await oauthHandler({ method: 'GET', url: '/.well-known/oauth-protected-resource', query: { action: 'protected-resource' }, headers: BASE_HEADERS }, prRes);
  assert.equal(prRes.statusCode, 200);
  assert.deepEqual(prRes.json().authorization_servers, ['https://demo.vercel.app']);
});

test('OAuth 2.1 PKCE S256 authorization code, replay protection, refresh rotation, introspect, revoke, and auth-check', async () => {
  setupTestEnv();
  const verifier = base64UrlEncode(crypto.randomBytes(48));
  const challenge = base64UrlEncode(crypto.createHash('sha256').update(verifier, 'ascii').digest());
  assert.equal(verifyPkceS256(verifier, challenge), true);
  assert.equal(verifyPkceS256('wrong-verifier-012345678901234567890123456789012345', challenge), false);

  // Reject plain PKCE
  const plainRes = mockRes();
  await oauthHandler({
    method: 'GET',
    url: `/api/oauth/authorize?response_type=code&client_id=speclab-spa&redirect_uri=${encodeURIComponent('https://demo.vercel.app/oauth/callback')}&code_challenge=${challenge}&code_challenge_method=plain&state=s1`,
    query: { action: 'authorize' },
    headers: BASE_HEADERS,
  }, plainRes);
  assert.equal(plainRes.statusCode, 302);
  assert.ok(plainRes.headers.location.includes('error=invalid_request'));

  // Reject implicit grant (response_type=token)
  const implicitRes = mockRes();
  await oauthHandler({
    method: 'GET',
    url: `/api/oauth/authorize?response_type=token&client_id=speclab-spa&redirect_uri=${encodeURIComponent('https://demo.vercel.app/oauth/callback')}&code_challenge=${challenge}&code_challenge_method=S256&state=s1`,
    query: { action: 'authorize' },
    headers: BASE_HEADERS,
  }, implicitRes);
  assert.equal(implicitRes.statusCode, 302);
  assert.ok(implicitRes.headers.location.includes('unsupported_response_type'));

  // Valid GET consent screen
  const getAuth = mockRes();
  await oauthHandler({
    method: 'GET',
    url: `/api/oauth/authorize?response_type=code&client_id=speclab-spa&redirect_uri=${encodeURIComponent('https://demo.vercel.app/oauth/callback')}&scope=read+write&code_challenge=${challenge}&code_challenge_method=S256&state=state123`,
    query: { action: 'authorize' },
    headers: BASE_HEADERS,
  }, getAuth);
  assert.equal(getAuth.statusCode, 200);
  const csrfMatch = String(getAuth.headers['set-cookie']).match(/speclab_csrf=([^;]+)/);
  assert.ok(csrfMatch, 'Expected CSRF cookie');
  const csrf = csrfMatch[1];

  // Wrong passcode -> 401
  const badPass = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/authorize',
    query: { action: 'authorize' },
    headers: { ...BASE_HEADERS, cookie: `speclab_csrf=${csrf}` },
    body: {
      client_id: 'speclab-spa',
      redirect_uri: 'https://demo.vercel.app/oauth/callback',
      scope: 'read write',
      state: 'state123',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      decision: 'approve',
      subject: 'alice@example.com',
      passcode: 'wrong',
      _csrf: csrf,
    },
  }, badPass);
  assert.equal(badPass.statusCode, 401);

  // Correct passcode -> 302 with auth code
  const okAuth = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/authorize',
    query: { action: 'authorize' },
    headers: { ...BASE_HEADERS, cookie: `speclab_csrf=${csrf}` },
    body: {
      client_id: 'speclab-spa',
      redirect_uri: 'https://demo.vercel.app/oauth/callback',
      scope: 'read write',
      state: 'state123',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      decision: 'approve',
      subject: 'alice@example.com',
      passcode: 'test-passcode-99',
      _csrf: csrf,
    },
  }, okAuth);
  assert.equal(okAuth.statusCode, 302);
  const callbackUrl = new URL(okAuth.headers.location);
  const code = callbackUrl.searchParams.get('code');
  assert.ok(code);
  assert.equal(callbackUrl.searchParams.get('state'), 'state123');

  // Wrong code_verifier -> 400 invalid_grant
  const badVerifier = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/token',
    query: { action: 'token' },
    headers: BASE_HEADERS,
    body: {
      grant_type: 'authorization_code',
      code,
      redirect_uri: 'https://demo.vercel.app/oauth/callback',
      client_id: 'speclab-spa',
      code_verifier: 'wrong-verifier-012345678901234567890123456789012345',
    },
  }, badVerifier);
  assert.equal(badVerifier.statusCode, 400);

  // Valid exchange -> 200 token pair
  const tokRes = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/token',
    query: { action: 'token' },
    headers: BASE_HEADERS,
    body: {
      grant_type: 'authorization_code',
      code,
      redirect_uri: 'https://demo.vercel.app/oauth/callback',
      client_id: 'speclab-spa',
      code_verifier: verifier,
    },
  }, tokRes);
  assert.equal(tokRes.statusCode, 200);
  const tokens = tokRes.json();
  assert.equal(tokens.token_type, 'Bearer');
  assert.ok(tokens.access_token && tokens.refresh_token);

  // Replaying same auth code -> 400
  const replay = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/token',
    query: { action: 'token' },
    headers: BASE_HEADERS,
    body: {
      grant_type: 'authorization_code',
      code,
      redirect_uri: 'https://demo.vercel.app/oauth/callback',
      client_id: 'speclab-spa',
      code_verifier: verifier,
    },
  }, replay);
  assert.equal(replay.statusCode, 400);

  // auth-check accepts issued OAuth 2.1 Bearer JWT
  const checkOk = mockRes();
  await authCheckHandler({
    method: 'GET',
    url: '/api/demo/auth-check',
    headers: { ...BASE_HEADERS, authorization: `Bearer ${tokens.access_token}` },
  }, checkOk);
  assert.equal(checkOk.statusCode, 200);
  assert.equal(checkOk.json().scheme, 'OAuth2.1-Bearer-JWT');
  assert.equal(checkOk.json().subject, 'alice@example.com');

  // Refresh token rotates and invalidates old refresh token
  const refreshRes = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/token',
    query: { action: 'token' },
    headers: BASE_HEADERS,
    body: { grant_type: 'refresh_token', refresh_token: tokens.refresh_token },
  }, refreshRes);
  assert.equal(refreshRes.statusCode, 200);
  const rotated = refreshRes.json();
  assert.ok(rotated.access_token && rotated.refresh_token);

  const oldRefreshReplay = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/token',
    query: { action: 'token' },
    headers: BASE_HEADERS,
    body: { grant_type: 'refresh_token', refresh_token: tokens.refresh_token },
  }, oldRefreshReplay);
  assert.equal(oldRefreshReplay.statusCode, 400);

  // Introspect active -> Revoke -> Introspect inactive
  const intro1 = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/introspect',
    query: { action: 'introspect' },
    headers: { ...BASE_HEADERS, 'x-api-key': 'sk_test_env_key_12345' },
    body: { token: rotated.access_token },
  }, intro1);
  assert.equal(intro1.statusCode, 200);
  assert.equal(intro1.json().active, true);

  const rev = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/revoke',
    query: { action: 'revoke' },
    headers: BASE_HEADERS,
    body: { token: rotated.access_token },
  }, rev);
  assert.equal(rev.statusCode, 200);

  const intro2 = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/introspect',
    query: { action: 'introspect' },
    headers: { ...BASE_HEADERS, 'x-api-key': 'sk_test_env_key_12345' },
    body: { token: rotated.access_token },
  }, intro2);
  assert.equal(intro2.json().active, false);
});

test('OAuth 2.1 client_credentials, password grant rejection, and env API_KEY checks', async () => {
  setupTestEnv();

  // Reject password grant
  const pwd = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/token',
    query: { action: 'token' },
    headers: BASE_HEADERS,
    body: { grant_type: 'password', username: 'a', password: 'b' },
  }, pwd);
  assert.equal(pwd.statusCode, 400);
  assert.equal(pwd.json().error, 'unsupported_grant_type');

  // Client credentials with Basic auth
  const basic = Buffer.from('test-confidential-client:test-confidential-secret').toString('base64');
  const cc = mockRes();
  await oauthHandler({
    method: 'POST',
    url: '/api/oauth/token',
    query: { action: 'token' },
    headers: { ...BASE_HEADERS, authorization: `Basic ${basic}` },
    body: { grant_type: 'client_credentials', scope: 'read' },
  }, cc);
  assert.equal(cc.statusCode, 200);
  assert.equal(cc.json().refresh_token, undefined);

  // auth-check rejects fake Bearer token and wrong API key
  const fakeBearer = mockRes();
  await authCheckHandler({
    method: 'GET',
    url: '/api/demo/auth-check',
    headers: { ...BASE_HEADERS, authorization: 'Bearer not-a-real-jwt' },
  }, fakeBearer);
  assert.equal(fakeBearer.statusCode, 401);
  assert.ok(String(fakeBearer.headers['www-authenticate']).includes('oauth-protected-resource'));

  const badKey = mockRes();
  await authCheckHandler({
    method: 'GET',
    url: '/api/demo/auth-check',
    headers: { ...BASE_HEADERS, 'x-api-key': 'wrong-key' },
  }, badKey);
  assert.equal(badKey.statusCode, 401);

  const goodKey = mockRes();
  await authCheckHandler({
    method: 'GET',
    url: '/api/demo/auth-check',
    headers: { ...BASE_HEADERS, 'x-api-key': 'sk_test_env_key_12345' },
  }, goodKey);
  assert.equal(goodKey.statusCode, 200);
  assert.equal(goodKey.json().scheme, 'ApiKey');
});

test('Core demo endpoints remain green', async () => {
  const oa = mockRes();
  await openapiHandler({ method: 'GET', url: '/api/openapi.json', headers: BASE_HEADERS }, oa);
  assert.equal(oa.statusCode, 200);

  const h = mockRes();
  await healthHandler({ method: 'GET', url: '/api/demo/health', headers: {} }, h);
  assert.equal(h.statusCode, 200);

  const list = mockRes();
  await itemsHandler({ method: 'GET', url: '/api/demo/items?category=finance&limit=2', headers: { host: 'localhost' } }, list);
  assert.equal(list.json().total, DEMO_ITEMS.length);

  const found = mockRes();
  await itemByIdHandler({ method: 'GET', url: '/api/demo/items/itm_01a', query: { id: 'itm_01a' }, headers: { host: 'localhost' } }, found);
  assert.equal(found.statusCode, 200);

  const mm = mockRes();
  await mismatchHandler({ method: 'GET', url: '/api/demo/mismatch', headers: {} }, mm);
  assert.equal(mm.statusCode, 200);
});
