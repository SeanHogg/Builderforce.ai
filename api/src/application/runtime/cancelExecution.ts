/**
 * Use case: cancel an execution — flips the row, signals the durable runner, audits, and narrates
 * the cancellation into the ticket's linked chats.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { persistTransition } from './executionLanding';
import type { RunTally } from '@builderforce/agent-run';
import type { Execution } from '../../domain/execution/Execution';
import { AuditEvent } from '../../domain/audit/AuditEvent';
import { AuditEventType } from '../../domain/shared/types';
import { ADMISSION_CANCEL_ACTOR } from './admissionActor';
import { getExecution } from './readExecutions';
import { postLifecycleMilestone } from './lifecycleMilestones';
import type { RuntimeDeps } from './runtimeDeps';

/** `opts.telemetry`: the run's final tally when the canceller is the run itself (a steered stop), so the cancel's outcome row carries its counts. */
export async function cancelExecution(
  deps: RuntimeDeps,
  id: number,
  cancelledBy: string,
  opts: { telemetry?: RunTally } = {},
): Promise<Execution> {
  const execution = await getExecution(deps, id);
  const cancelled = execution.cancel();
  const { won, execution: saved } = await persistTransition(deps.executions, cancelled, opts.telemetry);
  if (!won) return saved; // a cancel that lost to a completion does nothing: no signal, no audit, no milestone
  // Right after the row flips, so a durable runner mid-step stops on its next cancel poll.
  await deps.ports.onCancelled?.(saved).catch((error) => reportCaughtError(error, { source: "application/runtime/cancelExecution.ts", operation: "cancel", context: { logMessage: '[runtime] cancel signal to the cloud runner failed', details: { executionId: saved.id } } }));

  await deps.audit.save(AuditEvent.create({
    tenantId:     execution.tenantId,
    userId:       cancelledBy,
    eventType:    AuditEventType.TASK_CANCELLED,
    resourceType: 'execution',
    resourceId:   String(saved.id),
    metadata:     null,
  }));

  // Narrate the cancellation into the ticket's linked chats. update() has no CANCELLED transition (its
  // lane sync, managed callback, attribution and failure telemetry are all keyed on running / completed /
  // failed), so cancel's own effects - runner signal, audit, this milestone - are the complete set.
  // A run refused by admission never started: there is nothing to narrate to the ticket's chats (the refusal is on its timeline).
  if (cancelledBy !== ADMISSION_CANCEL_ACTOR) await postLifecycleMilestone(deps, saved, 'cancelled');

  return saved;
}
