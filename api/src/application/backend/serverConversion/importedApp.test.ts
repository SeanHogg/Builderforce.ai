import { expect, it } from 'vitest';
import { classifyRoute } from './classify';
import { detectServer } from './detect';
import { dedupeRoutes, registrationOrderConflicts } from './planChecks';

const { parseSync } = await import('oxc-parser');

it('regression: Hono on guards a served subrouter and direct registrations on an imported app', async () => {
  const result = await detectServer([
    { path: 'entry.ts', source: [
      "import app from './root'; import sub from './sub';",
      "app.on(['GET'], '/api/me', (c, next) => next());",
      "app.route('/api', sub);",
      "app.get('/api/me', c => c.json({}));",
      "app.get('/api/open', c => c.json({}));",
      'Bun.serve({ fetch: app.fetch });',
    ].join('\n') },
    { path: 'root.ts', source: "import { Hono } from 'hono'; const app = new Hono(); export default app;" },
    { path: 'sub.ts', source: "import { Hono } from 'hono'; const sub = new Hono(); sub.get('/me', c => c.json({})); export default sub;" },
  ], (path, source) => parseSync(path, source));
  const guarded = result!.routes.filter(r => r.path === '/api/me');
  expect(guarded.map(r => r.file).sort()).toEqual(['entry.ts', 'sub.ts']);
  for (const route of guarded) {
    expect(classifyRoute(route, []).outcome).toMatchObject({ status: 'needsAgent', reason: 'middleware' });
    expect(route.guards).toContain('(c, next) => next()');
  }
  expect(classifyRoute(result!.routes.find(r => r.path === '/api/open')!, []).outcome.status).toBe('rule');
});

it('regression: imported Express apps still use three-argument middleware and on remains an event', async () => {
  const result = await detectServer([
    { path: 'root.js', source: "const express = require('express'); const app = express(); module.exports = app;" },
    { path: 'main.js', source: "const app = require('./root'); app.on('mount', () => {}); app.get('/api/x', (req, res) => res.json({})); app.listen(1);" },
  ], (path, source) => parseSync(path, source));
  expect(result!.routes.map(r => classifyRoute(r, []).outcome.status)).toEqual(['rule']);
});

it('regression: colliding nonterminal routes on separate served roots both fail when order is unknown', async () => {
  const files = ['id', 'slug'].map((key) => ({
    path: key + '.ts',
    source: [
      "import { Hono } from 'hono'; const app = new Hono();",
      "app.get('/api/todos/:" + key + "', (c, next) => next(), c => c.json({}));",
      'Bun.serve({ fetch: app.fetch });',
    ].join('\n'),
  }));
  const detected = await detectServer(files, (path, source) => parseSync(path, source));
  const routes = detected!.routes.map(r => classifyRoute(r, []));
  expect(routes.map(r => r.outcome.status)).toEqual(['needsAgent', 'needsAgent']);
  expect(routes.map(r => r.terminal)).toEqual([false, false]);
  for (const route of registrationOrderConflicts(dedupeRoutes(routes))) {
    expect(route.outcome).toEqual({ status: 'unsupported', reason: 'route-conflict' });
  }
});
