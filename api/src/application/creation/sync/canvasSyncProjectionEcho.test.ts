import { describe, expect, it } from 'vitest';
import { destinationKey } from '@builderforce/local-first';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import { canvasProjectionScope } from './canvasSyncProjection';
import {
  desiredBoardRecords,
  planCanvasProjection,
  provenanceOf,
  withoutReorderOnlyUpdates,
  type ProjectedCanvasRecord,
} from './canvasProjectionPlan';

const BOARD = '11111111-1111-4111-8111-111111111111';
const CHAT = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-08T10:00:00Z');
const KEY = destinationKey(canvasProjectionScope(7).destination);

const session = { id: BOARD, title: 'Plan', mode: 'chat', status: 'active', updatedAt: NOW, canvasRevision: 6 };
const chatContent = {
  messages: [{ id: 'm1', role: 'user', text: 'hi' }, { id: 'm2', role: 'assistant', text: 'hello' }],
  aiResponse: 'hello',
  trace: [{ step: 1, tool: 'search' }],
};
const chatRow = (over: Record<string, unknown> = {}) => ({
  id: CHAT, sessionId: BOARD, kind: 'chat', resourceType: null, resourceId: null, resourceRevision: null,
  canvasData: { x: 1, y: 2, w: 3 }, content: chatContent, searchText: '', createdBy: 'u-1', updatedBy: null, lockedBy: null,
  lockExpiresAt: null, createdAt: NOW, updatedAt: NOW, nextDueAt: null, ...over,
});

/** What jsonb hands back: the same value with its keys re-ordered (shorter keys first, then by name). */
const jsonbOrder = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(jsonbOrder);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.length - b.length || a.localeCompare(b))
        .map(([k, v]) => [k, jsonbOrder(v)]),
    );
  }
  return value;
};

describe('regression: a pushed chat object projected back writes no new version', () => {
  const desired = desiredBoardRecords(session, [chatRow() as never], []);
  const pushedChat = desired.find((d) => d.entityType === 'canvas-object')!;

  // The device pushed the card in ITS key order; the row (jsonb) reads back in another one.
  const echoed = (): ProjectedCanvasRecord[] => desired.map((d) => {
    const payload = d === pushedChat ? (jsonbOrder(d.payload) as Record<string, unknown>) : d.payload;
    return {
      entityType: d.entityType, clientEntityId: d.clientEntityId, version: 3, destinationKey: KEY,
      payloadHash: hashSyncPayload(d.payload), payload, deletedAt: null,
    };
  });

  it('the key-order difference alone changes the hash (the normalisation that caused the churn)', () => {
    expect(hashSyncPayload(jsonbOrder(pushedChat.payload) as Record<string, unknown>)).not.toBe(hashSyncPayload(pushedChat.payload));
  });

  it('drops an update that differs only in key order', () => {
    // The stored hash is of the re-ordered text, so the hash comparison alone plans an update.
    const existing = echoed().map((row) => ({ ...row, payloadHash: hashSyncPayload(row.payload as Record<string, unknown>) }));
    const plan = planCanvasProjection(desired, existing, KEY, NOW);
    expect(plan.some((c) => c.entityType === 'canvas-object' && c.operation === 'update')).toBe(true);
    expect(withoutReorderOnlyUpdates(plan, existing)).toEqual([]);
  });

  it('keeps an update whose content really changed', () => {
    const existing = echoed().map((row) => ({ ...row, payloadHash: hashSyncPayload(row.payload as Record<string, unknown>) }));
    const changed = desiredBoardRecords(session, [chatRow({ content: { ...chatContent, aiResponse: 'different' } }) as never], []);
    const plan = withoutReorderOnlyUpdates(planCanvasProjection(changed, existing, KEY, NOW), existing);
    expect(plan).toEqual([expect.objectContaining({ entityType: 'canvas-object', operation: 'update', version: 4 })]);
  });

  it('never drops a tombstone or an update of a tombstoned row', () => {
    const existing = echoed().map((row) => ({ ...row, deletedAt: row.entityType === 'canvas-object' ? NOW : null }));
    const plan = withoutReorderOnlyUpdates(planCanvasProjection(desired, existing, KEY, NOW), existing);
    expect(plan.some((c) => c.entityType === 'canvas-object')).toBe(true);
  });
});

describe('regression: a projected row is attributed to who last WROTE it, never to who created it', () => {
  it('carries updatedBy only: a creator with no updater is nobody (the platform)', () => {
    const [, byUpdater] = desiredBoardRecords(session, [chatRow({ updatedBy: 'u-2' }) as never], []);
    const [, createdOnly] = desiredBoardRecords(session, [chatRow() as never], []);
    expect(byUpdater?.actorId).toBe('u-2');
    expect(createdOnly?.actorId).toBeNull();
    expect(provenanceOf(createdOnly!)).toMatchObject({ actorId: 'platform' });
    expect(provenanceOf(byUpdater!)).toMatchObject({ actorId: 'u-2' });
  });

  it('names nobody for an edge (its row records only a creator)', () => {
    const edge = { id: '44444444-4444-4444-8444-444444444444', sessionId: BOARD, sourceObjectId: CHAT, targetObjectId: CHAT, kind: 'reference', label: null, metadata: null, createdBy: 'u-1', createdAt: NOW };
    const records = desiredBoardRecords(session, [], [edge as never]);
    expect(records.find((record) => record.entityType === 'canvas-edge')?.actorId).toBeUndefined();
  });
});

describe('canonicalJson in the reorder filter', () => {
  const change = (payload: Record<string, unknown>) => ({
    entityType: 'canvas-object' as const, clientEntityId: CHAT, payload, occurredAt: NOW, deleted: false, operation: 'update' as const, version: 4,
  });
  const stored = (payload: unknown): ProjectedCanvasRecord => ({
    entityType: 'canvas-object', clientEntityId: CHAT, version: 3, destinationKey: KEY, payloadHash: 'h', payload, deletedAt: null,
  });

  it('regression: a number and its string are a change', () => {
    expect(withoutReorderOnlyUpdates([change({ n: '1' })], [stored({ n: 1 })])).toHaveLength(1);
  });

  it('regression: a string holding separators and two strings are a change', () => {
    expect(withoutReorderOnlyUpdates([change({ a: 'b,c:d' })], [stored({ a: 'b', c: 'd' })])).toHaveLength(1);
    expect(withoutReorderOnlyUpdates([change({ a: 'b', c: 'd' })], [stored({ a: 'b,c:d' })])).toHaveLength(1);
  });

  it('still drops a pure key-order difference, nested', () => {
    expect(withoutReorderOnlyUpdates([change({ a: { x: 1, y: [1, { q: 1, r: 2 }] }, b: 2 })], [stored({ b: 2, a: { y: [1, { r: 2, q: 1 }], x: 1 } })])).toEqual([]);
  });
});
