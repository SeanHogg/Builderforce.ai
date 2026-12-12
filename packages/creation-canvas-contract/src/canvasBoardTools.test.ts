import { describe, expect, it } from 'vitest';
import { CANVAS_AGENT_TOOLS } from './agentCanvasTools';
import { applyCanvasBoardTool, canvasBoardAuthoredFields, CANVAS_BOARD_TOOL_SCHEMAS, type CanvasBoardGraph } from './canvasBoardTools';

const author = { ref: 'manifest:content', name: 'content' };
const empty: CanvasBoardGraph = { objects: [], connections: [] };
let seq = 0;
const newId = () => `id-${++seq}`;
const written = (outcome: ReturnType<typeof applyCanvasBoardTool>) => {
  if ('unchanged' in outcome) throw new Error(`expected a write, got ${JSON.stringify(outcome.result)}`);
  return outcome;
};

describe('CANVAS_BOARD_TOOL_SCHEMAS', () => {
  it('declares an argument schema for every canvas tool key', () => {
    expect(Object.keys(CANVAS_BOARD_TOOL_SCHEMAS).sort()).toEqual(CANVAS_AGENT_TOOLS.map((tool) => tool.key).sort());
  });
});

describe('canvasBoardAuthoredFields', () => {
  it('drops identity and prototype keys and refuses an oversized payload', () => {
    expect(canvasBoardAuthoredFields({ kind: 'x', authoredBy: {}, __proto__: {}, body: 'ok' })).toEqual({ body: 'ok' });
    expect(canvasBoardAuthoredFields({ body: 'x'.repeat(300_000) })).toBeNull();
  });
});

describe('applyCanvasBoardTool', () => {
  it('adds an attributed object, then refuses a duplicate title and an empty shell', () => {
    const added = written(applyCanvasBoardTool(empty, 'canvas_objects_add', { kind: 'document', title: 'Launch post', fields: { content: 'Why' } }, author, newId));
    expect(added.graph.objects[0]).toMatchObject({ kind: 'document', content: { title: 'Launch post', content: 'Why', authoredBy: { kind: 'agent', ref: 'manifest:content', name: 'content' } } });
    expect(applyCanvasBoardTool(added.graph, 'canvas.objects.add', { kind: 'document', title: 'launch post' }, author, newId)).toMatchObject({ unchanged: true, result: { code: 'duplicate' } });
    expect(applyCanvasBoardTool(empty, 'canvas.objects.add', { kind: 'document' }, author, newId)).toMatchObject({ unchanged: true, result: { ok: false } });
    expect(applyCanvasBoardTool(empty, 'canvas.objects.add', { kind: 'not-a-kind', title: 'x' }, author, newId)).toMatchObject({ unchanged: true, result: { ok: false } });
  });

  it('updates, connects, disconnects and deletes (taking the connections with the object)', () => {
    let graph = written(applyCanvasBoardTool(empty, 'canvas.objects.add', { kind: 'note', title: 'A' }, author, newId)).graph;
    graph = written(applyCanvasBoardTool(graph, 'canvas.objects.add', { kind: 'note', title: 'B' }, author, newId)).graph;
    const [a, b] = graph.objects as [{ id: string }, { id: string }];
    graph = written(applyCanvasBoardTool(graph, 'canvas.objects.update', { objectId: a.id, fields: { status: 'Done' } }, author)).graph;
    expect(graph.objects[0]?.content).toMatchObject({ title: 'A', status: 'Done' });
    graph = written(applyCanvasBoardTool(graph, 'canvas.objects.connect', { sourceId: a.id, targetId: b.id, label: 'feeds' }, author, newId)).graph;
    expect(graph.connections[0]).toMatchObject({ sourceObjectId: a.id, targetObjectId: b.id, kind: 'reference', label: 'feeds' });
    const removed = written(applyCanvasBoardTool(graph, 'canvas.objects.delete', { objectId: a.id }, author));
    expect(removed.graph.objects).toHaveLength(1);
    expect(removed.graph.connections).toHaveLength(0);
    expect(written(applyCanvasBoardTool(graph, 'canvas.objects.disconnect', { connectionId: graph.connections[0]!.id }, author)).graph.connections).toHaveLength(0);
    expect(applyCanvasBoardTool(graph, 'canvas.objects.update', { objectId: 'nope', fields: { a: 1 } }, author)).toMatchObject({ unchanged: true, result: { code: 'not_found' } });
  });

  it('arranges objects in a row without overlap and refuses fewer than two', () => {
    const graph: CanvasBoardGraph = {
      objects: [
        { id: 'a', kind: 'note', canvasData: { x: 0, y: 0, width: 300, height: 100 }, content: { title: 'A' } },
        { id: 'b', kind: 'note', canvasData: { x: 10, y: 10, width: 300, height: 100 }, content: { title: 'B' } },
      ],
      connections: [],
    };
    const row = written(applyCanvasBoardTool(graph, 'canvas.objects.arrange', { arrangement: 'row', gap: 40 }, author));
    expect(row.graph.objects.map((o) => (o.canvasData as { x: number; y: number }))).toMatchObject([{ x: 0, y: 0 }, { x: 340, y: 0 }]);
    expect(applyCanvasBoardTool({ objects: [graph.objects[0]!], connections: [] }, 'canvas.objects.arrange', {}, author)).toMatchObject({ unchanged: true });
  });

  it('reads the board and one object (by title) without writing', () => {
    const graph = written(applyCanvasBoardTool(empty, 'canvas.objects.add', { kind: 'note', title: 'Plan' }, author, newId)).graph;
    expect(applyCanvasBoardTool(graph, 'canvas.board.read', {}, author)).toMatchObject({ unchanged: true, result: { ok: true, objects: [{ title: 'Plan' }] } });
    expect(applyCanvasBoardTool(graph, 'canvas_objects_read', { name: 'plan' }, author)).toMatchObject({ unchanged: true, result: { found: true } });
    expect(applyCanvasBoardTool(graph, 'canvas_objects_read', { name: 'zzz' }, author)).toMatchObject({ unchanged: true, result: { found: false } });
  });

  it('answers unsupported for the room generator and not_canvas_tool for a stranger', () => {
    expect(applyCanvasBoardTool(empty, 'canvas.room.create', { seats: 10 }, author)).toMatchObject({ unchanged: true, result: { code: 'unsupported' } });
    expect(applyCanvasBoardTool(empty, 'fs.read', {}, author)).toMatchObject({ unchanged: true, result: { code: 'not_canvas_tool' } });
  });
});
