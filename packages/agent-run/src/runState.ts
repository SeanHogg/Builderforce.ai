/**
 * The state a run carries across a step boundary: a fresh run's, a resumed run's, the
 * transcript read back out of it, and the two facts the turns record into it.
 */

import { initialRunPolicy, reviewPhaseModel, type RunPolicyState } from "@builderforce/run-policy";
import type { ParsedToolCall } from "@builderforce/agent-loop";
import { changedFilesOfCall, isDirectWriteTool, namedWritePathsOf } from "@builderforce/agent-tools/run-guards";
import type { ReadCoverageState, RunMessage, RunPolicy, RunState, RunTask } from "./contract.js";
import { initialFinishGateState } from "./policy/finish/gates.js";
import { initialModelRunState } from "./policy/model/index.js";
import { resumeTally, type RunTally } from "./telemetry/runTally.js";
import { planWork } from "./workPlan.js";
import { planSpecValidation } from "./policy/verify/specValidation.js";

/** Admission sizing and execution must plan the same work before the first model call. */
export function planOpeningWork(state: RunState, task: RunTask) {
  if (task.assignedWork?.length) state.work = planWork(task.assignedWork);
  if (/^\s*\/improve\s+\S/.test(task.request ?? task.prompt)) state.improvement ??= {};
  const validation = planSpecValidation(task);
  if (validation) state.specValidation = validation;
  return state.work ?? [];
}

/** Supply missing slices for new runs and older checkpoints without rebuilding saved policy state. */
export function freshState(policy: RunPolicy, saved: Partial<RunState> = {}): RunState & { telemetry: RunTally } {
  return {
    ...saved,
    messages: Array.isArray(saved.messages) ? saved.messages : [],
    step: saved.step ?? 0,
    guards: saved.guards ?? {},
    finish: saved.finish ?? initialFinishGateState(undefined),
    model: saved.model ?? initialModelState(policy),
    memory: saved.memory ?? { memory: { created: [], edited: [], deleted: [], read: [], searched: [] }, tools: [] },
    compaction: saved.compaction ?? { compactions: 0 },
    writtenPaths: saved.writtenPaths ?? [],
    askedGates: saved.askedGates ?? [],
    reads: saved.reads ?? freshReads(),
    telemetry: resumeTally(saved.telemetry),
  };
}

/**
 * The model policy's starting state. WS2g owns how a pin, a role and the inference
 * mode become a model; until it lands, a pinned model is asked for as-is and an
 * unpinned run lets the transport choose.
 */
export function initialModelState(policy: RunPolicy): RunPolicyState {
  const start = policy.modelStart;
  // A surface that names how the hand-off starts (a strict pin, the delegated role the phase
  // rule reads, the per-phase models) gets the model policy's own seed; any other run starts
  // as it always did. `modelOptions` is how a surface's session tunes the hand-off itself.
  if (!start) return initialRunPolicy({ pinnedModel: policy.pinnedModel, ...(policy.modelOptions ?? {}) });
  const model = start.model ?? policy.pinnedModel ?? "";
  if (start.plain) {
    const review = reviewPhaseModel(start.phaseModels);
    return initialRunPolicy({
      pinnedModel: model,
      ...(start.strict ? { strictPin: true } : {}),
      ...(start.startPhase ? { startPhase: start.startPhase } : {}),
      ...(policy.modelOptions ?? {}),
      ...(start.phaseModels ? { phaseModels: start.phaseModels, ...(review ? { reviewModel: review } : {}) } : {}),
    });
  }
  return initialModelRunState({
    pick: { model, strict: start.strict ?? false },
    delegatedRole: start.delegatedRole,
    ...(start.startPhase && !start.delegatedRole ? { startPhase: start.startPhase } : {}),
    ...(start.phaseModels ? { phaseModels: start.phaseModels } : {}),
  }).policy;
}

/**
 * What every save hands the store: a snapshot the run's later steps (and the host, after a terminal save) never mutate (its own
 * copy of every collection on the state), while the LIVE state object continues — so every per-run cache keyed on that object (the guards session, the read
 * coverage, the knowledge recorder) is built once per invocation, not once per step. The ONE place this copy is made.
 */
export function checkpointSnapshot(state: RunState): RunState {
  // EVERY mutable collection is copied, not a hand-picked few: any slice a later step (or the host, after a terminal save) writes in
  // place — `writtenPaths`, `askedGates`, the read coverage, the model's tried/broken/proven lists, the knowledge recorder's
  // working-memory lists, the tally, the guards — must never reach the object the store kept. Each field is copied through
  // {@link copyPlain}, so a slice added to RunState later is covered without a change here.
  // The two append-only lists keep a shallow copy: a transcript row and a collected span are never mutated once appended, and the
  // transcript is the one list large enough that copying its rows would cost.
  const copy = {} as Record<string, unknown>;
  for (const key of Object.keys(state)) {
    // Save an independent array without publishing a mutable view to the live run.
    // Its next write can keep updating the same ordered set.
    const paths = key === "writtenPaths" ? delivered.pending.get(state)
      : key === "changedPaths" ? changed.pending.get(state) : undefined;
    if (paths) {
      copy[key] = [...paths];
      continue;
    }
    const value = state[key as keyof RunState];
    copy[key] = key === "messages" || key === "spans" ? (Array.isArray(value) ? value.slice() : value) : copyPlain(value);
  }
  return copy as unknown as RunState;
}

/**
 * A deep copy of plain JSON-shaped data: arrays and plain objects are rebuilt, anything else (a primitive, a class instance) is kept
 * as-is. The copy never READS through an accessor: a getter is carried over as the getter, so taking a checkpoint costs no lazy
 * evaluation (a read-coverage entry's `cached` replay runs when the coverage is rebuilt, never because a snapshot was taken).
 */
function copyPlain(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(copyPlain);
  if (value === null || typeof value !== "object") return value;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const property = Object.getOwnPropertyDescriptor(value, key)!;
    if ("value" in property) out[key] = copyPlain(property.value);
    else Object.defineProperty(out, key, property);
  }
  return out;
}

function freshReads(): ReadCoverageState {
  return { served: {}, readsWithoutSpawn: { reads: 0, spawned: false, nudged: false } };
}

/** A transcript row, read back out of the state it was saved as. */
export function asMessages(raw: readonly unknown[]): RunMessage[] {
  const out: RunMessage[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row as Partial<RunMessage>;
    if (r.role !== "system" && r.role !== "user" && r.role !== "assistant" && r.role !== "tool") continue;
    out.push({
      role: r.role,
      content: typeof r.content === "string" ? r.content : "",
      ...(Array.isArray(r.toolCalls) ? { toolCalls: r.toolCalls } : {}),
      ...(typeof r.toolCallId === "string" ? { toolCallId: r.toolCallId } : {}),
      ...(r.task === true ? { task: true as const } : {}),
      ...(r.person === true ? { person: true as const } : {}),
      ...(r.custom === true ? { custom: true as const } : {}),
      ...(Array.isArray(r.parts) ? { parts: r.parts } : {}),
      ...(r.meta && typeof r.meta === "object" ? { meta: r.meta } : {}),
      ...(r.isError ? { isError: true as const } : {}),
    });
  }
  return out;
}

/** Accumulate consecutive updates in insertion order. Reading exposes a mutable array to
 * hosts, so retire the index on the first host read or replacement. */
function pathAccumulator(key: "writtenPaths" | "changedPaths") {
  const pending = new WeakMap<RunState, Set<string>>();
  function edit(state: RunState): Set<string> {
    const current = pending.get(state);
    if (current) return current;
    const paths = new Set(state[key]);
    function publish(value: string[]) {
      pending.delete(state);
      Object.defineProperty(state, key, { configurable: true, enumerable: true, writable: true, value });
      return value;
    }
    Object.defineProperty(state, key, {
      configurable: true, enumerable: true,
      get: () => publish([...paths]),
      set: publish,
    });
    pending.set(state, paths);
    return paths;
  }
  return { edit, pending };
}

const delivered = pathAccumulator("writtenPaths");
const changed = pathAccumulator("changedPaths");

/** Record a write the run made, so the finish gates can see what was delivered. */
export function rememberWrite(state: RunState, call: ParsedToolCall, ok: boolean): void {
  if (!ok) return;
  // A path the run deleted is no longer part of what it delivers.
  if (call.name === "delete_file") {
    for (const path of namedWritePathsOf(call.args)) delivered.edit(state).delete(path);
    return;
  }
  if (call.name !== "write_file" && call.name !== "edit_file") return;
  // A batched `edit_file({ edits: [...] })` names its files per entry, not at the top level.
  for (const path of namedWritePathsOf(call.args)) delivered.edit(state).add(path);
}

/** An approval id for a pause that named none, stable for the rest of the run. */
export function newApprovalId(state: RunState): string {
  return `approval-${state.askedGates.length + 1}`;
}

/**
 * Record what a finished call changed, for the code-health gate: a write, an edit (batched `edits[]` included) and a DELETE
 * (a consolidation that only removes copies still changed the tree), plus the files a command or delegation reported in its
 * result's `changedFiles`. THE reading is run-guards' `changedFilesOfCall`, the one the code-change backstop takes too.
 * `writtenPaths` keeps its own meaning (what the run still delivers); this set never forgets a path.
 */
export function rememberChange(state: RunState, call: ParsedToolCall, ok: boolean, data?: unknown): void {
  rememberWrite(state, call, ok);
  // A failed direct write changes nothing, but a failed delegation or command may already have written what it reports.
  const added = changedFilesOfCall(call.name, call.args, data, ok ? isDirectWriteTool : () => false);
  for (const path of added) changed.edit(state).add(path);
}

/** What the code-health gate measures: every changed path, plus the written ones (a child's absorbed writes arrive there). */
export function codeHealthPathsOf(state: Pick<RunState, "writtenPaths" | "changedPaths">): string[] {
  return [...new Set([...(state.changedPaths ?? []), ...(state.writtenPaths ?? [])])];
}
