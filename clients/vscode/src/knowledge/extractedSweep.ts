/**
 * Collects the folder's extract cache (AE-G077 Phase 2). The `extracted` table of `index.sqlite` is keyed by content hash and was
 * never collected: bodies of files edited, deleted or cloned away stayed forever (3.5 GB on one root). This keeps the bodies the
 * folder still needs and deletes the rest, in bounded batches (agent-tools `sweepExtracted`):
 *
 *   - listed   — the content hashes of the files the root lists now (a confirmed plan's, when the caller has one);
 *   - retained — every hash any root's manifest of the file names, the analysis manifest's retained keys included
 *                (`manifestHashes`): the cache is shared by hash between the folder's roots.
 *
 * It runs after a review and, once per session, from the L3 gate's idle hook (`indexHostPorts` `sweepFacts`, where it also `VACUUM`s
 * the file when a sweep deleted rows). It never runs while a review of the folder runs: a body a running review has stored but whose
 * manifest entry has not landed yet is in neither keep-set. A failure is logged, never thrown: a sweep only saves space.
 *
 * `VACUUM` never runs on this thread: {@link vacuumInWorker} runs it in a worker on its own connection, after a free-disk check
 * (about 2x the file). A skipped or failed run is logged with its reason and stays owed to the next idle sweep.
 */

import { formatBytes } from "@builderforce/format-bytes";
import { manifestHashes, sweepExtracted } from "@builderforce/agent-tools/node-knowledge-store";
import { folderKnowledge } from "./folderKnowledge";
import { vacuumInWorker, type VacuumOutcome } from "./vacuumWorker";

export interface ExtractedCollectDeps {
  /** The workspace folder whose `index.sqlite` is swept. */
  folderPath: string;
  /** The content hashes of the files the root lists now; absent ⇒ the manifests' retained hashes alone. */
  listed?: Iterable<string>;
  /** A review or index pass of the folder's roots holds the file: nothing is collected or vacuumed meanwhile. */
  busy?(): boolean;
  log(what: string, error: unknown): void;
}

/** Runs the `VACUUM` of a folder's file off this thread (a test hands in its own). */
export type VacuumRunner = (folderPath: string) => Promise<VacuumOutcome>;

/** Folders a sweep deleted rows from and `VACUUM` has not run on since. */
const vacuumOwed = new Set<string>();

/** Deletes the extract rows no keep-set names. Returns how many went (0 when a review runs, the file is read-only, or it failed). */
export async function collectExtracted(deps: ExtractedCollectDeps): Promise<number> {
  try {
    if (deps.busy?.()) return 0;
    const { persistence } = folderKnowledge(deps.folderPath);
    if (persistence.formatNewer) return 0; // a newer format is read, never written
    // An unreadable manifest row is logged (its hashes are not kept; their bodies are re-extracted on demand). The reporter is
    // the store's own, so BOTH the keep-set read and the sweep's per-batch re-reads use it (the sweep reports a row once).
    persistence.onUnreadableManifest = (error) => deps.log("extract cache sweep: unreadable manifest row", error);
    const retained = await manifestHashes(persistence);
    const deleted = await sweepExtracted(persistence, { listed: deps.listed ?? [], retained });
    if (deleted > 0) vacuumOwed.add(deps.folderPath);
    return deleted;
  } catch (error) {
    deps.log("extract cache sweep", error);
    return 0;
  }
}

/**
 * `VACUUM`s the folder's file (in a worker) when a sweep deleted rows since the last one. A low disk, a missing worker bundle or a
 * failed statement is logged with its reason and leaves the vacuum owed.
 */
export async function vacuumCollected(
  deps: Pick<ExtractedCollectDeps, "folderPath" | "busy" | "log">,
  run: VacuumRunner = vacuumInWorker,
): Promise<boolean> {
  if (!vacuumOwed.has(deps.folderPath)) return false;
  if (deps.busy?.()) return false;
  const outcome = await run(deps.folderPath);
  if (outcome.ran) {
    vacuumOwed.delete(deps.folderPath);
    return true;
  }
  deps.log("extract cache vacuum skipped", skipReason(outcome));
  return false;
}

const skipReason = (outcome: Exclude<VacuumOutcome, { ran: true }>): string => {
  if (outcome.reason === "low-disk") return `low disk: ${formatBytes(outcome.space.freeBytes)} free, ${formatBytes(outcome.space.neededBytes)} needed (2x the ${formatBytes(outcome.space.fileBytes)} file)`;
  if (outcome.reason === "no-worker") return "the vacuum worker bundle is missing";
  return outcome.error;
};

/** The idle hook's one call: collect, then `VACUUM` when rows went (now or in an earlier sweep after a review). */
export async function idleCollectExtracted(deps: ExtractedCollectDeps, run?: VacuumRunner): Promise<void> {
  await collectExtracted(deps);
  await vacuumCollected(deps, run);
}
