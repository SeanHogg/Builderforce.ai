/**
 * selectionInputs — everything the tools policy's selection (`index.ts` `selectedTools`) reads, named once: the pins, the
 * required sign-off tool, the catalog prompt and the capability set; and the TURN'S selection, kept while its inputs are
 * unchanged so one turn never re-runs it (the kernel's per-step asks, then every dispatched call's preflight and `tool_search`).
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import { IMPROVEMENT_TOOLS } from "../verify/improvement.js";
import { renderStandardsSection, type Capability, type ToolSchema } from "@builderforce/agent-tools";
import type { RunMessage, RunState } from "../../contract.js";
import { transcriptEpoch } from "../../transcriptEpoch.js";
import type { PolicyContext } from "../hooks.js";

/** The tool that records a reviewer's verdict — required of a run whose policy owes a sign-off. */
export const SIGNOFF_TOOL = "builtin_kanban_signoff";

// The standard rubric discusses a linear "scan". It is guidance for the model, not a tool request.
const standards = renderStandardsSection();

// Pinned tools are the ones the run already called: a tool the model used stays
// advertised, so the turn's set never drops what the run is mid-way through using.
// Every row counts, not only this turn's: a tool called on turn 1 is still pinned on turn 50.
export function pinnedNames(ctx: PolicyContext): readonly string[] {
  const names = new Set<string>(ctx.state.loadedTools ?? []);
  for (const name of calledNames(ctx.messages)) names.add(name);
  return [...names];
}

/** What a transcript's rows called so far: the distinct names in first-called order, and where the reading stopped. */
interface TranscriptCalls {
  /** The transcript's rewrite epoch when these names were read (`transcriptEpoch.ts`). */
  epoch: number;
  /** How many leading rows were read, and the last of them (identity): an append keeps both. */
  length: number;
  last: RunMessage | undefined;
  names: Set<string>;
}

/** Per transcript ARRAY (the kernel's, held for the run): no row is kept, only the names and where the reading stopped. */
const transcriptCalls = new WeakMap<readonly RunMessage[], TranscriptCalls>();

/**
 * Every distinct tool name the transcript's rows called, in first-called order: the same order a full walk gives. Each row's
 * calls are read ONCE per transcript; a later pass reads only the rows appended since. The transcript is only appended to,
 * except by `applyCompaction`, which bumps its epoch: a new epoch — or a transcript shorter than what was read, or another row
 * where the reading stopped — reads it again from the start. A row's calls are never edited once it joined (the contract test
 * `selectionInputs.test.ts` pins that over a run).
 */
export function calledNames(messages: readonly RunMessage[]): ReadonlySet<string> {
  const epoch = transcriptEpoch(messages);
  let memo = transcriptCalls.get(messages);
  const appendedTo = memo !== undefined && memo.epoch === epoch && messages.length >= memo.length
    && (memo.length === 0 || messages[memo.length - 1] === memo.last);
  if (!memo || !appendedTo) {
    memo = { epoch, length: 0, last: undefined, names: new Set() };
    transcriptCalls.set(messages, memo);
  }
  for (let i = memo.length; i < messages.length; i++) {
    for (const call of messages[i]!.toolCalls ?? []) if (call.name) memo.names.add(call.name);
  }
  memo.length = messages.length;
  memo.last = messages[messages.length - 1];
  return memo.names;
}

// The capability set is the surface's to report (`CapabilityProvider.capabilities`): the
// catalog adds `find_symbol` wherever `repo.symbols` backs it, cloud included.
export function catalogCaps(ctx: PolicyContext): ReadonlySet<Capability> {
  return ctx.ports.capabilities?.capabilities ?? new Set<Capability>();
}

/** What the catalog strategy is asked with: the pins (the required tools appended), the required tools, the prompt it scans. */
export interface CatalogRequest {
  pinned: readonly string[];
  required: readonly string[];
  /** Tools the persona or the governance text names are advertised as well as the ones the task names. */
  prompt: string;
}

/** The catalog request of this context: a run owing a sign-off cannot finish without the tool that records it, so it is always advertised. */
export function catalogRequest(ctx: PolicyContext): CatalogRequest {
  const required = ctx.policy.signoff ? [SIGNOFF_TOOL] : [];
  if (ctx.state.improvement) required.push(...IMPROVEMENT_TOOLS);
  return {
    pinned: [...pinnedNames(ctx), ...required],
    required,
    prompt: [ctx.task.persona?.replace(standards, "").trim(), ctx.task.prompt].filter(Boolean).join("\n"),
  };
}

/**
 * The selection's text inputs, as one string: every field length-prefixed, so no two different inputs spell the same signature.
 * The objects the selection reads (the offered schemas, the gates, the surface's ports) are compared by identity beside it.
 */
export function selectionSignature(ctx: PolicyContext, request: CatalogRequest): string {
  const { policy, task } = ctx;
  const fields = [
    policy.toolScope ?? "", policy.role ?? "", policy.levers.includes("c3_task_state") ? "c3" : "", task.prompt ?? "", request.prompt,
    catalogCaps(ctx).has("repo.symbols") ? "symbols" : "", String(request.required.length), ...request.required, ...request.pinned,
  ];
  return fields.map((field) => `${field.length}:${field}`).join("");
}

/** The selection a turn made, and what it was made from. One per run, replaced by the next turn's: never kept past a turn. */
interface TurnSelection {
  step: number;
  /** {@link selectionObjects}: nine references, all the run's own (it holds them anyway); dropped with the turn. */
  objects: readonly unknown[];
  signature: string;
  tools: readonly ToolSchema[];
}

const turnSelections = new WeakMap<RunState, TurnSelection>();

/**
 * This turn's selection for `ctx`: the one already made when the step, the offered schemas, the gates, the surface's ports and
 * the signature are unchanged, else `select()` (kept for the rest of the turn). Within one turn those objects are the run's own and
 * their answers stand, so the reuse is the selection asked again. A CLOSED surface catalog is read from the surface every time
 * (`schemas()` may withdraw tools a rung took away, and its selection traces a work-core shortfall), so it is never kept.
 * Each caller gets its own array, as a fresh selection hands it.
 */
export function turnSelection(ctx: PolicyContext, offered: readonly ToolSchema[], request: CatalogRequest, select: () => ToolSchema[]): ToolSchema[] {
  const { ports, state } = ctx;
  if (ports.platform?.closed) {
    turnSelections.delete(state);
    return select();
  }
  const signature = selectionSignature(ctx, request);
  const objects = selectionObjects(ctx, offered);
  const kept = turnSelections.get(state);
  if (kept && kept.step === ctx.step && kept.signature === signature && kept.objects.every((object, i) => Object.is(object, objects[i]))) {
    return [...kept.tools];
  }
  const tools = select();
  turnSelections.set(state, { step: ctx.step, objects, signature, tools });
  return [...tools];
}

/**
 * The objects the selection reads, compared by identity (a fixed, short list): the offered schemas and their count, the gates and
 * their count, the surface's ports and the callbacks the selection calls on them (`declared`, `handles`).
 */
function selectionObjects(ctx: PolicyContext, offered: readonly ToolSchema[]): readonly unknown[] {
  const { policy, ports } = ctx;
  return [offered, offered.length, policy.approvalGates, policy.approvalGates?.length, ports.platform, ports.platform?.declared,
    ports.extensions, ports.extensions?.declared, ports.extensions?.handles];
}
