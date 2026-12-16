import { useMemo, useState } from 'react';
import { generateSampleFromSchema } from '../lib/openapi/sample';
import type { OpenApiDocument } from '../lib/openapi/types';
import { JsonViewer } from './JsonViewer';
import { SchemaTree } from './SchemaTree';

interface SchemasViewProps {
  doc: OpenApiDocument;
}

export function SchemasView({ doc }: SchemasViewProps) {
  const schemas = doc.components?.schemas || {};
  const names = Object.keys(schemas);
  const [selected, setSelected] = useState<string>(names[0] || '');
  const activeName = names.includes(selected) ? selected : names[0] || '';
  const activeSchema = activeName ? schemas[activeName] : undefined;

  const sampleJson = useMemo(() => {
    if (!activeSchema) return '';
    return JSON.stringify(generateSampleFromSchema(doc, activeSchema) ?? {}, null, 2);
  }, [doc, activeSchema]);

  if (names.length === 0) {
    return (
      <div className="empty-state">
        <p className="empty-title">No component schemas declared</p>
        <p className="empty-desc">
          This OpenAPI document does not define reusable entries under components.schemas.
        </p>
      </div>
    );
  }

  return (
    <div className="schemas-grid">
      <div className="schemas-list">
        <div className="section-title" style={{ padding: '2px 6px 8px' }}>
          components.schemas ({names.length})
        </div>
        {names.map((name) => (
          <button
            key={name}
            type="button"
            className={`schema-item-btn ${name === activeName ? 'active' : ''}`}
            onClick={() => setSelected(name)}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="pane-scroll">
        {activeSchema && (
          <div style={{ maxWidth: 820 }}>
            <div style={{ marginBottom: 14 }}>
              <span className="pill pill-info mono">#/components/schemas/{activeName}</span>
              <h2 style={{ margin: '8px 0 4px', fontSize: 20, fontFamily: 'var(--font-mono)' }}>
                {activeName}
              </h2>
              {activeSchema.description && (
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>
                  {activeSchema.description}
                </p>
              )}
            </div>

            <div className="card-box">
              <h3 className="section-title" style={{ marginBottom: 10 }}>
                Schema Structure
              </h3>
              <SchemaTree doc={doc} schema={activeSchema} isRoot />
            </div>

            <div className="section">
              <h3 className="section-title" style={{ marginBottom: 8 }}>
                Generated Sample JSON
              </h3>
              <JsonViewer text={sampleJson} isJson filename={`${activeName}.sample.json`} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
