/** What a viewer receives of a board: open, as a stored revision, and as their copy of it. */
import { describe, expect, it } from 'vitest';
import { tableDb } from '../../../test/tableDb';
import { restrictedResourceContent } from './resourceAccess';
import { copiedBoard, visibleBoard, visibleSnapshotGraph } from './visibleBoard';

const READER = { tenantId: 7, segmentId: '99999999-9999-4999-8999-999999999999', userId: 'ann' };
const AT = { x: 40, y: 60 };
const object = (id: string, resourceId: string | null) => ({
  id, kind: 'project', resourceType: resourceId && 'project', resourceId, resourceRevision: resourceId && 'r1', canvasData: AT, content: { title: `Title of ${id}` }, searchText: `Title of ${id}`,
});
const OBJECTS = [object('own', null), object('open', '1'), object('closed', '9')];
const EDGE = { id: 'edge', sourceObjectId: 'open', targetObjectId: 'closed', kind: 'reference', label: 'needs', metadata: null };
const ROWS = { creation_session_objects: OBJECTS, creation_session_connections: [EDGE], projects: [{ id: 1 }] };
const BOARD = { id: 's', preview: { objectCount: 3, markRefs: [], marks: [], objects: OBJECTS.map(({ id, kind, resourceType, resourceId }) => ({ id, kind, resourceType, resourceId })) } };
const PLACEHOLDER = { kind: 'project', canvasData: AT, content: restrictedResourceContent('project'), resourceId: null, resourceRevision: null };

describe('visibleBoard', () => {
  it('regression: what is closed to the viewer keeps its kind, its place and its connections, and says only that access is required', async () => {
    const { db, asked } = tableDb(ROWS);
    const { objects, connections, preview } = await visibleBoard(db, BOARD, READER);
    expect(objects.slice(0, 2)).toEqual(OBJECTS.slice(0, 2));
    expect(objects[2]).toMatchObject({ id: 'closed', ...PLACEHOLDER, searchText: '' });
    expect(connections).toEqual([EDGE]);
    expect((preview as { objects: { id: string }[] }).objects.map(({ id }) => id)).toEqual(['own', 'open']);
    // The board and its preview are asked about together.
    expect(asked.filter((table) => table === 'projects')).toHaveLength(1);
  });
});

describe('visibleSnapshotGraph', () => {
  it('regression: a stored revision is answered by the same rule as the board', async () => {
    const graph = { objects: OBJECTS, connections: [EDGE], note: 1 };
    const shown = await visibleSnapshotGraph(tableDb(ROWS).db, graph, READER) as typeof graph;
    expect(shown).toMatchObject({ connections: [EDGE], note: 1 });
    expect(shown.objects.slice(0, 2)).toEqual(OBJECTS.slice(0, 2));
    expect(shown.objects[2]).toMatchObject({ id: 'closed', ...PLACEHOLDER });
  });

  it('a revision that was stored without a graph stays as it is', async () => {
    const { db, asked } = tableDb(ROWS);
    for (const graph of [null, {}, { objects: 'x' }]) expect(await visibleSnapshotGraph(db, graph, READER)).toEqual(graph);
    expect(asked).toEqual([]);
  });
});

describe('copiedBoard', () => {
  it('regression: a copy holds what the one who takes it may read, with a placeholder for the rest', async () => {
    const { objects, connections } = await copiedBoard(tableDb(ROWS).db, BOARD, READER);
    expect(objects.map(({ content }) => content)).toEqual([OBJECTS[0]!.content, OBJECTS[1]!.content, PLACEHOLDER.content]);
    expect(objects[1]).toMatchObject({ resourceType: 'project', resourceId: '1', canvasData: AT });
    expect(objects[2]).toMatchObject(PLACEHOLDER);
    const ids = objects.map(({ id }) => id);
    expect(new Set([...ids, 'own', 'open', 'closed']).size).toBe(6);
    expect(connections).toEqual([expect.objectContaining({ sourceObjectId: ids[1], targetObjectId: ids[2], label: 'needs' })]);
    expect(connections[0]!.id).not.toBe('edge');
  });
});
