/**
 * The state a run carries across a step boundary: a fresh run's, a resumed run's, the
 * transcript read back out of it, and the two facts the turns record into it.
 */

import { initialRunPolicy, reviewPhaseModel, type RunPolicyState } from "@builderforce/run-policy";
import type { ParsedToolCall } from "@builderforce/agent-loop";
import { changedFilesOfCall, isDirectWriteTool, namedWritePathsOf } from "@builderforce/run-guards";
import type { ReadCoverageState, RunMessage, RunPolicy, RunState, RunTask } from "./contract.js";
import { initialFinishGateState } from "./policy/finish/gates.js";
import { initialModelRunState } from "./policy/model/index.js";
import { resumeTally, type RunTally } from "./telemetry/runTally.js";
import { planWork } from "./workPlan.js";
import { planSpecValidation } from "./policy/verify/specValidation.js";

/** Admission sizing and execution must plan the same work before the first model call. */
export function planOpeningWork(state: RunState, task: RunTask) {
  if (task.assignedWork?.length) state.work = planWork(task.assignedWork);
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
 * What a `yielded` checkpoint hands the store: a snapshot the run's later steps never mutate (its own transcript array and
 * tally), while the LIVE state object continues — so every per-run cache keyed on that object (the guards session, the read
 * coverage, the knowledge recorder) is built once per invocation, not once per step. The ONE place this copy is made.
 */
export function checkpointSnapshot(state: RunState): RunState {
  // The knowledge recorder's working-memory lists ARE `state.memory.memory`'s arrays (its snapshot does not copy them), and the
  // recorder now lives on across ticks: the checkpoint takes its own copy of them.
  // Only the lists present are copied (an older checkpoint may lack some), so the saved shape is the live one.
  const working = state.memory.memory as unknown as Record<string, unknown>;
  const lists = Object.fromEntries(Object.entries(working).map(([key, value]) => [key, Array.isArray(value) ? value.slice() : value]));
  const memory: RunState["memory"] = { ...state.memory, memory: lists as unknown as RunState["memory"]["memory"] };
  return { ...state, messages: state.messages.slice(), memory, ...(state.telemetry ? { telemetry: { ...state.telemetry } } : {}) };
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

/** Record a write the run made, so the finish gates can see what was delivered. */
export function rememberWrite(state: RunState, call: ParsedToolCall, ok: boolean): void {
  if (!ok) return;
  // A path the run deleted is no longer part of what it delivers.
  if (call.name === "delete_file") {
    const gone = namedWritePathsOf(call.args);
    if (gone.length > 0) state.writtenPaths = state.writtenPaths.filter((p) => !gone.includes(p));
    return;
  }
  if (call.name !== "write_file" && call.name !== "edit_file") return;
  // A batched `edit_file({ edits: [...] })` names its files per entry, not at the top level.
  const fresh = namedWritePathsOf(call.args).filter((p) => !state.writtenPaths.includes(p));
  if (fresh.length > 0) state.writtenPaths = [...state.writtenPaths, ...fresh];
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
  if (added.length === 0) return;
  state.changedPaths = [...new Set([...(state.changedPaths ?? []), ...added])];
}

/** What the code-health gate measures: every changed path, plus the written ones (a child's absorbed writes arrive there). */
export function codeHealthPathsOf(state: Pick<RunState, "writtenPaths" | "changedPaths">): string[] {
  return [...new Set([...(state.changedPaths ?? []), ...(state.writtenPaths ?? [])])];
}
