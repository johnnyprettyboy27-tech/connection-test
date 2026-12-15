import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Download, Search } from 'lucide-react';

interface JsonViewerProps {
  text: string;
  isJson: boolean;
  filename?: string;
}

const TOKEN_RE =
  /("(?:\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g;

function highlightJsonLine(formatted: string, query: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const q = query.trim().toLowerCase();
  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(formatted)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(formatted.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = 'syn-num';
    if (token.startsWith('"')) {
      cls = match[2] ? 'syn-key' : 'syn-str';
    } else if (token === 'true' || token === 'false') {
      cls = 'syn-bool';
    } else if (token === 'null') {
      cls = 'syn-null';
    }

    const hit = q && token.toLowerCase().includes(q);
    nodes.push(
      <span key={match.index} className={hit ? `${cls} syn-hl` : cls}>
        {token}
      </span>
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < formatted.length) {
    nodes.push(formatted.slice(lastIndex));
  }
  return nodes;
}

export function JsonViewer({ text, isJson, filename = 'response.json' }: JsonViewerProps) {
  const [rawMode, setRawMode] = useState(false);
  const [filter, setFilter] = useState('');
  const [copied, setCopied] = useState(false);

  const formatted = useMemo(() => {
    if (!isJson || rawMode) return text;
    try {
      return JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      return text;
    }
  }, [text, isJson, rawMode]);

  const rendered = useMemo(() => {
    if (!isJson || rawMode) return formatted;
    // Cap syntax highlighting on very large payloads for crisp responsiveness
    if (formatted.length > 150_000) return formatted;
    return highlightJsonLine(formatted, filter);
  }, [formatted, isJson, rawMode, filter]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(formatted);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const handleDownload = () => {
    const blob = new Blob([formatted], {
      type: isJson ? 'application/json' : 'text/plain',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isJson ? filename : filename.replace(/\.json$/, '.txt');
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="json-viewer">
      <div className="json-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isJson && (
            <>
              <button
                type="button"
                className={`btn btn-sm ${!rawMode ? 'btn-primary' : ''}`}
                onClick={() => setRawMode(false)}
              >
                Pretty
              </button>
              <button
                type="button"
                className={`btn btn-sm ${rawMode ? 'btn-primary' : ''}`}
                onClick={() => setRawMode(true)}
              >
                Raw
              </button>
            </>
          )}
          {isJson && !rawMode && (
            <div className="search-box" style={{ height: 26, width: 150 }}>
              <Search size={12} color="var(--text-muted)" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Highlight..."
                aria-label="Highlight text in response"
              />
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className="btn btn-sm" onClick={handleDownload}>
            <Download size={13} />
            Save
          </button>
        </div>
      </div>
      <pre className="json-pre">{rendered || '(empty body)'}</pre>
    </div>
  );
}
