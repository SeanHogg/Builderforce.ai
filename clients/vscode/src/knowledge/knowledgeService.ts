/**
 * THE EDITOR'S KNOWLEDGE HOST (PRD 38 §4.7, VS Code row) — ports only. It decides where
 * files come from and where knowledge is kept, never what the graph contains:
 *
 *   source     — the reviewed folder over `vscode.workspace.fs` (`vscodeDirectorySource.ts`);
 *   store      — ALWAYS the local snapshot (`knowledgeStores.ts`), wrapped by
 *                `replicatedKnowledgeStore`: linked to a project (the selected project), every
 *                write is also queued for it and the replica pump sends it (`knowledgeReplica.ts`);
 *   review     — the shared runner (`@builderforce/agent-tools/knowledge`) in the extension
 *                host, with the editor's warm symbol index, the code pack's analyzers through
 *                the local shell (their snapshot queued for the project when linked), the
 *                judgement port (`knowledgeJudgement.ts`) and the knowledge index's `similar`;
 *   graph      — ALWAYS built from the local store (PRD 41 A7), linked or not, in the graph
 *                worker (`graphWorker.ts`), never on this thread; the server's graph is read
 *                only for the Sync drawer's server column.
 *
 * Used by the panel's bridge (`knowledgeBridge.ts`), the PreFetch rows (`knowledgeRows.ts`)
 * and the commands (`knowledgeCommands.ts`).
 */

import * as vscode from "vscode";
import {
  createReviewRecorder, migratingRootFiles,
  rootManifest, rootStore, runKnowledgeReview,
  type FsDirectorySource, type KnowledgeReviewOptions, type ReviewRecorder,
} from "@builderforce/agent-tools/knowledge";
import { readPartitions } from "@builderforce/agent-tools/prefetch";
import { gitBlobId, walkGitIndexHints } from "@builderforce/agent-tools/node-knowledge-store";
import { createKnowledgeClient, type KnowledgeClient } from "@builderforce/knowledge-client";
import { deferredHashCache, type KnowledgeGraph, type KnowledgeStore, type LocalSnapshotStore, type PlanDetail, type ReviewReport, type SimilarPair } from "@seanhogg/builderforce-memory/knowledge";
import type { IngestManifest } from "@seanhogg/builderforce-memory/ingest";
import { NOT_SIGNED_IN } from "@seanhogg/builderforce-brain-embedded";
import { fetchAuthed, type AuthedInit } from "../bfApi";
import { getSelectedProject } from "../project/projectState";
import { currentCapabilityInputs } from "../tools/capabilityContext";
import { workspaceLinked } from "../tools/capabilityStates";
import { buildLocalCapabilityProvider } from "../tools/localCapabilities";
import { logLine } from "../diagnostics/errorReporter";
import { getHostKnowledgeIndex } from "./index/hostKnowledgeIndex";
import { vscodeKnowledgeFs, workspaceKnowledgeFiles } from "./knowledgeFs";
import { createDirectorySource } from "./vscodeDirectorySource";
import type { KnowledgeFiles } from "./knowledgeStores";
import { openRootKnowledge, rootMigration } from "./folderKnowledge";
import { configureReplicaLog, duringReview, isReviewingUnder, replicatedStoreOf, type PumpSource } from "./knowledgeReplica";
import { sweepAfterReview } from "./postReviewSweep";
import { recordWalkSkipped, singleFlightPlan, walkSkippedFolders } from "./sharedPlan";
import { measuredStore } from "./measuredStore";
import { recordReviewCommit } from "./reviewCommit";
import { legacyRootIdOf, rememberRoot, rootById, type KnowledgeRoot, type RootsMemento, type WorkspaceFolderRef } from "./knowledgeRoots";
import type { TrackedJudgement } from "./knowledgeJudgement";
import { reviewPortsFor } from "./reviewPortsFor";
import { guardedPlan } from "./planGuard";
import { planSentinelOf } from "./planSentinel";
import { assertHostMemoryResampled } from "./hostMemoryLow";
import { reviewRecords, useRecordMemento } from "./knowledgeSyncStatus";
import { reviewParallelism } from "./review/extractPoolHost";
import { UNTIMED, type LoadTimer } from "./knowledgeLoadTrace";
import { storedGraphOffThread } from "./graphWorker";
import { boundsLine, boundsOf } from "./graphBudget";
import { preemptBackground } from "./indexLevels";
import { vacuumSettled } from "./vacuumRunning";
import { useL3GuardLog } from "./l3CrashGuard";
import { useJournalSink } from "./knowledgeJournal";
import { untilAborted } from "../run/boundedStep";
import { messageOf } from "../shared/messageOf";

/** Where the reviewed roots are listed (`workspaceState`), set at activation. */
let reviewedRootsMemento: RootsMemento | undefined;
export function configureKnowledgeHost(memento: RootsMemento): void {
  reviewedRootsMemento = memento;
  useRecordMemento(memento);
  configureReplicaLog(log);
  useL3GuardLog(logLine);
  useJournalSink(logLine);
}

export const log = (what: string, error: unknown): void =>
  logLine(`[knowledge] ${what}: ${messageOf(error)}`);

/** The open workspace folders. */
export function workspaceFolders(): WorkspaceFolderRef[] {
  return (vscode.workspace.workspaceFolders ?? []).map((f) => ({ path: f.uri.fsPath }));
}

/**
 * The selected project when the workspace is LINKED to it (PRD 41 A2): a project is selected, a session
 * exists AND `synchronize` is granted. A selection persisted while signed out is a pending binding, not
 * a link, so a review on it uses the local store and never throws `NOT_SIGNED_IN`.
 */
export function linkedProject(): ReturnType<typeof getSelectedProject> {
  const project = getSelectedProject();
  const { signedIn, synchronize } = currentCapabilityInputs();
  return workspaceLinked({ hasProject: !!project, signedIn, synchronize }) ? project : undefined;
}

/** The knowledge client for the linked project; undefined when the workspace is not linked. */
export function linkedKnowledgeClient(secrets: vscode.SecretStorage): KnowledgeClient | undefined {
  const project = linkedProject();
  if (!project) return undefined;
  return createKnowledgeClient({
    projectId: project.id,
    fetch: async (path, init) => {
      const res = await fetchAuthed(secrets, path, init as AuthedInit | undefined);
      if (!res) throw new Error(NOT_SIGNED_IN);
      return res;
    },
  });
}

/** One root, opened: where its files are, where its knowledge goes, and its manifest. */
export interface OpenRoot {
  root: KnowledgeRoot;
  source: FsDirectorySource;
  /** The local store wrapped for replication: every read and write is local; linked, writes are also queued. */
  store: KnowledgeStore;
  /** The root's ONE local store (the pump reads bodies from it). */
  local: LocalSnapshotStore;
  client?: KnowledgeClient;
  /** Present when linked: what the replica pump needs. */
  pump?: PumpSource;
  manifest: IngestManifest;
  files: KnowledgeFiles;
  /** Resolves when the root's legacy files are imported into the folder's SQLite store (a review awaits it before it reads). */
  migrated: Promise<void>;
}

/**
 * A root's local knowledge files (`.builderforce/knowledge/` of its workspace folder). A
 * root reviewed under its old, name-based id keeps its local graph: migrated on first read.
 */
export function rootKnowledgeFiles(root: KnowledgeRoot): KnowledgeFiles {
  return migratingRootFiles(workspaceKnowledgeFiles(root.folderPath), root.rootId, legacyRootIdOf(root));
}

/**
 * A root, opened. Its manifest and its LOCAL store are the root's ONE record in this process
 * (`rootStore` / `rootManifest`): the review, the live watcher and the graph reads all go through
 * them, so a watcher can never write back a snapshot older than a review's. The returned `store`
 * wraps that local store for replication; `readThrough` (the "Use the server's copy" seed) lets the
 * review seed its extracted cache from the project before it extracts.
 */
export function openRoot(secrets: vscode.SecretStorage, root: KnowledgeRoot, opts: { readThrough?: boolean } = {}): OpenRoot {
  const files = rootKnowledgeFiles(root);
  const client = linkedKnowledgeClient(secrets);
  const { rootId } = root;
  // The folder's ONE SQLite store and manifest (G03): the manifest commits in the same transaction as the facts.
  const folder = () => openRootKnowledge(root.folderPath, rootId, files, legacyRootIdOf(root), { info: (line) => logLine(`[knowledge] ${line}`), error: log });
  const local = rootStore(rootId, () => folder().store, "local");
  const manifest = rootManifest(rootId, () => folder().manifest, root.folderPath);
  const projectId = linkedProject()?.id;
  // The plan's stat manifest lives in the folder's SQLite file (PRD 41 B2): a re-plan after a restart re-reads only what changed.
  const hashCache = deferredHashCache(() => folder().hashCache);
  const pump: PumpSource | undefined = client && projectId !== undefined ? { rootId, files, local, client, projectId, manifest, sizeOf: (p: string) => hashCache.sizeOf?.(rootId, p) } : undefined;
  return {
    root,
    source: createDirectorySource({
      fs: vscodeKnowledgeFs(), rootPath: root.rootPath, rootId, title: root.title, hashCache,
      // A workspace folder nested inside this root is indexed by its OWN root: this root's walk leaves it out.
      workspaceFolders,
      // A folder with no `.git` above it starts no git at all (a spawn is a synchronous fork on this thread).
      gitHints: (path) => walkGitIndexHints(path),
      gitBlobId,
      onHashCacheError: (error) => log("stat manifest", error),
    }),
    // A kicked pump resolves its source when it STARTS, never holding the client of a project the workspace left.
    store: measuredStore(replicatedStoreOf(rootId, files, local, pump, !!opts.readThrough, () => openRoot(secrets, root).pump)),
    local,
    ...(client ? { client } : {}),
    ...(pump ? { pump } : {}),
    manifest,
    files,
    migrated: rootMigration(root.folderPath, rootId),
  };
}

/** A review of one root: plan first (no writes), then the review on that plan once confirmed (no re-walk). */
export interface RootReview {
  open: OpenRoot;
  plan(force?: boolean, onCount?: (count: number) => void): Promise<PlanDetail>;
  run(opts: KnowledgeReviewOptions): Promise<ReviewReport>;
  /** The model(s) that actually judged during this review's runs, e.g. "local/ollama/qwen3"; undefined when no judgement ran or the judge names no model. */
  judgeModel(): Promise<string | undefined>;
  /** The background indexer's reconciling plan (PRD 41 B6): the same plan, starting no judge and recording no confirm. */
  backgroundPlan(): Promise<PlanDetail>;
  /** The background indexer's map-only pass on `plan`: no model call; with `analyzers` the bundled analyzers run (L3). */
  mapPass(opts: { plan: PlanDetail; analyzers: boolean; signal: AbortSignal }): Promise<ReviewReport>;
}

/** `builderforce.knowledge.judgeBudgetFiles` (PRD 41 A10): files judged per run after the map is complete; default 500, never negative. */
const judgeBudgetFiles = (): number => {
  // A host without configuration (a test double) gets the default.
  const n = Math.floor(Number(vscode.workspace.getConfiguration?.("builderforce")?.get<number>("knowledge.judgeBudgetFiles", 500) ?? 500));
  return Number.isFinite(n) && n >= 0 ? n : 500;
};

/** Listeners told when a root's knowledge changed (a review finished): the live graph re-reads. */
const changedListeners = new Set<(rootId: string) => void>();
export function onKnowledgeChanged(cb: (rootId: string) => void): () => void {
  changedListeners.add(cb);
  return () => changedListeners.delete(cb);
}

/**
 * `seed` is "Use the server's copy": a local review with a server read-through — the extractor asks
 * the project's bulk extracted route for the files' content hashes first, so unchanged files cost no
 * model call (offline, the same review runs without it).
 */
export function reviewRoot(
  secrets: vscode.SecretStorage,
  root: KnowledgeRoot,
  opts: { seed?: boolean; history?: boolean; graphBuild?: typeof storedGraphOffThread; open?: OpenRoot; recorder?: ReviewRecorder } = {},
): RootReview {
  // `open` / `recorder`: a root already opened and its recorder (the background indexer keeps ONE of each for its life, so
  // its source and stat manifest carry over from cycle to cycle while the run ports are made fresh).
  const open = opts.open ?? openRoot(secrets, root, { readThrough: !!opts.seed });
  // What this review skips (plan, folders, coverage, uploads during the run) is recorded per root for the sync status.
  // Records land only in `finish()`, which only `run` calls: a background `mapPass` never writes the sync status.
  const recorder = opts.recorder ?? createReviewRecorder({ rootId: root.rootId, store: reviewRecords, folders: () => walkSkippedFolders(root.rootId, () => open.source.skippedFolders()) });
  const ports = reviewPortsFor({ secrets, open, recorder, log, ...(opts.graphBuild ? { graphBuild: opts.graphBuild } : {}), ...(opts.history === false ? { history: false } : {}) });
  // Every plan walk of this root passes the heap gate and the interrupted-walk sentinel (`planGuard.ts`).
  const guarded = <T>(op: string, automatic: boolean, walk: () => Promise<T>): Promise<T> => guardedPlan({
    key: root.folderPath, sentinel: planSentinelOf(root.folderPath), admit: assertHostMemoryResampled, log: (message) => log("plan guard", message),
  }, op, automatic, walk);
  return {
    open,
    async plan(force, onCount) {
      await open.migrated;
      const planned = await guarded("review.plan", false, () => ports.plan({ force: !!force, ...(onCount ? { onCount } : {}) }));
      recordWalkSkipped(root.rootId, open.source.skippedFolders());
      recorder.planned(planned.plan);
      // The confirm chip states the file budget of the judge pass too (PRD 41 A10).
      return { ...planned, plan: { ...planned.plan, judgeFiles: judgeBudgetFiles() } };
    },
    async run(opts) {
      await open.migrated;
      // A background indexer pass on this root stops first (it reruns after), and none starts again until this review holds
      // the root itself (released inside `duringReview` below, or when the setup fails): the person's review never waits behind one.
      await vacuumSettled(root.folderPath); // a running VACUUM holds the file's write lock: the review waits, never blocks the host behind it
      const release = await preemptBackground(root.rootId);
      try {
        const p = opts.modelCalls === 0 && opts.judgeFiles === 0 ? await ports.mapOnly(true) : await ports.full();
        if (reviewedRootsMemento) await rememberRoot(reviewedRootsMemento, root.rootId);
        // The shared runner feeds the knowledge index (reported as the `index` phase).
        recorder.begin();
        const finished = await duringReview(root.rootId, open.files, open.pump, async () => {
          release(); // the root is held by this review now
          // Extraction runs in the worker pool and judging N wide (PRD 41 A8); the caller's options win.
          const report = await runKnowledgeReview(p, { ...reviewParallelism(p.symbolLookup, root.rootPath), judgeFiles: judgeBudgetFiles(), ...opts });
          recorder.finish();
          // The commit this review ran at, while its tree is still the one it read — recorded before `duringReview` starts the pump.
          await recordReviewCommit(open.files, root.rootPath, root.rootId);
          for (const cb of changedListeners) cb(root.rootId);
          return report;
        });
        // The review has ended and holds nothing: the folder's extract cache is collected with the root's background passes held
        // off, so an in-flight L3 job's body is never swept (a failure is logged; the review's result stands).
        await sweepAfterReview({ rootId: root.rootId, folderPath: root.folderPath, listed: opts.plan?.files.map((f) => f.hash) ?? [], busy: () => isReviewingUnder(root.rootId), log });
        return finished;
      } finally {
        release();
      }
    },
    async judgeModel() {
      const judgement = (await ports.full()).judgement as Partial<TrackedJudgement> | undefined;
      return judgement?.modelsUsed?.().join(", ") || undefined;
    },
    // Single-flight per root: the indexer's reconcile and the startup scan never walk the same tree twice at once.
    async backgroundPlan() {
      const detail = await singleFlightPlan(root.rootId, async () => {
        await open.migrated;
        const walked = await guarded("scan.plan", false, () => ports.plan({ force: false, background: true }));
        // What this walk skipped (nested workspace folders, `.worktrees/`, …): a joiner's own source never walked.
        recordWalkSkipped(root.rootId, open.source.skippedFolders());
        return walked;
      });
      // A joiner never ran the walker's closure: its own ports take the plan too (tree digest, lazy/full choice).
      ports.adopt(detail);
      return detail;
    },
    async mapPass({ plan, analyzers, signal }) {
      // Every setup step yields to the pass's signal: a preemption, a keystroke or shutdown never waits on a slow port.
      await untilAborted(open.migrated, signal);
      const p = await untilAborted(ports.mapOnly(analyzers), signal);
      signal.throwIfAborted();
      return duringReview(root.rootId, open.files, open.pump, async () => {
        signal.throwIfAborted();
        // Map only (`judgeFiles: 0`, no judge port): no model call; the files it does not reach stay owed.
        const report = await runKnowledgeReview(p, { ...reviewParallelism(p.symbolLookup, root.rootPath), plan, judgeFiles: 0, signal });
        // The map pass records a digest too: its commit is the one its tree was read at.
        await recordReviewCommit(open.files, root.rootPath, root.rootId);
        for (const cb of changedListeners) cb(root.rootId);
        return report;
      });
    },
  };
}

/** How the view reads a root's graph: the refs to load around, and the node cap. */
export interface GraphQuery { focus?: string[]; maxNodes?: number }

/**
 * What a graph build of a root reads, gathered ONCE for every caller (the whole graph, the view's forwarded load): the folder,
 * the code pack's layers and the index's near-duplicate pairs. Null when the root is not an open workspace folder.
 */
export async function graphInputs(
  secrets: vscode.SecretStorage, rootId: string, q: GraphQuery, timer: LoadTimer, onNearDuplicates?: (pairs: number) => void,
): Promise<{ folderPath: string; rootId: string; partitions: Awaited<ReturnType<typeof readPartitions>>; nearDuplicates?: SimilarPair[]; focus?: string[]; maxNodes?: number } | null> {
  const root = rootById(rootId, workspaceFolders());
  if (!root) return null;
  const open = openRoot(secrets, root);
  // Read in parallel: the partitions and the index are independent inputs to the build.
  const [partitions, index] = await Promise.all([
    timer.phase("partitions", () => readPartitions({ caps: buildLocalCapabilityProvider(root.folderPath) })),
    timer.phase("index", () => getHostKnowledgeIndex(rootId).catch(() => undefined)),
  ]);
  const nearDuplicates = index ? await timer.phase("nearDuplicates", () => index.nearDuplicatesCooperative?.() ?? index.nearDuplicates()) : undefined;
  if (nearDuplicates) onNearDuplicates?.(nearDuplicates.length);
  // The worker reads the folder's file itself: a legacy import must have landed first.
  await timer.phase("migrate", () => open.migrated);
  return {
    folderPath: root.folderPath, rootId, partitions,
    ...(nearDuplicates ? { nearDuplicates } : {}),
    ...(q.focus ? { focus: q.focus } : {}),
    ...(q.maxNodes ? { maxNodes: q.maxNodes } : {}),
  };
}

/**
 * A root's graph, ALWAYS built here from the local store (PRD 41 A7) — linked or not, online or
 * not: the cut, the outline and every badge are computed from the local projection, so the map
 * never depends on the server. Null when this machine holds no review of the root.
 *
 * `timer` times its phases for the view's first-load diagnostics (`knowledgeLoadTrace.ts`); `onNearDuplicates`
 * hears how many near-duplicate pairs the build got. Neither changes what is read or built.
 */
export async function loadGraph(
  secrets: vscode.SecretStorage,
  rootId: string,
  q: GraphQuery = {},
  timer: LoadTimer = UNTIMED,
  onNearDuplicates?: (pairs: number) => void,
  options?: LoadGraphOptions,
): Promise<KnowledgeGraph | null> {
  const inputs = await graphInputs(secrets, rootId, q, timer, onNearDuplicates);
  if (!inputs) return null;
  // The build runs in the graph worker (`graphWorker.ts`), never on this thread: the extension host is the webview bridge.
  // Its findings are memory's and the code pack's rules over the whole graph, computed by the build itself.
  const graph = await timer.phase("build", () => (options?.graphBuild ?? storedGraphOffThread)({
    ...inputs,
    ...(options?.view ? { view: true } : {}),
  }, undefined, options?.signal, timer));
  // What the bound cut (graphBudget.ts, applied IN the worker) goes in the load's trace entry, so Copy diagnostics says why edges/findings are fewer.
  const bounds = graph ? boundsOf(graph) : undefined;
  if (bounds) timer.note?.({ bounds: boundsLine(bounds), boundReasons: bounds.reasons });
  return graph;
}

export interface LoadGraphOptions {
  graphBuild?: typeof storedGraphOffThread;
  /** Aborted when a newer load supersedes this one: the worker drops its result. */
  signal?: AbortSignal;
  /** The graph goes to the knowledge VIEW (its load, a live push): bounded in the build. Absent ⇒ the whole graph (a domain proposal). */
  view?: boolean;
}
