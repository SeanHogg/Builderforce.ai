/**
 * Where a completion becomes durable, the learning projections are fed (MEM-07, MEM-08):
 *
 *   - {@link learnLandedCloudRun} — the cloud run tail, once a run is finalized: the verified
 *     completion becomes ONE outcome learning, and when it LEARNED, the task's failures that run
 *     remediated are queued for review (`executionFailureLearning.ts`).
 *   - {@link learnSyncedRunOutcome} — the synced run-outcome import: a device run whose CI on the
 *     merged commit passed becomes ONE outcome learning. A synced record names no task and no
 *     execution, so there are no task failures to credit it with.
 *
 * Best-effort, both: a learning failure is reported and never fails the run or the import.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { ParsedRunOutcome } from '../../domain/runOutcomes/runOutcomeRecord';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { learningQueueFor } from '../llm/evermindLearningQueue';
import { failuresRemediatedIn, queueRemediatedFailures, type ExecutionFailureLearningDeps } from './executionFailureLearning';
import { cloudVerifiedCompletion, syncedVerifiedCompletion, type CloudCompletionInput } from './verifiedCompletions';
import { learnVerifiedOutcome, outcomeLearningPortsFor, type OutcomeLearningPortsFor, type OutcomeLearningResult } from './verifiedOutcomeLearning';

const SOURCE = 'application/runOutcomes/outcomeLearningSeams.ts';

export interface OutcomeLearningSeamDeps {
  portsFor: OutcomeLearningPortsFor;
  failures: ExecutionFailureLearningDeps;
}

/** The production deps. */
export function outcomeLearningSeamDeps(env: Env, db: Db): OutcomeLearningSeamDeps {
  return {
    portsFor: outcomeLearningPortsFor(env, db),
    failures: { failuresRemediatedBy: failuresRemediatedIn(db), queueFor: learningQueueFor(env, db, 'execution-failure') },
  };
}

/** A landed cloud run: learn its verified completion, then queue the failures it remediated. Never throws. */
export async function learnLandedCloudRun(
  deps: OutcomeLearningSeamDeps,
  input: CloudCompletionInput & { taskTitle: string },
): Promise<OutcomeLearningResult | undefined> {
  const context = { tenantId: input.tenantId, executionId: input.executionId };
  let learned: OutcomeLearningResult;
  try {
    learned = await learnVerifiedOutcome(deps.portsFor, cloudVerifiedCompletion(input));
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'learnVerifiedOutcome', context });
    return undefined;
  }
  if (!learned.learned) return learned;
  try {
    await queueRemediatedFailures(deps.failures, {
      tenantId: input.tenantId, projectId: input.projectId, taskId: input.taskId, taskTitle: input.taskTitle, verifiedExecutionId: input.executionId,
    });
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'queueRemediatedFailures', context });
  }
  return learned;
}

/** A synced device run's outcome record, after it was written: learn it when CI verified it. Never throws. */
export async function learnSyncedRunOutcome(
  portsFor: OutcomeLearningPortsFor,
  tenantId: number,
  projectId: number,
  record: ParsedRunOutcome,
): Promise<OutcomeLearningResult | undefined> {
  try {
    return await learnVerifiedOutcome(portsFor, syncedVerifiedCompletion(tenantId, projectId, record));
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'learnSyncedRunOutcome', context: { tenantId, runId: record.runId } });
    return undefined;
  }
}
