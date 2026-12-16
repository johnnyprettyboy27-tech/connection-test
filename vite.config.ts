import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';
import openapiHandler from './api/openapi.js';
import healthHandler from './api/demo/health.js';
import itemsHandler from './api/demo/items.js';
import itemByIdHandler from './api/demo/items/[id].js';
import echoHandler from './api/demo/echo.js';
import authCheckHandler from './api/demo/auth-check.js';
import mismatchHandler from './api/demo/mismatch.js';
import proxyHandler from './api/proxy.js';
import oauthHandler from './api/oauth/[action].js';

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

type ApiHandler = (
  req: IncomingMessage & { query?: Record<string, string> },
  res: ServerResponse
) => Promise<void>;

function createApiMiddleware() {
  return async (
    req: IncomingMessage & { query?: Record<string, string> },
    res: ServerResponse,
    next: () => void
  ) => {
    const rawUrl = req.url || '/';
    const isWellKnown = rawUrl.startsWith('/.well-known/oauth-');
    if (!rawUrl.startsWith('/api/') && !isWellKnown) {
      next();
      return;
    }

    const parsed = new URL(rawUrl, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsed.pathname;
    const query: Record<string, string> = {};
    for (const [k, v] of parsed.searchParams.entries()) {
      query[k] = v;
    }
    req.query = query;

    let handler: ApiHandler | null = null;
    if (pathname === '/api/openapi.json' || pathname === '/api/openapi') {
      handler = openapiHandler;
    } else if (pathname === '/.well-known/oauth-authorization-server') {
      req.query.action = 'authorization-server';
      handler = oauthHandler;
    } else if (pathname === '/.well-known/oauth-protected-resource') {
      req.query.action = 'protected-resource';
      handler = oauthHandler;
    } else if (pathname.startsWith('/api/oauth/')) {
      const action = decodeURIComponent(pathname.slice('/api/oauth/'.length));
      if (action && !action.includes('/')) {
        req.query.action = action;
        handler = oauthHandler;
      }
    } else if (pathname === '/api/demo/health') {
      handler = healthHandler;
    } else if (pathname === '/api/demo/items') {
      handler = itemsHandler;
    } else if (pathname.startsWith('/api/demo/items/')) {
      const id = decodeURIComponent(pathname.slice('/api/demo/items/'.length));
      if (id && !id.includes('/')) {
        req.query.id = id;
        handler = itemByIdHandler;
      }
    } else if (pathname === '/api/demo/echo') {
      handler = echoHandler;
    } else if (pathname === '/api/demo/auth-check') {
      handler = authCheckHandler;
    } else if (pathname === '/api/demo/mismatch') {
      handler = mismatchHandler;
    } else if (pathname === '/api/proxy') {
      handler = proxyHandler;
    }

    if (!handler) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'NotFound', message: `Unknown API route: ${pathname}`, statusCode: 404 }));
      return;
    }

    try {
      await handler(req, res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal server error';
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'InternalServerError', message, statusCode: 500 }));
    }
  };
}

function localApiPlugin(): Plugin {
  return {
    name: 'speclab-local-api',
    configureServer(server) {
      server.middlewares.use(createApiMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createApiMiddleware());
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
});
