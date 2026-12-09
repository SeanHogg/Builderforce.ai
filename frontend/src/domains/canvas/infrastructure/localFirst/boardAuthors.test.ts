// @vitest-environment jsdom
/**
 * WHO wrote the other value and WHEN: a pull's records carry their author and last-write time into the
 * snapshot (`authors`), a read-in stamps the author on the stored record, so the conflict card can name
 * a collaborator and show the real edit time instead of "a collaborator" at capture time.
 */
import { indexedDB } from 'fake-indexeddb';
import type { LocalRecord } from '@builderforce/local-first';
import { afterEach, describe, expect, it } from 'vitest';
import { authorOf } from './boardAuthors';
import { CANVAS_OBJECT, snapshotsFromPulledRecords, type ServerBoardSnapshot } from './boardRecords';
import { ingestFromServer } from './boardReplica';
import { ACCOUNT, openTestStore, uuid } from './boardTestkit';
import { serverProvenance } from './boardWriter';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const AT = '2026-12-08T09:00:00.000Z';
const B1 = 'b0000001-0000-4000-8000-000000000000';
const record = (entityType: LocalRecord['entityType'], id: string, payload: unknown, over: Partial<LocalRecord> = {}): LocalRecord => ({
  id, entityType, schemaVersion: 1, version: 1, destination: { kind: 'bound', tenantId: '7' }, occurredAt: AT, updatedAt: AT, payload, ...over,
});

describe('regression: a snapshot carries who last wrote each record and when', () => {
  it('reads the author from the pulled record\'s provenance and its last-write time', () => {
    const [snapshot] = snapshotsFromPulledRecords([
      record('canvas-board', B1, { title: 'T' }),
      record('canvas-object', 'o1', { boardId: B1, kind: 'sticky' }, { updatedAt: '2026-12-08T09:30:00.000Z', provenance: { actorId: 'u-7', deviceId: 'server', source: 'imported' } }),
      record('canvas-edge', 'e1', { boardId: B1, source: 'o1', target: 'o2', kind: 'reference' }, { provenance: { actorId: 'u-8', deviceId: 'server', source: 'imported' } }),
    ]);
    expect(snapshot!.authors).toEqual({
      o1: { actorId: 'u-7', updatedAt: '2026-12-08T09:30:00.000Z' },
      e1: { actorId: 'u-8', updatedAt: AT },
    });
  });

  it('names nobody for a record the platform projected or one with no provenance, keeping its time', () => {
    const [snapshot] = snapshotsFromPulledRecords([
      record('canvas-board', B1, { title: 'T' }),
      record('canvas-object', 'o1', { boardId: B1, kind: 'sticky' }, { provenance: { actorId: 'platform', deviceId: 'server', source: 'platform' as never } }),
      record('canvas-object', 'o2', { boardId: B1, kind: 'sticky' }),
    ]);
    expect(snapshot!.authors).toEqual({ o1: { updatedAt: AT }, o2: { updatedAt: AT } });
  });
});

describe('authorOf', () => {
  it('falls back to the occurred-at time when a record has no update time', () => {
    expect(authorOf({ updatedAt: '', occurredAt: AT })).toEqual({ updatedAt: AT });
  });
});

describe('serverProvenance', () => {
  it('is "the server" alone, or the named author when there is one', () => {
    expect(serverProvenance()).toEqual({ deviceId: 'server', source: 'imported', evidence: 'server-observed' });
    expect(serverProvenance({ actorId: 'u-7' })).toEqual({ deviceId: 'server', source: 'imported', evidence: 'server-observed', actorId: 'u-7' });
    expect(serverProvenance({})).not.toHaveProperty('actorId');
  });
});

describe('ingesting a snapshot with authors', () => {
  it('regression: the stored record is attributed to the collaborator who wrote it', async () => {
    const db = openTestStore(indexedDB, `authors-${uuid()}`, 'device-a');
    open.push(db);
    const [boardId, x, y] = [uuid(), uuid(), uuid()];
    const card = (id: string) => ({ id, kind: 'sticky', resourceType: null, resourceId: null, canvasData: { x: 0, y: 0 }, content: { title: 'from Ada' } });
    const snapshot = {
      id: boardId, title: 'A', revision: 3, graph: { objects: [card(x), card(y)], connections: [] }, timeline: [],
      versions: { [boardId]: 1, [x]: 2, [y]: 2 },
      authors: { [x]: { actorId: 'u-ada', updatedAt: AT } },
    } as unknown as ServerBoardSnapshot;
    await ingestFromServer(db, snapshot, ACCOUNT, { replaceMissing: true });
    const stored = (await db.read((tx) => tx.get(CANVAS_OBJECT, x)))!;
    expect(stored.provenance).toMatchObject({ source: 'imported', actorId: 'u-ada' });
    // A record with no named author is attributed to the server alone.
    expect((await db.read((tx) => tx.get(CANVAS_OBJECT, y)))!.provenance).not.toHaveProperty('actorId');
  });
});
