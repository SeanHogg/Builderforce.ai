/**
 * Round 5 detection fixes: a `:param` guard path is a pattern (H1); harmless middleware
 * held in a const, case-insensitive prefixes and rest-parameter functions (L5); and a
 * guarded route's hash covers the guard's own source (L7).
 */
import { describe, expect, it } from 'vitest';
import { classifyRoute } from './classify';
import { detectServer, type SourceFile } from './detect';
import { guardApplies } from './detectHelpers';

const { parseSync } = await import('oxc-parser');
const parse = (path: string, source: string) => parseSync(path, source);

const detect = (files: SourceFile[]) => detectServer(files, parse);
const outcomes = async (files: SourceFile[]) =>
  Object.fromEntries(((await detect(files))?.routes ?? []).map((r) => [`${r.method} ${r.path}`, classifyRoute(r, []).outcome]));
const one = (lines: string[]) => outcomes([{ path: 'server.ts', source: lines.join('\n') }]);
const EXPRESS = ["import express from 'express';", "import { requireAuth } from './auth';", 'const app = express();', 'app.listen(1);'];
const MIDDLEWARE = { status: 'needsAgent', reason: 'middleware' };

describe('H1 — a :param segment is a pattern', () => {
  it('regression: a guard on /todos/:id guards POST /todos/import (`:id` matches `import`)', async () => {
    const routes = await one([
      ...EXPRESS,
      'const todos = [];',
      "app.get('/api/todos/:id', requireAuth);",
      "app.post('/api/todos/import', (req, res) => { todos.push(req.body); res.status(201).json({ ok: true }); });",
    ]);
    expect(routes['POST /api/todos/import']).toMatchObject(MIDDLEWARE);
  });

  it('regression: app.use(\'/users/:uid\', auth) guards a router mounted at /users/:userId — the names differ', async () => {
    const routes = await one([
      ...EXPRESS,
      'const users = express.Router();',
      "users.get('/profile', (req, res) => res.json({ ok: true }));",
      "app.use('/api/users/:uid', requireAuth);",
      "app.use('/api/users/:userId', users);",
      "app.get('/api/health', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/users/:userId/profile']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/health']).toMatchObject({ status: 'rule' });
  });

  it('cuts the literal prefix at the first :param, as at a wildcard', () => {
    expect(guardApplies('/todos/x', '/todos/:id')).toBe(true);
    expect(guardApplies('/users/7/posts/1', '/users/:uid/posts')).toBe(true);
    expect(guardApplies('/todos/import', '/todos/:id')).toBe(true);
    expect(guardApplies('/todos/:id', '/todos/import')).toBe(true);
    expect(guardApplies('/notes/1', '/todos/:id')).toBe(false);
  });
});

describe('L5 — harmless consts, case and rest parameters', () => {
  it('regression: `const corsMw = cors(); app.use(corsMw)` is harmless, like app.use(cors())', async () => {
    const routes = await one([
      "import express from 'express';", "import cors from 'cors';", 'const app = express();',
      'const corsMw = cors();', 'app.use(corsMw);',
      "app.get('/api/health', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/health']).toMatchObject({ status: 'rule' });
  });

  it('a const built by any other package is still a guard', async () => {
    const routes = await one([
      "import express from 'express';", "import rateLimit from 'express-rate-limit';", 'const app = express();',
      'const limiter = rateLimit({ max: 5 });', 'app.use(limiter);',
      "app.get('/api/health', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/health']).toMatchObject(MIDDLEWARE);
  });

  it('regression: prefixes match case-insensitively, as Express does', async () => {
    const routes = await one([...EXPRESS, "app.use('/API/Admin', requireAuth);", "app.get('/api/admin/stats', (req, res) => res.json({ ok: true }));"]);
    expect(routes['GET /api/admin/stats']).toMatchObject(MIDDLEWARE);
  });

  it('regression: a local `(...args)` function takes next — it guards, it is not a terminal fallback', async () => {
    const routes = await one([
      ...EXPRESS,
      'app.use((...args) => args[2]());',
      "app.get('/api/health', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/health']).toMatchObject(MIDDLEWARE);
    expect(routes['ANY /*']).toBeUndefined();
  });
});

describe('L7 — a guarded route’s hash covers the guard’s source', () => {
  const server = (authBody: string, local = 'return next();'): SourceFile[] => [
    { path: 'auth.ts', source: `export function requireAuth(req, res, next) { ${authBody} }` },
    {
      path: 'server.ts',
      source: [
        ...EXPRESS,
        `function audit(req, res, next) { ${local} }`,
        "app.use('/api/admin', audit);",
        "app.use('/api/me', requireAuth);",
        "app.get('/api/me', (req, res) => res.json({ ok: true }));",
        "app.get('/api/admin/x', (req, res) => res.json({ ok: true }));",
        "app.get('/api/health', (req, res) => res.json({ ok: true }));",
      ].join('\n'),
    },
  ];
  const hashes = async (files: SourceFile[]) =>
    Object.fromEntries(((await detect(files))?.routes ?? []).map((r) => [`${r.method} ${r.path}`, r.bodyHash]));

  it('regression: editing an imported requireAuth changes the guarded route’s hash, so its approved handler goes stale', async () => {
    const before = await hashes(server('if (!req.user) return res.status(401).end(); next();'));
    const after = await hashes(server('next();'));
    expect(after['GET /api/me']).not.toBe(before['GET /api/me']);
    expect(after['GET /api/health']).toBe(before['GET /api/health']);
    expect(after['GET /api/admin/x']).toBe(before['GET /api/admin/x']);
  });

  it('regression: editing a local guard function changes the hash of the routes it guards', async () => {
    const before = await hashes(server('next();', 'return next();'));
    const after = await hashes(server('next();', 'if (!req.admin) return res.status(403).end(); next();'));
    expect(after['GET /api/admin/x']).not.toBe(before['GET /api/admin/x']);
    expect(after['GET /api/me']).toBe(before['GET /api/me']);
  });
});
