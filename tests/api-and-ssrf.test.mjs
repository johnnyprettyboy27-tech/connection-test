import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOpenApiSpec, DEMO_ITEMS } from '../api/_lib/data.js';
import { isBlockedIp, validateProxyTarget } from '../api/_lib/ssrf.js';
import healthHandler from '../api/demo/health.js';
import itemsHandler from '../api/demo/items.js';
import itemByIdHandler from '../api/demo/items/[id].js';
import authCheckHandler from '../api/demo/auth-check.js';
import mismatchHandler from '../api/demo/mismatch.js';
import openapiHandler from '../api/openapi.js';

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
    json() {
      return JSON.parse(body);
    },
  };
}

test('OpenAPI spec builds valid 3.1.0 document with live paths and schemas', () => {
  const spec = buildOpenApiSpec('https://example.vercel.app');
  assert.equal(spec.openapi, '3.1.0');
  assert.equal(spec.servers[0].url, 'https://example.vercel.app');
  assert.ok(spec.paths['/api/demo/health']);
  assert.ok(spec.paths['/api/demo/items']);
  assert.ok(spec.paths['/api/demo/items/{id}']);
  assert.ok(spec.paths['/api/demo/echo']);
  assert.ok(spec.paths['/api/demo/auth-check']);
  assert.ok(spec.paths['/api/demo/mismatch']);
  assert.ok(Object.keys(spec.components.schemas).length >= 8);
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

test('GET /api/openapi.json returns live OpenAPI 3.1.0 spec', async () => {
  const res = mockRes();
  await openapiHandler({ method: 'GET', url: '/api/openapi.json', headers: { host: 'demo.vercel.app', 'x-forwarded-proto': 'https' } }, res);
  assert.equal(res.statusCode, 200);
  const json = res.json();
  assert.equal(json.openapi, '3.1.0');
  assert.equal(json.servers[0].url, 'https://demo.vercel.app');
});

test('GET /api/demo/health returns ok status', async () => {
  const res = mockRes();
  await healthHandler({ method: 'GET', url: '/api/demo/health', headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().status, 'ok');
});

test('GET and POST /api/demo/items filter and validate properly', async () => {
  const listRes = mockRes();
  await itemsHandler({ method: 'GET', url: '/api/demo/items?category=finance&limit=2', headers: { host: 'localhost' } }, listRes);
  assert.equal(listRes.statusCode, 200);
  assert.equal(listRes.json().items.length, 1);
  assert.equal(listRes.json().total, DEMO_ITEMS.length);

  const badPost = mockRes();
  await itemsHandler({ method: 'POST', url: '/api/demo/items', headers: { host: 'localhost' }, body: { name: 'x' } }, badPost);
  assert.equal(badPost.statusCode, 400);

  const goodPost = mockRes();
  await itemsHandler({
    method: 'POST',
    url: '/api/demo/items',
    headers: { host: 'localhost' },
    body: {
      name: 'Billing Ledger API',
      category: 'finance',
      version: '1.2.3',
      ownerEmail: 'billing@acme.dev',
      endpointUrl: 'https://api.example.com/billing',
      tags: ['ledger'],
    },
  }, goodPost);
  assert.equal(goodPost.statusCode, 201);
  assert.equal(goodPost.json().persisted, false);
});

test('/api/demo/items/[id] returns 200 on known ID and 404 on unknown ID', async () => {
  const found = mockRes();
  await itemByIdHandler({ method: 'GET', url: '/api/demo/items/itm_01a', query: { id: 'itm_01a' }, headers: { host: 'localhost' } }, found);
  assert.equal(found.statusCode, 200);
  assert.equal(found.json().id, 'itm_01a');

  const missing = mockRes();
  await itemByIdHandler({ method: 'GET', url: '/api/demo/items/nope', query: { id: 'nope' }, headers: { host: 'localhost' } }, missing);
  assert.equal(missing.statusCode, 404);
});

test('/api/demo/auth-check enforces Bearer or X-API-Key', async () => {
  const unauth = mockRes();
  await authCheckHandler({ method: 'GET', url: '/api/demo/auth-check', headers: {} }, unauth);
  assert.equal(unauth.statusCode, 401);

  const bearer = mockRes();
  await authCheckHandler({ method: 'GET', url: '/api/demo/auth-check', headers: { authorization: 'Bearer test-token-1234' } }, bearer);
  assert.equal(bearer.statusCode, 200);
  assert.equal(bearer.json().scheme, 'Bearer');

  const key = mockRes();
  await authCheckHandler({ method: 'GET', url: '/api/demo/auth-check', headers: { 'x-api-key': 'sk_demo_9999' } }, key);
  assert.equal(key.statusCode, 200);
  assert.equal(key.json().scheme, 'ApiKey');
});

test('/api/demo/mismatch returns deliberate contract drift payload', async () => {
  const res = mockRes();
  await mismatchHandler({ method: 'GET', url: '/api/demo/mismatch', headers: {} }, res);
  assert.equal(res.statusCode, 200);
  const json = res.json();
  assert.equal(json.tier, 'platinum');
  assert.equal(json.score, 142);
  assert.ok('unexpectedField' in json);
});
