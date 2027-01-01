/** An approved change that landed is applied, whether or not its run could record it. */
import { expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ countSteps: vi.fn(async () => 0), addSteps: vi.fn(async () => { throw new Error('the database went away'); }) }));
vi.mock('../../../infrastructure/repositories/SessionAgentRunRepository', () => ({ createSessionAgentRunStore: () => store }));
vi.mock('../runAgentCanvasTool', () => ({ runAgentCanvasTool: async () => ({ status: 'ok', revision: 5, written: true, result: { ok: true }, changedIds: ['o1'] }) }));
vi.mock('./sessionAgentAssignments', () => ({ findSessionAgents: async () => [{ agentRef: 'agent-1' }] }));

import { applyApprovedCanvasEdit } from './applyApprovedCanvasEdit';

it('regression: a run record that fails does not undo the approval of an edit that landed', async () => {
  const request = { sessionId: 's1', agentRef: 'agent-1', agentName: 'Ada', tool: 'canvas.objects.update', args: { objectId: 'o1' }, objectIds: ['o1'], creates: false, callKey: 'k', runId: 9 };
  expect(await applyApprovedCanvasEdit({} as never, {} as never, { tenantId: 7, approverId: 'boss', request })).toEqual({ ok: true });
  expect(store.addSteps).toHaveBeenCalledOnce();
});
