import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HardDrive,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { evaluateAssertions } from '../lib/openapi/request';
import type { CustomAssertion, EndpointItem, TestResponse } from '../lib/openapi/types';
import { JsonViewer } from './JsonViewer';

type RespTab = 'body' | 'headers' | 'validation' | 'assertions';

interface ResponsePaneProps {
  response: TestResponse | null;
  sending: boolean;
  endpoint: EndpointItem;
  customAssertions: CustomAssertion[];
  onAddAssertion: (assertion: CustomAssertion) => void;
  onRemoveAssertion: (id: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ResponsePane({
  response,
  sending,
  endpoint,
  customAssertions,
  onAddAssertion,
  onRemoveAssertion,
}: ResponsePaneProps) {
  const [tab, setTab] = useState<RespTab>('body');
  const [newKind, setNewKind] = useState<CustomAssertion['kind']>('json-path-exists');
  const [newTarget, setNewTarget] = useState('$.status');
  const [newExpected, setNewExpected] = useState('ok');

  const assertions = useMemo(() => {
    if (!response) return [];
    return evaluateAssertions(response, endpoint, customAssertions);
  }, [response, endpoint, customAssertions]);

  const handleAddRule = () => {
    const id = `assert_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    let label = '';
    if (newKind === 'status-2xx') label = 'Status code is 2xx';
    if (newKind === 'status-equals') label = `Status equals ${newExpected}`;
    if (newKind === 'latency-lt') label = `Latency < ${newExpected} ms`;
    if (newKind === 'json-path-exists') label = `JSON path ${newTarget} exists`;
    if (newKind === 'json-path-equals') label = `${newTarget} == ${newExpected}`;
    onAddAssertion({ id, label, kind: newKind, target: newTarget, expected: newExpected });
  };

  if (!response && !sending) {
    return (
      <section className="pane">
        <div className="empty-state">
          <div className="empty-icon">
            <Send size={19} />
          </div>
          <p className="empty-title">Ready to test {endpoint.method.toUpperCase()} {endpoint.path}</p>
          <p className="empty-desc">
            Click <strong>Send</strong> (or press <span className="kbd">Ctrl/⌘ + Enter</span>) to run the live request and validate the response against its OpenAPI schema.
          </p>
        </div>
      </section>
    );
  }

  const statusCls = !response
    ? 'pill-neutral'
    : response.status >= 200 && response.status < 300
      ? 'pill-ok'
      : response.status >= 400 || response.status === 0
        ? 'pill-err'
        : 'pill-warn';

  const headerEntries = response ? Object.entries(response.headers) : [];
  const validationErrors = response?.validation?.issues.filter((i) => i.severity === 'error').length || 0;
  const validationWarns = response?.validation?.issues.filter((i) => i.severity === 'warning').length || 0;
  const failedAssertions = assertions.filter((a) => !a.passed).length;

  return (
    <section className="pane">
      <div className="response-head">
        <div className="response-metrics">
          {sending ? (
            <span className="pill pill-info">
              <Activity size={12} /> Executing request…
            </span>
          ) : response ? (
            <>
              <span className={`pill tabular ${statusCls}`}>
                {response.status ? `${response.status} ${response.statusText}` : 'ERROR'}
              </span>
              <span className="metric-item" title="Latency">
                <Clock size={12} /> {response.durationMs} ms
              </span>
              <span className="metric-item" title="Response size">
                <HardDrive size={12} /> {formatBytes(response.sizeBytes)}
              </span>
              {response.usedProxy && <span className="pill pill-info">Proxy</span>}
            </>
          ) : null}
        </div>

        {response?.validation && (
          <button
            type="button"
            className={`pill ${response.validation.valid ? 'pill-ok' : 'pill-err'}`}
            style={{ cursor: 'pointer' }}
            onClick={() => setTab('validation')}
            title="Inspect OpenAPI response schema validation"
          >
            {response.validation.valid ? (
              <ShieldCheck size={12} />
            ) : (
              <ShieldAlert size={12} />
            )}
            <span>{response.validation.summary}</span>
          </button>
        )}
      </div>

      <nav className="tabs" aria-label="Response viewer tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'body' ? 'active' : ''}`}
          onClick={() => setTab('body')}
        >
          Body
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'headers' ? 'active' : ''}`}
          onClick={() => setTab('headers')}
        >
          Headers
          {headerEntries.length > 0 && <span className="tab-count">{headerEntries.length}</span>}
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'validation' ? 'active' : ''}`}
          onClick={() => setTab('validation')}
        >
          Validation
          {(validationErrors > 0 || validationWarns > 0) && (
            <span
              className="tab-count"
              style={{
                background: validationErrors > 0 ? 'var(--err-bg)' : 'var(--warn-bg)',
                color: validationErrors > 0 ? 'var(--err-text)' : 'var(--warn-text)',
              }}
            >
              {validationErrors + validationWarns}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'assertions' ? 'active' : ''}`}
          onClick={() => setTab('assertions')}
        >
          Assertions
          {assertions.length > 0 && (
            <span
              className="tab-count"
              style={{
                background: failedAssertions > 0 ? 'var(--err-bg)' : 'var(--ok-bg)',
                color: failedAssertions > 0 ? 'var(--err-text)' : 'var(--ok-text)',
              }}
            >
              {assertions.length - failedAssertions}/{assertions.length}
            </span>
          )}
        </button>
      </nav>

      <div className="pane-scroll">
        {sending && !response ? (
          <div style={{ padding: 20, color: 'var(--text-muted)', fontSize: 13 }}>
            Waiting for server response…
          </div>
        ) : response ? (
          <>
            {response.networkError && (
              <div className="issue-card err" style={{ marginBottom: 12 }}>
                <div className="issue-head">
                  <XCircle size={13} color="var(--err-text)" />
                  <span className="issue-path">Request Failed</span>
                </div>
                <div className="issue-msg">{response.networkError}</div>
              </div>
            )}

            {response.truncated && (
              <div className="issue-card warn" style={{ marginBottom: 12 }}>
                <div className="issue-msg">
                  Response body exceeded 2 MB proxy limit and was truncated.
                </div>
              </div>
            )}

            {tab === 'body' && (
              <JsonViewer
                text={response.bodyText}
                isJson={response.isJson}
                filename={`${endpoint.operationId || 'response'}.json`}
              />
            )}

            {tab === 'headers' && (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: '38%' }}>Header</th>
                      <th>Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {headerEntries.length === 0 ? (
                      <tr>
                        <td colSpan={2} style={{ color: 'var(--text-muted)' }}>
                          No response headers returned.
                        </td>
                      </tr>
                    ) : (
                      headerEntries.map(([k, v]) => (
                        <tr key={k}>
                          <td className="mono" style={{ fontWeight: 600 }}>{k}</td>
                          <td className="mono" style={{ wordBreak: 'break-all' }}>{v}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'validation' && (
              <div>
                {!response.validation ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                    No response payload available to validate.
                  </div>
                ) : (
                  <>
                    <div
                      className={`issue-card ${
                        response.validation.valid ? 'info' : 'err'
                      }`}
                      style={
                        response.validation.valid
                          ? { borderLeftColor: 'var(--ok-text)', background: 'var(--ok-bg)' }
                          : undefined
                      }
                    >
                      <div className="issue-head">
                        {response.validation.valid ? (
                          <CheckCircle2 size={14} color="var(--ok-text)" />
                        ) : (
                          <ShieldAlert size={14} color="var(--err-text)" />
                        )}
                        <strong>{response.validation.summary}</strong>
                        {response.validation.matchedStatus && (
                          <span className="pill pill-neutral mono">
                            spec status: {response.validation.matchedStatus}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Checked against OpenAPI response schema for {endpoint.method.toUpperCase()} {endpoint.path}.
                      </div>
                    </div>

                    {response.validation.issues.length > 0 && (
                      <div style={{ marginTop: 10 }}>
                        {response.validation.issues.map((issue, idx) => (
                          <div
                            key={`${issue.path}-${issue.rule}-${idx}`}
                            className={`issue-card ${issue.severity === 'error' ? 'err' : 'warn'}`}
                          >
                            <div className="issue-head">
                              {issue.severity === 'error' ? (
                                <XCircle size={12} color="var(--err-text)" />
                              ) : (
                                <AlertTriangle size={12} color="var(--warn-text)" />
                              )}
                              <span className="pill pill-neutral mono">{issue.rule}</span>
                              <span className="issue-path">{issue.path}</span>
                            </div>
                            <div className="issue-msg">{issue.message}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {tab === 'assertions' && (
              <div>
                {assertions.map((result) => {
                  const isCustom = !result.id.startsWith('builtin-');
                  return (
                    <div key={result.id} className="assertion-row">
                      <div className="assertion-left">
                        {result.passed ? (
                          <CheckCircle2 size={16} color="var(--ok-text)" style={{ flexShrink: 0, marginTop: 1 }} />
                        ) : (
                          <XCircle size={16} color="var(--err-text)" style={{ flexShrink: 0, marginTop: 1 }} />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{result.label}</div>
                          <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                            {result.detail}
                          </div>
                        </div>
                      </div>
                      {isCustom && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => onRemoveAssertion(result.id)}
                          aria-label="Remove assertion"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}

                <div className="assertion-builder">
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="section-title">Add Custom Assertion</div>
                  </div>
                  <select
                    className="field-select"
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value as CustomAssertion['kind'])}
                    aria-label="Assertion rule type"
                  >
                    <option value="json-path-exists">JSON path exists</option>
                    <option value="json-path-equals">JSON path equals</option>
                    <option value="status-equals">Status equals</option>
                    <option value="status-2xx">Status is 2xx</option>
                    <option value="latency-lt">Latency less than (ms)</option>
                  </select>

                  {(newKind === 'json-path-exists' || newKind === 'json-path-equals') && (
                    <input
                      type="text"
                      className="field-input mono"
                      value={newTarget}
                      onChange={(e) => setNewTarget(e.target.value)}
                      placeholder="$.items[0].id"
                      aria-label="JSON path expression"
                    />
                  )}

                  {(newKind === 'status-equals' ||
                    newKind === 'latency-lt' ||
                    newKind === 'json-path-equals') && (
                    <input
                      type="text"
                      className="field-input mono"
                      value={newExpected}
                      onChange={(e) => setNewExpected(e.target.value)}
                      placeholder={
                        newKind === 'status-equals'
                          ? '200'
                          : newKind === 'latency-lt'
                            ? '500'
                            : 'expected value'
                      }
                      aria-label="Expected value"
                    />
                  )}

                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ gridColumn: '1 / -1' }}
                    onClick={handleAddRule}
                  >
                    <Plus size={14} /> Add Assertion Rule
                  </button>
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
