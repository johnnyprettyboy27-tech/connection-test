import { AlertCircle, AlertTriangle, CheckCircle2, Info, Lock, Server } from 'lucide-react';
import type { EndpointItem, ParsedSpec } from '../lib/openapi/types';

interface SpecOverviewProps {
  spec: ParsedSpec;
  onSelectEndpoint: (ep: EndpointItem) => void;
}

const METHOD_COLOR: Record<string, string> = {
  get: '#059669',
  post: '#2563eb',
  put: '#d97706',
  patch: '#7c3aed',
  delete: '#e11d48',
  head: '#64748b',
  options: '#64748b',
};

export function SpecOverview({ spec, onSelectEndpoint }: SpecOverviewProps) {
  const { doc, endpoints, tags, servers, securitySchemes, diagnostics } = spec;
  const schemaCount = Object.keys(doc.components?.schemas || {}).length;
  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warnCount = diagnostics.filter((d) => d.severity === 'warning').length;

  const methodCounts = endpoints.reduce<Record<string, number>>((acc, ep) => {
    acc[ep.method] = (acc[ep.method] || 0) + 1;
    return acc;
  }, {});
  const maxMethodCount = Math.max(1, ...Object.values(methodCounts));

  return (
    <div className="pane-scroll">
      <div className="overview-wrap">
        <div className="overview-hero">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <span className="pill pill-info">{spec.sourceVersion}</span>
            <span className="pill pill-neutral">v{doc.info.version}</span>
            <span className="pill pill-neutral">{spec.format.toUpperCase()}</span>
            {spec.convertedFromSwagger2 && (
              <span className="pill pill-warn">Auto-converted from Swagger 2.0</span>
            )}
          </div>
          <h1 className="overview-title">{doc.info.title}</h1>
          {doc.info.description && <p className="overview-desc">{doc.info.description}</p>}
          {endpoints.length > 0 && (
            <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onSelectEndpoint(endpoints[0])}
              >
                Test first endpoint ({endpoints[0].method.toUpperCase()} {endpoints[0].path})
              </button>
              {endpoints.find((e) => e.path === '/api/demo/mismatch') && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const ep = endpoints.find((e) => e.path === '/api/demo/mismatch');
                    if (ep) onSelectEndpoint(ep);
                  }}
                >
                  Try Schema Drift Probe
                </button>
              )}
            </div>
          )}
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Operations</div>
            <div className="kpi-value">{endpoints.length}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Tags</div>
            <div className="kpi-value">{tags.length}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Schemas</div>
            <div className="kpi-value">{schemaCount}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Spec Issues</div>
            <div
              className="kpi-value"
              style={{
                color:
                  errorCount > 0
                    ? 'var(--err-text)'
                    : warnCount > 0
                      ? 'var(--warn-text)'
                      : 'var(--ok-text)',
              }}
            >
              {errorCount + warnCount}
            </div>
          </div>
        </div>

        <div className="card-box">
          <h2 className="section-title" style={{ marginBottom: 12 }}>
            HTTP Method Breakdown
          </h2>
          {Object.entries(methodCounts).map(([method, count]) => (
            <div key={method} className="bar-row">
              <span className={`method-badge m-${method}`}>{method}</span>
              <div className="bar-track">
                <div
                  className="bar-fill"
                  style={{
                    width: `${(count / maxMethodCount) * 100}%`,
                    background: METHOD_COLOR[method] || 'var(--accent)',
                  }}
                />
              </div>
              <span className="mono tabular" style={{ fontSize: 12, textAlign: 'right' }}>
                {count}
              </span>
            </div>
          ))}
        </div>

        <div className="card-box">
          <div className="section-header" style={{ marginBottom: 10 }}>
            <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Server size={13} /> Configured Servers
            </h2>
          </div>
          {servers.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              No servers defined — defaulting to same origin ({window.location.origin}).
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>URL</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {servers.map((srv, idx) => (
                    <tr key={`${srv.url}-${idx}`}>
                      <td className="mono">{srv.url === '/' ? `${window.location.origin} (same origin)` : srv.url}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>{srv.description || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {Object.keys(securitySchemes).length > 0 && (
          <div className="card-box">
            <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
              <Lock size={13} /> Security Schemes
            </h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(securitySchemes).map(([name, scheme]) => (
                    <tr key={name}>
                      <td className="mono" style={{ fontWeight: 600 }}>{name}</td>
                      <td><span className="pill pill-neutral">{scheme.type}</span></td>
                      <td style={{ color: 'var(--text-secondary)' }}>
                        {scheme.type === 'http'
                          ? `${scheme.scheme}${scheme.bearerFormat ? ` (${scheme.bearerFormat})` : ''}`
                          : scheme.type === 'apiKey'
                            ? `${scheme.name} in ${scheme.in}`
                            : scheme.description || '—'}
                        {scheme.description && scheme.type !== 'oauth2' ? ` — ${scheme.description}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="card-box">
          <div className="section-header" style={{ marginBottom: 10 }}>
            <h2 className="section-title">OpenAPI Spec Linter Diagnostics</h2>
            {diagnostics.length === 0 && (
              <span className="pill pill-ok">
                <CheckCircle2 size={12} /> All checks passed
              </span>
            )}
          </div>
          {diagnostics.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--ok-text)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={15} /> Zero structural errors, unresolved $ref pointers, or missing path parameters detected.
            </div>
          ) : (
            diagnostics.map((d, idx) => (
              <div
                key={`${d.code}-${idx}`}
                className={`issue-card ${
                  d.severity === 'error' ? 'err' : d.severity === 'warning' ? 'warn' : 'info'
                }`}
              >
                <div className="issue-head">
                  {d.severity === 'error' ? (
                    <AlertCircle size={13} color="var(--err-text)" />
                  ) : d.severity === 'warning' ? (
                    <AlertTriangle size={13} color="var(--warn-text)" />
                  ) : (
                    <Info size={13} color="var(--info-text)" />
                  )}
                  <span className="pill pill-neutral">{d.code}</span>
                  <span className="issue-path">{d.path}</span>
                </div>
                <div className="issue-msg">{d.message}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
