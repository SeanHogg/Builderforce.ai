/**
 * The Brain's EVENT SINK (PRD 35 §3.2 `EventSink`) — the agent's typed `RunEvent` stream
 * rendered as the live trace the panel shows and the durable step rows a reopened chat
 * reads. The labels are the ones every diagnostics reader already keys on
 * (`model.preflight`, `llm.model_downgrade`, `steer.applied`), so a run driven by the agent
 * reads the way the Brain's runs always have.
 *
 * The sink renders; it never decides. A run's lifecycle events (`run.started`,
 * `turn.started`, `run.finished` …) have no step of their own — the run cell's `running`
 * flag and activity already say what they say — and are not recorded.
 */

import type { EventSink, RunEvent, RunOutcomeRow } from '@builderforce/agent-run';
import type { BrainTraceEvent } from '../brainTriage';
import type { RunCell } from '../runStore/runCell';
import { emit, nowIso, pushTrace, pushWorkflowSpan } from '../runStore/runCells';
import { noteBudgetContained } from '../runStore/runEndOutcome';
import { workflowSpanEvent } from '../runStore/runWorkflow';
import { turnContextTokens } from '../runStore/turnContext';
import { stallTraceStep } from './stallTrace';
import { BUDGET_CONTAINED_STEP } from '../unsettledAnswer';

/** The trace step for an event, or null when the event has no step of its own. Pure. */
export function traceStepFor(event: RunEvent, ts: string): BrainTraceEvent | null {
  switch (event.kind) {
    case 'run.blocked':
      return { ts, category: 'message', label: event.kind, args: { step: event.step, ...event.report }, result: event.report.evidence };
    case 'run.spec_validation': {
      const { completed, failed, pending, unverified, incomplete } = event;
      return { ts, category: 'message', label: event.kind, args: { completed, failed, pending, unverified, incomplete } };
    }
    case 'model.preflight':
      if (event.notices.length === 0) return null;
      return {
        ts,
        category: 'message',
        label: 'model.preflight',
        args: { status: event.status },
        result: `Before the first turn: ${event.notices.join(' ')}`,
      };
    case 'llm.model_downgrade':
      return {
        ts,
        category: 'message',
        label: 'llm.model_downgrade',
        args: { requestedModel: event.requestedModel, model: event.model, step: event.step },
        result: event.reason,
      };
    case 'steer.applied':
      return {
        ts,
        category: 'message',
        label: 'steer.applied',
        args: { step: event.step, messages: 1 },
        result: 'The person sent direction while the run was working; it reached the next model call.',
      };
    case 'budget.warning':
      return { ts, category: 'message', label: 'run.budget_warning', args: { spentMillicents: event.spentMc, capMillicents: event.capMc }, result: event.text };
    case 'budget.contained':
      return {
        ts,
        category: 'message',
        label: BUDGET_CONTAINED_STEP,
        args: { spentMillicents: event.spentMc, capMillicents: event.capMc, unpricedCalls: event.unpricedCalls },
        result: event.text,
      };
    case 'budget.unpriced':
      return {
        ts,
        category: 'message',
        label: 'run.budget_unpriced',
        args: { model: event.model ?? null },
        result: 'A call had no known price, so the run cap counts only the spend that is priced.',
      };
    case 'stall.recovered':
      return stallTraceStep(event, ts);
    case 'run.retry':
      // The kernel's ONE retry step (PRD 51): always in the trace, the persisted steps and the diagnostics report; whether a surface SHOWS it is the timeline's.
      return {
        ts,
        category: 'message',
        label: 'run.retry',
        args: { step: event.step },
        result: { reason: event.reason, attempt: event.attempt, max: event.max, finishReason: event.finishReason, model: event.model },
      };
    case 'run.routed':
      return {
        ts,
        category: 'message',
        label: 'run.routed',
        args: { step: event.step, route: event.route, score: event.score },
        result: `The run was routed ${event.route} (route score ${event.score}).`,
      };
    case 'finish.close_out_error':
      return {
        ts,
        category: 'message',
        label: 'finish.close_out_error',
        args: { step: event.step, reason: event.reason },
        result: `The run's close-out failed before the finish gate (${event.reason}); the finish went on without it.`,
      };
    case 'run.extension_hook_failed':
      return {
        ts,
        category: 'message',
        label: 'run.extension_hook_failed',
        args: { step: event.step, hook: event.hook },
        result: `A tool-extension hook (${event.hook}) failed: ${event.reason}. The turn went on without it.`,
      };
    case 'context.recall_failed':
      return {
        ts,
        category: 'message',
        label: 'context.recall_failed',
        args: { step: event.step, source: event.source },
        result: `The ${event.source} recall failed: ${event.reason}. The run went on without it.`,
      };
    default:
      return null;
  }
}

/** What a surface does on an event beyond rendering it: the coder re-ask discards the turn it replaces (`brainTurn.ts`). */
export interface SinkReactions {
  coderReask?: (event: Extract<RunEvent, { kind: 'model.coder_reask' }>) => void;
  /**
   * The agent reports anything about the turn that just answered but its re-ask: it goes on with the turn, so the surface records it
   * NOW (`brainTurn.ts`). Returns a promise only while there is a turn to record; the event is rendered after it.
   */
  turnKept?: () => Promise<void> | void;
  /** The run's USD cap stopped it: the reply it settles with is not an answer (`brainSettle.ts`). */
  budgetStop?: (event: Extract<RunEvent, { kind: 'budget.contained' }>) => void;
  /** Events the surface already records itself (the Brain's turn recorder writes the model downgrade): not rendered a second time. */
  recorded?: ReadonlySet<RunEvent['kind']>;
}

/** Where the run's outcome row goes — the host's usage ledger / learned-routing report. */
export type OutcomeReport = (row: RunOutcomeRow) => Promise<unknown> | void;

/**
 * Build the sink over a run cell. `outcome` is told the uniform §8.2 row once, at the end —
 * it is the host's to store; a rejection is the host's to handle, never the run's.
 */
export function brainEventSink(c: RunCell, outcome?: OutcomeReport, on: SinkReactions = {}): EventSink {
  const render = (event: RunEvent): void => {
    if (on.recorded?.has(event.kind)) return;
    // The run's end is reported as contained (`runEndOutcome.ts`), as it always has been.
    if (event.kind === 'budget.contained') {
      noteBudgetContained(c);
      on.budgetStop?.(event);
    }
    // A stall with nothing left to try ends the run on what the model said; why it stopped is the chat's error line (`brainDelivery.ts`).
    if (event.kind === 'stall.recovered' && event.action === 'pause' && event.note) c.error = event.note;
    if (event.kind === 'model.coder_reask' && on.coderReask) return on.coderReask(event);
    const step = traceStepFor(event, nowIso());
    if (step) {
      pushTrace(c, step);
      return;
    }
    // Lifecycle events have no step; the live view still repaints on each of them.
    emit(c);
  };
  return {
    workflow(metric) {
      pushWorkflowSpan(c, workflowSpanEvent(metric));
    },
    emit(event: RunEvent): Promise<void> | void {
      const kept = event.kind === 'model.coder_reask' ? undefined : on.turnKept?.();
      return kept instanceof Promise ? kept.then(() => render(event)) : render(event);
    },
    // The host's report may resolve to anything (a stored id, a response); the sink's contract is
    // `void`, so what it resolves to is dropped here.
    ...(outcome ? { outcome: async (row: RunOutcomeRow): Promise<void> => { await outcome(withHostContext(row, c)); } } : {}),
  };
}

/**
 * The Brain's context pack is empty (`contextSource.ts`): the host's task context reaches the model as the run's turn-context block
 * (`runStore/turnContext.ts`), which the agent never sees. The row's `contextPackTokens` (§8.2) is that block, measured where it was
 * attached (on the latest user message, or in the system prompt when no user message carries it), added to whatever the agent measured (nothing, for an empty pack).
 */
function withHostContext(row: RunOutcomeRow, c: RunCell): RunOutcomeRow {
  const tokens = turnContextTokens(c);
  return tokens > 0 ? { ...row, contextPackTokens: (row.contextPackTokens ?? 0) + tokens } : row;
}
