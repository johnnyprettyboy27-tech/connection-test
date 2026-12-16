import { resolveRef } from './parser';
import type {
  EndpointItem,
  JsonSchema,
  OpenApiDocument,
  SchemaValidationResult,
  ValidationIssue,
} from './types';

const FORMAT_TESTS: Record<string, (val: string) => boolean> = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  uri: (v) => {
    try {
      new URL(v);
      return true;
    } catch {
      return false;
    }
  },
  url: (v) => {
    try {
      new URL(v);
      return true;
    } catch {
      return false;
    }
  },
  uuid: (v) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v),
  date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)),
  'date-time': (v) =>
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(v) &&
    !Number.isNaN(Date.parse(v)),
  ipv4: (v) =>
    /^(\d{1,3}\.){3}\d{1,3}$/.test(v) &&
    v.split('.').every((n) => Number(n) >= 0 && Number(n) <= 255),
};

function getJsonType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function matchesType(value: unknown, expected: string): boolean {
  if (expected === 'null') return value === null;
  if (expected === 'array') return Array.isArray(value);
  if (expected === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  if (expected === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (expected === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (expected === 'boolean') return typeof value === 'boolean';
  if (expected === 'string') return typeof value === 'string';
  return true;
}

export function validateValueAgainstSchema(
  doc: OpenApiDocument,
  value: unknown,
  rawSchema: JsonSchema,
  path = '$',
  issues: ValidationIssue[] = [],
  depth = 0
): ValidationIssue[] {
  if (!rawSchema || typeof rawSchema !== 'object' || depth > 24) return issues;

  const schema = resolveRef(doc, rawSchema);
  if (!schema || typeof schema !== 'object') return issues;

  // Composition keywords
  if (Array.isArray(schema.allOf)) {
    for (const sub of schema.allOf) {
      validateValueAgainstSchema(doc, value, sub, path, issues, depth + 1);
    }
  }

  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    const matchCount = schema.oneOf.filter((sub) => {
      const subIssues: ValidationIssue[] = [];
      validateValueAgainstSchema(doc, value, sub, path, subIssues, depth + 1);
      return subIssues.filter((i) => i.severity === 'error').length === 0;
    }).length;
    if (matchCount !== 1) {
      issues.push({
        path,
        severity: 'error',
        rule: 'oneOf',
        message: `Expected value to match exactly 1 branch of oneOf, matched ${matchCount}.`,
      });
    }
  }

  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
    const anyMatch = schema.anyOf.some((sub) => {
      const subIssues: ValidationIssue[] = [];
      validateValueAgainstSchema(doc, value, sub, path, subIssues, depth + 1);
      return subIssues.filter((i) => i.severity === 'error').length === 0;
    });
    if (!anyMatch) {
      issues.push({
        path,
        severity: 'error',
        rule: 'anyOf',
        message: 'Value did not match any schema option in anyOf.',
      });
    }
  }

  if (schema.not) {
    const subIssues: ValidationIssue[] = [];
    validateValueAgainstSchema(doc, value, schema.not, path, subIssues, depth + 1);
    if (subIssues.filter((i) => i.severity === 'error').length === 0) {
      issues.push({
        path,
        severity: 'error',
        rule: 'not',
        message: 'Value must not match the excluded "not" schema.',
      });
    }
  }

  // Null handling (OpenAPI 3.0 nullable & 3.1 type array)
  if (value === null && schema.nullable === true) return issues;

  if (schema.type) {
    const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
    const ok = allowedTypes.some((t) => matchesType(value, t));
    if (!ok) {
      issues.push({
        path,
        severity: 'error',
        rule: 'type',
        message: `Expected type ${allowedTypes.join(' | ')}, received ${getJsonType(value)}.`,
        expected: allowedTypes.join(' | '),
        received: getJsonType(value),
      });
      return issues;
    }
  }

  if (schema.const !== undefined && JSON.stringify(value) !== JSON.stringify(schema.const)) {
    issues.push({
      path,
      severity: 'error',
      rule: 'const',
      message: `Expected constant value ${JSON.stringify(schema.const)}, received ${JSON.stringify(value)}.`,
      expected: JSON.stringify(schema.const),
      received: JSON.stringify(value),
    });
  }

  if (Array.isArray(schema.enum)) {
    const matched = schema.enum.some((opt) => JSON.stringify(opt) === JSON.stringify(value));
    if (!matched) {
      issues.push({
        path,
        severity: 'error',
        rule: 'enum',
        message: `Value ${JSON.stringify(value)} is not in enum [${schema.enum.map((e) => JSON.stringify(e)).join(', ')}].`,
        expected: schema.enum.map((e) => JSON.stringify(e)).join(' | '),
        received: JSON.stringify(value),
      });
    }
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      issues.push({
        path,
        severity: 'error',
        rule: 'minLength',
        message: `String length ${value.length} is shorter than minimum ${schema.minLength}.`,
      });
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      issues.push({
        path,
        severity: 'error',
        rule: 'maxLength',
        message: `String length ${value.length} exceeds maximum ${schema.maxLength}.`,
      });
    }
    if (typeof schema.pattern === 'string') {
      try {
        if (!new RegExp(schema.pattern).test(value)) {
          issues.push({
            path,
            severity: 'error',
            rule: 'pattern',
            message: `Value "${value}" does not match pattern /${schema.pattern}/.`,
            expected: schema.pattern,
            received: value,
          });
        }
      } catch {
        // Ignore invalid regex from untrusted specs
      }
    }
    if (typeof schema.format === 'string' && FORMAT_TESTS[schema.format]) {
      if (!FORMAT_TESTS[schema.format](value)) {
        issues.push({
          path,
          severity: 'error',
          rule: 'format',
          message: `Value "${value}" is not a valid "${schema.format}" format.`,
          expected: schema.format,
          received: value,
        });
      }
    }
  }

  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number') {
      if (schema.exclusiveMinimum === true ? value <= schema.minimum : value < schema.minimum) {
        issues.push({
          path,
          severity: 'error',
          rule: 'minimum',
          message: `Number ${value} is below minimum ${schema.minimum}.`,
        });
      }
    }
    if (typeof schema.exclusiveMinimum === 'number' && value <= schema.exclusiveMinimum) {
      issues.push({
        path,
        severity: 'error',
        rule: 'exclusiveMinimum',
        message: `Number ${value} must be greater than ${schema.exclusiveMinimum}.`,
      });
    }
    if (typeof schema.maximum === 'number') {
      if (schema.exclusiveMaximum === true ? value >= schema.maximum : value > schema.maximum) {
        issues.push({
          path,
          severity: 'error',
          rule: 'maximum',
          message: `Number ${value} exceeds maximum ${schema.maximum}.`,
        });
      }
    }
    if (typeof schema.exclusiveMaximum === 'number' && value >= schema.exclusiveMaximum) {
      issues.push({
        path,
        severity: 'error',
        rule: 'exclusiveMaximum',
        message: `Number ${value} must be less than ${schema.exclusiveMaximum}.`,
      });
    }
    if (typeof schema.multipleOf === 'number' && schema.multipleOf > 0) {
      const rem = Math.abs(value / schema.multipleOf - Math.round(value / schema.multipleOf));
      if (rem > 1e-8) {
        issues.push({
          path,
          severity: 'error',
          rule: 'multipleOf',
          message: `Number ${value} is not a multiple of ${schema.multipleOf}.`,
        });
      }
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      issues.push({
        path,
        severity: 'error',
        rule: 'minItems',
        message: `Array has ${value.length} item(s), minimum is ${schema.minItems}.`,
      });
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      issues.push({
        path,
        severity: 'error',
        rule: 'maxItems',
        message: `Array has ${value.length} item(s), maximum is ${schema.maxItems}.`,
      });
    }
    if (schema.uniqueItems) {
      const seen = new Set<string>();
      for (const item of value) {
        const key = JSON.stringify(item);
        if (seen.has(key)) {
          issues.push({
            path,
            severity: 'error',
            rule: 'uniqueItems',
            message: `Array contains duplicate item ${key}.`,
          });
          break;
        }
        seen.add(key);
      }
    }
    if (schema.items) {
      value.forEach((item, idx) => {
        validateValueAgainstSchema(doc, item, schema.items as JsonSchema, `${path}[${idx}]`, issues, depth + 1);
      });
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const props = schema.properties || {};

    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!(reqKey in obj) || obj[reqKey] === undefined) {
          issues.push({
            path: `${path}.${reqKey}`,
            severity: 'error',
            rule: 'required',
            message: `Missing required property "${reqKey}".`,
          });
        }
      }
    }

    for (const [k, propSchema] of Object.entries(props)) {
      if (k in obj && obj[k] !== undefined) {
        validateValueAgainstSchema(doc, obj[k], propSchema, `${path}.${k}`, issues, depth + 1);
      }
    }

    for (const k of Object.keys(obj)) {
      if (!(k in props)) {
        if (schema.additionalProperties === false) {
          issues.push({
            path: `${path}.${k}`,
            severity: 'error',
            rule: 'additionalProperties',
            message: `Unexpected property "${k}" is disallowed by additionalProperties: false.`,
          });
        } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
          validateValueAgainstSchema(
            doc,
            obj[k],
            schema.additionalProperties,
            `${path}.${k}`,
            issues,
            depth + 1
          );
        }
      }
    }
  }

  return issues;
}

export function findResponseSpec(endpoint: EndpointItem, statusCode: number) {
  const exact = String(statusCode);
  if (endpoint.responses[exact]) {
    return { key: exact, response: endpoint.responses[exact] };
  }
  const wildcard = `${Math.floor(statusCode / 100)}XX`;
  if (endpoint.responses[wildcard]) {
    return { key: wildcard, response: endpoint.responses[wildcard] };
  }
  const wildcardLower = `${Math.floor(statusCode / 100)}xx`;
  if (endpoint.responses[wildcardLower]) {
    return { key: wildcardLower, response: endpoint.responses[wildcardLower] };
  }
  if (endpoint.responses.default) {
    return { key: 'default', response: endpoint.responses.default };
  }
  return null;
}

export function validateApiResponse(
  doc: OpenApiDocument,
  endpoint: EndpointItem,
  status: number,
  headers: Record<string, string>,
  bodyJson: unknown,
  isJson: boolean
): SchemaValidationResult {
  const matched = findResponseSpec(endpoint, status);
  const issues: ValidationIssue[] = [];

  if (!matched) {
    return {
      valid: false,
      schemaUsed: false,
      issues: [
        {
          path: 'status',
          severity: 'warning',
          rule: 'undocumented-status',
          message: `Status ${status} is not documented in this operation's responses (${Object.keys(endpoint.responses).join(', ') || 'none'}).`,
        },
      ],
      summary: `Undocumented status ${status}`,
    };
  }

  const content = matched.response.content;
  if (!content || Object.keys(content).length === 0) {
    return {
      valid: true,
      matchedStatus: matched.key,
      schemaUsed: false,
      issues: [],
      summary: `Matches documented status ${matched.key} (no body schema)`,
    };
  }

  const actualContentType = (headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const mediaEntry =
    (actualContentType && content[actualContentType]) ||
    content['application/json'] ||
    Object.values(content)[0];
  const expectedMediaType =
    (actualContentType && content[actualContentType] ? actualContentType : undefined) ||
    (content['application/json'] ? 'application/json' : Object.keys(content)[0]);

  if (actualContentType && expectedMediaType && actualContentType !== expectedMediaType) {
    issues.push({
      path: 'headers.content-type',
      severity: 'warning',
      rule: 'content-type',
      message: `Expected Content-Type "${expectedMediaType}", received "${actualContentType}".`,
      expected: expectedMediaType,
      received: actualContentType,
    });
  }

  if (!mediaEntry?.schema) {
    return {
      valid: issues.filter((i) => i.severity === 'error').length === 0,
      matchedStatus: matched.key,
      contentType: actualContentType || expectedMediaType,
      schemaUsed: false,
      issues,
      summary: `Status ${matched.key} matched (no schema declared)`,
    };
  }

  if (expectedMediaType.includes('json') && !isJson) {
    issues.push({
      path: '$',
      severity: 'error',
      rule: 'json-parse',
      message: 'Expected a valid JSON response body, but parsing failed.',
    });
  } else {
    validateValueAgainstSchema(doc, bodyJson, mediaEntry.schema, '$', issues);
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    valid: errorCount === 0,
    matchedStatus: matched.key,
    contentType: actualContentType || expectedMediaType,
    schemaUsed: true,
    issues,
    summary:
      errorCount === 0
        ? warnCount > 0
          ? `Contract valid (${warnCount} warning${warnCount === 1 ? '' : 's'})`
          : `Matches ${matched.key} schema`
        : `${errorCount} schema mismatch${errorCount === 1 ? '' : 'es'}`,
  };
}
