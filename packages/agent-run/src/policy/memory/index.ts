/**
 * policy/memory — `policy/memory/**` — the per-turn brief in the volatile tail and the
 * `codemap:` consolidation written back at run end.
 *
 * Owned by WS2e. This module is the memory policy the composition in `policy/index.ts`
 * already calls:
 *
 * - `brief` is what the run has already established, in front of THIS turn only — so
 *   the model reasons from its own record instead of re-deriving the codebase every
 *   turn. It ports the on-prem `agent-loop.ts` brief and brain-embedded's
 *   `run.knowledge.brief()` (each successful tool call is recorded into the run's
 *   memory; the brief restates it before the turn). The composition attaches it to the
 *   volatile block, which is NEVER part of the cached prefix (PRD 35 `costLoop/
 *   volatileTail.ts`).
 * - `consolidate` is the run-end memory: the `codemap:` write-back fields from
 *   `run.consolidate({ root })` (the one rule every runtime — on-prem `knowledge-loop.ts`,
 *   cloud `runEndMemory.ts`, the editor's run end through `commit.ts` — commits the same way),
 *   PLUS the model-extracted learned facts when the run changed files (or investigated read-only
 *   and answered) and the surface
 *   opted in with a `learnedFacts` port (`learnedFacts.ts`, the editor's addition on top
 *   of the shared code map; the editor reaches it through `commit.ts`).
 *
 * The run's record is `@builderforce/agent-tools`' `RunKnowledgeRecorder`
 * (`run-knowledge.ts`); `RunState.memory` IS its `RunKnowledgeState` — reused, never
 * redefined. {@link recorderForState} rebuilds the recorder across a step boundary.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser
 * and Node.
 */

import { isFailedToolResult } from "@builderforce/agent-tools";
import type { RunMessage } from "../../contractModel.js";
import type { MemoryHook, PolicyContext, PolicyToolCall } from "../hooks.js";
import { guardsTurnNote } from "../guards/index.js";
import { renderTaskState } from "../tools/taskState.js";
import { recorderForState, knowledgeState } from "./knowledge.js";
import { extractAndWriteLearnedFacts } from "./learnedFacts.js";

/** Between the tail's sections. */
const SECTION_BREAK = "\n\n";

/**
 * The run's final assistant answer: the transcript's LAST assistant row, when it asked for no tool. `settle` sets
 * `state.messages` to the finished transcript before it consolidates. Undefined when the run
 * never wrote one (it then learns nothing from a read-only investigation).
 */
function finalAnswerOf(ctx: PolicyContext): string | undefined {
  const rows = (ctx.state.messages ?? []) as Array<Partial<RunMessage> | null | undefined>;
  // Only the transcript's END can be this run's answer: the first assistant row from the end is it or nothing, and a user
  // row reached first means the run never answered it. Walking further would adopt an earlier run's (seeded history).
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row?.role === "user") return undefined;
    if (row?.role !== "assistant") continue;
    return !row.toolCalls?.length && typeof row.content === "string" && row.content.trim() ? row.content : undefined;
  }
  return undefined;
}

/**
 * The deterministic half of the run-end write-back: the code map (the `codemap:` fields), carrying the chat it came from
 * (WS8d), or nothing when the run read and changed too little to map. The ONE definition — `consolidate` calls it.
 */
function codeMapOf(ctx: PolicyContext) {
  const recorder = recorderForState(ctx.state);
  ctx.state.memory = knowledgeState(recorder);
  const map = recorder.consolidate({ root: ctx.task.workspace?.defaultRepo });
  return map ? { ...map, ...(ctx.task.chatId !== undefined ? { chatId: ctx.task.chatId } : {}) } : undefined;
}

/**
 * The memory hook. Beyond the {@link MemoryHook} contract it carries `observe`, the
 * per-call record the brief and the map are built from (brain-embedded's
 * the Brain's `callPostStep.ts` records each SUCCESSFUL call; the cloud engine does the same) — the
 * composition calls it after every dispatched call.
 */
export const memoryHook: MemoryHook & {
  observe(ctx: PolicyContext, call: PolicyToolCall, result: unknown, isError?: boolean): void;
} = {
  /** Record one dispatched call into the run's memory — successful calls only. */
  observe(ctx: PolicyContext, call: PolicyToolCall, result: unknown, isError?: boolean) {
    // The ONE failure rule (`@builderforce/agent-tools`): a failed call is never recorded — not even as a saved fact.
    if (isError || isFailedToolResult(result)) return;
    const recorder = recorderForState(ctx.state);
    recorder.record(call.name, call.args);
    ctx.state.memory = knowledgeState(recorder);
  },

  /**
   * The volatile tail for this turn, or null when there is nothing worth saying: the
   * run's own record (the recorder is restored from `state.memory` once per state object,
   * so a resumed run's brief continues the SAME record a continuous run holds), then the
   * guards' A3 / D1 / D7 notes — the sections `costLoop/volatileTail.ts` assembled, in
   * front of THIS turn only. (The delegation nudge rides the read result that earns it.)
   */
  brief(ctx: PolicyContext) {
    const recorder = recorderForState(ctx.state);
    // The task the brief and the map are about (`runPreamble.ts` / the cloud engine set it once).
    if (!recorder.activity.prompt && ctx.task.prompt) recorder.setPrompt(ctx.task.prompt);
    // The recorder's record is written back, so a later turn (and a resume) sees it.
    ctx.state.memory = knowledgeState(recorder);
    const taskState = ctx.policy.levers.includes("c3_task_state") ? renderTaskState(ctx.state.taskState) : "";
    const sections = [recorder.brief() ?? "", taskState, guardsTurnNote(ctx)]
      .filter((part) => part.trim().length > 0);
    return sections.length > 0 ? sections.join(SECTION_BREAK) : null;
  },

  /**
   * The consolidated memory the run produced, written back through `store.commitMemory`.
   * The code map (the `codemap:` write-back fields) is returned for the store; the
   * learned-facts step runs behind the injected `learnedFacts` port when the run
   * changed files, or investigated read-only and left a final answer. A read-only investigation still maps (PRD 35 E8): `consolidate`
   * maps ≥3 files READ as readily as ≥3 changed, so the next run asked about this area
   * starts warm. The map is written on EVERY terminal outcome (a failed or cancelled run
   * still read and changed what it did); the model-extracted learned facts are a judgement
   * of a completed run, so a caller that is settling a failure passes `learn: false`.
   */
  async consolidate(ctx: PolicyContext, opts?: { learn?: boolean }) {
    // The deterministic half — the code map, already carrying the chat it came from (WS8d) — is `codeMapOf`'s.
    const map = codeMapOf(ctx);
    const answer = finalAnswerOf(ctx);
    const facts = opts?.learn === false
      ? null
      : await extractAndWriteLearnedFacts({
          activity: recorderForState(ctx.state).activity,
          ...(answer ? { answer } : {}),
        });
    // `undefined` (no map) leaves the store's commitMemory alone; a map is always
    // committed even when no learned fact landed. The anchors are derived server-side.
    if (map) return map;
    const chat = ctx.task.chatId !== undefined ? { chatId: ctx.task.chatId } : {};
    return facts !== null && facts.length > 0 ? { facts, ...chat } : undefined;
  },
};

export {
  MEMORY_OFF_NOTE,
  commitRunKnowledge,
  commitRunKnowledgeIfAllowed,
  finishedRun,
  type FinishedRun,
  type MemoryCommitDeps,
  type StashedRunKnowledge,
} from "./runKnowledgeCommit.js";
