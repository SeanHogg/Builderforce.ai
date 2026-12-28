/**
 * AE-08 - a typed blocker is persisted as the run's incomplete (failed) outcome and read back through
 * `GET /api/runtime/executions/:id`, on both paths that end a run:
 *   - the cloud path: `settleCloudRun` turns the agent's report into a `RunBlocker` the runner lands with the failure;
 *   - the IDE / executor path: `PATCH /executions/:id/state` carries a validated blocker into the same landing.
 * The real RuntimeService, ExecutionRepository and route wiring run over an in-memory `executions` row.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { RunOutcome, RunState } from '@builderforce/agent-run';
import type { RunBlocker } from '@builderforce/agent-tools/run-guards';

const CALLER_TENANT = 1;
const h = vi.hoisted(() => ({
  release: vi.fn(async () => undefined),
  revoke: vi.fn(async () => undefined),
}));
vi.mock('../../presentation/middleware/authMiddleware', () => ({
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('userId', 'user-abc');
    c.set('tenantId', CALLER_TENANT);
    c.set('role', 'developer');
    await next();
  },
  requireRole: () => async (_c: unknown, next: () => Promise<void>) => next(),
}));
vi.mock('./lateSteerFollowUp', () => ({ settleLateSteersSafely: async () => undefined }));
vi.mock('./executionEvents', () => ({ notifyExecutionSubscribers: () => undefined }));
vi.mock('../coordination/leaseService', () => ({ releaseAllForExecution: h.release }));
vi.mock('../agentIdentity/agentRunIdentity', () => ({ revokeRunPrincipal: h.revoke }));

import { RuntimeService } from './RuntimeService';
import { settleCloudRun } from './cloudRunTail';
import { ExecutionRepository } from '../../infrastructure/repositories/ExecutionRepository';
import { Execution } from '../../domain/execution/Execution';
import { Task } from '../../domain/task/Task';
import { ExecutionStatus, TaskPriority, TaskStatus, TaskType } from '../../domain/shared/types';
import { ValidationError } from '../../domain/shared/errors';
import type { ITaskRepository } from '../../domain/task/ITaskRepository';
import type { IAuditRepository } from '../../domain/audit/IAuditRepository';
import { createRuntimeRoutes } from '../../presentation/routes/runtimeRoutes';
import { errorHandler } from '../../presentation/middleware/errorHandler';

const SECRET = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
const now = new Date();

const runningRow = () => ({
  id: 7, taskId: 3, agentId: null, agentRegistrationId: null, agentHostId: null, tenantId: CALLER_TENANT, submittedBy: 'u', sessionId: null,
  status: 'running', payload: null, source: 'agent', cloudAgentRef: 'agent-dev', result: null, errorMessage: null, blocker: null, produced: null,
  startedAt: now, completedAt: null, createdAt: now, updatedAt: now,
});

/** One `executions` row: an UPDATE merges the defined columns it sets and returns the row; a SELECT returns it. */
function memoryDb() {
  let row: Record<string, unknown> = runningRow();
  const sets: Array<Record<string, unknown>> = [];
  const db = {
    update: () => ({ set: (values: Record<string, unknown>) => ({ where: () => ({ returning: async () => {
      sets.push(values);
      row = { ...row, ...Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) };
      return [row];
    } }) }) }),
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [row] }) }) }),
  };
  return { db: db as never, sets };
}

const task = () => Task.reconstitute({
  id: 3 as never, projectId: 3 as never, key: 'P-1', title: 't', description: null, status: TaskStatus.IN_PROGRESS, priority: TaskPriority.MEDIUM, taskType: TaskType.TASK,
  parentTaskId: null, assignedAgentType: null, githubIssueNumber: null, githubIssueUrl: null, githubPrUrl: null, githubPrNumber: null, assignedAgentHostId: null,
  assignedAgentRef: null, assignedUserId: null, gitBranch: null, explicitRepoId: null, sprintId: null, releaseId: null, storyPoints: null, businessValue: null,
  businessValueRationale: null, businessValueSource: null, managerRank: null, reviewCount: 0, lastReviewedAt: null, lastReviewVerdict: null, gapOriginTaskId: null,
  startDate: null, dueDate: null, decompositionSource: null, persona: null, archived: false, createdAt: now, updatedAt: now,
});

function build() {
  const { db, sets } = memoryDb();
  const svc = new RuntimeService({
    executions: new ExecutionRepository(db),
    tasks: { findById: async () => task(), update: async (t: Task) => t } as unknown as ITaskRepository,
    audit: { save: vi.fn(async () => undefined) } as unknown as IAuditRepository,
    onCancelled: vi.fn(async () => undefined),
    onTerminalFailure: vi.fn(async () => undefined),
    onTaskStatusSync: vi.fn(async () => undefined),
    onManagedRunStatus: vi.fn(async () => ({ managed: false, toStatus: 'in_progress' })),
    resolveRunningStatus: vi.fn(async () => TaskStatus.IN_PROGRESS),
  } as never);
  const app = new Hono();
  app.onError(errorHandler as never);
  app.route('/', createRuntimeRoutes(svc, db));
  const executionCtx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} };
  const request = (path: string, init?: RequestInit) => app.request(path, init, {}, executionCtx as never);
  return { svc, sets, request };
}

async function readBlocker(request: ReturnType<typeof build>['request']): Promise<{ status: string; blocker: RunBlocker | null }> {
  const res = await request('/executions/7');
  expect(res.status).toBe(200);
  return res.json() as Promise<{ status: string; blocker: RunBlocker | null }>;
}

const patchState = (request: ReturnType<typeof build>['request'], body: unknown) => request('/executions/7/state', {
  method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

beforeEach(() => vi.clearAllMocks());

describe('AE-08 cloud path', () => {
  it('lands the agent report as a typed, redacted failed outcome and exposes it on the run read endpoint', async () => {
    const report = { reason: 'access_denied', evidence: `Authorization: Bearer ${SECRET}`, nextAction: 'Grant write access.' } as const;
    const outcome = { kind: 'failed', reason: `${report.evidence}\n${report.nextAction}`, blocker: report, state: { messages: [], step: 2 } as unknown as RunState } as RunOutcome;
    const host = { env: {}, db: {}, taskRow: { id: 3 }, refs: { tenantId: CALLER_TENANT, executionId: 7 }, opts: {} } as never;
    const settled = await settleCloudRun(host, outcome, {} as never, { flushFailure: async () => undefined } as never);
    expect(settled).toMatchObject({ ok: false, finished: true, blocker: { kind: 'access_denied', nextAction: 'Grant write access.' } });
    expect(h.release).toHaveBeenCalledTimes(1);

    // The runner lands the result exactly as CloudRunnerDO does for a failed terminal result.
    const { svc, sets, request } = build();
    await svc.update(7, { status: ExecutionStatus.FAILED, errorMessage: settled.output, ...(settled.blocker ? { blocker: settled.blocker } : {}) });
    expect(JSON.stringify(sets)).not.toContain(SECRET);
    const read = await readBlocker(request);
    expect(read.status).toBe('failed');
    expect(read.blocker).toEqual(settled.blocker);
    expect(read.blocker?.reason).toBe(settled.output);
  });
});

describe('AE-08 IDE / executor state report', () => {
  const blocker = { kind: 'missing_dependency', reason: 'The build needs a package that is not installed.', evidence: `npm ERR 404 token=${SECRET}`, nextAction: 'Install the package.' };

  it('persists a reported blocker as the failed outcome, redacted, and reads it back', async () => {
    const { sets, request } = build();
    const res = await patchState(request, { status: 'failed', errorMessage: 'blocked', blocker });
    expect(res.status).toBe(200);
    const written = sets.find((set) => set.status === 'failed');
    expect(written?.blocker).toMatchObject({ kind: 'missing_dependency', reason: blocker.reason, nextAction: blocker.nextAction });
    expect(JSON.stringify(sets)).not.toContain(SECRET);
    const read = await readBlocker(request);
    expect(read).toMatchObject({ status: 'failed', blocker: { kind: 'missing_dependency', reason: blocker.reason } });
    expect(JSON.stringify(read)).not.toContain(SECRET);
  });

  it('rejects an unknown kind at validation and leaves the run untouched', async () => {
    const { sets, request } = build();
    const res = await patchState(request, { status: 'failed', blocker: { ...blocker, kind: 'gave_up' } });
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain('blocker');
    expect(sets).toEqual([]);
    expect((await readBlocker(request)).blocker).toBeNull();
  });

  it('rejects a blocker on any status but failed', async () => {
    const { sets, request } = build();
    const res = await patchState(request, { status: 'completed', result: 'done', blocker });
    expect(res.status).toBe(400);
    expect(sets).toEqual([]);
  });

  it('reads a run without a blocker as blocker: null', async () => {
    const { request } = build();
    const res = await patchState(request, { status: 'failed', errorMessage: 'crashed' });
    expect(res.status).toBe(200);
    expect(await readBlocker(request)).toMatchObject({ status: 'failed', blocker: null });
  });
});

describe('AE-08 execution invariants', () => {
  const stored = { kind: 'access_denied', reason: 'r', evidence: 'e', nextAction: 'n' } as const;

  it('refuses a blocker on a run that did not fail', () => {
    expect(() => Execution.reconstitute({ ...runningRow(), status: ExecutionStatus.COMPLETED, blocker: stored } as never)).toThrow(ValidationError);
  });

  it('refuses a blocker through the service on a non-failed status', async () => {
    const { svc } = build();
    await expect(svc.update(7, { status: ExecutionStatus.COMPLETED, result: 'done', blocker: stored })).rejects.toThrow(ValidationError);
  });
});
