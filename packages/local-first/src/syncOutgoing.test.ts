/**
 * What a row says stays on the device; what its destination may be told is what goes up
 * (`OutgoingPayloads`, `syncRound.ts`), decided once and committed before the push.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryLocalFirstStore,
  createPlatformPolicy,
  createSyncCoordinator,
  newLocalRecord,
  queueImport,
  type EntityDestination,
  type OutgoingPayloads,
  type SyncPushBatch,
  type SyncReceipt,
} from './index.js';
import { hashPayload } from './payloadHash.js';

const BOUND: EntityDestination = { kind: 'bound', platformInstance: 'https://example.test', tenantId: '8' };
const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ROW = { model: 'secret', promptTokens: 10, savedCostMc: 5 };

/** A store with one usage row queued as an import marker, one journaled with its payload, and a message. */
async function setup(outgoing: OutgoingPayloads | undefined, answers: (batch: SyncPushBatch) => SyncReceipt[]) {
  const store = createMemoryLocalFirstStore();
  await store.transact(async (tx) => {
    const queued = { ...newLocalRecord({ id: uuid(1), entityType: 'usage', payload: ROW, deviceId: 'd' }), destination: BOUND };
    await tx.put(queued);
    await queueImport(tx, queued);
    // As an earlier build journaled it: the payload is the event's own.
    await tx.append({
      idempotencyKey: 'usage:2', clientEntityId: uuid(2), entityType: 'usage', operation: 'create', schemaVersion: 1,
      occurredAt: '2026-01-01T00:00:00.000Z', dependsOn: [], destination: BOUND, payload: ROW,
    });
    await tx.append({
      idempotencyKey: 'message:3', clientEntityId: uuid(3), entityType: 'message', operation: 'create', schemaVersion: 1,
      occurredAt: '2026-01-01T00:00:00.000Z', dependsOn: [], destination: BOUND, payload: { text: 'secret' },
    });
  });
  const pushed: SyncPushBatch[] = [];
  const coordinator = createSyncCoordinator({
    store, deviceId: 'd', policy: createPlatformPolicy({ synchronize: true }),
    lease: { run: (_owner, work) => work() },
    transport: {
      async push(batch) { pushed.push(structuredClone(batch)); return answers(batch); },
      async pull() { return { records: [] }; },
    },
    ...(outgoing ? { outgoing } : {}),
  });
  return { store, pushed, sync: () => coordinator.synchronize(BOUND, { pull: false }) };
}

const accepted = (batch: SyncPushBatch): SyncReceipt[] =>
  batch.events.map((event) => ({ eventId: event.eventId, status: 'accepted', receivedAt: '2026-01-01T00:00:01.000Z' }));

describe('outgoing payloads', () => {
  it('regression: a screened row goes up as the screen answered, with its hash, whether it was queued or already journaled', async () => {
    const screen = vi.fn((payload: unknown) => ({ ...(payload as object), model: 'unnamed' }));
    const { store, pushed, sync } = await setup({ usage: screen }, accepted);
    await sync();
    const usage = pushed[0]!.events.filter((event) => event.entityType === 'usage');
    expect(usage.map((event) => event.payload)).toEqual([{ ...ROW, model: 'unnamed' }, { ...ROW, model: 'unnamed' }]);
    for (const event of usage) expect(event.payloadHash).toBe(hashPayload(event.payload));
    expect(screen).toHaveBeenCalledWith(ROW, BOUND);
    // Another type is not screened, and the device's own row keeps what it says.
    expect(pushed[0]!.events.find((event) => event.entityType === 'message')!.payload).toEqual({ text: 'secret' });
    expect((await store.read((tx) => tx.get('usage', uuid(1))))!.payload).toEqual(ROW);
  });

  it('a resend carries the bytes of the first push, whatever the screen would answer by then', async () => {
    let name = 'first';
    let lost = true;
    const { pushed, sync } = await setup({ usage: (payload) => ({ ...(payload as object), model: name }) }, (batch) => {
      if (lost) throw new Error('response lost');
      return accepted(batch);
    });
    await expect(sync()).rejects.toThrow('response lost');
    name = 'second';
    lost = false;
    await sync();
    const usageOf = (batch: SyncPushBatch) => batch.events.filter((event) => event.entityType === 'usage').map((event) => [event.eventId, event.payloadHash, event.payload]);
    expect(usageOf(pushed[1]!)).toEqual(usageOf(pushed[0]!));
    expect(usageOf(pushed[0]!)).toHaveLength(2);
  });

  it('without a screen every row goes up as it is', async () => {
    const { pushed, sync } = await setup(undefined, accepted);
    await sync();
    expect(pushed[0]!.events.filter((event) => event.entityType === 'usage').map((event) => event.payload)).toEqual([ROW, ROW]);
  });
});
