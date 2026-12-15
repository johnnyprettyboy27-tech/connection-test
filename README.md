# SpecProbe — OpenAPI 3.0 & 3.1 Test Studio

Interactive OpenAPI test website built with React, Vite, TypeScript, and Vercel Serverless Functions.

## Features

- **Multi-format Spec Loading**: Load OpenAPI 3.1, OpenAPI 3.0, or Swagger 2.0 (auto-converted) via URL, file upload (`.json`/`.yaml`/`.yml`), live raw editor, or built-in presets.
- **Built-in Live Demo API (`/api/demo/*`)**:
  - `GET /api/openapi.json` — Live OpenAPI 3.1.0 specification served from this deployment.
  - `GET /api/demo/health` — Runtime health and region info.
  - `GET / POST /api/demo/items` — Filterable sample service catalog & stateless payload validator/echo.
  - `GET / PUT / DELETE /api/demo/items/:id` — Single item lookup, update echo, and delete echo.
  - `GET / POST /api/demo/echo` — Mirrors method, query, safe headers, body, and supports `?status=` & `?delay=`.
  - `GET /api/demo/auth-check` — Verifies Bearer tokens and `X-API-Key` headers.
  - `GET /api/demo/mismatch` — Deliberately drifts from its declared schema so you can see contract validation errors immediately.
- **SSRF-protected CORS Proxy (`POST /api/proxy`)**: Forward requests to external public HTTP/HTTPS APIs and specs without browser CORS failures. Blocks private, loopback, link-local, metadata, and IPv6 local addresses.
- **Contract Validation & Spec Linter**: Validates responses and request bodies against OpenAPI JSON Schemas (including `$ref`, `enum`, `format`, `pattern`, `additionalProperties`, `allOf`/`oneOf`/`anyOf`).
- **Developer Workbench**: Live code snippets (`cURL`, JS `fetch`, Python `requests`, `HTTPie`), custom assertions, syntax-highlighted JSON viewer, request history in `localStorage`, schema browser, and light/dark theme.

## Local Development

```bash
npm install
npm run dev
```

## Build & Test

```bash
npm test
npm run build
```

## Deploy to Vercel

Deploy directly with Vercel using `vercel.json` (framework: `vite`, outputDirectory: `dist`). All handlers under `api/` are served automatically as Vercel Serverless Functions.
