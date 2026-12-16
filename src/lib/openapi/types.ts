export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'head' | 'options';

export const HTTP_METHODS: HttpMethod[] = [
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'head',
  'options',
];

export interface OpenApiServer {
  url: string;
  description?: string;
}

export interface OpenApiParameter {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  description?: string;
  required?: boolean;
  deprecated?: boolean;
  schema?: JsonSchema;
  example?: unknown;
}

export interface JsonSchema {
  $ref?: string;
  type?: string | string[];
  format?: string;
  title?: string;
  description?: string;
  default?: unknown;
  example?: unknown;
  examples?: unknown[];
  enum?: unknown[];
  const?: unknown;
  nullable?: boolean;
  required?: string[];
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number | boolean;
  exclusiveMaximum?: number | boolean;
  multipleOf?: number;
  allOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  anyOf?: JsonSchema[];
  not?: JsonSchema;
  readOnly?: boolean;
  writeOnly?: boolean;
  deprecated?: boolean;
  [key: string]: unknown;
}

export interface OpenApiMediaType {
  schema?: JsonSchema;
  example?: unknown;
  examples?: Record<string, { value?: unknown; summary?: string }>;
}

export interface OpenApiRequestBody {
  description?: string;
  required?: boolean;
  content?: Record<string, OpenApiMediaType>;
}

export interface OpenApiResponseObject {
  description?: string;
  content?: Record<string, OpenApiMediaType>;
  headers?: Record<string, { description?: string; schema?: JsonSchema }>;
}

export interface OpenApiSecurityScheme {
  type: 'http' | 'apiKey' | 'oauth2' | 'openIdConnect';
  scheme?: string;
  bearerFormat?: string;
  in?: 'header' | 'query' | 'cookie';
  name?: string;
  description?: string;
}

export interface OpenApiOperation {
  operationId?: string;
  summary?: string;
  description?: string;
  tags?: string[];
  deprecated?: boolean;
  parameters?: OpenApiParameter[];
  requestBody?: OpenApiRequestBody;
  responses?: Record<string, OpenApiResponseObject>;
  security?: Array<Record<string, string[]>>;
}

export interface OpenApiDocument {
  openapi: string;
  info: {
    title: string;
    version: string;
    summary?: string;
    description?: string;
    contact?: { name?: string; email?: string; url?: string };
    license?: { name?: string; url?: string };
  };
  servers?: OpenApiServer[];
  tags?: Array<{ name: string; description?: string }>;
  paths: Record<string, Record<string, unknown>>;
  components?: {
    schemas?: Record<string, JsonSchema>;
    parameters?: Record<string, OpenApiParameter>;
    responses?: Record<string, OpenApiResponseObject>;
    requestBodies?: Record<string, OpenApiRequestBody>;
    securitySchemes?: Record<string, OpenApiSecurityScheme>;
  };
  security?: Array<Record<string, string[]>>;
}

export interface EndpointItem {
  id: string;
  method: HttpMethod;
  path: string;
  tag: string;
  tags: string[];
  summary: string;
  description: string;
  operationId?: string;
  deprecated: boolean;
  parameters: OpenApiParameter[];
  requestBody?: OpenApiRequestBody;
  responses: Record<string, OpenApiResponseObject>;
  security?: Array<Record<string, string[]>>;
}

export interface SpecDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  path: string;
  message: string;
}

export interface ParsedSpec {
  doc: OpenApiDocument;
  rawText: string;
  format: 'json' | 'yaml';
  sourceVersion: string;
  convertedFromSwagger2: boolean;
  endpoints: EndpointItem[];
  tags: Array<{ name: string; description: string; count: number }>;
  servers: OpenApiServer[];
  securitySchemes: Record<string, OpenApiSecurityScheme>;
  diagnostics: SpecDiagnostic[];
}

export interface ValidationIssue {
  path: string;
  severity: 'error' | 'warning';
  rule: string;
  message: string;
  expected?: string;
  received?: string;
}

export interface SchemaValidationResult {
  valid: boolean;
  matchedStatus?: string;
  contentType?: string;
  schemaUsed: boolean;
  issues: ValidationIssue[];
  summary: string;
}

export interface OAuth2Config {
  grantType: 'authorization_code' | 'client_credentials';
  authUrl: string;
  tokenUrl: string;
  revokeUrl: string;
  introspectUrl: string;
  clientId: string;
  clientSecret: string;
  scope: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number | null;
}

export interface AuthConfig {
  mode: 'none' | 'bearer' | 'apiKey' | 'basic' | 'oauth2';
  bearerToken: string;
  apiKeyName: string;
  apiKeyValue: string;
  apiKeyIn: 'header' | 'query';
  basicUser: string;
  basicPass: string;
  oauth2: OAuth2Config;
}

export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  description?: string;
  required?: boolean;
  enumValues?: string[];
  placeholder?: string;
}

export interface TestResponse {
  ok: boolean;
  status: number;
  statusText: string;
  url: string;
  method: HttpMethod;
  durationMs: number;
  sizeBytes: number;
  headers: Record<string, string>;
  bodyText: string;
  bodyJson: unknown;
  isJson: boolean;
  usedProxy: boolean;
  truncated?: boolean;
  timestamp: string;
  networkError?: string;
  validation?: SchemaValidationResult;
}

export interface CustomAssertion {
  id: string;
  label: string;
  kind: 'status-equals' | 'status-2xx' | 'latency-lt' | 'json-path-exists' | 'json-path-equals';
  target: string;
  expected: string;
}

export interface AssertionResult {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  endpointId: string;
  method: HttpMethod;
  path: string;
  url: string;
  status: number;
  durationMs: number;
  sizeBytes: number;
  validSchema?: boolean;
  specTitle: string;
  paramValues: Record<string, string>;
  queryValues: Record<string, string>;
  headerRows: KeyValueRow[];
  bodyText: string;
}
