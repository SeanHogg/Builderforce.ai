import { describe, expect, it } from 'vitest';
import { getTableName } from 'drizzle-orm';
import { canvasTimelineRecordId, destinationKey } from '@builderforce/local-first';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import {
  creationSessionConnections,
  creationSessionObjects,
  creationSessionTimeline,
  creationSessions,
} from '../../../infrastructure/database/schema';
import {
  canvasProjectionScope,
  reconcileCanvasBoardSetProjection,
  touchedBoardIds,
  writeCanvasProjection,
} from './canvasSyncProjection';
import {
  boardPayload,
  desiredBoardRecords,
  edgePayload,
  objectPayload,
  planCanvasProjection,
  timelinePayload,
  type DesiredCanvasRecord,
  type ProjectedCanvasRecord,
} from './canvasProjectionPlan';

const BOARD = '11111111-1111-4111-8111-111111111111';
const OBJECT = '22222222-2222-4222-8222-222222222222';
const OBJECT_2 = '33333333-3333-4333-8333-333333333333';
const EDGE = '44444444-4444-4444-8444-444444444444';
const NOW = new Date('2026-11-25T10:00:00Z');
const SCOPE = canvasProjectionScope(7);
const KEY = destinationKey(SCOPE.destination);

const session = { id: BOARD, title: 'Plan', mode: 'chat', status: 'active', updatedAt: NOW, canvasRevision: 6 };
const objectRow = (id: string, content: unknown = { text: 'hi' }) => ({
  id, sessionId: BOARD, kind: 'note', resourceType: null, resourceId: null, resourceRevision: null,
  canvasData: { x: 1, y: 2 }, content, searchText: '', createdBy: null, updatedBy: null, lockedBy: null,
  lockExpiresAt: null, createdAt: NOW, updatedAt: NOW, nextDueAt: null,
});
const edgeRow = { id: EDGE, sessionId: BOARD, sourceObjectId: OBJECT, targetObjectId: OBJECT_2, kind: 'reference', label: null, metadata: null, createdBy: null, createdAt: NOW };
const timelineRow = (id: number, clientMessageId: string, body = 'hello') => ({
  id, sessionId: BOARD, clientMessageId, messageRole: 'user', body, metadata: {}, createdAt: NOW,
});

const stored = (record: DesiredCanvasRecord, over: Partial<ProjectedCanvasRecord> = {}): ProjectedCanvasRecord => ({
  entityType: record.entityType, clientEntityId: record.clientEntityId, version: 3, destinationKey: KEY,
  payloadHash: hashSyncPayload(record.payload), payload: record.payload, deletedAt: null, ...over,
});

describe('payload mappers', () => {
  it('produce the canonical shapes the push importers store', () => {
    expect(boardPayload(session)).toEqual({ title: 'Plan', mode: 'chat', canvasRevision: 6 });
    expect(Object.keys(objectPayload(objectRow(OBJECT) as never))).toEqual(
      ['boardId', 'kind', 'resourceType', 'resourceId', 'resourceRevision', 'canvasData', 'content'],
    );
    expect(edgePayload(edgeRow as never)).toEqual({ boardId: BOARD, source: OBJECT, target: OBJECT_2, kind: 'reference', label: null, metadata: null });
  });

  it('carries the server-owned canvasRevision on the board payload (1 when the row has none)', () => {
    expect(boardPayload({ title: 'T', mode: 'chat', canvasRevision: 12 })).toMatchObject({ canvasRevision: 12 });
    expect(boardPayload({ title: 'T', mode: 'chat' })).toMatchObject({ canvasRevision: 1 });
  });

  it('projects a transcript message in the device shape, keyed by the device\'s record id', () => {
    expect(timelinePayload(BOARD, timelineRow(9, 'm-1'))).toEqual({
      boardId: BOARD, clientMessageId: 'm-1', role: 'user', body: 'hello', createdAt: NOW.toISOString(),
    });
    expect(timelinePayload(BOARD, { ...timelineRow(9, 'm-1'), metadata: { kind: 'note' } })).toMatchObject({ metadata: { kind: 'note' } });
    const [, message] = desiredBoardRecords(session, [], [], [timelineRow(9, 'm-1')]);
    expect(message).toMatchObject({ entityType: 'canvas-timeline', clientEntityId: canvasTimelineRecordId(BOARD, 'm-1'), deleted: false });
  });

  it('gives a server row with no client message id the stable `server:<rowId>`', () => {
    const [, message] = desiredBoardRecords(session, [], [], [timelineRow(41, '')]);
    expect(message?.payload).toMatchObject({ clientMessageId: 'server:41' });
    expect(message?.clientEntityId).toBe(canvasTimelineRecordId(BOARD, 'server:41'));
  });
});

describe('planCanvasProjection', () => {
  const desired = desiredBoardRecords(session, [objectRow(OBJECT) as never], [edgeRow as never]);

  it('creates every record of a board that was never projected', () => {
    const plan = planCanvasProjection(desired, [], KEY, NOW);
    expect(plan.map((c) => [c.entityType, c.operation, c.version])).toEqual([
      ['canvas-board', 'create', 1], ['canvas-object', 'create', 1], ['canvas-edge', 'create', 1],
    ]);
  });

  it('writes nothing when every record already matches (a pushed row is not projected twice)', () => {
    expect(planCanvasProjection(desired, desired.map((d) => stored(d)), KEY, NOW)).toEqual([]);
  });

  it('bumps the version of a record whose row changed', () => {
    const existing = desired.map((d) => stored(d, d.entityType === 'canvas-object' ? { payloadHash: 'fnv1a:00000000' } : {}));
    const plan = planCanvasProjection(desired, existing, KEY, NOW);
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ entityType: 'canvas-object', clientEntityId: OBJECT, operation: 'update', version: 4 });
  });

  it('tombstones a record whose row is gone, keeping its last payload', () => {
    const gone = { entityType: 'canvas-object', clientEntityId: OBJECT_2, version: 2, destinationKey: KEY, payloadHash: 'h', payload: { boardId: BOARD }, deletedAt: null } as ProjectedCanvasRecord;
    const plan = planCanvasProjection(desired, [...desired.map((d) => stored(d)), gone], KEY, NOW);
    expect(plan).toEqual([expect.objectContaining({ clientEntityId: OBJECT_2, operation: 'delete', deleted: true, version: 3, payload: { boardId: BOARD } })]);
  });

  it('tombstones the board and every child when the board is deleted', () => {
    const live = desiredBoardRecords(session, [objectRow(OBJECT) as never], [edgeRow as never]);
    const plan = planCanvasProjection(desiredBoardRecords({ ...session, status: 'deleted' }, [], []), live.map((d) => stored(d)), KEY, NOW);
    expect(plan.map((c) => [c.entityType, c.operation]).sort()).toEqual([['canvas-board', 'delete'], ['canvas-edge', 'delete'], ['canvas-object', 'delete']]);
  });

  it('creates a transcript message that was never projected', () => {
    const withMessage = desiredBoardRecords(session, [], [], [timelineRow(1, 'm-1')]);
    const plan = planCanvasProjection(withMessage, [], KEY, NOW);
    expect(plan.map((c) => [c.entityType, c.operation])).toEqual([['canvas-board', 'create'], ['canvas-timeline', 'create']]);
  });

  it('never rewrites a message a device already pushed (its canonical payload differs, it is still one record)', () => {
    const withMessage = desiredBoardRecords(session, [], [], [timelineRow(1, 'm-1')]);
    const pushed = withMessage.map((d) => d.entityType === 'canvas-timeline'
      ? stored(d, { payload: { boardId: BOARD, clientMessageId: 'm-1', role: 'user', body: 'hello' }, payloadHash: hashSyncPayload({ boardId: BOARD, clientMessageId: 'm-1', role: 'user', body: 'hello' }) })
      : stored(d));
    expect(planCanvasProjection(withMessage, pushed, KEY, NOW)).toEqual([]);
  });

  it('never tombstones a transcript message, even when the board is deleted', () => {
    const message = { entityType: 'canvas-timeline', clientEntityId: canvasTimelineRecordId(BOARD, 'm-9'), version: 1, destinationKey: KEY, payloadHash: 'h', payload: { boardId: BOARD }, deletedAt: null } as ProjectedCanvasRecord;
    expect(planCanvasProjection(desired, [...desired.map((d) => stored(d)), message], KEY, NOW)).toEqual([]);
    const gone = planCanvasProjection(desiredBoardRecords({ ...session, status: 'deleted' }, [], []), [...desired.map((d) => stored(d)), message], KEY, NOW);
    expect(gone.some((c) => c.entityType === 'canvas-timeline')).toBe(false);
  });

  it('regression: a message a merge copied in goes with the merge, and stays when the board is deleted', () => {
    const copied = { entityType: 'canvas-timeline', clientEntityId: canvasTimelineRecordId(BOARD, 'merge:m:0'), version: 1, destinationKey: KEY, payloadHash: 'h', payload: { boardId: BOARD, clientMessageId: 'merge:m:0' }, deletedAt: null } as ProjectedCanvasRecord;
    expect(planCanvasProjection(desired, [...desired.map((d) => stored(d)), copied], KEY, NOW))
      .toEqual([expect.objectContaining({ entityType: 'canvas-timeline', operation: 'delete', version: 2, payload: { boardId: BOARD } })]);
    const gone = planCanvasProjection(desiredBoardRecords({ ...session, status: 'deleted' }, [], []), [...desired.map((d) => stored(d)), copied], KEY, NOW);
    expect(gone.some((c) => c.entityType === 'canvas-timeline')).toBe(false);
  });

  it('leaves a record that belongs to another destination alone', () => {
    const other = desired.map((d) => stored(d, { destinationKey: 'elsewhere', payloadHash: 'stale' }));
    expect(planCanvasProjection(desired, other, KEY, NOW)).toEqual([]);
  });
});

describe('writeCanvasProjection', () => {
  function recordingDb() {
    const inserts: Array<{ rows: unknown[] }> = [];
    const tx = {
      insert: () => ({
        values: (rows: unknown[]) => {
          const entry = { rows };
          inserts.push(entry);
          const done = Promise.resolve([]);
          return Object.assign(done, { onConflictDoUpdate: () => ({ returning: () => Promise.resolve(rows) }) });
        },
      }),
    };
    return { inserts, db: { transaction: (work: (t: unknown) => Promise<unknown>) => work(tx) } as never };
  }

  it('is exactly two multi-row inserts for any number of changes', async () => {
    const { db, inserts } = recordingDb();
    const changes = planCanvasProjection(desiredBoardRecords(session, [objectRow(OBJECT) as never, objectRow(OBJECT_2) as never], [edgeRow as never]), [], KEY, NOW);
    await writeCanvasProjection(db, SCOPE, changes, NOW);
    expect(inserts).toHaveLength(2);
    expect(inserts[0]!.rows).toHaveLength(changes.length);
    expect(inserts[1]!.rows).toHaveLength(changes.length);
  });

  it('writes a tombstone change row carrying deletedAt', async () => {
    const { db, inserts } = recordingDb();
    await writeCanvasProjection(db, SCOPE, [{ entityType: 'canvas-object', clientEntityId: OBJECT, payload: { boardId: BOARD }, occurredAt: NOW, deleted: true, operation: 'delete', version: 2 }], NOW);
    const change = inserts[1]!.rows[0] as { operation: string; record: { deletedAt?: string } };
    expect(change.operation).toBe('delete');
    expect(change.record.deletedAt).toBe(NOW.toISOString());
  });

  it('writes nothing for an empty plan', async () => {
    const { db, inserts } = recordingDb();
    await writeCanvasProjection(db, SCOPE, [], NOW);
    expect(inserts).toHaveLength(0);
  });
});

describe('reconcileCanvasBoardSetProjection', () => {
  const BOARD_2 = '55555555-5555-4555-8555-555555555555';
  /** Reads answer by table and are counted; inserts are counted. */
  function stubDb() {
    const reads: string[] = [];
    const inserts: unknown[] = [];
    const rowsFor = (table: unknown): unknown[] => {
      if (table === creationSessions) return [session, { ...session, id: BOARD_2 }];
      if (table === creationSessionObjects) return [objectRow(OBJECT), { ...objectRow(OBJECT_2), sessionId: BOARD_2 }];
      if (table === creationSessionTimeline) return [timelineRow(1, 'm-1'), { ...timelineRow(2, 'm-2'), sessionId: BOARD_2 }];
      return [];
    };
    const select = () => ({
      from: (table: unknown) => {
        reads.push(getTableName(table as never));
        const chain: Record<string, unknown> = {};
        for (const name of ['where', 'orderBy', 'limit']) chain[name] = () => Object.assign(Promise.resolve(rowsFor(table)), chain);
        return Object.assign(Promise.resolve(rowsFor(table)), chain);
      },
    });
    const tx = {
      insert: () => ({
        values: (rows: unknown[]) => {
          inserts.push(rows);
          const done = Promise.resolve([]);
          return Object.assign(done, { onConflictDoUpdate: () => ({ returning: () => Promise.resolve(rows) }) });
        },
      }),
    };
    return { reads, inserts, db: { select, transaction: (work: (t: unknown) => Promise<unknown>) => work(tx) } as never };
  }

  it('reads each table ONCE for the whole board set (no query per board) and projects boards, objects and transcript', async () => {
    const { db, reads, inserts } = stubDb();
    const written = await reconcileCanvasBoardSetProjection(db, SCOPE, [BOARD, BOARD_2, BOARD], NOW);
    for (const table of [creationSessions, creationSessionObjects, creationSessionConnections, creationSessionTimeline]) {
      expect(reads.filter((t) => t === getTableName(table))).toHaveLength(1);
    }
    expect(reads.filter((t) => t === 'sync_records')).toHaveLength(1);
    expect(written).toBe(6);
    expect(inserts).toHaveLength(2);
  });
});

describe('touchedBoardIds', () => {
  it('reads the board from the path and from a creating route\'s answer', () => {
    expect(touchedBoardIds(`/api/creation-sessions/${BOARD}/graph`, null)).toEqual([BOARD]);
    expect(touchedBoardIds('/api/creation-sessions', { id: OBJECT })).toEqual([OBJECT]);
    expect(touchedBoardIds('/api/creation-sessions/claim', { session: { id: BOARD }, sessionId: BOARD })).toEqual([BOARD]);
  });

  it('regression: both boards of a merge are touched', () => {
    expect(touchedBoardIds(`/api/creation-sessions/${BOARD}/merge`, { session: { id: BOARD }, mergedSessionId: OBJECT, mergeId: 'm' })).toEqual([BOARD, OBJECT]);
  });

  it('ignores anything that is not a UUID', () => {
    expect(touchedBoardIds('/api/creation-sessions/templates', { id: 'x', sessionId: 5 })).toEqual([]);
  });
});
