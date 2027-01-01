import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasEditRequest } from '../../../domain/approval/canvasEditApproval';

const { runTool, findAgents, record } = vi.hoisted(() => ({ runTool: vi.fn(), findAgents: vi.fn(), record: vi.fn() }));
vi.mock('../runAgentCanvasTool', () => ({ runAgentCanvasTool: runTool }));
vi.mock('./sessionAgentAssignments', () => ({ findSessionAgents: findAgents }));
vi.mock('./runs/canvasToolInRun', () => ({ recordCanvasStep: record }));

import { applyApprovedCanvasEdit } from './applyApprovedCanvasEdit';

const request: CanvasEditRequest = {
  sessionId: 's1', agentRef: 'agent-1', agentName: 'Ada', tool: 'canvas.objects.update', args: { objectId: 'o1' }, objectIds: ['o1'], creates: false, callKey: 'k', runId: 9,
};
const approve = (over: Partial<CanvasEditRequest> = {}) =>
  applyApprovedCanvasEdit({} as never, {} as never, { tenantId: 7, approverId: 'boss', request: { ...request, ...over } });
const ok = { status: 'ok', revision: 5, written: true, result: { ok: true }, changedIds: ['o1'] };

beforeEach(() => {
  record.mockReset();
  findAgents.mockReset().mockResolvedValue([{ agentRef: 'agent-1' }]);
  runTool.mockReset().mockResolvedValue(ok);
});

describe('applyApprovedCanvasEdit', () => {
  it('runs the stored call under the approver\'s board role, for what the person was shown, and records it in the run', async () => {
    expect(await approve()).toEqual({ ok: true });
    expect(runTool.mock.calls[0]![2]).toEqual({
      tenantId: 7, sessionId: 's1', userId: 'boss', tool: request.tool, args: request.args, agent: { id: 'agent-1', name: 'Ada', runId: 9 },
      approved: { objectIds: ['o1'], creates: false },
    });
    expect(record).toHaveBeenCalledWith({}, 7, 9, expect.objectContaining({ tool: request.tool }), ok);
  });

  it('records nothing for a change asked outside a run', async () => {
    await approve({ runId: null });
    expect(record).not.toHaveBeenCalled();
  });

  it('regression: an approved change that would take structure from a room is not applied, and the approver is told to reject it', async () => {
    const reason = 'Nothing was saved. Reject the request.';
    runTool.mockResolvedValue({ status: 'refused', code: 'room_kept', reason });
    expect(await approve()).toEqual({ ok: false, error: reason });
  });

  it('applies nothing once the agent is no longer assigned', async () => {
    findAgents.mockResolvedValue([]);
    expect(await approve()).toMatchObject({ ok: false });
    expect(runTool).not.toHaveBeenCalled();
  });

  it.each([
    ['the approver is not an editor of the board', { status: 'refused', code: 'not_found', reason: 'x' }, /editor of this session/],
    ['the change now needs more', { status: 'refused', code: 'awaiting_approval', reason: 'x' }, /new request/],
    ['access was taken away since', { status: 'refused', code: 'access_denied', reason: 'May not edit' }, /May not edit/],
    ['the tool turned it down', { status: 'ok', revision: 4, written: false, result: { ok: false, error: 'Object not found' } }, /Object not found/],
  ])('says why when %s', async (_why, outcome, error) => {
    runTool.mockResolvedValue(outcome);
    expect(await approve()).toEqual({ ok: false, error: expect.stringMatching(error) });
  });
});
