import { resolveRef } from './parser';
import type { JsonSchema, OpenApiDocument } from './types';

export function generateSampleFromSchema(
  doc: OpenApiDocument,
  rawSchema: JsonSchema | undefined,
  depth = 0,
  visited = new Set<string>()
): unknown {
  if (!rawSchema || typeof rawSchema !== 'object' || depth > 8) return undefined;

  if (rawSchema.$ref) {
    if (visited.has(rawSchema.$ref)) return {};
    const nextVisited = new Set(visited);
    nextVisited.add(rawSchema.$ref);
    const resolved = resolveRef(doc, rawSchema);
    return generateSampleFromSchema(doc, resolved, depth + 1, nextVisited);
  }

  if (rawSchema.example !== undefined) return rawSchema.example;
  if (Array.isArray(rawSchema.examples) && rawSchema.examples.length > 0) {
    return rawSchema.examples[0];
  }
  if (rawSchema.const !== undefined) return rawSchema.const;
  if (rawSchema.default !== undefined) return rawSchema.default;
  if (Array.isArray(rawSchema.enum) && rawSchema.enum.length > 0) {
    return rawSchema.enum[0];
  }

  if (Array.isArray(rawSchema.allOf) && rawSchema.allOf.length > 0) {
    const merged: Record<string, unknown> = {};
    for (const part of rawSchema.allOf) {
      const sample = generateSampleFromSchema(doc, part, depth + 1, visited);
      if (sample && typeof sample === 'object' && !Array.isArray(sample)) {
        Object.assign(merged, sample);
      }
    }
    return merged;
  }

  if (Array.isArray(rawSchema.oneOf) && rawSchema.oneOf.length > 0) {
    return generateSampleFromSchema(doc, rawSchema.oneOf[0], depth + 1, visited);
  }
  if (Array.isArray(rawSchema.anyOf) && rawSchema.anyOf.length > 0) {
    return generateSampleFromSchema(doc, rawSchema.anyOf[0], depth + 1, visited);
  }

  const type = Array.isArray(rawSchema.type)
    ? rawSchema.type.find((t) => t !== 'null') || 'string'
    : rawSchema.type || (rawSchema.properties ? 'object' : rawSchema.items ? 'array' : 'string');

  switch (type) {
    case 'object': {
      const out: Record<string, unknown> = {};
      for (const [k, prop] of Object.entries(rawSchema.properties || {})) {
        if (prop.readOnly) continue;
        out[k] = generateSampleFromSchema(doc, prop, depth + 1, visited);
      }
      return out;
    }
    case 'array':
      return rawSchema.items
        ? [generateSampleFromSchema(doc, rawSchema.items, depth + 1, visited)]
        : [];
    case 'integer':
      return typeof rawSchema.minimum === 'number' ? Math.max(1, rawSchema.minimum) : 42;
    case 'number':
      return typeof rawSchema.minimum === 'number' ? rawSchema.minimum : 99.5;
    case 'boolean':
      return true;
    case 'null':
      return null;
    case 'string': {
      if (rawSchema.format === 'email') return 'dev@example.com';
      if (rawSchema.format === 'uri' || rawSchema.format === 'url') return 'https://api.example.com/resource';
      if (rawSchema.format === 'uuid') return '550e8400-e29b-41d4-a716-446655440000';
      if (rawSchema.format === 'date') return '2026-12-15';
      if (rawSchema.format === 'date-time') return '2026-12-15T12:00:00Z';
      if (rawSchema.format === 'ipv4') return '203.0.113.10';
      if (rawSchema.pattern === '^\\d+\\.\\d+\\.\\d+$') return '1.0.0';
      return 'string';
    }
    default:
      return null;
  }
}
