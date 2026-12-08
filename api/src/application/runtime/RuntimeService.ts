import { settleLandedFailures, type LandedRun } from './executionLandedEffects';
import type { RunTally } from '@builderforce/agent-run';
import type { Execution } from '../../domain/execution/Execution';
import type { ExecutionStatus } from '../../domain/shared/types';
import type { RuntimeServiceOptions } from './ports';
import { EXECUTION_NON_TERMINAL_STATUSES } from '../../domain/shared/terminalStatus';
import type { RuntimeDeps } from './runtimeDeps';
import { submitExecution, type SubmitTaskDto } from './submitExecution';
import { updateExecution, type UpdateExecutionDto } from './updateExecution';
import { cancelExecution } from './cancelExecution';
import {
  getExecution, listActiveExecutionsByTasks, listExecutionsBySession, listExecutionsByTask, listExecutionsByTenant,
} from './readExecutions';
import {
  postLifecycleMilestone, postLifecycleMilestoneById, type LifecycleMilestoneOptions, type LifecycleMilestonePhase,
} from './lifecycleMilestones';

/**
 * RuntimeService — the execution engine's public surface.
 *
 * Orchestrates the task execution lifecycle:
 *   submit → dispatch to agent → track state → complete / fail / cancel
 *
 * It holds the repositories and ports and delegates each operation to its use case
 * (`submitExecution`, `updateExecution`, `cancelExecution`, `readExecutions`,
 * `lifecycleMilestones`, `reapOrphanedExecution`) — it carries no logic of its own, so new
 * behaviour belongs in a use case, not here.
 */
export class RuntimeService {
  /** Executions still in flight — anything not COMPLETED/FAILED/CANCELLED.
   *  The status set {@link listActiveByTasks} scans to answer "does this ticket
   *  still have a live run?" in one query across many tasks. */
  static readonly NON_TERMINAL_STATUSES: ExecutionStatus[] = [...EXECUTION_NON_TERMINAL_STATUSES];

  private readonly deps: RuntimeDeps;

  constructor(options: RuntimeServiceOptions) {
    const { executions, tasks, audit, ...ports } = options;
    this.deps = { executions, tasks, audit, ports };
  }

  /**
   * The fan-out for runs FAILED by a set-based write that bypasses {@link update} (the stale-run reaper's
   * guarded batch UPDATE): lifecycle effects (task sync, managed callback, attribution, chat milestone)
   * and the audit event, exactly as {@link update} fires them. Best-effort; never throws.
   */
  async settleLandedFailures(runs: ReadonlyArray<LandedRun & { errorMessage: string | null }>): Promise<void> {
    await settleLandedFailures({ tasks: this.deps.tasks, audit: this.deps.audit, ports: this.deps.ports }, runs);
  }

  /** See {@link postLifecycleMilestone}. */
  postLifecycleMilestone(execution: Execution, phase: LifecycleMilestonePhase, opts?: LifecycleMilestoneOptions): Promise<void> {
    return postLifecycleMilestone(this.deps, execution, phase, opts);
  }

  /** See {@link postLifecycleMilestoneById}. */
  postLifecycleMilestoneById(executionId: number, phase: LifecycleMilestonePhase, opts?: LifecycleMilestoneOptions): Promise<void> {
    return postLifecycleMilestoneById(this.deps, executionId, phase, opts);
  }

  submit(dto: SubmitTaskDto): Promise<Execution> {
    return submitExecution(this.deps, dto);
  }

  getExecution(id: number): Promise<Execution> {
    return getExecution(this.deps, id);
  }

  /** `slim` skips the `result` blob — liveness/breaker readers never read it. */
  listByTask(taskId: number, opts: { slim?: boolean } = {}): Promise<Execution[]> {
    return listExecutionsByTask(this.deps, taskId, opts);
  }

  /** Non-terminal executions across MANY tasks in one scan (reaped for orphans). */
  listActiveByTasks(taskIds: number[]): Promise<Execution[]> {
    return listActiveExecutionsByTasks(this.deps, taskIds, RuntimeService.NON_TERMINAL_STATUSES);
  }

  listByTenant(tenantId: number, limit?: number): Promise<Execution[]> {
    return listExecutionsByTenant(this.deps, tenantId, limit);
  }

  listBySession(tenantId: number, sessionId: string, limit?: number): Promise<Execution[]> {
    return listExecutionsBySession(this.deps, tenantId, sessionId, limit);
  }

  /** `opts.telemetry`: the run's final tally when the canceller is the run itself (a steered stop). */
  cancel(id: number, cancelledBy: string, opts: { telemetry?: RunTally } = {}): Promise<Execution> {
    return cancelExecution(this.deps, id, cancelledBy, opts);
  }

  /**
   * Called by an agent (or webhook) to update execution state.
   * Transitions: submitted→running, running→completed|failed
   */
  update(id: number, dto: UpdateExecutionDto): Promise<Execution> {
    return updateExecution(this.deps, id, dto);
  }
}
