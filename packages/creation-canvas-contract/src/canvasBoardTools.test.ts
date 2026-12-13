import { describe, expect, it } from 'vitest';
import { CANVAS_AGENT_TOOLS } from './agentCanvasTools.js';
import { applyCanvasBoardTool, canvasBoardAuthoredFields, canvasPendingRemoval, CANVAS_BOARD_TOOL_SCHEMAS, CANVAS_PENDING_REMOVAL_FIELD, type CanvasBoardGraph } from './canvasBoardTools.js';

const author = { ref: 'manifest:content', name: 'content' };
const empty: CanvasBoardGraph = { objects: [], connections: [] };
let seq = 0;
const options = { newId: () => `id-${++seq}`, now: () => '2026-12-13T00:00:00.000Z' };
const run = (graph: CanvasBoardGraph, tool: string, args: unknown, extra = {}) => applyCanvasBoardTool(graph, tool, args, author, { ...options, ...extra });
const written = (outcome: ReturnType<typeof applyCanvasBoardTool>) => {
  if ('unchanged' in outcome) throw new Error(`expected a write, got ${JSON.stringify(outcome.result)}`);
  return outcome;
};

describe('CANVAS_BOARD_TOOL_SCHEMAS', () => {
  it('declares an argument schema for every canvas tool key', () => {
    expect(Object.keys(CANVAS_BOARD_TOOL_SCHEMAS).sort()).toEqual(CANVAS_AGENT_TOOLS.map((tool) => tool.key).sort());
  });
});

describe('canvasPendingRemoval', () => {
  it('reads who asked, falls back to the ref for a nameless agent, and is null without a marker', () => {
    expect(canvasPendingRemoval({ [CANVAS_PENDING_REMOVAL_FIELD]: { by: 'manifest:content', name: 'Content', at: 't' } })).toEqual({ by: 'manifest:content', name: 'Content', at: 't' });
    expect(canvasPendingRemoval({ [CANVAS_PENDING_REMOVAL_FIELD]: { by: 'manifest:content' } })?.name).toBe('manifest:content');
    expect(canvasPendingRemoval({ title: 'x' })).toBeNull();
    expect(canvasPendingRemoval(undefined)).toBeNull();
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
    const added = written(run(empty, 'canvas_objects_add', { kind: 'document', title: 'Launch post', fields: { content: 'Why' } }));
    expect(added.graph.objects[0]).toMatchObject({ kind: 'document', content: { title: 'Launch post', content: 'Why', authoredBy: { kind: 'agent', ref: 'manifest:content', name: 'content' } } });
    expect(run(added.graph, 'canvas.objects.add', { kind: 'document', title: 'launch post', fields: { content: 'Again' } })).toMatchObject({ unchanged: true, result: { code: 'duplicate' } });
    expect(run(empty, 'canvas.objects.add', { kind: 'document' })).toMatchObject({ unchanged: true, result: { ok: false } });
    expect(run(empty, 'canvas.objects.add', { kind: 'not-a-kind', title: 'x' })).toMatchObject({ unchanged: true, result: { ok: false } });
  });

  it('applies the Brain\'s authoring gates: misroutes and per-kind requirements are refused', () => {
    expect(run(empty, 'canvas.objects.add', { kind: 'image', title: 'Logo' })).toMatchObject({ unchanged: true, result: { code: 'rejected_by_gate' } });
    expect(run(empty, 'canvas.objects.add', { kind: 'game', title: 'Snake', fields: { content: 'brief' } })).toMatchObject({ unchanged: true, result: { code: 'rejected_by_gate' } });
    expect(run(empty, 'canvas.objects.add', { kind: 'course', title: 'Hiring' })).toMatchObject({ unchanged: true, result: { code: 'rejected_by_gate' } });
    expect(run(empty, 'canvas.objects.add', { kind: 'room', title: 'Hall', fields: { content: 'a grand hall' } })).toMatchObject({ unchanged: true, result: { code: 'rejected_by_gate' } });
    expect(run(empty, 'canvas.objects.add', { kind: 'room', title: 'Hall', fields: { roomLayout: 'boardroom' } })).toHaveProperty('graph');
  });

  it('updates, connects, disconnects and deletes (taking the connections with the object)', () => {
    let graph = written(run(empty, 'canvas.objects.add', { kind: 'sticky', title: 'A' })).graph;
    graph = written(run(graph, 'canvas.objects.add', { kind: 'sticky', title: 'B' })).graph;
    const [a, b] = graph.objects as [{ id: string }, { id: string }];
    graph = written(run(graph, 'canvas.objects.update', { objectId: a.id, fields: { status: 'Done' } })).graph;
    expect(graph.objects[0]?.content).toMatchObject({ title: 'A', status: 'Done' });
    graph = written(run(graph, 'canvas.objects.connect', { sourceId: a.id, targetId: b.id, label: 'feeds' })).graph;
    expect(graph.connections[0]).toMatchObject({ sourceObjectId: a.id, targetObjectId: b.id, kind: 'reference', label: 'feeds' });
    const removed = written(run(graph, 'canvas.objects.delete', { objectId: a.id }));
    expect(removed.graph.objects).toHaveLength(1);
    expect(removed.graph.connections).toHaveLength(0);
    expect(written(run(graph, 'canvas.objects.disconnect', { connectionId: graph.connections[0]!.id })).graph.connections).toHaveLength(0);
    expect(run(graph, 'canvas.objects.update', { objectId: 'nope', fields: { a: 1 } })).toMatchObject({ unchanged: true, result: { code: 'not_found' } });
  });

  it('regression: the server reducer drops fields the kind does not accept', () => {
    const vocabulary = { kpi: { mutable: ['title', 'status', 'value', 'target'], content: ['value', 'target'] } };
    const added = written(run(empty, 'canvas.objects.add', { kind: 'kpi', title: 'MRR', fields: { value: 4, colour: 'red', apiKey: 'sk-1' } }, { vocabulary }));
    expect(added.graph.objects[0]?.content).toMatchObject({ title: 'MRR', value: 4 });
    expect(added.graph.objects[0]?.content).not.toHaveProperty('colour');
    expect(added.graph.objects[0]?.content).not.toHaveProperty('apiKey');
    expect(added.result).toMatchObject({ droppedFields: ['colour', 'apiKey'] });
    // The real empty-shell check runs: only a title (and a field the kind does not accept) is a shell.
    expect(run(empty, 'canvas.objects.add', { kind: 'kpi', title: 'MRR', fields: { colour: 'red' } }, { vocabulary })).toMatchObject({ unchanged: true, result: { code: 'rejected_by_gate' } });
    // An update keeps only accepted fields too.
    const updated = written(run(added.graph, 'canvas.objects.update', { objectId: added.graph.objects[0]!.id, fields: { target: 9, colour: 'blue' } }, { vocabulary }));
    expect(updated.graph.objects[0]?.content).toMatchObject({ target: 9 });
    expect(updated.graph.objects[0]?.content).not.toHaveProperty('colour');
    expect(run(added.graph, 'canvas.objects.update', { objectId: added.graph.objects[0]!.id, fields: { colour: 'blue' } }, { vocabulary })).toMatchObject({ unchanged: true, result: { ok: false } });
  });

  it('regression: a removal that needs a person is recorded as pending, not applied', () => {
    const graph = written(run(empty, 'canvas.objects.add', { kind: 'sticky', title: 'Keep' })).graph;
    const id = graph.objects[0]!.id;
    const pending = written(run(graph, 'canvas.objects.delete', { objectId: id }, { deleteNeedsApproval: true }));
    expect(pending.graph.objects).toHaveLength(1);
    expect(pending.graph.objects[0]?.content).toMatchObject({ title: 'Keep', [CANVAS_PENDING_REMOVAL_FIELD]: { by: 'manifest:content', at: '2026-12-13T00:00:00.000Z' } });
    expect(pending.result).toMatchObject({ ok: true, pending: true, objectId: id });
  });

  it('arranges objects in a row without overlap and refuses fewer than two', () => {
    const graph: CanvasBoardGraph = {
      objects: [
        { id: 'a', kind: 'note', canvasData: { x: 0, y: 0, width: 300, height: 100 }, content: { title: 'A' } },
        { id: 'b', kind: 'note', canvasData: { x: 10, y: 10, width: 300, height: 100 }, content: { title: 'B' } },
      ],
      connections: [],
    };
    const row = written(run(graph, 'canvas.objects.arrange', { arrangement: 'row', gap: 40 }));
    expect(row.graph.objects.map((o) => (o.canvasData as { x: number; y: number }))).toMatchObject([{ x: 0, y: 0 }, { x: 340, y: 0 }]);
    expect(run({ objects: [graph.objects[0]!], connections: [] }, 'canvas.objects.arrange', {})).toMatchObject({ unchanged: true });
  });

  it('reads the board and one object (by title) without writing', () => {
    const graph = written(run(empty, 'canvas.objects.add', { kind: 'sticky', title: 'Plan' })).graph;
    expect(run(graph, 'canvas.board.read', {})).toMatchObject({ unchanged: true, result: { ok: true, objects: [{ title: 'Plan' }] } });
    expect(run(graph, 'canvas_objects_read', { name: 'plan' })).toMatchObject({ unchanged: true, result: { found: true } });
    expect(run(graph, 'canvas_objects_read', { name: 'zzz' })).toMatchObject({ unchanged: true, result: { found: false } });
  });

  it('creates a theater room with the shared generator, and refuses a name that is not a canvas tool', () => {
    const room = written(run(empty, 'canvas.room.create', { seats: 12, title: 'Demo hall' }));
    expect(room.graph.objects[0]).toMatchObject({ kind: 'room', content: { title: 'Demo hall', status: 'Ready', roomLayout: 'custom', activatedAt: '2026-12-13T00:00:00.000Z' } });
    expect(room.result).toMatchObject({ ok: true, room: { seats: 12 } });
    expect(run(empty, 'fs.read', {})).toMatchObject({ unchanged: true, result: { code: 'not_canvas_tool' } });
  });
});
