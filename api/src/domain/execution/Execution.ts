import { ExecutionId, TaskId, AgentId, TenantId, AgentHostId, ExecutionStatus } from '../shared/types';
import { ValidationError } from '../shared/errors';
import { EXECUTION_TERMINAL_STATUSES } from '../shared/terminalStatus';
import type { RunBlocker } from '@builderforce/agent-tools/run-guards';

export interface ExecutionProps {
  id:           ExecutionId;
  taskId:       TaskId;
  agentId:      AgentId | null;
  /** Canonical framework-neutral registration. Legacy rows may only have agentId. */
  agentRegistrationId?: string | null;
  agentHostId:       AgentHostId | null;
  tenantId:     TenantId;
  submittedBy:  string;           // userId
  sessionId:    string | null;
  status:       ExecutionStatus;
  /** JSON payload sent to the agent. */
  payload:      string | null;
  /** Surface that initiated the run. Kill-switch exempt surfaces are explicit. */
  source?:      'agent' | 'vscode' | 'brain';
  /** Cloud agent (ide_agents.id) that ran this execution; null for host/default runs. */
  cloudAgentRef: string | null;
  /** JSON result returned by the agent. */
  result:       string | null;
  errorMessage: string | null;
  /** The typed blocker a FAILED run ended on (AE-08), already redacted; null for every other outcome. */
  blocker?:     RunBlocker | null;
  /**
   * Did this finished run leave anything behind — a commit, a PR, a merge, or a lane
   * move (0385)? `null` = not judged (a legacy row, a cancelled run, or a surface that
   * does not route through `finalizeCloudRun`), which the autonomy breaker reads as
   * PRODUCTIVE so an unknown can never halt a board. See `runProducedOutput`.
   */
  produced:     boolean | null;
  startedAt:    Date | null;
  completedAt:  Date | null;
  createdAt:    Date;
  updatedAt:    Date;
}

/**
 * The statuses from which no further transition is legal. Declared once so the
 * transition guards, `cancel()` and callers deciding whether a run is already
 * concluded all agree on what "terminal" means.
 */
export const TERMINAL_EXECUTION_STATUSES: readonly ExecutionStatus[] = EXECUTION_TERMINAL_STATUSES;

/**
 * Execution aggregate root.
 *
 * Tracks the lifecycle of a single Task being executed by an Agent.
 *
 * State machine:
 *   PENDING → SUBMITTED → RUNNING → COMPLETED
 *                                  └→ FAILED
 *   PENDING/SUBMITTED/RUNNING → CANCELLED
 */
export class Execution {
  private constructor(private readonly props: ExecutionProps) {}

  // -----------------------------------------------------------------------
  // Factory
  // -----------------------------------------------------------------------

  static create(props: {
    taskId:      TaskId;
    agentId:     AgentId | null;
    agentRegistrationId: string | null;
    agentHostId:      AgentHostId | null;
    tenantId:    TenantId;
    submittedBy: string;
    sessionId:   string | null;
    payload:     string | null;
    source?:     'agent' | 'vscode' | 'brain';
  }): Execution {
    const now = new Date();
    return new Execution({
      ...props,
      source:       props.source ?? 'agent',
      id:           0 as ExecutionId,
      status:       ExecutionStatus.PENDING,
      cloudAgentRef: null, // set at dispatch once the cloud agent is resolved
      result:       null,
      errorMessage: null,
      // Not judged until the run finishes and finalize stamps it (0385).
      produced:     null,
      startedAt:    null,
      completedAt:  null,
      createdAt:    now,
      updatedAt:    now,
    });
  }

  static reconstitute(props: ExecutionProps): Execution {
    if (props.blocker && props.status !== ExecutionStatus.FAILED) {
      throw new ValidationError(`An execution in status '${props.status}' cannot carry a blocker`);
    }
    return new Execution(props);
  }

  // -----------------------------------------------------------------------
  // Accessors
  // -----------------------------------------------------------------------

  get id():           ExecutionId      { return this.props.id; }
  get taskId():       TaskId           { return this.props.taskId; }
  get agentId():      AgentId | null   { return this.props.agentId; }
  get agentRegistrationId(): string | null { return this.props.agentRegistrationId ?? null; }
  get agentHostId():       AgentHostId | null    { return this.props.agentHostId; }
  get tenantId():     TenantId         { return this.props.tenantId; }
  get submittedBy():  string           { return this.props.submittedBy; }
  get sessionId():    string | null    { return this.props.sessionId; }
  get status():       ExecutionStatus  { return this.props.status; }
  get payload():      string | null    { return this.props.payload; }
  get source():       'agent' | 'vscode' | 'brain' { return this.props.source ?? 'agent'; }
  get cloudAgentRef(): string | null   { return this.props.cloudAgentRef; }
  get result():       string | null    { return this.props.result; }
  get errorMessage(): string | null    { return this.props.errorMessage; }
  get blocker():      RunBlocker | null { return this.props.blocker ?? null; }
  get produced():     boolean | null   { return this.props.produced; }
  get startedAt():    Date | null      { return this.props.startedAt; }
  get completedAt():  Date | null      { return this.props.completedAt; }
  get createdAt():    Date             { return this.props.createdAt; }
  get updatedAt():    Date             { return this.props.updatedAt; }

  // -----------------------------------------------------------------------
  // State transitions
  // -----------------------------------------------------------------------

  /** Marks the execution as dispatched to the agent. */
  markSubmitted(): Execution {
    this.assertNotTerminal('submit');
    return this.transition(ExecutionStatus.SUBMITTED, {});
  }

  /** Called when the agent acknowledges and begins working. */
  markRunning(): Execution {
    this.assertNotTerminal('start');
    return this.transition(ExecutionStatus.RUNNING, { startedAt: new Date() });
  }

  /** The run is parked on a human question (`ask_human`): non-terminal, so it is persisted by the guarded `update`, never `land`. */
  markPaused(): Execution {
    this.assertNotTerminal('pause');
    return this.transition(ExecutionStatus.PAUSED, {});
  }

  /** Called when the agent reports successful completion. */
  markCompleted(result: string): Execution {
    this.assertNotTerminal('complete');
    return this.transition(ExecutionStatus.COMPLETED, {
      result,
      completedAt: new Date(),
    });
  }

  /**
   * Called when the run finished successfully but wrote nothing (MK-09-W5). Terminal like
   * `markCompleted` — and owed the SAME post-run lifecycle (lane move, metrics, next-lane
   * trigger, audit) via the shared fan-out, never a silent skip.
   */
  markNoChanges(result: string): Execution {
    this.assertNotTerminal('complete');
    return this.transition(ExecutionStatus.NO_CHANGES, {
      result,
      completedAt: new Date(),
    });
  }

  /** Called when the agent reports a failure; a typed blocker (AE-08) is the incomplete outcome it ended on. */
  markFailed(errorMessage: string, blocker: RunBlocker | null = null): Execution {
    this.assertNotTerminal('fail');
    return this.transition(ExecutionStatus.FAILED, {
      errorMessage,
      blocker,
      completedAt: new Date(),
    });
  }

  /**
   * True once the run has concluded. A caller holding a stale view of the run
   * (a retried Durable Object alarm, an at-least-once agent report, the orphan
   * sweep) should check this and skip rather than attempt a transition that can
   * only fail — re-asserting a terminal state would also clobber a cancellation.
   */
  get isTerminal(): boolean {
    return TERMINAL_EXECUTION_STATUSES.includes(this.props.status);
  }

  /** Cancels the execution if it has not yet finished. */
  cancel(): Execution {
    if (
      this.props.status === ExecutionStatus.COMPLETED ||
      this.props.status === ExecutionStatus.FAILED
    ) {
      throw new ValidationError('Cannot cancel a completed or failed execution');
    }
    if (this.props.status === ExecutionStatus.CANCELLED) {
      throw new ValidationError('Execution is already cancelled');
    }
    return this.transition(ExecutionStatus.CANCELLED, { completedAt: new Date() });
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private assertNotTerminal(action: string): void {
    if (this.isTerminal) {
      throw new ValidationError(
        `Cannot ${action} an execution in status '${this.props.status}'`,
      );
    }
  }

  private transition(
    status: ExecutionStatus,
    extra: Partial<ExecutionProps>,
  ): Execution {
    return new Execution({ ...this.props, ...extra, status, updatedAt: new Date() });
  }

  toPlain(): ExecutionProps { return { ...this.props, source: this.source, blocker: this.blocker }; }
}
