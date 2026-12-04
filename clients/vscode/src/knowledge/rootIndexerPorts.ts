/**
 * The contract of a root's background indexer (`rootIndexer.ts`): what the host gives it (`IndexRootPorts`, `RootIndexerDeps`)
 * and what it reports. Types only; `rootIndexer.ts` re-exports them, so importers keep one place to ask.
 */

import type { PowerSourcePort } from "../power/powerSource";
import type { ActivityGate, Clock } from "./indexBudget";
import type { FactKind, IndexLevelStatus } from "./indexLevels";
import type { IndexPlan } from "./indexReconcile";
import type { L3StatePort } from "./l3Persist";

/** What one step of the fact graph moved. */
export interface FactsMoved { changedPaths: readonly string[]; changedKinds: readonly FactKind[] }

export interface IndexRootPorts {
  rootId: string;
  /** The reconciling plan (L0). */
  plan(): Promise<IndexPlan>;
  /**
   * Re-extracts edited files: `changed` had new content, `unreviewed` are not in the manifest. `changedKinds` are the
   * fact kinds that moved (PRD 41 §B1, from the fact graph's kind hashes); absent ⇒ every kind.
   */
  extractEdited(paths: readonly string[]): Promise<{ changed: string[]; unreviewed: string[]; changedKinds?: readonly FactKind[] }>;
  /**
   * A map-only pass of the review over `plan` (L1); with `analyzers` the bundled analyzers run too (L3). Returns the paths it
   * extracted and, when known, the kinds that moved — and the reasons of the analyzers that FAILED (the review records a
   * failure and goes on; L3 treats any as a failed pass).
   */
  mapPass(plan: IndexPlan, opts: { analyzers: boolean; signal: AbortSignal; fresh?: boolean }): Promise<{ changed: string[]; changedKinds?: readonly FactKind[]; analyzerFailures?: readonly string[] }>;
  /**
   * The analyzers' pass of the sub-folder root at `rel` (its own plan and review, the analysis scoped to it). Absent ⇒ none.
   * `fresh` (with `mapPass`'s too): the person asked to analyse again — no cached analysis stands in for the analyzers.
   */
  subRootPass?(rel: string, signal: AbortSignal, opts?: { fresh?: boolean }): Promise<{ analyzerFailures?: readonly string[] }>;
  /** The fact graph catches up with the plan's whole listing (extracts what moved, drops what is gone). Absent ⇒ no fact graph. */
  syncFacts?(plan: IndexPlan, signal: AbortSignal): Promise<FactsMoved>;
  /** Sweeps the fact store's unreferenced objects (run from the L3 gate's idle hook, once per session). Absent ⇒ no store. */
  sweepFacts?(): Promise<number>;
  /** The step after facts changed (L2): the incremental FactRule evaluator has run; the graph's readers re-read. */
  onFactsChanged(changedPaths: readonly string[], changedKinds: readonly FactKind[]): Promise<void>;
  /** The files within 2 import hops of these (B6 scheduling 3), by the root's current facts. Absent ⇒ no near level. */
  near?(seeds: readonly string[]): ReadonlySet<string>;
  /** A review of the root is running (the person's): long passes wait for it. */
  busy?(): boolean;
  /** An agent/chat run is executing: only L3 (the analyzers, seconds of CPU) waits for it. */
  agentBusy?(): boolean;
  /** What L3 completed, kept across restarts, and the root's crash quarantine (`l3Persist.ts`). Absent ⇒ the first request of a session runs a pass. */
  l3State?: L3StatePort;
  /** Files the root's recent commits touched (`git log -n 200`): queued ahead of the rest (B6 scheduling 4). */
  recent?(): Promise<ReadonlySet<string>>;
  /** Of these unknown paths, the ones the plan would list (not ignored, not under a skipped folder). Absent ⇒ all. */
  wouldList?(paths: readonly string[]): Promise<string[]>;
  /** Resolves once the live view's own watcher has no batch in flight on the root (bounded): awaited before the first write. */
  liveIdle?(): Promise<void>;
}

export type IndexTelemetry = (name: "index.level_ready" | "index.plan_ms", props: Record<string, number | string>) => void;

export interface RootIndexerDeps {
  ports: IndexRootPorts;
  clock: Clock;
  gate: Pick<ActivityGate, "pausedBy" | "idleForMs">;
  power: PowerSourcePort;
  /** The file's queue priority (open in an editor, visible, …) — `PRIORITY`. */
  priorityOf(path: string): number;
  /** Root-relative paths of the files open in editors: the seeds of the near level. Absent ⇒ no near level. */
  openPaths?(): readonly string[];
  publish(status: IndexLevelStatus): void;
  telemetry: IndexTelemetry;
  log(what: string, error: unknown): void;
  /** How often a long pass re-checks that the person is quiet. */
  quietPollMs?: number;
  /**
   * The host heap gate (`hostHeapBudget.ts` `admitHeavy`): false ⇒ a pass (a slice, a long pass, an L3 pass) is deferred, not
   * run, and asks again later; the plan walk waits for it too, without bound. Absent ⇒ always admitted.
   */
  admit?(): boolean;
}
