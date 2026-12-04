/**
 * What this panel knows about composer command runs IT started (`composerCommandRun.ts`); everything that
 * outlives the panel is a chat row, not this.
 *
 * - `pending`: runs the host has not answered — the transcript row shows "running…" for them. A panel
 *   that reloaded mid-command has no pending runs, so an input row with no reply row after it reads as
 *   INTERRUPTED rather than running forever.
 * - `answered` + `live`: runs whose reply frame arrived, and that reply as the host pushed it. The live
 *   reply keeps the launcher's full link (token included) for this session; the stored row never has it.
 *
 * A tiny external store (`subscribe` / `snapshot`) for `useSyncExternalStore`.
 */
import type { ComposerReply } from '../../../src/composerCommands/reply';

export interface CommandRunsState {
  readonly pending: ReadonlySet<string>;
  readonly answered: ReadonlySet<string>;
  readonly live: ReadonlyMap<string, ComposerReply>;
}

export class CommandRuns {
  private state: CommandRunsState = { pending: new Set(), answered: new Set(), live: new Map() };
  private readonly listeners = new Set<() => void>();

  /** A run was started: its line is being recorded and the host asked. */
  start(runId: string): void {
    this.set({ ...this.state, pending: new Set(this.state.pending).add(runId) });
  }

  /** The run will get no reply from this panel's host (refused, or not a command after all). */
  abandon(runId: string): void {
    if (!this.state.pending.has(runId)) return;
    const pending = new Set(this.state.pending);
    pending.delete(runId);
    this.set({ ...this.state, pending });
  }

  /** The host pushed the run's reply. */
  settle(runId: string, reply: ComposerReply): void {
    const pending = new Set(this.state.pending);
    pending.delete(runId);
    this.set({
      pending,
      answered: new Set(this.state.answered).add(runId),
      live: new Map(this.state.live).set(runId, reply),
    });
  }

  /** `useSyncExternalStore`'s subscribe. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** `useSyncExternalStore`'s snapshot: a new object whenever a run changes. */
  readonly snapshot = (): CommandRunsState => this.state;

  private set(next: CommandRunsState): void {
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }
}

/** What a command's input row shows, from what is known about its run. */
export type CommandRunStatus = 'done' | 'running' | 'interrupted';

/**
 * `persistedAnswered` is the job ids that have a reply ROW in the loaded transcript (what a reload sees).
 * Neither answered nor pending ⇒ the panel that started it, or the host, went away before the reply: interrupted.
 */
export function commandRunStatus(runId: string, state: CommandRunsState, persistedAnswered: ReadonlySet<string>): CommandRunStatus {
  if (persistedAnswered.has(runId) || state.answered.has(runId)) return 'done';
  return state.pending.has(runId) ? 'running' : 'interrupted';
}
