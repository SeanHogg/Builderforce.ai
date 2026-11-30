/**
 * What the Keep-it-current card is told about a root (`getSchedule` / `setSchedule`'s answer): the choice, what actually runs,
 * and — when the choice is not armed — exactly why not. Pure: `reviewSchedule.ts` gathers the facts, this decides the words'
 * codes, so every way a saved choice can silently do nothing is a named reason rather than a "Saved".
 */

import type { KnowledgeKeep, KnowledgeScheduleBlocked, KnowledgeScheduleLast, KnowledgeScheduleState } from "../knowledgeProtocol";
import type { ScheduleTriggerRecord } from "./reviewScheduleDiagnostics";

export type { KnowledgeScheduleBlocked as ScheduleBlocked, KnowledgeScheduleLast as ScheduleLast };

/** What the card reads for a root. */
export type ScheduleStatus = KnowledgeScheduleState;

/** The facts a status is decided from. */
export interface ScheduleFacts {
  keep: KnowledgeKeep;
  /** Reviews may run in this workspace (it is trusted). */
  trusted: boolean;
  /** The root resolves to a folder open here. */
  rootOpen: boolean;
  /** The watch found the root in no git repository. */
  noRepository: boolean;
  /** What is armed for the root now. */
  armed: "commit" | "night" | undefined;
  /** Epoch ms of the next nightly review, when one is armed. */
  nextNightAt: number | undefined;
  last: ScheduleTriggerRecord | undefined;
}

/** Why `keep` is not armed, in the order a person can act on: trust the workspace, open the folder, put it in a repository. Undefined: nothing blocks it. */
export function blockedReason(f: Pick<ScheduleFacts, "keep" | "trusted" | "rootOpen" | "noRepository">): KnowledgeScheduleBlocked | undefined {
  if (f.keep === "ask") return undefined;
  if (!f.trusted) return "untrusted";
  if (!f.rootOpen) return "root-not-open";
  if (f.keep === "commit" && f.noRepository) return "no-repository";
  return undefined;
}

/** The status of a root: a blocked choice is never reported armed. */
export function scheduleStatus(f: ScheduleFacts): ScheduleStatus {
  const blocked = blockedReason(f);
  const armed = blocked || !f.armed ? "none" : f.armed;
  const last: KnowledgeScheduleLast | undefined = f.last
    ? { at: f.last.at, kind: f.last.kind, outcome: f.last.outcome, ...(f.last.runOutcome ? { runOutcome: f.last.runOutcome } : {}) }
    : undefined;
  return {
    keep: f.keep,
    ...(f.keep === "commit" && f.noRepository ? { noRepository: true } : {}),
    armed,
    ...(blocked ? { blocked } : {}),
    ...(armed === "night" && f.nextNightAt !== undefined ? { nextAt: f.nextNightAt } : {}),
    ...(last ? { last } : {}),
  };
}

/** The answer when no schedule runs in this window (the host never armed one): the choice cannot be armed, and the card says so. */
export const notRunningStatus = (keep: KnowledgeKeep): ScheduleStatus => ({ keep, blocked: "not-running", armed: "none" });
