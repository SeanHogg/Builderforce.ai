/**
 * lastRunSummaries — the Operations page's last-run column, kept in KV so opening the page never
 * wakes Neon (docs/specs/zero-cost-platform.md §4).
 *
 * `operation_runs` stays the record (history, the `after` chain, the trigger throttle). This is a
 * copy of each operation's NEWEST run, written by `runOperation` when a run finishes, while the
 * endpoint is already awake. The page reads only this.
 *
 * The first write after the key is absent (a fresh namespace, a lost key) seeds the map from
 * `operation_runs` in the same awake moment, so the page does not show every job as never run.
 *
 * Best-effort, like every indicator: two runs finishing at once may each write a map without the
 * other's row; the next run of the dropped operation puts it back. A lost write costs a column, never work.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { OperationLastRun, OperationTrigger } from '@builderforce/operations-contract';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { loadLastRuns, SUMMARY_MAX_LENGTH } from './operationRunsRepository';
import type { WorkIndicatorEnv } from './workIndicators';

const SOURCE = 'application/operations/lastRunSummaries.ts';

/** KV key: JSON object of operation key → its newest {@link OperationLastRun}. No TTL: it is replaced, never expired. */
export const LAST_RUNS_KV_KEY = 'ops:last-runs';

const TRIGGERS: readonly OperationTrigger[] = ['manual', 'event', 'lazy', 'group'];

function parseRun(value: unknown): OperationLastRun | null {
  if (!value || typeof value !== 'object') return null;
  const run = value as Partial<OperationLastRun>;
  if (typeof run.startedAt !== 'string') return null;
  return {
    startedAt: run.startedAt,
    finishedAt: typeof run.finishedAt === 'string' ? run.finishedAt : null,
    ok: typeof run.ok === 'boolean' ? run.ok : null,
    summary: typeof run.summary === 'string' ? run.summary : null,
    actorUserId: typeof run.actorUserId === 'string' ? run.actorUserId : null,
    trigger: TRIGGERS.includes(run.trigger as OperationTrigger) ? (run.trigger as OperationTrigger) : 'manual',
    durationMs: typeof run.durationMs === 'number' && Number.isFinite(run.durationMs) ? run.durationMs : null,
  };
}

/** Parse the stored map; `null` when the key is absent or unreadable. */
function parseMap(raw: string | null): Map<string, OperationLastRun> | null {
  if (raw === null) return null;
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const map = new Map<string, OperationLastRun>();
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const run = parseRun(value);
    if (run) map.set(key, run);
  }
  return map;
}

/** The newest run of every operation, from KV alone. Empty when unbound, absent or unreadable. Never throws. */
export async function readLastRunSummaries(env: WorkIndicatorEnv): Promise<Map<string, OperationLastRun>> {
  try {
    return parseMap((await env.AUTH_CACHE_KV?.get(LAST_RUNS_KV_KEY)) ?? null) ?? new Map();
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'readLastRunSummaries', level: 'warning' });
    return new Map();
  }
}

/**
 * Store `run` as `key`'s newest run. Called at the end of a run (the database is awake), so the
 * seed read from `operation_runs` on an absent key costs no extra wake. Never throws.
 */
export async function recordLastRunSummary(env: WorkIndicatorEnv, db: Db, key: string, run: OperationLastRun): Promise<void> {
  const kv = env.AUTH_CACHE_KV;
  if (!kv) return;
  try {
    const map = parseMap(await kv.get(LAST_RUNS_KV_KEY)) ?? new Map(await loadLastRuns(db));
    map.set(key, { ...run, summary: run.summary === null ? null : run.summary.slice(0, SUMMARY_MAX_LENGTH) });
    await kv.put(LAST_RUNS_KV_KEY, JSON.stringify(Object.fromEntries(map)));
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'recordLastRunSummary', level: 'warning', context: { key } });
  }
}
