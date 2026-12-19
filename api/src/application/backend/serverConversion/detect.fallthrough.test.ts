import { describe, expect, it } from 'vitest';
import { classifyRoute } from './classify';
import { detectServer, type SourceFile } from './detect';

const { parseSync } = await import('oxc-parser');
const parse = (path: string, source: string) => parseSync(path, source);

const outcomes = async (files: SourceFile[]) => {
  const detected = await detectServer(files, parse);
  return Object.fromEntries((detected?.routes ?? []).map((r) => [`${r.method} ${r.path}`, classifyRoute(r, []).outcome]));
};
const one = (lines: string[]) => outcomes([{ path: 'server.ts', source: lines.join('\n') }]);
const EXPRESS = ["import express from 'express';", "import { requireAuth } from './auth';", 'const app = express();', 'app.listen(1);'];
const MIDDLEWARE = { status: 'needsAgent', reason: 'middleware' };

describe('round 4, H3 — an unreadable function on a LITERAL path guards that path', () => {
  it('regression: app.all(\'/api/me\', requireAuth) then app.get(\'/api/me\', …) never publishes GET as public', async () => {
    const routes = await one([
      ...EXPRESS,
      "app.all('/api/me', requireAuth);",
      "app.get('/api/me', (req, res) => res.json({ ok: true }));",
      "app.get('/api/health', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/me']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/health']).toMatchObject({ status: 'rule' });
  });

  it('regression: whatever the method — a POST behind app.get(\'/api/me\', requireAuth) is guarded too', async () => {
    const routes = await one([
      ...EXPRESS,
      "app.get('/api/me', requireAuth);",
      "app.post('/api/me', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['POST /api/me']).toMatchObject(MIDDLEWARE);
  });

  it('regression: the inline form app.get(\'/api/me\', requireAuth, handler) is middleware', async () => {
    const routes = await one([...EXPRESS, "app.get('/api/me', requireAuth, (req, res) => res.json({ ok: true }));"]);
    expect(routes['GET /api/me']).toMatchObject(MIDDLEWARE);
  });
});

describe('round 4, M1 — a router\'s use() guards its siblings at the same prefix', () => {
  it('regression: app.use(\'/api/private\', authRouter); app.use(\'/api/private\', todosRouter) puts todos behind auth', async () => {
    const routes = await outcomes([
      {
        path: 'server.ts',
        source: [
          "import express from 'express';",
          "import authRouter from './auth';",
          "import todosRouter from './todos';",
          'const app = express();',
          "app.use('/api/private', authRouter);",
          "app.use('/api/private', todosRouter);",
          "app.get('/api/health', (req, res) => res.json({ ok: true }));",
          'app.listen(3000);',
        ].join('\n'),
      },
      {
        path: 'auth.ts',
        source: [
          "import { Router } from 'express';",
          "import { requireAuth } from './session';",
          'const r = Router();',
          'r.use(requireAuth);',
          'export default r;',
        ].join('\n'),
      },
      {
        path: 'todos.ts',
        source: ["import { Router } from 'express';", 'const r = Router();', "r.get('/todos', (req, res) => res.json([]));", 'export default r;'].join('\n'),
      },
    ]);
    expect(routes['GET /api/private/todos']).toMatchObject(MIDDLEWARE);
    expect(routes['GET /api/health']).toMatchObject({ status: 'rule' });
  });

  it('a router\'s guard at another prefix leaves siblings alone', async () => {
    const routes = await one([
      ...EXPRESS,
      'const admin = express.Router();',
      'admin.use(requireAuth);',
      'const pub = express.Router();',
      "pub.get('/ping', (req, res) => res.json({ ok: true }));",
      "app.use('/admin', admin);",
      "app.use('/api', pub);",
      'app.listen(1);',
    ]);
    expect(routes['GET /api/ping']).toMatchObject({ status: 'rule' });
  });
});

describe('round 4, L5 — a local use() function that takes no next is a terminal fallback', () => {
  it('regression: app.use((req, res) => res.sendFile(index)) guards nothing and is listed as its own route', async () => {
    const routes = await one([
      "import express from 'express';",
      'const app = express();',
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
      "app.use((req, res) => res.sendFile('dist/index.html'));",
      'app.listen(1);',
    ]);
    expect(routes['GET /api/x']).toMatchObject({ status: 'rule' });
    expect(routes['ANY /*']).toBeDefined();
    expect(routes['ANY /*']).not.toMatchObject({ status: 'rule' });
  });

  it('a local use() function that takes next is still a guard', async () => {
    const routes = await one([
      "import express from 'express';",
      'const app = express();',
      'function gate(req, res, next) { return req.user ? next() : res.sendStatus(401); }',
      'app.use(gate);',
      "app.get('/api/x', (req, res) => res.json({ ok: true }));",
    ]);
    expect(routes['GET /api/x']).toMatchObject(MIDDLEWARE);
  });
});
