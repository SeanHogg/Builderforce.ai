import { expect, it } from 'vitest';
import { detectServer } from './detect';

const { parseSync } = await import('oxc-parser');

it.each(['function report(req, res)', 'const report = (req, res) =>'])(
  'regression: an edit to a separately defined guarded handler invalidates its approval (%s)',
  async (declaration) => {
    const hash = async (value: number) => {
      const source = `
        import express from 'express';
        const app = express();
        function auth(req, res, next) { if (req.user) next(); }
        app.use(auth);
        ${declaration} { res.json({ value: ${value} }); }
        app.get('/api/report', report);
        app.listen(3000);
      `;
      const result = await detectServer([{ path: 'server.js', source }], (path, text) => parseSync(path, text));
      const route = result!.routes.find(r => r.path === '/api/report')!;
      expect(route.middleware).toBe(true);
      return route.bodyHash;
    };
    expect(await hash(1)).not.toBe(await hash(2));
  },
);

async function guarded(policy: string, helpers = 'const allowed = req => verify(req);') {
  const server = [
    "import express from 'express'; import { verify } from './policy'; const app = express();",
    helpers,
    'function auth(req, res, next) { if (allowed(req)) next(); else res.sendStatus(403); }',
    "app.use('/api/me', auth);",
    "app.get('/api/me', (req, res) => res.json({}));",
    "app.get('/api/ping', (req, res) => res.json({}));",
    'app.listen(3000);',
  ].join('\n');
  const result = await detectServer([
    { path: 'server.ts', source: server }, { path: 'policy.ts', source: 'export const verify = req => ' + policy },
  ], (path, source) => parseSync(path, source));
  return Object.fromEntries(result!.routes.map(r => [r.path, r]));
}

it('regression: changing an imported policy reached via a local helper invalidates only the guarded route', async () => {
  const before = await guarded('req.user');
  const after = await guarded('true');
  expect(before['/api/me']!.bodyHash).not.toBe(after['/api/me']!.bodyHash);
  expect(before['/api/ping']!.bodyHash).toBe(after['/api/ping']!.bodyHash);
  const edited = await guarded('req.user', 'const allowed = req => !verify(req);');
  expect(before['/api/me']!.bodyHash).not.toBe(edited['/api/me']!.bodyHash);
});

it('regression: recursive helpers terminate and over-depth guard dependencies are opaque', async () => {
  const cyclic = await guarded('true', 'function allowed(req) { return req.parent ? allowed(req.parent) : verify(req); }');
  expect(cyclic['/api/me']!.pathIssue).toBeNull();
  const deep = await guarded('true', 'const allowed = a, a = b, b = c, c = d, d = e, e = verify;');
  expect(deep['/api/me']!.pathIssue).toBe('opaque-entry');
  expect(deep['/api/ping']!.pathIssue).toBeNull();
});
