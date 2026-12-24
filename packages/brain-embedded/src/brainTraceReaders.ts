/**
 * Pure readers over a recorded Brain trace (split out of `brainTriage.ts`, which re-exports every name here): the loop's
 * stall / failover / stream-retry self-diagnosis steps, narrated-tool signals, memory-answered turns, the models and account that
 * served a run, unresolved BYO providers, failing app diagnostics and the memory-usage summary.
 */
import { REMEMBER_FACT_TOOLS } from '@builderforce/agent-tools';
import { isOwnModelRef } from '@builderforce/model-artifact';
import { STOPPED_TURN_STEP } from './stoppedTurn';
import { FAILOVER_SEPARATOR } from './runStore/gatewayRoutingTrace';
import { isFailedToolResult } from './toolFailure';
import type { BrainTraceEvent } from './brainTraceEvent';

/**
 * The loop's own self-diagnosis steps, by label. These are what turn "nine turns, zero
 * tool calls" from a mystery into a narrative: the loop SAW the stall, re-prompted, and
 * (optionally) switched models. They are persisted durably by the run store, so a
 * reopened chat still reports them.
 */
const LOOP_STEP = {
  recovery: 'loop.recover_announced_tool_call',
  failover: 'loop.model_failover',
  unrecovered: 'loop.stall_unrecovered',
} as const;

/** How many times this run re-prompted a model that announced a call without making one. */
export function stallRecoveriesInTrace(events: BrainTraceEvent[]): number {
  return events.filter((e) => e.label === LOOP_STEP.recovery).length;
}

/** How many times this run switched MODELS because one wouldn't emit tool calls. */
export function modelFailoversInTrace(events: BrainTraceEvent[]): number {
  return events.reduce((count, event) => {
    if (event.label === LOOP_STEP.failover) return count + 1;
    if (event.label !== 'llm.complete') return count;
    const value = (event.args as { failovers?: unknown } | undefined)?.failovers;
    return count + (typeof value === 'string' ? value.split(FAILOVER_SEPARATOR).filter((part) => part.trim()).length : 0);
  }, 0);
}

/** True when the stall survived every recovery AND every failover this run. */
export function stallUnrecoveredInTrace(events: BrainTraceEvent[]): boolean {
  return events.some((e) => e.label === LOOP_STEP.unrecovered);
}

/**
 * True when a re-prompt actually WORKED: a tool step ran after the last one.
 *
 * "Not given up" is not the same fact. The loop only records `stall_unrecovered` when a
 * stall survives the whole budget; a model whose last narration slips past the stall
 * detector ends the run as a "final answer" with budget to spare. Chat #105 did exactly
 * that — two re-prompts, zero tool calls — and the report said "recovered".
 */
export function stallRecoveredInTrace(events: BrainTraceEvent[]): boolean {
  let lastRecovery = -1;
  events.forEach((e, i) => { if (e.label === LOOP_STEP.recovery) lastRecovery = i; });
  return lastRecovery >= 0 && events.slice(lastRecovery + 1).some((e) => e.category === 'tool');
}

/** Models whose stream broke mid-turn (a loop, a dropped connection) and whose turn was retried on another. */
export function streamRetriesInTrace(events: BrainTraceEvent[]): string[] {
  return events
    .filter((e) => e.label === 'llm.stream_interrupted')
    .map((e) => {
      const model = (e.args as { model?: unknown } | undefined)?.model;
      return typeof model === 'string' && model ? model : 'unknown model';
    });
}

/**
 * Tools the model WROTE OUT by name on a turn that made no call, which it had never been
 * advertised — recorded per-turn by the run loop (only it holds both halves).
 *
 * This is the signal that separates two failures the old report collapsed into one
 * "the model won't emit tool calls, try another":
 *   - the model narrated a tool it COULD see  ⇒ genuinely a model/provider fault;
 *   - the model narrated a tool it could NOT see ⇒ our per-turn tool selection dropped
 *     the tool the prompt told it to call, and no model can emit a call for a function
 *     it was never given. Swapping models does nothing.
 * De-duplicated, first-seen order.
 */
export function narratedUnadvertisedInTrace(events: BrainTraceEvent[]): string[] {
  const seen: string[] = [];
  for (const ev of events) {
    const raw = (ev.args as { narratedUnadvertised?: unknown } | undefined)?.narratedUnadvertised;
    if (!Array.isArray(raw)) continue;
    for (const n of raw) {
      if (typeof n === 'string' && n && !seen.includes(n)) seen.push(n);
    }
  }
  return seen;
}

/**
 * A TOOL turn the model answered IN PROSE with zero tool calls: the turn was handed
 * tools, wanted one, but replied with text instead of a structured call — and nothing
 * downstream ran. Recorded per-turn by the run loop as `answeredInProse` (only it holds
 * both the turn's text and the exact tool set it was offered).
 *
 * This is the turn-level twin of {@link narratedUnadvertisedInTrace}: that one names a
 * tool the selection dropped (our fault), while this one flags a turn that HAD tools and
 * still answered in prose (a model/provider fault — the model is describing work instead
 * of doing it). A run made of these used to score "healthy": no errors, no truncation,
 * no context pressure — while accomplishing nothing.
 */
export function answeredInProseInTrace(events: BrainTraceEvent[]): boolean {
  return events.some(
    (ev) => (ev.args as { answeredInProse?: unknown } | undefined)?.answeredInProse === true,
  );
}

/** One turn the memory-first short-circuit answered — the LLM was never called. */
export interface MemoryAnsweredTurn {
  /** `evermind` = the project's SSM GENERATED the reply; `qa-cache` = a stored answer was replayed;
   *  `symbol-index` = the host answered "where is X defined?" from its definition index;
   *  `deterministic` = another PreFetch ANSWER action (named by {@link actionId}). */
  source: 'evermind' | 'qa-cache' | 'symbol-index' | 'deterministic';
  /** The PreFetch action that answered (`deterministic` source only). */
  actionId?: string;
  /** Evermind head version that served it (evermind source only). */
  version?: number;
  /** WHICH project's Evermind served it — a project can target several heads. */
  projectId?: number;
}

/** The PreFetch action that answers "where is X defined?" from the symbol index. */
const SYMBOL_ANSWER_ACTION = 'symbols.where-defined';

/**
 * Turns the memory-first short-circuit answered, taken from the run loop's own
 * `evermind.answer` / `memory.answer` recall steps (`result.skippedLlm`).
 *
 * Without this the report is actively MISLEADING: a memory-answered turn has zero
 * `llm` turns and zero tool steps, which reads exactly like "the model refused to
 * emit tool calls" — and the prescribed remedy ("try a different model") cannot
 * help, because no model ran. Naming it turns an unexplained blank run into the
 * one-line answer: memory replied instead of the model.
 */
export function memoryAnswersInTrace(events: BrainTraceEvent[]): MemoryAnsweredTurn[] {
  const out: MemoryAnsweredTurn[] = [];
  for (const ev of events) {
    if (ev.category !== 'recall') continue;
    const r = ev.result as { source?: unknown; skippedLlm?: unknown; version?: unknown; evermindProjectId?: unknown; route?: unknown } | undefined;
    // A PreFetch ANSWER (`prefetchGate.ts`) is labelled with its action id and carries `route`.
    const prefetched = r?.route === 'answer';
    if (!prefetched && ev.label !== 'evermind.answer' && ev.label !== 'memory.answer' && ev.label !== 'symbols.answer') continue;
    if (r?.skippedLlm !== true) continue;
    const symbolIndex = r.source === 'symbol-index' || r.source === SYMBOL_ANSWER_ACTION;
    out.push({
      source: r.source === 'evermind' ? 'evermind' : symbolIndex ? 'symbol-index' : prefetched ? 'deterministic' : 'qa-cache',
      ...(prefetched && !symbolIndex && typeof r.source === 'string' ? { actionId: r.source } : {}),
      ...(typeof r.version === 'number' ? { version: r.version } : {}),
      ...(typeof r.evermindProjectId === 'number' ? { projectId: r.evermindProjectId } : {}),
    });
  }
  return out;
}

/**
 * An `evermind/…` (or project-/tenant-pinned) model id means a tenant's own
 * Evermind artifact answered the turn rather than a stock pool model. The ONE rule is the
 * ref grammar's `isOwnModelRef` (`@builderforce/model-artifact`); this keeps the Brain's name.
 */
export function isEvermindModel(model: string): boolean {
  return isOwnModelRef(model);
}

/**
 * The distinct models the gateway ACTUALLY used across a run, read from the `llm`
 * trace events (brainRunStore records the resolved model in `args.model`). First-
 * seen order, so a mid-run failover swap stays visible. The placeholder `default`
 * (caller pinned nothing ⇒ gateway auto-selected, and it reported no model) is
 * dropped so it never masquerades as a real model id. A user Stop counts too: the
 * model it cut off streamed, even though that turn never completed.
 */
export function modelsUsedInTrace(events: BrainTraceEvent[]): string[] {
  const seen: string[] = [];
  for (const ev of events) {
    if (ev.category !== 'llm' && ev.category !== 'error' && ev.label !== STOPPED_TURN_STEP) continue;
    const m = (ev.args as { model?: unknown } | undefined)?.model;
    if (typeof m === 'string' && m && m !== 'default' && !seen.includes(m)) seen.push(m);
  }
  return seen;
}

/**
 * Which account served the run, from the `account` the loop recorded per `llm`
 * step (the gateway's `x-builderforce-account`). Last-seen wins so a mid-run swap
 * is reflected. Undefined when the gateway reported none. Values: `own` (tenant's
 * connected frontier account) · `shared` (shared pool, nothing connected) ·
 * `shared_byo_unused` (shared pool DESPITE a connected account).
 */
export function accountUsedInTrace(events: BrainTraceEvent[]): string | undefined {
  let account: string | undefined;
  for (const ev of events) {
    if (ev.category !== 'llm') continue;
    const a = (ev.args as { account?: unknown } | undefined)?.account;
    if (typeof a === 'string' && a) account = a;
  }
  return account;
}

/**
 * Connected-BYO providers the gateway could NOT resolve on any turn (from
 * `x-builderforce-byo-unresolved`) — e.g. a connected Claude subscription whose
 * token expired, so the run silently used the shared pool instead of the tenant's
 * own Opus. Union across turns, first-seen order. Empty when everything resolved.
 * This is the signal that turns a mysterious weak-model run into "reconnect your
 * Claude account" — the exact context a "should have used Opus" triage lacked.
 */
export function byoUnresolvedInTrace(events: BrainTraceEvent[]): string[] {
  const seen: string[] = [];
  for (const ev of events) {
    if (ev.category !== 'llm') continue;
    const raw = (ev.args as { byoUnresolved?: unknown } | undefined)?.byoUnresolved;
    if (typeof raw !== 'string' || !raw) continue;
    for (const p of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!seen.includes(p)) seen.push(p);
    }
  }
  return seen;
}

/**
 * How many build/runtime failures the run's LAST diagnostics read reported.
 *
 * Chat #129 triaged "No failure signal … Nothing here needs triaging" over a run whose
 * `canvas_read_build_diagnostics` had just answered `failures: 6` — the user's app was
 * throwing on render, the model had rewritten the same file twice to fix it, and the
 * report called it healthy because every TOOL CALL had succeeded. A diagnostics read
 * that succeeds in reporting a broken app is not a tool error, so `errors` never saw it.
 *
 * Read by the result's SHAPE (`{ failures: number }` alongside a `report` or a clean
 * zero), not a tool name, so any host's diagnostics tool counts. Only the last read
 * matters: a later clean one means the run fixed what the earlier one found.
 */
export function unresolvedAppFailuresInTrace(events: BrainTraceEvent[]): number {
  let last = 0;
  for (const ev of events) {
    if (ev.category !== 'tool' || ev.isError) continue;
    const r = ev.result;
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const o = r as { failures?: unknown; report?: unknown };
    if (typeof o.failures !== 'number') continue;
    if (o.failures > 0 && typeof o.report !== 'string') continue;
    last = o.failures;
  }
  return last;
}

/** What this run asked of BuilderForce memory, from the trace — not the project's inventory. */
export interface MemoryUsageSummary {
  /** Evermind recall steps, including a recorded miss (count 0). */
  evermindRecalls: number;
  /** Items those recalls returned. */
  evermindItems: number;
  /** Prompt tokens the injected recall block added, when the step recorded them. */
  evermindPromptTokens: number;
  learnSteps: number;
  reconcileSteps: number;
  /** `recall_facts` calls — the shared project-facts store. */
  factsRead: number;
  /** `remember_fact` calls. */
  factsWritten: number;
}

const MEMORY_READ_TOOLS = new Set(['recall_facts', 'builtin_recall_facts']);

export function memoryUsageInTrace(events: BrainTraceEvent[]): MemoryUsageSummary {
  const out: MemoryUsageSummary = {
    evermindRecalls: 0,
    evermindItems: 0,
    evermindPromptTokens: 0,
    learnSteps: 0,
    reconcileSteps: 0,
    factsRead: 0,
    factsWritten: 0,
  };
  for (const ev of events) {
    if (ev.category === 'recall' && ev.label === 'evermind.recall') {
      out.evermindRecalls += 1;
      const result = ev.result;
      if (result && typeof result === 'object') {
        const count = (result as { count?: unknown }).count;
        if (typeof count === 'number') out.evermindItems += count;
        const tokens = (result as { blockTokens?: unknown }).blockTokens;
        if (typeof tokens === 'number') out.evermindPromptTokens += tokens;
      }
    } else if (ev.category === 'learn') {
      out.learnSteps += 1;
    } else if (ev.category === 'reconcile') {
      out.reconcileSteps += 1;
    } else if (ev.category === 'tool' && !ev.isError && !isFailedToolResult(ev.result)) {
      if (MEMORY_READ_TOOLS.has(ev.label)) out.factsRead += 1;
      if (REMEMBER_FACT_TOOLS.has(ev.label)) out.factsWritten += 1;
    }
  }
  return out;
}

export function formatMemoryUsage(m: MemoryUsageSummary): string {
  const used = m.evermindRecalls + m.learnSteps + m.reconcileSteps + m.factsRead + m.factsWritten;
  if (used === 0) {
    return 'BuilderForce memory: none recorded in this run — no Evermind recall step, no learn/reconcile, no recall_facts/remember_fact. A recall the loop did not trace is indistinguishable from one that never ran.';
  }
  const tok = m.evermindPromptTokens > 0 ? `, ~${m.evermindPromptTokens.toLocaleString('en-US')} prompt tok` : '';
  return (
    `BuilderForce memory: Evermind recalls ${m.evermindRecalls} (${m.evermindItems} item(s)${tok})`
    + ` · learn steps ${m.learnSteps} · reconcile ${m.reconcileSteps}`
    + ` · project-fact reads ${m.factsRead} · project-fact writes ${m.factsWritten}`
  );
}
