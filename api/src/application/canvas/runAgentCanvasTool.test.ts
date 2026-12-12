import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardGraph, RewriteBoardGraphInput } from './rewriteBoardGraph';

const rewrite = vi.hoisted(() => vi.fn());
vi.mock('./rewriteBoardGraph', () => ({ rewriteBoardGraph: rewrite }));

import { agentCanvasToolMutates, runAgentCanvasTool } from './runAgentCanvasTool';

const db = {} as never;
const env = {} as never;
const emptyGraph: BoardGraph = { objects: [], connections: [] };

/** A rewrite that runs the caller's decision over `graph` and reports what it chose, like the real one. */
function useGraph(graph: BoardGraph, revision = 4) {
  rewrite.mockImplementation(async (_db: unknown, _env: unknown, input: RewriteBoardGraphInput<unknown>) => {
    const decision = input.edit(graph);
    return 'unchanged' in decision
      ? { status: 'unchanged', revision, result: decision.unchanged }
      : { status: 'written', revision: revision + 1, result: decision.result, graph: decision.graph, input };
  });
}

const base = { tenantId: 7, sessionId: 's1', userId: 'u1' };
const agent = { id: 'content', tools: ['canvas.board.read', 'canvas.objects.add'] };

describe('runAgentCanvasTool', () => {
  beforeEach(() => rewrite.mockReset());

  it('regression: an agent canvas tool reaches the board through the API when no tab holds the canvas', async () => {
    useGraph(emptyGraph);
    const out = await runAgentCanvasTool(db, env, { ...base, tool: 'canvas_objects_add', args: { kind: 'note', title: 'Launch' }, agent });
    expect(out).toMatchObject({ status: 'ok', written: true, revision: 5, result: { ok: true, object: { kind: 'note', title: 'Launch' } } });
    const input = rewrite.mock.calls[0]![2] as RewriteBoardGraphInput<unknown>;
    expect(input).toMatchObject({ tenantId: 7, sessionId: 's1', eventType: 'canvas.agent_tool', actor: { type: 'agent', ref: 'manifest:content', userId: null } });
  });

  it('refuses an ungranted tool and a pending grant review as data, never touching the board', async () => {
    expect(await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.objects.delete', args: { objectId: 'x' }, agent })).toMatchObject({ status: 'refused', code: 'not_granted' });
    expect(await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.objects.add', args: { kind: 'note', title: 'x' }, agent, grantsAccepted: false })).toMatchObject({ status: 'refused', code: 'grants_pending' });
    expect(rewrite).not.toHaveBeenCalled();
  });

  it('a read writes nothing and a person/MCP client call is not grant-gated', async () => {
    useGraph({ objects: [{ id: 'a', kind: 'note', content: { title: 'A' } }], connections: [] });
    const out = await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.board.read', args: {} });
    expect(out).toMatchObject({ status: 'ok', written: false, revision: 4, result: { objects: [{ id: 'a' }] } });
  });

  it('reports a missing board and a lost revision race as refusals', async () => {
    rewrite.mockResolvedValueOnce({ status: 'missing' });
    expect(await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.board.read', args: {} })).toMatchObject({ status: 'refused', code: 'not_found' });
    rewrite.mockResolvedValueOnce({ status: 'conflict', revision: 4, result: {} });
    expect(await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.objects.add', args: { kind: 'note', title: 'x' } })).toMatchObject({ status: 'refused', code: 'conflict' });
  });

  it('rejects a name that is not a canvas tool; agentCanvasToolMutates tells writes from reads', async () => {
    expect(await runAgentCanvasTool(db, env, { ...base, tool: 'fs.write', args: {} })).toMatchObject({ status: 'refused', code: 'not_canvas_tool' });
    expect(agentCanvasToolMutates('canvas_objects_add')).toBe(true);
    expect(agentCanvasToolMutates('canvas.board.read')).toBe(false);
    expect(agentCanvasToolMutates('nope')).toBe(false);
  });
});
