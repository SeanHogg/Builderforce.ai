/**
 * Use case: update an execution's state — the single canonical status transition.
 * Called by an agent (or webhook). Transitions: submitted→running, running→completed|failed|no_changes.
 */
import { applyLandedLifecycle, landedRunOf, recordLandedAudit, type LandedOutcome } from './executionLandedEffects';
import { persistTransition } from './executionLanding';
import { stampProducedFromLaneMove } from './stampProducedFromLaneMove';
import { freshTally, type RunTally } from '@builderforce/agent-run';
import type { RunBlocker } from '@builderforce/agent-tools/run-guards';
import type { Execution } from '../../domain/execution/Execution';
import { ExecutionStatus } from '../../domain/shared/types';
import { ForbiddenError, ValidationError } from '../../domain/shared/errors';
import { getExecution } from './readExecutions';
import type { RuntimeDeps } from './runtimeDeps';

export interface UpdateExecutionDto {
  status:        ExecutionStatus;
  result?:       string;
  errorMessage?: string;
  /** The typed blocker a FAILED run ended on (AE-08); refused on any other status. */
  blocker?: RunBlocker;
  /** The run's final tally (`RunState.telemetry`), handed to the one outcome-row writer when this update LANDS the run. */
  telemetry?: RunTally;
}

export async function updateExecution(deps: RuntimeDeps, id: number, dto: UpdateExecutionDto): Promise<Execution> {
  let execution = await getExecution(deps, id);
  // A blocker IS the incomplete outcome: it never rides a run reported as anything but failed.
  if (dto.blocker && dto.status !== ExecutionStatus.FAILED) throw new ValidationError(`A blocker can only be reported with status 'failed', not '${dto.status}'`);

  switch (dto.status) {
    case ExecutionStatus.RUNNING:
      execution = execution.markRunning();
      break;
    case ExecutionStatus.COMPLETED:
      execution = execution.markCompleted(dto.result ?? '');
      break;
    case ExecutionStatus.NO_CHANGES:
      // A successful run that wrote nothing (MK-09-W5): lands terminal and owes the SAME
      // fan-out below as COMPLETED — never a rejected transition that skips bookkeeping.
      execution = execution.markNoChanges(dto.result ?? '');
      break;
    case ExecutionStatus.FAILED:
      execution = execution.markFailed(dto.errorMessage ?? 'Unknown error', dto.blocker ?? null);
      break;
    default:
      throw new ForbiddenError(`Cannot transition to status '${dto.status}' via this endpoint`);
  }

  // A no_changes run's outcome row carries EXPLICIT zero counts, never null/missing: when the
  // lander handed no tally, a fresh (all-zero) one stands in. A real tally is never overwritten.
  const telemetry = dto.telemetry ?? (dto.status === ExecutionStatus.NO_CHANGES ? freshTally() : undefined);
  const landed = await persistTransition(deps.executions, execution, telemetry);
  if (!landed.won) return landed.execution; // another writer already landed it: its side effects stand
  let saved = landed.execution;
  // The switch above admitted exactly these four.
  const outcomeStatus = dto.status as LandedOutcome['status'];
  // The lifecycle fan-out (task-lane sync, ticket metrics, managed-board callback, manifest
  // attribution, next-lane trigger, chat milestone) is shared with every other writer that
  // lands a status: see executionLandedEffects.
  const { movedTicket } = await applyLandedLifecycle(
    { tasks: deps.tasks, audit: deps.audit, ports: deps.ports },
    landedRunOf(execution),
    { status: outcomeStatus, result: dto.result, errorMessage: dto.errorMessage },
  );

  // A lane advance is a durable product of the run (see `stampProducedFromLaneMove`) —
  // for a no_changes landing too: the lane move IS its product.
  if ((dto.status === ExecutionStatus.COMPLETED || dto.status === ExecutionStatus.NO_CHANGES) && movedTicket) saved = await stampProducedFromLaneMove(deps.executions, saved);

  await recordLandedAudit(deps.audit, landedRunOf(saved), outcomeStatus, dto.result ? JSON.stringify({ result: dto.result }) : null);

  // A FAILED transition is invisible on the Logs/Timeline (telemetry-only
  // views) unless it is emitted as a trace event — same gap the orphan reaper
  // closes (see reapIfOrphaned).
  if (dto.status === ExecutionStatus.FAILED) await deps.ports.onTerminalFailure?.(saved);

  return saved;
}
