/**
 * SEC-G021 at the shared loading seam: `loadHandlers` is the ONE place the retired
 * proof-console rule is applied, so the ingress (hosted) and materialize/export
 * (self-hosted) can never disagree about it. A stored legacy handler lands in
 * `retired`, never in `specs`, and so never reaches an exported engine's HANDLERS.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { PILOT_COLLECTION } from '../realization/targets/pilot';
import { WIZARD_OF_OZ_COLLECTION } from '../realization/targets/wizardOfOz';
import type { HandlerSpec } from './handlerSpec';

const store = vi.hoisted(() => ({
  files: new Map<string, string>(),
  written: new Map<string, string>(),
  cached: null as unknown,
}));

vi.mock('../ide/workspaceStore', () => ({
  listWorkspaceFiles: vi.fn(async () => [...store.files.entries()].map(([path, body]) => ({ path, size: body.length }))),
  readWorkspaceFile: vi.fn(async (_bucket: unknown, _projectId: number, path: string) => store.files.get(path) ?? null),
  writeWorkspaceFile: vi.fn(async (_bucket: unknown, _projectId: number, path: string, content: string) => {
    store.written.set(path, content);
    return { ok: true };
  }),
  deleteWorkspaceFile: vi.fn(async () => {}),
}));

vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  // A pre-seeded entry stands in for a cache hit; otherwise the loader runs.
  getOrSetCached: vi.fn(async (_env: unknown, _key: string, loader: () => Promise<unknown>) => store.cached ?? loader()),
  invalidateCached: vi.fn(async () => {}),
}));

import { loadHandlers, loadHandlersCached, materializeBackend } from './index';

const legacyQueue = {
  name: 'queue', route: '/queue', method: 'ANY', verify: 'none',
  steps: [{ kind: 'data', id: 'rows', collection: WIZARD_OF_OZ_COLLECTION }],
};
const legacyPilot = {
  name: 'pilot-report', route: '/pilot-report', method: 'ANY', verify: 'none',
  steps: [{ kind: 'data', id: 'rows', collection: PILOT_COLLECTION }],
};
const userQuote = { name: 'quote', route: '/quote', method: 'POST', verify: 'none', steps: [] };

const bucket = {} as R2Bucket;

beforeEach(() => {
  store.files.clear();
  store.written.clear();
  store.cached = null;
  store.files.set('handlers/queue.json', JSON.stringify(legacyQueue));
  store.files.set('handlers/pilot-report.json', JSON.stringify(legacyPilot));
  store.files.set('handlers/quote.json', JSON.stringify(userQuote));
});

describe('loadHandlers — the retired proof consoles', () => {
  it('regression: partitions the legacy handlers into `retired`, never `specs`', async () => {
    const { specs, retired, errors } = await loadHandlers(bucket, 7);
    expect(specs.map((s) => s.name)).toEqual(['quote']);
    expect((retired ?? []).map((s) => s.name).sort()).toEqual(['pilot-report', 'queue']);
    expect(errors).toEqual([]);
  });

  it('keeps a user handler named queue that reads another collection', async () => {
    store.files.set('handlers/queue.json', JSON.stringify({ ...legacyQueue, steps: [{ kind: 'data', id: 'rows', collection: 'orders' }] }));
    const { specs, retired } = await loadHandlers(bucket, 7);
    expect(specs.map((s) => s.name).sort()).toEqual(['queue', 'quote']);
    expect((retired ?? []).map((s) => s.name)).toEqual(['pilot-report']);
  });

  it('regression: a cache entry written before `retired` existed is partitioned on read', async () => {
    const stale: { specs: HandlerSpec[]; errors: [] } = {
      specs: [legacyQueue as unknown as HandlerSpec, userQuote as unknown as HandlerSpec],
      errors: [],
    };
    store.cached = stale;
    const { specs, retired } = await loadHandlersCached({} as never, bucket, 7);
    expect(specs.map((s) => s.name)).toEqual(['quote']);
    expect((retired ?? []).map((s) => s.name)).toEqual(['queue']);
  });
});

describe('materializeBackend — export to a self-hosted backend', () => {
  it('regression: the exported engine HANDLERS exclude the legacy proof-console handlers', async () => {
    const db = fakeDb([
      [{
        id: 'b1', projectId: 7, tenantId: 3, strategy: 'github-worker', status: 'active',
        ingressToken: 'tok', deployedUrl: null, handlerCount: 0, lastDeployedAt: null,
      }],
      [],
    ]);
    const outcome = await materializeBackend({
      db: db as never,
      env: {} as never,
      bucket,
      tenantId: 3,
      projectId: 7,
      projectName: 'Acme',
      connectors: [],
      secretNames: [],
      requiredSecretNames: [],
    });

    expect(outcome.handlerCount).toBe(1);
    const engine = store.written.get('worker/src/engine.js');
    expect(engine).toBeDefined();
    const match = /export const HANDLERS = ([\s\S]*?);\n/.exec(engine as string);
    expect(match).not.toBeNull();
    const handlers = JSON.parse((match as RegExpExecArray)[1] ?? '[]') as HandlerSpec[];
    expect(handlers.map((h) => h.name)).toEqual(['quote']);
    expect(handlers.some((h) => h.route === '/queue' || h.route === '/pilot-report')).toBe(false);
  });
});
