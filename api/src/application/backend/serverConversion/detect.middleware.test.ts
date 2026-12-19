import { describe, expect, it } from 'vitest';
import { classifyRoute } from './classify';
import { detectServer } from './detect';
import { guardApplies, isPathPattern } from './detectHelpers';

const { parseSync } = await import('oxc-parser');
const parse = (path: string, source: string) => parseSync(path, source);

const outcomesOf = async (lines: string[]) => {
  const detected = await detectServer([{ path: 'server.ts', source: lines.join('\n') }], parse);
  return Object.fromEntries((detected?.routes ?? []).map((r) => [`${r.method} ${r.path}`, classifyRoute(r, []).outcome]));
};
const EXPRESS = ["import express from 'express';", "import { requireAuth } from './auth';", 'const app = express();', 'app.listen(1);'];
const HONO = ["import { Hono } from 'hono';", 'const app = new Hono();'];
const MIDDLEWARE = { status: 'needsAgent', reason: 'middleware' };

describe('path helpers', () => {
  it('finds the literal part of a pattern path', () => {
    // The literal prefix (module-private since round 7, L9) is read through where a guard applies.
    expect(guardApplies('/api/x', '/api/*')).toBe(true);
    expect(guardApplies('/other', '*')).toBe(true);
    expect(guardApplies('/api/7', '/api/:id?')).toBe(true);
    expect(guardApplies('/api/items/1', '/api/items')).toBe(true);
    expect(guardApplies('/apis', '/api/*')).toBe(false);
    expect(isPathPattern('/api/*')).toBe(true);
    expect(isPathPattern('/api/:id')).toBe(false);
  });
});

describe('detectServer — middleware registered through a verb (review round 2, 4a)', () => {
  it('regression: app.all(\'/api/private/*\', requireAuth) sends a sibling /api/private/x to the agent', async () => {
    const routes = await outcomesOf([
      ...EXPRESS,
      "app.all('/api/private/*', requireAuth);",
      "app.get('/api/private/x', (req, res) => res.json({ ok: true }));",
      "app.get('/api/health', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/private/x']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/health']).toMatchObject({ status: 'rule' });
  });

  it('regression: a SPA fallback app.get(\'*\') after /api/x leaves /api/x converting as a rule', async () => {
    const detected = await detectServer([{
      path: 'server.ts',
      source: [
        "import express from 'express';",
        "import path from 'node:path';",
        'const app = express();',
        "app.get('/api/x', (req, res) => res.json({ ok: true }));",
        "app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));",
        'app.listen(3000);',
      ].join('\n'),
    }], parse);
    const byPath = Object.fromEntries(detected!.routes.map((r) => [`${r.method} ${r.path}`, classifyRoute(r, []).outcome]));
    expect(byPath['GET /api/x']).toMatchObject({ status: 'rule' });
    // The catch-all itself is still listed, and still not convertible.
    expect(byPath['GET /*']).toBeDefined();
    expect(byPath['GET /*']).not.toMatchObject({ status: 'rule' });
  });

  it('regression: a pattern verb with an inline (req, res, next) function still guards', async () => {
    const routes = await outcomesOf([
      ...EXPRESS,
      "app.all('/api/*', (req, res, next) => (req.headers.authorization ? next() : res.sendStatus(401)));",
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/x']).toMatchObject(MIDDLEWARE);
  });

  // Round 6, L2: Express and Hono run a VERB registration only for paths its own pattern
  // matches — `app.get('/api', gate)` never runs for /api/me. Only `use` guards a subtree.
  it('regression: a verb handler that takes next guards its own path, not the routes under it', async () => {
    const routes = await outcomesOf([
      ...EXPRESS,
      'function gate(req, res, next) { if (!req.user) return res.sendStatus(401); next(); }',
      "app.get('/api/private', gate);",
      "app.post('/api/private', (req, res) => res.json({ ok: true }));",
      "app.get('/api/private/me', (req, res) => res.json({ ok: true }));",
      "app.get('/api/open', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['POST /api/private']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/private/me']).toMatchObject({ status: 'rule' });
    expect(routes['GET /api/open']).toMatchObject({ status: 'rule' });
  });

  it('regression: a Hono handler with (c, next) guards its own path; a `use` on the subtree still guards it', async () => {
    const routes = await outcomesOf([
      ...HONO,
      "app.get('/api/admin', async (c, next) => { await next(); });",
      "app.get('/api/admin/stats', (c) => c.json({ n: 1 }));",
      "app.use('/api/reports/*', async (c, next) => { await next(); });",
      "app.get('/api/reports/today', (c) => c.json({ n: 1 }));",
      "app.get('/api/ping', (c) => c.json({ ok: true }));",
      'export default app;',
    ]);
    expect(routes['GET /api/admin/stats']).toMatchObject({ status: 'rule' });
    expect(routes['GET /api/reports/today']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/ping']).toMatchObject({ status: 'rule' });
  });
});

describe('detectServer — an app handed out of sight (4b)', () => {
  it('regression: setupAuth(app) makes every route of the app need the agent', async () => {
    const detected = await detectServer([{
      path: 'server.ts',
      source: [
        "import express from 'express';",
        "import { setupAuth } from './auth';",
        'const app = express();',
        'setupAuth(app);',
        "app.get('/api/x', (req, res) => res.json({ ok: true }));",
        'app.listen(3000);',
      ].join('\n'),
    }], parse);
    const byPath = Object.fromEntries(detected!.routes.map((r) => [r.path, classifyRoute(r, []).outcome]));
    expect(byPath['/api/x']).toMatchObject(MIDDLEWARE);
    expect(byPath['(routes added by setupAuth)']).toEqual({ status: 'unsupported', reason: 'opaque-entry' });
  });
});

describe('detectServer — harmless middleware must come from its package (4c)', () => {
  it('regression: a local function named cors is a guard', async () => {
    const routes = await outcomesOf([
      "import express from 'express';",
      'const app = express();',
      'function cors() { return (req, res, next) => (req.headers.secret ? next() : res.sendStatus(403)); }',
      'app.use(cors());',
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/x']).toMatchObject(MIDDLEWARE);
  });

  it('the real cors, express.json and Hono\'s logger stay harmless', async () => {
    const express = await outcomesOf([
      "import express from 'express';",
      "import cors from 'cors';",
      'const app = express();',
      'app.use(cors());',
      'app.use(express.json());',
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
    ]);
    expect(express['GET /api/x']).toMatchObject({ status: 'rule' });
    const hono = await outcomesOf([
      ...HONO.slice(0, 1),
      "import { logger } from 'hono/logger';",
      ...HONO.slice(1),
      "app.use('*', logger());",
      "app.get('/api/ping', (c) => c.json({ ok: true }));",
      'export default app;',
    ]);
    expect(hono['GET /api/ping']).toMatchObject({ status: 'rule' });
  });

  it('regression: a harmless NAME imported from the project\'s own file is a guard', async () => {
    const routes = await outcomesOf([
      "import express from 'express';",
      "import { json } from './parsers';",
      'const app = express();',
      'app.use(json());',
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/x']).toMatchObject(MIDDLEWARE);
  });
});

describe('detectServer — registrations conversion does not model (4d)', () => {
  it('regression: app.param, app.options and app.head are listed as opaque, never dropped', async () => {
    const detected = await detectServer([{
      path: 'server.ts',
      source: [
        ...EXPRESS,
        "app.param('id', (req, res, next, id) => next());",
        "app.options('/api/x', (req, res) => res.sendStatus(204));",
        "app.head('/api/x', (req, res) => res.end());",
        "app.get('/api/items/:id', (req, res) => res.json({ id: req.params.id }));",
        'app.listen(3000);',
      ].join('\n'),
    }], parse);
    const byPath = Object.fromEntries(detected!.routes.map((r) => [r.path, classifyRoute(r, []).outcome]));
    for (const label of ['(app.param …)', '(app.options …)', '(app.head …)']) {
      expect(byPath[label]).toEqual({ status: 'unsupported', reason: 'opaque-entry' });
    }
    // `app.param` runs before every route with that parameter.
    expect(byPath['/api/items/:id']).toMatchObject(MIDDLEWARE);
  });

  it('regression: Hono app.on is opaque; an Express app.on (an event) is not a route', async () => {
    const hono = await detectServer([{
      path: 'server.ts',
      source: [...HONO, "app.on(['GET', 'POST'], '/form', (c) => c.text('ok'));", 'export default app;'].join('\n'),
    }], parse);
    expect(hono!.routes.map((r) => r.path)).toContain('(app.on …)');
    const express = await detectServer([{
      path: 'server.ts',
      source: [...EXPRESS, "app.on('mount', (parent) => {});", "app.get('/api/x', (req, res) => res.json({}));", 'app.listen(1);'].join('\n'),
    }], parse);
    expect(express!.routes.map((r) => r.path)).toEqual(['/api/x']);
  });
});
