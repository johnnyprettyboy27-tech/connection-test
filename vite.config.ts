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
    if (!rawUrl.startsWith('/api/')) {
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
