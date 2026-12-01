/**
 * How a root keeps its review current, by itself (the Reviews tab's "Keep it current"):
 *
 *   commit — after a commit lands, the files it touched are read again (a changed-files-only review: the plan skips
 *            what the manifest says is unchanged). A commit is detected by a change of the repository's HEAD sha,
 *            observed through the watcher the host hands in (the repository's HEAD, reflog and branch refs, wherever git keeps
 *            them: a subfolder, a worktree or a submodule included), debounced so a burst of ref writes is one look;
 *   night  — a full review at 02:00 local time while the editor is open (one timer, always computed to the NEXT 02:00),
 *            skipped when HEAD is where the last scheduled review ran and nothing is uncommitted, and when the machine woke
 *            more than {@link NIGHT_LATE_MS} after 02:00;
 *   ask    — nothing runs until the person presses the button.
 *
 * The choice is kept per root in the host's workspace state (`keepKey`). Nothing starts while a review of the root is
 * running (this module's own, or any other: `isReviewing`), and `dispose` stops every watcher and timer.
 *
 * No `vscode` here: the watcher, the memento, the clock, the git read and the review itself are the host's ports
 * (`reviewScheduleHost.ts` makes them), so the rules are tested without an editor.
 */

import type { KnowledgeKeep } from "../knowledgeProtocol";
import { messageOf } from "../../shared/messageOf";
import { createScheduleRecorder, storedText, type RunEnd, type ScheduleDiagnostics, type TriggerKind } from "./reviewScheduleDiagnostics";
import { scheduleStatus, type ScheduleStatus } from "./reviewScheduleStatus";

export type { KnowledgeKeep };
export type { ScheduleDiagnostics };

export const DEFAULT_KEEP: KnowledgeKeep = "ask";
/** The local hour the nightly full review starts at. */
export const NIGHT_HOUR = 2;
/** A burst of ref writes (a commit touches several files) settles for this long before HEAD is read. */
export const COMMIT_DEBOUNCE_MS = 2_000;

/** A nightly review that wakes later than this after its 02:00 (the machine slept through it) is skipped until the next night. */
export const NIGHT_LATE_MS = 60 * 60 * 1000;

/** The workspaceState key of a root's choice. */
export const keepKey = (rootId: string): string => `builderforce.knowledge.keep.${rootId}`;
const KEEP_PREFIX = keepKey("");
/** The workspaceState key of the HEAD sha a scheduled review last ran at (the nightly skips while HEAD has not moved). */
export const lastHeadKey = (rootId: string): string => `builderforce.knowledge.lastHead.${rootId}`;

export const isKeep = (value: unknown): value is KnowledgeKeep => value === "commit" || value === "night" || value === "ask";

/** Milliseconds from `now` (epoch ms) to the next local 02:00: today's when it is still ahead, else tomorrow's. */
export function msUntilNextNight(now: number): number {
  const next = new Date(now);
  next.setHours(NIGHT_HOUR, 0, 0, 0);
  if (next.getTime() <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now;
}

export interface ScheduleMemento {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void>;
  /** Every key held (the workspace state lists them): a stored choice for a root that is not a workspace folder is found here. */
  keys?(): readonly string[];
}

export interface ScheduleRoot { rootId: string; rootPath: string }

export type { ScheduleStatus };

/** How a scheduled review ended, as the host's `review` reports it: a run's end, or that the plan had no file to read. */
export type ScheduledReviewEnd = RunEnd | "skipped-no-files";

/** The longest `set` waits for the watch to say whether the root is in a repository, so its answer can name it. */
export const REPOSITORY_WAIT_MS = 3_000;

export interface ReviewScheduleDeps {
  /** The workspace state; undefined before activation hands it in (the choice is then kept in memory only). */
  memento(): ScheduleMemento | undefined;
  /** The workspace folders: every one is armed from its saved choice. */
  roots(): readonly ScheduleRoot[];
  /** Any root a review can name (a workspace folder or a subfolder of one); undefined when it is gone. */
  resolveRoot(rootId: string): ScheduleRoot | undefined;
  /** Whether workspace code may run (reviews read the workspace); default true. Nothing arms while it is false. */
  trusted?(): boolean;
  /**
   * Calls `onChange` whenever the repository's refs under `rootPath` may have moved. `repository` settles false when
   * `rootPath` is in no git repository (nothing is then watched); absent ⇒ true.
   */
  watchCommits(rootPath: string, onChange: () => void): { dispose(): void; repository?: Promise<boolean> };
  /** True when the working tree under `rootPath` has uncommitted changes; absent ⇒ assume so. */
  hasPending?(rootPath: string): Promise<boolean>;
  /** The repository's current HEAD sha; undefined when git cannot say. */
  head(rootPath: string): Promise<string | undefined>;
  /** A review of the root is running now, whoever started it. */
  isReviewing(rootId: string): boolean;
  /** Runs one review of the root and resolves when it has ended (how, when the host knows); `force` reads every file. Never rejects. */
  review(rootId: string, force: boolean): Promise<ScheduledReviewEnd | void>;
  /** A caught error: reported, never swallowed. */
  report(error: unknown, operation: string): void;
  now?: () => number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  debounceMs?: number;
}

interface Armed {
  keep: KnowledgeKeep;
  stop(): void;
  /** Settles (never rejects) once the arm knows whether the root is in a repository; absent when it has nothing to find out. */
  found?: Promise<void>;
}

export class ReviewSchedule {
  private readonly armed = new Map<string, Armed>();
  private readonly inFlight = new Set<string>();
  private readonly kept = new Map<string, KnowledgeKeep>();
  /** Roots whose "after a commit" watch found no git repository. */
  private readonly noRepo = new Set<string>();
  private disposed = false;

  constructor(private readonly deps: ReviewScheduleDeps) {}

  private readonly now = (): number => (this.deps.now ?? Date.now)();
  private readonly setTimer = (run: () => void, ms: number): unknown => (this.deps.setTimer ?? ((r, m) => setTimeout(r, m)))(run, ms);
  private readonly clearTimer = (timer: unknown): void => (this.deps.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>)))(timer);
  /** The last save and the last trigger decision per root, for Copy diagnostics (`reviewScheduleDiagnostics.ts`). */
  private readonly recorder = createScheduleRecorder(() => this.now());

  /** The root's choice: what was saved, else `ask`. */
  get(rootId: string): KnowledgeKeep {
    const stored = this.deps.memento()?.get<unknown>(keepKey(rootId));
    return isKeep(stored) ? stored : this.kept.get(rootId) ?? DEFAULT_KEEP;
  }

  /**
   * What the card shows: the choice, what is armed, and — when the choice is not armed — why not (an untrusted workspace, a folder
   * not open here, no repository), when the next nightly review is due, and the last automatic review's decision and end.
   */
  status(rootId: string): ScheduleStatus {
    const armed = this.armed.get(rootId)?.keep;
    const last = this.recorder.lastAutomatic(rootId);
    return scheduleStatus({
      keep: this.get(rootId),
      trusted: this.deps.trusted?.() !== false,
      rootOpen: !!this.deps.resolveRoot(rootId),
      noRepository: this.noRepo.has(rootId),
      armed: armed === "commit" || armed === "night" ? armed : undefined,
      nextNightAt: armed === "night" ? this.now() + msUntilNextNight(this.now()) : undefined,
      last,
    });
  }

  /**
   * Saves the choice and arms (or disarms) the root at once, and answers the root's status AFTER arming — so a choice that cannot
   * run says why in the same answer. For "after a commit" it waits (at most {@link REPOSITORY_WAIT_MS}) for the watch to find out
   * whether the root is in a repository. Rejects when the choice could not be saved.
   */
  async set(rootId: string, keep: KnowledgeKeep): Promise<ScheduleStatus> {
    this.kept.set(rootId, keep);
    try {
      await this.deps.memento()?.update(keepKey(rootId), keep);
    } catch (error) {
      // The caller gets the rejection (the card says it did not save); the diagnostics keep what the memento said.
      this.recorder.set(rootId, keep, messageOf(error));
      throw error;
    }
    this.recorder.set(rootId, keep);
    this.arm(rootId);
    await this.repositoryKnown(rootId);
    return this.status(rootId);
  }

  /** Resolves when the root's arm knows whether it is in a repository, or after {@link REPOSITORY_WAIT_MS}, whichever is first. */
  private async repositoryKnown(rootId: string): Promise<void> {
    const found = this.armed.get(rootId)?.found;
    if (!found) return;
    let timer: unknown;
    const waited = new Promise<void>((resolve) => { timer = this.setTimer(resolve, REPOSITORY_WAIT_MS); });
    await Promise.race([found, waited]);
    this.clearTimer(timer);
  }

  /** What Copy diagnostics prints about a root's schedule: the choice, what is stored, what is armed, and the last save and trigger. */
  diagnostics(rootId: string): ScheduleDiagnostics {
    const memento = this.deps.memento();
    const lastSet = this.recorder.lastSet(rootId);
    const lastTrigger = this.recorder.lastTrigger(rootId);
    const armed = this.armed.get(rootId)?.keep;
    return {
      keep: this.get(rootId),
      stored: storedText(memento?.get<unknown>(keepKey(rootId))),
      memento: !!memento,
      trusted: this.deps.trusted?.() !== false,
      armed: armed === "commit" || armed === "night" ? armed : "none",
      noRepository: this.noRepo.has(rootId),
      ...(lastSet ? { lastSet } : {}),
      ...(lastTrigger ? { lastTrigger } : {}),
    };
  }

  /**
   * Arms every root with a saved choice: each workspace folder, and any other root (a subfolder) whose choice is stored.
   * Called at activation, whenever the workspace folders change, and when the workspace is trusted.
   */
  refresh(): void {
    const stored = (this.deps.memento()?.keys?.() ?? []).filter((k) => k.startsWith(KEEP_PREFIX)).map((k) => k.slice(KEEP_PREFIX.length));
    const ids = new Set([...this.deps.roots().map((r) => r.rootId), ...this.kept.keys(), ...stored]);
    for (const rootId of [...this.armed.keys()]) if (!ids.has(rootId)) this.disarm(rootId);
    for (const rootId of ids) this.arm(rootId);
  }

  private disarm(rootId: string): void {
    this.armed.get(rootId)?.stop();
    this.armed.delete(rootId);
    this.noRepo.delete(rootId);
  }

  private arm(rootId: string): void {
    // Reviews read the workspace's files and run git in it: nothing arms in an untrusted workspace.
    if (this.disposed || this.deps.trusted?.() === false) return;
    const root = this.deps.resolveRoot(rootId);
    if (!root) { this.disarm(rootId); return; }
    const keep = this.get(rootId);
    if (this.armed.get(rootId)?.keep === keep) return;
    this.disarm(rootId);
    if (keep === "ask") return;
    this.armed.set(rootId, keep === "commit" ? { keep, ...this.watchCommits(root) } : { keep, stop: this.nightly(root) });
  }

  /** Starts a review unless one of the root is already running; the HEAD it ran at is remembered once it ends. */
  private trigger(rootId: string, force: boolean, kind: TriggerKind): void {
    if (this.disposed) return;
    if (this.inFlight.has(rootId)) return this.recorder.trigger(rootId, kind, "skipped-in-flight");
    if (this.deps.isReviewing(rootId)) return this.recorder.trigger(rootId, kind, "skipped-reviewing");
    this.recorder.trigger(rootId, kind, "started");
    this.inFlight.add(rootId);
    void this.deps.review(rootId, force)
      .then((end) => this.recordEnd(rootId, kind, end))
      .catch((error: unknown) => {
        this.recorder.trigger(rootId, kind, "started", messageOf(error));
        this.recorder.runEnded(rootId, kind, "failed");
        this.deps.report(error, "scheduled review");
      })
      .then(() => this.recordHead(rootId))
      .finally(() => this.inFlight.delete(rootId));
  }

  /** How the review the trigger started ended: a plan with no file to read is a skip the person can be told about; any other end is the run's. */
  private recordEnd(rootId: string, kind: TriggerKind, end: ScheduledReviewEnd | void): void {
    if (end === "skipped-no-files") this.recorder.trigger(rootId, kind, "skipped-no-files");
    else if (end) this.recorder.runEnded(rootId, kind, end);
  }

  private async recordHead(rootId: string): Promise<void> {
    try {
      const root = this.deps.resolveRoot(rootId);
      const sha = root ? await this.deps.head(root.rootPath) : undefined;
      if (sha) await this.deps.memento()?.update(lastHeadKey(rootId), sha);
    } catch (error) {
      this.deps.report(error, "review schedule: remember HEAD");
    }
  }

  /** The nightly review is due unless HEAD is where the last scheduled review ran and the working tree has nothing uncommitted. */
  private async nightDue({ rootId, rootPath }: ScheduleRoot): Promise<boolean> {
    const sha = await this.deps.head(rootPath);
    if (sha === undefined || sha !== this.deps.memento()?.get<string>(lastHeadKey(rootId))) return true;
    return (await this.deps.hasPending?.(rootPath)) ?? true;
  }

  private watchCommits({ rootId, rootPath }: ScheduleRoot): Pick<Armed, "stop" | "found"> {
    let seen: string | undefined;
    let timer: unknown;
    let stopped = false;
    // The sha the repository is at now is the baseline: only a CHANGE from it is a commit.
    void this.deps.head(rootPath).then((sha) => { seen ??= sha; }, (error: unknown) => this.deps.report(error, "review schedule: read HEAD"));
    const look = (): void => {
      timer = undefined;
      void this.deps.head(rootPath).then((sha) => {
        if (stopped || sha === undefined) return;
        if (sha === seen) return this.recorder.trigger(rootId, "commit", "skipped-no-change");
        seen = sha;
        this.trigger(rootId, false, "commit");
      }, (error: unknown) => this.deps.report(error, "review schedule: read HEAD"));
    };
    const watcher = this.deps.watchCommits(rootPath, () => {
      if (timer !== undefined) this.clearTimer(timer);
      timer = this.setTimer(look, this.deps.debounceMs ?? COMMIT_DEBOUNCE_MS);
    });
    // A root in no repository has nothing to watch: the card says so rather than promising a review that never comes.
    // A watch that does not say (`repository` absent ⇒ true) has nothing to find out, so `set` has nothing to wait for either.
    const found = watcher.repository && watcher.repository.then((inRepository) => { if (!inRepository && !stopped) this.noRepo.add(rootId); }, (error: unknown) => this.deps.report(error, "review schedule: find repository"));
    return {
      found,
      stop: () => {
        stopped = true;
        if (timer !== undefined) this.clearTimer(timer);
        watcher.dispose();
      },
    };
  }

  private nightly(root: ScheduleRoot): () => void {
    let timer: unknown;
    let stopped = false;
    const schedule = (): void => {
      const ms = msUntilNextNight(this.now());
      const target = this.now() + ms;
      timer = this.setTimer(() => {
        if (stopped) return;
        schedule();
        // Woken long after 02:00 (the machine slept through it): tonight is skipped, not run in the middle of the day.
        if (this.now() > target + NIGHT_LATE_MS) return this.recorder.trigger(root.rootId, "night", "skipped-late");
        this.nightDue(root).then(
          (due) => { if (due) this.trigger(root.rootId, true, "night"); else this.recorder.trigger(root.rootId, "night", "skipped-unchanged"); },
          (error: unknown) => this.deps.report(error, "review schedule: read HEAD"),
        );
      }, ms);
    };
    schedule();
    return () => { stopped = true; if (timer !== undefined) this.clearTimer(timer); };
  }

  dispose(): void {
    this.disposed = true;
    for (const rootId of [...this.armed.keys()]) this.disarm(rootId);
  }
}
