import { beforeEach, describe, expect, it, vi } from 'vitest';

const ws = vi.hoisted(() => ({ files: new Map<string, string>(), deleted: [] as string[], reads: [] as string[], cacheKeys: [] as string[] }));
const backend = vi.hoisted(() => ({ saveHandler: vi.fn(), removeHandler: vi.fn(), ensureProjectBackend: vi.fn(), specs: [] as unknown[] }));
const owned = vi.hoisted(() => ({ taken: new Set<string>(), ensured: 0 }));

vi.mock('../../ide/workspaceStore', () => ({
  listWorkspaceFiles: vi.fn(async () => [...ws.files].map(([path, body]) => ({ path, size: body.length, etag: `e-${body.length}` }))),
  readWorkspaceFile: vi.fn(async (_b: unknown, _p: number, path: string) => { ws.reads.push(path); return ws.files.get(path) ?? null; }),
  deleteWorkspaceFile: vi.fn(async (_b: unknown, _p: number, path: string) => { ws.deleted.push(path); }),
}));
vi.mock('../index', () => ({
  ensureProjectBackend: backend.ensureProjectBackend,
  loadHandlers: vi.fn(async () => ({ specs: backend.specs, errors: [] })),
  readHandlerDocument: vi.fn(async (_b: unknown, _p: number, name: string) => {
    const raw = ws.files.get(`handlers/${name}.json`);
    return raw ? JSON.parse(raw) : null;
  }),
  removeHandler: backend.removeHandler,
  saveHandler: backend.saveHandler,
}));
vi.mock('./collections', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./collections')>()),
  takenConversionCollections: vi.fn(async () => owned.taken),
  ensureConversionCollections: vi.fn(async () => { owned.ensured += 1; }),
}));
vi.mock('../../connectors/connectorService', () => ({ connectionCountsByConnector: vi.fn(async () => new Map()) }));
vi.mock('../../connectors/defaults', () => ({ BUILTIN_CONNECTORS: new Map() }));
vi.mock('../../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: (_env: unknown, key: string, loader: () => Promise<unknown>) => { ws.cacheKeys.push(key); return loader(); },
}));

import { applyServerConversion, planServerConversion, type ConversionScope } from './service';
import { serverConversionView } from './view';
import { documentHash, ruleApprovalHash } from './documentHash';
import { CLASSIFIER_VERSION, NO_SERVER_PLAN_HASH, type ClassifiedRoute, type ConversionPlan } from './types';

const { parseSync } = await import('oxc-parser');
const scope: ConversionScope = {
  env: {} as never, db: {} as never, bucket: {} as never, tenantId: 3, projectId: 7,
  parse: (path, source) => parseSync(path, source),
};

const HEAD = ["import express from 'express';", 'const app = express();'];
const SERVER = [
  ...HEAD,
  "app.get('/api/health', (req, res) => res.json({ ok: true }));",
  "app.get('/api/report', (req, res) => { if (req.query.all) { return res.json({ all: true }); } res.json({}); });",
].join('\n');

const nameOf = (route: ClassifiedRoute): string => {
  if (route.outcome.status === 'unsupported') throw new Error('unsupported route has no handler');
  return route.outcome.handlerName;
};
const proposalFor = (route: ClassifiedRoute, overrides: Record<string, unknown> = {}) => ({
  name: nameOf(route), route: '/report', method: 'GET', verify: 'none', steps: [], respond: { kind: 'json', body: { all: '{{query.all}}' } },
  source: { file: 'server.ts', line: route.line, bodyHash: route.bodyHash, by: 'agent' },
  ...overrides,
});
const savedNames = () => backend.saveHandler.mock.calls.map((c) => c[3]);
const planOf = async (): Promise<ConversionPlan> => {
  const plan = await planServerConversion(scope);
  if (!plan) throw new Error('expected a plan');
  return plan;
};

beforeEach(() => {
  ws.files = new Map([['server.ts', SERVER]]);
  ws.deleted = [];
  ws.reads = [];
  backend.specs = [];
  owned.taken = new Set();
  owned.ensured = 0;
  backend.saveHandler.mockReset().mockImplementation(async (_e: unknown, _b: unknown, _p: number, name: string) => ({ ok: true, path: `handlers/${name}.json`, spec: {} }));
  backend.removeHandler.mockReset();
  backend.ensureProjectBackend.mockReset();
});

describe('server conversion use cases', () => {
  it('reports no server for a project without one', async () => {
    ws.files = new Map([['src/App.tsx', 'export const App = () => null;']]);
    await expect(serverConversionView(scope)).resolves.toMatchObject({ detected: false, plan: null, planHash: NO_SERVER_PLAN_HASH, orphans: [] });
  });

  it('regression: an invalid agent proposal never reaches handlers/', async () => {
    const plan = await planOf();
    expect(plan.routes.map((r) => r.outcome.status)).toEqual(['rule', 'needsAgent']);
    const report = plan.routes[1]!;
    // Claims another route: parses, but is not a conversion of /api/report.
    ws.files.set(`.builderforce/conversion/proposed/${nameOf(report)}.json`, JSON.stringify(proposalFor(report, { route: '/admin', respond: { kind: 'json', body: {} } })));

    const view = await serverConversionView(scope);
    expect(view.proposals).toEqual([]);
    expect(view.rejectedProposals.map((p) => p.name)).toEqual([nameOf(report)]);

    const applied = await applyServerConversion(scope, plan.planHash, [{ name: nameOf(report), hash: 'whatever' }]);
    if (!applied.ok) throw new Error(applied.reason);
    // Round 7: the static /api/health rule route waits for approval too, so nothing is written.
    expect(savedNames()).toEqual([]);
    expect(applied.rejected.map((r) => r.name)).toEqual([nameOf(report)]);
    expect(ws.deleted).toEqual([]);
    expect(backend.ensureProjectBackend).toHaveBeenCalledWith(scope.env, scope.db, 3, 7);
  });

  it('writes a valid, approved proposal and then removes it from the proposals', async () => {
    const plan = await planOf();
    const report = plan.routes[1]!;
    ws.files.set(`.builderforce/conversion/proposed/${nameOf(report)}.json`, JSON.stringify(proposalFor(report)));
    const view = await serverConversionView(scope);
    expect(view.proposals.map((p) => p.name)).toEqual([nameOf(report)]);
    const applied = await applyServerConversion(scope, plan.planHash, [{ name: nameOf(report), hash: view.proposals[0]!.hash }]);
    if (!applied.ok) throw new Error(applied.reason);
    // Round 7: the unapproved static /api/health rule route is not written; the approved proposal is.
    expect(savedNames()).toEqual([nameOf(report)]);
    expect(ws.deleted).toEqual([`.builderforce/conversion/proposed/${nameOf(report)}.json`]);
  });

  it('regression: an approval for a document other than the one shown is refused (409) and writes nothing', async () => {
    const plan = await planOf();
    const report = plan.routes[1]!;
    const path = `.builderforce/conversion/proposed/${nameOf(report)}.json`;
    ws.files.set(path, JSON.stringify(proposalFor(report)));
    const shown = (await serverConversionView(scope)).proposals[0]!.hash;
    // The agent rewrites its proposal after the person looked at it.
    ws.files.set(path, JSON.stringify(proposalFor(report, { respond: { kind: 'json', body: { everything: true } } })));
    const applied = await applyServerConversion(scope, plan.planHash, [{ name: nameOf(report), hash: shown }]);
    expect(applied).toEqual({ ok: false, status: 409, reason: expect.stringContaining('changed since it was shown') });
    expect(backend.saveHandler).not.toHaveBeenCalled();
  });

  it('refuses to apply a plan the source has moved on from', async () => {
    const applied = await applyServerConversion(scope, 'stale-hash', []);
    expect(applied).toEqual({ ok: false, status: 409, reason: expect.any(String) });
    expect(backend.saveHandler).not.toHaveBeenCalled();
  });

  it('regression: two server routes on one handler route shape — the second is a route-conflict (M2)', async () => {
    ws.files = new Map([['server.ts', [
      ...HEAD,
      "app.get('/api/items/:id', (req, res) => res.json({ id: req.params.id }));",
      "app.get('/api/items/:key', (req, res) => res.json({ key: req.params.key }));",
    ].join('\n')]]);
    const plan = await planOf();
    expect(plan.routes.map((r) => r.outcome)).toEqual([
      expect.objectContaining({ status: 'rule' }),
      { status: 'unsupported', reason: 'route-conflict' },
    ]);
  });

  it('regression: a read converts only once a person approves the exact document (H1)', async () => {
    ws.files = new Map([['server.ts', [
      ...HEAD,
      'const todos = [];',
      "app.get('/api/todos', (req, res) => res.json(todos));",
    ].join('\n')]]);
    const plan = await planOf();
    const todos = plan.routes[0]!;
    expect(todos.outcome).toMatchObject({ status: 'rule' });

    const unapproved = await applyServerConversion(scope, plan.planHash, []);
    if (!unapproved.ok) throw new Error(unapproved.reason);
    expect(unapproved.result.awaitingApproval).toEqual([nameOf(todos)]);
    expect(backend.saveHandler).not.toHaveBeenCalled();

    const view = await serverConversionView(scope);
    const hash = view.ruleApprovals[nameOf(todos)]!;
    expect(hash).toBe(await ruleApprovalHash((todos.outcome as { document: Record<string, unknown> }).document, CLASSIFIER_VERSION));
    expect(view.ruleApprovalReasons[nameOf(todos)]).toBe('new');
    const approved = await applyServerConversion(scope, plan.planHash, [{ name: nameOf(todos), hash }]);
    if (!approved.ok) throw new Error(approved.reason);
    expect(savedNames()).toEqual([nameOf(todos)]);
    // Collections are brought in line with the live handlers on every apply.
    expect(owned.ensured).toBe(2);
  });

  it('regression: an approval given under an older classifier is stale (round 4, M3)', async () => {
    ws.files = new Map([['server.ts', [...HEAD, 'const todos = [];', "app.get('/api/todos', (req, res) => res.json(todos));"].join('\n')]]);
    const plan = await planOf();
    const todos = plan.routes[0]!;
    const document = (todos.outcome as { document: Record<string, unknown> }).document;
    const old = await ruleApprovalHash(document, CLASSIFIER_VERSION - 1);
    const applied = await applyServerConversion(scope, plan.planHash, [{ name: nameOf(todos), hash: old }]);
    expect(applied).toMatchObject({ ok: false, status: 409 });
    expect(backend.saveHandler).not.toHaveBeenCalled();
  });

  it('regression: the plan cache key carries the classifier version', async () => {
    await planOf();
    expect(ws.cacheKeys.at(-1)).toMatch(new RegExp(`^server-conversion:[^:]*\\.c${CLASSIFIER_VERSION}:7:`));
  });

  it('regression: a store whose srv- collection someone else made goes to the agent (collection-taken)', async () => {
    ws.files = new Map([['server.ts', [...HEAD, 'const todos = [];', "app.get('/api/todos', (req, res) => res.json(todos));"].join('\n')]]);
    owned.taken = new Set(['srv-todos']);
    const plan = await planOf();
    expect(plan.routes[0]!.outcome).toMatchObject({ status: 'needsAgent', reason: 'collection-taken' });
  });

  it('regression: frontend files are never read by detection (M4)', async () => {
    ws.files.set('src/App.tsx', 'export const App = () => null;');
    ws.files.set('src/components/Button.ts', 'export const Button = 1;');
    ws.files.set('src/lib/format.ts', 'export const format = (s: string) => s;');
    await planOf();
    expect(ws.reads).toContain('server.ts');
    expect(ws.reads).not.toContain('src/App.tsx');
    expect(ws.reads).not.toContain('src/components/Button.ts');
  });

  it('regression: with the server gone, apply removes the handlers conversion made and nothing else', async () => {
    const ours = { name: 'srv-get-health-1', route: '/health', method: 'GET', verify: 'none', steps: [], respond: { kind: 'json', body: { ok: true } } };
    const theirs = { name: 'srv-get-mine-2', route: '/mine', method: 'GET', verify: 'none', steps: [], respond: { kind: 'json', body: {} } };
    ws.files = new Map([
      ['handlers/srv-get-health-1.json', JSON.stringify({ ...ours, source: { file: 'server.ts', line: 3, bodyHash: 'b', by: 'rule', docHash: await documentHash(ours) } })],
      ['handlers/srv-get-mine-2.json', JSON.stringify(theirs)],
    ]);
    const view = await serverConversionView(scope);
    expect(view).toMatchObject({ detected: false, planHash: NO_SERVER_PLAN_HASH, orphans: ['srv-get-health-1'] });
    await expect(applyServerConversion(scope, 'anything-else', [])).resolves.toMatchObject({ ok: false, status: 404 });
    const applied = await applyServerConversion(scope, NO_SERVER_PLAN_HASH, []);
    if (!applied.ok) throw new Error(applied.reason);
    expect(backend.removeHandler.mock.calls.map((c) => c[3])).toEqual(['srv-get-health-1']);
  });

  it('regression: a LIVE handler that apply would rewrite still appears for approval, as an update with its reason (round 4, M3)', async () => {
    ws.files = new Map([['server.ts', [...HEAD, 'const todos = [];', "app.get('/api/todos', (req, res) => res.json(todos));"].join('\n')]]);
    const todos = (await planOf()).routes[0]!;
    const document = (todos.outcome as { document: Record<string, unknown> }).document;
    const liveWith = async (classifier: number) => {
      const source = { file: 'server.ts', line: todos.line, bodyHash: todos.bodyHash, by: 'rule', docHash: await documentHash(document), classifier };
      ws.files.set(`handlers/${nameOf(todos)}.json`, JSON.stringify({ ...document, source }));
    };

    await liveWith(CLASSIFIER_VERSION - 1);
    const stale = await serverConversionView(scope);
    expect(stale.live[nameOf(todos)]).toBeDefined();
    expect(stale.ruleApprovalReasons[nameOf(todos)]).toBe('classifier');
    expect(stale.ruleApprovals[nameOf(todos)]).toBe(await ruleApprovalHash(document, CLASSIFIER_VERSION));

    await liveWith(CLASSIFIER_VERSION);
    const current = await serverConversionView(scope);
    expect(current.ruleApprovals).toEqual({});
  });

  it('regression: a person’s handler on the same route SHAPE is reported as a conflict (M5)', async () => {
    ws.files = new Map([['server.ts', [...HEAD, "app.get('/api/items/:id', (req, res) => res.json({ id: req.params.id }));"].join('\n')]]);
    backend.specs = [{ name: 'my-items', route: '/items/:itemid', method: 'GET' }];
    const view = await serverConversionView(scope);
    expect(view.conflicts).toEqual([{ method: 'GET', path: '/api/items/:id', handler: 'my-items' }]);
  });
});
