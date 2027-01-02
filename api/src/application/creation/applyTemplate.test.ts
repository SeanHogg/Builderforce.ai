/** A template put onto a board: what is written for it, and what follows. Only storage and the services behind a commit are faked. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const after = vi.hoisted(() => ({ arm: vi.fn(async (..._args: unknown[]) => undefined), world: vi.fn(async (..._args: unknown[]) => undefined), prune: vi.fn(async (..._args: unknown[]) => undefined) }));
vi.mock('../schedule/armObjectSchedules', () => ({ armObjectSchedulesFor: after.arm }));
vi.mock('./worldSessionsVersion', () => ({ worldSessionsChanged: after.world }));
vi.mock('./boardHistoryCap', () => ({ pruneBoardHistory: after.prune }));

import { getTableName, type Table } from 'drizzle-orm';
import { tableDb } from '../../../test/tableDb';
import { applyTemplate } from './applyTemplate';

const SESSION = { id: '22222222-2222-4222-8222-222222222222', tenantId: 7, segmentId: '99999999-9999-4999-8999-999999999999', canvasRevision: 3, viewport: null, preview: { marks: [] } };
const SCHEDULE = { schedule: { enabled: true, everyMinutes: 15 } };
const stored = (id: string, resourceId: string | null = null) => ({ id, kind: 'project', resourceType: resourceId && 'project', resourceId, resourceRevision: null, canvasData: { x: 0, y: 0 }, content: { title: id }, createdBy: 'bob', lockedBy: 'bob' });
const TEMPLATE = {
  id: 'launch-plan',
  objects: [{ id: 'one', kind: 'note', canvasData: { x: 10, y: 20, w: 300 }, content: SCHEDULE }, { id: 'two', kind: 'note' }],
  connections: [{ id: 'edge', sourceObjectId: 'one', targetObjectId: 'two' }],
};

const batch = vi.fn(async () => []);
let written: { kind: string; table: string; payload: unknown }[];
/** Reads answer by table; a write is kept with the table it is for. */
function dbWith(rows: Record<string, unknown[]>) {
  const write = (kind: string) => (table: Table) => {
    const entry = { kind, table: getTableName(table), payload: undefined as unknown };
    written.push(entry);
    const chain: Record<string, unknown> = {};
    for (const method of ['values', 'set', 'where', 'onConflictDoNothing', 'returning']) {
      chain[method] = (payload: unknown) => { if (method === 'values' || method === 'set') entry.payload = payload; return chain; };
    }
    return chain;
  };
  return { ...(tableDb(rows).db as object), insert: write('insert'), update: write('update'), delete: write('delete'), batch } as never;
}
const apply = (rows: Record<string, unknown[]>, template = TEMPLATE) =>
  applyTemplate(dbWith(rows), {} as never, { session: SESSION as never, userId: 'ann', template });
const inserted = (table: string) => written.filter((entry) => entry.kind === 'insert' && entry.table === table).flatMap(({ payload }) => payload as Record<string, unknown>[]);

beforeEach(() => { written = []; batch.mockClear(); for (const spy of Object.values(after)) spy.mockClear(); });

describe('applyTemplate', () => {
  it('regression: only adds the template\'s objects, moved clear, and leaves the rows the board has', async () => {
    const applied = await apply({ creation_session_objects: [stored('kept')] });
    expect(applied).toMatchObject({ kind: 'applied', revision: 4 });
    const { objectIds } = applied as { objectIds: string[] };
    expect(written.filter(({ kind }) => kind === 'delete')).toEqual([]);
    expect(inserted('creation_session_objects').map(({ id, canvasData, createdBy }) => ({ id, canvasData, createdBy }))).toEqual([
      { id: objectIds[0], canvasData: { x: 102, y: 112, w: 300 }, createdBy: 'ann' }, { id: objectIds[1], canvasData: { x: 92, y: 92 }, createdBy: 'ann' },
    ]);
    expect(inserted('creation_session_connections')).toEqual([expect.objectContaining({ sourceObjectId: objectIds[0], targetObjectId: objectIds[1] })]);
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it('regression: the revision it leaves is stored with the whole board', async () => {
    await apply({ creation_session_objects: [stored('kept')] });
    const snapshot = written.find(({ kind, table }) => kind === 'insert' && table === 'creation_session_snapshots')!.payload as { revision: number; graph: { objects: unknown[] } };
    expect(snapshot.revision).toBe(4);
    expect(snapshot.graph.objects).toHaveLength(3);
  });

  it('regression: a schedule that comes with a template is armed by the rule of every board write, and the World\'s lists are read again', async () => {
    await apply({ creation_session_objects: [stored('kept')] });
    const [, , arming] = after.arm.mock.calls[0]! as [unknown, unknown, { saverUserId: string; before: unknown[]; after: { content: unknown }[] }];
    expect(arming).toMatchObject({ sessionId: SESSION.id, tenantId: 7, saverUserId: 'ann', before: [{ id: 'kept', content: { title: 'kept' } }] });
    expect(arming.after.map(({ content }) => content)).toContainEqual(SCHEDULE);
    expect(after.world).toHaveBeenCalledWith(expect.anything(), 7);
    expect(after.prune).toHaveBeenCalledTimes(1);
  });

  it('a resource that is on the board already, or that the person may not use, leaves the board as it is', async () => {
    const project = { ...TEMPLATE, objects: [{ id: 'one', kind: 'project', resourceType: 'project', resourceId: '9' }], connections: [] };
    expect(await apply({ creation_session_objects: [stored('kept', '9')], projects: [{ id: 9 }] }, project as never)).toEqual({ kind: 'duplicate' });
    expect(await apply({}, project as never)).toEqual({ kind: 'denied', why: expect.any(String) });
    expect(batch).not.toHaveBeenCalled();
  });
});
