/** Small pure helpers of the kernel's hooks (`kernelHooks.ts`): what a call is, who made a turn final, how a control and a row read. */
import type { LoopControl, ParsedToolCall } from "@builderforce/agent-loop";
import { isReadOnlyShellCall } from "@builderforce/run-guards";
import type { RunMessage } from "./contract.js";
import type { KernelRun } from "./kernelHooks.js";
import type { GuardControl } from "./policy/index.js";
import type { CompactionResult } from "./policy/hooks.js";
import type { EventSink } from "./contract.js";
import { currentView, emit, policyContext } from "./runContext.js";

/** What a compaction did, said as the one `context.compacted` event. */
export async function emitCompacted(events: EventSink, step: number, compacted: CompactionResult): Promise<void> {
  await emit(events, {
    kind: "context.compacted", step, dropped: compacted.dropped,
    ...(compacted.budgetExceeded ? { budgetExceeded: compacted.budgetExceeded } : {}),
    ...(compacted.beforeTokens !== undefined ? { beforeTokens: compacted.beforeTokens } : {}),
    ...(compacted.afterTokens !== undefined ? { afterTokens: compacted.afterTokens } : {}),
    ...(compacted.summarized !== undefined ? { summarized: compacted.summarized } : {}),
    ...(compacted.masked ? { masked: compacted.masked } : {}),
    ...(compacted.note ? { note: compacted.note } : {}),
    ...(compacted.covered !== undefined ? { covered: compacted.covered } : {}),
  });
}
import type { TurnSelection } from "./runTurn.js";
import type { TurnMenu } from "./surface.js";

/** A call that changed (or may have changed) the workspace: a write/edit/delete tool, or a `run_command` the read classifier cannot clear. */
export const MUTATING_TOOLS: ReadonlySet<string> = new Set(["write_file", "edit_file", "delete_file"]);

export function isMutationCall(name: string, args: Record<string, unknown>): boolean {
  if (MUTATING_TOOLS.has(name)) return true;
  return !isReadOnlyShellCall(name, args);
}

/** The tools a run asks a human through — held back while a requested delegation is undone. */
export const ASK_TOOLS: ReadonlySet<string> = new Set(["ask_human", "ask_user"]);

/** A guard's control as the kernel's control: the options ride along for the ask hook. */
export function asLoopControl(control: GuardControl): LoopControl {
  return control as LoopControl;
}

/** The answers a parked `ask_human` offers, when the control that parked it named them. */
export function optionsOf(control: unknown): readonly string[] | undefined {
  const options = (control as { options?: unknown }).options;
  return Array.isArray(options) ? options.filter((o): o is string => typeof o === "string") : undefined;
}

/** Rewrite a pushed tool row so the model reads the replacement result. */
export function rewriteRow(row: RunMessage, data: unknown, verbatim: boolean): void {
  row.content = verbatim && typeof data === "string" ? data : JSON.stringify(data ?? null);
}

/**
 * Who makes this turn the run's final report, or undefined for an ordinary turn: the SURFACE's own final menu (`TurnMenu.final`)
 * first; else A3's finish (the guards' `finalTurn`) — unless the surface forced the turn (its own required call wins this step and
 * the guards' finish stays pending for the next). A final menu that is the guards' own forced-ladder finish (`forcedMenu`), passed
 * through unchanged by the surface, is "forced": it keeps the run's role like A3's finish, and spends nothing.
 */
export function finalSource(menu: TurnMenu | void, guardsFinal: () => boolean, forcedMenu?: TurnMenu): TurnSelection["finalBy"] {
  if (menu?.final === true) return forcedMenu?.final === true ? "forced" : "surface";
  if (menu?.toolChoice === "required") return undefined;
  return guardsFinal() ? "guards" : undefined;
}

/** D8: the kernel's read-only port, from the guards policy (lever off ⇒ every call sequential). */
export function readOnlyPort(run: KernelRun): ((call: ParsedToolCall) => boolean) | undefined {
  const guards = run.hooks.guards;
  if (!guards.isReadOnly) return undefined;
  return (call) => guards.isReadOnly?.(policyContext(run.input, run.state, currentView(run.transcript, run.offered), run.state.step, 0), call.name) ?? false;
}
