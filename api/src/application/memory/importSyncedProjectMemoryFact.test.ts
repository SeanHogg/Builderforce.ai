import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryLocalFirstStore, writeLocalProjectMemoryFacts, type EntityDestination } from '@builderforce/local-first';
import type { Env } from '../../env';
import type { Tx } from '../../infrastructure/database/connection';
import { createMemorySyncStores } from '../sync/__fixtures__/memorySyncStores';
import { handleSyncPush } from '../sync/handleSyncPush';
import { projectMemoryFactImporter } from './importSyncedProjectMemoryFact';

const owner = vi.hoisted(() => ({
  lock: vi.fn(async () => undefined),
  write: vi.fn(async (_deps: unknown, _input: unknown) => ({ factsWritten: 1 })),
  remove: vi.fn(async (keys: string[]) => keys),
  invalidate: vi.fn(async () => undefined),
  publish: vi.fn(async () => undefined),
}));
vi.mock('../knowledge/knowledgeLedger', () => ({ drizzleLedger: () => ({ lock: owner.lock }) }));
vi.mock('../knowledge/knowledgeVersion', () => ({ bumpKnowledgeVersion: owner.invalidate }));
vi.mock('../knowledge/knowledgeWritePorts', () => ({ knowledgeWritePortsFor: () => ({
  store: { factSources: () => new Map(), deleteFactsByKeys: owner.remove }, extracted: {},
}) }));
vi.mock('../knowledge/writeKnowledge', () => ({ writeKnowledge: owner.write }));
vi.mock('./projectMemoryFactProjection', () => ({ publishProjectMemoryFactChanges: owner.publish }));

const now = new Date('2026-11-28T12:00:00Z');
const destination: EntityDestination = { kind: 'bound', tenantId: '7', projectId: '41' };
const auth = { tenantId: 7, userId: 'user-7', role: 'manager' };

function harness(role = auth.role) {
  const reject = async () => ({ status: 'rejected' as const, detail: 'not_under_test' });
  const stores = createMemorySyncStores({
    references: { projectInTenant: async (tenant, project) => tenant === 7 && project === 41 },
    importers: {
      importSyncedProjectMemoryFact: projectMemoryFactImporter({} as Tx, {} as Env),
      importMirrorRecord: reject, importSyncedTicket: reject, importSyncedProject: reject, importSyncedChat: reject,
      importSyncedMessage: reject, importSyncedUsage: reject, importSyncedChatTicketLink: reject,
    },
    now: () => now,
  });
  return { stores, push: (events: unknown[]) => handleSyncPush({
    batchId: 'memory-batch', protocolVersion: 1, deviceId: 'device-a', destination, events,
  }, { auth: { ...auth, role }, now, stores }) };
}

describe('project memory through the durable sync outbox', () => {
  beforeEach(() => vi.clearAllMocks());

  it('governs a scoped import, revision and tombstone and makes retries idempotent', async () => {
    const host = createMemoryLocalFirstStore();
    const h = harness();
    const write = async (statement?: string) => writeLocalProjectMemoryFacts(host, {
      destination, deviceId: 'device-a', occurredAt: now.toISOString(), changes: [{ key: 'build', statement }],
    });
    await write('Use the workspace build.');
    await write('Use the cached workspace build.');
    await write();
    const events = await host.read((tx) => tx.pending(destination));
    const result = await h.push(events);
    expect(result.ok && result.receipts.map((r) => r.status)).toEqual(['accepted', 'accepted', 'accepted']);
    expect(owner.write).toHaveBeenCalledTimes(2);
    expect(owner.write).toHaveBeenLastCalledWith(expect.objectContaining({ tenantId: 7, projectId: 41 }), {
      facts: [expect.objectContaining({ source: 'memory-import', content: 'Use the cached workspace build.' })],
    });
    expect(owner.remove).toHaveBeenCalledTimes(1);
    expect(owner.publish).toHaveBeenCalledTimes(3);
    expect(owner.publish).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
      changes: [{ key: expect.stringMatching(/^imported-memory:/), statement: null }],
      excludeClientEntityId: events[0]!.clientEntityId,
    }));
    expect(h.stores.state().records[0]).toMatchObject({ deletedAt: now, payload: { key: 'build' } });
    const replay = await h.push(events);
    expect(replay.ok && replay.receipts.map((r) => r.status)).toEqual(['duplicate', 'duplicate', 'duplicate']);
    expect(owner.remove).toHaveBeenCalledTimes(1);
    expect(owner.publish).toHaveBeenCalledTimes(3);
  });

  it('rejects a foreign project identity before accessing its owner', async () => {
    const host = createMemoryLocalFirstStore();
    await writeLocalProjectMemoryFacts(host, {
      destination: { ...destination, projectId: '42' }, deviceId: 'device-a', occurredAt: now.toISOString(),
      changes: [{ key: 'build', statement: 'Use the workspace build.' }],
    });
    const [event] = await host.read((tx) => tx.pending());
    const result = await harness().push([{ ...event, destination }]);
    expect(result.ok && result.receipts[0]).toMatchObject({ status: 'rejected', detail: 'project_memory_fact_invalid' });
    expect(owner.lock).not.toHaveBeenCalled();
    expect(owner.write).not.toHaveBeenCalled();
  });

  it('requires the manager role used by explicit project memory import', async () => {
    const host = createMemoryLocalFirstStore();
    await writeLocalProjectMemoryFacts(host, {
      destination, deviceId: 'device-a', occurredAt: now.toISOString(),
      changes: [{ key: 'build', statement: 'Use the workspace build.' }],
    });
    const events = await host.read((tx) => tx.pending());
    const result = await harness('developer').push(events);
    expect(result.ok && result.receipts[0]).toMatchObject({ status: 'rejected', detail: 'project_memory_manager_required' });
    expect(owner.lock).not.toHaveBeenCalled();
  });
});
