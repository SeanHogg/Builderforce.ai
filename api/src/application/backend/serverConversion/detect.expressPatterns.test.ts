import { expect, it } from 'vitest';
import { classifyRoute } from './classify';
import { detectServer } from './detect';
import { dedupeRoutes, registrationOrderConflicts } from './planChecks';

const { parseSync } = await import('oxc-parser');

async function plan(...registrations: string[]) {
  const source = [
    "import express from 'express'; const app = express();",
    "const maintenance = (req, res) => res.send('offline');",
    'function check(req, res, next) { if (req.user) next(); }',
    ...registrations,
    'app.listen(8080);',
  ].join('\n');
  const result = await detectServer([{ path: 'app.js', source }], (path, text) => parseSync(path, text));
  const routes = registrationOrderConflicts(dedupeRoutes(result!.routes.map(r => classifyRoute(r, []))));
  return Object.fromEntries(routes.map(r => [r.method + ' ' + r.path, r.outcome]));
}

const conflict = { status: 'unsupported', reason: 'route-conflict' };

it('regression: an earlier terminal Express optional group covers either form of the URL', async () => {
  const result = await plan(
    "app.get('/api/users{/:id}', maintenance);",
    "app.get('/api/users', (req, res) => res.json({}));",
    "app.get('/api/users/42', (req, res) => res.json({}));",
  );
  expect(result['GET /api/users']).toEqual(conflict);
  expect(result['GET /api/users/42']).toEqual(conflict);
});

it('regression: Express embedded parameter guards cover literal requests on the same pattern', async () => {
  const result = await plan(
    "app.all('/api/item-:id', check);",
    "app.get('/api/item-42', (req, res) => res.json({}));",
  );
  expect(result['ANY /api/item-:id']).toEqual({ status: 'unsupported', reason: 'path-pattern' });
  expect(result['GET /api/item-42']).toMatchObject({ status: 'needsAgent', reason: 'middleware' });
});

it('regression: an embedded parameter fallback refuses a later matching path for its own method', async () => {
  const result = await plan(
    "app.get('/api/item-:id', maintenance);",
    "app.get('/api/item-42', (req, res) => res.json({}));",
    "app.post('/api/item-42', (req, res) => res.json({}));",
  );
  expect(result['GET /api/item-42']).toEqual(conflict);
  expect(result['POST /api/item-42']).toMatchObject({ status: 'rule' });
});

it('regression: Express path arrays retain every terminal pattern with the call order and HTTP method', async () => {
  const result = await plan(
    "app.get('/api/first', (req, res) => res.json({}));",
    "app.get(['/api/*', '/legacy/*'], maintenance);",
    "app.get('/api/x', (req, res) => res.json({}));",
    "app.post('/api/x', (req, res) => res.json({}));",
    "app.all(['/api/old/*', '/api/private/*'], maintenance);",
    "app.delete('/api/private/42', (req, res) => res.json({}));",
  );
  expect(result['GET /api/first']).toMatchObject({ status: 'rule' });
  expect(result['GET /api/x']).toEqual(conflict);
  expect(result['POST /api/x']).toMatchObject({ status: 'rule' });
  expect(result['DELETE /api/private/42']).toEqual(conflict);
  expect(result['GET /legacy/*']).toEqual({ status: 'unsupported', reason: 'path-pattern' });
});

it('regression: an array of guard paths leaves unrelated routes unguarded', async () => {
  const result = await plan(
    "app.get(['/api/a/*', '/api/b/*'], check);",
    "app.get('/api/b/1', (req, res) => res.json({}));",
    "app.get('/api/c', (req, res) => res.json({}));",
  );
  expect(result['GET /api/b/1']).toMatchObject({ status: 'needsAgent', reason: 'middleware' });
  expect(result['GET /api/c']).toMatchObject({ status: 'rule' });
});
