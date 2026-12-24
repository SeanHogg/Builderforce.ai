import { describe, expect, it, vi } from 'vitest';

/** The caller's tenant role — set per test (the build requires a developer). */
const access = vi.hoisted(() => ({ role: 'developer' }));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('tenantId', 7);
    c.set('role', access.role);
    await next();
  },
}));
const uc = vi.hoisted(() => ({ buildDataset: vi.fn(), datasetServicesFor: vi.fn() }));
vi.mock('../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
vi.mock('../../application/project/projectOwnership', () => ({ projectInTenant: async () => true }));
vi.mock('../../application/dataset/buildDataset', () => ({ buildDataset: uc.buildDataset }));
vi.mock('./ideDatasetHttp', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./ideDatasetHttp')>()),
  datasetServicesFor: uc.datasetServicesFor,
}));

import { Hono } from 'hono';
import { createIdeDatasetBuildRoutes } from './ideDatasetBuildRoutes';
import { DATASET_SOURCE_IDS } from '../../application/dataset/sources';
import { errorHandler } from '../middleware/errorHandler';
import { ARTIFACT_STORAGE_NOT_CONFIGURED } from './artifactHttp';

const app = new Hono().route('/', createIdeDatasetBuildRoutes() as never);
app.onError(errorHandler as never);

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as never;
const build = (body: unknown) =>
  app.request('/datasets/build', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, {} as never, ctx);

describe('GET /api/ide/datasets/sources', () => {
  it('regression: lists exactly the registry the build validates against, in registry order', async () => {
    const res = await app.request('/datasets/sources', { method: 'GET' }, {} as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sources: Array<{ id: string }> };
    expect(body.sources.map((s) => s.id)).toEqual([...DATASET_SOURCE_IDS]);
    expect(body.sources.map((s) => s.id)).toEqual(expect.arrayContaining(['knowledge-pack', 'run-traces', 'canvas-import', 'generate']));
  });
});

describe('POST /api/ide/datasets/build', () => {
  it('regression: a viewer cannot build a dataset (403); nothing is built', async () => {
    access.role = 'viewer';
    try {
      const res = await build({ projectId: 1, source: 'knowledge-pack' });
      expect(res.status).toBe(403);
      expect(uc.buildDataset).not.toHaveBeenCalled();
      expect(uc.datasetServicesFor).not.toHaveBeenCalled();
    } finally {
      access.role = 'developer';
    }
  });

  it('regression: unbound storage answers the ONE shared 503 body', async () => {
    uc.datasetServicesFor.mockReturnValueOnce(null);
    const res = await build({ projectId: '1', source: 'knowledge-pack' });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(ARTIFACT_STORAGE_NOT_CONFIGURED);
    expect(uc.buildDataset).not.toHaveBeenCalled();
  });
});
