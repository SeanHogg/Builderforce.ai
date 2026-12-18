/**
 * The outcome vocabulary of a cloud dispatch: an execution id, or WHY there is none.
 *
 * `dispatchCloudRunForTask` used to answer a refusal with a bare `null`, and every
 * caller then had to GUESS which of its four refusals it had hit. The `/run-now`
 * route guessed `cloud_run_limit` and said so in the response — so a ticket refused
 * because its lifecycle-managed board wants a role-attributed run told the user, and
 * the agent driving it, that the workspace had run out of monthly cloud runs. A
 * remedy nobody could act on, for a problem nobody had.
 *
 * The reason therefore travels WITH the refusal, in the shared triage vocabulary the
 * lifecycle ledger and the board chip already resolve, plus the sentence a
 * non-UI caller should be shown ({@link AUTO_RUN_REASON_TEXT}, extended with the
 * specific detail the refusing guard knows).
 */
import { AUTO_RUN_REASON_TEXT, type AutoRunReason } from '../swimlane/evaluateAutoRun';
import type { PlanLimitRefusalInput } from '@builderforce/spend-contract';
import { errorMessageOf } from '../../domain/shared/errors';

/**
 * `dispatch_error`: the dispatcher THREW before a run existed (a DB blip, an exception in
 * a guard, a runtime-submit failure). It is a refusal like the others — "no run, and here
 * is why" — rather than a swallowed exception, because a caller that `.catch`es it into a
 * bare `null` has to invent a reason, and the one it invented (`no_agent`) sent a person
 * to staff a lane that was staffed. See {@link dispatchError}.
 */
export type CloudDispatchRefusalReason = AutoRunReason | 'task_not_found' | 'dispatch_error' | 'concurrent_run_limit' | 'dispatch_window_full' | 'model_not_entitled' | 'agent_budget_exhausted' | 'ticket_branch_unavailable' | 'container_minutes_exhausted';

/** The refusals a person directing a run may NOT override: billing entitlements, and the
 *  workspace's own execution switch — none of them is backpressure, so a human click
 *  cannot clear them either. */
export const ENTITLEMENT_REFUSALS: ReadonlySet<CloudDispatchRefusalReason> = new Set<CloudDispatchRefusalReason>([
  'cloud_run_limit', 'tenant_token_limit', 'execution_disabled', 'model_not_entitled', 'agent_budget_exhausted', 'container_minutes_exhausted',
]);

interface CloudDispatchRefusal {
  reason: CloudDispatchRefusalReason;
  /** Actionable prose — rendered straight into an HTTP error body and an agent's tool error. */
  message: string;
  /** A plan-limit refusal's body: the route answers 402 with it so the client opens the wall. */
  planLimit?: PlanLimitRefusalInput;
}

/** The outcome of a cloud dispatch: an execution id, or WHY there is none. */
export interface CloudDispatchOutcome {
  executionId: number | null;
  /** Present exactly when `executionId` is null. */
  refusal?: CloudDispatchRefusal;
  /**
   * The refusal is TRANSIENT admission (a live run on the ticket, the tenant's concurrent
   * cap) for an AUTONOMOUS caller: no failed run was left for the circuit breaker to
   * count, and the ticket stays eligible for the next auto-run pass. A human-directed
   * (`force`) dispatch gets the same refusal without this flag, to show the person.
   */
  deferred?: true;
}

/** A refusal outcome, with the shared sentence for `reason` and any specific detail appended. */
export function refuse(reason: CloudDispatchRefusalReason, detail?: string | null): CloudDispatchOutcome {
  const base = reason === 'task_not_found'
    ? 'No run: no ticket with that id exists in this workspace.'
    : reason === 'dispatch_error'
      ? 'No run: the dispatcher failed before a run could be created. The error above is the reason; it is not a configuration or entitlement problem.'
      : reason === 'concurrent_run_limit'
        ? 'No run yet: the workspace is at its plan\'s concurrent cloud-run limit.' // built by `admissionOutcome`
        : reason === 'dispatch_window_full'
        ? 'No run yet: the workspace has started its limit of runs in the dispatch window.' // built by `admissionOutcome`
        : reason === 'model_not_entitled'
          ? 'No run: the pinned model is not entitled for this workspace.'
          : reason === 'agent_budget_exhausted'
            ? 'No run: this cloud agent has spent its own budget ceiling.'
            : reason === 'ticket_branch_unavailable'
            ? 'No run: the ticket branch could not be reserved.'
            : reason === 'container_minutes_exhausted'
              ? 'No run: the workspace has used its container minutes and has no credits to cover more.'
              : AUTO_RUN_REASON_TEXT[reason];
  return { executionId: null, refusal: { reason, message: detail?.trim() ? `${detail.trim()} ${base}` : base } };
}

/**
 * The outcome for a dispatcher that THREW. The one place a thrown error becomes a
 * refusal, so every caller that wraps `dispatchCloudRunForTask` in a `catch` hands the
 * real message on instead of a reasonless null.
 */
export function dispatchError(error: unknown): CloudDispatchOutcome {
  const message = errorMessageOf(error);
  return refuse('dispatch_error', message.slice(0, 400));
}
