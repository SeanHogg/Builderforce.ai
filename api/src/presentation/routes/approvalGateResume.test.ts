/**
 * AE-19 — an approval gate holds a run; an AUTHORIZED manager's approval through the
 * existing PATCH /api/approvals/:id resumes it, and the decision lands on the ticket
 * ledger. The decider's identity and role come from the authenticated session only:
 * a body that claims `role`, `userId` or `isManager` changes nothing.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let callerRole = 'developer';
const SESSION_USER = 'user-session';

vi.mock('../middleware/authMiddleware', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../middleware/authMiddleware')>();
  return {
    ...actual,
    authMiddleware: async (c: any, next: any) => {
      c.set('userId', SESSION_USER);
      c.set('tenantId', 7);
      c.set('role', callerRole);
      await next();
    },
  };
});

const { dispatchCloudRunForTask, recordCloudToolEvent } = vi.hoisted(() => ({
  dispatchCloudRunForTask: vi.fn(async (..._args: unknown[]) => ({ executionId: 555 })),
  recordCloudToolEvent: vi.fn(async (..._args: unknown[]) => undefined),
}));
vi.mock('../../application/runtime/dispatchCloudRun', () => ({ dispatchCloudRunForTask }));
vi.mock('../../application/runtime/cloudToolEvents', () => ({ recordCloudToolEvent }));

import { createApprovalRoutes } from './approvalRoutes';
import { errorHandler } from '../middleware/errorHandler';

/** The row the lane trigger's gate leaves behind: a held `task.execution` run with its replay. */
const HELD_RUN = {
  id: 'appr-9', tenantId: 7, kind: 'approval', status: 'pending', actionType: 'task.execution',
  description: 'Approve execution of task #42', executionId: null, agentHostId: null,
  requestedBy: 'system:lane-auto',
  metadata: JSON.stringify({ taskId: 42, priority: 'high', payload: JSON.stringify({ cloudAgentRef: 'kevin' }), agentHostId: null }),
};

function approvalApp() {
  const db = {
    select: () => ({
      from: () => ({
        where: () => Promise.resolve([HELD_RUN]),
        innerJoin: () => ({ where: () => Promise.resolve([]) }),
      }),
    }),
    update: () => ({ set: () => ({ where: () => ({ returning: () => Promise.resolve([{ id: HELD_RUN.id }]) }) }) }),
    insert: () => ({ values: () => Promise.resolve(undefined) }),
  };
  const app = createApprovalRoutes(db as never, {} as never);
  app.onError(errorHandler as never);
  return app;
}

const patch = (body: unknown) => approvalApp().request(
  `/${HELD_RUN.id}`,
  { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  {},
  { waitUntil: () => {}, passThroughOnException: () => {} } as never,
);

const FORGED = { status: 'approved', role: 'owner', userId: 'boss', isManager: true, actor: { role: 'owner', isManager: true } };

describe('approval gate resume (AE-19)', () => {
  beforeEach(() => { dispatchCloudRunForTask.mockClear(); recordCloudToolEvent.mockClear(); });

  it('keeps the run held when a developer approves, whatever role or user the body claims', async () => {
    callerRole = 'developer';
    const res = await patch(FORGED);
    expect(res.status).toBe(403);
    expect(dispatchCloudRunForTask).not.toHaveBeenCalled();
    expect(recordCloudToolEvent).not.toHaveBeenCalled();
  });

  it('resumes the held run when a manager approves, and records the session user on the ticket ledger', async () => {
    callerRole = 'manager';
    const res = await patch(FORGED);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ startedExecutionId: 555 });

    expect(dispatchCloudRunForTask).toHaveBeenCalledTimes(1);
    expect(dispatchCloudRunForTask.mock.calls[0]![4]).toMatchObject({ taskId: 42, tenantId: 7, force: true });

    expect(recordCloudToolEvent).toHaveBeenCalledTimes(1);
    expect(recordCloudToolEvent.mock.calls[0]![1]).toMatchObject({
      toolName: 'auto_run_approval_decided',
      sessionKey: 'task:42',
      executionId: 555,
      cloudAgentRef: `user:${SESSION_USER}`,
      detail: { status: 'approved', reviewedBy: SESSION_USER, reviewerRole: 'manager', startedExecutionId: 555 },
    });
  });

  it('records a rejection on the ledger and starts nothing', async () => {
    callerRole = 'manager';
    const res = await patch({ status: 'rejected', reviewNote: 'not now' });
    expect(res.status).toBe(200);
    expect(dispatchCloudRunForTask).not.toHaveBeenCalled();
    expect(recordCloudToolEvent.mock.calls[0]![1]).toMatchObject({
      toolName: 'auto_run_approval_decided', executionId: null,
      detail: { status: 'rejected', reviewedBy: SESSION_USER, startedExecutionId: null },
    });
  });
});
