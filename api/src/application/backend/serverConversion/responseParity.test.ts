import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { renderHandlerEngineSource } from '../adapters/handlerEngineSource';
import type { HandlerSpec } from '../handlerSpec';
import { classifyRoute } from './classify';
import { detectServer } from './detect';

const { parseSync } = await import('oxc-parser');

it.each([
  "import express from 'express'; const app = express(); app.get('/api/u/:id', (req,res) => res.json(req.params.id)); app.listen(1);",
  "import { Hono } from 'hono'; const app = new Hono(); app.get('/api/u/:id', c => c.json(c.req.param('id'))); export default app;",
  "import express from 'express'; const app = express(); const todos = []; app.get('/api/u/:id', (req,res) => { const row = todos.find(t => t.ref === req.query.ref); res.json(row.title); }); app.listen(1);",
])('regression: scalar JSON responses require a handler that quotes them', async source => {
  const result = await detectServer([{ path: 'server.ts', source }], (path, text) => parseSync(path, text));
  expect(classifyRoute(result!.routes[0]!, []).outcome).toMatchObject({ status: 'needsAgent', reason: 'unsupported-response' });
});

it.each([
  "req.headers['user-agent']", 'req.headers.authorization', "req.query['sort-by']", "req.body['some-key']",
  "c.req.header('User-Agent')", "c.req.query('sort-by')", "c.req.param('a.b')",
])('regression: request fields the handler template cannot resolve go to the agent (%s)', async field => {
  const source = field.startsWith('c.')
    ? `import { Hono } from 'hono'; const app = new Hono(); app.get('/api/x', c => c.json({ value: ${field} })); export default app;`
    : `import express from 'express'; const app = express(); app.get('/api/x', (req,res) => res.json({ value: ${field} })); app.listen(1);`;
  const result = await detectServer([{ path: 'server.ts', source }], (path, text) => parseSync(path, text));
  expect(classifyRoute(result!.routes[0]!, []).outcome.status).toBe('needsAgent');
});

it('regression: generated handlers preserve bodyless JSON statuses', async () => {
  const handlers: HandlerSpec[] = [204, 205, 304].map(status => ({
    name: 'srv-status-' + status, method: 'GET', route: '/status/' + status, verify: 'none', steps: [],
    respond: { kind: 'json', body: { ignored: true }, status },
  }));
  const dir = mkdtempSync(join(tmpdir(), 'bf-bodyless-'));
  try {
    const file = join(dir, 'engine.mjs');
    writeFileSync(file, renderHandlerEngineSource({
      projectId: 7, tenantId: 1, projectName: 'Status', ingressUrl: 'https://api.test/hooks/tok',
      handlers, connectors: [], secretNames: [], requiredSecretNames: [], apiOrigin: 'https://api.test',
    }));
    const engine = await import(/* @vite-ignore */ pathToFileURL(file).href);
    for (const status of [204, 205, 304]) {
      const res = await engine.handleRequest(new Request('https://app.example/status/' + status), {});
      expect(res.status).toBe(status);
      expect(res.body).toBeNull();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
