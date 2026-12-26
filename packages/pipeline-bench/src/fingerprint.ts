/**
 * A run → its consistency fingerprint (spec §6): the ordered stage/operation path with timings stripped, the helpers it
 * engaged, its tool-call sequence, its model turns per role and whether it met the prompt's outcome-based acceptance.
 * Pure: everything is read from the driver's `BenchRun`.
 */

import { parseAskUser } from "@builderforce/agent-loop";
import type { WorkflowMetric } from "@builderforce/agent-run";
import { BENCH_LANES, stageKey, type BenchPrompt, type BenchRun, type BenchToolCall, type Fingerprint } from "./contract.js";
import { samplingByRoleOf } from "./samplingByRole.js";
import { spanKey, stepCheckpointSpans } from "./stepBoundaries.js";
import { toolRankerOf } from "./advertisedTools.js";
import type { StopOutcome } from "./stopTrigger.js";

/** The id's trailing sequence (`<startedAt>:<n>`) orders spans that opened in the same millisecond. */
const sequenceOf = (id: string): number => Number(id.split(":").pop()) || 0;

/** Each span once (its first copy: the opening, or the close when the opening was not delivered), in the order spans opened. */
export function orderedSpans(metrics: readonly WorkflowMetric[]): WorkflowMetric[] {
  const seen = new Map<string, WorkflowMetric>();
  for (const m of metrics) {
    const key = spanKey(m);
    if (!seen.has(key)) seen.set(key, m);
  }
  return [...seen.values()].sort((a, b) => a.startedAt - b.startedAt || sequenceOf(a.id) - sequenceOf(b.id));
}

/**
 * A durable invocation rebinds policy after a saved checkpoint. Compare its logical
 * path with an inline continuation only for the complete, same-run restore pair. A step
 * checkpoint's settle and reopened kernel are left out as well: which crossing a run must
 * make depends on its store, and `stepBoundaryFindings` judges that.
 * The pair is read off the run's OWN spans: a sub-agent's may open between them, or in the same millisecond with a number of its own.
 * Raw spans still drive timings and operation counts.
 */
function logicalSpans(metrics: readonly WorkflowMetric[]): WorkflowMetric[] {
  const ordered = orderedSpans(metrics);
  const lastKernel = lastKernelTicks(ordered);
  const checkpoints = stepCheckpointSpans(ordered, metrics);
  // Each run's own spans, and where each span stands among them.
  const byRun = new Map<string | undefined, WorkflowMetric[]>();
  const ownAt = ordered.map((m) => {
    const own = byRun.get(m.runId) ?? [];
    byRun.set(m.runId, own);
    return own.push(m) - 1;
  });
  const restored = new Set<WorkflowMetric>();
  const path: WorkflowMetric[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const m = ordered[i]!;
    if (m.stage === "start" && !m.operation && m.runId && m.step > 0) {
      const own = byRun.get(m.runId)!;
      const at = ownAt[i]!;
      const settle = own[at - 2], save = own[at - 1], compose = own[at + 1], kernel = own[at + 2];
      if (settle?.stage === "settle" && !settle.operation && save?.operation === "store_save"
        && compose?.stage === "compose" && !compose.operation && kernel?.stage === "kernel" && !kernel.operation
        && kernel.step === m.step
        && [settle, save, m, compose].every(s => s.step === m.step && s.status === "completed")) {
        restored.add(compose);
        continue;
      }
    }
    if (restored.has(m) || checkpoints.has(i) || isTickCheckpoint(m, i, lastKernel)) continue;
    path.push(m);
  }
  return path;
}

/**
 * Where each run's last kernel tick opened, by run id (one entry per run, its sub-agents included). Only a durable store is handed
 * a checkpoint at a yield or a pause; a store that keeps nothing (`RunStore.durable: false`) is handed only the terminal save. So
 * whether a tick's save shows depends on the host's storage, not on the pipeline: see {@link isTickCheckpoint}.
 */
function lastKernelTicks(ordered: readonly WorkflowMetric[]): Map<string | undefined, number> {
  const last = new Map<string | undefined, number>();
  ordered.forEach((m, i) => { if (m.stage === "kernel" && !m.operation) last.set(m.runId, i); });
  return last;
}

/** Whether a later kernel tick of the same run opened after the span at `at`, by opening order: a fast run opens both in one millisecond. */
function reopensAfter(m: WorkflowMetric, at: number, lastKernel: ReadonlyMap<string | undefined, number>): boolean {
  return (lastKernel.get(m.runId) ?? -1) > at;
}

/**
 * A save that a later kernel tick of the same run follows is a tick's checkpoint, and is left out of the compared path. The
 * terminal save, which no kernel follows, stays on every host. Raw spans still drive timings and operation counts, and a save that
 * was skipped is absent from them, never a 0. The durable restore pair above reads the save off the ordered spans, so it is matched
 * before the save is dropped.
 */
function isTickCheckpoint(m: WorkflowMetric, at: number, lastKernel: ReadonlyMap<string | undefined, number>): boolean {
  return m.stage === "settle" && m.operation === "store_save" && reopensAfter(m, at, lastKernel);
}

/**
 * How many non-terminal settles of a store that SAYS it is durable have no completed `store_save`. The path drops tick saves
 * whatever the store, so without this a durable host that lost them (a broken save rule, a save that failed or never closed) would
 * match a correct one, and its resume would break unseen. A settle is read off its CLOSED span, which carries the store's
 * durability; only `durable: 1` is judged. A span without that counter (an older recording) is not, and neither is `durable: 0`: a
 * store wrongly flagged so is caught by {@link ownerStoreKeepsNothing} against what its surface declares. A settle is non-terminal
 * when a later kernel tick of the same run opens after it; its save is the completed `store_save` the same run opened inside it, before its next settle. A step
 * number does not tell them apart: the last checkpoint and the terminal settle share one, and so do a parked call's.
 */
export function missingDurableSaves(metrics: readonly WorkflowMetric[]): number {
  const ordered = orderedSpans(metrics);
  const lastKernel = lastKernelTicks(ordered);
  const openedAt = new Map(ordered.map((m, i) => [spanKey(m), i]));
  const completedSaves = new Set(metrics.filter((m) => m.operation === "store_save" && m.status === "completed").map(spanKey));
  const lastSettle = new Map<string | undefined, string>();
  const saved = new Set<string | undefined>();
  for (const m of ordered) {
    if (m.stage === "settle" && !m.operation) lastSettle.set(m.runId, spanKey(m));
    else if (completedSaves.has(spanKey(m))) saved.add(lastSettle.get(m.runId));
  }
  let missing = 0;
  for (const m of metrics) {
    if (m.stage !== "settle" || m.operation || m.status === "running" || m.counters?.durable !== 1) continue;
    const key = spanKey(m);
    if (reopensAfter(m, openedAt.get(key)!, lastKernel) && !saved.has(key)) missing += 1;
  }
  return missing;
}

/**
 * Whether the owner run's store says it keeps nothing: any of the run's OWN settle spans carries `durable: 0`. The terminal settle
 * carries the counter too, so one tick is enough. A sub-agent's settles are left out, since its store is its own, and an absent
 * counter (an older recording, a span still running) is never read as 0.
 */
export function ownerStoreKeepsNothing(metrics: readonly WorkflowMetric[]): boolean {
  return metrics.some((m) => m.stage === "settle" && !m.operation && !m.depth && !m.parentRunId && m.counters?.durable === 0);
}

/** `stage` or `stage:operation` per span, timings stripped; a step repeated back to back (one per kernel turn) counts once. */
export function stagePath(metrics: readonly WorkflowMetric[]): string[] {
  // Concurrent children can interleave differently on each run. Keep every lane
  // and its own ordering, using the same canonical numbering as tool calls.
  const last = new Map<string, string>();
  return laneSequence(logicalSpans(metrics).flatMap((m, ordinal) => {
    const name = stageKey(m.stage, m.operation);
    const lane = (m.depth || m.parentRunId) && m.runId ? m.runId : "";
    if (last.get(lane) === name) return [];
    last.set(lane, name);
    return [{ ordinal, name, ...(lane ? { lane } : {}) }];
  }));
}

/**
 * A span of the run's deterministic finish: the surface's close-out (`close_out`) or a verified reply's whole decision
 * (`verified_reply`, recorded as `close_out` before it had its own name), so a fingerprint reads the same across that rename.
 */
export function isDeterministicFinishSpan(operation: string | undefined): boolean {
  return operation === "close_out" || operation === "verified_reply";
}

/** Who answered: the prefetch gate, the memory answer, or the kernel. */
export function answeredBy(run: Pick<BenchRun, "workflow">): "prefetch" | "memory" | "kernel" {
  if (run.workflow.some((m) => m.operation === "answered_prefetch")) return "prefetch";
  if (run.workflow.some((m) => m.operation === "answered_memory")) return "memory";
  return "kernel";
}

export const totalTurns = (turns: Readonly<Record<string, number>>): number => Object.values(turns).reduce((sum, n) => sum + n, 0);

/** The run says it was stopped (cancelled), not that it failed: its outcome row, a cancelled span or the `user_stop` span. */
export function reportsStopped(run: Pick<BenchRun, "workflow" | "outcomeRow">): boolean {
  return run.outcomeRow?.cancelled === true || run.workflow.some((m) => m.status === "cancelled" || m.operation === "user_stop");
}

/**
 * Why a `stop` prompt's run fails the Stop: the abort must have fired; no model request may follow it; no tool may run that
 * the model had not asked for before it (an orphan execution); and the run reports stopped/cancelled, not an error.
 */
export function stopFailures(run: BenchRun, stop: StopOutcome | undefined): string[] {
  if (!stop?.aborted) return ["the Stop never fired"];
  const failures: string[] = [];
  if (stop.requestsAfterAbort > 0) failures.push(`${stop.requestsAfterAbort} model request(s) after Stop`);
  if (run.toolCalls.length > stop.toolCallsAtAbort) failures.push(`${run.toolCalls.length - stop.toolCallsAtAbort} tool execution(s) after Stop`);
  if (run.error) failures.push(`reported an error after Stop: ${run.error}`);
  else if (!reportsStopped(run)) failures.push("did not report stopped/cancelled");
  return failures;
}

/**
 * Why a run fails its prompt's acceptance; empty ⇒ accepted. Outcome-based: tools used, required text, verify, who answered —
 * and for a `stop` prompt, the Stop rule ({@link stopFailures}) instead of the error check.
 */
export function acceptanceFailures(prompt: BenchPrompt, run: BenchRun, stop?: StopOutcome): string[] {
  if (prompt.stop) return [...stopFailures(run, stop), ...outcomeFailures(prompt, { ...run, error: undefined })];
  return outcomeFailures(prompt, run);
}

function outcomeFailures(prompt: BenchPrompt, run: BenchRun): string[] {
  const failures: string[] = [];
  if (run.error) failures.push(`run failed: ${run.error}`);
  if (!prompt.stop && parseAskUser(run.outcomeText)) failures.push("awaiting user input instead of a completed answer");
  const used = new Set(run.toolCalls.map((c) => c.name));
  for (const tool of prompt.accept.tools ?? []) if (!used.has(tool)) failures.push(`tool '${tool}' was not used`);
  for (const text of prompt.accept.finalIncludes ?? []) if (!run.outcomeText.includes(text)) failures.push(`answer lacks '${text}'`);
  if (prompt.accept.verify && run.verified !== true) failures.push(`verify '${prompt.accept.verify}' did not pass`);
  const by = answeredBy(run);
  if (prompt.expect.answeredBy && prompt.expect.answeredBy !== by) failures.push(`answered by ${by}, expected ${prompt.expect.answeredBy}`);
  const turns = totalTurns(run.modelTurns);
  if (prompt.expect.maxModelTurns !== undefined && turns > prompt.expect.maxModelTurns) failures.push(`${turns} model turns, at most ${prompt.expect.maxModelTurns} expected`);
  return failures;
}

/** A surface's tool names (`surfaceProfile.json` `toolNames`: canonical → the surface's own name). */
export type ToolNames = Readonly<Record<string, string>>;

/**
 * The run with each tool call, and each turn's advertised tool names, renamed from the surface's own name to the canonical one,
 * so acceptance and consistency compare one vocabulary.
 */
export function canonicalRun(run: BenchRun, toolNames: ToolNames | undefined): BenchRun {
  const canonical = new Map(Object.entries(toolNames ?? {}).map(([name, own]) => [own, name]));
  if (!canonical.size) return run;
  const rename = (name: string): string => canonical.get(name) ?? name;
  return {
    ...run,
    toolCalls: run.toolCalls.map((c) => (canonical.has(c.name) ? { ...c, name: rename(c.name) } : c)),
    ...(run.turns ? { turns: run.turns.map((t) => (t.tools ? { ...t, tools: t.tools.map(rename) } : t)) } : {}),
  };
}

/**
 * The run's tool-call sequence, compared PER LANE: the run's own calls in order, then its sub-agents' lanes, each of their calls
 * named `child:<k>/<tool>`. Calls of different lanes interleave by timing, not by the pipeline's path, so they are never pooled
 * into one order. The sub-agents are compared as a MULTISET: children spawned in parallel are numbered in whatever order each
 * surface starts them, so their per-lane sequences are sorted canonically and renumbered `child:0…` before comparison, and a
 * `child:0`/`child:1` swap is not a difference. The owner's own lane keeps its order.
 */
export function laneSequence(calls: readonly BenchToolCall[]): string[] {
  const ordered = [...calls].sort((a, b) => a.ordinal - b.ordinal);
  const byLane = new Map<string, string[]>();
  for (const call of ordered) if (call.lane) byLane.set(call.lane, [...(byLane.get(call.lane) ?? []), call.name]);
  const children = [...byLane.values()].map((names) => JSON.stringify(names)).sort().map((names) => JSON.parse(names) as string[]);
  return [
    ...ordered.filter((call) => !call.lane).map((call) => call.name),
    ...children.flatMap((names, k) => names.map((name) => `${BENCH_LANES.child(k)}/${name}`)),
  ];
}

/** Compare changes of route within each lane. Retrying on the same model costs
 * another turn (reported and gated separately) but makes no routing transition. */
function routeSequence(turns: NonNullable<BenchRun["turns"]>): string[] {
  const last = new Map<string | undefined, string>();
  return laneSequence(turns.flatMap((turn, ordinal) => {
    const name = [turn.role, turn.route].join("/");
    if (last.get(turn.lane) === name) return [];
    last.set(turn.lane, name);
    return [{ ordinal, lane: turn.lane, name }];
  }));
}

/** The run's fingerprint, read in canonical tool names (`toolNames`) before acceptance and consistency. */
export function fingerprint(prompt: BenchPrompt, surfaceRun: BenchRun, stop?: StopOutcome, toolNames?: ToolNames): Fingerprint {
  const run = canonicalRun(surfaceRun, toolNames);
  const missing = missingDurableSaves(run.workflow);
  const derived: Fingerprint["helpers"] = {
    prefetchVerdict: answeredBy(run) === "prefetch" ? "ANSWER" : run.helpers?.prefetchVerdict,
    memoryVerdict: answeredBy(run) === "memory" ? "hit" : run.helpers?.memoryVerdict,
    deterministicFinish: run.workflow.some((m) => isDeterministicFinishSpan(m.operation)),
    // D4: the temperature each role asked with, read off the recorded turns (a surface's own report of it is overridden).
    samplingByRole: samplingByRoleOf(run.turns) ?? run.helpers?.samplingByRole,
    // D2, in canonical names: whether every turn's advertised order agrees (compared), and what the first tool-carrying turn
    // advertised (count, ordered hash, sorted set; informational, since catalogs differ by surface by design).
    ...toolRankerOf(run.turns),
  };
  const helpers = Object.fromEntries(
    Object.entries({ ...run.helpers, ...derived }).filter(([, value]) => value !== undefined),
  ) as Fingerprint["helpers"];
  return {
    surface: run.surface,
    promptId: prompt.id,
    path: stagePath(run.workflow),
    ...(run.turns?.some(turn => turn.route) ? { routes: routeSequence(run.turns) } : {}),
    helpers,
    toolSequence: laneSequence(run.toolCalls),
    modelTurns: { ...run.modelTurns },
    accepted: acceptanceFailures(prompt, run, stop).length === 0,
    ...(missing > 0 ? { missingDurableSaves: missing } : {}),
  };
}
