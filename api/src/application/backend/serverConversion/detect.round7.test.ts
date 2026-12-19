/**
 * Round 7 detection fixes:
 *   H1  Hono `on`, and `options` / `head`, guard what their own pattern matches, like a verb.
 *   H2  an `export default` root is not trusted while anything in the project is unresolved;
 *       tsconfig `paths` aliases resolve.
 *   H3  `serve({ fetch: app.fetch })`, `export default { fetch: app.fetch }`, `Bun.serve(…)` and
 *       `export { app as default }` serve `app`; several roots and none served: none is trusted.
 *   M1  a terminal registration refuses the routes it covers that register after it.
 *   M3  `require('express').Router()` / `require('express')()` are read; an unresolved `use`
 *       child is listed as an opaque route as well as a guard.
 *   L1  each call of a chain is its own registration step.
 *   L3  a guard's own imports are hashed transitively, capped.
 *   L4  `app.options('*', cors())` lists nothing.
 *   L10 `export * from`, `exports.x =` and `module.exports = router` chains resolve.
 */
import { describe, expect, it } from 'vitest';
import { classifyRoute } from './classify';
import { detectServer, type DetectOptions, type SourceFile } from './detect';
import { dedupeRoutes, registrationOrderConflicts } from './planChecks';

const { parseSync } = await import('oxc-parser');
const parse = (path: string, source: string) => parseSync(path, source);

const outcomes = async (files: SourceFile[], options?: DetectOptions) =>
  Object.fromEntries(((await detectServer(files, parse, options))?.routes ?? []).map((r) => [`${r.method} ${r.path}`, classifyRoute(r, []).outcome]));
const one = (lines: string[], options?: DetectOptions) => outcomes([{ path: 'server.ts', source: lines.join('\n') }], options);
/** The plan's checks, as `planServerConversion` runs them. */
const planned = async (lines: string[]) => {
  const detected = await detectServer([{ path: 'server.ts', source: lines.join('\n') }], parse);
  const routes = registrationOrderConflicts(dedupeRoutes((detected?.routes ?? []).map((r) => classifyRoute(r, []))));
  return Object.fromEntries(routes.map((r) => [`${r.method} ${r.path}`, r.outcome]));
};
const MIDDLEWARE = { status: 'needsAgent', reason: 'middleware' };
const RULE = { status: 'rule' };
const OPAQUE = { status: 'unsupported', reason: 'opaque-entry' };
const CONFLICT = { status: 'unsupported', reason: 'route-conflict' };
const HONO = ["import { Hono } from 'hono';", "import { requireAuth } from 'auth';", 'const app = new Hono();'];
const EXPRESS = ["import express from 'express';", "import { requireAuth } from './auth';", 'const app = express();'];

describe('H1 — Hono on, options and head guard what their own pattern matches', () => {
  it('regression: `app.on([\'GET\', \'POST\'], \'/api/me\', requireAuth)` guards GET /api/me, not its neighbours', async () => {
    const routes = await one([
      ...HONO,
      "app.on(['GET', 'POST'], '/api/me', requireAuth);",
      "app.get('/api/me', (c) => c.json({ ok: true }));",
      "app.get('/api/open', (c) => c.json({ ok: true }));",
      'export default app;',
    ]);
    expect(routes['GET /api/me']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/open']).toMatchObject(RULE);
    expect(routes['ANY (app.on …)']).toEqual(OPAQUE);
  });

  it('regression: `app.on(method, [paths], guard)` guards each path in the array', async () => {
    const routes = await one([
      ...HONO,
      "app.on('GET', ['/api/one', '/api/two'], requireAuth);",
      "app.post('/api/one', (c) => c.json({ ok: true }));",
      "app.post('/api/two', (c) => c.json({ ok: true }));",
      "app.post('/api/three', (c) => c.json({ ok: true }));",
      'export default app;',
    ]);
    expect(routes['POST /api/one']).toMatchObject(MIDDLEWARE);
    expect(routes['POST /api/two']).toMatchObject(MIDDLEWARE);
    expect(routes['POST /api/three']).toMatchObject(RULE);
  });

  it('regression: an Express `options` / `head` function that takes next guards its own path; a wildcard its prefix', async () => {
    const routes = await one([
      ...EXPRESS,
      "app.options('/api/x', (req, res, next) => next());",
      "app.head('/api/admin/*', requireAuth);",
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
      "app.get('/api/admin/stats', (req, res) => res.json({ ok: true }));",
      "app.get('/api/y', (req, res) => res.json({ ok: true }));",
      'app.listen(1);',
    ]);
    expect(routes['GET /api/x']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/admin/stats']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/y']).toMatchObject(RULE);
  });
});

describe('L4 — harmless middleware on options lists nothing', () => {
  it('regression: `app.options(\'*\', cors())` creates no opaque route and guards nothing', async () => {
    const routes = await one([
      "import express from 'express';", "import cors from 'cors';", 'const app = express();',
      "app.options('*', cors());",
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
      'app.listen(1);',
    ]);
    expect(routes['ANY (app.options …)']).toBeUndefined();
    expect(routes['GET /api/x']).toMatchObject(RULE);
  });
});

describe('H2 — an export default root is not trusted while anything is unresolved', () => {
  const SERVER = (imports: string[], tail = 'export default app;'): string[] => [
    "import { Hono } from 'hono';", ...imports, 'const app = new Hono();',
    "app.get('/api/health', (c) => c.json({ ok: true }));", tail,
  ];

  it('regression: an unresolved `@/` alias import sends every route of an export-default root to the agent', async () => {
    const routes = await one(SERVER(["import { db } from '@/lib/db';"]));
    expect(routes['GET /api/health']).toMatchObject(MIDDLEWARE);
  });

  it('regression: missing relative imports and unresolved use children block fallback trust', async () => {
    for (const line of ["import './unknown';", "app.use('/api/sub', missing);"]) {
      const routes = await one(SERVER([], line + ' export default app;'));
      expect(routes['GET /api/health']).toMatchObject(MIDDLEWARE);
      if (line.startsWith('app.use')) expect(Object.keys(routes).some(k => k.includes('routes from app.use'))).toBe(true);
    }
  });

  it('a tsconfig `paths` alias that resolves leaves the root trusted', async () => {
    const routes = await outcomes(
      [{ path: 'server.ts', source: SERVER(["import { db } from '@/lib/db';"]).join('\n') }, { path: 'src/lib/db.ts', source: 'export const db = 1;' }],
      { aliases: [{ prefix: '@/', targets: ['src/'], exact: false }] },
    );
    expect(routes['GET /api/health']).toMatchObject(RULE);
  });

  it('regression: a computed dynamic import is unresolved too', async () => {
    const routes = await one(SERVER(['const name = process.env.PLUGIN;', 'const plugin = await import(`./plugins/${name}`);']));
    expect(routes['GET /api/health']).toMatchObject(MIDDLEWARE);
  });

  it('an actually-served root stays trusted whatever is unresolved', async () => {
    const routes = await one(SERVER(
      ["import { serve } from '@hono/node-server';", "import { db } from '@/lib/db';"],
      'serve({ fetch: app.fetch, port: 3000 });',
    ));
    expect(routes['GET /api/health']).toMatchObject(RULE);
  });

  it('regression: a mount child that resolves to nothing distrusts the default export too', async () => {
    const routes = await one([
      "import { Hono } from 'hono';", "import { makeRoutes } from './routes';", 'const app = new Hono();',
      "app.route('/api/sub', makeRoutes());",
      "app.get('/api/health', (c) => c.json({ ok: true }));", 'export default app;',
    ]);
    expect(routes['GET /api/health']).toMatchObject(MIDDLEWARE);
    expect(routes['ANY (routes from app.route …)']).toEqual(OPAQUE);
  });
});

describe('H3 — what serves an app', () => {
  const TWO = (tail: string): string[] => [
    "import { Hono } from 'hono';", 'const app = new Hono();', 'const admin = new Hono();',
    "app.get('/api/a', (c) => c.json({ ok: true }));", "admin.get('/api/b', (c) => c.json({ ok: true }));", tail,
  ];

  it('regression: `export default { fetch: app.fetch }` serves app — a Hono server, not an opaque one', async () => {
    const detected = await detectServer([{ path: 'server.ts', source: TWO('export default { fetch: app.fetch, port: 3000 };').join('\n') }], parse);
    expect(detected?.inventory.framework).toBe('hono');
    const routes = Object.fromEntries(detected!.routes.map((r) => [`${r.method} ${r.path}`, classifyRoute(r, []).outcome]));
    expect(routes['GET /api/a']).toMatchObject(RULE);
    expect(routes['GET /api/b']).toMatchObject(MIDDLEWARE);
  });

  it('regression: `serve({ fetch: app.fetch })` and `Bun.serve({ fetch: app.fetch })` serve app', async () => {
    for (const tail of ["import { serve } from '@hono/node-server';\nserve({ fetch: app.fetch });", 'Bun.serve({ fetch: app.fetch });']) {
      const routes = await one(TWO(tail));
      expect(routes['GET /api/a']).toMatchObject(RULE);
      expect(routes['GET /api/b']).toMatchObject(MIDDLEWARE);
    }
  });

  it('regression: `export { app as default }` serves app like `export default app`', async () => {
    const routes = await one(TWO('export { app as default };'));
    expect(routes['GET /api/a']).toMatchObject(RULE);
    expect(routes['GET /api/b']).toMatchObject(MIDDLEWARE);
  });

  it('regression: several roots and none served — none is trusted, never the first binding', async () => {
    const routes = await one(TWO(''));
    expect(routes['GET /api/a']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/b']).toMatchObject(MIDDLEWARE);
  });

  it('a project with ONE root and nothing unresolved trusts it, served or not', async () => {
    const routes = await one(["import { Hono } from 'hono';", 'const app = new Hono();', "app.get('/api/a', (c) => c.json({ ok: true }));"]);
    expect(routes['GET /api/a']).toMatchObject(RULE);
  });
});

describe('M3 — CommonJS routers, and a use child nobody can resolve', () => {
  it('regression: a plain Express CRUD app with `require(\'express\').Router()` in routes/todos.js gets its routes listed', async () => {
    const detected = await detectServer([
      {
        path: 'server.js',
        source: [
          "const express = require('express');", 'const app = express();', 'app.use(express.json());',
          "app.use('/api/todos', require('./routes/todos'));", 'app.listen(3000);',
        ].join('\n'),
      },
      {
        path: 'routes/todos.js',
        source: [
          "const router = require('express').Router();", 'const todos = [];',
          "router.get('/', (req, res) => res.json(todos));",
          "router.post('/', (req, res) => { todos.push(req.body); res.status(201).json({ ok: true }); });",
          'module.exports = router;',
        ].join('\n'),
      },
    ], parse);
    expect(detected?.inventory.routes.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/todos', 'POST /api/todos']);
    expect(detected!.routes.map((r) => classifyRoute(r, []).outcome.status)).toEqual(['rule', 'rule']);
  });

  it('reads `require(\'express\')()` as an app', async () => {
    const routes = await outcomes([{
      path: 'server.js',
      source: ["const app = require('express')();", "app.get('/api/x', (req, res) => res.json({ ok: true }));", 'app.listen(1);'].join('\n'),
    }]);
    expect(routes['GET /api/x']).toMatchObject(RULE);
  });

  it('regression: an unresolved use child is an opaque route AND a guard — its routes never vanish silently', async () => {
    const routes = await one([
      ...EXPRESS,
      'function makeRouter() { return null; }',
      "app.use('/api', makeRouter());",
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
      'app.listen(1);',
    ]);
    expect(routes['ANY (routes from app.use …)']).toEqual(OPAQUE);
    expect(routes['GET /api/x']).toMatchObject(MIDDLEWARE);
  });

  it('a package\'s middleware and a function the project exports are guards only, never opaque routes', async () => {
    const routes = await outcomes([
      {
        path: 'server.ts',
        source: [
          "import express from 'express';", "import session from 'express-session';", "import { requireAuth } from './auth';",
          'const app = express();', "app.use(session({ secret: 'x' }));", "app.use('/api/me', requireAuth);",
          "app.get('/api/me', (req, res) => res.json({ ok: true }));", 'app.listen(1);',
        ].join('\n'),
      },
      { path: 'auth.ts', source: 'export function requireAuth(req, res, next) { next(); }' },
    ]);
    expect(routes['ANY (routes from app.use …)']).toBeUndefined();
    expect(routes['GET /api/me']).toMatchObject(MIDDLEWARE);
  });
});

describe('M1 — a terminal registration answers first', () => {
  it('regression: a `use` fallback registered first makes a later /api/x dead on the server — refused', async () => {
    const plan = await planned([
      "import express from 'express';", 'const app = express();',
      "app.use((req, res) => res.sendFile('dist/index.html'));",
      "app.get('/api/x', (req, res) => res.json({ ok: true }));", 'app.listen(1);',
    ]);
    expect(plan['GET /api/x']).toEqual(CONFLICT);
  });

  it('regression: a pattern verb route registered first refuses what it covers, not what it does not', async () => {
    const plan = await planned([
      "import express from 'express';", 'const app = express();',
      "app.get('/api/*', (req, res) => res.json({}));",
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
      "app.post('/api/x', (req, res) => res.json({ ok: true }));", 'app.listen(1);',
    ]);
    expect(plan['GET /api/x']).toEqual(CONFLICT);
    expect(plan['POST /api/x']).toMatchObject(RULE);
  });

  it('marks a route terminal only when its final function is local and nothing hands the request on', async () => {
    const detected = await detectServer([{
      path: 'server.ts',
      source: [
        ...EXPRESS, "app.get('/api/a', (req, res) => res.json({}));", "app.get('/api/b', requireAuth, (req, res) => res.json({}));",
        "app.get('/api/c', (req, res, next) => next());", 'app.listen(1);',
      ].join('\n'),
    }], parse);
    const terminal = Object.fromEntries(detected!.routes.map((r) => [r.path, r.terminal]));
    expect(terminal).toEqual({ '/api/a': true, '/api/b': false, '/api/c': false });
  });
});

describe('L1 — each call of a chain is its own registration step', () => {
  it('regression: `app.get(\'/api/items/:id\', …).get(\'/api/items/new\', …)` — :id registered first keeps answering; /new is refused', async () => {
    const plan = await planned([
      "import express from 'express';", 'const app = express();',
      "app.get('/api/items/:id', (req, res) => res.json({ id: req.params.id })).get('/api/items/new', (req, res) => res.json({ fresh: true }));",
      'app.listen(1);',
    ]);
    // Before L1 both calls shared one order step (the chain's start), so the order was unknown and BOTH were refused.
    expect(plan['GET /api/items/:id']).toMatchObject(RULE);
    expect(plan['GET /api/items/new']).toEqual(CONFLICT);
  });
});

describe('L3 — a guard\'s own imports are hashed, transitively and capped', () => {
  const files = (tokenBody: string, extra: SourceFile[] = [], tokenImports = ''): SourceFile[] => [
    {
      path: 'server.ts',
      source: [
        ...EXPRESS, "app.use('/api/me', requireAuth);",
        "app.get('/api/me', (req, res) => res.json({ ok: true }));", "app.get('/api/health', (req, res) => res.json({ ok: true }));", 'app.listen(1);',
      ].join('\n'),
    },
    { path: 'auth.ts', source: "import { verify } from './token';\nexport function requireAuth(req, res, next) { return verify(req) ? next() : res.sendStatus(401); }" },
    { path: 'token.ts', source: `${tokenImports}export function verify(req) { ${tokenBody} }` },
    ...extra,
  ];
  const hashes = async (f: SourceFile[], options?: DetectOptions) =>
    Object.fromEntries(((await detectServer(f, parse, options))?.routes ?? []).map((r) => [`${r.method} ${r.path}`, r.bodyHash]));

  it('regression: editing a file the guard imports (not the guard itself) changes the guarded route\'s hash', async () => {
    const before = await hashes(files('return !!req.user;'));
    const after = await hashes(files('return true;'));
    expect(after['GET /api/me']).not.toBe(before['GET /api/me']);
    expect(after['GET /api/health']).toBe(before['GET /api/health']);
  });

  it('regression: a guard that imports a file detection did not read is opaque-entry', async () => {
    const routes = await outcomes(files('return !!req.user;', [], "import { secret } from './keys';\n"), { listed: new Set(['keys.ts']) });
    expect(routes['GET /api/me']).toEqual(OPAQUE);
    expect(routes['GET /api/health']).toMatchObject(RULE);
  });

  it('regression: a local guard calling an imported helper hashes that dependency too', async () => {
    const withGuard = (body: string) => hashes([
      { path: 'server.ts', source: [
        "import express from 'express'; import { verify } from './token'; const app = express();",
        "app.use((req, res, next) => verify(req) && next());",
        "app.get('/api/me', (req, res) => res.json({})); app.listen(1);",
      ].join('\n') },
      { path: 'token.ts', source: 'export const verify = req => ' + body },
    ]);
    expect(await withGuard('req.user')).not.toEqual(await withGuard('true'));
  });

  it('regression: the guard source cap counts UTF-8 bytes across files', async () => {
    const routes = await outcomes(files('return true;', [
      { path: 'large.ts', source: '// ' + '\u754c'.repeat(50000) },
    ], "import './large'; // " + '\u754c'.repeat(50000) + '\n'));
    expect(routes['GET /api/me']).toEqual(OPAQUE);
    expect(routes['GET /api/health']).toMatchObject(RULE);
  });

  it('regression: a guard whose imports run past the depth cap is opaque-entry', async () => {
    const chain: SourceFile[] = [1, 2, 3, 4, 5].map((n) => ({
      path: `d${n}.ts`,
      source: n < 5 ? `import { x as y } from './d${n + 1}';\nexport const x = y;` : 'export const x = 1;',
    }));
    const routes = await outcomes(files('return !!req.user;', chain, "import { x } from './d1';\n"));
    expect(routes['GET /api/me']).toEqual(OPAQUE);
  });
});

describe('L10 — export chains', () => {
  it('regression: `export * from` passes a named sub-app on', async () => {
    const routes = await outcomes([
      { path: 'server.ts', source: ["import { Hono } from 'hono';", "import { todos } from './routes';", 'const app = new Hono();', "app.route('/api', todos);", 'export default app;'].join('\n') },
      { path: 'routes/index.ts', source: "export * from './todos';" },
      { path: 'routes/todos.ts', source: ["import { Hono } from 'hono';", 'export const todos = new Hono();', "todos.get('/todos', (c) => c.json([]));"].join('\n') },
    ]);
    expect(routes['GET /api/todos']).toMatchObject(RULE);
    expect(routes['GET /todos']).toBeUndefined();
  });

  it('regression: `exports.todos = todos` resolves through `routes.todos`', async () => {
    const routes = await outcomes([
      { path: 'server.js', source: ["const express = require('express');", "const routes = require('./routes');", 'const app = express();', "app.use('/api', routes.todos);", 'app.listen(3000);'].join('\n') },
      { path: 'routes.js', source: ["const express = require('express');", 'const todos = express.Router();', "todos.get('/todos', (req, res) => res.json([]));", 'exports.todos = todos;'].join('\n') },
    ]);
    expect(routes['GET /api/todos']).toMatchObject(RULE);
  });

  it('regression: `module.exports = router` behind a `module.exports = { todos }` barrel resolves', async () => {
    const routes = await outcomes([
      { path: 'server.js', source: ["const express = require('express');", "const { todos } = require('./routes');", 'const app = express();', "app.use('/api', todos);", 'app.listen(3000);'].join('\n') },
      { path: 'routes/index.js', source: ["const todos = require('./todos');", 'module.exports = { todos };'].join('\n') },
      { path: 'routes/todos.js', source: ["const { Router } = require('express');", 'const router = Router();', "router.get('/todos', (req, res) => res.json([]));", 'module.exports = router;'].join('\n') },
    ]);
    expect(routes['GET /api/todos']).toMatchObject(RULE);
    expect(routes['ANY (routes from app.use …)']).toBeUndefined();
  });
});

describe('guards carried for the approval panel', () => {
  it('lists the short text of each guard in front of a route; none for an unguarded one', async () => {
    const detected = await detectServer([{
      path: 'server.ts',
      source: [...EXPRESS, "app.get('/api/me', requireAuth, (req, res) => res.json({}));", "app.get('/api/open', (req, res) => res.json({}));", 'app.listen(1);'].join('\n'),
    }], parse);
    const guards = Object.fromEntries(detected!.routes.map((r) => [r.path, r.guards]));
    expect(guards).toEqual({ '/api/me': ['requireAuth'], '/api/open': [] });
  });
});
