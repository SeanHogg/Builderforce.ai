import { expect, it } from 'vitest';
import { clampedClientTime } from './importers/importOutcomes';
import { copyRecord, rowToRecord } from './syncPersist';

it('regression: device dates start at the Unix epoch', () => {
  expect(clampedClientTime('1969-12-31T23:59:59Z', new Date()).getTime()).toBe(0);
});

it('regression: snapshot and change pages agree on deleted Canvas values', () => {
  const now = new Date();
  const payload = { boardId: 'board', title: 'old' };
  const destination = { kind: 'bound' as const, tenantId: '7' };
  const row = { entityType: 'canvas-object' as const, clientEntityId: 'id', serverId: 'id', schemaVersion: 1, version: 2,
    destinationKey: 'd', occurredAt: now, updatedAt: now, deletedAt: now, payload, provenance: {} };
  const snapshot = rowToRecord(row, destination);
  expect(snapshot.payload).toEqual({ boardId: 'board' });
  expect(copyRecord({ ...snapshot, payload }).payload).toEqual(snapshot.payload);
  expect(copyRecord({ ...snapshot, entityType: 'canvas-board', payload }).payload).toEqual({ status: 'deleted' });
  expect(copyRecord({ ...snapshot, entityType: 'chat', payload }).payload).toEqual(payload);
  expect(rowToRecord({ ...row, deletedAt: null }, destination).payload).toEqual(payload);
});
