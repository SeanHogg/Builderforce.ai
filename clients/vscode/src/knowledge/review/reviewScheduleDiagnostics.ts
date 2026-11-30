/**
 * What "Keep it current" remembers about itself for Copy diagnostics: the last time a choice was saved (and whether the memento
 * refused it) and the last decision a trigger took per root. Pure state plus a journal line (`knowledgeJournal.ts`, tag
 * `schedule`) for each, so `reviewSchedule.ts` only says WHAT happened.
 */

import { journal } from "../knowledgeJournal";
import type { KnowledgeTriggerOutcome } from "../knowledgeProtocol";

export type TriggerKind = "commit" | "night";
/** What a trigger decided; `skipped-no-files`: the review was planned and the plan read nothing (no reviewable file changed). One union with the wire's. */
export type TriggerOutcome = KnowledgeTriggerOutcome;

/** How a review the schedule started ended. */
export type RunEnd = "done" | "stopped" | "failed";

export interface ScheduleSetRecord { keep: string; at: number; error?: string }
export interface ScheduleTriggerRecord { at: number; kind: TriggerKind; outcome: TriggerOutcome; error?: string; runOutcome?: RunEnd }

/** What `ReviewSchedule.diagnostics(rootId)` answers. */
export interface ScheduleDiagnostics {
  keep: string;
  /** The raw memento value as text, or `none` when nothing is stored. */
  stored: string;
  /** The workspace state is available (before activation hands it in the choice lives in memory only). */
  memento: boolean;
  trusted: boolean;
  armed: "commit" | "night" | "none";
  noRepository: boolean;
  lastSet?: ScheduleSetRecord;
  lastTrigger?: ScheduleTriggerRecord;
}

/** The stored value as text (`none` when absent). */
export const storedText = (raw: unknown): string => {
  if (raw === undefined) return "none";
  return typeof raw === "string" ? raw : JSON.stringify(raw) ?? String(raw);
};

export interface ScheduleRecorder {
  set(rootId: string, keep: string, error?: string): void;
  trigger(rootId: string, kind: TriggerKind, outcome: TriggerOutcome, error?: string): void;
  /** The review the last trigger started has ended; ignored when a later trigger has replaced the record. */
  runEnded(rootId: string, kind: TriggerKind, end: RunEnd): void;
  lastSet(rootId: string): ScheduleSetRecord | undefined;
  lastTrigger(rootId: string): ScheduleTriggerRecord | undefined;
  /**
   * The last trigger the person can be told about: every one but `skipped-no-change` (a ref write that moved nothing happens
   * all the time and must not hide the review that last ran).
   */
  lastAutomatic(rootId: string): ScheduleTriggerRecord | undefined;
}

export function createScheduleRecorder(now: () => number = Date.now): ScheduleRecorder {
  const sets = new Map<string, ScheduleSetRecord>();
  const triggers = new Map<string, ScheduleTriggerRecord>();
  const automatic = new Map<string, ScheduleTriggerRecord>();
  return {
    set(rootId, keep, error) {
      const record: ScheduleSetRecord = { keep, at: now(), ...(error ? { error } : {}) };
      sets.set(rootId, record);
      journal("schedule", { event: "set", rootId, keep, ...(error ? { error } : {}) });
    },
    trigger(rootId, kind, outcome, error) {
      const record: ScheduleTriggerRecord = { at: now(), kind, outcome, ...(error ? { error } : {}) };
      triggers.set(rootId, record);
      if (outcome !== "skipped-no-change") automatic.set(rootId, record);
      journal("schedule", { event: "trigger", rootId, kind, outcome, ...(error ? { error } : {}) });
    },
    runEnded(rootId, kind, runOutcome) {
      const last = triggers.get(rootId);
      if (!last || last.kind !== kind || last.outcome !== "started") return;
      const ended = { ...last, runOutcome };
      triggers.set(rootId, ended);
      if (automatic.get(rootId) === last) automatic.set(rootId, ended);
      journal("schedule", { event: "run-ended", rootId, kind, runOutcome });
    },
    lastSet: (rootId) => sets.get(rootId),
    lastTrigger: (rootId) => triggers.get(rootId),
    lastAutomatic: (rootId) => automatic.get(rootId),
  };
}
