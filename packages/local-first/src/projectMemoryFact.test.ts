import { describe, expect, it } from 'vitest';
import { PROJECT_MEMORY_FACT_KIND, projectMemoryFactId, writeLocalProjectMemoryFacts } from './projectMemoryFact.js';
import type { PlatformPolicy } from './policy.js';
import { createMemoryLocalFirstStore } from './store.js';
import { createSyncCoordinator } from './sync.js';
import type { EntityDestination, LocalRecord } from './records.js';

const destination: EntityDestination = { kind: 'bound', platformInstance: 'https://test.example', tenantId: '7', projectId: '41' };
const elsewhere: EntityDestination = { ...destination, projectId: '42' };
const at = '2026-11-28T12:00:00.000Z';
const id = projectMemoryFactId(destination, 'build');

describe('project memory fact journal', () => {
  it('commits the facts and their outbox events atomically, partitioned by project', async () => {
    const store = createMemoryLocalFirstStore();
    const write = (target: EntityDestination, changes: { key: string; statement: string }[]) =>
      writeLocalProjectMemoryFacts(store, { destination: target, deviceId: 'device', occurredAt: at, changes });
    await expect(write(destination, [{ key: 'build', statement: 'Build once.' }, { key: '', statement: 'Bad' }])).rejects.toThrow('project_memory_fact_invalid');
    expect(await store.read((tx) => tx.pending())).toEqual([]);
    expect(await store.read((tx) => tx.get(PROJECT_MEMORY_FACT_KIND, id))).toBeUndefined();
    await write(destination, [{ key: 'build', statement: 'Build once.' }]);
    await write(destination, [{ key: 'build', statement: 'Build once.' }]);
    await write(elsewhere, [{ key: 'build', statement: 'Build twice.' }]);
    const events = await store.read((tx) => tx.pending(destination));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ clientEntityId: id, operation: 'import', destination });
    expect(await store.read((tx) => tx.pending(elsewhere))).toHaveLength(1);
  });

  it('applies published facts and tombstones only within the requested scope', async () => {
    const store = createMemoryLocalFirstStore();
    const fact = { kind: PROJECT_MEMORY_FACT_KIND, key: 'build', statement: 'Build once.' };
    const live: LocalRecord = {
      id, entityType: PROJECT_MEMORY_FACT_KIND, schemaVersion: 1, version: 1, destination,
      occurredAt: at, updatedAt: at, payload: fact,
    };
    let records = [live, { ...live, id: projectMemoryFactId(elsewhere, fact.key), destination: elsewhere }];
    const coordinator = createSyncCoordinator({
      store, deviceId: 'second-device', policy: { allows: () => true, assert: () => undefined } as PlatformPolicy,
      lease: { run: (_owner, work) => work() },
      transport: { push: async () => [], pull: async () => ({ records }) },
    });
    await coordinator.synchronize(destination);
    expect(await store.read((tx) => tx.get(PROJECT_MEMORY_FACT_KIND, id))).toMatchObject({ payload: fact });
    expect(await store.read((tx) => tx.get(PROJECT_MEMORY_FACT_KIND, records[1]!.id))).toBeUndefined();
    records = [{ ...live, version: 2, deletedAt: at, payload: { kind: PROJECT_MEMORY_FACT_KIND, key: 'build' } }];
    await coordinator.synchronize(destination);
    expect(await store.read((tx) => tx.get(PROJECT_MEMORY_FACT_KIND, id))).toMatchObject({ deletedAt: at, version: 2 });

    await writeLocalProjectMemoryFacts(store, { destination, deviceId: 'second-device', occurredAt: at, changes: [{ key: 'build', statement: 'Re-create intentionally.' }] });
    expect(await store.read((tx) => tx.pending())).toMatchObject([{ operation: 'update', baseVersion: 2 }]);
    // Replaying the already-observed tombstone must not replace the pending re-create.
    await coordinator.synchronize(destination);
    expect(await store.read((tx) => tx.get(PROJECT_MEMORY_FACT_KIND, id))).toMatchObject({
      payload: { statement: 'Re-create intentionally.' }, version: 3,
    });
  });
});
