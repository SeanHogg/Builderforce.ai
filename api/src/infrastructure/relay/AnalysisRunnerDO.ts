import { createDurableErrorReporter, type DurableErrorReporter } from '../../application/observability/durableErrorReporter';
/**
 * AnalysisRunnerDO — drives a Digital-Transformation / Architect repo analysis
 * across Durable Object alarm() ticks. Each tick is a fresh Worker invocation
 * with a fresh subrequest budget, so the full job (fetch repos → 6 LLM calls →
 * write-back) never exceeds the per-invocation subrequest / CPU caps.
 *
 * Hard rule: ONE repo OR ONE LLM artifact per tick. The DO-local cursor
 * (state.storage) is the idempotency anchor; the repo_analysis_runs row mirrors
 * status/stage/progress for the polling UI. All Postgres writes upsert on the
 * unique (run_id, …) constraints so a retried tick never duplicates rows.
 *
 * Kickoff: the route POSTs `https://do/start`; the DO writes the cursor and
 * arms the first alarm. No long work happens in fetch().
 *
 * Repair: the route POSTs `https://do/retry` with the artifact kinds to redo.
 * That re-enters the SAME state machine at `analyzing` with a queue of just
 * those kinds — the run's evidence rows are already on disk, so the repos are
 * never re-fetched — and then falls through write-back and done exactly as a
 * first run does. The (run_id, kind) upserts make a redo idempotent.
 *
 * This class is the state machine (cursor, stages, progress). What each stage does lives in
 * `analysisEvidence` (fetching), `analysisArtifacts` (analyzing) and `analysisWriteBack`
 * (writing back, done); their shared shapes are `analysisRunnerTypes`.
 */
import { eq } from 'drizzle-orm';
import { buildDatabase, type Db } from '../database/connection';
import { runInDurableObjectScope } from '../../application/shared/requestScope';
import { repoAnalysisRuns } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { WorkerSubrequestExhaustedError } from '../../application/llm/vendors/types';
import { ArchitectAnalysisService, ArtifactGenerationError } from '../../application/repoanalysis/ArchitectAnalysisService';
import { analysisPlanConfig } from '../../application/repoanalysis/analysisPlan';
import type { Env } from '../../env';
import { readJsonBody } from '../../domain/shared/json';
import { jsonResponse } from '../http/jsonResponse';
import { createAlarmCursor } from './alarmCursor';
import { fetchRepoEvidence, loadEvidenceBundle, recordPartialEvidence } from '../../application/repoanalysis/pipeline/analysisEvidence';
import { loadPriorArtifacts, meterUsage, upsertArtifact, upsertFailedArtifact } from '../../application/repoanalysis/pipeline/analysisArtifacts';
import { closeTaskAndExecution, finishRun, writeBackRun } from '../../application/repoanalysis/pipeline/analysisWriteBack';
import { newCursor, type AnalysisHost, type Cursor, type OriginRef, type RetryBody, type StartBody } from '../../application/repoanalysis/pipeline/analysisRunnerTypes';
import { errorMessageOf } from '../../domain/shared/errors';

const ORIGIN_KEY = 'origin';

export class AnalysisRunnerDO implements DurableObject {
  declare readonly '__DURABLE_OBJECT_BRAND': never;

  private readonly db: Db;
  /** The cursor and its alarm: ONE state machine shared with the other alarm-driven DO (alarmCursor.ts). */
  private readonly cursors = createAlarmCursor<Cursor>(() => this.state.storage);
  /** Bound once here so no call site can forget the runtime override. */
  private readonly reportError: DurableErrorReporter;
  /** What the stage modules work with. */
  private readonly host: AnalysisHost;

  constructor(private readonly state: DurableObjectState, private readonly env: Env) {
    this.reportError = createDurableErrorReporter('infrastructure/relay/AnalysisRunnerDO.ts', env, state);
    this.db = buildDatabase(env);
    this.host = { db: this.db, env, reportError: this.reportError };
  }

  fetch(request: Request): Promise<Response> {
    return runInDurableObjectScope('AnalysisRunnerDO', this.env, this.state, () => this.handleFetch(request));
  }

  private async handleFetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname.endsWith('/start')) {
      const body = await readJsonBody<StartBody>(request);
      if (!body?.runId) return new Response('bad request', { status: 400 });
      await this.start(body);
      return jsonResponse({ ok: true }, 202);
    }
    if (request.method === 'POST' && url.pathname.endsWith('/retry')) {
      const body = await readJsonBody<RetryBody>(request);
      if (!body?.runId || !Array.isArray(body.kinds) || body.kinds.length === 0) {
        return new Response('bad request', { status: 400 });
      }
      await this.retry(body);
      return jsonResponse({ ok: true }, 202);
    }
    return new Response('not found', { status: 404 });
  }

  private async start(body: StartBody): Promise<void> {
    const origin: OriginRef = { taskId: body.taskId ?? null, executionId: body.executionId ?? null };
    const cursor = newCursor(body, origin, {
      stage: 'fetching',
      repoQueue: body.repoIds,
      artifactQueue: analysisPlanConfig(body.effectivePlan).artifactKinds,
    });
    await this.cursors.save(cursor);
    await this.state.storage.put<OriginRef>(ORIGIN_KEY, origin);
    await this.beginRun(cursor, { status: 'fetching', stage: 'fetching', progress: 1, startedAt: new Date() });
  }

  /**
   * Re-enter the state machine at `analyzing` for a named subset of kinds.
   *
   * The evidence stage is deliberately skipped: `repo_analysis_evidence` rows for
   * this run already exist and `loadEvidenceBundle` reads them straight back, so
   * a repair costs LLM calls only — never a second crawl of every repository.
   * The token budget is a fresh one for the retried subset, because the original
   * budget is already spent and re-charging it would guarantee the gate trips.
   */
  private async retry(body: RetryBody): Promise<void> {
    const origin = (await this.state.storage.get<OriginRef>(ORIGIN_KEY)) ?? { taskId: null, executionId: null };
    const cursor = newCursor(body, origin, { stage: 'analyzing', repoQueue: [], artifactQueue: body.kinds });
    await this.cursors.save(cursor);
    await this.beginRun(cursor, { status: 'analyzing', stage: 'analyzing', progress: 30, error: null, finishedAt: null });
  }

  /** Stamp the run row for a (re-)entered state machine, then arm the first tick. */
  private async beginRun(cursor: Cursor, set: Partial<typeof repoAnalysisRuns.$inferInsert>): Promise<void> {
    await this.db
      .update(repoAnalysisRuns)
      .set({ ...set, updatedAt: new Date() })
      .where(scopedToTenant(repoAnalysisRuns, cursor.tenantId, eq(repoAnalysisRuns.id, cursor.runId)));
    await this.cursors.arm();
  }

  alarm(): Promise<void> {
    return runInDurableObjectScope('AnalysisRunnerDO', this.env, this.state, () => this.handleAlarm());
  }

  private async handleAlarm(): Promise<void> {
    const cursor = await this.cursors.load();
    if (!cursor) return;
    try {
      switch (cursor.stage) {
        case 'fetching':     await this.tickFetching(cursor); break;
        case 'analyzing':    await this.tickAnalyzing(cursor); break;
        case 'writing_back': await this.tickWritingBack(cursor); break;
        case 'done':         await this.tickDone(cursor); break;
      }
    } catch (err) {
      if (err instanceof WorkerSubrequestExhaustedError && cursor.stage === 'fetching') {
        // Don't advance — retry the same repo on a fresh isolate/budget.
        cursor.repoAttempts += 1;
        if (cursor.repoAttempts < 3) {
          await this.cursors.save(cursor);
          await this.cursors.arm(2000);
          return;
        }
        // Give up on this repo: record a partial (empty) evidence row, advance.
        await recordPartialEvidence(this.host, cursor, cursor.repoQueue[cursor.repoCursor]);
        cursor.repoCursor += 1;
        cursor.repoAttempts = 0;
        await this.cursors.saveAndArm(cursor);
        return;
      }
      // Unexpected failure — fail the run.
      await this.failRun(cursor, errorMessageOf(err));
    }
  }

  // ── stage: fetching ──────────────────────────────────────────────────────

  private async tickFetching(cursor: Cursor): Promise<void> {
    if (cursor.repoCursor >= cursor.repoQueue.length) {
      cursor.stage = 'analyzing';
      await this.updateRun(cursor, { status: 'analyzing', stage: 'analyzing' });
      await this.cursors.saveAndArm(cursor);
      return;
    }
    const repoId = cursor.repoQueue[cursor.repoCursor];
    if (repoId) await fetchRepoEvidence(this.host, cursor, repoId);
    cursor.repoCursor += 1;
    cursor.repoAttempts = 0;
    await this.updateRun(cursor, { stage: `fetching ${cursor.repoCursor}/${cursor.repoQueue.length}` });
    await this.cursors.saveAndArm(cursor);
  }

  // ── stage: analyzing ─────────────────────────────────────────────────────

  private async tickAnalyzing(cursor: Cursor): Promise<void> {
    if (cursor.artifactCursor >= cursor.artifactQueue.length) {
      cursor.stage = 'writing_back';
      await this.updateRun(cursor, { status: 'writing_back', stage: 'writing_back' });
      await this.cursors.saveAndArm(cursor);
      return;
    }
    // Token-budget gate: skip the rest if we're out of budget.
    if (cursor.tokensUsed >= cursor.tokenBudget) {
      cursor.artifactCursor = cursor.artifactQueue.length;
      cursor.stage = 'writing_back';
      await this.cursors.saveAndArm(cursor);
      return;
    }

    const kind = cursor.artifactQueue[cursor.artifactCursor];
    if (!kind) {
      cursor.artifactCursor += 1;
      await this.cursors.saveAndArm(cursor);
      return;
    }
    const bundle = await loadEvidenceBundle(this.host, cursor);
    const priors = await loadPriorArtifacts(this.host, cursor);
    const svc = new ArchitectAnalysisService(this.env);

    try {
      const art = await svc.generate(kind, bundle, priors);
      await upsertArtifact(this.host, cursor, art, 'complete');
      cursor.tokensUsed += art.tokens;
      await meterUsage(this.host, cursor, art);
      if (kind === 'recommendation' && art.recommendation) {
        await this.updateRun(cursor, { recommendation: art.recommendation });
      }
    } catch (err) {
      cursor.anyArtifactFailed = true;
      const message = err instanceof ArtifactGenerationError ? err.message : String(err);
      await upsertFailedArtifact(this.host, cursor, kind, message);
    }

    cursor.artifactCursor += 1;
    await this.updateRun(cursor, { tokensUsed: cursor.tokensUsed, stage: `analyzing ${cursor.artifactCursor}/${cursor.artifactQueue.length}` });
    await this.cursors.saveAndArm(cursor);
  }

  // ── stage: writing_back, done ────────────────────────────────────────────

  private async tickWritingBack(cursor: Cursor): Promise<void> {
    await writeBackRun(this.host, cursor);
    cursor.stage = 'done';
    await this.cursors.saveAndArm(cursor);
  }

  private async tickDone(cursor: Cursor): Promise<void> {
    await finishRun(this.host, cursor);
    await this.cursors.clear();
  }

  // ── run row ──────────────────────────────────────────────────────────────

  /** Progress derived from the cursor: fetch 1–30, analyze 30–90, writeback 95, done 100. */
  private progressFor(cursor: Cursor): number {
    if (cursor.stage === 'fetching') {
      const frac = cursor.repoQueue.length ? cursor.repoCursor / cursor.repoQueue.length : 1;
      return Math.min(30, 1 + Math.round(frac * 29));
    }
    if (cursor.stage === 'analyzing') {
      const frac = cursor.artifactQueue.length ? cursor.artifactCursor / cursor.artifactQueue.length : 1;
      return 30 + Math.round(frac * 60);
    }
    if (cursor.stage === 'writing_back') return 95;
    return 100;
  }

  private async updateRun(cursor: Cursor, set: Partial<{ status: string; stage: string; recommendation: string; tokensUsed: number }>): Promise<void> {
    await this.db
      .update(repoAnalysisRuns)
      .set({ ...set, progress: this.progressFor(cursor), updatedAt: new Date() })
      .where(scopedToTenant(repoAnalysisRuns, cursor.tenantId, eq(repoAnalysisRuns.id, cursor.runId)));
  }

  private async failRun(cursor: Cursor, message: string): Promise<void> {
    await this.db
      .update(repoAnalysisRuns)
      .set({ status: 'failed', error: message.slice(0, 2000), finishedAt: new Date(), updatedAt: new Date() })
      .where(scopedToTenant(repoAnalysisRuns, cursor.tenantId, eq(repoAnalysisRuns.id, cursor.runId)));
    await closeTaskAndExecution(this.host, cursor, 'failed', 'todo');
    await this.cursors.clear();
  }
}
