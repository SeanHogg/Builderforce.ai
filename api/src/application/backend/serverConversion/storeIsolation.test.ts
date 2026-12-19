import { expect, it, vi } from 'vitest';
import { checkedProposals, planServerConversion, type ConversionScope } from './service';

const files = vi.hoisted(() => new Map<string, string>());
vi.mock('../../ide/workspaceStore', () => ({
  listWorkspaceFiles: async () => Array.from(files, ([path, text]) => ({ path, size: text.length })),
  readWorkspaceFile: async (_bucket: unknown, _project: number, path: string) => files.get(path) ?? null,
}));
vi.mock('../../connectors/connectorService', () => ({ connectionCountsByConnector: async () => new Map() }));
vi.mock('../../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
}));
vi.mock('./collections', async (original) => ({
  ...await original<typeof import('./collections')>(),
  takenConversionCollections: async () => new Set(),
}));

const { parseSync } = await import('oxc-parser');
const scope: ConversionScope = {
  projectId: 1, tenantId: 1, env: {} as never, db: {} as never, bucket: {} as never,
  parse: (path, source) => parseSync(path, source),
};

it('regression: a public list cannot read another module’s local records through a shared collection name', async () => {
  files.set('server.js', `
    import express from 'express';
    import contacts from './contacts';
    import posts from './posts';
    const app = express();
    app.use('/api/contacts', contacts);
    app.use('/api/posts', posts);
    app.listen(3000);
  `);
  const moduleHead = "import { Router } from 'express'; const router = Router(); const records = []; export default router;";
  files.set('contacts.js', moduleHead + "router.post('/', (req,res) => { records.push(req.body); res.json({ok:true}); });");
  files.set('posts.js', moduleHead + "router.get('/', (req,res) => res.json(records));");
  const plan = await planServerConversion(scope);
  if (!plan) throw new Error('Missing conversion plan');
  expect(plan.ambiguousCollections).toEqual(['srv-records']);
  expect(plan.routes).toHaveLength(2);
  for (const route of plan.routes) {
    expect(route.outcome).toMatchObject({ status: 'needsAgent', reason: 'multiple-stores' });
  }
  const read = plan.routes.find(r => r.method === 'GET')!;
  if (read.outcome.status !== 'needsAgent') throw new Error('Missing proposal target');
  const name = read.outcome.handlerName;
  files.set(`.builderforce/conversion/proposed/${name}.json`, JSON.stringify({
    name, route: '/posts', method: 'GET', verify: 'none', source: { bodyHash: read.bodyHash },
    steps: [{ kind: 'data', id: 'rows', collection: 'srv-records' }], respond: { kind: 'json', body: {} },
  }));
  expect(await checkedProposals(scope, plan)).toMatchObject([{ ok: false, reason: expect.stringContaining('srv-records') }]);
});
