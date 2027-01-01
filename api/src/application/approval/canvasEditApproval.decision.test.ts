/** Raising and deciding a canvas-edit approval: only the server raises one, no rule answers it, and approving it applies it or changes nothing. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CANVAS_EDIT_ACTION, type CanvasEditRequest } from '../../domain/approval/canvasEditApproval';

const apply = vi.hoisted(() => vi.fn());
vi.mock('../canvas/agents/applyApprovedCanvasEdit', () => ({ applyApprovedCanvasEdit: apply }));
vi.mock('./approvalNotifier', () => ({ notifyApprovalRequested: vi.fn(async () => undefined), notifyRequesterOfOwnApproval: vi.fn(async () => undefined) }));
const segment = vi.hoisted(() => ({ resolveSegment: vi.fn(async () => 'seg-1') }));
vi.mock('../../infrastructure/auth/segmentResolver', async (original) => ({ ...(await original<Record<string, unknown>>()), ...segment }));

import { APPROVALS_TOOLS } from '../llm/builtin/approvalsTools';
import { approvalDecisionHandlerFor } from './approvalDecisionHandlers';
import { requestApproval } from './requestApproval';

const request: CanvasEditRequest = {
  sessionId: 's1', agentRef: 'agent-1', agentName: 'Ada', tool: 'canvas.objects.update', args: { objectId: 'o1' }, objectIds: ['o1'], creates: false, callKey: 'k', runId: null,
};
const ask = { tenantId: 7, agentHostId: null, callerUserId: 'u1', actionType: CANVAS_EDIT_ACTION, description: 'asks', metadata: request };

describe('raising one', () => {
  const inserted: Array<Record<string, unknown>> = [];
  /** A workspace whose rule approves everything. */
  const db = {
    select: () => ({ from: () => ({ where: async () => [{ actionType: null, maxEstimatedCost: null, maxFilesChanged: null }] }) }),
    insert: () => ({ values: async (values: Record<string, unknown>) => { inserted.push(values); } }),
  } as never;
  beforeEach(() => { inserted.length = 0; });

  it('regression: a client cannot raise one, as a person or as a host', async () => {
    expect(await requestApproval(db, {} as never, ask)).toMatchObject({ ok: false, httpStatus: 400 });
    expect(await requestApproval(db, {} as never, { ...ask, agentHostId: 42, callerUserId: null })).toMatchObject({ ok: false, httpStatus: 400 });
    expect(inserted).toEqual([]);
  });

  it('a rule that approves everything does not answer one', async () => {
    expect(await requestApproval(db, {} as never, { ...ask, raisedByServer: true })).toMatchObject({ ok: true, status: 'pending' });
    expect(inserted).toMatchObject([{ status: 'pending', actionType: CANVAS_EDIT_ACTION, reviewedBy: null }]);
  });
});

describe('deciding one', () => {
  const sets: Array<Record<string, unknown>> = [];
  const db = { update: () => ({ set: (values: Record<string, unknown>) => { sets.push(values); return { where: async () => undefined }; } }) };
  const decide = (status: 'approved' | 'rejected', metadata: string | null = JSON.stringify(request)) =>
    approvalDecisionHandlerFor(CANVAS_EDIT_ACTION)!({
      db, env: {}, tenantId: 7, segmentId: null, userId: 'boss', status, approval: { id: 'ap-1', actionType: CANVAS_EDIT_ACTION, metadata },
      runtimeService: {}, waitUntil: () => undefined,
    } as never);
  beforeEach(() => { sets.length = 0; apply.mockReset().mockResolvedValue({ ok: true }); });

  it('applies exactly the stored call, as the approver', async () => {
    expect(await decide('approved')).toBeUndefined();
    expect(apply).toHaveBeenCalledWith(db, {}, { tenantId: 7, approverId: 'boss', request });
    expect(sets).toEqual([]);
  });

  it('applies nothing when it is rejected', async () => {
    await decide('rejected');
    expect(apply).not.toHaveBeenCalled();
  });

  it('puts it back, with the reason, when the change could not be applied', async () => {
    apply.mockResolvedValue({ ok: false, error: 'The object is gone' });
    expect(await decide('approved')).toEqual({ abort: { httpStatus: 409, error: 'The object is gone' } });
    expect(sets).toMatchObject([{ status: 'pending', reviewNote: 'The object is gone' }]);
  });

  it('regression: an apply that throws puts it back and keeps the error for the caller', async () => {
    const full = Object.assign(new Error('Storage is full'), { status: 402 });
    apply.mockRejectedValue(full);
    await expect(decide('approved')).rejects.toBe(full);
    expect(sets).toMatchObject([{ status: 'pending', reviewNote: 'Storage is full' }]);
  });

  it('regression: a diagnostic is not shown as the reason', async () => {
    apply.mockRejectedValue(new Error('relation "x" does not exist'));
    await expect(decide('approved')).rejects.toThrow(/relation/);
    expect(sets).toMatchObject([{ status: 'pending', reviewNote: expect.stringMatching(/Try again/) }]);
  });

  it('never applies a request it cannot read whole', async () => {
    expect(await decide('approved', '{"tool":"canvas.objects.delete"}')).toMatchObject({ abort: { httpStatus: 409 } });
    expect(apply).not.toHaveBeenCalled();
  });
});

describe('the approvals tools a model can call', () => {
  const tool = (name: string) => APPROVALS_TOOLS.find((entry) => entry.tool === name)!;
  const stored = { id: 'ap-1', actionType: CANVAS_EDIT_ACTION, metadata: JSON.stringify({ ...request, args: { title: 'Salaries' } }), requestedBy: 'u1' };
  const update = vi.fn();
  const ctx = { db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => [stored] }) }) }), update }, tenantId: 7, userId: 'u1', env: {} } as never;

  it('regression: cannot decide a canvas edit', async () => {
    await expect(tool('approvals.decide').run(ctx, { id: 'ap-1', status: 'approved' })).rejects.toThrow(/by a person/);
    expect(update).not.toHaveBeenCalled();
  });

  it('read one without the content of the change', async () => {
    expect(JSON.stringify(await tool('approvals.get').run(ctx, { id: 'ap-1' }))).not.toContain('Salaries');
  });
});
