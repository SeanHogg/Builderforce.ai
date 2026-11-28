/**
 * Records traces by running the project's OWN test command with BuilderForce's recorder injected (no AI, no project file
 * changes). One recording per root at a time; the run is a visible task ("Record traces") whose terminal the person can open,
 * and it can be stopped from the row. When it ends (any exit) its per-process files become the one recording file.
 * What it knows (recording now, how the last one ended) is merged into the Traces row of the sync status by
 * {@link withRecordingState}; a change tells its listeners, which post a sources frame so the row follows.
 *
 * ONE of these lives for the whole extension (the panels' bridges come and go; a recording must not): it never posts to a
 * panel itself, bridges subscribe with {@link TraceRecording.onChange}.
 *
 * Everything the editor provides comes in through {@link RecordingPorts}, so the state transitions are tested without one.
 */

import type { KnowledgeLastRecording, KnowledgeSyncStatus, RecordTracesResult } from "../knowledgeProtocol";
import type { RecordingFiles } from "./recordingFiles";
import { traceCommandFor, type RecorderFiles, type TraceCommand } from "./traceCommand";
import type { TraceTarget } from "./traceTargets";

/** What a started run is given: the task's identity, where and what to run. */
export interface TaskSpec extends TraceCommand { rootId: string; rootPath: string; runId: string; cwd: string }

/** A run that is already going (a task that outlived the window's extension host). */
export interface RunningRecording { rootId: string; rootPath: string; runId: string; /** The generated wrapper config to delete when it ends. */ wrapper?: string | undefined }

export interface RecordingPorts {
  findTargets(rootPath: string): Promise<TraceTarget[]>;
  /** The person's choice among several packages (the remembered one, when any, first); undefined = cancelled. */
  pick(targets: TraceTarget[], rememberedRel: string | undefined): Promise<TraceTarget | undefined>;
  /** The package (its `rel`) chosen last time for the root. */
  remembered: { get(rootId: string): string | undefined; set(rootId: string, rel: string): Promise<void> };
  /** The package's own `vitest/config` (absolute path); null when its dependencies are not installed. */
  resolveVitestConfig(packageDir: string): string | null;
  /** Starts the run as a visible task; rejects when it cannot start. */
  start(spec: TaskSpec): Promise<void>;
  /** Terminates the root's running task: true when there was one; false when no task is running for the root; throws when it cannot be terminated. */
  stop(rootId: string): boolean;
  /** The recordings already running when this started. */
  running(): RunningRecording[];
  /** A recording task started after this did (a window's task adopted late); returns the unsubscribe. */
  onStart(cb: (run: RunningRecording) => void): () => void;
  /** Deletes a file; nothing there is fine. */
  removeFile(path: string): Promise<void>;
  /** A started run ended (`exitCode` undefined when it was stopped); returns the unsubscribe. */
  onEnd(cb: (rootId: string, exitCode: number | undefined) => void): () => void;
  /** Writes a file, making its folders. */
  writeFile(path: string, text: string): Promise<void>;
  /** Where a failure goes (the log): never swallowed. */
  report(what: string, error: unknown): void;
  /** The files around a recording: privacy ignore, stale parts, merge, prune. */
  store: RecordingFiles;
  files: RecorderFiles;
  nodeOptions(): string | undefined;
  now(): Date;
}

export interface RecordingState { recording?: boolean; lastRecording?: KnowledgeLastRecording }

type Refusal = "no-tests" | "unsupported-runner" | "failed-to-start" | "dependencies-missing";

export class TraceRecording {
  /** Roots with a run going (until its files are merged), and what it is. */
  private readonly active = new Map<string, RunningRecording>();
  private readonly last = new Map<string, KnowledgeLastRecording>();
  /** Roots between the click and the run starting (a picker may be open). */
  private readonly busy = new Set<string>();
  /** Roots whose run ended and whose files are being merged: the second end event of one task is ignored. */
  private readonly finishing = new Set<string>();
  private readonly listeners = new Set<(rootId: string) => void>();
  /** An exit code that arrived while the root's files were being merged: it still goes on the row. */
  private readonly lateExit = new Map<string, number>();
  private readonly unsubscribers: (() => void)[];

  constructor(private readonly ports: RecordingPorts) {
    for (const run of ports.running()) this.active.set(run.rootId, run);
    this.unsubscribers = [
      ports.onEnd((rootId, exitCode) => { void this.ended(rootId, exitCode); }),
      ports.onStart((run) => {
        if (this.active.has(run.rootId) || this.finishing.has(run.rootId)) return;
        this.active.set(run.rootId, run);
        this.emit(run.rootId);
      }),
    ];
  }

  /** `cb` runs whenever a root's recording state changed; returns the unsubscribe. */
  onChange(cb: (rootId: string) => void): () => void {
    this.listeners.add(cb);
    return () => { this.listeners.delete(cb); };
  }

  private emit(rootId: string): void {
    for (const cb of this.listeners) cb(rootId);
  }

  stateOf(rootId: string): RecordingState {
    const last = this.last.get(rootId);
    return { ...(this.active.has(rootId) ? { recording: true } : {}), ...(last ? { lastRecording: last } : {}) };
  }

  async record(rootId: string, rootPath: string): Promise<RecordTracesResult> {
    if (this.busy.has(rootId) || this.active.has(rootId) || this.finishing.has(rootId)) return { started: false, reason: "busy" };
    this.busy.add(rootId);
    try {
      return await this.run(rootId, rootPath);
    } finally {
      this.busy.delete(rootId);
    }
  }

  /**
   * Ends the root's run (its task is terminated; the end event then merges what it wrote). False when nothing is recording.
   * A recording whose task is gone (no execution to terminate) is ended here, so the row cannot stay on Recording.
   * Throws when the task cannot be terminated (the view then says the recording could not be stopped).
   */
  stop(rootId: string): boolean {
    if (!this.active.has(rootId) || this.finishing.has(rootId)) return false;
    let terminated: boolean;
    try {
      terminated = this.ports.stop(rootId);
    } catch (error) {
      this.ports.report("record traces: stopping the run", error);
      throw error instanceof Error ? error : new Error(String(error));
    }
    if (!terminated) void this.ended(rootId, undefined);
    return true;
  }

  private async run(rootId: string, rootPath: string): Promise<RecordTracesResult> {
    let targets: TraceTarget[];
    try {
      targets = await this.ports.findTargets(rootPath);
    } catch (error) {
      this.ports.report("record traces: reading the project's packages", error);
      return this.refused(rootId, "failed-to-start");
    }
    if (targets.length === 0) return this.refused(rootId, "no-tests");
    const runnable = targets.filter((t) => t.runner !== "jest");
    if (runnable.length === 0) return this.refused(rootId, "unsupported-runner", "jest");
    const target = await this.choose(rootId, runnable);
    if (!target) return { started: false, reason: "cancelled" };
    const vitestConfigModule = target.runner === "vitest" ? this.ports.resolveVitestConfig(target.dir) ?? undefined : undefined;
    if (target.runner === "vitest" && !vitestConfigModule) return this.refused(rootId, "dependencies-missing", target.runner);
    const runId = this.ports.now().toISOString().replace(/[-:.]/g, "");
    const command = traceCommandFor({ target, rootPath, runId, files: this.ports.files, nodeOptions: this.ports.nodeOptions(), vitestConfigModule });
    this.last.delete(rootId);
    // Marked BEFORE the task starts: a run that ends before `start` resolves still finds its recording to clear.
    this.active.set(rootId, { rootId, rootPath, runId, wrapper: command.writes?.path });
    try {
      await this.ports.store.prepare(rootPath);
      await this.ports.store.claim(rootPath, runId);
      if (command.writes) await this.ports.writeFile(command.writes.path, command.writes.text);
      await this.ports.start({ ...command, rootId, rootPath, runId, cwd: target.dir });
    } catch (error) {
      this.ports.report("record traces", error);
      this.active.delete(rootId);
      await this.removeWrapper(command.writes?.path);
      return this.refused(rootId, "failed-to-start", target.runner);
    }
    this.emit(rootId);
    return { started: true, runner: target.runner };
  }

  /** The package to run: the only one; else the person's pick, the remembered package listed (and marked by the picker) first. */
  private async choose(rootId: string, runnable: TraceTarget[]): Promise<TraceTarget | undefined> {
    const first = runnable[0];
    if (runnable.length === 1) return first;
    const rememberedRel = this.ports.remembered.get(rootId);
    const ordered = [...runnable].sort((a, b) => Number(b.rel === rememberedRel) - Number(a.rel === rememberedRel));
    const picked = await this.ports.pick(ordered, ordered.some((t) => t.rel === rememberedRel) ? rememberedRel : undefined);
    if (picked && picked.rel !== rememberedRel) {
      try {
        await this.ports.remembered.set(rootId, picked.rel);
      } catch (error) {
        this.ports.report("record traces: remembering the package", error);
      }
    }
    return picked;
  }

  /** A recording that did not start: the row says why, and the call answers the same. */
  private refused(rootId: string, reason: Refusal, runner?: string): RecordTracesResult {
    this.last.set(rootId, { at: this.ports.now().toISOString(), problem: reason, ...(runner ? { runner } : {}) });
    this.emit(rootId);
    return { started: false, reason, ...(runner ? { runner } : {}) };
  }

  private async removeWrapper(path: string | undefined): Promise<void> {
    if (!path) return;
    try {
      await this.ports.removeFile(path);
    } catch (error) {
      this.ports.report("record traces: removing the generated config", error);
    }
  }

  private async ended(rootId: string, exitCode: number | undefined): Promise<void> {
    const run = this.active.get(rootId);
    if (!run || this.finishing.has(rootId)) {
      // A task's end can be announced before its process's exit (and the code then arrives alone): the code is not lost.
      if (exitCode !== undefined) this.acceptLateExit(rootId, exitCode, !!run);
      return;
    }
    this.finishing.add(rootId);
    try {
      await this.ports.store.finish(run.rootPath, run.runId);
    } catch (error) {
      // The parts stay on disk; the next recording's preparation recovers them.
      this.ports.report("record traces: merging the recorded files", error);
    } finally {
      this.finishing.delete(rootId);
      this.active.delete(rootId);
    }
    await this.removeWrapper(run.wrapper);
    const code = exitCode ?? this.lateExit.get(rootId);
    this.lateExit.delete(rootId);
    this.last.set(rootId, { at: this.ports.now().toISOString(), ...(code !== undefined ? { exitCode: code } : {}) });
    this.emit(rootId);
  }

  /** The exit code of a run that already ended without one: kept for the merge in progress, or put on the row it left. */
  private acceptLateExit(rootId: string, exitCode: number, merging: boolean): void {
    if (merging) {
      this.lateExit.set(rootId, exitCode);
      return;
    }
    const last = this.last.get(rootId);
    if (!last || last.exitCode !== undefined || last.problem !== undefined || this.active.has(rootId)) return;
    this.last.set(rootId, { ...last, exitCode });
    this.emit(rootId);
  }

  dispose(): void {
    for (const off of this.unsubscribers) off();
    this.lateExit.clear();
    this.listeners.clear();
    this.active.clear();
    this.busy.clear();
    this.finishing.clear();
  }
}

/** The sync status with the root's recording state on its Traces row. */
export function withRecordingState(status: KnowledgeSyncStatus, state: RecordingState): KnowledgeSyncStatus {
  if (!state.recording && !state.lastRecording) return status;
  return { ...status, sources: status.sources.map((row) => (row.id === "traces" ? { ...row, ...state } : row)) };
}
