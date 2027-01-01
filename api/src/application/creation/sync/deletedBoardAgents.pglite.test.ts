/** A board deleted by a synced device loses its agents, as one deleted through `DELETE /:id` does. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const removeAll = vi.hoisted(() => vi.fn(async () => 1));
vi.mock('../../canvas/agents/sessionAgentAssignments', () => ({ removeAllSessionAgents: removeAll }));
vi.mock('../../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: async () => undefined }));
vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

import { TENANT, canvasSyncDatabase, uuid, type CanvasSyncDatabase } from './__fixtures__/canvasSyncPglite';

let sync: CanvasSyncDatabase;
beforeAll(async () => { sync = await canvasSyncDatabase(); });
afterAll(() => sync?.close());

it('regression: a synced board delete removes the session\'s agents, and a rename does not', async () => {
  const BOARD = uuid(1);
  expect(await sync.push('olive', [['canvas-board', BOARD, 'create', { title: 'Plan', mode: 'chat' }]])).toEqual(['accepted']);
  expect(await sync.push('olive', [['canvas-board', BOARD, 'update', { title: 'New plan', mode: 'chat' }, 1]])).toEqual(['accepted']);
  expect(removeAll).not.toHaveBeenCalled();
  expect(await sync.push('olive', [['canvas-board', BOARD, 'delete', null, 2]])).toEqual(['accepted']);
  expect(removeAll).toHaveBeenCalledTimes(1);
  expect(removeAll).toHaveBeenCalledWith(expect.anything(), TENANT, BOARD);
});
