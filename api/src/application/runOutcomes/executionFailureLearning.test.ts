/**
 * MEM-08 — execution failures a verified run remediated feed the learning review queue.
 */
import { describe, expect, it, vi } from 'vitest';
import { capturingDb, filtersTenant } from '../../test/capturedWhere';
import type { LearningQueuePort } from '../llm/evermindLearningQueue';
import {
  MAX_REMEDIATED_FAILURES,
  executionFailureLearningDeps,
  queueRemediatedFailures,
  type ExecutionFailureLearningDeps,
  type FailedExecution,
} from './executionFailureLearning';

const run = { tenantId: 3, projectId: 42, taskId: 5, taskTitle: 'Fix the invoice retry', verifiedExecutionId: 90 };

function world(failures: FailedExecution[]) {
  const queued: Array<{ projectId: number; statement: string; factKey: string }> = [];
  const queueFor = vi.fn((tenantId: number, projectId: number): LearningQueuePort => ({
    find: async (factKey) => {
      const hit = queued.find((c) => c.projectId === projectId && c.factKey === factKey);
      return hit ? { id: queued.indexOf(hit) + 1, status: 'pending' } : null;
    },
    enqueue: async ({ statement, factKey }) => {
      queued.push({ projectId, statement, factKey });
      return { candidateId: queued.length, duplicate: false };
    },
  }));
  const failuresRemediatedBy = vi.fn(async () => failures);
  const deps: ExecutionFailureLearningDeps = { failuresRemediatedBy, queueFor };
  return { deps, queued, failuresRemediatedBy, queueFor };
}

describe('queueRemediatedFailures', () => {
  it('regression: queues ONE redacted candidate per failure the verified run remediated, keyed on the failed execution', async () => {
    const { deps, queued, failuresRemediatedBy, queueFor } = world([
      { id: 88, errorMessage: 'Deploy to db-prod-3.acme.internal failed for ops@acme.example' },
      { id: 81, errorMessage: 'tsc: TS2322 in billing.ts' },
    ]);
    expect(await queueRemediatedFailures(deps, run)).toBe(2);
    expect(failuresRemediatedBy).toHaveBeenCalledWith(3, 5, 90);
    expect(queueFor).toHaveBeenCalledWith(3, 42);
    expect(queued.map((c) => c.factKey)).toEqual(['execution-failure:88', 'execution-failure:81']);
    expect(queued[0]!.statement).toContain('Failure: Deploy to <host> failed for <email>.');
    expect(queued[0]!.statement).toContain('[execution=88 remediation=execution:90]');
  });

  it('regression: a replayed remediation queues nothing new', async () => {
    const { deps, queued } = world([{ id: 88, errorMessage: 'boom' }]);
    await queueRemediatedFailures(deps, run);
    expect(await queueRemediatedFailures(deps, run)).toBe(0);
    expect(queued).toHaveLength(1);
  });

  it('a task with no failures since its previous completion queues nothing and opens no queue', async () => {
    const { deps, queueFor } = world([]);
    expect(await queueRemediatedFailures(deps, run)).toBe(0);
    expect(queueFor).not.toHaveBeenCalled();
  });
});

describe('the production failure read', () => {
  it('reads the task’s failures after its previous completion, tenant-scoped, live top-level runs only', async () => {
    const { db, wheres } = capturingDb([{ id: 70, errorMessage: 'x' }]);
    const failures = await executionFailureLearningDeps({} as never, db).failuresRemediatedBy(3, 5, 90);
    expect(failures).toEqual([{ id: 70, errorMessage: 'x' }]);
    expect(wheres).toHaveLength(2);
    for (const w of wheres) {
      expect(filtersTenant(w, 'executions', 3)).toBe(true);
      expect(w.sql).toContain('"executions"."task_id" =');
      expect(w.sql).toContain('"executions"."id" <');
      expect(w.sql).toContain('"executions"."parent_execution_id" is null');
      expect(w.params).toEqual(expect.arrayContaining([5, 90]));
    }
    expect(wheres[0]!.params).toContain('completed');
    expect(wheres[1]!.params).toEqual(expect.arrayContaining(['failed', 70]));
    expect(wheres[1]!.sql).toContain('"executions"."id" >');
    expect(MAX_REMEDIATED_FAILURES).toBe(5);
  });
});
