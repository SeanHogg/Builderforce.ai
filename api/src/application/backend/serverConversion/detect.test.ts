import { describe, expect, it } from 'vitest';
import { classifyRoute } from './classify';
import { detectServer, type SourceFile } from './detect';

const { parseSync } = await import('oxc-parser');
// The native parser (the Worker binds oxc's wasm build; both are oxc-parser 0.161.0).
const parse = (path: string, source: string) => parseSync(path, source);

const routesOf = async (files: SourceFile[]) => (await detectServer(files, parse))?.inventory.routes.map((r) => `${r.method} ${r.path}`);

describe('detectServer — Express', () => {
  it('regression: a router mounted under /api yields prefixed routes, across files', async () => {
    const files: SourceFile[] = [
      {
        path: 'server/index.ts',
        source: [
          "import express from 'express';",
          "import todos from './routes/todos';",
          'const app = express();',
          'app.use(express.json());',
          "app.use('/api/todos', todos);",
          "app.get('/api/health', (req, res) => res.json({ ok: true }));",
          'app.listen(3000);',
        ].join('\n'),
      },
      {
        path: 'server/routes/todos.ts',
        source: [
          "import { Router } from 'express';",
          'const router = Router();',
          "router.get('/', (req, res) => res.json([]));",
          "router.get('/:id', (req, res) => res.json({ id: req.params.id }));",
          'export default router;',
        ].join('\n'),
      },
    ];
    const detected = await detectServer(files, parse);
    expect(detected?.inventory.framework).toBe('express');
    expect(detected?.inventory.entry).toBe('server/index.ts');
    expect(detected?.inventory.routes.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /api/health', 'GET /api/todos', 'GET /api/todos/:id',
    ]);
    const byId = detected!.inventory.routes.find((r) => r.path === '/api/todos/:id')!;
    expect(byId).toMatchObject({ file: 'server/routes/todos.ts', line: 4, params: ['id'] });
    expect(byId.bodyHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('reads `express.Router()` and a CommonJS export too', async () => {
    const files: SourceFile[] = [
      { path: 'app.js', source: "const express = require('express');\nconst app = express();\nconst api = require('./api');\napp.use('/api', api);" },
      { path: 'api.js', source: "const express = require('express');\nconst r = express.Router();\nr.post('/items', (req, res) => res.status(201).json(req.body));\nmodule.exports = r;" },
    ];
    expect(await routesOf(files)).toEqual(['POST /api/items']);
  });

  it('does not take `app.get(\'env\')` (a settings read) for a route', async () => {
    const files: SourceFile[] = [{ path: 'a.ts', source: "import express from 'express';\nconst app = express();\nconst mode = app.get('env');" }];
    expect(await routesOf(files)).toEqual([]);
  });
});

describe('detectServer — Hono', () => {
  it('regression: basePath is honoured, chained and on a variable', async () => {
    const files: SourceFile[] = [{
      path: 'src/index.ts',
      source: [
        "import { Hono } from 'hono';",
        "const app = new Hono().basePath('/api');",
        "app.get('/todos', (c) => c.json([]));",
        "const v2 = new Hono().get('/ping', (c) => c.text('pong'));",
        "app.route('/v2', v2);",
        'export default app;',
      ].join('\n'),
    }];
    const detected = await detectServer(files, parse);
    expect(detected?.inventory.framework).toBe('hono');
    expect(detected?.inventory.routes.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/todos', 'GET /api/v2/ping']);
  });
});

describe('detectServer — opaque servers and blockers', () => {
  it('regression: `export default { fetch }` is a server with no readable routes', async () => {
    const files: SourceFile[] = [{ path: 'worker.ts', source: 'export default {\n  async fetch(request: Request) { return new Response("hi"); },\n};' }];
    const detected = await detectServer(files, parse);
    expect(detected?.inventory).toMatchObject({ entry: 'worker.ts', framework: 'opaque', routes: [{ method: 'ANY', path: '(server)', file: 'worker.ts' }] });
  });

  it('treats node `http.createServer` as opaque but not Vite’s `createServer`', async () => {
    const node = await detectServer([{ path: 's.js', source: "import http from 'node:http';\nhttp.createServer((q, s) => s.end('x')).listen(1);" }], parse);
    expect(node?.inventory.framework).toBe('opaque');
    const vite = await detectServer([{ path: 'dev.js', source: "import { createServer } from 'vite';\nawait createServer({});" }], parse);
    expect(vite).toBeNull();
  });

  it('regression: a ws import is a blocker', async () => {
    const files: SourceFile[] = [{
      path: 'server.ts',
      source: "import express from 'express';\nimport { WebSocketServer } from 'ws';\nconst app = express();\nconst wss = new WebSocketServer({ port: 8080 });\napp.get('/api/x', (req, res) => res.json({}));",
    }];
    const detected = await detectServer(files, parse);
    expect(detected?.inventory.blockers).toEqual([{ kind: 'websocket', file: 'server.ts', line: 2, detail: 'ws' }]);
  });

  it('reports setInterval and database drivers in server files only, not in browser code', async () => {
    const files: SourceFile[] = [
      { path: 'server.ts', source: "import express from 'express';\nimport { Pool } from 'pg';\nconst app = express();\nsetInterval(() => {}, 1000);" },
      { path: 'src/Clock.tsx', source: 'export function Clock() { setInterval(() => {}, 1000); return null; }' },
    ];
    const kinds = (await detectServer(files, parse))?.inventory.blockers.map((b) => `${b.kind}@${b.file}`);
    expect(kinds).toEqual(['database-driver@server.ts', 'background-timer@server.ts']);
  });

  it('returns null for a project with no server at all', async () => {
    expect(await detectServer([{ path: 'src/App.tsx', source: 'export const App = () => fetch("/api/x");' }], parse)).toBeNull();
  });
});

describe('detectServer — middleware, mounts and entry (review round 1)', () => {
  const EXPRESS = ["import express from 'express';", "import { requireAuth } from './auth';", 'const app = express();', 'app.listen(1);'];
  const outcomes = async (lines: string[]) => {
    const detected = await detectServer([{ path: 'server.ts', source: [...EXPRESS, ...lines].join('\n') }], parse);
    return Object.fromEntries((detected?.routes ?? []).map((r) => [`${r.method} ${r.path}`, classifyRoute(r, []).outcome]));
  };

  it('regression: a route with middleware never becomes a rule — argument or use() above it (H2)', async () => {
    const byArg = await outcomes(["app.get('/api/me', requireAuth, (req, res) => res.json({ ok: true }));"]);
    expect(byArg['GET /api/me']).toMatchObject({ status: 'needsAgent', reason: 'middleware' });
    const byUse = await outcomes(['app.use(requireAuth);', "app.get('/api/me', (req, res) => res.json({ ok: true }));"]);
    expect(byUse['GET /api/me']).toMatchObject({ status: 'needsAgent', reason: 'middleware' });
    const inline = await outcomes(["app.get('/api/me', (req, res, next) => next(), (req, res) => res.json({ ok: true }));"]);
    expect(inline['GET /api/me']).toMatchObject({ status: 'needsAgent', reason: 'middleware' });
  });

  it('ignores harmless middleware (body parsing, CORS) and a guard on another prefix', async () => {
    const routes = await outcomes([
      'app.use(express.json());',
      "app.use('/api/admin', requireAuth);",
      "app.get('/api/health', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/health']).toMatchObject({ status: 'rule' });
  });

  it('regression: a router mounted at two prefixes is listed under both', async () => {
    const files: SourceFile[] = [{
      path: 'server.ts',
      source: [
        "import express from 'express';",
        'const app = express();',
        'const r = express.Router();',
        "r.get('/ping', (req, res) => res.json({ ok: true }));",
        "app.use('/api/v1', r);",
        "app.use('/api/v2', r);",
        'app.listen(3000);',
      ].join('\n'),
    }];
    expect(await routesOf(files)).toEqual(['GET /api/v1/ping', 'GET /api/v2/ping']);
  });

  it('regression: an app handed to registerRoutes(app) is listed as an opaque entry, never silently empty', async () => {
    const detected = await detectServer([{
      path: 'server.ts',
      source: ["import express from 'express';", "import { registerRoutes } from './routes';", 'const app = express();', 'registerRoutes(app);', 'app.listen(3000);'].join('\n'),
    }], parse);
    const route = detected!.routes.find((r) => r.path.includes('registerRoutes'))!;
    expect(classifyRoute(route, []).outcome).toEqual({ status: 'unsupported', reason: 'opaque-entry' });
  });

  it('regression: the entry is the file whose app is served, not the first app alphabetically', async () => {
    const files: SourceFile[] = [
      { path: 'a-fixture.ts', source: "import express from 'express';\nexport const testApp = express();" },
      { path: 'server.ts', source: "import express from 'express';\nconst app = express();\napp.get('/api/x', (req, res) => res.json({}));\napp.listen(3000);" },
    ];
    expect((await detectServer(files, parse))?.inventory.entry).toBe('server.ts');
  });
});
