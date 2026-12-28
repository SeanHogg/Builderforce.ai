/**
 * policy/model/reask — the analysis → code hand-off, at the exact turn it matters.
 *
 * Ports the Brain's former `completeTurn` coder re-ask (deleted with its loop): the analysis model has just decided to change
 * code, and that edit is the first line of the deliverable, so the turn is re-asked of the coding model rather than
 * written by the model that planned it. The coder is handed the transcript AND a brief naming the change the planner was
 * about to make (`coderHandoffBrief`) - given the transcript alone, it started the analysis over.
 *
 * The rule is the model policy's (`code_change_attempted`): a pinned or locked model is the user's choice and is never
 * re-asked, but the run is coding all the same, so the phase moves and planning cannot outlive the edit. Which tools
 * change code is DATA (`RunPolicy.codeChangeTools`); a run that names none is never re-asked. Never branches on
 * `RunPolicy.entryPoint`.
 *
 * No `node:*` imports, no DOM.
 */

import { coderHandoffBrief, nextTurn, reduceRunPolicy } from "@builderforce/run-policy";
import { isMutatingShellCall } from "@builderforce/agent-tools/run-guards";
import { WORKSPACE_CODE_WRITE_TOOLS } from "@builderforce/agent-tools";
import type { ModelCompletion, RunMessage, RunPolicy, RunState } from "../../contract.js";
import type { TurnAsk } from "./handoff.js";
import { samplingFor } from "./sampling.js";

/**
 * THE tools that change code, on every surface: the workspace writers, and the Studio's build-file writers (chat #129: the Studio
 * changed a site twice and nothing counted it, so no ticket was opened and the change was never verified). `run_command` is not
 * one: it mostly runs builds and tests (a mutating command is caught call by call, {@link changesCode}). A surface whose catalog
 * lacks a name simply never calls it; the set is the same everywhere, so the phase moves on the same calls everywhere.
 *
 * Every surface's policy names it (`RunPolicy.codeChangeTools`): before D4 only the Brain did, so a planning run on the cloud,
 * on-prem or the workforce never moved to `code` on its first edit and asked every later turn as `plan`.
 */
export const CODE_CHANGE_TOOLS: readonly string[] = [
  ...WORKSPACE_CODE_WRITE_TOOLS,
  "canvas_write_build_file",
  "canvas_edit_build_file",
  "canvas_restore_build_file",
];

/**
 * Whether a run whose catalog holds these tool names can change code itself: any of {@link CODE_CHANGE_TOOLS}. THE one rule every
 * surface asks — the owner run's standards block (`ownerRunSystemPrompt`) and the Brain's `canChangeCodeHere` read it.
 */
export function canChangeCode(toolNames: readonly string[]): boolean {
  return toolNames.some((name) => CODE_CHANGE_TOOLS.includes(name));
}

/** What a re-ask is to ask: the coder's turn, and the brief that rides it. */
export interface CoderReask {
  /** The model, role, phase and strictness the coder's turn asks for. */
  ask: TurnAsk;
  /** The untagged user turn the coder's request carries before its volatile tail (never persisted). */
  brief: RunMessage;
}

/** A call's arguments as the readers want them: the transport carries them as a JSON string. */
function parsedArgs(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * Whether one call may change code: a named code-change tool, or a `run_command` that may write (`isMutatingShellCall`:
 * not provably read-only and not a check runner — an inline `node -e` that splits a file, a `sed -i`, a ratchet
 * `--update`). VS Code chat #275: the planner ran a mutating `run_command` and nothing re-asked it, because only
 * `edit_file`/`write_file` counted. The shell tool stays out of `codeChangeTools` itself (it mostly runs builds and tests).
 */
function changesCode(tools: readonly string[], call: { name: string; arguments: string }): boolean {
  return tools.includes(call.name) || isMutatingShellCall(call.name, parsedArgs(call.arguments));
}

/** Whether a turn that just answered called a tool that changes code. */
function changedCode(policy: Pick<RunPolicy, "codeChangeTools">, completion: ModelCompletion): boolean {
  const tools = policy.codeChangeTools;
  return !!tools && tools.length > 0 && (completion.toolCalls ?? []).some((call) => changesCode(tools, call));
}

/**
 * The re-ask an analysis turn earns, or nothing. Reports `code_change_attempted` to the model policy (so a pin or lock
 * still moves the phase) and, when the policy asks for the coder, returns what to ask. `askedRole` is the role the turn
 * that just answered asked for: only an analysis turn is re-asked.
 */
export function reaskAsCoder(
  state: RunState,
  policy: Pick<RunPolicy, "codeChangeTools" | "sampling">,
  completion: ModelCompletion,
  asked: { role?: string; hasTools: boolean },
): CoderReask | undefined {
  if (asked.role !== "plan" || !changedCode(policy, completion)) return undefined;
  state.model = reduceRunPolicy(state.model, { type: "code_change_attempted" });
  if (state.model.outcome.kind !== "reask_as_coder") return undefined;
  const next = nextTurn(state.model, { hasTools: asked.hasTools });
  const calls = (completion.toolCalls ?? []).map((call) => ({ name: call.name, args: call.arguments }));
  return {
    ask: {
      ...(next.model ? { model: next.model } : {}),
      role: next.role,
      phase: state.model.phase,
      ...(next.strict ? { strict: true } : {}),
      ...(next.excludeModels.length > 0 ? { excludeModels: next.excludeModels } : {}),
      // The coder's turn samples as a coder, from the one table (D4).
      sampling: samplingFor(next.role, policy.sampling),
    },
    brief: { role: "user", content: coderHandoffBrief(completion.content ?? "", calls) },
  };
}
