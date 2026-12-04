/**
 * One root's background indexing (PRD 41 B6, §6 "Open a folder, offline" and "Edit a file") — pure over ports:
 *
 *   reconcile  — the reconciling plan (L0) → open/visible changed files first (L1, through the edited-file queue when the
 *                root has a manifest) → the whole-tree map pass once the person is quiet (L1), with the fact graph's sync
 *                (`syncFacts`) in the same pass → `onFactsChanged` (L2) → L3 owed. A plan that found nothing moved still
 *                syncs the fact graph ONCE per session (the `facts` long pass): it lives in memory, so a reload starts empty;
 *   edits      — watcher batches go to a priority queue drained in ≤50 ms slices that yield on a keystroke; each slice
 *                re-extracts its files (`extractEdited`: unchanged content is an early cutoff, nothing more runs) and hands
 *                the changed ones to `onFactsChanged` (L2). A batch over {@link BULK_EDIT_FILES} (a branch switch) goes to
 *                the reconcile and its map pass instead. A file the manifest does not know asks for a reconcile — only when
 *                the plan would list it, and at most once per `UNKNOWN_RECONCILE_MS`;
 *   L3         — the analyzers' pass ONLY when a person asks for it ({@link RootIndexer.requestL3}), and the queued L3 tasks an
 *                agent run asked for, on their idle and mains-power gate (`l3Gate.ts`, §12.3). Nothing here starts L3 on its own.
 *
 * Long passes (`indexPasses.ts`) have their own abort signal: a keystroke stops one (it reruns when quiet), a person's
 * review preempts one ({@link RootIndexer.preempt}), and slices and passes never run on the root at the same time.
 *
 * `onFactsChanged(changedPaths, changedKinds)` is the ONE step after facts change: the incremental FactRule evaluator
 * (WS4, `factIndex.ts`) has run in the ports' extract step, and `changedKinds` are the fact kinds that really moved
 * (a comment edit moves only `content`). Queue priorities: `nearPriority.ts`.
 */

import { BULK_EDIT_FILES, LONG_PASS_IDLE_MS, PREEMPT_HOLD_MAX_MS } from "./indexBudget";
import { ReconcileLoop } from "./reconcileLoop";
import { UnknownReconcile } from "./unknownReconcile";
import { ALL_FACT_KINDS, type FactKind, type IndexLevel, type IndexLevelStatus, type IndexPauseReason } from "./indexLevels";
import { PassGuard } from "./indexPasses";
import { waitUntil } from "./indexWaits";
import type { IndexPlan } from "./indexReconcile";
import { IndexQueue, PRIORITY, SliceRunner } from "./indexScheduler";
import { L3Gate } from "./l3Gate";
import type { L3RequestOptions } from "./l3Requests";
import { NearPriority } from "./nearPriority";
import type { RootIndexerDeps } from "./rootIndexerPorts";

export type { FactsMoved, IndexRootPorts, IndexTelemetry, RootIndexerDeps } from "./rootIndexerPorts";

/** How long `dispose` waits for a plan walk in progress. */
export const DISPOSE_PLAN_WAIT_MS = 2_000;

const union = (...lists: ReadonlyArray<readonly string[]>): string[] => [...new Set(lists.flat())].sort();

export class RootIndexer {
  private readonly queue = new IndexQueue();
  private readonly runner: SliceRunner;
  private readonly passes: PassGuard;
  private readonly l3: L3Gate;
  private readonly near: NearPriority;
  private ready: IndexLevel | null = null;
  private working: IndexLevel | null = null;
  private files: number | undefined;
  private lastPlan: IndexPlan | undefined;
  private readonly loop: ReconcileLoop;
  /** The fact graph caught up with a whole listing this session. */
  private factsSynced = false;
  private cycleStart = 0;
  private planned = false;
  /** A reconcile ran to its end this session: later ones retry a pending L3 request only through the idle gate. */
  private reconciledOnce = false;
  private recent: ReadonlySet<string> = new Set();
  /** The hand-over from the live view's own watcher: waited for once, before this indexer's first write on the root. */
  private liveHandover: Promise<void> | undefined;
  private readonly unknown: UnknownReconcile;
  private disposed = false;
  /** The slice runner stopped for the host's heap budget and has not drained since: the status says so. */
  private memoryDeferred = false;
  /** The plan walk waits for the host's heap budget ({@link whenAdmitted}): the status says so while it does. Apart from the runner's flag, which it must not clear. */
  private planDeferred = false;

  constructor(private readonly deps: RootIndexerDeps) {
    this.loop = new ReconcileLoop({
      once: () => this.reconcileOnce(),
      whenQuiet: () => this.whenQuiet(),
      disposed: () => this.disposed,
      log: deps.log,
      settled: () => this.reconcileSettled(),
    });
    this.runner = new SliceRunner(this.queue, {
      clock: deps.clock,
      pausedBy: () => this.pausedBy(),
      work: (batch) => this.editedSlice(batch),
      onDrained: () => { this.memoryDeferred = false; if (!this.passes.running) this.working = null; this.emit(); },
      onPaused: () => this.emit(),
      onError: (error) => deps.log("index slice", error),
      // Persistent in the status (`deferred`) until the queue drains, not only a journal line the person never sees.
      ...(deps.admit ? { admit: () => deps.admit!(), onDeferred: () => { this.memoryDeferred = true; this.emit(); } } : {}),
    });
    this.unknown = new UnknownReconcile({
      clock: deps.clock, reconcile: () => this.reconcile(), disposed: () => this.disposed, log: deps.log,
      wouldList: async (paths: readonly string[]) => (deps.ports.wouldList ? deps.ports.wouldList(paths) : [...paths]),
    });
    this.passes = new PassGuard(deps.clock, () => this.runner.settled(), () => { if (!this.disposed) void this.runner.kick(); });
    this.near = new NearPriority({
      priorityOf: (p) => deps.priorityOf(p),
      ...(deps.openPaths ? { openPaths: () => deps.openPaths!() } : {}),
      ...(deps.ports.near ? { near: (seeds: readonly string[]) => deps.ports.near!(seeds) } : {}),
    });
    this.l3 = new L3Gate({
      deps, passes: this.passes,
      disposed: () => this.disposed, reconciling: () => !!this.loop.running, sliceBusy: () => this.runner.busy,
      ready: () => this.ready, lastPlan: () => this.lastPlan,
      setWorking: (level) => { this.working = level; }, emit: () => this.emit(), handover: () => this.handover(),
      factsChanged: (paths, kinds) => this.factsChanged(paths, kinds), levelReady: (level, since) => this.levelReady(level, since),
    });
  }

  get rootId(): string { return this.deps.ports.rootId; }

  /** The reconciling plan and the levels after it. Coalesces: a call while one runs runs once more after it. */
  reconcile(): Promise<void> {
    return this.loop.request();
  }

  /** The reconcile loop ended. */
  private reconcileSettled(): void {
    this.working = null;
    this.emit();
    // A request that came before the levels were ready runs now (only a requested pass: nothing starts L3 on its own) — at
    // the session's FIRST reconcile only. A later one (every refocus runs one) takes the tick's idle gate, so a refocus
    // between bursts of typing never restarts the analysis.
    const first = !this.reconciledOnce;
    this.reconciledOnce = true;
    if (this.l3.pending && !this.disposed) void this.l3.retryRequested(first);
  }

  /** Watcher batch (root-relative paths): queued by priority and drained in slices; a bulk batch goes to the reconcile. */
  edited(paths: readonly string[]): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (paths.length > BULK_EDIT_FILES) return this.reconcile();
    for (const p of paths) this.queue.push(p, this.priorityOf(p));
    this.emit();
    return this.runner.kick();
  }

  /** The gate opened again (typing stopped, focus returned): the queue resumes. */
  resume(): Promise<void> {
    this.emit();
    return this.runner.kick();
  }

  /** A keystroke: the long pass running now stops at once; it reruns when the person is quiet. */
  pauseLongPass(): void {
    this.passes.abort();
  }

  /** An agent run started: a running L3 pass (and queued L3 task) stops; the map and facts passes carry on. */
  pauseL3(): void {
    this.passes.abortKind("l3");
  }

  /**
   * A person's review needs the root: the long pass stops, and this resolves once it has, with the release of the hold that
   * keeps new passes off until the person's review holds the root itself (see `preemptBackground`).
   */
  preempt(): Promise<() => void> {
    return this.passes.preempt(PREEMPT_HOLD_MAX_MS);
  }

  /**
   * A person asked for L3 on this root — `scope` `""` — or on its sub-folder root `scope` (the knowledge view opened on it):
   * the analyzers' pass runs now when it has work and the root allows it, else it stays requested and the tick starts it
   * (`l3Gate.ts`). True when the analysis is current at the end. `explicit` (the retry command): a pass runs even when the
   * analysis looks current, and no view closing drops the ask.
   */
  requestL3(scope = "", opts: L3RequestOptions = {}): Promise<boolean> {
    return this.l3.request(scope, opts);
  }

  /** The person stopped looking (the knowledge view closed): a request of `scope` not started yet is dropped. */
  withdrawL3(scope = ""): void {
    this.l3.withdraw(scope);
  }

  /**
   * The indexer's periodic check (`BackgroundIndexer`): a pending L3 request whose root is now quiet, the once-per-session
   * fact-store sweep when idle, then ONE queued L3 task of the root (`rootPath`) on its idle and mains-power gate. Starts no L3
   * nobody asked for.
   */
  async tick(rootPath: string): Promise<void> {
    await this.l3.retryRequested();
    await this.l3.maybeSweep();
    await this.l3.runL3Task(rootPath);
  }

  /** Runs ONE queued L3 task of this root under the L3 gate; true when one ran to the end (`l3Gate.ts`). */
  runL3Task(rootPath: string): Promise<boolean> {
    return this.l3.runL3Task(rootPath);
  }

  status(): IndexLevelStatus {
    const paused = this.queue.size > 0 ? this.pausedBy() : undefined;
    return {
      rootId: this.rootId,
      ready: this.ready,
      working: this.working,
      pending: this.queue.size,
      ...(this.files !== undefined ? { files: this.files } : {}),
      ...(paused ? { paused } : {}),
      ...((this.memoryDeferred && this.queue.size > 0) || this.planDeferred ? { deferred: "memory" as const } : {}),
      ...(this.l3.pending && this.l3.waiting ? { l3Waiting: this.l3.waiting } : {}),
    };
  }

  /**
   * Stops everything and resolves once nothing writes: the long pass and the slice in flight are awaited to their end.
   * A plan walk in progress (it cannot be aborted, and writes only its stat rows, whose failed save is logged) is awaited
   * at most {@link DISPOSE_PLAN_WAIT_MS}.
   */
  async dispose(): Promise<void> {
    this.disposed = true;
    this.unknown.dispose();
    this.passes.dispose();
    this.runner.stop();
    const quiet = <T>(p: Promise<T> | undefined): Promise<unknown> => (p ?? Promise.resolve()).catch(() => undefined);
    const planWait = new Promise<void>((resolve) => { this.deps.clock.setTimeout(resolve, DISPOSE_PLAN_WAIT_MS); });
    await Promise.all([quiet(this.passes.settled()), quiet(this.runner.settled()), Promise.race([quiet(this.loop.running), planWait])]);
  }

  private handover(): Promise<void> {
    return (this.liveHandover ??= (this.deps.ports.liveIdle?.() ?? Promise.resolve()).catch((error: unknown) => this.deps.log("live hand-over", error)));
  }

  private pausedBy(): IndexPauseReason | undefined {
    return this.deps.gate.pausedBy() ?? (this.passes.running ? "pass" : undefined);
  }

  private emit(): void {
    if (!this.disposed) this.deps.publish(this.status());
  }

  private priorityOf(path: string): number {
    return this.near.priorityOf(path, this.recent);
  }

  /** The L2 step; the near level re-reads the import graph only when `structure` moved. */
  private async factsChanged(paths: readonly string[], kinds: readonly FactKind[] | undefined): Promise<void> {
    const moved = kinds ?? ALL_FACT_KINDS;
    await this.deps.ports.onFactsChanged(paths, moved);
    this.near.factsChanged(moved);
  }

  /** A level reached. Telemetry only when the level actually changed (a refocus that finds nothing new reports nothing). */
  private levelReady(level: IndexLevel, since: number = this.cycleStart): void {
    const changed = this.ready !== level;
    this.ready = level;
    if (changed) this.deps.telemetry("index.level_ready", { level, ms: Math.max(0, this.deps.clock.now() - since), files: this.files ?? 0 });
    this.emit();
  }

  private async reconcileOnce(): Promise<void> {
    this.working = 0;
    this.emit();
    // Read beside the plan, never waited on by it: a slow or absent git only loses the ordering hint.
    void this.deps.ports.recent?.().then((r) => { this.recent = r; }, (error: unknown) => this.deps.log("recent commits", error));
    // The plan walk (31k files hashed in this heap) asks the host heap gate like every other heavy step.
    if (!(await this.whenAdmitted())) return;
    // The cycle's clock starts when the work does: `index.level_ready` ms excludes the wait for memory.
    this.cycleStart = this.deps.clock.now();
    const plan = await this.deps.ports.plan();
    if (this.disposed) return;
    this.lastPlan = plan;
    this.files = plan.files;
    const moved = plan.changed.length > 0 || plan.removed.length > 0;
    if (!this.planned || moved) this.deps.telemetry("index.plan_ms", { ms: plan.ms, files: plan.files, changed: plan.changed.length });
    this.planned = true;
    if (!moved) {
      // Nothing moved since the manifest: the knowledge and what is derived from it are current (L3 stays as it was)…
      if (this.ready === null || this.ready < 2) { this.levelReady(0); this.levelReady(1); this.levelReady(2); }
      // …but the fact graph lives in memory: once per session it catches up with the listing, as a long pass.
      if (!this.factsSynced && this.deps.ports.syncFacts) await this.factsPass(plan);
      return;
    }
    this.levelReady(0);
    this.working = 1;
    // Open and visible files first: a reviewed root re-extracts them through the edited-file queue right away.
    if (plan.reviewed) {
      // Only files the manifest knows: a new one has no reviewed hash to re-extract against and waits for the map pass.
      const first = plan.changed.filter((p) => plan.detail.prior.has(p) && this.priorityOf(p) <= PRIORITY.visible);
      if (first.length > 0) await this.edited(first);
    }
    // The whole tree waits until the person is quiet (and no review of theirs runs): it is the long pass.
    if (!(await this.whenQuiet())) return;
    const outcome = await this.passes.run("map", async (signal) => {
      await this.handover();
      const map = await this.deps.ports.mapPass(plan, { analyzers: false, signal });
      const facts = signal.aborted || !this.deps.ports.syncFacts ? undefined : await this.deps.ports.syncFacts(plan, signal);
      return { map, facts };
    });
    if (this.disposed) return;
    if ("aborted" in outcome) { this.loop.passAborted(); return; }
    this.levelReady(1);
    this.working = 2;
    this.emit();
    const { map, facts } = outcome.value;
    if (facts) this.factsSynced = true;
    // The knowledge graph's sources moved (content); the fact graph says which kinds of facts did.
    const kinds = facts ? ALL_FACT_KINDS.filter((k) => k === "content" || facts.changedKinds.includes(k)) : map.changedKinds;
    await this.factsChanged(union(map.changed, plan.removed, facts?.changedPaths ?? []), kinds);
    this.l3.changed();
    this.levelReady(2);
  }

  /** The once-per-session fact-graph sync of an unchanged tree: a long pass after quiet, reported through the L2 step. */
  private async factsPass(plan: IndexPlan): Promise<void> {
    if (!(await this.whenQuiet())) return;
    this.working = 2;
    this.emit();
    const outcome = await this.passes.run("facts", async (signal) => { await this.handover(); return this.deps.ports.syncFacts!(plan, signal); });
    if (this.disposed) return;
    if ("aborted" in outcome) { this.loop.passAborted(); return; }
    this.factsSynced = true;
    const { changedPaths, changedKinds } = outcome.value;
    if (changedPaths.length > 0 || changedKinds.length > 0) await this.factsChanged(changedPaths, changedKinds);
  }

  /**
   * True once the host heap gate admits the plan walk; false when disposed. The wait is UNBOUNDED on purpose: a root that cannot
   * be planned under the budget stays deferred (and says so: `deferred: "memory"`) rather than walk its tree and risk the host.
   */
  private async whenAdmitted(): Promise<boolean> {
    const { admit } = this.deps;
    if (!admit) return true;
    try {
      return await this.waitFor(() => {
        const admitted = admit();
        if (this.planDeferred === admitted) { this.planDeferred = !admitted; this.emit(); }
        return admitted;
      });
    } finally {
      this.planDeferred = false;
    }
  }

  /** The ONE poll loop of the gates (`indexWaits.ts`), at the indexer's cadence. */
  private waitFor(condition: () => boolean): Promise<boolean> {
    return waitUntil(this.deps.clock, this.deps.quietPollMs ?? 500, () => this.disposed, condition);
  }

  /** Resolves true once the person is quiet, no review runs, no preemption holds and no pass (an L3) runs; false when disposed meanwhile. */
  private whenQuiet(): Promise<boolean> {
    return this.waitFor(() => !this.deps.gate.pausedBy() && this.deps.gate.idleForMs() >= LONG_PASS_IDLE_MS && !this.passes.held() && !this.passes.running
      && !this.deps.ports.busy?.() && (this.deps.admit?.() ?? true));
  }

  private async editedSlice(batch: string[]): Promise<void> {
    this.working = 1;
    this.emit();
    await this.handover();
    if (this.disposed) return;
    const { changed, unreviewed, changedKinds } = await this.deps.ports.extractEdited(batch);
    if (this.disposed) return;
    if (unreviewed.length > 0) void this.unknown.ask(unreviewed);
    // Early cutoff: content unchanged ⇒ no facts moved ⇒ nothing derived reruns.
    if (changed.length === 0) return;
    this.working = 2;
    this.emit();
    await this.factsChanged(changed, changedKinds);
    this.l3.changed();
    if (this.ready === 3) this.ready = 2;
  }
}
