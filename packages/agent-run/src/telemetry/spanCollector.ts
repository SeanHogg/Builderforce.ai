/**
 * telemetry/spanCollector — the run carries its OWN finished workflow spans (pipeline-bench §7, "span collector carried in run
 * state"). Every span the run emits goes through the run's event sink; this wraps that sink ONCE per host invocation so each span
 * that CLOSES is also appended, as a {@link CompactSpan} (registry ids and numbers only), to `RunState.spans`. The list rides every
 * checkpoint (`checkpointSnapshot` copies it) and is delivered once, in the final outcome payload (`runTrace.ts`).
 *
 * - Bounded: past {@link MAX_TRACE_SPANS} one span is counted in `spansDropped` for each that closes, and nothing throws. A stage
 *   span that covers its whole stage takes the place of the latest operation kept, if there is one ({@link appendSpan}): a run in
 *   one kernel loop closes its only `kernel` span last.
 * - Own spans only: a sub-agent that shares the sink emits under its own run id / depth and is not collected here.
 * - Measured hosts only: a sink with no `workflow` measures no spans (`beginWorkflowStage` is a no-op there), so the run carries
 *   no trace and reports it unmeasured. The sink is returned unchanged in that case.
 * - Spans that close before the state exists (`route`, `start`) wait in a small buffer until {@link SpanCollection.attach}.
 * - ONE trace on every host: the settle of a tick that does NOT end the run (a yield, a pause, a resumable exception) is never
 *   collected. A durable host saves its checkpoint before that settle's spans close, so they could never ride its trace; a host
 *   that continues the live state (a pause answered in place) drops them here too, by the same rule ({@link openSettle} / {@link decideSettle} / {@link closeSettle}). Nor is
 *   anything that closes after such a settle and before the next tick begins (the state is marked between ticks).
 */
import { MAX_TRACE_SPANS, compactSpansOf, type CompactSpan } from '@builderforce/learned-routing';
import type { EventSink, RunState } from '../contract.js';
import { isModelSpan, operationScopeOf } from './workflowRegistry.js';
import { workflowDepthOf, type WorkflowMetric, type WorkflowScope } from './workflowMetrics.js';

export interface SpanCollection {
  /** The sink the run emits through: the host's own, plus the collector when the host measures spans. */
  events: EventSink;
  /**
   * A tick begins (`runTick`, on every host): what closes from here on is that tick's, so the between-ticks mark a non-terminal
   * settle left on the live state is cleared. A run whose store keeps nothing takes all its steps in one tick; one on a durable store
   * takes a tick per step (`openRun`). The first tick after {@link attach} is the attaching invocation's own; every later tick of the
   * same live state (with no second `prepareAgent`) counts one more invocation, as a re-entry in a new process does, so a
   * per-invocation stage (`kernel`) is held to one span per tick wherever the ticks ran.
   */
  tick(): void;
  /**
   * Bind the run's live state (once per invocation): restores its saved spans, counts the invocation, flushes the buffer.
   * `resumed`: the state came from a checkpoint (`input.resume`), so one that lacks the span fields predates them.
   */
  attach(state: RunState, resumed?: boolean): void;
}

/** One closed metric as a compact span, timed from `origin` (epoch ms); null for an opening or an untimed span. */
export function compactSpanFrom(metric: WorkflowMetric, origin: number): CompactSpan | null {
  if (metric.status === 'running' || metric.durationMs === undefined) return null;
  const span: CompactSpan = { stage: metric.stage, ms: metric.durationMs, startedAt: Math.max(0, metric.startedAt - origin), step: metric.step };
  if (metric.operation) span.op = metric.operation;
  if (isModelSpan(metric.operation)) span.model = true;
  return span;
}

/**
 * The span lists this module built (and so already holds valid, capped): a live state's own list is re-bound as it is,
 * and only a list that came back through a store (JSON, a structured clone) is validated again at attach.
 */
const builtLists = new WeakSet<CompactSpan[]>();

/** A new, empty list this module vouches for. */
function builtList(spans: CompactSpan[] = []): CompactSpan[] {
  builtLists.add(spans);
  return spans;
}

/** A stage's own span that closes once per run or per invocation: it covers the operations inside it, and closes after them. */
function coversItsStage(span: CompactSpan): boolean {
  if (span.op) return false;
  const per = operationScopeOf(span.stage);
  return per === 'run' || per === 'invocation';
}

/**
 * Append one span to the run's list. Once the list is full one span is counted dropped: this one, or, when it covers its stage, the
 * latest operation kept, whose place it takes. Never throws.
 */
export function appendSpan(target: RunState, span: CompactSpan): void {
  const spans = target.spans ?? (target.spans = builtList());
  if (spans.length < MAX_TRACE_SPANS) { spans.push(span); return; }
  target.spansDropped = (target.spansDropped ?? 0) + 1;
  if (!coversItsStage(span)) return;
  let operation = spans.length - 1;
  while (operation >= 0 && !spans[operation]!.op) operation -= 1;
  if (operation < 0) return;
  spans.splice(operation, 1);
  spans.push(span);
}

/**
 * The settle a state is in, while it is in one: `held` until the settle knows whether it ends the run (its settle-stage spans
 * wait), then `final` (they are the run's). A settle that does NOT end the run marks the state between ticks instead.
 */
type SettleMode = { held: CompactSpan[] } | 'final';
const settling = new WeakMap<RunState, SettleMode>();

/**
 * States between ticks: a non-terminal settle decided, and the next tick has not begun yet. A durable host saved its
 * checkpoint at that settle, so nothing that closes after it (the rest of that settle, its own stage span, openRun's `settled`
 * close-out after a pause, a host's `host_settle`) can ride its trace; an in-process host drops the same spans here, with no
 * per-host branch. The next tick clears the mark ({@link SpanCollection.attach} on a re-entry, then {@link SpanCollection.tick}).
 */
const betweenTicks = new WeakSet<RunState>();

/** A settle begins: its settle-stage spans wait until {@link decideSettle}. */
export function openSettle(state: RunState): void {
  settling.set(state, { held: [] });
}

/**
 * The settle knows whether it ENDS the run: a terminal settle keeps what waited and what follows; any other drops what waited
 * and marks the state between ticks, so every span that closes before the next tick begins is dropped too.
 */
export function decideSettle(state: RunState, terminal: boolean): void {
  const mode = settling.get(state);
  if (mode === undefined) return;
  if (!terminal) {
    settling.delete(state);
    betweenTicks.add(state);
    return;
  }
  if (typeof mode === 'object') for (const span of mode.held) appendSpan(state, span);
  settling.set(state, 'final');
}

/** The settle (and its own stage span) is over. */
export function closeSettle(state: RunState): void {
  settling.delete(state);
}

/** Keep one span on the state, unless the state is between ticks, or it is a settle-stage span of a settle still waiting. */
function keep(state: RunState, span: CompactSpan): void {
  if (betweenTicks.has(state)) return;
  const mode = span.stage === 'settle' ? settling.get(state) : undefined;
  if (mode !== undefined && mode !== 'final') { mode.held.push(span); return; }
  appendSpan(state, span);
}

/** The run's own spans: the scope's run id, entry point and depth (a child shares the sink, never the run id or depth). */
function ownedBy(scope: WorkflowScope): (metric: WorkflowMetric) => boolean {
  const depth = workflowDepthOf(scope.depth);
  return (m) => m.runId === scope.runId && m.entryPoint === scope.entryPoint && m.depth === depth;
}

export function collectSpans(events: EventSink, scope: WorkflowScope, now: () => number = Date.now): SpanCollection {
  const forward = events.workflow;
  if (!forward) return { events, tick: () => {}, attach: () => {} };
  const owned = ownedBy(scope);
  const pending: WorkflowMetric[] = [];
  let target: RunState | undefined;
  // The attaching invocation counted itself; its first tick is that invocation, not one more.
  let attachedTick = false;
  // A checkpoint that predates span collection: nothing is collected, and nothing is buffered either.
  let disabled = false;
  const record = (metric: WorkflowMetric): void => {
    if (disabled || metric.status === 'running' || !owned(metric)) return;
    if (!target) {
      // Only `route` / `start` close before the state exists; the bound keeps a misbehaving caller from growing it.
      if (pending.length < MAX_TRACE_SPANS) pending.push(metric);
      return;
    }
    const span = compactSpanFrom(metric, target.spansStartedAt ?? metric.startedAt);
    if (span) keep(target, span);
  };
  const wrapped: EventSink = {
    emit: (event, meta) => events.emit(event, meta),
    ...(events.outcome ? { outcome: (row) => events.outcome?.(row) } : {}),
    workflow: (metric) => {
      // A span the collector could not keep is REPORTED as dropped on the run's trace; it still reaches the host below.
      try { record(metric); } catch { if (target) target.spansDropped = (target.spansDropped ?? 0) + 1; }
      return forward.call(events, metric);
    },
  };
  return {
    events: wrapped,
    tick() {
      if (!target) return;
      if (attachedTick) attachedTick = false;
      else target.invocations = (target.invocations ?? 0) + 1;
      betweenTicks.delete(target);
    },
    attach(state, resumed = false) {
      // A checkpoint written before runs carried spans (resumed, or past step 0, yet lacking the list or the invocation count):
      // what it did before was never measured, so a trace of only what follows would look complete and is not. Such a run collects
      // NOTHING, buffers nothing more, and delivers no trace (even one parked at step 0).
      if ((resumed || state.step > 0) && (state.spans === undefined || state.invocations === undefined)) {
        disabled = true;
        pending.length = 0;
        return;
      }
      // A new invocation: what closes from here on is this tick's, so the between-ticks mark a non-terminal settle left is cleared.
      betweenTicks.delete(state);
      target = state;
      attachedTick = true;
      if (!(state.spans && builtLists.has(state.spans))) {
        // A list that came back through a store: an entry that does not hold (or one past the cap) is not kept, and is COUNTED
        // as dropped, never silently lost. The live run appends to its own copy, so the saved checkpoint stays as it was saved.
        const saved: unknown[] = Array.isArray(state.spans) ? state.spans : [];
        const kept = compactSpansOf(saved) ?? [];
        if (kept.length < saved.length) state.spansDropped = (state.spansDropped ?? 0) + saved.length - kept.length;
        state.spans = builtList(kept);
      }
      state.spansStartedAt ??= pending[0]?.startedAt ?? now();
      state.invocations = (state.invocations ?? 0) + 1;
      for (const metric of pending.splice(0)) {
        const span = compactSpanFrom(metric, state.spansStartedAt);
        if (span) appendSpan(state, span);
      }
    },
  };
}
