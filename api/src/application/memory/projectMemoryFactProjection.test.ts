import { expect, it, vi } from 'vitest';
import { destinationKey, PROJECT_MEMORY_FACT_KIND, projectMemoryFactId } from '@builderforce/local-first';
import type { Tx } from '../../infrastructure/database/connection';
import { publishProjectMemoryFactChange } from './projectMemoryFactProjection';
import { memoryFactOwnerId } from './projectMemoryKeys';

const stores = vi.hoisted(() => ({ upsertMapping: vi.fn(), upsertRecord: vi.fn(), appendChange: vi.fn() }));
vi.mock('../../infrastructure/repositories/SyncRepository', () => ({ storeSetFor: () => stores }));

it('publishes a cloud edit and its tombstone to the already bound project scopes', async () => {
  const destination = { kind: 'bound', platformInstance: 'https://example.test', tenantId: '7', projectId: '41' } as const;
  const id = projectMemoryFactId(destination, 'build');
  const payload = { kind: PROJECT_MEMORY_FACT_KIND, key: 'build', statement: 'Old content.' };
  const key = 'imported-memory:digest';
  const row = { clientEntityId: id, serverId: memoryFactOwnerId({ kind: 'project', id: 41 }, key), destinationKey: destinationKey(destination), schemaVersion: 1, version: 2, deletedAt: null, payload };
  const other = { ...row, destinationKey: destinationKey({ ...destination, projectId: '42' }) };
  const tx = { select: () => ({ from: () => ({ innerJoin: () => ({ where: () => [{ row }, { row: other }] }) }) }) } as unknown as Tx;
  const args = { tenantId: 7, projectId: 41, key, actorId: 'admin' };
  await publishProjectMemoryFactChange(tx, { ...args, statement: 'Edited in the cloud.' });
  expect(stores.appendChange).toHaveBeenCalledTimes(1);
  expect(stores.upsertMapping).toHaveBeenLastCalledWith(expect.objectContaining({ serverVersion: 3, clientEntityId: id }));
  expect(stores.appendChange).toHaveBeenLastCalledWith(expect.objectContaining({
    operation: 'update', record: expect.objectContaining({ destination, payload: { ...payload, statement: 'Edited in the cloud.' } }),
  }));
  await publishProjectMemoryFactChange(tx, { ...args, statement: null });
  expect(stores.appendChange).toHaveBeenCalledTimes(2);
  expect(stores.upsertRecord).toHaveBeenLastCalledWith(expect.objectContaining({ deletedAt: expect.any(Date) }));
  expect(stores.appendChange).toHaveBeenLastCalledWith(expect.objectContaining({
    operation: 'delete', record: expect.objectContaining({ deletedAt: expect.any(String), payload: { kind: PROJECT_MEMORY_FACT_KIND, key: 'build' } }),
  }));
});
