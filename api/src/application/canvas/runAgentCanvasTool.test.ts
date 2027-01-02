import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkforceOrg } from '@builderforce/agent-workforce/org';
import type { BoardGraph, RewriteBoardGraphInput } from './rewriteBoardGraph';

const rewrite = vi.hoisted(() => vi.fn());
vi.mock('./rewriteBoardGraph', () => ({ rewriteBoardGraph: rewrite }));
vi.mock('../schedule/workforceRunSpec', () => ({ appProjectIdOfSession: vi.fn() }));
vi.mock('../creation/sessionAccess', () => ({ requireSessionRole: vi.fn() }));

import { removalNeedsPerson, runAgentCanvasTool, type AgentCanvasToolDeps } from './runAgentCanvasTool';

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

function org(overrides: Partial<WorkforceOrg> & { tools?: string[] } = {}): WorkforceOrg {
  const { tools = ['canvas.board.read', 'canvas.objects.add', 'canvas.objects.delete'], ...rest } = overrides;
  return {
    name: 'Workforce', autonomy: 'autonomous', departments: [], approvals: [], objectives: [], budget: {}, sources: [], packs: [], preview: 'auto',
    agents: [{ id: 'content', role: 'writer', tools, triggers: [], lead: false, executive: false }],
    ...rest,
  };
}

/** Board role `role` held by the caller (or none), and the manifest `declared`. */
function deps(role: 'viewer' | 'editor' | null, declared: WorkforceOrg | null = org()): AgentCanvasToolDeps {
  const rank = { viewer: 0, editor: 1 };
  return {
    hasBoardRole: async (_user, minimum) => role !== null && rank[role] >= rank[minimum as 'viewer' | 'editor'],
    loadOrg: async () => declared,
  };
}

const base = { tenantId: 7, sessionId: 's1', userId: 'u1' };
const add = { tool: 'canvas_objects_add', args: { kind: 'sticky', title: 'Launch' } };

describe('runAgentCanvasTool', () => {
  // A block body: an arrow that RETURNS the mock would hand it to vitest as the teardown, which then calls it with no args.
  beforeEach(() => { rewrite.mockReset(); });

  it('regression: an agent canvas tool reaches the board through the API when no tab holds the canvas', async () => {
    useGraph(emptyGraph);
    const out = await runAgentCanvasTool(db, env, { ...base, ...add, agent: { id: 'content' } }, deps('editor'));
    expect(out).toMatchObject({ status: 'ok', written: true, revision: 5, result: { ok: true, object: { kind: 'sticky', title: 'Launch' } } });
    const input = rewrite.mock.calls[0]![2] as RewriteBoardGraphInput<unknown>;
    expect(input).toMatchObject({ tenantId: 7, sessionId: 's1', eventType: 'canvas.agent_tool', actor: { type: 'agent', ref: 'manifest:content', userId: null } });
  });

  it('regression: a client-asserted canvas grant is ignored; the stored manifest decides', async () => {
    useGraph(emptyGraph);
    // The client claims the grant in every shape it can; the manifest grants this agent only a read.
    const claimed = { ...base, ...add, agent: { id: 'research', tools: ['canvas.objects.add'], grantsAccepted: true } } as never;
    const readOnly = org({ tools: ['canvas.board.read'] });
    readOnly.agents[0]!.id = 'research';
    expect(await runAgentCanvasTool(db, env, claimed, deps('editor', readOnly))).toMatchObject({ status: 'refused', code: 'not_granted' });
    // An agent the manifest does not declare holds nothing, however it is named; a missing manifest likewise.
    expect(await runAgentCanvasTool(db, env, { ...base, ...add, agent: { id: 'ghost' } }, deps('editor'))).toMatchObject({ status: 'refused', code: 'not_granted' });
    expect(await runAgentCanvasTool(db, env, { ...base, ...add, agent: { id: 'content' } }, deps('editor', null))).toMatchObject({ status: 'refused', code: 'not_granted' });
    expect(rewrite).not.toHaveBeenCalled();
  });

  it('regression: the MCP canvas tool refuses a tenant member without editor role on the board', async () => {
    useGraph(emptyGraph);
    expect(await runAgentCanvasTool(db, env, { ...base, ...add }, deps('viewer'))).toMatchObject({ status: 'refused', code: 'not_found' });
    expect(await runAgentCanvasTool(db, env, { ...base, ...add }, deps(null))).toMatchObject({ status: 'refused', code: 'not_found' });
    expect(await runAgentCanvasTool(db, env, { ...base, ...add, userId: null }, deps('editor'))).toMatchObject({ status: 'refused', code: 'not_found' });
    expect(rewrite).not.toHaveBeenCalled();
    // A viewer may read; an editor may write.
    expect(await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.board.read', args: {} }, deps('viewer'))).toMatchObject({ status: 'ok', written: false });
    expect(await runAgentCanvasTool(db, env, { ...base, ...add }, deps('editor'))).toMatchObject({ status: 'ok', written: true });
  });

  it('regression: a removal that needs a person is recorded as pending when the manifest is not autonomous', async () => {
    const graph: BoardGraph = { objects: [{ id: 'o1', kind: 'note', content: { title: 'Keep' } }], connections: [] };
    useGraph(graph);
    const supervised = await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.objects.delete', args: { objectId: 'o1' }, agent: { id: 'content' } }, deps('editor', org({ autonomy: 'supervised' })));
    expect(supervised).toMatchObject({ status: 'ok', result: { pending: true, objectId: 'o1' } });
    await expect(rewrite.mock.results[0]!.value as Promise<{ graph: BoardGraph }>).resolves.toMatchObject({ graph: { objects: [{ id: 'o1', content: { pendingRemoval: { by: 'manifest:content' } } }] } });

    rewrite.mockClear();
    useGraph(graph);
    const autonomous = await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.objects.delete', args: { objectId: 'o1' }, agent: { id: 'content' } }, deps('editor', org({ autonomy: 'autonomous' })));
    expect(autonomous).toMatchObject({ status: 'ok', result: { ok: true, objectId: 'o1' } });
    expect(autonomous.status === 'ok' && autonomous.result.pending).toBeUndefined();
  });

  it('regression: an agent that deletes the object a System\'s name is on leaves the name with the System, past one somebody holds', async () => {
    const graph: BoardGraph = {
      objects: ['a', 'b', 'c'].map((id) => ({ id, kind: 'note', content: { title: id, ...(id === 'a' && { systemName: 'Orders' }) } })),
      connections: [{ id: 'e1', sourceObjectId: 'a', targetObjectId: 'b' }, { id: 'e2', sourceObjectId: 'b', targetObjectId: 'c' }],
    };
    rewrite.mockImplementation(async (_db: unknown, _env: unknown, input: RewriteBoardGraphInput<unknown>) => {
      const decision = input.edit(graph, new Set(['b']));
      return { status: 'written', revision: 5, result: 'unchanged' in decision ? decision.unchanged : decision.result, graph: 'graph' in decision ? decision.graph : null };
    });
    await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.objects.delete', args: { objectId: 'a' }, agent: { id: 'content' } }, deps('editor'));
    const written = await (rewrite.mock.results[0]!.value as Promise<{ graph: BoardGraph }>);
    expect(written.graph.objects.map(({ id, content }) => [id, (content as { systemName?: string }).systemName])).toEqual([['b', undefined], ['c', 'Orders']]);
  });

  it('refuses a pending grant-less name, reports a missing board and a lost revision race', async () => {
    expect(await runAgentCanvasTool(db, env, { ...base, tool: 'fs.write', args: {} }, deps('editor'))).toMatchObject({ status: 'refused', code: 'not_canvas_tool' });
    rewrite.mockResolvedValueOnce({ status: 'missing' });
    expect(await runAgentCanvasTool(db, env, { ...base, tool: 'canvas.board.read', args: {} }, deps('viewer'))).toMatchObject({ status: 'refused', code: 'not_found' });
    rewrite.mockResolvedValueOnce({ status: 'conflict', revision: 4, result: {} });
    expect(await runAgentCanvasTool(db, env, { ...base, ...add }, deps('editor'))).toMatchObject({ status: 'refused', code: 'conflict' });
  });
});

describe('removalNeedsPerson', () => {
  it('waits unless the workforce is autonomous and does not list the tool under approvals', () => {
    expect(removalNeedsPerson({ autonomy: 'advisory', approvals: [] })).toBe(true);
    expect(removalNeedsPerson({ autonomy: 'supervised', approvals: [] })).toBe(true);
    expect(removalNeedsPerson({ autonomy: 'autonomous', approvals: [] })).toBe(false);
    expect(removalNeedsPerson({ autonomy: 'autonomous', approvals: ['canvas.objects.delete'] })).toBe(true);
  });
});
