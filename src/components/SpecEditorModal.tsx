import { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Download, X } from 'lucide-react';
import { convertFormat, parseOpenApiSpec } from '../lib/openapi/parser';

interface SpecEditorModalProps {
  initialText: string;
  onApply: (rawText: string) => void;
  onClose: () => void;
}

export function SpecEditorModal({ initialText, onApply, onClose }: SpecEditorModalProps) {
  const [draft, setDraft] = useState(initialText);
  const [formatError, setFormatError] = useState<string | null>(null);

  const liveResult = useMemo(() => {
    try {
      const parsed = parseOpenApiSpec(draft);
      return { ok: true as const, parsed };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Invalid specification',
      };
    }
  }, [draft]);

  const handleConvert = (target: 'json' | 'yaml') => {
    setFormatError(null);
    try {
      setDraft(convertFormat(draft, target));
    } catch (err) {
      setFormatError(err instanceof Error ? err.message : 'Conversion failed');
    }
  };

  const handleDownload = () => {
    const ext = draft.trim().startsWith('{') ? 'json' : 'yaml';
    const blob = new Blob([draft], {
      type: ext === 'json' ? 'application/json' : 'text/yaml',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `openapi-spec.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Raw OpenAPI Specification Editor"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong>OpenAPI Spec Editor (JSON / YAML)</strong>
            {liveResult.ok ? (
              <span className="pill pill-ok">
                <CheckCircle2 size={12} /> {liveResult.parsed.sourceVersion} ·{' '}
                {liveResult.parsed.endpoints.length} ops
              </span>
            ) : (
              <span className="pill pill-err">
                <AlertCircle size={12} /> Parse error
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => handleConvert('json')}>
              Format / To JSON
            </button>
            <button type="button" className="btn btn-sm" onClick={() => handleConvert('yaml')}>
              To YAML
            </button>
            <button type="button" className="btn btn-sm" onClick={handleDownload}>
              <Download size={12} /> Download
            </button>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={onClose}
              aria-label="Close editor"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div className="modal-editor-wrap">
            {formatError && (
              <div className="banner banner-error">
                <span>{formatError}</span>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setFormatError(null)}>
                  <X size={13} />
                </button>
              </div>
            )}
            <textarea
              className="modal-textarea"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              aria-label="OpenAPI specification source"
            />
          </div>

          <div className="modal-side">
            <h3 className="section-title" style={{ marginBottom: 10 }}>
              Live Validation
            </h3>
            {!liveResult.ok ? (
              <div className="issue-card err">
                <div className="issue-head">
                  <AlertCircle size={13} color="var(--err-text)" />
                  <span className="issue-path">Syntax</span>
                </div>
                <div className="issue-msg">{liveResult.error}</div>
              </div>
            ) : liveResult.parsed.diagnostics.length === 0 ? (
              <div className="pill pill-ok" style={{ width: '100%', justifyContent: 'center', padding: 8 }}>
                <CheckCircle2 size={13} /> Spec valid with zero warnings
              </div>
            ) : (
              liveResult.parsed.diagnostics.map((d, idx) => (
                <div
                  key={`${d.code}-${idx}`}
                  className={`issue-card ${
                    d.severity === 'error' ? 'err' : d.severity === 'warning' ? 'warn' : 'info'
                  }`}
                >
                  <div className="issue-head">
                    {d.severity === 'error' ? (
                      <AlertCircle size={12} color="var(--err-text)" />
                    ) : (
                      <AlertTriangle size={12} color="var(--warn-text)" />
                    )}
                    <span className="issue-path">{d.path}</span>
                  </div>
                  <div className="issue-msg">{d.message}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="modal-foot">
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Supports OpenAPI 3.1, OpenAPI 3.0, and Swagger 2.0 (auto-converted).
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!liveResult.ok}
              onClick={() => {
                if (liveResult.ok) {
                  onApply(draft);
                  onClose();
                }
              }}
            >
              Apply Specification
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
