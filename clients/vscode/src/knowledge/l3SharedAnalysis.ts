/**
 * THE host-side cache of L3 analyses, in front of the worker: every analysis in the VSIX (a review, the background indexer's L3
 * pass, the chat prefetch code actions) goes through {@link sharedAnalysis}, so ONE analysis serves them all while the tree is
 * unchanged — the per-sha sharing `analyseWorkspace` gives an in-thread run, which a one-job worker cannot (it has no memory of
 * the last job). Keyed by the SAME `workspaceAnalysisKey`, kept by the SAME policy (`analysisKeep`); a stopped run is not kept,
 * and concurrent askers share one worker, stopped only when every asker has stopped.
 *
 * Being the one door to the worker, it is also where the crash guard sits (`l3CrashGuard.ts`): every analysis that starts a
 * worker — a review, the indexer's requested L3 pass, a code action — persists its in-flight sentinel first, so a pass that
 * takes the host down is never started again on its own for the same tree.
 */

import { ANALYSES_IN_ALL, ANALYSES_PER_ROOT, analysisKeep, analysisKeyRoot, createShaCache, workspaceAnalysisKey, type WorkspaceExtracted, type WorkspaceExtractedHooks } from "@builderforce/agent-tools/knowledge";
import type { CapabilityProvider } from "@builderforce/agent-tools";
import { repoMapPort } from "@builderforce/code/graph";
import { buildLocalCapabilityProvider } from "../tools/localCapabilities";
import { recentCommits } from "@builderforce/agent-tools/node-git-history";
import { l3CrashGuard, l3GuardIds, L3Quarantined } from "./l3CrashGuard";
import { takeFreshTicket } from "./l3FreshHold";
import { runL3InWorker } from "./l3Worker";
import { forgetAnalysisJournal, keyLabel, journalTools, recordRun, whyRan, type AnalysisOutcome } from "./l3AnalysisJournal";
import { forgetProgressFeeds, leaseFeed } from "./l3ProgressFeed";
import { journal, type JournalFields } from "./knowledgeJournal";
import { withHeapCost } from "../diagnostics/heapCost";
import { messageOf } from "../shared/messageOf";
import type { L3Job } from "./l3WorkerJob";

/** The retry's hold lives beside the door it opens (`l3FreshHold.ts`); its holders (`indexHostPorts.ts`) take it from here. */
export { holdFreshAnalysis } from "./l3FreshHold";

/** Whether (and how long) the cache keeps a finished analysis. */
const keepOf = (held: WorkspaceExtracted): boolean | number => analysisKeep(held.snapshot);
/**
 * Up to two analyses PER ROOT (a review, the indexer's pass and a code action ask with different scopes), a few across roots:
 * one root's scopes never evict another's, least recently used first.
 */
const cache = createShaCache<WorkspaceExtracted>({ max: ANALYSES_IN_ALL, maxPerGroup: ANALYSES_PER_ROOT, groupOf: analysisKeyRoot, keep: keepOf });

/** One local provider per folder, for the cache key's git reads (a fresh one per call would lose its fingerprint memo). */
const capsOf = new Map<string, CapabilityProvider>();
const capsFor = (folder: string): CapabilityProvider => {
  let caps = capsOf.get(folder);
  if (!caps) capsOf.set(folder, (caps = buildLocalCapabilityProvider(folder)));
  return caps;
};

/** The tree's commit, for the crash guard; null when git cannot name it. */
const headOf = async (folder: string): Promise<string | null> => (await recentCommits(folder, 1).catch(() => []))[0]?.sha ?? null;

/**
 * A run that really starts a worker (a cache miss), under the root's crash guard (`l3CrashGuard.ts`): refused while the root is
 * quarantined; the in-flight sentinel is persisted before the worker starts and cleared when it ends, whatever the outcome.
 */
async function guarded(job: L3Job, run: () => Promise<WorkspaceExtracted>): Promise<WorkspaceExtracted> {
  const [own, ...outer] = l3GuardIds(job.rootId, job.path);
  const guard = l3CrashGuard(own!);
  const sha = await headOf(job.folderPath);
  const folder = job.folderPath.replace(/\\/g, "/");
  // A sub-folder root is held off by its folder's quarantine too (its own is checked by `begin`).
  for (const id of outer) {
    const reason = await l3CrashGuard(id).blocked(sha, folder);
    if (reason) throw new L3Quarantined(`l3_quarantined: ${reason}`);
  }
  await guard.begin(sha, job.path ? `${folder}/${job.path}` : folder);
  try {
    const result = await run();
    await guard.end(sha);
    return result;
  } catch (error) {
    await guard.end(sha, error);
    throw error;
  }
}

/**
 * The analysis of `job`, from the worker, shared per tree. Progress reaches EVERY asker of the run (`l3ProgressFeed.ts`: a
 * joiner too); warnings only the asker whose run it is. Every call is journaled (`l3AnalysisJournal.ts`).
 */
export function sharedAnalysis(job: L3Job, hooks: WorkspaceExtractedHooks = {}): Promise<WorkspaceExtracted> {
  return withHeapCost("sharedAnalysis", () => analyse(job, hooks));
}

async function analyse(job: L3Job, hooks: WorkspaceExtractedHooks): Promise<WorkspaceExtracted> {
  const started = Date.now();
  const key = await workspaceAnalysisKey({
    caps: capsFor(job.folderPath), rootId: job.rootId, repoGraph: repoMapPort,
    ...(job.path ? { path: job.path } : {}), ...(job.partitions ? { partitions: job.partitions } : {}),
    // The plan's own tree identity, when the asker has one: no git read and no tree hash on this thread for ANY root.
    ...(job.treeDigest ? { treeDigest: job.treeDigest } : {}),
  }, hooks.signal);
  // A root held fresh (the person asked to analyse again, `l3FreshHold.ts`): the first ask of this key under the hold runs the
  // worker whatever either cache holds (the job's `fresh`: the on-disk one too) and REPLACES the entry under the real key;
  // other asks of the key meanwhile join that run. No await between taking the ticket and registering the run.
  const ticket = takeFreshTicket(job.rootId, key, !!job.l3RootPath);
  const run: L3Job = ticket ? { ...job, fresh: true } : job;
  const feed = leaseFeed(key, hooks.onProgress);
  // What this call's own `work` did, if the cache called it (a call served by the cache never runs it).
  const state: { ran: boolean; why: string; keptAs: boolean | number } = { ran: false, why: "", keptAs: false };
  const work = async (shared?: AbortSignal): Promise<WorkspaceExtracted> => {
    state.ran = true;
    state.why = whyRan(job.rootId, key);
    feed.runStarted();
    // Every asker stopped: the cache drops the entry now, and the ticket goes back with it (not when the worker settles).
    if (shared?.aborted) ticket?.reopen();
    else shared?.addEventListener("abort", () => ticket?.reopen(), { once: true });
    try {
      const result = await guarded(run, () => runL3InWorker(run, { ...hooks, onProgress: feed.publish, ...(shared ? { signal: shared } : {}) }));
      state.keptAs = keepOf(result);
      journalTools(job.rootId, result, state.keptAs);
      // A result the cache drops leaves no entry to join: the next ask of the key under the hold must run fresh again.
      if (state.keptAs === false) ticket?.reopen();
      return result;
    } catch (error) {
      ticket?.reopen();
      throw error;
    } finally {
      feed.runEnded();
    }
  };
  const note = (outcome: AnalysisOutcome, extra: JournalFields = {}): void => journal("analysis", {
    rootId: job.rootId, key: keyLabel(key), outcome, durationMs: Date.now() - started, ...(state.ran ? { why: state.why } : {}), ...extra,
  });
  try {
    const result = await cache.getOrRun(key, work, hooks.signal, ticket ? { fresh: true } : undefined);
    // The asker who stopped gets nothing, whoever else the run served.
    const stopped = !!hooks.signal?.aborted;
    if (state.ran) recordRun(job.rootId, key, stopped ? false : state.keptAs);
    note(stopped ? "stopped" : state.ran ? (ticket ? "fresh" : "ran") : feed.joined ? "joined" : "hit");
    return stopped ? { extracted: [], snapshot: null } : result;
  } catch (error) {
    if (state.ran) recordRun(job.rootId, key, false);
    note("failed", { error: messageOf(error) });
    throw error;
  } finally {
    feed.leave();
  }
}

/** Forget the shared analyses (tests). */
export function forgetSharedAnalyses(): void {
  cache.clear();
  forgetAnalysisJournal();
  forgetProgressFeeds();
}
