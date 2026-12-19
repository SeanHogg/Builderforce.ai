import { expect, it } from 'vitest';
import { classifyRoute } from './classify';
import { detectServer } from './detect';
import { dedupeRoutes, registrationOrderConflicts } from './planChecks';

const { parseSync } = await import('oxc-parser');

it('regression: a terminal Hono on() refuses only later registrations for the same methods and paths', async () => {
  const source = [
    "import { Hono } from 'hono'; const app = new Hono();",
    "app.get('/api/first', c => c.json({}));",
    "app.on(['GET'], '/api/*', c => c.text('maintenance'));",
    "app.get('/api/x', c => c.json({}));",
    "app.post('/api/x', c => c.json({}));",
    "app.on(['PUT', 'POST'], ['/api/users/*', '/api/orders/:id'], c => c.text('closed'));",
    "app.post('/api/users/import', c => c.json({}));",
    "app.put('/api/orders/42', c => c.json({}));",
    "app.put('/api/x', c => c.json({}));",
    'export default app;',
  ].join('\n');
  const result = await detectServer([{ path: 'app.ts', source }], (path, text) => parseSync(path, text));
  const plan = registrationOrderConflicts(dedupeRoutes(result!.routes.map(r => classifyRoute(r, []))));
  const get = (method: string, path: string) => plan.find(r => r.method === method && r.path === path);
  expect(get('GET', '/api/*')).toMatchObject({ terminal: true, outcome: { status: 'unsupported' } });
  expect(get('GET', '/api/first')?.outcome.status).toBe('rule');
  expect(get('POST', '/api/x')?.outcome.status).toBe('rule');
  expect(get('PUT', '/api/x')?.outcome.status).toBe('rule');
  const conflict = { status: 'unsupported', reason: 'route-conflict' };
  expect(get('GET', '/api/x')?.outcome).toEqual(conflict);
  expect(get('POST', '/api/users/import')?.outcome).toEqual(conflict);
  expect(get('PUT', '/api/orders/42')?.outcome).toEqual(conflict);
});
