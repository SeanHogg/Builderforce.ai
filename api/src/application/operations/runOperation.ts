/**
 * runOperation — the ONE way an operation is run, whoever asks: the Operations page, a webhook
 * `waitUntil`, a lazy read, or another operation's tail.
 *
 * It honours the operator's switches (enabled, available, after-failed), records the run in
 * `operation_runs` (start, finish, ok, summary, actor, trigger), logs ONE line, and never throws:
 * a failure is data (`ok: false`), because one broken operation must not stop its siblings.
 *
 * Operations that touch schedules republish the due indicator when they finish, and an operation
 * that drains waiting work (an `event` one, or anything in the `due` group) clears "work waiting".
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { createTickDispatchBudget, type TickDispatchBudget } from '../runtime/tickDispatchBudget';
import { cronSweepEnabled, readCronControls } from '../runtime/cronControls';
import { findOperation, OPERATIONS, type OperationContext, type OperationDef, type OperationTrigger } from './operationRegistry';
import { summarize } from './operationResult';
import type { OperationRunResult } from '@builderforce/operations-contract';
import { finishRun, invalidateLastRuns, lastRunFor, startRun } from './operationRunsRepository';
import { clearPendingWork, publishNextDue } from './workIndicators';
import { recordLastRunSummary } from './lastRunSummaries';
import { runInsideOperation } from './triggerOperation';
import { errorMessageOf } from '../../domain/shared/errors';

const SOURCE = 'application/operations/runOperation.ts';

export interface RunOperationInput {
  env: Env;
  db: Db;
  actorUserId?: string | null;
  trigger?: OperationTrigger;
  /** The caller's already-read switches; read from KV when omitted. */
  controls?: Readonly<Record<string, boolean>>;
  /** Share one budget across the operations of one logical run. */
  budget?: TickDispatchBudget;
  /** Parameters for a caller that is itself an operation (see `OperationContext.params`). */
  params?: OperationContext['params'];
  /** The registry to resolve a key against (a test seam). */
  defs?: readonly OperationDef[];
}

const isoNow = (ms: number): string => new Date(ms).toISOString();

function skipped(def: OperationDef, reason: NonNullable<OperationRunResult['skipped']>, nowMs: number): OperationRunResult {
  const at = isoNow(nowMs);
  return { key: def.key, ok: true, summary: null, startedAt: at, finishedAt: at, durationMs: 0, skipped: reason };
}

/** Whether `def`'s predecessor's last recorded run failed (a never-run predecessor is not a failure). */
async function predecessorFailed(db: Db, def: OperationDef): Promise<boolean> {
  if (!def.after || !def.skipIfAfterFailed) return false;
  try {
    return (await lastRunFor(db, def.after))?.ok === false;
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'predecessorFailed', level: 'warning', context: { key: def.key, after: def.after } });
    return false;
  }
}

/** One log line per run: the key, how it ended and what it did. Quiet passes log only their timing. */
function logRun(result: OperationRunResult): void {
  if (!result.ok) {
    console.error(`[operations] ${result.key} failed after ${result.durationMs}ms: ${result.summary ?? 'unknown error'}`);
    return;
  }
  console.log(`[operations] ${result.key} ok ${result.durationMs}ms${result.summary ? ` ${result.summary}` : ''}`);
}

/** Record-keeping must never fail a run: a write that throws is reported and the run goes on. */
async function recordSafely(operation: string, key: string, write: () => Promise<unknown>): Promise<void> {
  try {
    await write();
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation, level: 'warning', context: { key } });
  }
}

/** The wire result plus the sweep's own full result, for an in-process caller (never serialised by the Operations routes). */
export type OperationOutcome = OperationRunResult & { detail?: unknown };

export async function runOperation(target: string | OperationDef, input: RunOperationInput): Promise<OperationOutcome> {
  const def = typeof target === 'string' ? findOperation(target, input.defs ?? OPERATIONS) : target;
  if (!def) throw new Error(`Unknown operation '${String(target)}'.`);
  const { env, db } = input;
  const trigger = input.trigger ?? (def.mode === 'manual' ? 'manual' : def.mode);
  const controls = input.controls ?? await readCronControls(env);

  if (!cronSweepEnabled(controls, def.key)) return skipped(def, 'disabled', Date.now());
  if (def.available && !def.available(env)) return skipped(def, 'unavailable', Date.now());
  if (await predecessorFailed(db, def)) return skipped(def, 'after_failed', Date.now());

  const startedMs = Date.now();
  let runId: string | null = null;
  await recordSafely('startRun', def.key, async () => {
    runId = (await startRun(db, { key: def.key, actorUserId: input.actorUserId ?? null, trigger, startedAt: new Date(startedMs) })).id;
  });

  let ok = true;
  let summary: string | null = null;
  let detail: unknown;
  try {
    const result = await runInsideOperation(def.key, () => def.run({
      env, db, controls, budget: input.budget ?? createTickDispatchBudget(), params: input.params, batchSize: def.batchSize, runOperation,
    }));
    summary = summarize(result);
    detail = result.detail;
  } catch (error) {
    ok = false;
    summary = errorMessageOf(error);
  }

  const finishedMs = Date.now();
  const outcome: OperationOutcome = {
    key: def.key, ok, summary, startedAt: isoNow(startedMs), finishedAt: isoNow(finishedMs), durationMs: finishedMs - startedMs, detail,
  };
  if (runId) {
    const id = runId;
    await recordSafely('finishRun', def.key, () => finishRun(db, id, { ok, summary, finishedAt: new Date(finishedMs) }));
    await recordSafely('invalidateLastRuns', def.key, () => invalidateLastRuns(env));
  }
  // The Operations page reads this KV copy, never `operation_runs` (§4).
  await recordLastRunSummary(env, db, def.key, {
    startedAt: outcome.startedAt, finishedAt: outcome.finishedAt, ok, summary,
    actorUserId: input.actorUserId ?? null, trigger, durationMs: outcome.durationMs,
  });
  logRun(outcome);
  if (def.group === 'due') await publishNextDue(env, db, finishedMs);
  // A tenant-scoped run ("Sync now") drained one tenant's work, not the waiting work the stamp stands for.
  if (ok && input.params?.tenantId === undefined && (def.mode === 'event' || def.group === 'due')) await clearPendingWork(env);
  return outcome;
}
