/** `snapshotsFromPulledRecords`: a board-scoped pull's records → one `ServerBoardSnapshot` per board. */
import type { LocalRecord } from '@builderforce/local-first';
import { describe, expect, it } from 'vitest';
import { snapshotsFromPulledRecords, timelineRecordId } from './boardRecords';

const DEST = { kind: 'bound', tenantId: '7' } as const;
const AT = '2026-11-30T10:00:00.000Z';
const B1 = 'b0000001-0000-4000-8000-000000000000';
const B2 = 'b0000002-0000-4000-8000-000000000000';

const record = (entityType: LocalRecord['entityType'], id: string, payload: unknown, over: Partial<LocalRecord> = {}): LocalRecord => ({
  id, entityType, schemaVersion: 1, version: 1, destination: DEST, occurredAt: AT, updatedAt: AT, payload, ...over,
});

describe('snapshotsFromPulledRecords', () => {
  it('groups records by board: header, graph, timeline by createdAt and per-record versions', () => {
    const snapshots = snapshotsFromPulledRecords([
      record('canvas-board', B1, { title: 'Plan', mode: 'chat', folder: 'Work', canvasRevision: 9 }, { version: 3 }),
      record('canvas-object', 'o1', { boardId: B1, kind: 'sticky', canvasData: { x: 1 }, content: { title: 'A' }, resourceType: null, resourceId: null }, { version: 2 }),
      // The server's canonical edge (flat label / metadata) and a device's (`data`) both read.
      record('canvas-edge', 'e1', { boardId: B1, source: 'o1', target: 'o2', kind: 'reference', label: 'L', metadata: { animated: true } }),
      record('canvas-edge', 'e2', { boardId: B1, source: 'o2', target: 'o1', kind: 'reference', data: { label: null, metadata: {} } }),
      record('canvas-timeline', timelineRecordId(B1, 'm2'), { boardId: B1, clientMessageId: 'm2', role: 'assistant', body: 'second', createdAt: '2026-11-30T10:00:02.000Z' }),
      record('canvas-timeline', timelineRecordId(B1, 'm1'), { boardId: B1, clientMessageId: 'm1', role: 'user', body: 'first', createdAt: '2026-11-30T10:00:01.000Z' }),
      record('canvas-board', B2, { title: 'Other', mode: 'work' }, { version: 4 }),
    ]);
    expect(snapshots).toHaveLength(2);
    const plan = snapshots.find((s) => s.id === B1)!;
    expect(plan).toMatchObject({ title: 'Plan', folder: 'Work', mode: 'chat', revision: 9 });
    expect(plan.graph.objects).toEqual([expect.objectContaining({ id: 'o1', kind: 'sticky', content: { title: 'A' } })]);
    expect(plan.graph.objects[0]).not.toHaveProperty('boardId');
    expect(plan.graph.connections).toEqual([
      expect.objectContaining({ id: 'e1', sourceObjectId: 'o1', targetObjectId: 'o2', label: 'L', metadata: { animated: true } }),
      expect.objectContaining({ id: 'e2', sourceObjectId: 'o2', targetObjectId: 'o1', label: null, metadata: {} }),
    ]);
    expect(plan.timeline.map((m) => m.body)).toEqual(['first', 'second']);
    expect(plan.timeline[0]).not.toHaveProperty('boardId');
    expect(plan.versions).toMatchObject({ [B1]: 3, o1: 2, e1: 1 });
    // No canvasRevision on the payload: the record's version stands in.
    expect(snapshots.find((s) => s.id === B2)).toMatchObject({ title: 'Other', revision: 4 });
  });

  it('skips tombstones, and a board whose own record is a tombstone or absent', () => {
    const snapshots = snapshotsFromPulledRecords([
      record('canvas-board', B1, { title: 'Live', canvasRevision: 2 }),
      record('canvas-object', 'gone', { boardId: B1, kind: 'sticky' }, { deletedAt: AT }),
      record('canvas-board', B2, { title: 'Deleted' }, { deletedAt: AT }),
      record('canvas-object', 'orphan', { boardId: B2, kind: 'sticky' }),
    ]);
    expect(snapshots.map((s) => s.id)).toEqual([B1]);
    expect(snapshots[0]!.graph.objects).toEqual([]);
  });

  it('gives a device-pushed message (canonical payload, no createdAt) its record time', () => {
    const [snapshot] = snapshotsFromPulledRecords([
      record('canvas-board', B1, { title: 'T' }),
      record('canvas-timeline', timelineRecordId(B1, 'm1'), { boardId: B1, clientMessageId: 'm1', role: 'user', body: 'hi' }),
    ]);
    expect(snapshot!.timeline).toEqual([{ clientMessageId: 'm1', role: 'user', body: 'hi', createdAt: AT }]);
  });
});
