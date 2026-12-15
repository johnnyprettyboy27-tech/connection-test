import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { resolveRef } from '../lib/openapi/parser';
import type { JsonSchema, OpenApiDocument } from '../lib/openapi/types';

interface SchemaTreeProps {
  doc: OpenApiDocument;
  schema: JsonSchema;
  name?: string;
  required?: boolean;
  depth?: number;
  isRoot?: boolean;
}

function refShortName(ref?: string): string | null {
  if (!ref) return null;
  const parts = ref.split('/');
  return parts[parts.length - 1] || null;
}

function formatTypeLabel(schema: JsonSchema, refLabel: string | null): string {
  if (refLabel) {
    if (schema.type === 'array') return `array<${refLabel}>`;
    return `${refLabel}`;
  }
  const baseType = Array.isArray(schema.type)
    ? schema.type.join(' | ')
    : schema.type || (schema.properties ? 'object' : schema.items ? 'array' : 'any');
  if (baseType === 'array' && schema.items) {
    const itemRef = refShortName(schema.items.$ref);
    const itemType =
      itemRef ||
      (Array.isArray(schema.items.type) ? schema.items.type.join(' | ') : schema.items.type || 'any');
    return `array<${itemType}>`;
  }
  if (schema.nullable) return `${baseType} | null`;
  return baseType;
}

export function SchemaTree({
  doc,
  schema: rawSchema,
  name,
  required = false,
  depth = 0,
  isRoot = false,
}: SchemaTreeProps) {
  const [expanded, setExpanded] = useState(depth < 2);
  if (!rawSchema || typeof rawSchema !== 'object') return null;

  const refLabel = refShortName(rawSchema.$ref);
  const schema = depth > 8 ? rawSchema : resolveRef(doc, rawSchema);
  const hasProps = Boolean(schema.properties && Object.keys(schema.properties).length > 0);
  const hasItems = Boolean(schema.items);
  const hasComposition = Boolean(schema.allOf || schema.oneOf || schema.anyOf);
  const canExpand = (hasProps || hasItems || hasComposition) && depth < 8;
  const requiredSet = new Set(schema.required || []);

  const metas: string[] = [];
  if (schema.format) metas.push(`format:${schema.format}`);
  if (typeof schema.minLength === 'number') metas.push(`minLen:${schema.minLength}`);
  if (typeof schema.maxLength === 'number') metas.push(`maxLen:${schema.maxLength}`);
  if (typeof schema.minimum === 'number') metas.push(`min:${schema.minimum}`);
  if (typeof schema.maximum === 'number') metas.push(`max:${schema.maximum}`);
  if (schema.pattern) metas.push(`/${schema.pattern}/`);
  if (schema.additionalProperties === false) metas.push('no-extra-props');

  return (
    <div className={isRoot ? 'schema-root' : 'schema-node'}>
      <div className="schema-row">
        <div className="schema-line">
          {canExpand ? (
            <button
              type="button"
              className="schema-toggle"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Collapse schema' : 'Expand schema'}
            >
              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : null}
          {name && <span className="param-name">{name}</span>}
          <span className="schema-type">{formatTypeLabel(schema, refLabel)}</span>
          {required && <span className="req-star">required</span>}
          {schema.deprecated && <span className="pill pill-warn">deprecated</span>}
          {metas.map((m) => (
            <span key={m} className="schema-meta">
              {m}
            </span>
          ))}
        </div>

        {schema.description && (
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            {schema.description}
          </div>
        )}

        {Array.isArray(schema.enum) && schema.enum.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>enum:</span>
            {schema.enum.map((val) => (
              <span key={JSON.stringify(val)} className="schema-meta">
                {JSON.stringify(val)}
              </span>
            ))}
          </div>
        )}

        {canExpand && expanded && (
          <div style={{ marginTop: 4 }}>
            {hasProps &&
              Object.entries(schema.properties!).map(([propName, propSchema]) => (
                <SchemaTree
                  key={propName}
                  doc={doc}
                  name={propName}
                  schema={propSchema}
                  required={requiredSet.has(propName)}
                  depth={depth + 1}
                />
              ))}

            {hasItems && schema.items && (
              <SchemaTree
                doc={doc}
                name="[items]"
                schema={schema.items}
                depth={depth + 1}
              />
            )}

            {schema.allOf?.map((sub, i) => (
              <SchemaTree
                key={`allOf-${i}`}
                doc={doc}
                name={`allOf[${i}]`}
                schema={sub}
                depth={depth + 1}
              />
            ))}
            {schema.oneOf?.map((sub, i) => (
              <SchemaTree
                key={`oneOf-${i}`}
                doc={doc}
                name={`oneOf[${i}]`}
                schema={sub}
                depth={depth + 1}
              />
            ))}
            {schema.anyOf?.map((sub, i) => (
              <SchemaTree
                key={`anyOf-${i}`}
                doc={doc}
                name={`anyOf[${i}]`}
                schema={sub}
                depth={depth + 1}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
