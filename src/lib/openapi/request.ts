import type {
  AssertionResult,
  AuthConfig,
  CustomAssertion,
  EndpointItem,
  KeyValueRow,
  OpenApiDocument,
  TestResponse,
} from './types';
import { validateApiResponse } from './validator';

export function resolveServerBase(serverUrl: string): string {
  const trimmed = (serverUrl || '/').trim();
  if (!trimmed || trimmed === '/') return window.location.origin;
  if (trimmed.startsWith('/')) return `${window.location.origin}${trimmed.replace(/\/+$/, '')}`;
  return trimmed.replace(/\/+$/, '');
}

export function buildRequestUrl(
  serverUrl: string,
  pathTemplate: string,
  pathValues: Record<string, string>,
  queryValues: Record<string, string>,
  auth: AuthConfig
): string {
  const base = resolveServerBase(serverUrl);
  const replacedPath = pathTemplate.replace(/\{([^}]+)\}/g, (_, key: string) => {
    const raw = pathValues[key];
    return raw !== undefined && raw !== '' ? encodeURIComponent(raw) : `{${key}}`;
  });
  const url = new URL(`${base}${replacedPath.startsWith('/') ? replacedPath : `/${replacedPath}`}`);
  for (const [k, v] of Object.entries(queryValues)) {
    if (v !== '' && v !== undefined) {
      url.searchParams.set(k, v);
    }
  }
  if (auth.mode === 'apiKey' && auth.apiKeyIn === 'query' && auth.apiKeyName && auth.apiKeyValue) {
    url.searchParams.set(auth.apiKeyName, auth.apiKeyValue);
  }
  return url.toString();
}

export function buildRequestHeaders(
  headerRows: KeyValueRow[],
  auth: AuthConfig,
  method: string,
  hasBody: boolean
): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const row of headerRows) {
    if (row.enabled && row.key.trim()) {
      headers[row.key.trim()] = row.value;
    }
  }

  if (auth.mode === 'bearer' && auth.bearerToken.trim()) {
    headers['Authorization'] = `Bearer ${auth.bearerToken.trim()}`;
  } else if (auth.mode === 'oauth2' && auth.oauth2.accessToken.trim()) {
    headers['Authorization'] = `Bearer ${auth.oauth2.accessToken.trim()}`;
  } else if (auth.mode === 'apiKey' && auth.apiKeyIn === 'header' && auth.apiKeyName.trim() && auth.apiKeyValue) {
    headers[auth.apiKeyName.trim()] = auth.apiKeyValue;
  } else if (auth.mode === 'basic' && (auth.basicUser || auth.basicPass)) {
    headers['Authorization'] = `Basic ${btoa(`${auth.basicUser}:${auth.basicPass}`)}`;
  }

  if (hasBody && method !== 'GET' && method !== 'HEAD') {
    const hasCt = Object.keys(headers).some((k) => k.toLowerCase() === 'content-type');
    if (!hasCt) headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export async function executeApiRequest(options: {
  doc: OpenApiDocument;
  endpoint: EndpointItem;
  url: string;
  headers: Record<string, string>;
  bodyText: string;
  useProxy: boolean;
}): Promise<TestResponse> {
  const { doc, endpoint, url, headers, bodyText, useProxy } = options;
  const upper = endpoint.method.toUpperCase();
  const canSendBody = upper !== 'GET' && upper !== 'HEAD' && bodyText.trim().length > 0;
  const startedAt = performance.now();
  const timestamp = new Date().toISOString();

  try {
    let status = 0;
    let statusText = '';
    let responseHeaders: Record<string, string> = {};
    let text = '';
    let sizeBytes = 0;
    let durationMs = 0;
    let truncated = false;

    if (useProxy) {
      const proxyRes = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          method: upper,
          headers,
          body: canSendBody ? bodyText : undefined,
        }),
      });
      const payload = await proxyRes.json();
      if (!proxyRes.ok) {
        return {
          ok: false,
          status: proxyRes.status,
          statusText: payload.error || 'Proxy Error',
          url,
          method: endpoint.method,
          durationMs: Math.round(performance.now() - startedAt),
          sizeBytes: JSON.stringify(payload).length,
          headers: { 'content-type': 'application/json' },
          bodyText: JSON.stringify(payload, null, 2),
          bodyJson: payload,
          isJson: true,
          usedProxy: true,
          timestamp,
          networkError: payload.message || 'Proxy request failed.',
        };
      }
      status = payload.status;
      statusText = payload.statusText || '';
      responseHeaders = payload.headers || {};
      text = typeof payload.body === 'string' ? payload.body : '';
      sizeBytes = payload.sizeBytes ?? new TextEncoder().encode(text).byteLength;
      durationMs = payload.durationMs ?? Math.round(performance.now() - startedAt);
      truncated = Boolean(payload.truncated);
    } else {
      const res = await fetch(url, {
        method: upper,
        headers,
        body: canSendBody ? bodyText : undefined,
      });
      durationMs = Math.round(performance.now() - startedAt);
      status = res.status;
      statusText = res.statusText || '';
      res.headers.forEach((v, k) => {
        responseHeaders[k.toLowerCase()] = v;
      });
      text = await res.text();
      sizeBytes = new TextEncoder().encode(text).byteLength;
    }

    let bodyJson: unknown = undefined;
    let isJson = false;
    if (text.trim()) {
      try {
        bodyJson = JSON.parse(text);
        isJson = true;
      } catch {
        isJson = false;
      }
    }

    const validation = validateApiResponse(doc, endpoint, status, responseHeaders, bodyJson, isJson);

    return {
      ok: status >= 200 && status < 300,
      status,
      statusText,
      url,
      method: endpoint.method,
      durationMs,
      sizeBytes,
      headers: responseHeaders,
      bodyText: text,
      bodyJson,
      isJson,
      usedProxy: useProxy,
      truncated,
      timestamp,
      validation,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      statusText: 'Network / CORS Error',
      url,
      method: endpoint.method,
      durationMs: Math.round(performance.now() - startedAt),
      sizeBytes: 0,
      headers: {},
      bodyText: '',
      bodyJson: undefined,
      isJson: false,
      usedProxy: useProxy,
      timestamp,
      networkError:
        err instanceof Error
          ? `${err.message}. Try enabling "Via Proxy" to bypass browser CORS restrictions.`
          : 'Request failed. Try enabling "Via Proxy".',
    };
  }
}

export function getValueAtPath(root: unknown, expr: string): { exists: boolean; value: unknown } {
  const cleaned = expr.trim().replace(/^\$\.?/, '');
  if (!cleaned) return { exists: root !== undefined, value: root };
  const segments = cleaned
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  let current: unknown = root;
  for (const seg of segments) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return { exists: false, value: undefined };
    }
    if (Array.isArray(current)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return { exists: false, value: undefined };
      }
      current = current[idx];
    } else if (seg in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[seg];
    } else {
      return { exists: false, value: undefined };
    }
  }
  return { exists: true, value: current };
}

export function evaluateAssertions(
  response: TestResponse,
  endpoint: EndpointItem,
  custom: CustomAssertion[]
): AssertionResult[] {
  const results: AssertionResult[] = [];
  const docCodes = Object.keys(endpoint.responses);
  const statusStr = String(response.status);
  const wildcard = `${Math.floor(response.status / 100)}XX`;

  results.push({
    id: 'builtin-status-doc',
    label: 'Status code is documented in OpenAPI spec',
    passed:
      response.status > 0 &&
      (docCodes.includes(statusStr) ||
        docCodes.includes(wildcard) ||
        docCodes.includes('default')),
    detail:
      response.status > 0
        ? `Received ${response.status}; documented: ${docCodes.join(', ') || 'none'}`
        : 'No HTTP status received',
  });

  results.push({
    id: 'builtin-latency',
    label: 'Response time under 2,000 ms',
    passed: response.durationMs < 2000,
    detail: `${response.durationMs} ms`,
  });

  results.push({
    id: 'builtin-schema',
    label: 'Response body matches OpenAPI schema',
    passed: Boolean(response.validation?.valid),
    detail: response.validation?.summary || 'Not evaluated',
  });

  for (const rule of custom) {
    if (rule.kind === 'status-2xx') {
      results.push({
        id: rule.id,
        label: rule.label || 'Status is 2xx',
        passed: response.status >= 200 && response.status < 300,
        detail: `Status was ${response.status}`,
      });
    } else if (rule.kind === 'status-equals') {
      results.push({
        id: rule.id,
        label: rule.label || `Status equals ${rule.expected}`,
        passed: String(response.status) === rule.expected.trim(),
        detail: `Expected ${rule.expected}, got ${response.status}`,
      });
    } else if (rule.kind === 'latency-lt') {
      const limit = Number(rule.expected);
      results.push({
        id: rule.id,
        label: rule.label || `Latency < ${limit} ms`,
        passed: Number.isFinite(limit) && response.durationMs < limit,
        detail: `Measured ${response.durationMs} ms`,
      });
    } else if (rule.kind === 'json-path-exists') {
      const lookup = getValueAtPath(response.bodyJson, rule.target);
      results.push({
        id: rule.id,
        label: rule.label || `Path ${rule.target} exists`,
        passed: response.isJson && lookup.exists,
        detail: lookup.exists ? `Found ${JSON.stringify(lookup.value)}` : 'Path not found',
      });
    } else if (rule.kind === 'json-path-equals') {
      const lookup = getValueAtPath(response.bodyJson, rule.target);
      const actual = lookup.exists ? (typeof lookup.value === 'string' ? lookup.value : JSON.stringify(lookup.value)) : undefined;
      results.push({
        id: rule.id,
        label: rule.label || `${rule.target} == ${rule.expected}`,
        passed: response.isJson && lookup.exists && actual === rule.expected,
        detail: lookup.exists ? `Got ${String(actual)}` : 'Path not found',
      });
    }
  }

  return results;
}
