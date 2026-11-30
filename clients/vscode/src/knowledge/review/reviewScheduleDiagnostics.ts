/**
 * What "Keep it current" remembers about itself for Copy diagnostics: the last time a choice was saved (and whether the memento
 * refused it) and the last decision a trigger took per root. Pure state plus a journal line (`knowledgeJournal.ts`, tag
 * `schedule`) for each, so `reviewSchedule.ts` only says WHAT happened.
 */

import { journal } from "../knowledgeJournal";

export type TriggerKind = "commit" | "night";
export type TriggerOutcome =
  | "started"
  | "skipped-reviewing"
  | "skipped-in-flight"
  | "skipped-unchanged"
  | "skipped-late"
  | "skipped-no-change";

export interface ScheduleSetRecord { keep: string; at: number; error?: string }
export interface ScheduleTriggerRecord { at: number; kind: TriggerKind; outcome: TriggerOutcome; error?: string }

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
  lastSet(rootId: string): ScheduleSetRecord | undefined;
  lastTrigger(rootId: string): ScheduleTriggerRecord | undefined;
}

export function createScheduleRecorder(now: () => number = Date.now): ScheduleRecorder {
  const sets = new Map<string, ScheduleSetRecord>();
  const triggers = new Map<string, ScheduleTriggerRecord>();
  return {
    set(rootId, keep, error) {
      const record: ScheduleSetRecord = { keep, at: now(), ...(error ? { error } : {}) };
      sets.set(rootId, record);
      journal("schedule", { event: "set", rootId, keep, ...(error ? { error } : {}) });
    },
    trigger(rootId, kind, outcome, error) {
      const record: ScheduleTriggerRecord = { at: now(), kind, outcome, ...(error ? { error } : {}) };
      triggers.set(rootId, record);
      journal("schedule", { event: "trigger", rootId, kind, outcome, ...(error ? { error } : {}) });
    },
    lastSet: (rootId) => sets.get(rootId),
    lastTrigger: (rootId) => triggers.get(rootId),
  };
}
