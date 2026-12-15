import { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { HistoryView } from './components/HistoryView';
import { RequestPane } from './components/RequestPane';
import { ResponsePane } from './components/ResponsePane';
import { SchemasView } from './components/SchemasView';
import { Sidebar, type WorkspaceView } from './components/Sidebar';
import { SpecEditorModal } from './components/SpecEditorModal';
import { SpecOverview } from './components/SpecOverview';
import { TopBar } from './components/TopBar';
import { SPEC_PRESETS } from './data/presets';
import { parseOpenApiSpec } from './lib/openapi/parser';
import { OAUTH_PENDING_KEY, type PendingOAuthSession } from './lib/openapi/pkce';
import {
  buildRequestHeaders,
  buildRequestUrl,
  executeApiRequest,
} from './lib/openapi/request';
import { generateSampleFromSchema } from './lib/openapi/sample';
import type {
  AuthConfig,
  CustomAssertion,
  EndpointItem,
  HistoryEntry,
  KeyValueRow,
  ParsedSpec,
  TestResponse,
} from './lib/openapi/types';

const STORAGE_THEME = 'specprobe_theme';
const STORAGE_HISTORY = 'specprobe_history';
const STORAGE_ASSERTIONS = 'specprobe_assertions';

const DEFAULT_AUTH: AuthConfig = {
  mode: 'none',
  bearerToken: '',
  apiKeyName: 'X-API-Key',
  apiKeyValue: '',
  apiKeyIn: 'header',
  basicUser: '',
  basicPass: '',
  oauth2: {
    grantType: 'authorization_code',
    authUrl: '/api/oauth/authorize',
    tokenUrl: '/api/oauth/token',
    revokeUrl: '/api/oauth/revoke',
    introspectUrl: '/api/oauth/introspect',
    clientId: 'speclab-spa',
    clientSecret: '',
    scope: 'read write',
    accessToken: '',
    refreshToken: '',
    expiresAt: null,
  },
};

function initialEndpointDefaults(spec: ParsedSpec, ep: EndpointItem) {
  const pathValues: Record<string, string> = {};
  const queryValues: Record<string, string> = {};
  const headerRows: KeyValueRow[] = [];

  for (const p of ep.parameters) {
    const defVal =
      p.example !== undefined
        ? String(p.example)
        : p.schema?.example !== undefined
          ? String(p.schema.example)
          : p.schema?.default !== undefined
            ? String(p.schema.default)
            : '';
    if (p.in === 'path') {
      pathValues[p.name] = defVal;
    } else if (p.in === 'query') {
      queryValues[p.name] = p.required ? defVal : '';
    } else if (p.in === 'header') {
      headerRows.push({
        id: `hdr_${p.name}`,
        key: p.name,
        value: defVal,
        enabled: Boolean(p.required || defVal),
        description: p.description,
        placeholder: defVal || p.description,
      });
    }
  }

  let bodyText = '';
  if (ep.method !== 'get' && ep.method !== 'head' && ep.requestBody?.content) {
    const media =
      ep.requestBody.content['application/json'] || Object.values(ep.requestBody.content)[0];
    if (media?.example !== undefined) {
      bodyText = JSON.stringify(media.example, null, 2);
    } else if (media?.schema) {
      const sample = generateSampleFromSchema(spec.doc, media.schema);
      if (sample !== undefined) bodyText = JSON.stringify(sample, null, 2);
    }
  }

  return { pathValues, queryValues, headerRows, bodyText };
}

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(STORAGE_THEME);
    if (saved === 'dark' || saved === 'light') return saved;
    return 'light';
  });

  const [activePresetId, setActivePresetId] = useState<string>(SPEC_PRESETS[0].id);
  const [spec, setSpec] = useState<ParsedSpec>(() => parseOpenApiSpec(SPEC_PRESETS[0].rawText));
  const [view, setView] = useState<WorkspaceView>('endpoint');
  const [mobilePane, setMobilePane] = useState<'endpoints' | 'request' | 'response'>('request');

  const [selectedEndpointId, setSelectedEndpointId] = useState<string | null>(
    () => spec.endpoints[0]?.id || null
  );
  const [selectedServer, setSelectedServer] = useState<string>(
    () => spec.servers[0]?.url || '/'
  );
  const [customServer, setCustomServer] = useState('');

  const [pathValues, setPathValues] = useState<Record<string, string>>({});
  const [queryValues, setQueryValues] = useState<Record<string, string>>({});
  const [headerRows, setHeaderRows] = useState<KeyValueRow[]>([]);
  const [bodyText, setBodyText] = useState('');
  const [auth, setAuth] = useState<AuthConfig>(DEFAULT_AUTH);
  const [useProxy, setUseProxy] = useState(false);

  const [response, setResponse] = useState<TestResponse | null>(null);
  const [sending, setSending] = useState(false);
  const [loadingSpec, setLoadingSpec] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'error' | 'info' | 'ok'; text: string } | null>(null);

  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    loadJsonStorage<HistoryEntry[]>(STORAGE_HISTORY, [])
  );
  const [customAssertions, setCustomAssertions] = useState<CustomAssertion[]>(() =>
    loadJsonStorage<CustomAssertion[]>(STORAGE_ASSERTIONS, [])
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_THEME, theme);
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(history.slice(0, 40)));
    } catch {
      // Ignore storage quota issues
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ASSERTIONS, JSON.stringify(customAssertions));
    } catch {
      // Ignore storage quota issues
    }
  }, [customAssertions]);

  const activeEndpoint = useMemo(() => {
    return (
      spec.endpoints.find((ep) => ep.id === selectedEndpointId) || spec.endpoints[0] || null
    );
  }, [spec.endpoints, selectedEndpointId]);

  const applyEndpointState = useCallback((targetSpec: ParsedSpec, ep: EndpointItem) => {
    const defaults = initialEndpointDefaults(targetSpec, ep);
    setSelectedEndpointId(ep.id);
    setPathValues(defaults.pathValues);
    setQueryValues(defaults.queryValues);
    setHeaderRows(defaults.headerRows);
    setBodyText(defaults.bodyText);
    setResponse(null);
  }, []);

  // Initialize first endpoint fields and complete OAuth 2.1 PKCE callback if returning from /oauth/callback
  useEffect(() => {
    if (spec.endpoints[0]) {
      const defaults = initialEndpointDefaults(spec, spec.endpoints[0]);
      setPathValues(defaults.pathValues);
      setQueryValues(defaults.queryValues);
      setHeaderRows(defaults.headerRows);
      setBodyText(defaults.bodyText);
    }

    if (window.location.pathname === '/oauth/callback') {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const state = params.get('state');
      const error = params.get('error');
      const errorDesc = params.get('error_description');
      const rawPending = sessionStorage.getItem(OAUTH_PENDING_KEY);
      sessionStorage.removeItem(OAUTH_PENDING_KEY);
      window.history.replaceState({}, '', '/');

      if (error) {
        setBanner({ kind: 'error', text: `OAuth 2.1 authorization error: ${errorDesc || error}` });
        return;
      }
      if (!code || !rawPending) {
        setBanner({ kind: 'error', text: 'OAuth 2.1 callback missing authorization code or PKCE session.' });
        return;
      }
      try {
        const pending = JSON.parse(rawPending) as PendingOAuthSession;
        if (pending.state !== state) {
          setBanner({ kind: 'error', text: 'OAuth 2.1 state mismatch (possible CSRF). Flow aborted.' });
          return;
        }
        const tokenTarget = pending.tokenUrl.startsWith('/')
          ? `${window.location.origin}${pending.tokenUrl}`
          : pending.tokenUrl;
        const bodyParams = new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: pending.redirectUri,
          client_id: pending.clientId,
          code_verifier: pending.codeVerifier,
        }).toString();

        void (async () => {
          try {
            const isExternal = !tokenTarget.startsWith(window.location.origin);
            let ok = false;
            let data: Record<string, unknown> = {};
            if (isExternal) {
              const pr = await fetch('/api/proxy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  url: tokenTarget,
                  method: 'POST',
                  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                  body: bodyParams,
                }),
              });
              const wrapped = await pr.json();
              ok = wrapped.status >= 200 && wrapped.status < 300;
              data = wrapped.body ? (JSON.parse(wrapped.body) as Record<string, unknown>) : {};
            } else {
              const tr = await fetch(tokenTarget, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: bodyParams,
              });
              ok = tr.ok;
              data = (await tr.json()) as Record<string, unknown>;
            }
            if (!ok) {
              throw new Error(String(data.error_description || data.error || 'Token exchange failed'));
            }
            setAuth((prev) => ({
              ...prev,
              mode: 'oauth2',
              oauth2: {
                ...prev.oauth2,
                grantType: 'authorization_code',
                clientId: pending.clientId,
                authUrl: pending.authUrl,
                tokenUrl: pending.tokenUrl,
                revokeUrl: pending.revokeUrl,
                introspectUrl: pending.introspectUrl,
                scope: String(data.scope || pending.scope),
                accessToken: String(data.access_token || ''),
                refreshToken: String(data.refresh_token || ''),
                expiresAt: data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : null,
              },
            }));
            const authCheckEp = spec.endpoints.find((e) => e.path === '/api/demo/auth-check');
            if (authCheckEp) applyEndpointState(spec, authCheckEp);
            setBanner({
              kind: 'ok',
              text: 'OAuth 2.1 PKCE (S256) authorized! Signed Bearer JWT is attached — try /api/demo/auth-check.',
            });
          } catch (err) {
            setBanner({
              kind: 'error',
              text: err instanceof Error ? err.message : 'OAuth 2.1 token exchange failed.',
            });
          }
        })();
      } catch {
        setBanner({ kind: 'error', text: 'Failed to read pending OAuth 2.1 PKCE session.' });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyNewSpec = useCallback(
    (rawText: string, presetId: string, notice?: string) => {
      const parsed = parseOpenApiSpec(rawText);
      setSpec(parsed);
      setActivePresetId(presetId);
      const nextServer = parsed.servers[0]?.url || '/';
      setSelectedServer(nextServer);
      setCustomServer('');
      setUseProxy(
        nextServer.startsWith('http://') || nextServer.startsWith('https://')
          ? !nextServer.startsWith(window.location.origin)
          : false
      );
      setResponse(null);
      if (parsed.endpoints[0]) {
        applyEndpointState(parsed, parsed.endpoints[0]);
        setView('endpoint');
      } else {
        setSelectedEndpointId(null);
        setView('overview');
      }
      if (notice) setBanner({ kind: 'ok', text: notice });
    },
    [applyEndpointState]
  );

  const handleSelectPreset = (id: string) => {
    const preset = SPEC_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    try {
      applyNewSpec(preset.rawText, preset.id, `Loaded preset: ${preset.label}`);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to parse preset specification.',
      });
    }
  };

  const handleLoadUrl = async (url: string) => {
    setLoadingSpec(true);
    setBanner(null);
    try {
      let text = '';
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
        text = await res.text();
      } catch {
        // Retry via server-side CORS proxy for external specs
        const proxyRes = await fetch('/api/proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, method: 'GET' }),
        });
        const payload = await proxyRes.json();
        if (!proxyRes.ok || payload.status >= 400) {
          throw new Error(payload.message || `Failed to fetch URL (${payload.status || proxyRes.status})`);
        }
        text = payload.body || '';
      }
      applyNewSpec(text, 'custom', `Loaded specification from ${url}`);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load OpenAPI URL.',
      });
    } finally {
      setLoadingSpec(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    try {
      const text = await file.text();
      applyNewSpec(text, 'custom', `Loaded ${file.name}`);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not parse uploaded file.',
      });
    }
  };

  const serverBase = selectedServer === '__custom__' ? customServer || '/' : selectedServer;

  const computedUrl = useMemo(() => {
    if (!activeEndpoint) return '';
    try {
      return buildRequestUrl(serverBase, activeEndpoint.path, pathValues, queryValues, auth);
    } catch {
      return `${serverBase}${activeEndpoint.path}`;
    }
  }, [serverBase, activeEndpoint, pathValues, queryValues, auth]);

  const computedHeaders = useMemo(() => {
    if (!activeEndpoint) return {};
    return buildRequestHeaders(
      headerRows,
      auth,
      activeEndpoint.method.toUpperCase(),
      bodyText.trim().length > 0
    );
  }, [headerRows, auth, activeEndpoint, bodyText]);

  const handleSend = useCallback(async () => {
    if (!activeEndpoint || sending) return;
    setSending(true);
    setMobilePane('response');
    const result = await executeApiRequest({
      doc: spec.doc,
      endpoint: activeEndpoint,
      url: computedUrl,
      headers: computedHeaders,
      bodyText,
      useProxy,
    });
    setResponse(result);
    setSending(false);

    setHistory((prev) => [
      {
        id: `hist_${Date.now()}`,
        timestamp: result.timestamp,
        endpointId: activeEndpoint.id,
        method: activeEndpoint.method,
        path: activeEndpoint.path,
        url: result.url,
        status: result.status,
        durationMs: result.durationMs,
        sizeBytes: result.sizeBytes,
        validSchema: result.validation?.valid,
        specTitle: spec.doc.info.title,
        paramValues: { ...pathValues },
        queryValues: { ...queryValues },
        headerRows: headerRows.map((h) => ({ ...h })),
        bodyText,
      },
      ...prev.slice(0, 39),
    ]);
  }, [
    activeEndpoint,
    sending,
    spec.doc,
    computedUrl,
    computedHeaders,
    bodyText,
    useProxy,
    pathValues,
    queryValues,
    headerRows,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !editorOpen && view === 'endpoint') {
        e.preventDefault();
        void handleSend();
      }
      if (e.key === 'Escape' && editorOpen) {
        setEditorOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSend, editorOpen, view]);

  const handleRestoreHistory = (entry: HistoryEntry) => {
    const ep = spec.endpoints.find((item) => item.id === entry.endpointId);
    if (!ep) {
      setBanner({
        kind: 'info',
        text: `Endpoint ${entry.method.toUpperCase()} ${entry.path} is not in the currently loaded spec (${spec.doc.info.title}).`,
      });
      return;
    }
    setSelectedEndpointId(ep.id);
    setPathValues(entry.paramValues);
    setQueryValues(entry.queryValues);
    setHeaderRows(entry.headerRows);
    setBodyText(entry.bodyText);
    setResponse(null);
    setView('endpoint');
    setMobilePane('request');
  };

  return (
    <div className="app-shell">
      <TopBar
        presets={SPEC_PRESETS}
        activePresetId={activePresetId}
        onSelectPreset={handleSelectPreset}
        onLoadUrl={handleLoadUrl}
        onUploadFile={handleUploadFile}
        onOpenEditor={() => setEditorOpen(true)}
        spec={spec}
        onOpenDiagnostics={() => {
          setView('overview');
          setMobilePane('request');
        }}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        loadingSpec={loadingSpec}
      />

      {banner && (
        <div className={`banner banner-${banner.kind}`}>
          <span>{banner.text}</span>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setBanner(null)}
            aria-label="Dismiss notification"
          >
            <X size={13} />
          </button>
        </div>
      )}

      <div className="mobile-nav" role="tablist" aria-label="Workspace view switcher">
        <button
          type="button"
          className={mobilePane === 'endpoints' ? 'active' : ''}
          onClick={() => setMobilePane('endpoints')}
        >
          Endpoints ({spec.endpoints.length})
        </button>
        <button
          type="button"
          className={mobilePane === 'request' ? 'active' : ''}
          onClick={() => setMobilePane('request')}
        >
          {view === 'endpoint' ? 'Request' : view === 'overview' ? 'Overview' : view === 'schemas' ? 'Schemas' : 'History'}
        </button>
        {view === 'endpoint' && (
          <button
            type="button"
            className={mobilePane === 'response' ? 'active' : ''}
            onClick={() => setMobilePane('response')}
          >
            Response {response ? `(${response.status || 'ERR'})` : ''}
          </button>
        )}
      </div>

      <main className={view === 'endpoint' ? 'workspace' : 'workspace-wide'}>
        <div className={mobilePane !== 'endpoints' ? 'hide-mobile' : ''} style={{ display: 'flex', minWidth: 0, minHeight: 0 }}>
          <Sidebar
            spec={spec}
            view={view}
            onChangeView={(nextView) => {
              setView(nextView);
              setMobilePane('request');
            }}
            selectedEndpointId={activeEndpoint?.id || null}
            onSelectEndpoint={(ep) => {
              applyEndpointState(spec, ep);
              setMobilePane('request');
            }}
            historyCount={history.length}
          />
        </div>

        {view === 'overview' && (
          <section className={`pane ${mobilePane !== 'request' ? 'hide-mobile' : ''}`}>
            <SpecOverview
              spec={spec}
              onSelectEndpoint={(ep) => {
                applyEndpointState(spec, ep);
                setView('endpoint');
                setMobilePane('request');
              }}
            />
          </section>
        )}

        {view === 'schemas' && (
          <section className={`pane ${mobilePane !== 'request' ? 'hide-mobile' : ''}`}>
            <SchemasView doc={spec.doc} />
          </section>
        )}

        {view === 'history' && (
          <section className={`pane ${mobilePane !== 'request' ? 'hide-mobile' : ''}`}>
            <HistoryView
              entries={history}
              onRestore={handleRestoreHistory}
              onClear={() => setHistory([])}
            />
          </section>
        )}

        {view === 'endpoint' && activeEndpoint && (
          <>
            <div className={mobilePane !== 'request' ? 'hide-mobile' : ''} style={{ display: 'flex', minWidth: 0, minHeight: 0 }}>
              <RequestPane
                doc={spec.doc}
                endpoint={activeEndpoint}
                servers={spec.servers}
                selectedServer={selectedServer}
                onChangeServer={setSelectedServer}
                customServer={customServer}
                onChangeCustomServer={setCustomServer}
                securitySchemes={spec.securitySchemes}
                pathValues={pathValues}
                onChangePathValue={(name, value) =>
                  setPathValues((prev) => ({ ...prev, [name]: value }))
                }
                queryValues={queryValues}
                onChangeQueryValue={(name, value) =>
                  setQueryValues((prev) => ({ ...prev, [name]: value }))
                }
                headerRows={headerRows}
                onChangeHeaderRows={setHeaderRows}
                auth={auth}
                onChangeAuth={setAuth}
                bodyText={bodyText}
                onChangeBodyText={setBodyText}
                computedUrl={computedUrl}
                computedHeaders={computedHeaders}
                useProxy={useProxy}
                onChangeUseProxy={setUseProxy}
                onSend={() => void handleSend()}
                sending={sending}
                onNotify={(kind, text) => setBanner({ kind, text })}
              />
            </div>

            <div className={mobilePane !== 'response' ? 'hide-mobile' : ''} style={{ display: 'flex', minWidth: 0, minHeight: 0 }}>
              <ResponsePane
                response={response}
                sending={sending}
                endpoint={activeEndpoint}
                customAssertions={customAssertions}
                onAddAssertion={(rule) => setCustomAssertions((prev) => [...prev, rule])}
                onRemoveAssertion={(id) =>
                  setCustomAssertions((prev) => prev.filter((item) => item.id !== id))
                }
              />
            </div>
          </>
        )}
      </main>

      {editorOpen && (
        <SpecEditorModal
          initialText={spec.rawText}
          onApply={(raw) => {
            try {
              applyNewSpec(raw, 'custom', 'Applied updated OpenAPI specification.');
            } catch (err) {
              setBanner({
                kind: 'error',
                text: err instanceof Error ? err.message : 'Invalid specification.',
              });
            }
          }}
          onClose={() => setEditorOpen(false)}
        />
      )}
    </div>
  );
}
