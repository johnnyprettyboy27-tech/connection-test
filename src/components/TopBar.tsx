import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Globe,
  Loader2,
  Moon,
  Sun,
  Upload,
} from 'lucide-react';
import type { SpecPreset } from '../data/presets';
import type { ParsedSpec } from '../lib/openapi/types';

interface TopBarProps {
  presets: SpecPreset[];
  activePresetId: string;
  onSelectPreset: (id: string) => void;
  onLoadUrl: (url: string) => Promise<void>;
  onUploadFile: (file: File) => void;
  onOpenEditor: () => void;
  spec: ParsedSpec;
  onOpenDiagnostics: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  loadingSpec: boolean;
}

export function TopBar({
  presets,
  activePresetId,
  onSelectPreset,
  onLoadUrl,
  onUploadFile,
  onOpenEditor,
  spec,
  onOpenDiagnostics,
  theme,
  onToggleTheme,
  loadingSpec,
}: TopBarProps) {
  const [urlInput, setUrlInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const errorCount = spec.diagnostics.filter((d) => d.severity === 'error').length;
  const warnCount = spec.diagnostics.filter((d) => d.severity === 'warning').length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    await onLoadUrl(urlInput.trim());
  };

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path
              d="M8.5 7L4 12L8.5 17"
              stroke="#60A5FA"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M15.5 7L20 12L15.5 17"
              stroke="#60A5FA"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M13.5 6L10.5 18"
              stroke="#34D399"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </svg>
        </span>
        <span>SpecProbe</span>
        <span className="brand-sub">OpenAPI Lab</span>
      </div>

      <span className="topbar-divider" aria-hidden="true" />

      <select
        className="preset-select"
        aria-label="Choose OpenAPI specification preset"
        value={activePresetId}
        onChange={(e) => onSelectPreset(e.target.value)}
      >
        {presets.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {preset.label} ({preset.badge})
          </option>
        ))}
        {activePresetId === 'custom' && (
          <option value="custom">Custom: {spec.doc.info.title}</option>
        )}
      </select>

      <form className="url-loader" onSubmit={handleSubmit}>
        <span className="url-loader-icon">
          <Globe size={14} />
        </span>
        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="Load OpenAPI JSON/YAML URL..."
          aria-label="OpenAPI specification URL"
        />
        <button type="submit" disabled={loadingSpec || !urlInput.trim()}>
          {loadingSpec ? <Loader2 size={13} className="spin" /> : 'Load'}
        </button>
      </form>

      <div className="topbar-actions">
        <button
          type="button"
          className={`pill ${
            errorCount > 0 ? 'pill-err' : warnCount > 0 ? 'pill-warn' : 'pill-ok'
          }`}
          style={{ cursor: 'pointer', height: 28 }}
          onClick={onOpenDiagnostics}
          title="View spec diagnostics in Overview"
        >
          {errorCount > 0 || warnCount > 0 ? (
            <AlertTriangle size={12} />
          ) : (
            <CheckCircle2 size={12} />
          )}
          <span className="tabular">
            {spec.doc.openapi}
            {errorCount > 0
              ? ` · ${errorCount} err`
              : warnCount > 0
                ? ` · ${warnCount} warn`
                : ' · valid'}
          </span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.yaml,.yml,application/json,text/yaml"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadFile(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="btn"
          onClick={() => fileInputRef.current?.click()}
          title="Upload OpenAPI JSON or YAML file"
        >
          <Upload size={13} />
          <span>Upload</span>
        </button>

        <button
          type="button"
          className="btn"
          onClick={onOpenEditor}
          title="Paste or edit raw OpenAPI JSON/YAML"
        >
          <Code2 size={14} />
          <span>Edit Spec</span>
        </button>

        <button
          type="button"
          className="btn btn-icon"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>
      </div>
    </header>
  );
}
