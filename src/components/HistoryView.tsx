import { CheckCircle2, Clock, RotateCcw, Trash2, XCircle } from 'lucide-react';
import type { HistoryEntry } from '../lib/openapi/types';

interface HistoryViewProps {
  entries: HistoryEntry[];
  onRestore: (entry: HistoryEntry) => void;
  onClear: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function HistoryView({ entries, onRestore, onClear }: HistoryViewProps) {
  if (entries.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <Clock size={20} />
        </div>
        <p className="empty-title">No test requests yet</p>
        <p className="empty-desc">
          Select an endpoint and send a request. Recent calls are stored locally in your browser.
        </p>
      </div>
    );
  }

  return (
    <div className="pane-scroll">
      <div style={{ maxWidth: 980, margin: '0 auto' }}>
        <div className="section-header" style={{ marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Request History</h2>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Stored locally in browser storage ({entries.length} recorded)
            </div>
          </div>
          <button type="button" className="btn" onClick={onClear}>
            <Trash2 size={13} /> Clear History
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Method</th>
                <th>Path &amp; Spec</th>
                <th>Status</th>
                <th>Schema</th>
                <th>Time</th>
                <th>Size</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <span className={`method-badge m-${entry.method}`}>{entry.method}</span>
                  </td>
                  <td>
                    <div className="mono" style={{ fontSize: 12, fontWeight: 500 }}>
                      {entry.path}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {entry.specTitle} · {new Date(entry.timestamp).toLocaleTimeString()}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`pill tabular ${
                        entry.status >= 200 && entry.status < 300
                          ? 'pill-ok'
                          : entry.status >= 400 || entry.status === 0
                            ? 'pill-err'
                            : 'pill-warn'
                      }`}
                    >
                      {entry.status || 'ERR'}
                    </span>
                  </td>
                  <td>
                    {entry.validSchema === true ? (
                      <span className="pill pill-ok">
                        <CheckCircle2 size={11} /> Valid
                      </span>
                    ) : entry.validSchema === false ? (
                      <span className="pill pill-err">
                        <XCircle size={11} /> Drift
                      </span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                    )}
                  </td>
                  <td className="mono tabular" style={{ fontSize: 12 }}>
                    {entry.durationMs} ms
                  </td>
                  <td className="mono tabular" style={{ fontSize: 12 }}>
                    {formatBytes(entry.sizeBytes)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onRestore(entry)}
                    >
                      <RotateCcw size={12} /> Restore
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
