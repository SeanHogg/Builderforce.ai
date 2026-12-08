/**
 * The host's per-run knowledge notes: one recorder per run key, flushed to the chat's session
 * note when the run ends. Split out of `brainRunHost.ts`.
 */
import { RunKnowledgeRecorder } from "@builderforce/agent-tools";
import { finishedRun } from "@builderforce/agent-run/memory";
import { getRunSnapshot } from "@seanhogg/builderforce-brain-embedded";
import { settledAnswerOf } from "../run/hostRunLifecycle";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import type { BrainRunHostPorts, RunNoteOptions } from "./brainRunHostContract";

export function createRunNotes(ports: Pick<BrainRunHostPorts, "sessionNote">) {
  const notes = new Map<number, RunKnowledgeRecorder>();

  const notesFor = (chatId: number): RunKnowledgeRecorder => {
    let n = notes.get(chatId);
    if (!n) {
      n = new RunKnowledgeRecorder();
      notes.set(chatId, n);
    }
    return n;
  };

  const flushNote = async (runKey: number, chatId: number, opts: RunNoteOptions, since: { startedAt: string; seen: ReadonlySet<number> }): Promise<void> => {
    const n = notes.get(runKey);
    // Dropped even when empty: a recorder per key that never noted anything is still a recorder.
    notes.delete(runKey);
    if (!n || n.isEmpty) return;
    try {
      // The note and the code map are written on every outcome; what the run LEARNED (and the final answer a read-only
      // investigation learns from) belongs to a completed run, read from THIS run's rows only (`settledAnswerOf`).
      const { learn, answer } = settledAnswerOf(chatId, getRunSnapshot(runKey), since.startedAt, since.seen);
      await ports.sessionNote?.(chatId, finishedRun(n, answer), { ...opts, learn });
    } catch (error) {
      // A note is best-effort — never a run failure — but a failed one is reported, not skipped.
      hostLog(`[run note] not written for chat ${chatId}: ${messageOf(error)}`);
    }
  };

  return { notesFor, flushNote };
}
