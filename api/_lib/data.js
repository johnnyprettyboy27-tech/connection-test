// Built-in catalog & authoritative OpenAPI 3.1.0 specification for SpecProbe's live demo API.

export const DEMO_ITEMS = [
  {
    id: 'itm_01a',
    name: 'Payments Gateway v2',
    category: 'finance',
    status: 'active',
    version: '2.4.0',
    ownerEmail: 'platform@acme-demo.dev',
    endpointUrl: 'https://api.example.com/v2/payments',
    latencyMs: 42,
    tags: ['pci', 'critical', 'webhooks'],
    updatedAt: '2026-12-10T09:15:00Z',
  },
  {
    id: 'itm_02b',
    name: 'Identity & Sessions API',
    category: 'security',
    status: 'active',
    version: '3.1.2',
    ownerEmail: 'iam@acme-demo.dev',
    endpointUrl: 'https://api.example.com/v3/auth',
    latencyMs: 28,
    tags: ['oauth2', 'jwt'],
    updatedAt: '2026-12-11T14:40:00Z',
  },
  {
    id: 'itm_03c',
    name: 'Inventory Sync Worker',
    category: 'logistics',
    status: 'degraded',
    version: '1.9.0',
    ownerEmail: 'warehouse@acme-demo.dev',
    endpointUrl: 'https://api.example.com/v1/inventory',
    latencyMs: 318,
    tags: ['batch', 'rest'],
    updatedAt: '2026-12-13T18:22:00Z',
  },
  {
    id: 'itm_04d',
    name: 'Notifications Dispatcher',
    category: 'messaging',
    status: 'active',
    version: '1.5.4',
    ownerEmail: 'comms@acme-demo.dev',
    endpointUrl: 'https://api.example.com/v1/notifications',
    latencyMs: 65,
    tags: ['email', 'push', 'webhooks'],
    updatedAt: '2026-12-12T06:05:00Z',
  },
  {
    id: 'itm_05e',
    name: 'Legacy Reports Export',
    category: 'analytics',
    status: 'deprecated',
    version: '0.9.8',
    ownerEmail: 'bi@acme-demo.dev',
    endpointUrl: 'https://api.example.com/v0/reports',
    latencyMs: 540,
    tags: ['csv', 'legacy'],
    updatedAt: '2026-11-28T11:10:00Z',
  },
];

export function buildOpenApiSpec(serverOrigin = '') {
  const servers = serverOrigin
    ? [{ url: serverOrigin, description: 'Current Deployment (Live)' }]
    : [{ url: '/', description: 'Same Origin (Live Demo API)' }];

  return {
    openapi: '3.1.0',
    info: {
      title: 'SpecProbe Demo API',
      version: '1.0.0',
      summary: 'Live OpenAPI 3.1 test target deployed alongside SpecProbe',
      description:
        'A live, stateless OpenAPI 3.1.0 API served directly from this Vercel deployment. Use it to test live HTTP requests, query filters, path parameters, bearer/API-key auth checks, simulated HTTP errors, and automatic response schema drift detection.',
      contact: {
        name: 'SpecProbe Lab',
        email: 'hello@acme-demo.dev',
      },
      license: {
        name: 'MIT',
      },
    },
    servers,
    tags: [
      { name: 'System', description: 'Service health and OpenAPI diagnostics' },
      { name: 'Services', description: 'Filterable catalog of API service records' },
      { name: 'Testing', description: 'Echo, latency simulation, and contract mismatch probes' },
      { name: 'Auth', description: 'OAuth 2.1 JWT and environment-backed API key verification' },
      { name: 'OAuth 2.1', description: 'RFC 8414/9728 discovery, PKCE S256 token issuance, rotation, introspection, and revocation' },
    ],
    paths: {
      '/api/demo/health': {
        get: {
          tags: ['System'],
          operationId: 'getHealth',
          summary: 'Check live API health',
          description: 'Returns service uptime metadata, timestamp, OpenAPI spec version, and runtime region.',
          responses: {
            '200': {
              description: 'Service is healthy and responding',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/HealthResponse' },
                },
              },
            },
          },
        },
      },
      '/api/demo/items': {
        get: {
          tags: ['Services'],
          operationId: 'listServices',
          summary: 'List registered API services',
          description: 'Returns a filtered list of sample API service entries. Combine search, category, status, and limit parameters.',
          parameters: [
            {
              name: 'q',
              in: 'query',
              description: 'Case-insensitive substring match against service name or tags',
              required: false,
              schema: { type: 'string', example: 'webhooks' },
            },
            {
              name: 'category',
              in: 'query',
              description: 'Filter by service domain category',
              required: false,
              schema: {
                type: 'string',
                enum: ['finance', 'security', 'logistics', 'messaging', 'analytics'],
              },
            },
            {
              name: 'status',
              in: 'query',
              description: 'Filter by operational status',
              required: false,
              schema: {
                type: 'string',
                enum: ['active', 'degraded', 'deprecated'],
              },
            },
            {
              name: 'limit',
              in: 'query',
              description: 'Maximum number of records to return (1–50)',
              required: false,
              schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
            },
          ],
          responses: {
            '200': {
              description: 'Filtered list of API services',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ServiceListResponse' },
                },
              },
            },
          },
        },
        post: {
          tags: ['Services'],
          operationId: 'createService',
          summary: 'Validate & create a service entry (stateless echo)',
          description:
            'Validates the request payload against the CreateServiceInput schema and returns a 201 Created response with a generated ID and timestamp. Note: stateless serverless demo—created items are not persisted between invocations.',
          requestBody: {
            required: true,
            description: 'Service record definition to validate',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CreateServiceInput' },
                example: {
                  name: 'Billing Ledger API',
                  category: 'finance',
                  status: 'active',
                  version: '1.0.0',
                  ownerEmail: 'billing@acme-demo.dev',
                  endpointUrl: 'https://api.example.com/v1/billing',
                  tags: ['invoices', 'rest'],
                },
              },
            },
          },
          responses: {
            '201': {
              description: 'Service entry accepted and echoed',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ServiceMutationResponse' },
                },
              },
            },
            '400': {
              description: 'Validation error in request body',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/demo/items/{id}': {
        get: {
          tags: ['Services'],
          operationId: 'getServiceById',
          summary: 'Get a single service by ID',
          description: 'Looks up a service entry in the catalog. Try `itm_01a`, `itm_02b`, `itm_03c`, or an unknown ID to observe a 404.',
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              description: 'Unique service ID (e.g. itm_01a)',
              schema: { type: 'string', example: 'itm_01a' },
            },
          ],
          responses: {
            '200': {
              description: 'Matching service record',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ServiceItem' },
                },
              },
            },
            '404': {
              description: 'Service ID not found',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
        put: {
          tags: ['Services'],
          operationId: 'updateService',
          summary: 'Update a service record (stateless echo)',
          description: 'Returns the merged service record without persisting state on disk.',
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              description: 'Unique service ID',
              schema: { type: 'string', example: 'itm_01a' },
            },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/UpdateServiceInput' },
              },
            },
          },
          responses: {
            '200': {
              description: 'Updated service record preview',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ServiceMutationResponse' },
                },
              },
            },
            '400': {
              description: 'Invalid JSON payload',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '404': {
              description: 'Service ID not found',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
        delete: {
          tags: ['Services'],
          operationId: 'deleteService',
          summary: 'Delete a service record (stateless echo)',
          description: 'Simulates deleting a catalog record and returns a confirmation object.',
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              description: 'Unique service ID',
              schema: { type: 'string', example: 'itm_05e' },
            },
          ],
          responses: {
            '200': {
              description: 'Simulated deletion confirmed',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/DeleteResponse' },
                },
              },
            },
            '404': {
              description: 'Service ID not found',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/demo/echo': {
        get: {
          tags: ['Testing'],
          operationId: 'echoGet',
          summary: 'Echo GET request metadata',
          description: 'Reflects query parameters and safe request headers. Use `status` and `delay` to test error handling and latency assertions.',
          parameters: [
            {
              name: 'status',
              in: 'query',
              description: 'Optional HTTP status code to simulate (200–599)',
              schema: { type: 'integer', minimum: 200, maximum: 599, default: 200 },
            },
            {
              name: 'delay',
              in: 'query',
              description: 'Optional artificial delay in milliseconds (0–3000)',
              schema: { type: 'integer', minimum: 0, maximum: 3000, default: 0 },
            },
            {
              name: 'tag',
              in: 'query',
              description: 'Arbitrary label echoed back in the payload',
              schema: { type: 'string', example: 'smoke-test' },
            },
          ],
          responses: {
            '200': {
              description: 'Echoed request payload',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/EchoResponse' },
                },
              },
            },
          },
        },
        post: {
          tags: ['Testing'],
          operationId: 'echoPost',
          summary: 'Echo POST JSON payload',
          description: 'Mirrors method, query params, safe headers, and parsed JSON body. Supports `status` and `delay` query parameters.',
          parameters: [
            {
              name: 'status',
              in: 'query',
              description: 'Optional HTTP status code to simulate (200–599)',
              schema: { type: 'integer', minimum: 200, maximum: 599, default: 200 },
            },
            {
              name: 'delay',
              in: 'query',
              description: 'Optional artificial delay in milliseconds (0–3000)',
              schema: { type: 'integer', minimum: 0, maximum: 3000, default: 0 },
            },
          ],
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    message: { type: 'string', example: 'Hello OpenAPI!' },
                    nested: {
                      type: 'object',
                      properties: {
                        attempt: { type: 'integer', example: 1 },
                        ok: { type: 'boolean', example: true },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Echoed POST request payload',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/EchoResponse' },
                },
              },
            },
          },
        },
      },
      '/api/demo/auth-check': {
        get: {
          tags: ['Auth'],
          operationId: 'checkAuth',
          summary: 'Verify OAuth 2.1 JWT or env API key',
          description:
            'Cryptographically verifies either an OAuth 2.1 Bearer JWT signed with OAUTH_SIGNING_SECRET or an X-API-Key matching process.env.API_KEY. Returns WWW-Authenticate with RFC 9728 resource_metadata on 401.',
          security: [{ OAuth2AuthCodePKCE: ['read'] }, { OAuth2ClientCredentials: ['read'] }, { ApiKeyAuth: [] }],
          responses: {
            '200': {
              description: 'Credential cryptographically verified',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/AuthCheckResponse' },
                },
              },
            },
            '401': {
              description: 'Missing, invalid, expired, or revoked credential',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/.well-known/oauth-authorization-server': {
        get: {
          tags: ['OAuth 2.1'],
          operationId: 'getAuthorizationServerMetadata',
          summary: 'OAuth 2.1 Authorization Server Metadata (RFC 8414)',
          responses: {
            '200': {
              description: 'Authorization server discovery metadata',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
      '/.well-known/oauth-protected-resource': {
        get: {
          tags: ['OAuth 2.1'],
          operationId: 'getProtectedResourceMetadata',
          summary: 'OAuth 2.1 Protected Resource Metadata (RFC 9728)',
          responses: {
            '200': {
              description: 'Protected resource metadata linking authorization_servers',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
      '/api/oauth/token': {
        post: {
          tags: ['OAuth 2.1'],
          operationId: 'oauthToken',
          summary: 'Exchange code+PKCE, client credentials, or refresh token',
          description:
            'Supports strictly OAuth 2.1 grant types: authorization_code (PKCE S256 required), client_credentials, and refresh_token (with rotation). Password grant is disabled.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['grant_type'],
                  properties: {
                    grant_type: {
                      type: 'string',
                      enum: ['authorization_code', 'client_credentials', 'refresh_token'],
                    },
                    client_id: { type: 'string', example: 'speclab-demo-client' },
                    client_secret: { type: 'string' },
                    code: { type: 'string' },
                    redirect_uri: { type: 'string', format: 'uri' },
                    code_verifier: { type: 'string' },
                    refresh_token: { type: 'string' },
                    scope: { type: 'string', example: 'read write' },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Issued OAuth 2.1 token pair',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/OAuthTokenResponse' },
                },
              },
            },
            '400': {
              description: 'OAuth grant or PKCE validation error',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/OAuthErrorResponse' },
                },
              },
            },
            '401': {
              description: 'Client authentication failed',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/OAuthErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/oauth/introspect': {
        post: {
          tags: ['OAuth 2.1'],
          operationId: 'oauthIntrospect',
          summary: 'Introspect token status (RFC 7662)',
          description: 'Authenticate with confidential client credentials (Basic/POST) or X-API-Key.',
          security: [{ ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['token'],
                  properties: {
                    token: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Token active status and claims',
              content: {
                'application/json': {
                  schema: { type: 'object', required: ['active'], properties: { active: { type: 'boolean' } } },
                },
              },
            },
            '401': {
              description: 'Client authentication required',
            },
          },
        },
      },
      '/api/oauth/revoke': {
        post: {
          tags: ['OAuth 2.1'],
          operationId: 'oauthRevoke',
          summary: 'Revoke access or refresh token (RFC 7009)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['token'],
                  properties: {
                    token: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Revocation acknowledged',
              content: {
                'application/json': {
                  schema: { type: 'object', required: ['revoked'], properties: { revoked: { type: 'boolean' } } },
                },
              },
            },
          },
        },
      },
      '/api/demo/mismatch': {
        get: {
          tags: ['Testing'],
          operationId: 'contractMismatchDemo',
          summary: 'Trigger intentional schema drift',
          description:
            'Intentionally returns a payload that violates its declared OpenAPI schema (wrong types, missing required property, invalid email format, unexpected enum value) so you can inspect the Validation tab.',
          responses: {
            '200': {
              description: 'Expected strict contract (intentionally drifted by server)',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ContractTarget' },
                },
              },
            },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        OAuth2AuthCodePKCE: {
          type: 'oauth2',
          description: 'OAuth 2.1 Authorization Code + mandatory PKCE (S256). Use public client_id from OAUTH_PUBLIC_CLIENT_IDS.',
          flows: {
            authorizationCode: {
              authorizationUrl: `${serverOrigin || ''}/api/oauth/authorize`,
              tokenUrl: `${serverOrigin || ''}/api/oauth/token`,
              refreshUrl: `${serverOrigin || ''}/api/oauth/token`,
              scopes: {
                read: 'Read demo API resources',
                write: 'Submit write echo requests',
                'demo:admin': 'Administrative demo scope',
              },
            },
          },
        },
        OAuth2ClientCredentials: {
          type: 'oauth2',
          description: 'OAuth 2.1 Client Credentials grant using OAUTH_CLIENT_ID and OAUTH_CLIENT_SECRET.',
          flows: {
            clientCredentials: {
              tokenUrl: `${serverOrigin || ''}/api/oauth/token`,
              scopes: {
                read: 'Read demo API resources',
                write: 'Submit write echo requests',
              },
            },
          },
        },
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Signed HS256 OAuth 2.1 JWT issued by /api/oauth/token.',
        },
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Verified against the API_KEY environment variable.',
        },
      },
      schemas: {
        HealthResponse: {
          type: 'object',
          required: ['status', 'service', 'openapiVersion', 'timestamp', 'region', 'endpoints'],
          properties: {
            status: { type: 'string', enum: ['ok'] },
            service: { type: 'string', example: 'SpecProbe Demo API' },
            openapiVersion: { type: 'string', example: '3.1.0' },
            timestamp: { type: 'string', format: 'date-time' },
            region: { type: 'string', example: 'iad1' },
            nodeVersion: { type: 'string', example: 'v22.22.3' },
            endpoints: { type: 'integer', minimum: 1 },
          },
        },
        ServiceItem: {
          type: 'object',
          required: [
            'id',
            'name',
            'category',
            'status',
            'version',
            'ownerEmail',
            'endpointUrl',
            'latencyMs',
            'tags',
            'updatedAt',
          ],
          properties: {
            id: { type: 'string', example: 'itm_01a' },
            name: { type: 'string', minLength: 2, maxLength: 80 },
            category: {
              type: 'string',
              enum: ['finance', 'security', 'logistics', 'messaging', 'analytics'],
            },
            status: {
              type: 'string',
              enum: ['active', 'degraded', 'deprecated'],
            },
            version: {
              type: 'string',
              pattern: '^\\d+\\.\\d+\\.\\d+$',
              example: '2.4.0',
            },
            ownerEmail: { type: 'string', format: 'email' },
            endpointUrl: { type: 'string', format: 'uri' },
            latencyMs: { type: 'number', minimum: 0 },
            tags: {
              type: 'array',
              items: { type: 'string' },
            },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        CreateServiceInput: {
          type: 'object',
          required: ['name', 'category', 'version', 'ownerEmail', 'endpointUrl'],
          additionalProperties: false,
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 80, example: 'Billing Ledger API' },
            category: {
              type: 'string',
              enum: ['finance', 'security', 'logistics', 'messaging', 'analytics'],
              example: 'finance',
            },
            status: {
              type: 'string',
              enum: ['active', 'degraded', 'deprecated'],
              default: 'active',
            },
            version: {
              type: 'string',
              pattern: '^\\d+\\.\\d+\\.\\d+$',
              example: '1.0.0',
            },
            ownerEmail: { type: 'string', format: 'email', example: 'billing@acme-demo.dev' },
            endpointUrl: {
              type: 'string',
              format: 'uri',
              example: 'https://api.example.com/v1/billing',
            },
            tags: {
              type: 'array',
              items: { type: 'string' },
              example: ['invoices', 'rest'],
            },
          },
        },
        UpdateServiceInput: {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 80, example: 'Payments Gateway v2.1' },
            status: {
              type: 'string',
              enum: ['active', 'degraded', 'deprecated'],
            },
            version: { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+$', example: '2.5.0' },
            tags: {
              type: 'array',
              items: { type: 'string' },
            },
          },
        },
        ServiceListResponse: {
          type: 'object',
          required: ['items', 'total', 'filtered', 'appliedFilters'],
          properties: {
            items: {
              type: 'array',
              items: { $ref: '#/components/schemas/ServiceItem' },
            },
            total: { type: 'integer', minimum: 0 },
            filtered: { type: 'integer', minimum: 0 },
            appliedFilters: {
              type: 'object',
              properties: {
                q: { type: ['string', 'null'] },
                category: { type: ['string', 'null'] },
                status: { type: ['string', 'null'] },
                limit: { type: 'integer' },
              },
            },
          },
        },
        ServiceMutationResponse: {
          type: 'object',
          required: ['item', 'persisted', 'note'],
          properties: {
            item: { $ref: '#/components/schemas/ServiceItem' },
            persisted: { type: 'boolean' },
            note: { type: 'string' },
          },
        },
        DeleteResponse: {
          type: 'object',
          required: ['deleted', 'id', 'persisted', 'timestamp'],
          properties: {
            deleted: { type: 'boolean' },
            id: { type: 'string' },
            persisted: { type: 'boolean' },
            timestamp: { type: 'string', format: 'date-time' },
          },
        },
        EchoResponse: {
          type: 'object',
          required: ['method', 'path', 'query', 'headers', 'body', 'simulatedStatus', 'delayMs', 'timestamp'],
          properties: {
            method: { type: 'string' },
            path: { type: 'string' },
            query: { type: 'object', additionalProperties: { type: 'string' } },
            headers: { type: 'object', additionalProperties: { type: 'string' } },
            body: {},
            simulatedStatus: { type: 'integer' },
            delayMs: { type: 'integer' },
            timestamp: { type: 'string', format: 'date-time' },
          },
        },
        AuthCheckResponse: {
          type: 'object',
          required: ['authenticated', 'scheme', 'headerUsed', 'tokenPreview', 'checkedAt'],
          properties: {
            authenticated: { type: 'boolean', enum: [true] },
            scheme: { type: 'string', enum: ['OAuth2.1-Bearer-JWT', 'ApiKey'] },
            headerUsed: { type: 'string' },
            tokenPreview: { type: 'string' },
            subject: { type: 'string' },
            clientId: { type: 'string' },
            scope: { type: 'string' },
            expiresAt: { type: 'string', format: 'date-time' },
            checkedAt: { type: 'string', format: 'date-time' },
          },
        },
        OAuthTokenResponse: {
          type: 'object',
          required: ['access_token', 'token_type', 'expires_in', 'scope'],
          properties: {
            access_token: { type: 'string' },
            token_type: { type: 'string', enum: ['Bearer'] },
            expires_in: { type: 'integer' },
            scope: { type: 'string' },
            refresh_token: { type: 'string' },
          },
        },
        OAuthErrorResponse: {
          type: 'object',
          required: ['error'],
          properties: {
            error: { type: 'string' },
            error_description: { type: 'string' },
          },
        },
        ContractTarget: {
          type: 'object',
          required: ['id', 'email', 'tier', 'active', 'score', 'createdAt'],
          additionalProperties: false,
          properties: {
            id: { type: 'string', format: 'uuid' },
            email: { type: 'string', format: 'email' },
            tier: { type: 'string', enum: ['free', 'pro', 'enterprise'] },
            active: { type: 'boolean' },
            score: { type: 'integer', minimum: 0, maximum: 100 },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        ErrorResponse: {
          type: 'object',
          required: ['error', 'message', 'statusCode'],
          properties: {
            error: { type: 'string' },
            message: { type: 'string' },
            statusCode: { type: 'integer' },
            details: {
              type: 'array',
              items: { type: 'string' },
            },
          },
        },
      },
    },
  };
}
