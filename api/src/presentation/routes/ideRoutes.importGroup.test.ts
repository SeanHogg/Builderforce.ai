/**
 * `POST /datasets/import` keeps each row's `group` (rows of one group are split together). The real route, body schema and
 * `buildDataset` run; only the caller, project ownership, the storage ports and the wire-view read are stood in for.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDatasetBlobs, FakeDatasetRepository, fakeSourcePorts } from '../../application/dataset/datasetFakes.testUtil';
import { DATASET_GROUP_MAX } from '../../application/dataset/datasetGroup';

const TENANT = 7;
const PROJECT = 3;

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('tenantId', TENANT);
    c.set('userId', 'u1');
    c.set('role', 'developer');
    c.set('db', {});
    await next();
  },
}));
vi.mock('../../application/project/projectOwnership', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/project/projectOwnership')>()),
  projectInTenant: async () => true,
}));
const services = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('./ideDatasetHttp', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./ideDatasetHttp')>()),
  datasetServicesFor: () => services.current,
}));
vi.mock('../../application/dataset/datasetView', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/dataset/datasetView')>()),
  datasetViewById: async (_db: unknown, id: string) => ({ id }),
}));

const { createIdeRoutes } = await import('./ideRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

let datasets: FakeDatasetRepository;
let blobs: FakeDatasetBlobs;
beforeEach(() => {
  datasets = new FakeDatasetRepository();
  blobs = new FakeDatasetBlobs();
  services.current = { datasets, blobs, sources: fakeSourcePorts().ports, newId: () => 'ds-1' };
});

const row = { instruction: 'open the app', input: '', output: 'click' };

function importRows(examples: unknown[]) {
  const router = createIdeRoutes();
  router.onError(errorHandler as never);
  return router.request('/datasets/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projectId: PROJECT, name: 'Teach', examples }),
  }, {} as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

/** The rows of the one stored JSONL. */
function storedRows(): unknown[] {
  const files = [...blobs.objects].filter(([key]) => key.endsWith('.jsonl'));
  expect(files).toHaveLength(1);
  return files[0]![1].text.trim().split('\n').map((line) => JSON.parse(line) as unknown);
}

describe('POST /datasets/import: the group of a row', () => {
  it('regression: reaches the stored rows; a row without one is stored without one', async () => {
    const longest = 'g'.repeat(DATASET_GROUP_MAX);
    const examples = [{ ...row, group: 'rec-1' }, { ...row, group: longest }, row];
    const res = await importRows(examples);
    expect(res.status).toBe(201);
    expect(storedRows()).toStrictEqual(examples);
  });

  it('regression: null and blank are no group, as before the field was read', async () => {
    const res = await importRows([{ ...row, group: null }, { ...row, group: ' ' }]);
    expect(res.status).toBe(201);
    expect(storedRows()).toStrictEqual([row, row]);
  });

  it.each([
    ['a number', 7],
    ['an object', { id: 'rec-1' }],
    ['over the limit', 'g'.repeat(DATASET_GROUP_MAX + 1)],
  ])('regression: %s is refused with 400 naming its row, and nothing is stored', async (_what, group) => {
    const res = await importRows([row, { ...row, group }]);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'invalid_group', error: expect.stringMatching(/^examples\.1: /) });
    expect(datasets.rows.size).toBe(0);
    expect(blobs.objects.size).toBe(0);
  });

  it('regression: a malformed group on a row that is not kept refuses nothing, as in a build', async () => {
    const res = await importRows([{ instruction: 'no output', group: 7 }, row]);
    expect(res.status).toBe(201);
    expect(storedRows()).toStrictEqual([row]);
  });
});
