/**
 * The shapes the landed-effects fan-out reads (`executionLandedEffects.ts` re-exports them): a landed run, the
 * transition that landed, the collaborators the fan-out calls through, and the pure projection of a run row.
 */
import type { ITaskRepository } from '../../domain/task/ITaskRepository';
import type { IAuditRepository } from '../../domain/audit/IAuditRepository';
import type { Execution } from '../../domain/execution/Execution';
import type { ExecutionStatus } from '../../domain/shared/types';
import type { RuntimePorts } from './ports';

/** What the fan-out reads of a landed run. An `Execution` satisfies it; so does a set-based UPDATE's RETURNING row. */
export interface LandedRun {
  id: number;
  tenantId: number;
  taskId: number;
  payload: string | null;
  cloudAgentRef: string | null;
  agentHostId: number | null;
}

/** The transition that landed. NO_CHANGES is a successful landing that wrote nothing (MK-09-W5):
 *  it is owed exactly the COMPLETED fan-out — lane move, metrics, next-lane trigger, milestone. */
export interface LandedOutcome {
  status: ExecutionStatus.RUNNING | ExecutionStatus.COMPLETED | ExecutionStatus.NO_CHANGES | ExecutionStatus.FAILED;
  result?: string;
  errorMessage?: string;
}

/** The collaborators the fan-out calls through. */
export interface LandedEffectDeps {
  tasks: ITaskRepository;
  audit: IAuditRepository;
  ports: RuntimePorts;
}

/** Project an `Execution` (or anything shaped like one) onto the fields the fan-out reads. */
export function landedRunOf(e: Execution): LandedRun {
  return {
    id: Number(e.id), tenantId: Number(e.tenantId), taskId: Number(e.taskId),
    payload: e.payload, cloudAgentRef: e.cloudAgentRef, agentHostId: e.agentHostId != null ? Number(e.agentHostId) : null,
  };
}
