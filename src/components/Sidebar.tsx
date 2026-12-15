import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  FileJson,
  LayoutDashboard,
  Search,
} from 'lucide-react';
import type { EndpointItem, HttpMethod, ParsedSpec } from '../lib/openapi/types';

export type WorkspaceView = 'endpoint' | 'overview' | 'schemas' | 'history';

interface SidebarProps {
  spec: ParsedSpec;
  view: WorkspaceView;
  onChangeView: (v: WorkspaceView) => void;
  selectedEndpointId: string | null;
  onSelectEndpoint: (ep: EndpointItem) => void;
  historyCount: number;
}

const FILTER_METHODS: Array<HttpMethod | 'all'> = ['all', 'get', 'post', 'put', 'patch', 'delete'];

export function Sidebar({
  spec,
  view,
  onChangeView,
  selectedEndpointId,
  onSelectEndpoint,
  historyCount,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<HttpMethod | 'all'>('all');
  const [collapsedTags, setCollapsedTags] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return spec.endpoints.filter((ep) => {
      if (methodFilter !== 'all' && ep.method !== methodFilter) return false;
      if (!q) return true;
      return (
        ep.path.toLowerCase().includes(q) ||
        ep.summary.toLowerCase().includes(q) ||
        ep.tag.toLowerCase().includes(q) ||
        (ep.operationId || '').toLowerCase().includes(q)
      );
    });
  }, [spec.endpoints, search, methodFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, EndpointItem[]>();
    for (const tag of spec.tags) {
      map.set(tag.name, []);
    }
    for (const ep of filtered) {
      if (!map.has(ep.tag)) map.set(ep.tag, []);
      map.get(ep.tag)!.push(ep);
    }
    return Array.from(map.entries()).filter(([, items]) => items.length > 0);
  }, [spec.tags, filtered]);

  const schemaCount = Object.keys(spec.doc.components?.schemas || {}).length;

  const toggleTag = (tag: string) => {
    setCollapsedTags((prev) => ({ ...prev, [tag]: !prev[tag] }));
  };

  return (
    <aside className="pane sidebar">
      <div className="sidebar-nav">
        <button
          type="button"
          className={`sidebar-nav-btn ${view === 'overview' ? 'active' : ''}`}
          onClick={() => onChangeView('overview')}
        >
          <LayoutDashboard size={14} />
          <span>Overview</span>
        </button>
        <button
          type="button"
          className={`sidebar-nav-btn ${view === 'schemas' ? 'active' : ''}`}
          onClick={() => onChangeView('schemas')}
        >
          <FileJson size={14} />
          <span>Schemas ({schemaCount})</span>
        </button>
        <button
          type="button"
          className={`sidebar-nav-btn ${view === 'history' ? 'active' : ''}`}
          onClick={() => onChangeView('history')}
        >
          <Clock size={14} />
          <span>History ({historyCount})</span>
        </button>
      </div>

      <div className="sidebar-search">
        <div className="search-box">
          <Search size={13} color="var(--text-muted)" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter endpoints..."
            aria-label="Filter endpoints"
          />
        </div>
        <div className="method-filters" role="group" aria-label="Filter by HTTP method">
          {FILTER_METHODS.map((m) => (
            <button
              key={m}
              type="button"
              className={`filter-chip ${methodFilter === m ? 'active' : ''}`}
              onClick={() => setMethodFilter(m)}
            >
              {m.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="sidebar-list">
        {grouped.length === 0 ? (
          <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5 }}>
            No endpoints match your filter.
          </div>
        ) : (
          grouped.map(([tag, items]) => {
            const isCollapsed = Boolean(collapsedTags[tag]);
            return (
              <div key={tag} className="tag-group">
                <button
                  type="button"
                  className="tag-header"
                  onClick={() => toggleTag(tag)}
                >
                  {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <span>{tag}</span>
                  <span className="tag-count">{items.length}</span>
                </button>
                {!isCollapsed &&
                  items.map((ep) => {
                    const active = view === 'endpoint' && ep.id === selectedEndpointId;
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        className={`endpoint-row ${active ? 'active' : ''}`}
                        onClick={() => {
                          onSelectEndpoint(ep);
                          onChangeView('endpoint');
                        }}
                      >
                        <span className={`method-badge m-${ep.method}`}>{ep.method}</span>
                        <div className="endpoint-row-body">
                          <div className={`endpoint-row-path ${ep.deprecated ? 'deprecated' : ''}`}>
                            {ep.path}
                          </div>
                          <div className="endpoint-row-summary">{ep.summary}</div>
                        </div>
                      </button>
                    );
                  })}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
