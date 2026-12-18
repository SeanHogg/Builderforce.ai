import { describe, expect, it } from 'vitest';
import { PROJECT_MEMORY_FACT_KIND, projectMemoryFactId, writeLocalScopedMemoryFacts } from './projectMemoryFact.js';
import { readLocalScopedMemoryFact, readLocalScopedMemoryFacts } from './projectMemoryRecall.js';
import { createMemoryLocalFirstStore } from './store.js';
import type { EntityDestination } from './records.js';

const project: EntityDestination = { kind: 'bound', platformInstance: 'https://test.example', tenantId: '7', projectId: '41' };
const otherProject: EntityDestination = { ...project, projectId: '42' };
const otherOwner: EntityDestination = { ...project, tenantId: '8' };
const tenant: EntityDestination = { kind: 'bound', platformInstance: 'https://test.example', tenantId: '7' };
const at = '2026-12-18T12:00:00.000Z';

const write = (store: ReturnType<typeof createMemoryLocalFirstStore>, destination: EntityDestination, key: string, statement?: string) =>
  writeLocalScopedMemoryFacts(store, { destination, deviceId: 'device', occurredAt: at, changes: [{ key, statement }] });

describe('scoped local memory recall', () => {
  it('returns the live facts of exactly one scope, with their id, key and version', async () => {
    const store = createMemoryLocalFirstStore();
    await write(store, project, 'build', 'Build once.');
    await write(store, otherProject, 'build', 'Other project.');
    await write(store, otherOwner, 'build', 'Other owner.');
    await write(store, tenant, 'build', 'Workspace-wide.');
    expect(await readLocalScopedMemoryFacts(store, project)).toEqual([
      { id: projectMemoryFactId(project, 'build'), key: 'build', statement: 'Build once.', updatedAt: expect.any(String), version: 1 },
    ]);
    expect((await readLocalScopedMemoryFacts(store, otherOwner)).map((fact) => fact.statement)).toEqual(['Other owner.']);
    expect((await readLocalScopedMemoryFacts(store, tenant)).map((fact) => fact.statement)).toEqual(['Workspace-wide.']);
  });

  it('reads one key in its scope and never returns a tombstone or an expired fact', async () => {
    const store = createMemoryLocalFirstStore();
    await write(store, project, 'build', 'Build once.');
    await write(store, project, 'gone', 'Soon forgotten.');
    await write(store, project, 'gone');
    await store.transact((tx) => tx.put({
      id: projectMemoryFactId(project, 'stale'), entityType: PROJECT_MEMORY_FACT_KIND, schemaVersion: 1, version: 1, destination: project,
      occurredAt: at, updatedAt: at, payload: { kind: PROJECT_MEMORY_FACT_KIND, key: 'stale', statement: 'Expired.', expiresAt: at },
    }));
    expect(await readLocalScopedMemoryFact(store, project, 'build')).toMatchObject({ statement: 'Build once.', version: 1 });
    expect(await readLocalScopedMemoryFact(store, otherProject, 'build')).toBeUndefined();
    expect(await readLocalScopedMemoryFact(store, project, 'gone')).toBeUndefined();
    expect(await readLocalScopedMemoryFact(store, project, 'stale', Date.parse(at) + 1)).toBeUndefined();
    expect(await readLocalScopedMemoryFact(store, project, 'stale', Date.parse(at) - 1)).toMatchObject({ statement: 'Expired.' });
    expect((await readLocalScopedMemoryFacts(store, project, Date.parse(at) + 1)).map((fact) => fact.key)).toEqual(['build']);
  });
});
