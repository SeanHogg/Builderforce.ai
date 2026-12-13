/**
 * The Brain run host's side of the person's Auto switch (`agents/autoApproveState.ts`), split out of `brainRunHost.ts` so that
 * stays the run lifecycle: what a run start says, what a flip answers, why a paused call still asks, and when a chat's word goes.
 * No `vscode` import.
 */

import type { AutoApproveState } from "../agents/autoApproveState";
import { argsPauseEvenInAuto } from "../native/autoPausePredicate";
import type { ChildApprovalRelay } from "../child/childApprovalRelay";
import type { ChildRuns } from "../child/childRuns";
import type { RunSpec } from "../child/childRunHost";

/** A paused call, as the run store holds it. */
type Pending = { name: string; args: unknown };

export interface HostAutoApproveDeps {
  auto: AutoApproveState;
  /** The spec each run key was last started with. */
  specs: { get(key: number): Pick<RunSpec, "autoApprove" | "audit"> | undefined };
  registry: Pick<ChildRuns, "viewsIn" | "lineageOf">;
  approvals: Pick<ChildApprovalRelay, "knows" | "pausesInAuto">;
  /** The words for why a call still asks in Auto (`NativeRunLabels.pausedEvenInAuto`); undefined ⇒ the host says none. */
  reason(): string | undefined;
  /** What a run is paused on right now. */
  pendingOf(key: number): Pending | null;
  resolve(key: number, ok: boolean): void;
  /** Tell every panel a run changed (its card's note follows the switch). */
  sync(key: number): void;
}

export function createHostAutoApprove(deps: HostAutoApproveDeps) {
  const { auto, specs, registry, approvals } = deps;

  /** Would this paused call still ask a person with Auto on? A Brain run says so itself (its catalog resolves aliases); any other run (a local ACP agent) is judged by its command. */
  const pausesInAuto = (key: number, pending: Pending): boolean =>
    approvals.knows(key) ? approvals.pausesInAuto(key, pending.name, pending.args) : argsPauseEvenInAuto(pending.args);

  return {
    /** The Auto switch of a chat tree right now: the person's last word, else the one the chat last ran with. */
    autoApproveOf: (chatId: number): boolean => auto.of(chatId, specs.get(chatId)?.autoApprove ?? false),

    /**
     * A run start is the panel's word on its chat's switch: a top-level, non-audit run writes it, so a reopened panel that starts
     * a run with Auto off is not overridden by a stale stored `true`. A sub-agent follows its owner's; an audit is an internal run
     * with its own explicit value and says nothing about the person's.
     */
    noteStart(run: Pick<RunSpec, "chatId" | "autoApprove" | "audit" | "child">): void {
      if (!run.audit && !run.child) auto.set(run.chatId, run.autoApprove);
    },

    /** The host's reason this paused call still asks while Auto is on - undefined when Auto is off or the call is one Auto answers. */
    autoPauseOf(key: number, pending: Pending): string | undefined {
      const reason = deps.reason();
      if (!reason) return undefined;
      const spec = specs.get(key);
      const on = spec?.audit ? spec.autoApprove : auto.forRun(key, registry.lineageOf(key) ?? undefined, spec?.autoApprove);
      return on && pausesInAuto(key, pending) ? reason : undefined;
    },

    /**
     * The panel flipped the switch of a chat tree. Remembered for the next run, a wake, and any child started later or live now (their
     * gates read it per call). Flipping it ON answers the question each run of THIS conversation is paused on (its own and its live
     * sub-agents') - the shortcut the panel's switch always took - except a call Auto never covers (a destructive command), which
     * keeps asking, and an audit run's, which asks for itself.
     */
    setAutoApprove(chatId: number, on: boolean): void {
      auto.set(chatId, on);
      for (const key of [chatId, ...registry.viewsIn(chatId).map((c) => c.key)]) {
        const pending = deps.pendingOf(key);
        if (!pending) continue;
        if (on && !specs.get(key)?.audit && !pausesInAuto(key, pending)) deps.resolve(key, true);
        // A call that keeps asking shows (or drops) the destructive note with the switch.
        else deps.sync(key);
      }
    },

    /** The chat was deleted or archived: its word goes with it. */
    chatClosed: (chatId: number): void => auto.clear(chatId),
  };
}

export type HostAutoApprove = ReturnType<typeof createHostAutoApprove>;
