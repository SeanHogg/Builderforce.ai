/** `runAgentCanvasTool` for an agent that has (or should have) an assignment in the session. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkforceOrg } from '@builderforce/agent-workforce/org';
import type { AgentAssignment } from '../agent/agentAssignmentModel';
import type { BoardGraph, RewriteBoardGraphInput } from './rewriteBoardGraph';
import type { SessionAgentAccess } from './agents/sessionAgentAccess';

const rewrite = vi.hoisted(() => vi.fn());
vi.mock('./rewriteBoardGraph', () => ({ rewriteBoardGraph: rewrite }));

import { runAgentCanvasTool, type AgentCanvasToolDeps, type RunAgentCanvasToolInput } from './runAgentCanvasTool';

const CARD = 'aaaaaaaa-0000-4000-8000-000000000001';
const graph: BoardGraph = { objects: [{ id: CARD, kind: 'sticky', content: { title: 'Budget' } }], connections: [] };
const edits: SessionAgentAccess = { objects: {}, default: 'edit', askFirst: [], acceptance: [] };

const assigned = (agentRef: string, access: unknown, over: Partial<AgentAssignment> = {}): AgentAssignment => ({
  id: 'as-1', agentHandle: 1, agentKind: 'workforce', agentRef, scope: 'canvas', scopeId: 's1', projectId: null, executionScope: 'project',
  role: 'default', name: 'Ada', governance: null, session: { taskTemplate: 'Do it', model: null, access }, addedBy: 'olive',
  createdAt: '2026-12-31T00:00:00.000Z', updatedAt: '2026-12-31T00:00:00.000Z', ...over,
});

const org = (tools: string[]): WorkforceOrg => ({
  name: 'Workforce', autonomy: 'autonomous', departments: [], approvals: [], objectives: [], budget: {}, sources: [], packs: [], preview: 'auto',
  agents: [{ id: 'writer', role: 'writer', tools, triggers: [], lead: false, executive: false }],
});

const requestEdit = vi.fn(async () => ({ approvalId: 'ap-1' }) as { approvalId: string } | { error: string });
const hasBoardRole = vi.fn(async (_userId: string, _minimum: string) => true);
function deps(rows: AgentAssignment[], declared: WorkforceOrg | null = null): AgentCanvasToolDeps {
  return {
    hasBoardRole,
    loadOrg: async () => declared,
    findAssignments: async (refs) => rows.filter((row) => refs.includes(row.agentRef)),
    requestEdit,
  };
}

const update = { tool: 'canvas.objects.update', args: { objectId: CARD, fields: { status: 'Done' } } };
const call = (input: Partial<RunAgentCanvasToolInput>, d: AgentCanvasToolDeps) =>
  runAgentCanvasTool({} as never, {} as never, { tenantId: 7, sessionId: 's1', userId: 'u1', ...update, ...input }, d);

beforeEach(() => {
  requestEdit.mockClear();
  hasBoardRole.mockReset().mockResolvedValue(true);
  rewrite.mockReset().mockImplementation(async (_db: unknown, _env: unknown, input: RewriteBoardGraphInput<unknown>) => {
    const decision = input.edit(graph);
    return 'unchanged' in decision
      ? { status: 'unchanged', revision: 4, result: decision.unchanged }
      : { status: 'written', revision: 5, result: decision.result };
  });
});

describe('who needs an assignment', () => {
  it('regression: a built-in executive cannot act in a session it is not assigned to, by either door', async () => {
    for (const caller of [{ agent: { id: 'seat:finance' } }, { actingAgentRef: 'seat:finance' }]) {
      expect(await call(caller, deps([]))).toMatchObject({ status: 'refused', code: 'not_assigned' });
      expect(await call({ ...caller, tool: 'canvas.board.read', args: {} }, deps([]))).toMatchObject({ status: 'refused', code: 'not_assigned' });
    }
    expect(rewrite).not.toHaveBeenCalled();
  });

  it('an assigned executive acts as itself', async () => {
    const out = await call({ agent: { id: 'seat:finance', runId: 9 } }, deps([assigned('seat:finance', edits, { agentKind: 'builtin' })]));
    expect(out).toMatchObject({ status: 'ok', written: true, changedIds: [CARD] });
    expect(rewrite.mock.calls[0]![2]).toMatchObject({ actor: { type: 'agent', ref: 'seat:finance', userId: null } });
  });

  it('regression: an assigned agent the app does not declare is refused outside a run, and the server-known door stays open', async () => {
    for (const ref of ['seat:finance', 'agent-1']) {
      const d = deps([assigned(ref, edits)]);
      expect(await call({ agent: { id: ref } }, d)).toMatchObject({ status: 'refused', code: 'run_not_active' });
      expect(await call({ agent: { id: ref }, tool: 'canvas.board.read', args: {} }, d)).toMatchObject({ status: 'refused', code: 'run_not_active' });
      expect(rewrite).not.toHaveBeenCalled();
      expect(await call({ actingAgentRef: ref }, d)).toMatchObject({ status: 'ok', written: true });
      rewrite.mockClear();
    }
    const declared = deps([assigned('manifest:writer', edits, { agentKind: 'manifest' })], org(['canvas.objects.update']));
    expect(await call({ agent: { id: 'writer' } }, declared)).toMatchObject({ status: 'ok' });
  });

  it('a call made inside a run needs one, whichever agent it names', async () => {
    expect(await call({ agent: { id: 'writer', runId: 9 } }, deps([], org(['canvas.objects.update'])))).toMatchObject({ status: 'refused', code: 'not_assigned' });
  });

  it('with no assignment a manifest agent and a person\'s assistant act as before', async () => {
    expect(await call({ agent: { id: 'writer' } }, deps([], org(['canvas.objects.update'])))).toMatchObject({ status: 'ok', written: true });
    expect(await call({ actingAgentRef: 'agent-9' }, deps([]))).toMatchObject({ status: 'ok', written: true });
    expect(rewrite.mock.calls[1]![2]).toMatchObject({ actor: { type: 'user', ref: 'u1', userId: 'u1' } });
  });
});

describe('what an assignment allows', () => {
  const readOnly = { ...edits, default: 'read' as const };

  it('the saved access applies through the HTTP route\'s caller and through a server-known agent alike', async () => {
    for (const caller of [{ agent: { id: 'agent-1', runId: 9 } }, { actingAgentRef: 'agent-1' }]) {
      expect(await call(caller, deps([assigned('agent-1', readOnly)]))).toMatchObject({ status: 'refused', code: 'access_denied' });
      expect(await call({ ...caller, tool: 'canvas.board.read', args: {} }, deps([assigned('agent-1', readOnly)]))).toMatchObject({ status: 'ok', written: false });
    }
  });

  it('regression: an assignment narrows a manifest agent, in either spelling of its id', async () => {
    const row = assigned('manifest:writer', readOnly, { agentKind: 'manifest' });
    for (const id of ['writer', 'manifest:writer']) {
      expect(await call({ agent: { id } }, deps([row], org(['canvas.objects.update'])))).toMatchObject({ status: 'refused', code: 'access_denied' });
    }
  });

  it('and does not widen its manifest grant', async () => {
    const row = assigned('manifest:writer', edits, { agentKind: 'manifest' });
    expect(await call({ agent: { id: 'writer' } }, deps([row], org(['canvas.board.read'])))).toMatchObject({ status: 'refused', code: 'not_granted' });
    expect(await call({ agent: { id: 'writer' } }, deps([row], null))).toMatchObject({ status: 'refused', code: 'not_granted' });
  });

  it.each([null, 'edit', {}, { ...edits, default: 'everything' }, { ...edits, extra: 1 }])('fails closed on a stored access it cannot read: %j', async (access) => {
    for (const request of [update, { tool: 'canvas.board.read', args: {} }]) {
      expect(await call({ agent: { id: 'agent-1' }, ...request }, deps([assigned('agent-1', access)]))).toMatchObject({ status: 'refused', code: 'access_denied' });
    }
    expect(rewrite).not.toHaveBeenCalled();
  });

  it('refuses an id two assignments answer to', async () => {
    const rows = [assigned('manifest:writer', edits), assigned('writer', readOnly)];
    expect(await call({ agent: { id: 'writer' } }, deps(rows, org(['canvas.objects.update'])))).toMatchObject({ status: 'refused', code: 'access_denied' });
    expect(rewrite).not.toHaveBeenCalled();
  });

  it('a removal by an agent no manifest declares waits for a person', async () => {
    expect(await call({ agent: { id: 'agent-1', runId: 9 }, tool: 'canvas.objects.delete', args: { objectId: CARD } }, deps([assigned('agent-1', edits)])))
      .toMatchObject({ status: 'ok', result: { pending: true } });
  });
});

describe('asking first', () => {
  const asks = { ...edits, objects: { [CARD]: 'ask' as const } };

  it('raises the approval and changes nothing', async () => {
    const out = await call({ agent: { id: 'agent-1', runId: 9 } }, deps([assigned('agent-1', asks)]));
    expect(out).toMatchObject({ status: 'refused', code: 'awaiting_approval', approvalId: 'ap-1' });
    expect(requestEdit).toHaveBeenCalledWith({
      tenantId: 7, sessionId: 's1', personId: 'u1', agentRef: 'agent-1', agentName: 'Ada', tool: update.tool, args: update.args,
      needs: { objectIds: [CARD], creates: false }, runId: 9,
    });
  });

  it('refuses, and says so, when the approval could not be raised', async () => {
    requestEdit.mockResolvedValueOnce({ error: 'no' });
    expect(await call({ agent: { id: 'agent-1', runId: 9 } }, deps([assigned('agent-1', asks)]))).toMatchObject({ status: 'refused', code: 'access_denied' });
  });

  it('applies the approved call', async () => {
    expect(await call({ agent: { id: 'agent-1' }, approved: { objectIds: [CARD], creates: false } }, deps([assigned('agent-1', asks)])))
      .toMatchObject({ status: 'ok', written: true });
    expect(requestEdit).not.toHaveBeenCalled();
  });
});

it('regression: a room that kept its stored design is said to the agent and is not among the changed objects', async () => {
  const refused = [{ objectId: CARD, code: 'canvas_room_needs_newer_client', error: 'The room design was kept.' }];
  rewrite.mockImplementation(async (_db: unknown, _env: unknown, input: RewriteBoardGraphInput<unknown>) => {
    const decision = input.edit(graph);
    return { status: 'written', revision: 5, refused, result: (decision as { result: unknown }).result };
  });
  expect(await call({ actingAgentRef: 'agent-1' }, deps([assigned('agent-1', edits)]))).toMatchObject({ status: 'ok', result: { rejected: refused }, changedIds: [] });
});

it('regression: an approved call is saved whole or not at all, and a kept room refuses it', async () => {
  const d = deps([assigned('agent-1', edits)]);
  await call({ actingAgentRef: 'agent-1' }, d);
  expect(rewrite.mock.calls[0]![2]).toMatchObject({ allOrNothing: false });
  rewrite.mockImplementation(async (_db: unknown, _env: unknown, input: RewriteBoardGraphInput<unknown>) =>
    ({ status: 'refused', revision: 4, refused: [], result: (input.edit(graph) as { result: unknown }).result }));
  expect(await call({ actingAgentRef: 'agent-1', approved: { objectIds: [CARD], creates: false } }, d))
    .toMatchObject({ status: 'refused', code: 'room_kept', reason: expect.stringMatching(/Nothing was saved\. Reject the request/) });
  expect(rewrite.mock.calls[1]![2]).toMatchObject({ allOrNothing: true });
});

describe('a cloud run, which no person is behind', () => {
  it('works under the board role of whoever saved its assignment', async () => {
    expect(await call({ userId: null, actingAgentRef: 'agent-1' }, deps([assigned('agent-1', edits)]))).toMatchObject({ status: 'ok' });
    expect(hasBoardRole).toHaveBeenCalledWith('olive', 'editor');
  });

  it('loses the board when that person does, and has none without an assignment', async () => {
    hasBoardRole.mockResolvedValue(false);
    expect(await call({ userId: 'agent-1', actingAgentRef: 'agent-1' }, deps([assigned('agent-1', edits)]))).toMatchObject({ status: 'refused', code: 'not_found' });
    hasBoardRole.mockClear();
    expect(await call({ userId: null, actingAgentRef: 'agent-1' }, deps([]))).toMatchObject({ status: 'refused', code: 'not_found' });
    expect(hasBoardRole).not.toHaveBeenCalled();
  });
});
