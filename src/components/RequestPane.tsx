import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { resolveRef } from '../lib/openapi/parser';
import {
  decodeJwtClaims,
  deriveCodeChallengeS256,
  generateCodeVerifier,
  generateState,
  OAUTH_PENDING_KEY,
  type PendingOAuthSession,
} from '../lib/openapi/pkce';
import { generateSampleFromSchema } from '../lib/openapi/sample';
import {
  generateCurl,
  generateFetchSnippet,
  generateHttpieSnippet,
  generatePythonSnippet,
} from '../lib/openapi/snippets';
import { validateValueAgainstSchema } from '../lib/openapi/validator';
import type {
  AuthConfig,
  EndpointItem,
  KeyValueRow,
  OpenApiDocument,
  OpenApiParameter,
  OpenApiSecurityScheme,
} from '../lib/openapi/types';
import { SchemaTree } from './SchemaTree';

type ReqTab = 'params' | 'auth' | 'body' | 'docs' | 'code';
type CodeLang = 'curl' | 'fetch' | 'python' | 'httpie';

interface RequestPaneProps {
  doc: OpenApiDocument;
  endpoint: EndpointItem;
  servers: Array<{ url: string; description?: string }>;
  selectedServer: string;
  onChangeServer: (url: string) => void;
  customServer: string;
  onChangeCustomServer: (url: string) => void;
  securitySchemes: Record<string, OpenApiSecurityScheme>;
  pathValues: Record<string, string>;
  onChangePathValue: (name: string, value: string) => void;
  queryValues: Record<string, string>;
  onChangeQueryValue: (name: string, value: string) => void;
  headerRows: KeyValueRow[];
  onChangeHeaderRows: (rows: KeyValueRow[]) => void;
  auth: AuthConfig;
  onChangeAuth: (next: AuthConfig) => void;
  bodyText: string;
  onChangeBodyText: (text: string) => void;
  computedUrl: string;
  computedHeaders: Record<string, string>;
  useProxy: boolean;
  onChangeUseProxy: (v: boolean) => void;
  onSend: () => void;
  sending: boolean;
  onNotify: (kind: 'error' | 'info' | 'ok', text: string) => void;
}

function ParamControl({
  param,
  value,
  onChange,
}: {
  param: OpenApiParameter;
  value: string;
  onChange: (val: string) => void;
}) {
  const schema = param.schema;
  const enumVals = Array.isArray(schema?.enum) ? schema.enum.map(String) : null;
  const typeLabel = Array.isArray(schema?.type) ? schema.type.join(' | ') : schema?.type || 'string';

  return (
    <div className="param-row">
      <div>
        <div className="param-label-row">
          <span className="param-name">{param.name}</span>
          <span className="schema-type">{typeLabel}</span>
          {param.required && <span className="req-star">required</span>}
        </div>
        {param.description && <div className="param-meta">{param.description}</div>}
      </div>
      <div>
        {enumVals ? (
          <select
            className="field-select mono"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label={`${param.in} parameter ${param.name}`}
          >
            <option value="">(unset)</option>
            {enumVals.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            className="field-input mono"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              param.example !== undefined
                ? String(param.example)
                : schema?.example !== undefined
                  ? String(schema.example)
                  : schema?.default !== undefined
                    ? String(schema.default)
                    : `Enter ${param.name}`
            }
            aria-label={`${param.in} parameter ${param.name}`}
          />
        )}
      </div>
    </div>
  );
}

export function RequestPane({
  doc,
  endpoint,
  servers,
  selectedServer,
  onChangeServer,
  customServer,
  onChangeCustomServer,
  securitySchemes,
  pathValues,
  onChangePathValue,
  queryValues,
  onChangeQueryValue,
  headerRows,
  onChangeHeaderRows,
  auth,
  onChangeAuth,
  bodyText,
  onChangeBodyText,
  computedUrl,
  computedHeaders,
  useProxy,
  onChangeUseProxy,
  onSend,
  sending,
  onNotify,
}: RequestPaneProps) {
  const [tab, setTab] = useState<ReqTab>('params');
  const [codeLang, setCodeLang] = useState<CodeLang>('curl');
  const [copiedCode, setCopiedCode] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [oauthResult, setOauthResult] = useState<string | null>(null);

  const pathParams = endpoint.parameters.filter((p) => p.in === 'path');
  const queryParams = endpoint.parameters.filter((p) => p.in === 'query');
  const isExternal = useMemo(() => {
    try {
      const target = new URL(computedUrl);
      return target.origin !== window.location.origin;
    } catch {
      return false;
    }
  }, [computedUrl]);

  const jsonBodyMedia =
    endpoint.requestBody?.content?.['application/json'] ||
    (endpoint.requestBody?.content ? Object.values(endpoint.requestBody.content)[0] : undefined);
  const hasBodySupport = endpoint.method !== 'get' && endpoint.method !== 'head';

  const requestBodyCheck = useMemo(() => {
    if (!bodyText.trim() || endpoint.method === 'get' || endpoint.method === 'head') {
      return null;
    }
    try {
      const parsed = JSON.parse(bodyText);
      if (!jsonBodyMedia?.schema) return { valid: true, issues: [], parseError: null };
      const issues = validateValueAgainstSchema(doc, parsed, jsonBodyMedia.schema);
      return { valid: issues.length === 0, issues, parseError: null };
    } catch (err) {
      return {
        valid: false,
        issues: [],
        parseError: err instanceof Error ? err.message : 'Invalid JSON',
      };
    }
  }, [bodyText, endpoint.method, jsonBodyMedia, doc]);

  const missingRequiredPath = pathParams.filter((p) => !pathValues[p.name]?.trim());

  const snippet = useMemo(() => {
    if (codeLang === 'curl') return generateCurl(endpoint.method, computedUrl, computedHeaders, bodyText);
    if (codeLang === 'fetch') return generateFetchSnippet(endpoint.method, computedUrl, computedHeaders, bodyText);
    if (codeLang === 'python') return generatePythonSnippet(endpoint.method, computedUrl, computedHeaders, bodyText);
    return generateHttpieSnippet(endpoint.method, computedUrl, computedHeaders, bodyText);
  }, [codeLang, endpoint.method, computedUrl, computedHeaders, bodyText]);

  const decodedAccessClaims = useMemo(
    () => decodeJwtClaims(auth.oauth2.accessToken),
    [auth.oauth2.accessToken]
  );

  const handleGenerateBody = () => {
    if (!jsonBodyMedia) return;
    if (jsonBodyMedia.example !== undefined) {
      onChangeBodyText(JSON.stringify(jsonBodyMedia.example, null, 2));
      return;
    }
    if (jsonBodyMedia.schema) {
      const sample = generateSampleFromSchema(doc, jsonBodyMedia.schema);
      onChangeBodyText(JSON.stringify(sample ?? {}, null, 2));
    }
  };

  const handleFormatBody = () => {
    try {
      onChangeBodyText(JSON.stringify(JSON.parse(bodyText), null, 2));
    } catch {
      // Inline validation already shows syntax error
    }
  };

  const handleCopySnippet = async () => {
    await navigator.clipboard.writeText(snippet);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1400);
  };

  const addHeaderRow = () => {
    onChangeHeaderRows([
      ...headerRows,
      { id: `hdr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, key: '', value: '', enabled: true },
    ]);
  };

  const updateHeaderRow = (id: string, patch: Partial<KeyValueRow>) => {
    onChangeHeaderRows(headerRows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeHeaderRow = (id: string) => {
    onChangeHeaderRows(headerRows.filter((row) => row.id !== id));
  };

  const updateOAuth2 = (patch: Partial<AuthConfig['oauth2']>) => {
    onChangeAuth({ ...auth, mode: 'oauth2', oauth2: { ...auth.oauth2, ...patch } });
  };

  const resolveEndpointUrl = (raw: string) => {
    if (raw.startsWith('/')) return `${window.location.origin}${raw}`;
    return raw;
  };

  const callOAuthPost = async (rawUrl: string, params: Record<string, string>, extraHeaders: Record<string, string> = {}) => {
    const targetUrl = resolveEndpointUrl(rawUrl);
    const bodyStr = new URLSearchParams(params).toString();
    const isCrossOrigin = !targetUrl.startsWith(window.location.origin);
    if (isCrossOrigin) {
      const proxyRes = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: targetUrl,
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...extraHeaders },
          body: bodyStr,
        }),
      });
      const wrapped = await proxyRes.json();
      const data = wrapped.body ? JSON.parse(wrapped.body) : {};
      return { ok: wrapped.status >= 200 && wrapped.status < 300, status: wrapped.status, data };
    }
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...extraHeaders },
      body: bodyStr,
    });
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  };

  const handleStartPkce = async () => {
    const o = auth.oauth2;
    if (!o.clientId.trim()) {
      onNotify('error', 'Enter a public client_id (default: speclab-spa) before starting PKCE.');
      return;
    }
    setOauthBusy(true);
    try {
      const verifier = generateCodeVerifier();
      const challenge = await deriveCodeChallengeS256(verifier);
      const state = generateState();
      const redirectUri = `${window.location.origin}/oauth/callback`;
      const pending: PendingOAuthSession = {
        state,
        codeVerifier: verifier,
        clientId: o.clientId.trim(),
        redirectUri,
        tokenUrl: o.tokenUrl.trim() || '/api/oauth/token',
        authUrl: o.authUrl.trim() || '/api/oauth/authorize',
        revokeUrl: o.revokeUrl.trim() || '/api/oauth/revoke',
        introspectUrl: o.introspectUrl.trim() || '/api/oauth/introspect',
        scope: o.scope.trim() || 'read',
      };
      sessionStorage.setItem(OAUTH_PENDING_KEY, JSON.stringify(pending));
      const url = new URL(resolveEndpointUrl(pending.authUrl));
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', pending.clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('scope', pending.scope);
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge', challenge);
      url.searchParams.set('code_challenge_method', 'S256');
      window.location.assign(url.toString());
    } catch (err) {
      setOauthBusy(false);
      onNotify('error', err instanceof Error ? err.message : 'Failed to start PKCE flow.');
    }
  };

  const handleClientCredentials = async () => {
    const o = auth.oauth2;
    setOauthBusy(true);
    setOauthResult(null);
    try {
      const res = await callOAuthPost(o.tokenUrl || '/api/oauth/token', {
        grant_type: 'client_credentials',
        client_id: o.clientId.trim(),
        client_secret: o.clientSecret,
        scope: o.scope.trim() || 'read write',
      });
      if (!res.ok) {
        throw new Error(res.data?.error_description || res.data?.error || `HTTP ${res.status}`);
      }
      updateOAuth2({
        accessToken: res.data.access_token || '',
        refreshToken: res.data.refresh_token || '',
        expiresAt: res.data.expires_in ? Date.now() + Number(res.data.expires_in) * 1000 : null,
      });
      setOauthResult(`Issued access_token (${res.data.expires_in || '?'}s TTL, scope: ${res.data.scope || 'default'}).`);
      onNotify('ok', 'OAuth 2.1 access token fetched via client_credentials.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Token request failed.');
    } finally {
      setOauthBusy(false);
    }
  };

  const handleRefreshToken = async () => {
    const o = auth.oauth2;
    if (!o.refreshToken) return;
    setOauthBusy(true);
    setOauthResult(null);
    try {
      const params: Record<string, string> = {
        grant_type: 'refresh_token',
        refresh_token: o.refreshToken,
        client_id: o.clientId.trim(),
      };
      if (o.clientSecret) params.client_secret = o.clientSecret;
      const res = await callOAuthPost(o.tokenUrl || '/api/oauth/token', params);
      if (!res.ok) {
        throw new Error(res.data?.error_description || res.data?.error || `HTTP ${res.status}`);
      }
      updateOAuth2({
        accessToken: res.data.access_token || '',
        refreshToken: res.data.refresh_token || o.refreshToken,
        expiresAt: res.data.expires_in ? Date.now() + Number(res.data.expires_in) * 1000 : null,
      });
      setOauthResult('Rotated access_token and refresh_token.');
      onNotify('ok', 'OAuth 2.1 tokens rotated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Refresh failed.');
    } finally {
      setOauthBusy(false);
    }
  };

  const handleIntrospect = async () => {
    const o = auth.oauth2;
    if (!o.accessToken) return;
    setOauthBusy(true);
    try {
      const params: Record<string, string> = { token: o.accessToken };
      if (o.clientId && o.clientSecret) {
        params.client_id = o.clientId;
        params.client_secret = o.clientSecret;
      }
      const extra: Record<string, string> = {};
      if (auth.apiKeyValue.trim()) extra['X-API-Key'] = auth.apiKeyValue.trim();
      const res = await callOAuthPost(o.introspectUrl || '/api/oauth/introspect', params, extra);
      setOauthResult(JSON.stringify(res.data, null, 2));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Introspection failed.');
    } finally {
      setOauthBusy(false);
    }
  };

  const handleRevoke = async () => {
    const o = auth.oauth2;
    if (!o.accessToken) return;
    setOauthBusy(true);
    try {
      await callOAuthPost(o.revokeUrl || '/api/oauth/revoke', { token: o.accessToken });
      updateOAuth2({ accessToken: '', refreshToken: '', expiresAt: null });
      setOauthResult('Token revoked and cleared from session.');
      onNotify('info', 'OAuth 2.1 token revoked.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Revocation failed.');
    } finally {
      setOauthBusy(false);
    }
  };

  const handleDiscover = async () => {
    setOauthBusy(true);
    try {
      const res = await fetch('/.well-known/oauth-authorization-server');
      const data = await res.json();
      setOauthResult(JSON.stringify(data, null, 2));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Metadata discovery failed.');
    } finally {
      setOauthBusy(false);
    }
  };

  const hasAuthRequired = Boolean(endpoint.security && endpoint.security.length > 0);
  const authConfigured =
    (auth.mode === 'bearer' && auth.bearerToken.trim().length > 0) ||
    (auth.mode === 'oauth2' && auth.oauth2.accessToken.trim().length > 0) ||
    (auth.mode === 'apiKey' && auth.apiKeyValue.trim().length > 0) ||
    (auth.mode === 'basic' && (auth.basicUser || auth.basicPass));

  return (
    <section className="pane">
      <div className="endpoint-head">
        <div className="endpoint-title-line">
          <span className={`method-badge method-badge-lg m-${endpoint.method}`}>
            {endpoint.method}
          </span>
          <span className={`endpoint-path-heading ${endpoint.deprecated ? 'deprecated' : ''}`}>
            {endpoint.path}
          </span>
          {endpoint.deprecated && <span className="pill pill-warn">Deprecated</span>}
          {hasAuthRequired && (
            <span className={`pill ${authConfigured ? 'pill-ok' : 'pill-warn'}`}>
              {authConfigured ? 'Auth set' : 'Auth required'}
            </span>
          )}
        </div>
        <p className="endpoint-summary">{endpoint.summary}</p>
        {endpoint.description && <p className="endpoint-desc">{endpoint.description}</p>}

        <div className="send-bar">
          <div className="url-bar">
            <div className="url-preview-box">
              <select
                className="server-select"
                value={selectedServer}
                onChange={(e) => onChangeServer(e.target.value)}
                aria-label="Target server URL"
              >
                {servers.length > 0 ? (
                  servers.map((s) => (
                    <option key={s.url} value={s.url}>
                      {s.url === '/' ? 'Same origin' : s.url}
                    </option>
                  ))
                ) : (
                  <option value="/">Same origin</option>
                )}
                <option value="__custom__">Custom URL…</option>
              </select>
              <span className="url-preview-text" title={computedUrl}>
                {computedUrl}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-primary send-btn"
              onClick={onSend}
              disabled={sending}
            >
              {sending ? <Loader2 size={14} className="spin" /> : <Play size={14} fill="currentColor" />}
              {sending ? 'Sending…' : 'Send'}
            </button>
          </div>

          {selectedServer === '__custom__' && (
            <input
              type="text"
              className="field-input mono"
              value={customServer}
              onChange={(e) => onChangeCustomServer(e.target.value)}
              placeholder="https://api.example.com"
              aria-label="Custom server base URL"
            />
          )}

          <div className="send-meta-row">
            <label className="proxy-toggle">
              <input
                type="checkbox"
                checked={useProxy}
                onChange={(e) => onChangeUseProxy(e.target.checked)}
              />
              <span>
                Via Vercel CORS proxy <span style={{ color: 'var(--text-muted)' }}>(/api/proxy)</span>
              </span>
              {isExternal && !useProxy && (
                <span className="pill pill-info" style={{ padding: '0 6px', fontSize: 10.5 }}>
                  External
                </span>
              )}
            </label>
            <span className="kbd-hint">
              Shortcut: <span className="kbd">Ctrl/⌘</span> + <span className="kbd">Enter</span>
            </span>
          </div>

          {missingRequiredPath.length > 0 && (
            <div style={{ fontSize: 12, color: 'var(--warn-text)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <AlertTriangle size={13} />
              Fill required path param(s): {missingRequiredPath.map((p) => p.name).join(', ')}
            </div>
          )}
        </div>
      </div>

      <nav className="tabs" aria-label="Request editor tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'params' ? 'active' : ''}`}
          onClick={() => setTab('params')}
        >
          Params
          {endpoint.parameters.length + headerRows.filter((r) => r.key.trim()).length > 0 && (
            <span className="tab-count">
              {endpoint.parameters.length + headerRows.filter((r) => r.key.trim()).length}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'auth' ? 'active' : ''}`}
          onClick={() => setTab('auth')}
        >
          Auth
          {authConfigured && (
            <span className="tab-count" style={{ background: 'var(--ok-bg)', color: 'var(--ok-text)' }}>
              on
            </span>
          )}
        </button>
        {hasBodySupport && (
          <button
            type="button"
            className={`tab-btn ${tab === 'body' ? 'active' : ''}`}
            onClick={() => setTab('body')}
          >
            Body
            {endpoint.requestBody?.required && <span className="tab-count">req</span>}
          </button>
        )}
        <button
          type="button"
          className={`tab-btn ${tab === 'docs' ? 'active' : ''}`}
          onClick={() => setTab('docs')}
        >
          Schema &amp; Docs
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'code' ? 'active' : ''}`}
          onClick={() => setTab('code')}
        >
          Code
        </button>
      </nav>

      <div className="pane-scroll">
        {tab === 'params' && (
          <>
            {pathParams.length > 0 && (
              <div className="section">
                <div className="section-header">
                  <h3 className="section-title">Path Parameters</h3>
                </div>
                <div className="param-table">
                  {pathParams.map((p) => (
                    <ParamControl
                      key={p.name}
                      param={p}
                      value={pathValues[p.name] || ''}
                      onChange={(val) => onChangePathValue(p.name, val)}
                    />
                  ))}
                </div>
              </div>
            )}

            {queryParams.length > 0 && (
              <div className="section">
                <div className="section-header">
                  <h3 className="section-title">Query Parameters</h3>
                </div>
                <div className="param-table">
                  {queryParams.map((p) => (
                    <ParamControl
                      key={p.name}
                      param={p}
                      value={queryValues[p.name] || ''}
                      onChange={(val) => onChangeQueryValue(p.name, val)}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="section">
              <div className="section-header">
                <h3 className="section-title">Request Headers</h3>
                <button type="button" className="btn btn-sm" onClick={addHeaderRow}>
                  <Plus size={12} /> Add header
                </button>
              </div>
              {headerRows.map((row) => (
                <div key={row.id} className="kv-row">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(e) => updateHeaderRow(row.id, { enabled: e.target.checked })}
                    aria-label="Enable header"
                  />
                  <input
                    type="text"
                    className="field-input mono"
                    value={row.key}
                    onChange={(e) => updateHeaderRow(row.id, { key: e.target.value })}
                    placeholder="Header name"
                  />
                  <input
                    type="text"
                    className="field-input mono"
                    value={row.value}
                    onChange={(e) => updateHeaderRow(row.id, { value: e.target.value })}
                    placeholder={row.placeholder || 'Value'}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ padding: 0, width: 28 }}
                    onClick={() => removeHeaderRow(row.id)}
                    aria-label="Remove header"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {pathParams.length === 0 && queryParams.length === 0 && headerRows.length === 0 && (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  No parameters required for this endpoint. You can still attach custom headers above.
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'auth' && (
          <div className="section">
            <h3 className="section-title" style={{ marginBottom: 10 }}>
              Authentication Method
            </h3>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
              {(['none', 'oauth2', 'bearer', 'apiKey', 'basic'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`btn btn-sm ${auth.mode === mode ? 'btn-primary' : ''}`}
                  onClick={() => onChangeAuth({ ...auth, mode })}
                >
                  {mode === 'none'
                    ? 'None'
                    : mode === 'oauth2'
                      ? 'OAuth 2.1'
                      : mode === 'bearer'
                        ? 'Bearer Token'
                        : mode === 'apiKey'
                          ? 'API Key'
                          : 'Basic Auth'}
                </button>
              ))}
            </div>

            {auth.mode === 'oauth2' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${auth.oauth2.grantType === 'authorization_code' ? 'btn-primary' : ''}`}
                    onClick={() =>
                      updateOAuth2({
                        grantType: 'authorization_code',
                        clientId:
                          auth.oauth2.clientId === 'speclab-demo-client' ? 'speclab-spa' : auth.oauth2.clientId,
                      })
                    }
                  >
                    Auth Code + PKCE (S256)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${auth.oauth2.grantType === 'client_credentials' ? 'btn-primary' : ''}`}
                    onClick={() =>
                      updateOAuth2({
                        grantType: 'client_credentials',
                        clientId:
                          auth.oauth2.clientId === 'speclab-spa' ? 'speclab-demo-client' : auth.oauth2.clientId,
                      })
                    }
                  >
                    Client Credentials
                  </button>
                  <button type="button" className="btn btn-sm" onClick={handleDiscover} disabled={oauthBusy}>
                    Discovery JSON
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="param-meta" htmlFor="oauth-client-id">
                      Client ID
                    </label>
                    <input
                      id="oauth-client-id"
                      type="text"
                      className="field-input mono"
                      value={auth.oauth2.clientId}
                      onChange={(e) => updateOAuth2({ clientId: e.target.value })}
                      placeholder={auth.oauth2.grantType === 'authorization_code' ? 'speclab-spa' : 'speclab-demo-client'}
                    />
                  </div>
                  <div>
                    <label className="param-meta" htmlFor="oauth-scope">
                      Scopes (space-separated)
                    </label>
                    <input
                      id="oauth-scope"
                      type="text"
                      className="field-input mono"
                      value={auth.oauth2.scope}
                      onChange={(e) => updateOAuth2({ scope: e.target.value })}
                      placeholder="read write"
                    />
                  </div>
                </div>

                {auth.oauth2.grantType === 'client_credentials' && (
                  <div>
                    <label className="param-meta" htmlFor="oauth-client-secret">
                      Client Secret (OAUTH_CLIENT_SECRET — kept in memory only, never saved to localStorage)
                    </label>
                    <input
                      id="oauth-client-secret"
                      type="password"
                      className="field-input mono"
                      value={auth.oauth2.clientSecret}
                      onChange={(e) => updateOAuth2({ clientSecret: e.target.value })}
                      placeholder="Paste OAUTH_CLIENT_SECRET from Vercel env"
                    />
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="param-meta" htmlFor="oauth-auth-url">
                      Authorization Endpoint
                    </label>
                    <input
                      id="oauth-auth-url"
                      type="text"
                      className="field-input mono"
                      value={auth.oauth2.authUrl}
                      onChange={(e) => updateOAuth2({ authUrl: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="param-meta" htmlFor="oauth-token-url">
                      Token Endpoint
                    </label>
                    <input
                      id="oauth-token-url"
                      type="text"
                      className="field-input mono"
                      value={auth.oauth2.tokenUrl}
                      onChange={(e) => updateOAuth2({ tokenUrl: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {auth.oauth2.grantType === 'authorization_code' ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleStartPkce()}
                      disabled={oauthBusy}
                    >
                      {oauthBusy ? <Loader2 size={14} className="spin" /> : <KeyRound size={14} />}
                      Authorize (PKCE S256)
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleClientCredentials()}
                      disabled={oauthBusy || !auth.oauth2.clientId || !auth.oauth2.clientSecret}
                    >
                      {oauthBusy ? <Loader2 size={14} className="spin" /> : <KeyRound size={14} />}
                      Fetch Token
                    </button>
                  )}

                  {auth.oauth2.refreshToken && (
                    <button type="button" className="btn" onClick={() => void handleRefreshToken()} disabled={oauthBusy}>
                      <RefreshCw size={13} /> Rotate / Refresh
                    </button>
                  )}
                  {auth.oauth2.accessToken && (
                    <>
                      <button type="button" className="btn" onClick={() => void handleIntrospect()} disabled={oauthBusy}>
                        Introspect
                      </button>
                      <button type="button" className="btn" onClick={() => void handleRevoke()} disabled={oauthBusy}>
                        Revoke
                      </button>
                    </>
                  )}
                </div>

                {auth.oauth2.accessToken && (
                  <div className="card-box" style={{ padding: 12, marginBottom: 0, background: 'var(--ok-bg)', borderColor: 'var(--ok-border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, color: 'var(--ok-text)', fontWeight: 600, fontSize: 12.5 }}>
                      <ShieldCheck size={14} /> Active OAuth 2.1 Bearer JWT attached to requests
                    </div>
                    {decodedAccessClaims && (
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-primary)', lineHeight: 1.55 }}>
                        sub: {String(decodedAccessClaims.sub ?? '—')} · client_id: {String(decodedAccessClaims.client_id ?? '—')} · scope: {String(decodedAccessClaims.scope ?? '—')}
                        <br />
                        exp: {typeof decodedAccessClaims.exp === 'number' ? new Date(decodedAccessClaims.exp * 1000).toLocaleString() : '—'}
                      </div>
                    )}
                  </div>
                )}

                {oauthResult && (
                  <div className="json-viewer">
                    <pre className="json-pre" style={{ maxHeight: 180 }}>{oauthResult}</pre>
                  </div>
                )}

                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  OAuth 2.1 enforced: PKCE <code>S256</code> mandatory, implicit &amp; password grants disabled, exact redirect URI matching (<code>{window.location.origin}/oauth/callback</code>).
                </div>
              </div>
            )}

            {auth.mode === 'bearer' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label className="param-name" htmlFor="bearer-token-input">
                  Token (sent as Authorization: Bearer &lt;token&gt;)
                </label>
                <input
                  id="bearer-token-input"
                  type="text"
                  className="field-input mono"
                  value={auth.bearerToken}
                  onChange={(e) => onChangeAuth({ ...auth, bearerToken: e.target.value })}
                  placeholder="Paste signed OAuth 2.1 JWT"
                />
              </div>
            )}

            {auth.mode === 'apiKey' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 8 }}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="param-name" htmlFor="apikey-value-input">
                    API Key Value (verified against env API_KEY)
                  </label>
                  <input
                    id="apikey-value-input"
                    type="password"
                    className="field-input mono"
                    style={{ marginTop: 4 }}
                    value={auth.apiKeyValue}
                    onChange={(e) => onChangeAuth({ ...auth, apiKeyValue: e.target.value })}
                    placeholder="Paste API_KEY from Vercel env"
                  />
                </div>
                <div>
                  <label className="param-meta" htmlFor="apikey-name-input">
                    Key / Header Name
                  </label>
                  <input
                    id="apikey-name-input"
                    type="text"
                    className="field-input mono"
                    value={auth.apiKeyName}
                    onChange={(e) => onChangeAuth({ ...auth, apiKeyName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="param-meta" htmlFor="apikey-in-select">
                    Send In
                  </label>
                  <select
                    id="apikey-in-select"
                    className="field-select"
                    value={auth.apiKeyIn}
                    onChange={(e) =>
                      onChangeAuth({ ...auth, apiKeyIn: e.target.value as 'header' | 'query' })
                    }
                  >
                    <option value="header">Header</option>
                    <option value="query">Query</option>
                  </select>
                </div>
              </div>
            )}

            {auth.mode === 'basic' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="param-meta" htmlFor="basic-user">
                    Username
                  </label>
                  <input
                    id="basic-user"
                    type="text"
                    className="field-input mono"
                    value={auth.basicUser}
                    onChange={(e) => onChangeAuth({ ...auth, basicUser: e.target.value })}
                  />
                </div>
                <div>
                  <label className="param-meta" htmlFor="basic-pass">
                    Password
                  </label>
                  <input
                    id="basic-pass"
                    type="password"
                    className="field-input mono"
                    value={auth.basicPass}
                    onChange={(e) => onChangeAuth({ ...auth, basicPass: e.target.value })}
                  />
                </div>
              </div>
            )}

            {Object.keys(securitySchemes).length > 0 && (
              <div className="card-box" style={{ marginTop: 18, background: 'var(--bg-canvas)' }}>
                <div className="section-title" style={{ marginBottom: 8 }}>
                  Declared Security Schemes
                </div>
                {Object.entries(securitySchemes).map(([name, s]) => (
                  <div key={name} style={{ fontSize: 12.5, marginBottom: 8 }}>
                    <span className="mono" style={{ fontWeight: 600 }}>{name}</span>{' '}
                    <span className="pill pill-neutral">
                      {s.type}
                      {s.scheme ? ` · ${s.scheme}` : ''}
                      {s.name ? ` · ${s.name}` : ''}
                    </span>
                    {s.description && (
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {s.description}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'body' && (
          <div className="section">
            <div className="section-header">
              <h3 className="section-title">JSON Request Body</h3>
              <div style={{ display: 'flex', gap: 6 }}>
                {jsonBodyMedia && (
                  <button type="button" className="btn btn-sm" onClick={handleGenerateBody}>
                    <Sparkles size={12} /> Generate Example
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={handleFormatBody}>
                  Format JSON
                </button>
              </div>
            </div>

            {endpoint.method === 'get' || endpoint.method === 'head' ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {endpoint.method.toUpperCase()} requests do not send a request body.
              </div>
            ) : (
              <>
                <textarea
                  className="code-editor"
                  value={bodyText}
                  onChange={(e) => onChangeBodyText(e.target.value)}
                  placeholder='{\n  "example": true\n}'
                  spellCheck={false}
                  aria-label="Request JSON body"
                />
                {requestBodyCheck && (
                  <div style={{ marginTop: 8 }}>
                    {requestBodyCheck.parseError ? (
                      <div className="issue-card err">
                        <div className="issue-msg">JSON syntax error: {requestBodyCheck.parseError}</div>
                      </div>
                    ) : requestBodyCheck.valid ? (
                      <div className="pill pill-ok">
                        <CheckCircle2 size={12} /> Request payload matches OpenAPI schema
                      </div>
                    ) : (
                      requestBodyCheck.issues.map((issue, idx) => (
                        <div key={idx} className="issue-card err">
                          <div className="issue-head">
                            <span className="pill pill-err">{issue.rule}</span>
                            <span className="issue-path">{issue.path}</span>
                          </div>
                          <div className="issue-msg">{issue.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'docs' && (
          <div>
            {endpoint.parameters.length > 0 && (
              <div className="section">
                <h3 className="section-title" style={{ marginBottom: 8 }}>
                  Parameters
                </h3>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>In</th>
                        <th>Type</th>
                        <th>Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      {endpoint.parameters.map((p) => (
                        <tr key={`${p.in}-${p.name}`}>
                          <td>
                            <span className="mono" style={{ fontWeight: 600 }}>{p.name}</span>
                            {p.required && <span className="req-star" style={{ marginLeft: 5 }}>req</span>}
                          </td>
                          <td><span className="pill pill-neutral">{p.in}</span></td>
                          <td className="schema-type">
                            {Array.isArray(p.schema?.type)
                              ? p.schema?.type.join(' | ')
                              : p.schema?.type || 'string'}
                          </td>
                          <td style={{ color: 'var(--text-secondary)' }}>{p.description || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {jsonBodyMedia?.schema && (
              <div className="section">
                <h3 className="section-title" style={{ marginBottom: 8 }}>
                  Request Body Schema
                </h3>
                <div className="card-box" style={{ padding: 12 }}>
                  <SchemaTree doc={doc} schema={resolveRef(doc, jsonBodyMedia.schema)} isRoot />
                </div>
              </div>
            )}

            <div className="section">
              <h3 className="section-title" style={{ marginBottom: 8 }}>
                Responses
              </h3>
              {Object.entries(endpoint.responses).map(([code, resp]) => {
                const media =
                  resp.content?.['application/json'] ||
                  (resp.content ? Object.values(resp.content)[0] : undefined);
                const codeNum = Number(code);
                const cls =
                  codeNum >= 200 && codeNum < 300
                    ? 'pill-ok'
                    : codeNum >= 400
                      ? 'pill-err'
                      : 'pill-neutral';
                return (
                  <div key={code} className="card-box" style={{ padding: 12, marginBottom: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <span className={`pill mono ${cls}`}>{code}</span>
                      <span style={{ fontSize: 12.5, fontWeight: 500 }}>
                        {resp.description || 'Response'}
                      </span>
                    </div>
                    {media?.schema && (
                      <div style={{ marginTop: 6 }}>
                        <SchemaTree doc={doc} schema={media.schema} isRoot />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'code' && (
          <div className="section">
            <div className="section-header">
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {(['curl', 'fetch', 'python', 'httpie'] as CodeLang[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    className={`btn btn-sm ${codeLang === lang ? 'btn-primary' : ''}`}
                    onClick={() => setCodeLang(lang)}
                  >
                    {lang === 'curl'
                      ? 'cURL'
                      : lang === 'fetch'
                        ? 'JS fetch'
                        : lang === 'python'
                          ? 'Python'
                          : 'HTTPie'}
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-sm" onClick={handleCopySnippet}>
                {copiedCode ? <Check size={12} /> : <Copy size={12} />}
                {copiedCode ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="json-viewer">
              <pre className="json-pre" style={{ maxHeight: 420 }}>
                {snippet}
              </pre>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
