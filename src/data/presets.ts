import { buildOpenApiSpec } from '../../api/_lib/data.js';

export interface SpecPreset {
  id: string;
  label: string;
  badge: string;
  description: string;
  rawText: string;
  sourceUrl?: string;
}

const PETSTORE_SAMPLE = {
  openapi: '3.0.3',
  info: {
    title: 'Swagger Petstore (Sample)',
    version: '1.0.19',
    description:
      'Classic OpenAPI 3.0.3 sample specification for testing complex schemas, nested objects, enums, and query parameters. Live calls target the public Swagger Petstore sandbox server.',
  },
  servers: [
    { url: 'https://petstore3.swagger.io/api/v3', description: 'Swagger Petstore Sandbox' },
  ],
  tags: [
    { name: 'pet', description: 'Everything about your Pets' },
    { name: 'store', description: 'Access to Petstore orders' },
  ],
  paths: {
    '/pet/findByStatus': {
      get: {
        tags: ['pet'],
        operationId: 'findPetsByStatus',
        summary: 'Finds Pets by status',
        description: 'Multiple status values can be filtered.',
        parameters: [
          {
            name: 'status',
            in: 'query',
            required: true,
            description: 'Status values to filter by',
            schema: { type: 'string', enum: ['available', 'pending', 'sold'], default: 'available' },
          },
        ],
        responses: {
          '200': {
            description: 'Successful operation',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Pet' } },
              },
            },
          },
          '400': { description: 'Invalid status value' },
        },
      },
    },
    '/pet/{petId}': {
      get: {
        tags: ['pet'],
        operationId: 'getPetById',
        summary: 'Find pet by ID',
        parameters: [
          {
            name: 'petId',
            in: 'path',
            required: true,
            description: 'ID of pet to return',
            schema: { type: 'integer', example: 1 },
          },
        ],
        responses: {
          '200': {
            description: 'Successful operation',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Pet' },
              },
            },
          },
          '404': { description: 'Pet not found' },
        },
      },
    },
    '/pet': {
      post: {
        tags: ['pet'],
        operationId: 'addPet',
        summary: 'Add a new pet to the store',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Pet' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Created pet',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Pet' },
              },
            },
          },
          '405': { description: 'Invalid input' },
        },
      },
    },
    '/store/inventory': {
      get: {
        tags: ['store'],
        operationId: 'getInventory',
        summary: 'Returns pet inventories by status',
        security: [{ api_key: [] }],
        responses: {
          '200': {
            description: 'Successful operation',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: { type: 'integer' },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      api_key: {
        type: 'apiKey',
        name: 'api_key',
        in: 'header',
      },
    },
    schemas: {
      Category: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          name: { type: 'string', example: 'Dogs' },
        },
      },
      Pet: {
        type: 'object',
        required: ['name', 'photoUrls'],
        properties: {
          id: { type: 'integer', example: 10 },
          name: { type: 'string', example: 'doggie' },
          category: { $ref: '#/components/schemas/Category' },
          photoUrls: {
            type: 'array',
            items: { type: 'string', example: 'https://example.com/dog.png' },
          },
          status: {
            type: 'string',
            enum: ['available', 'pending', 'sold'],
          },
        },
      },
    },
  },
};

const JSONPLACEHOLDER_SAMPLE = {
  openapi: '3.0.3',
  info: {
    title: 'JSONPlaceholder (External API)',
    version: '1.0.0',
    description:
      'External public fake REST API for testing live cross-origin calls, response latency, and proxy forwarding via /api/proxy.',
  },
  servers: [
    { url: 'https://jsonplaceholder.typicode.com', description: 'JSONPlaceholder Public API' },
  ],
  tags: [
    { name: 'Posts', description: 'Blog post resources' },
    { name: 'Users', description: 'Sample user directory' },
  ],
  paths: {
    '/posts': {
      get: {
        tags: ['Posts'],
        operationId: 'listPosts',
        summary: 'List posts',
        parameters: [
          {
            name: 'userId',
            in: 'query',
            description: 'Filter posts by author ID',
            schema: { type: 'integer', example: 1 },
          },
        ],
        responses: {
          '200': {
            description: 'Array of posts',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Post' } },
              },
            },
          },
        },
      },
      post: {
        tags: ['Posts'],
        operationId: 'createPost',
        summary: 'Create a post (fake persistence)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreatePostInput' },
            },
          },
        },
        responses: {
          '201': {
            description: 'Created post',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Post' },
              },
            },
          },
        },
      },
    },
    '/posts/{id}': {
      get: {
        tags: ['Posts'],
        operationId: 'getPost',
        summary: 'Get post by ID',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', example: 1 },
          },
        ],
        responses: {
          '200': {
            description: 'Single post',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Post' },
              },
            },
          },
        },
      },
    },
    '/users': {
      get: {
        tags: ['Users'],
        operationId: 'listUsers',
        summary: 'List users',
        responses: {
          '200': {
            description: 'Array of user objects',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/User' },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Post: {
        type: 'object',
        required: ['id', 'userId', 'title', 'body'],
        properties: {
          id: { type: 'integer' },
          userId: { type: 'integer' },
          title: { type: 'string' },
          body: { type: 'string' },
        },
      },
      CreatePostInput: {
        type: 'object',
        required: ['userId', 'title', 'body'],
        properties: {
          userId: { type: 'integer', example: 1 },
          title: { type: 'string', example: 'OpenAPI contract check' },
          body: { type: 'string', example: 'Testing external APIs through SpecProbe.' },
        },
      },
      User: {
        type: 'object',
        required: ['id', 'name', 'username', 'email'],
        properties: {
          id: { type: 'integer' },
          name: { type: 'string' },
          username: { type: 'string' },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string' },
          website: { type: 'string' },
        },
      },
    },
  },
};

const SWAGGER2_YAML_SAMPLE = `swagger: "2.0"
info:
  title: Legacy YAML Order API
  version: "0.8.0"
  description: Swagger 2.0 YAML sample automatically upgraded to OpenAPI 3.0.3 inside SpecProbe.
host: api.example.com
basePath: /v1
schemes:
  - https
consumes:
  - application/json
produces:
  - application/json
paths:
  /orders:
    get:
      tags:
        - Orders
      operationId: listOrders
      summary: List orders
      parameters:
        - name: state
          in: query
          type: string
          enum: [open, paid, shipped]
          default: open
      responses:
        "200":
          description: List of orders
          schema:
            type: array
            items:
              $ref: "#/definitions/Order"
    post:
      tags:
        - Orders
      operationId: createOrder
      summary: Create an order
      parameters:
        - name: body
          in: body
          required: true
          schema:
            $ref: "#/definitions/Order"
      responses:
        "201":
          description: Created order
          schema:
            $ref: "#/definitions/Order"
definitions:
  Order:
    type: object
    required:
      - id
      - totalCents
      - status
    properties:
      id:
        type: string
        example: ord_123
      totalCents:
        type: integer
        minimum: 0
        example: 4999
      status:
        type: string
        enum: [open, paid, shipped]
`;

export const SPEC_PRESETS: SpecPreset[] = [
  {
    id: 'demo-live',
    label: 'SpecProbe Demo API (Live)',
    badge: '3.1.0',
    description: 'Live serverless OpenAPI 3.1 API hosted in this project',
    rawText: JSON.stringify(buildOpenApiSpec(''), null, 2),
    sourceUrl: '/api/openapi.json',
  },
  {
    id: 'petstore',
    label: 'Swagger Petstore',
    badge: '3.0.3',
    description: 'Classic multi-tag OpenAPI 3.0.3 sample',
    rawText: JSON.stringify(PETSTORE_SAMPLE, null, 2),
  },
  {
    id: 'jsonplaceholder',
    label: 'JSONPlaceholder',
    badge: '3.0.3',
    description: 'Public external REST API (supports proxy testing)',
    rawText: JSON.stringify(JSONPLACEHOLDER_SAMPLE, null, 2),
  },
  {
    id: 'swagger2-yaml',
    label: 'Legacy Orders (YAML)',
    badge: '2.0',
    description: 'Swagger 2.0 YAML auto-converted to OpenAPI 3.0.3',
    rawText: SWAGGER2_YAML_SAMPLE,
  },
];
