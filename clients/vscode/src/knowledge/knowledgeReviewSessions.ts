import { knowledgeFolder } from "./knowledgeFolder";
/**
 * The Knowledge view's reviews, held in the extension host between the plan and the run
 * (the view's confirm handshake, `knowledgeProtocol.ts`):
 *
 *   planOver(req, stream) — which folder (a known root, a workspace folder, or the folder
 *                picker), then `planReview` — no writes; the session waits under a review
 *                id. Returns at once: the outcome is posted as `planned` / `failed` on the
 *                caller's stream, since planning can outlive any request timeout;
 *   start(id)  — the person confirmed: the review runs on that plan, its progress and its
 *                report posted as events on the id's stream;
 *   stop(id)   — Stop: the review aborts between files (what was written stays);
 *   discard(id)— Cancel: nothing was written, the session is dropped.
 */

import * as vscode from "vscode";
import type { PlanDetail } from "@seanhogg/builderforce-memory/knowledge";
import { logLine, reportExtensionError } from "../diagnostics/errorReporter";
import { withHeapCost } from "../diagnostics/heapCost";
import { createPhaseHeapCost } from "../diagnostics/heapCostPhases";
import { admitHeavy } from "./hostHeapBudget";
import { refusalOf, type HostMemoryLow } from "./hostMemoryLow";
import { boundedStep } from "../run/boundedStep";
import { logReviewFailure } from "./knowledgeFailureLog";
import type { KnowledgeEvent, KnowledgeReviewRequest } from "./knowledgeProtocol";
import { rootById, rootForPath, type KnowledgeRoot } from "./knowledgeRoots";
import { messageOf } from "../shared/messageOf";
import { loadGraph, log,reviewRoot, workspaceFolders, type RootReview } from "./knowledgeService";
import { hostMemento, reviewRecords } from "./knowledgeSyncStatus";
import { keptHistory, resolveHistory } from "./review/historyChoice";
import { duringReview, isRootReviewing, replicaStatusOf } from "./knowledgeReplica";
import type { ReviewProgress } from "@seanhogg/builderforce-memory/knowledge";
import { extractPoolDown, prewarmExtractPool } from "./review/extractPoolHost";
import { throttledEmit } from "./review/throttledEmit";
import { markOwed } from "./review/retryOwed";
import { preemptBackground } from "./indexLevels";
import { vacuumSettled } from "./vacuumRunning";
import { onTheWireReport } from "./review/reviewRunRecorder";
import { analyzerToolsOf, forgetAnalyzerTools } from "@builderforce/agent-tools/knowledge";
import { stopRunById, trackRun } from "./review/reviewRuns";
import { journalReview } from "./review/reviewSessionJournal";
import { onTheWirePlan } from "./review/wirePlan";
import type { RunEnd } from "./review/reviewScheduleDiagnostics";
import type { ScheduledReviewEnd } from "./review/reviewSchedule";

interface Session {
  review: RootReview;
  plan: PlanDetail;
  force: boolean;
  /** "Use the server's copy": names the run's kind. */
  seed?: boolean;
  abort?: AbortController;
  /** The phase last reported, for the failure log. */
  lastPhase?: string;
  /** False: the review skips the git history. */
  history?: boolean;
  /** Settles when the started review has ended (set by `start`). */
  ended?: Promise<void>;
  /** How the started review ended (set when `ended` settles). */
  end?: RunEnd;
}

/** The longest a finished run waits on the root's findings (for its score) before it is kept without one. */
const SCORE_MS = 60_000;

let nextReview = 0;

/** The folder a review request names: a known root, a target, the picker, else the first workspace folder. */
export async function reviewRootFor(req: KnowledgeReviewRequest): Promise<KnowledgeRoot | undefined> {
  const folders = workspaceFolders();
  const named = req.rootId ?? req.target;
  if (named) return rootById(named, folders);
  if (!req.pick) return folders[0] ? rootForPath(folders[0].path, folders) : undefined;
  const uri = await knowledgeFolder(undefined, vscode.l10n.t("Review with BuilderForce"));
  if (!uri) return undefined;
  const root = rootForPath(uri.fsPath, folders);
  if (!root) void vscode.window.showWarningMessage(vscode.l10n.t("BuilderForce reviews folders inside the open workspace."));
  return root;
}

export class KnowledgeReviewSessions implements vscode.Disposable {
  private readonly sessions = new Map<string, Session>();
  private disposed = false;

  constructor(
    private readonly secrets: vscode.SecretStorage,
    private readonly post: (event: KnowledgeEvent) => void,
    /** The extension build the failure log and the view's Copy details name. */
    private readonly hostLabel: string,
  ) {}

  private get sink() {
    return { log: logLine, host: this.hostLabel };
  }

  /**
   * Plans in the background; the outcome is an event on `stream`, never a rejection. A plan that
   * lands after `dispose()` is neither stored nor posted: the panel it was for is gone.
   */
  planOver(req: KnowledgeReviewRequest, stream: string): void {
    void this.planAndPost(req, stream).catch((error: unknown) => { void reportExtensionError(error, { operation: "review plan" }); });
  }

  private async planAndPost(req: KnowledgeReviewRequest, stream: string): Promise<void> {
    let root: KnowledgeRoot | undefined;
    let event: KnowledgeEvent;
    try {
      root = await reviewRootFor(req);
      if (!root) {
        event = { stream, type: "planned", reply: { cancelled: true } };
      } else {
        const force = !!req.force;
        let plan: PlanDetail;
        const countFiles = () => withHeapCost("review.plan", () => review.plan(force, (done) => {
          if (!this.disposed) this.post({ stream, type: "progress", progress: { phase: "plan", done, total: 0 } });
        }));
        // An explicit choice is kept for the root; a request without one (the Review button, an update) uses the kept one.
        const history = resolveHistory(hostMemento(), root.rootId, req.history, (error) => { void reportExtensionError(error, { operation: "review history choice" }); });
        const review = reviewRoot(this.secrets, root, { seed: !!req.seed, ...(history ? {} : { history: false }) });
        if (req.retry?.length) {
          // Retry (PRD 41 A8): the failed files are owed a review, then it is the normal plan and confirm. Never while one is running.
          // The check and the hold are one synchronous step, so no review (this panel's, a pre-fetch, a pack review, a closed
          // panel's) starts between them; the owed marks and the plan are written inside the hold. A background indexer pass
          // is not "a review running": it is stopped first (it reruns after) and held off until this hold is taken, so only the
          // person's own reviews refuse.
          await vacuumSettled(root.folderPath);
          const release = await preemptBackground(root.rootId);
          try {
            if (isRootReviewing(root.rootId)) throw new Error(vscode.l10n.t("A review of this folder is already running."));
            const retry = req.retry;
            const rootId = root.rootId;
            plan = await duringReview(rootId, review.open.files, undefined, async () => {
              release();
              await markOwed(review.open.manifest, rootId, retry);
              return countFiles();
            });
          } finally {
            release();
          }
        } else {
          plan = await countFiles();
        }
        const reviewId = `review-${++nextReview}`;
        if (!this.disposed) this.sessions.set(reviewId, { review, plan, force, seed: !!req.seed, ...(history ? {} : { history: false }) });
        event = { stream, type: "planned", reply: { reviewId, rootId: root.rootId, plan: onTheWirePlan(plan.plan) } };
      }
    } catch (error) {
      const where = root ? { stage: "plan" as const, rootId: root.rootId, rootPath: root.rootPath } : { stage: "plan" as const };
      event = { stream, type: "failed", ...logReviewFailure(this.sink, where, error) };
    }
    if (!this.disposed) this.post(event);
  }

  /** Starts a planned review; false when the id is unknown (already run or discarded). */
  start(reviewId: string): boolean {
    const session = this.sessions.get(reviewId);
    if (!session || session.abort) return false;
    // ONE heap gate (`hostHeapBudget.ts`): a host past its budget does not take on the whole-tree work; the review fails, stated.
    const refused = refusalOf(admitHeavy("review.start"));
    if (refused) { this.refuse(reviewId, session, refused); return true; }
    const abort = new AbortController();
    session.abort = abort;
    prewarmExtractPool(); // the plan is confirmed: the workers load while the review starts
    // Progress posts at most 10 a second, latest wins (PRD 41 A10 rule 8), like the run recorder.
    let latest: ReviewProgress | undefined;
    const progressPost = throttledEmit(() => { if (latest) this.post({ stream: reviewId, type: "progress", progress: latest }); });
    const { rootId, rootPath } = session.review.open.root;
    const { files, pump } = session.review.open;
    const trail = journalReview({ reviewId, rootId, force: session.force, plan: session.plan.plan });
    // Stop by review id (`stop`) and by run id (`stopRun`) both abort this signal: the press is timed here, at the one place both reach.
    abort.signal.addEventListener("abort", () => trail.stopped(session.lastPhase), { once: true });
    // The run record (PRD 41 A8): folded from the review's progress and steps, posted throttled, kept on disk at the end.
    forgetAnalyzerTools(rootId); // the last run's analyzer rows never show on this one
    const run = trackRun({
      rootId,
      request: { force: session.force, seed: !!session.seed, ...(session.history === false ? { history: false } : {}) },
      files,
      abort,
      post: (record) => this.post({ stream: reviewId, type: "run", run: record }),
      replica: async () => (pump ? replicaStatusOf(rootId, files) : undefined),
      poolDown: extractPoolDown,
      analyzers: () => analyzerToolsOf(rootId),
      onSaveError: (error) => log("run record", error),
      // The run's score is the root's findings, read once when the run is done (never longer than SCORE_MS).
      findings: () => boundedStep(async () => (await loadGraph(this.secrets, rootId))?.findings, SCORE_MS, {
        fallback: undefined,
        onTimeout: (ms) => logLine(`[review score] no findings after ${ms}ms; the run is kept without a score`),
      }),
      onScoreError: (error) => { void reportExtensionError(error, { operation: "review score" }); },
    });
    // Each run phase is a measured operation too (`heapCost.ts`): a phase opens on the first progress event that names it.
    const phaseCost = createPhaseHeapCost("review.run");
    session.ended = withHeapCost("review.run", () => session.review
      .run({
        force: session.force,
        plan: session.plan,
        signal: abort.signal,
        onProgress: (progress) => {
          session.lastPhase = progress.phase;
          latest = progress;
          phaseCost.enter(progress.phase);
          if (progress.phase === "mapped") progressPost.flush();
          else progressPost.emit();
          run.progress(progress);
        },
        onStep: run.step,
      }))
      .then(
        async (report) => {
          trail.end(report.aborted ? "stopped" : "done");
          session.end = report.aborted ? "stopped" : "done";
          await run.finish(report.aborted ? "stopped" : "done", report);
          // What this review left out, from its record (the plan, folders, coverage, uploads).
          const skipped = reviewRecords.get(rootId)?.skipped;
          this.post({ stream: reviewId, type: "done", rootId, report: onTheWireReport(report), ...(skipped ? { skipped } : {}) });
        },
        async (error: unknown) => {
          trail.end(abort.signal.aborted ? "stopped" : "failed", messageOf(error));
          session.end = abort.signal.aborted ? "stopped" : "failed";
          await run.finish(abort.signal.aborted ? "stopped" : "failed");
          this.post({
            stream: reviewId,
            type: "failed",
            ...logReviewFailure(
              this.sink,
              { stage: "review", reviewId, rootId, rootPath, ...(session.lastPhase ? { lastPhase: session.lastPhase } : {}) },
              error,
            ),
          });
        },
      )
      .finally(() => { phaseCost.end(); progressPost.cancel(); this.sessions.delete(reviewId); });
    return true;
  }

  /**
   * The heap gate refused the start: the review fails through the same path every review failure takes (logged, posted as
   * `failed` on the review's stream, after the caller has the answer to `start`), and nothing runs.
   */
  private refuse(reviewId: string, session: Session, error: HostMemoryLow): void {
    session.ended = Promise.resolve();
    session.end = "failed";
    const { rootId, rootPath } = session.review.open.root;
    void Promise.resolve().then(() => {
      this.sessions.delete(reviewId);
      if (!this.disposed) this.post({ stream: reviewId, type: "failed", ...logReviewFailure(this.sink, { stage: "review", reviewId, rootId, rootPath, code: error.code }, error) });
    });
  }

  /**
   * A review no panel asked for (the schedule's): plan, then run on that plan, and resolve when it has ended. A plan with
   * nothing to read (a commit that changed no reviewable file) starts no run. Never rejects: a failure is reported.
   */
  async runUnattended(rootId: string, force: boolean): Promise<ScheduledReviewEnd | void> {
    const root = rootById(rootId, workspaceFolders());
    if (!root || this.disposed) return;
    try {
      const history = keptHistory(hostMemento(), rootId);
      const review = reviewRoot(this.secrets, root, { seed: false, ...(history ? {} : { history: false }) });
      const plan = await withHeapCost("review.plan", () => review.plan(force));
      // A commit that changed no reviewable file: nothing to read, so no run — said as an end, not a silence.
      if (!force && plan.plan.files === 0) return "skipped-no-files";
      // Planning took a while: a person may have started a review of the root meanwhile (nothing else refuses it). The check and
      // the start are one synchronous step.
      if (this.disposed || isRootReviewing(rootId)) return;
      const reviewId = `review-${++nextReview}`;
      this.sessions.set(reviewId, { review, plan, force, ...(history ? {} : { history: false }) });
      if (!this.start(reviewId)) return;
      const session = this.sessions.get(reviewId);
      await session?.ended;
      return session?.end;
    } catch (error) {
      await reportExtensionError(error, { operation: "scheduled review", context: { rootId } });
      return "failed";
    }
  }

  stop(reviewId: string): void {
    this.sessions.get(reviewId)?.abort?.abort();
  }

  /** Stop by run id, process-wide (a run another panel, a closed one or a Retry started). */
  stopRun(runId: string): void {
    stopRunById(runId);
  }

  discard(reviewId: string): void {
    const session = this.sessions.get(reviewId);
    if (session && !session.abort) this.sessions.delete(reviewId);
  }

  /** The panel closed: planned reviews are dropped; a running one finishes (it is writing memory). */
  dispose(): void {
    this.disposed = true;
    for (const [id, session] of this.sessions) if (!session.abort) this.sessions.delete(id);
  }
}
