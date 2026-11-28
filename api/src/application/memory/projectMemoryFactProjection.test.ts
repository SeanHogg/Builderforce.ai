import { expect, it, vi } from 'vitest';
import { destinationKey, PROJECT_MEMORY_FACT_KIND, projectMemoryFactId } from '@builderforce/local-first';
import type { Db, Tx } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { projectFacts } from '../../infrastructure/database/schema';
import { mutateProjectMemoryFacts, publishMemoryFactChanges } from './projectMemoryFactProjection';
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
  const args = { tenantId: 7, scope: { kind: 'project', id: 41 } as const, actorId: 'admin' };
  const expiresAt = '2026-12-01T12:00:00.000Z';
  await publishMemoryFactChanges(tx, { ...args, changes: [{ key, statement: 'Edited in the cloud.', expiresAt }] });
  expect(stores.appendChange).toHaveBeenCalledTimes(1);
  expect(stores.upsertMapping).toHaveBeenLastCalledWith(expect.objectContaining({ serverVersion: 3, clientEntityId: id }));
  expect(stores.appendChange).toHaveBeenLastCalledWith(expect.objectContaining({
    operation: 'update', record: expect.objectContaining({ destination, payload: { ...payload, statement: 'Edited in the cloud.', expiresAt } }),
  }));
  await publishMemoryFactChanges(tx, { ...args, changes: [{ key, statement: null }] });
  expect(stores.appendChange).toHaveBeenCalledTimes(2);
  expect(stores.upsertRecord).toHaveBeenLastCalledWith(expect.objectContaining({ deletedAt: expect.any(Date) }));
  expect(stores.appendChange).toHaveBeenLastCalledWith(expect.objectContaining({
    operation: 'delete', record: expect.objectContaining({ deletedAt: expect.any(String), payload: { kind: PROJECT_MEMORY_FACT_KIND, key: 'build' } }),
  }));
});

it('projects the canonical result of a cloud writer before its transaction commits', async () => {
  stores.appendChange.mockClear();
  const destination = { kind: 'bound', tenantId: '7', projectId: '41' } as const;
  const id = projectMemoryFactId(destination, 'build');
  const key = `imported-memory:${'a'.repeat(64)}`;
  const row = {
    clientEntityId: id, serverId: memoryFactOwnerId({ kind: 'project', id: 41 }, key),
    destinationKey: destinationKey(destination), schemaVersion: 1, version: 1, deletedAt: null,
    payload: { kind: PROJECT_MEMORY_FACT_KIND, key: 'build', statement: 'Previous note.' },
  };
  let statement = 'Previous note.';
  const tx = {
    execute: vi.fn(async () => []),
    select: () => ({ from: (table: unknown) => table === projectFacts
      ? { where: async () => [{ key, content: statement, expiresAt: null, supersededBy: null }] }
      : { innerJoin: () => ({ where: async () => [{ row }] }) } }),
  } as unknown as Db;
  const db = {
    async transaction<T>(work: (handle: Db) => Promise<T>) {
      const result = await work(tx);
      expect(stores.appendChange).toHaveBeenCalledWith(expect.objectContaining({
        record: expect.objectContaining({ destination, version: 2, payload: expect.objectContaining({ statement: 'Canonical edit.' }) }),
      }));
      return result;
    },
  } as unknown as Db;
  const result = await mutateProjectMemoryFacts({ db, env: {} as Env, tenantId: 7, projectId: 41, keys: [key], actorId: 'editor', skipVersionBump: true }, async (handle) => {
    expect(handle).toBe(tx);
    statement = 'Canonical edit.';
    return { result: 'updated', changed: true };
  });
  expect(result).toBe('updated');
});
