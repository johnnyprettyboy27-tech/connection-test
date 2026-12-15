# SpecProbe — OpenAPI 3.0 & 3.1 Test Studio

Interactive OpenAPI test website built with React, Vite, TypeScript, and Vercel Serverless Functions — featuring built-in **OAuth 2.1** (mandatory PKCE `S256`, Client Credentials, refresh rotation, RFC 8414/9728 discovery) configured via environment variables.

## Environment Variables (`.env.example`)

Configure these in **Vercel Project Settings → Environment Variables** (or copy `.env.example` to `.env` for local dev):

| Variable | Purpose |
| --- | --- |
| `OAUTH_SIGNING_SECRET` | HMAC-SHA256 secret used to sign OAuth 2.1 JWT access/refresh tokens and auth codes |
| `OAUTH_CLIENT_ID` | Confidential client ID for `client_credentials` & token introspection |
| `OAUTH_CLIENT_SECRET` | Confidential client secret (server-side only; never commit or embed in frontend) |
| `OAUTH_PUBLIC_CLIENT_IDS` | Comma-separated public PKCE SPA client IDs (default: `speclab-spa`) |
| `OAUTH_REDIRECT_URIS` | Comma-separated **exact** redirect URI allowlist (no wildcards per OAuth 2.1) |
| `OAUTH_DEMO_PASSCODE` | Passcode verified on the `/api/oauth/authorize` consent screen |
| `API_KEY` | Secret API key verified against `X-API-Key` on `/api/demo/auth-check` & `/api/oauth/introspect` |

## OAuth 2.1 & API Endpoints

- `GET /.well-known/oauth-authorization-server` — RFC 8414 metadata
- `GET /.well-known/oauth-protected-resource` — RFC 9728 metadata
- `GET / POST /api/oauth/authorize` — Authorization Code + mandatory PKCE (`S256` only; implicit disabled)
- `POST /api/oauth/token` — `authorization_code` (PKCE S256), `client_credentials`, `refresh_token` (rotation; `password` grant disabled)
- `POST /api/oauth/introspect` — RFC 7662 token introspection (confidential client auth or `X-API-Key`)
- `POST /api/oauth/revoke` — RFC 7009 token revocation
- `GET /api/demo/auth-check` — Cryptographically verifies OAuth 2.1 Bearer JWT or env `API_KEY`
- `GET /api/openapi.json` — Live OpenAPI 3.1.0 spec
- `GET /api/demo/health`, `/api/demo/items`, `/api/demo/items/:id`, `/api/demo/echo`, `/api/demo/mismatch`
- `POST /api/proxy` — SSRF-protected CORS proxy

> **Stateless serverless note:** Replay/revocation tracking (`jti` sets) uses a bounded in-memory cache per warm instance. For strict multi-instance single-use replay/revocation enforcement, back it with a shared store such as Redis or Supabase.

## Local Development, Test & Build

```bash
cp .env.example .env
npm install
npm test
npm run build
npm run dev
```
