/**
 * Round 6 detection fixes: only what the server serves is trusted, and re-exports,
 * namespaces and CommonJS objects resolve (H1); the registration order is the mount
 * order (M2); a verb guards only its own pattern (L2); a guard from a file detection
 * did not read makes its routes opaque (L3).
 */
import { describe, expect, it } from 'vitest';
import { classifyRoute } from './classify';
import { detectServer, type SourceFile } from './detect';
import { guardApplies } from './detectHelpers';
import { dedupeRoutes, registrationOrderConflicts } from './planChecks';
import { unreadCodePaths } from './sources';

const { parseSync } = await import('oxc-parser');
const parse = (path: string, source: string) => parseSync(path, source);

const outcomes = async (files: SourceFile[], listed?: ReadonlySet<string>) =>
  Object.fromEntries(((await detectServer(files, parse, { listed }))?.routes ?? []).map((r) => [`${r.method} ${r.path}`, classifyRoute(r, []).outcome]));
/** The plan's checks, as `planServerConversion` runs them. */
const planned = async (files: SourceFile[]) => {
  const routes = registrationOrderConflicts(dedupeRoutes(((await detectServer(files, parse))?.routes ?? []).map((r) => classifyRoute(r, []))));
  return Object.fromEntries(routes.map((r) => [`${r.method} ${r.path}`, r.outcome.status]));
};
const MIDDLEWARE = { status: 'needsAgent', reason: 'middleware' };
const HONO_SERVER = (mount: string, imports: string[]): SourceFile => ({
  path: 'server.ts',
  source: [
    "import { Hono } from 'hono';", "import { requireAuth } from './auth';", ...imports,
    'const app = new Hono();', "app.use('*', requireAuth);", mount, 'export default app;',
  ].join('\n'),
});
const todos = (route = '/todos'): SourceFile => ({
  path: 'routes/todos.ts',
  source: ["import { Hono } from 'hono';", 'const todos = new Hono();', `todos.get('${route}', (c) => c.json([]));`, 'export default todos;'].join('\n'),
});

describe('H1 — a sub-app is folded in under its parent, or never trusted', () => {
  it('regression: a barrel `export { default as todos } from` resolves — the sub-app keeps its parent\'s guard', async () => {
    const routes = await outcomes([
      HONO_SERVER("app.route('/api', todos);", ["import { todos } from './routes';"]),
      { path: 'routes/index.ts', source: "export { default as todos } from './todos';" },
      todos(),
    ]);
    expect(routes['GET /api/todos']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /todos']).toBeUndefined();
  });

  it('regression: a namespace import `app.route(\'/\', routes.todos)` resolves through the barrel', async () => {
    const routes = await outcomes([
      HONO_SERVER("app.route('/', routes.todos);", ["import * as routes from './routes';"]),
      { path: 'routes/index.ts', source: "export { default as todos } from './todos';" },
      todos('/api/todos'),
    ]);
    expect(routes['GET /api/todos']).toMatchObject(MIDDLEWARE);
  });

  it('regression: a CommonJS `module.exports = { todos }` sub-app resolves through `require` and keeps the guard', async () => {
    const routes = await outcomes([
      {
        path: 'server.js',
        source: [
          "const express = require('express');", "const { requireAuth } = require('./auth');", "const routes = require('./routes');",
          'const app = express();', 'app.use(requireAuth);', "app.use('/api', routes.todos);", 'app.listen(3000);',
        ].join('\n'),
      },
      {
        path: 'routes.js',
        source: ["const express = require('express');", 'const todos = express();', "todos.get('/todos', (req, res) => res.json([]));", 'module.exports = { todos };'].join('\n'),
      },
    ]);
    expect(routes['GET /api/todos']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /todos']).toBeUndefined();
  });

  it('regression: a sub-app whose mount cannot be resolved is never a trusted root — its routes go to the agent, its mount is opaque', async () => {
    const routes = await outcomes([
      HONO_SERVER("const mod = await import('./routes/todos');\napp.route('/', mod.default);", []),
      todos('/api/todos'),
    ]);
    // Without its parent's `requireAuth`, GET /api/todos must not become a public rule.
    expect(routes['GET /api/todos']).toMatchObject(MIDDLEWARE);
    expect(routes['ANY (routes from app.route …)']).toEqual({ status: 'unsupported', reason: 'opaque-entry' });
  });

  it('an app nothing serves or mounts is not trusted beside the served one', async () => {
    const routes = await outcomes([{
      path: 'server.ts',
      source: [
        "import { Hono } from 'hono';", 'const app = new Hono();', 'const admin = new Hono();',
        "app.get('/api/health', (c) => c.json({ ok: true }));", "admin.get('/api/admin/stats', (c) => c.json({ n: 1 }));", 'export default app;',
      ].join('\n'),
    }]);
    expect(routes['GET /api/health']).toMatchObject({ status: 'rule' });
    expect(routes['GET /api/admin/stats']).toMatchObject(MIDDLEWARE);
  });
});

describe('M2 — the registration order is the mount order', () => {
  const items = (verb = "items.get('/:id', (req, res) => res.json({ id: req.params.id }));"): SourceFile => ({
    path: 'items.ts',
    source: ["import express from 'express';", 'const items = express.Router();', verb, 'export default items;'].join('\n'),
  });
  const server = (body: string[]): SourceFile => ({
    path: 'server.js',
    source: ["import express from 'express';", "import items from './items';", 'const app = express();', ...body, 'app.listen(3000);'].join('\n'),
  });
  const HEALTH = "app.get('/api/health', (req, res) => res.json({ ok: true }));";

  it('regression: /api/health in server.js BEFORE a router /:id mounted at /api — both convert', async () => {
    const plan = await planned([server([HEALTH, "app.use('/api', items);"]), items()]);
    expect(plan['GET /api/health']).toBe('rule');
    expect(plan['GET /api/:id']).toBe('rule');
  });

  it('regression: a router /:id mounted at /api BEFORE /api/health answers /api/health — health is not converted', async () => {
    const plan = await planned([server(["app.use('/api', items);", HEALTH]), items()]);
    expect(plan['GET /api/health']).toBe('unsupported');
    expect(plan['GET /api/:id']).toBe('rule');
  });

  it('regression: routers mounted in the other order from their declaration lines follow the MOUNT order', async () => {
    const plan = await planned([{
      path: 'server.ts',
      source: [
        "import express from 'express';", 'const app = express();',
        'const byId = express.Router();', "byId.get('/:id', (req, res) => res.json({ id: req.params.id }));",
        'const fixed = express.Router();', "fixed.get('/new', (req, res) => res.json({ fresh: true }));",
        "app.use('/api/x', fixed);", "app.use('/api/x', byId);", 'app.listen(3000);',
      ].join('\n'),
    }]);
    // `fixed` is mounted first, so /api/x/new answers as the matcher would: both convert.
    expect(plan['GET /api/x/new']).toBe('rule');
    expect(plan['GET /api/x/:id']).toBe('rule');
  });

  it('each route carries its order: root, then the mount argument, then the route call', async () => {
    const detected = await detectServer([server(["app.use('/api', items);"]), items()], parse);
    const order = detected!.routes.find((r) => r.path === '/api/:id')!.order;
    expect(order.map(([file]) => file)).toEqual([expect.stringContaining('server.js#'), 'server.js', 'items.ts']);
  });
});

describe('L2 — a verb guards only the paths its own pattern matches', () => {
  const express = (lines: string[]) => outcomes([{
    path: 'server.ts',
    source: ["import express from 'express';", "import { homeController, requireAuth } from './controllers';", 'const app = express();', ...lines, 'app.listen(1);'].join('\n'),
  }]);

  it('regression: `app.get(\'/\', homeController)` guards `/`, not every route', async () => {
    const routes = await express(["app.get('/', homeController);", "app.get('/api/todos', (req, res) => res.json([]));"]);
    expect(routes['GET /api/todos']).toMatchObject({ status: 'rule' });
  });

  it('a verb guard still covers what its pattern matches: /api/todos/:id → /api/todos/import, app.all(/api/me) → GET /api/me', async () => {
    const routes = await express([
      "app.get('/api/todos/:id', requireAuth);", "app.post('/api/todos/import', (req, res) => res.json({ ok: true }));",
      "app.all('/api/me', requireAuth);", "app.get('/api/me', (req, res) => res.json({ ok: true }));",
      "app.get('/api/todos/import/x', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['POST /api/todos/import']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/me']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/todos/import/x']).toMatchObject({ status: 'rule' });
  });

  it('matches case-insensitively through the real matcher; a wildcard keeps the prefix test', () => {
    expect(guardApplies('/Todos/import', '/todos/:todoId', true)).toBe(true);
    expect(guardApplies('/todos/:id', '/TODOS/new', true)).toBe(true);
    expect(guardApplies('/api/todos', '/', true)).toBe(false);
    expect(guardApplies('/api/todos', '/api', true)).toBe(false);
    expect(guardApplies('/api/todos', '/api/*', true)).toBe(true);
    expect(guardApplies('/api/todos', '/api')).toBe(true); // a `use` prefix
  });
});

describe('L3 — a guard from a file detection did not read', () => {
  const files: SourceFile[] = [{
    path: 'server.ts',
    source: [
      "import express from 'express';", "import { requireAuth } from './hooks/auth';", 'const app = express();',
      "app.use('/api/me', requireAuth);", "app.get('/api/me', (req, res) => res.json({ ok: true }));",
      "app.get('/api/health', (req, res) => res.json({ ok: true }));", 'app.listen(1);',
    ].join('\n'),
  }];

  it('regression: routes behind it are opaque-entry — no hash could mark an approved handler stale', async () => {
    const routes = await outcomes(files, new Set(['hooks/auth.ts']));
    expect(routes['GET /api/me']).toEqual({ status: 'unsupported', reason: 'opaque-entry' });
    expect(routes['GET /api/health']).toMatchObject({ status: 'rule' });
  });

  it('a guard file that is not in the workspace at all stays an ordinary guard', async () => {
    expect((await outcomes(files))['GET /api/me']).toMatchObject(MIDDLEWARE);
  });

  it('lists the code files outside the candidates (part of the plan cache key)', () => {
    const listing = [{ path: 'server.ts', size: 1 }, { path: 'hooks/auth.ts', size: 1 }, { path: 'logo.png', size: 1 }, { path: 'ui/App.tsx', size: 1 }];
    expect(unreadCodePaths(listing as never, [listing[0]!] as never)).toEqual(['hooks/auth.ts', 'ui/App.tsx']);
  });
});
