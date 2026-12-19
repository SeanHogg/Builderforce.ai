import { expect, it, vi } from 'vitest';
import { serverConversionView } from './view';
import { detectServer } from './detect';
import { classifyRoute } from './classify';
import { serverSources } from './sources';
import { documentHash } from './documentHash';

const live = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock('../index', () => ({ loadHandlers: async () => ({ specs: [] }) }));
vi.mock('./service', () => ({
  canvasStore: () => ({ readServerHandlers: async () => live }),
  planServerConversion: async () => ({ routes: [{
    path: '/api/a', method: 'GET', bodyHash: 'same',
    outcome: { status: 'needsAgent', reason: 'middleware', handlerName: 'srv-a' },
  }] }),
  checkedProposals: async () => [
    { ok: true, name: 'srv-a', route: { guards: ['checkSession'] }, document: { guards: [] } },
    { ok: true, name: 'srv-b', route: { guards: [] }, document: { guards: ['fake'] } },
  ],
}));

it('regression: the panel offers conversion again when the agent reason changes with the same body', async () => {
  const doc = { name: 'srv-a' };
  live.set('srv-a', { ...doc, source: { by: 'agent', reason: 'computation', bodyHash: 'same', docHash: await documentHash(doc) } });
  const view = await serverConversionView({} as never);
  expect(view.live['srv-a']).toEqual({ by: 'agent', stale: true });
  live.clear();
});

it('regression: each agent proposal shows guards from the detected route, including an explicit empty list for public routes', async () => {
  const view = await serverConversionView({} as never);
  expect(view.proposals.map((p) => p.guards)).toEqual([['checkSession'], []]);
});

const { parseSync } = await import('oxc-parser');
const detect = async (extra: string) => {
  const files = serverSources([
    { path: 'app.ts', source: "import { Hono } from 'hono'; const app = new Hono(); app.get('/api/health', c => c.json({})); export default app;" },
    { path: 'entry.ts', source: extra },
  ]);
  const result = await detectServer(files, (path, source) => parseSync(path, source));
  return classifyRoute(result!.routes.find(r => r.path === '/api/health')!, []).outcome;
};

it('regression: an unresolved import in a separate entry file prevents trusting the default export', async () => {
  expect(await detect("import '~/unknown';")).toMatchObject({ status: 'needsAgent' });
});

it('regression: an explicit host in a separate entry file can serve an imported app despite an unresolved import', async () => {
  expect(await detect("import '~/unknown'; import app from './app'; Bun.serve({ fetch: app.fetch });")).toMatchObject({ status: 'rule' });
});
