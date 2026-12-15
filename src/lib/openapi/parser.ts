import YAML from 'yaml';
import {
  HTTP_METHODS,
  type EndpointItem,
  type HttpMethod,
  type JsonSchema,
  type OpenApiDocument,
  type OpenApiOperation,
  type OpenApiParameter,
  type OpenApiRequestBody,
  type OpenApiResponseObject,
  type OpenApiSecurityScheme,
  type ParsedSpec,
  type SpecDiagnostic,
} from './types';

export function resolvePointer(doc: unknown, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined;
  const parts = ref
    .slice(2)
    .split('/')
    .map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'));
  let current: unknown = doc;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return current;
}

export function resolveRef<T>(doc: OpenApiDocument, obj: T, maxDepth = 12): T {
  let current: unknown = obj;
  const seen = new Set<string>();
  for (let i = 0; i < maxDepth; i++) {
    if (
      current &&
      typeof current === 'object' &&
      '$ref' in current &&
      typeof (current as { $ref?: unknown }).$ref === 'string'
    ) {
      const ref = (current as { $ref: string }).$ref;
      if (seen.has(ref)) return current as T;
      seen.add(ref);
      const target = resolvePointer(doc, ref);
      if (target === undefined) return current as T;
      current = target;
    } else {
      break;
    }
  }
  return current as T;
}

function convertSwagger2ToOpenApi3(raw: Record<string, unknown>): OpenApiDocument {
  const schemes = Array.isArray(raw.schemes) && raw.schemes.length > 0 ? raw.schemes : ['https'];
  const host = typeof raw.host === 'string' ? raw.host : '';
  const basePath = typeof raw.basePath === 'string' ? raw.basePath : '';
  const servers = host
    ? [{ url: `${String(schemes[0])}://${host}${basePath === '/' ? '' : basePath}` }]
    : basePath
      ? [{ url: basePath }]
      : [];

  const paths: Record<string, Record<string, unknown>> = {};
  const rawPaths = (raw.paths || {}) as Record<string, Record<string, unknown>>;
  for (const [pathKey, item] of Object.entries(rawPaths)) {
    if (!item || typeof item !== 'object') continue;
    const outItem: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(item)) {
      if (!HTTP_METHODS.includes(k as HttpMethod) || !v || typeof v !== 'object') {
        outItem[k] = v;
        continue;
      }
      const op = { ...(v as Record<string, unknown>) };
      const params = Array.isArray(op.parameters) ? (op.parameters as Array<Record<string, unknown>>) : [];
      const newParams: Array<Record<string, unknown>> = [];
      for (const p of params) {
        if (p.in === 'body' && p.schema) {
          const consumes = Array.isArray(op.consumes)
            ? (op.consumes as string[])
            : Array.isArray(raw.consumes)
              ? (raw.consumes as string[])
              : ['application/json'];
          op.requestBody = {
            description: p.description,
            required: Boolean(p.required),
            content: {
              [consumes[0] || 'application/json']: {
                schema: rewriteSwaggerRefs(p.schema),
              },
            },
          };
        } else {
          const { type, format, items, enum: enumVal, default: defVal, ...rest } = p;
          newParams.push({
            ...rest,
            schema: p.schema
              ? rewriteSwaggerRefs(p.schema)
              : {
                  ...(type ? { type } : {}),
                  ...(format ? { format } : {}),
                  ...(items ? { items: rewriteSwaggerRefs(items) } : {}),
                  ...(enumVal ? { enum: enumVal } : {}),
                  ...(defVal !== undefined ? { default: defVal } : {}),
                },
          });
        }
      }
      op.parameters = newParams;

      const responses: Record<string, unknown> = {};
      const rawResponses = (op.responses || {}) as Record<string, Record<string, unknown>>;
      const produces = Array.isArray(op.produces)
        ? (op.produces as string[])
        : Array.isArray(raw.produces)
          ? (raw.produces as string[])
          : ['application/json'];
      for (const [code, resp] of Object.entries(rawResponses)) {
        if (resp && typeof resp === 'object' && resp.schema) {
          responses[code] = {
            description: resp.description || '',
            content: {
              [produces[0] || 'application/json']: {
                schema: rewriteSwaggerRefs(resp.schema),
              },
            },
          };
        } else {
          responses[code] = resp;
        }
      }
      op.responses = responses;
      outItem[k] = op;
    }
    paths[pathKey] = outItem;
  }

  const securityDefinitions = (raw.securityDefinitions || {}) as Record<string, Record<string, unknown>>;
  const securitySchemes: Record<string, OpenApiSecurityScheme> = {};
  for (const [name, def] of Object.entries(securityDefinitions)) {
    if (def.type === 'basic') {
      securitySchemes[name] = { type: 'http', scheme: 'basic', description: def.description as string };
    } else if (def.type === 'apiKey') {
      securitySchemes[name] = {
        type: 'apiKey',
        in: (def.in as 'header' | 'query') || 'header',
        name: String(def.name || 'X-API-Key'),
        description: def.description as string,
      };
    }
  }

  return {
    openapi: '3.0.3',
    info: (raw.info as OpenApiDocument['info']) || { title: 'Swagger 2.0 API', version: '1.0.0' },
    servers,
    tags: raw.tags as OpenApiDocument['tags'],
    paths,
    components: {
      schemas: rewriteSwaggerRefs(raw.definitions || {}) as Record<string, JsonSchema>,
      securitySchemes,
    },
    security: raw.security as OpenApiDocument['security'],
  };
}

function rewriteSwaggerRefs(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(rewriteSwaggerRefs);
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === '$ref' && typeof v === 'string' && v.startsWith('#/definitions/')) {
      out[k] = v.replace('#/definitions/', '#/components/schemas/');
    } else {
      out[k] = rewriteSwaggerRefs(v);
    }
  }
  return out;
}

function collectRefs(value: unknown, path: string, out: Array<{ ref: string; path: string }>) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => collectRefs(item, `${path}[${idx}]`, out));
    return;
  }
  const rec = value as Record<string, unknown>;
  if (typeof rec.$ref === 'string') {
    out.push({ ref: rec.$ref, path: `${path}.$ref` });
  }
  for (const [k, v] of Object.entries(rec)) {
    collectRefs(v, path ? `${path}.${k}` : k, out);
  }
}

export function lintSpec(doc: OpenApiDocument, endpoints: EndpointItem[]): SpecDiagnostic[] {
  const issues: SpecDiagnostic[] = [];

  if (!doc.openapi || (!doc.openapi.startsWith('3.0') && !doc.openapi.startsWith('3.1'))) {
    issues.push({
      severity: 'warning',
      code: 'OPENAPI_VERSION',
      path: 'openapi',
      message: `Expected OpenAPI 3.0.x or 3.1.x, got "${doc.openapi || 'missing'}".`,
    });
  }

  if (!doc.info?.title) {
    issues.push({
      severity: 'error',
      code: 'MISSING_TITLE',
      path: 'info.title',
      message: 'Specification is missing info.title.',
    });
  }

  if (!doc.info?.version) {
    issues.push({
      severity: 'warning',
      code: 'MISSING_VERSION',
      path: 'info.version',
      message: 'Specification is missing info.version.',
    });
  }

  if (!doc.servers || doc.servers.length === 0) {
    issues.push({
      severity: 'warning',
      code: 'NO_SERVERS',
      path: 'servers',
      message: 'No servers declared. Requests will default to the current origin unless you supply a custom server URL.',
    });
  }

  const refs: Array<{ ref: string; path: string }> = [];
  collectRefs(doc, '', refs);
  for (const entry of refs) {
    if (entry.ref.startsWith('#/') && resolvePointer(doc, entry.ref) === undefined) {
      issues.push({
        severity: 'error',
        code: 'BROKEN_REF',
        path: entry.path,
        message: `Unresolved $ref pointer: "${entry.ref}".`,
      });
    }
  }

  const seenOpIds = new Map<string, string>();
  for (const ep of endpoints) {
    const loc = `${ep.method.toUpperCase()} ${ep.path}`;

    if (ep.operationId) {
      if (seenOpIds.has(ep.operationId)) {
        issues.push({
          severity: 'warning',
          code: 'DUPLICATE_OPERATION_ID',
          path: loc,
          message: `Duplicate operationId "${ep.operationId}" (also used in ${seenOpIds.get(ep.operationId)}).`,
        });
      } else {
        seenOpIds.set(ep.operationId, loc);
      }
    }

    // Verify all {param} placeholders in path exist as path parameters
    const pathTokens = Array.from(ep.path.matchAll(/\{([^}]+)\}/g)).map((m) => m[1]);
    const declaredPathParams = new Set(
      ep.parameters.filter((p) => p.in === 'path').map((p) => p.name)
    );
    for (const token of pathTokens) {
      if (!declaredPathParams.has(token)) {
        issues.push({
          severity: 'error',
          code: 'MISSING_PATH_PARAM',
          path: loc,
          message: `Path variable "{${token}}" is not declared in parameters with in: "path".`,
        });
      }
    }

    if (Object.keys(ep.responses).length === 0) {
      issues.push({
        severity: 'warning',
        code: 'NO_RESPONSES',
        path: loc,
        message: 'Operation does not declare any response status codes.',
      });
    }

    if (!ep.summary && !ep.description) {
      issues.push({
        severity: 'info',
        code: 'MISSING_DESCRIPTION',
        path: loc,
        message: 'Consider adding a summary or description for better documentation.',
      });
    }
  }

  return issues;
}

export function parseOpenApiSpec(rawText: string): ParsedSpec {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Specification input is empty.');
  }

  let parsed: unknown;
  let format: 'json' | 'yaml' = 'json';

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      parsed = JSON.parse(trimmed);
      format = 'json';
    } catch (jsonErr) {
      try {
        parsed = YAML.parse(trimmed);
        format = 'yaml';
      } catch {
        throw new Error(
          `Failed to parse JSON: ${jsonErr instanceof Error ? jsonErr.message : 'Invalid syntax'}`
        );
      }
    }
  } else {
    try {
      parsed = YAML.parse(trimmed);
      format = 'yaml';
    } catch (yamlErr) {
      throw new Error(
        `Failed to parse YAML: ${yamlErr instanceof Error ? yamlErr.message : 'Invalid syntax'}`
      );
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Specification root must be an object.');
  }

  const root = parsed as Record<string, unknown>;
  let doc: OpenApiDocument;
  let convertedFromSwagger2 = false;
  let sourceVersion = '';

  if (root.swagger === '2.0') {
    convertedFromSwagger2 = true;
    sourceVersion = 'Swagger 2.0 (converted to 3.0.3)';
    doc = convertSwagger2ToOpenApi3(root);
  } else if (typeof root.openapi === 'string') {
    sourceVersion = `OpenAPI ${root.openapi}`;
    if (!root.paths || typeof root.paths !== 'object') {
      throw new Error('OpenAPI document is missing a valid "paths" object.');
    }
    doc = {
      ...(root as unknown as OpenApiDocument),
      info: (root.info as OpenApiDocument['info']) || { title: 'Untitled API', version: '0.0.0' },
      paths: root.paths as Record<string, Record<string, unknown>>,
    };
  } else {
    throw new Error('Document must declare either "openapi": "3.x.x" or "swagger": "2.0".');
  }

  const endpoints: EndpointItem[] = [];
  const tagCounts = new Map<string, number>();

  for (const [pathKey, pathItemRaw] of Object.entries(doc.paths || {})) {
    if (!pathItemRaw || typeof pathItemRaw !== 'object') continue;
    const sharedParamsRaw = Array.isArray(pathItemRaw.parameters)
      ? (pathItemRaw.parameters as OpenApiParameter[])
      : [];

    for (const method of HTTP_METHODS) {
      const opRaw = pathItemRaw[method];
      if (!opRaw || typeof opRaw !== 'object') continue;
      const op = opRaw as OpenApiOperation;

      const combinedParams: OpenApiParameter[] = [];
      const seenParamKeys = new Set<string>();
      const allParams = [...(op.parameters || []), ...sharedParamsRaw];
      for (const pRaw of allParams) {
        const p = resolveRef(doc, pRaw);
        if (!p || !p.name || !p.in) continue;
        const key = `${p.in}:${p.name}`;
        if (seenParamKeys.has(key)) continue;
        seenParamKeys.add(key);
        combinedParams.push(p);
      }

      const resolvedRequestBody = op.requestBody
        ? resolveRef<OpenApiRequestBody>(doc, op.requestBody)
        : undefined;

      const resolvedResponses: Record<string, OpenApiResponseObject> = {};
      for (const [code, rRaw] of Object.entries(op.responses || {})) {
        resolvedResponses[code] = resolveRef<OpenApiResponseObject>(doc, rRaw);
      }

      const opTags = Array.isArray(op.tags) && op.tags.length > 0 ? op.tags : ['Default'];
      const primaryTag = opTags[0];
      tagCounts.set(primaryTag, (tagCounts.get(primaryTag) || 0) + 1);

      endpoints.push({
        id: `${method.toUpperCase()} ${pathKey}`,
        method,
        path: pathKey,
        tag: primaryTag,
        tags: opTags,
        summary: op.summary || op.operationId || pathKey,
        description: op.description || '',
        operationId: op.operationId,
        deprecated: Boolean(op.deprecated),
        parameters: combinedParams,
        requestBody: resolvedRequestBody,
        responses: resolvedResponses,
        security: op.security ?? doc.security,
      });
    }
  }

  const tagDescriptions = new Map<string, string>();
  for (const t of doc.tags || []) {
    if (t.name) tagDescriptions.set(t.name, t.description || '');
  }

  const orderedTagNames: string[] = [];
  for (const t of doc.tags || []) {
    if (t.name && tagCounts.has(t.name)) orderedTagNames.push(t.name);
  }
  for (const name of tagCounts.keys()) {
    if (!orderedTagNames.includes(name)) orderedTagNames.push(name);
  }

  const tags = orderedTagNames.map((name) => ({
    name,
    description: tagDescriptions.get(name) || '',
    count: tagCounts.get(name) || 0,
  }));

  const diagnostics = lintSpec(doc, endpoints);

  return {
    doc,
    rawText,
    format,
    sourceVersion,
    convertedFromSwagger2,
    endpoints,
    tags,
    servers: doc.servers || [],
    securitySchemes: doc.components?.securitySchemes || {},
    diagnostics,
  };
}

export function convertFormat(rawText: string, target: 'json' | 'yaml'): string {
  const trimmed = rawText.trim();
  const obj = trimmed.startsWith('{') || trimmed.startsWith('[') ? JSON.parse(trimmed) : YAML.parse(trimmed);
  if (target === 'json') return JSON.stringify(obj, null, 2);
  return YAML.stringify(obj, { indent: 2 });
}
