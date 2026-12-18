import { describe, expect, it } from 'vitest';
import type { JournalEvent } from '../records.js';
import type { SyncPushBatch } from '../sync.js';
import { createFakeMemoryFactServer, OFFLINE_FETCH_ERROR } from './memoryFactServer.js';

const destination = { kind: 'bound', tenantId: '7', projectId: '41' } as const;
const event = (eventId: string, statement: string | undefined, extra: Partial<JournalEvent> = {}): JournalEvent => ({
  eventId, idempotencyKey: `project-memory-fact:fact-1:${eventId}`, clientEntityId: 'fact-1', entityType: 'project-memory-fact',
  operation: statement === undefined ? 'delete' : 'import', schemaVersion: 1, localSequence: 1,
  occurredAt: '2026-12-18T12:00:00.000Z', dependsOn: [], destination, payloadHash: eventId,
  payload: { kind: 'project-memory-fact', key: 'build', ...(statement === undefined ? {} : { statement }) },
  ...extra,
});
const batch = (...events: JournalEvent[]): SyncPushBatch => ({
  batchId: 'batch', protocolVersion: 1, deviceId: 'device', destination, events,
});

describe('fake memory fact server', () => {
  it('fails every request while disconnected and applies nothing', async () => {
    const server = createFakeMemoryFactServer();
    await expect(server.transport.pull({ destination, limit: 1 })).rejects.toThrow(OFFLINE_FETCH_ERROR);
    await expect(server.transport.push(batch(event('e1', 'Build once.')))).rejects.toThrow(OFFLINE_FETCH_ERROR);
    expect(server.attempts()).toBe(2);
    expect(server.facts()).toEqual([]);
  });

  it('replays a redelivered event id from its receipt, and refuses another payload under it', async () => {
    const server = createFakeMemoryFactServer();
    server.reconnect({ loseResponses: 1 });
    await expect(server.transport.push(batch(event('e1', 'Build once.')))).rejects.toThrow(OFFLINE_FETCH_ERROR);
    expect(await server.transport.push(batch(event('e1', 'Build once.')))).toMatchObject([{ eventId: 'e1', status: 'duplicate', serverVersion: 1 }]);
    expect(server.deliver(batch(event('e1', 'Build twice.')))).toMatchObject([{ eventId: 'e1', status: 'rejected', detail: 'event_payload_mismatch' }]);
    // The same event id from another device is that device's own write, not a replay.
    expect(server.deliver({ ...batch(event('e1', 'Build once.')), deviceId: 'other-device' })).toMatchObject([{ status: 'accepted', serverVersion: 1 }]);
    expect(server.facts()).toEqual([{ id: 'fact-1', statement: 'Build once.', version: 1, applied: 1 }]);
    expect(server.deliveries()).toEqual(['e1', 'e1', 'e1', 'e1']);
  });

  it('does not read the idempotency key: a new event id re-importing the same fact is applied-existing, a different one a conflict', () => {
    const server = createFakeMemoryFactServer();
    server.deliver(batch(event('e1', 'Build once.')));
    expect(server.deliver(batch(event('e2', 'Build once.', { idempotencyKey: 'project-memory-fact:fact-1:e1' }))))
      .toMatchObject([{ eventId: 'e2', status: 'accepted', serverVersion: 1 }]);
    expect(server.deliver(batch(event('e3', 'Build twice.'))))
      .toMatchObject([{ eventId: 'e3', status: 'conflict', detail: 'entity_already_imported', serverVersion: 1 }]);
    expect(server.facts()).toEqual([{ id: 'fact-1', statement: 'Build once.', version: 1, applied: 1 }]);
  });

  it('applies an update or delete on its base version and refuses a stale or missing one', () => {
    const server = createFakeMemoryFactServer();
    expect(server.deliver(batch(event('u0', 'Build twice.', { operation: 'update', baseVersion: 1 }))))
      .toMatchObject([{ status: 'rejected', detail: 'entity_not_imported' }]);
    server.deliver(batch(event('e1', 'Build once.')));
    expect(server.deliver(batch(event('u1', 'Build twice.', { operation: 'update' }))))
      .toMatchObject([{ status: 'rejected', detail: 'base_version_required' }]);
    expect(server.deliver(batch(event('u2', 'Build twice.', { operation: 'update', baseVersion: 1 }))))
      .toMatchObject([{ status: 'accepted', serverVersion: 2 }]);
    expect(server.deliver(batch(event('u3', 'Build thrice.', { operation: 'update', baseVersion: 1 }))))
      .toMatchObject([{ status: 'conflict', serverVersion: 2 }]);
    expect(server.deliver(batch(event('d1', undefined, { baseVersion: 2 })))).toMatchObject([{ status: 'accepted', serverVersion: 3 }]);
    expect(server.facts()).toEqual([{ id: 'fact-1', statement: undefined, version: 3, applied: 3 }]);
  });
});
