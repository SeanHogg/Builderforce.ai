/**
 * An assigned agent's access, against EVERY canvas tool the catalog holds. The table below is keyed by tool and checked against
 * the catalog, so a tool added later fails here until somebody says how it can reach an object.
 */
import { describe, expect, it } from 'vitest';
import { CANVAS_AGENT_TOOL_KEYS, type CanvasAgentToolKey, type CanvasBoardGraph } from '@builderforce/creation-canvas-contract';
import { applyAsAssignedAgent, type AssignedAgentCall } from './applyAsAssignedAgent';
import { MUTATING_CANVAS_TOOL_KEYS, type SessionAgentAccess } from './sessionAgentAccess';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'aaaaaaaa-0000-4000-8000-000000000002';
const C = 'aaaaaaaa-0000-4000-8000-000000000003';
const EDGE = 'bbbbbbbb-0000-4000-8000-000000000001';

const sticky = (id: string, title: string) => ({ id, kind: 'sticky', canvasData: { x: 0, y: 0, width: 320, height: 220 }, content: { title } });
const board = (): CanvasBoardGraph => ({
  objects: [sticky(A, 'Secret plan'), sticky(B, 'Budget'), sticky(C, 'Launch')],
  connections: [{ id: EDGE, sourceObjectId: A, targetObjectId: B, kind: 'reference', label: null }],
});
const access = (over: Partial<SessionAgentAccess> = {}): SessionAgentAccess => ({ objects: {}, default: 'read', askFirst: [], acceptance: [], ...over });
const call = (tool: CanvasAgentToolKey, args: unknown, over: Partial<AssignedAgentCall> = {}) =>
  applyAsAssignedAgent(board(), { tool, args, author: { ref: 'agent-1', name: 'Ada' }, access: access(), removalWaits: false, ...over });

/** Every way each tool can reach object A (or, for the two that only add, add one). */
const REACHES_A: Record<CanvasAgentToolKey, unknown[]> = {
  'canvas.board.read': [{}],
  'canvas.objects.read': [{ objectId: A }, { name: 'Secret plan' }],
  'canvas.objects.add': [{ kind: 'sticky', title: 'New' }],
  'canvas.objects.update': [{ objectId: A, fields: { status: 'Done' } }],
  // B is connected to A, so removing it takes A's connection with it.
  'canvas.objects.delete': [{ objectId: A }, { objectId: B }],
  'canvas.objects.arrange': [{}, { objectIds: [A, C] }],
  'canvas.objects.connect': [{ sourceId: A, targetId: C }, { sourceId: C, targetId: A }],
  'canvas.objects.disconnect': [{ connectionId: EDGE }],
  'canvas.room.create': [{ seats: 12 }],
};
const ADDS: readonly string[] = ['canvas.objects.add', 'canvas.room.create'];
const writes = MUTATING_CANVAS_TOOL_KEYS.flatMap((tool) => REACHES_A[tool].map((args) => [tool, args] as const));
const writesToA = writes.filter(([tool]) => !ADDS.includes(tool));

describe('an agent denied edit on an object cannot change it through any tool', () => {
  it('the table covers the whole catalog', () => {
    expect(Object.keys(REACHES_A).sort()).toEqual([...CANVAS_AGENT_TOOL_KEYS].sort());
  });

  it.each(writes)('%s %j is refused when the agent may only read', (tool, args) => {
    const graph = board();
    const before = structuredClone(graph);
    const out = applyAsAssignedAgent(graph, { tool, args, author: { ref: 'a', name: 'a' }, access: access(), removalWaits: false });
    expect(out.kind).toBe('denied');
    expect(graph).toEqual(before);
  });

  it.each(writesToA)('%s %j is refused when everything but that object may be edited', (tool, args) => {
    const out = call(tool, args, { access: access({ default: 'edit', objects: { [A]: 'read' } }) });
    expect(out.kind).toBe('denied');
  });

  it.each(writesToA)('%s %j is refused even as a marked removal or with an approval for something else', (tool, args) => {
    const limits = access({ default: 'edit', objects: { [A]: 'read' } });
    expect(call(tool, args, { access: limits, removalWaits: true }).kind).toBe('denied');
    expect(call(tool, args, { access: limits, approved: { objectIds: [A, B, C], creates: true } }).kind).toBe('denied');
  });

  it.each(writes)('%s %j is applied when the agent may edit everything', (tool, args) => {
    expect(call(tool, args, { access: access({ default: 'edit' }) }).kind).toBe('applied');
  });
});

describe('an object the agent may not read', () => {
  const blind = access({ default: 'none', objects: { [B]: 'edit', [C]: 'edit' } });

  it('is not in a board read, nor are its connections', () => {
    const out = call('canvas.board.read', {}, { access: blind });
    expect(out.kind).toBe('unchanged');
    expect(JSON.stringify(out)).not.toContain(A);
    expect(JSON.stringify(out)).not.toContain('Secret plan');
  });

  it('is not found by title, and the inventory does not list it', () => {
    const out = call('canvas.objects.read', { name: 'Secret plan' }, { access: blind });
    expect(out).toMatchObject({ kind: 'unchanged', result: { found: false } });
    expect(JSON.stringify(out)).not.toContain(A);
  });

  it('regression: a call that names it is answered as one that names an object that does not exist', () => {
    const absent = (args: unknown) => JSON.parse(JSON.stringify(args).replaceAll(A, 'dddddddd-0000-4000-8000-000000000009').replaceAll(EDGE, 'dddddddd-0000-4000-8000-000000000008'));
    for (const [tool, args] of writesToA.filter(([, a]) => JSON.stringify(a).includes(A) || JSON.stringify(a).includes(EDGE))) {
      const out = call(tool, args, { access: blind });
      expect(out).toMatchObject({ kind: 'unchanged', result: { ok: false } });
      const other = JSON.stringify(call(tool, absent(args), { access: blind })).replaceAll('dddddddd-0000-4000-8000-000000000008', EDGE);
      expect(JSON.stringify(out)).toBe(other);
    }
    expect(call('canvas.objects.read', { objectId: A }, { access: blind })).toEqual(call('canvas.objects.read', { objectId: 'nope' }, { access: blind }));
    // In a list it is skipped, as an unknown id is.
    const listed = call('canvas.objects.arrange', { objectIds: [A, B, C] }, { access: blind });
    expect(listed).toMatchObject({ kind: 'applied', changedIds: expect.not.arrayContaining([A]) });
    expect(listed).toEqual(call('canvas.objects.arrange', { objectIds: ['nope', B, C] }, { access: blind }));
  });

  it('regression: an add is decided on the board the agent can see', () => {
    const limits = access({ default: 'edit', objects: { [A]: 'none' } });
    const without = { objects: board().objects.slice(1), connections: [] };
    for (const [tool, args] of writes.filter(([name]) => ADDS.includes(name))) {
      for (const title of ['New', 'Secret plan', 'Budget']) {
        const input: AssignedAgentCall = { tool, args: { ...(args as object), title }, author: { ref: 'agent-1', name: 'Ada' }, access: limits, removalWaits: true };
        const out = applyAsAssignedAgent(board(), input);
        const alone = applyAsAssignedAgent(without, input);
        expect(out.kind).toBe(alone.kind);
        if (out.kind !== 'applied' || alone.kind !== 'applied') { expect(out).toEqual(alone); continue; }
        // The new object is the same one, and the full board keeps everything it had.
        const made = (graph: CanvasBoardGraph) => {
          const object = graph.objects.at(-1)!;
          return { ...object, id: '', content: { ...(object.content as Record<string, unknown>), activatedAt: '' } };
        };
        expect(made(out.graph)).toEqual(made(alone.graph));
        expect(out.graph.objects.slice(0, -1)).toEqual(board().objects);
        expect(out.graph.connections).toEqual(board().connections);
      }
    }
  });

  it('regression: arranging moves what the agent can see and leaves the rest of the board as it was', () => {
    for (const args of [{}, { objectIds: [B, C] }, { arrangement: 'column' }]) {
      const out = call('canvas.objects.arrange', args, { access: blind });
      expect(out).toMatchObject({ kind: 'applied', changedIds: [B, C], result: { arrangedObjects: 2 } });
      if (out.kind !== 'applied') throw new Error(out.kind);
      expect(out.graph.objects.map(({ id }) => id)).toEqual([A, B, C]);
      expect(out.graph.objects[0]).toEqual(board().objects[0]);
      expect(out.graph.connections).toEqual(board().connections);
    }
  });

  it('removing an object that is connected to it is refused, marked or not', () => {
    expect(call('canvas.objects.delete', { objectId: B }, { access: blind }).kind).toBe('denied');
    expect(call('canvas.objects.delete', { objectId: B }, { access: blind, removalWaits: true }).kind).toBe('denied');
    expect(call('canvas.objects.delete', { objectId: B }, { access: blind, approved: { objectIds: [A, B, C], creates: true } }).kind).toBe('denied');
  });

  it('regression: a refusal has one fixed wording for it, and names only objects the agent may read', () => {
    const hidden = call('canvas.objects.delete', { objectId: B }, { access: blind });
    expect(hidden).toEqual({ kind: 'denied', reason: 'This assignment does not allow this change. Nothing changed. Tell the person which change you would make.' });
    const mixed = call('canvas.objects.delete', { objectId: B }, { access: access({ default: 'none', objects: { [B]: 'read', [C]: 'edit' } }) });
    expect(mixed).toEqual({ kind: 'denied', reason: `This assignment does not allow you to edit object ${B}. Nothing changed. Tell the person which change you would make.` });
  });

  it('a board it may not add to stays as it is, though it may edit some objects', () => {
    expect(call('canvas.objects.add', { kind: 'sticky', title: 'New' }, { access: blind }).kind).toBe('denied');
    expect(call('canvas.objects.update', { objectId: C, fields: { status: 'Done' } }, { access: blind })).toMatchObject({ kind: 'applied', changedIds: [C] });
  });
});

describe('asking a person first', () => {
  const asks = access({ default: 'edit', objects: { [A]: 'ask' } });
  const edit = { objectId: A, fields: { status: 'Done' } };

  it.each(writesToA)('%s %j waits when it touches an `ask` object', (tool, args) => {
    expect(call(tool, args, { access: asks })).toEqual({ kind: 'ask', needs: { objectIds: [A], creates: false } });
  });

  it('applies once a person approved exactly what it needs', () => {
    expect(call('canvas.objects.update', edit, { access: asks, approved: { objectIds: [A], creates: false } })).toMatchObject({ kind: 'applied', changedIds: [A] });
  });

  it('asks again when it now needs more than the person was shown', () => {
    expect(call('canvas.objects.update', edit, { access: asks, approved: { objectIds: [B], creates: false } }).kind).toBe('ask');
    expect(call('canvas.objects.add', { kind: 'sticky', title: 'New' }, { access: access({ default: 'ask' }), approved: { objectIds: [A, B, C], creates: false } }))
      .toEqual({ kind: 'ask', needs: { objectIds: [], creates: true } });
  });

  it('an ask-first tool waits whatever the objects allow, and other tools do not', () => {
    const limits = access({ default: 'edit', askFirst: ['canvas.objects.update'] });
    expect(call('canvas.objects.update', edit, { access: limits })).toEqual({ kind: 'ask', needs: { objectIds: [A], creates: false } });
    expect(call('canvas.objects.connect', { sourceId: A, targetId: C }, { access: limits }).kind).toBe('applied');
  });

  it('ask-first never turns a refusal into a question', () => {
    expect(call('canvas.objects.update', edit, { access: access({ askFirst: ['canvas.objects.update'] }) }).kind).toBe('denied');
  });
});

describe('a removal that waits for a person', () => {
  const all = access({ default: 'edit' });

  it('is marked, not applied, and is applied once approved', () => {
    const marked = call('canvas.objects.delete', { objectId: C }, { access: all, removalWaits: true });
    expect(marked).toMatchObject({ kind: 'applied', result: { pending: true } });
    expect(marked.kind === 'applied' && marked.graph.objects.map((object) => object.id)).toEqual([A, B, C]);
    const approved = call('canvas.objects.delete', { objectId: C }, { access: all, removalWaits: true, approved: { objectIds: [C], creates: false } });
    expect(approved.kind === 'applied' && approved.graph.objects.map((object) => object.id)).toEqual([A, B]);
  });
});

it('a call the tool itself turns down changes nothing and says why', () => {
  expect(call('canvas.objects.update', { objectId: 'nope', fields: { status: 'x' } }, { access: access({ default: 'edit' }) }))
    .toMatchObject({ kind: 'unchanged', result: { ok: false, code: 'not_found' } });
});
