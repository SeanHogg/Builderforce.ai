/**
 * workIndicators — what the Operations page header shows, read from KV and NEVER from Neon.
 *
 * Nothing runs on a clock, so Neon wakes only for real user traffic or an operator action. The
 * page's header ("work waiting since …", "N due since HH:MM", stalled schedules) must therefore
 * cost no database read: the writers below leave the answer in KV and the readers return it.
 *
 *   • {@link signalPendingWork}   — a write that created work no event ran leaves "work waiting since".
 *                                    Writes only when the key is absent, so the stamp keeps the FIRST moment.
 *                                    Also fires `deferred-dispatch` (the event half; throttled by the operation).
 *   • {@link publishNextDue}      — at the end of every operation that touches schedules: the due count,
 *                                    the earliest due time and the next due time, via `dueSchedules`.
 *   • {@link readScheduleStall}   — schedule tables whose earliest due row has waited past the stale window.
 *   • {@link markBatchWork}       — the deferred-LLM queue's "something is waiting" marker (was its own gate).
 *
 * KV only, on the shared AUTH_CACHE_KV namespace. Best-effort: a lost write costs an indicator, never work.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { HOUR_MS } from '../../domain/shared/time';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { collectDue } from './dueSources';
import { triggerDeferredDispatch } from './deferredDispatchTrigger';

const SOURCE = 'application/operations/workIndicators.ts';

/** KV key: ISO time work was first signalled as waiting; absent = nothing waiting. */
export const WORK_SIGNAL_KEY = 'ops:work-since';
const DUE_KEY = 'ops:due';
const STALL_KEY = 'ops:stall';
const BATCH_KEY = 'llm-batch:open';
const WINDOW_RAN_STAMP = '1';

/** A leaked "work waiting" stamp expires on its own after a week. */
const WORK_SIGNAL_TTL_SECONDS = 7 * 24 * 60 * 60;
/** The due indicator outlives the gap between two operator visits. */
const DUE_TTL_SECONDS = 7 * 24 * 60 * 60;
/** 26h: the 24h deferred-LLM SLA plus two hours for the run that settles the last overdue job. */
const BATCH_TTL_SECONDS = 26 * 60 * 60;

/** How long a schedule may sit due before it is reported as stalled (the `due` group's staleness window). */
export const STALL_AFTER_MS = HOUR_MS;
/** Timed work closer than this is worth flagging as waiting. */
export const DEFAULT_SIGNAL_HORIZON_MS = 30 * 60 * 1000;

/** The bindings the indicators need. Lets callers holding a narrower env than the Worker's full {@link Env} signal without a cast. */
export type WorkIndicatorEnv = Pick<Env, 'AUTH_CACHE_KV'>;

/** Whether a signal could take effect at all (a KV namespace is bound). */
export function indicatorsBound(env: WorkIndicatorEnv): boolean {
  return env.AUTH_CACHE_KV !== undefined;
}

async function kvWrite(env: WorkIndicatorEnv, operation: string, write: (kv: KVNamespace) => Promise<unknown>): Promise<void> {
  const kv = env.AUTH_CACHE_KV;
  if (!kv) return;
  try {
    await write(kv);
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation, level: 'warning' });
  }
}

/**
 * Record that work may be waiting for an operator. Cheap, idempotent, best-effort: callers MUST NOT
 * block their request on it. Keeps the FIRST stamp, so the page shows how long it has been waiting.
 */
export async function signalPendingWork(env: WorkIndicatorEnv): Promise<void> {
  await kvWrite(env, 'signalPendingWork', async (kv) => {
    if ((await kv.get(WORK_SIGNAL_KEY)) !== null) return;
    await kv.put(WORK_SIGNAL_KEY, new Date().toISOString(), { expirationTtl: WORK_SIGNAL_TTL_SECONDS });
  });
  // Work moved, so capacity may have too: retry the parked dispatches (§3.1). Never awaited: it is background work.
  void triggerDeferredDispatch(env);
}

/**
 * Signal while timed work remains, but only while its next moment is close. `dueAtMs` is the earliest
 * epoch-ms at which something will be due (a past value means "due now"); `null` means nothing waits.
 * The bound every caller must be able to state is WHY `dueAtMs` stops being non-null: a timer that
 * elapses and is acted on, a row that is retired, a window that closes. Returns whether it signalled.
 */
export async function signalPendingWorkIfDueWithin(
  env: WorkIndicatorEnv,
  dueAtMs: number | null,
  nowMs: number = Date.now(),
  horizonMs: number = DEFAULT_SIGNAL_HORIZON_MS,
): Promise<boolean> {
  if (dueAtMs == null || !Number.isFinite(dueAtMs) || dueAtMs - nowMs > horizonMs) return false;
  await signalPendingWork(env);
  return true;
}

/** Clear "work waiting" once an operation that drains it has run. */
export async function clearPendingWork(env: WorkIndicatorEnv): Promise<void> {
  await kvWrite(env, 'clearPendingWork', (kv) => kv.delete(WORK_SIGNAL_KEY));
}

/** When work was first signalled as waiting, or null. Never throws. */
export async function readWorkWaitingSince(env: WorkIndicatorEnv): Promise<string | null> {
  try {
    return (await env.AUTH_CACHE_KV?.get(WORK_SIGNAL_KEY)) ?? null;
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'readWorkWaitingSince', level: 'warning' });
    return null;
  }
}

export interface DueIndicator {
  dueCount: number;
  dueSince: string | null;
  nextDueAt: string | null;
}

export interface StalledSchedule {
  source: string;
  since: string;
}

const NO_DUE: DueIndicator = { dueCount: 0, dueSince: null, nextDueAt: null };

/**
 * Publish the due indicator and the stall report to KV. Run at the END of every operation that
 * touches schedules, when the endpoint is already awake: it costs one statement per schedule source
 * and buys the page a header that reads KV alone. Best-effort: a failure leaves the previous stamp.
 */
export async function publishNextDue(env: Env, db: Db, nowMs: number = Date.now()): Promise<DueIndicator> {
  const kv = env.AUTH_CACHE_KV;
  if (!kv) return NO_DUE;
  try {
    const readings = await collectDue(db, new Date(nowMs));
    const dueCount = readings.reduce((sum, r) => sum + r.count, 0);
    const earliestDue = readings.flatMap((r) => (r.earliest ? [r.earliest.getTime()] : []));
    const nextTimes = readings.flatMap((r) => (r.nextAt ? [r.nextAt.getTime()] : []));
    const indicator: DueIndicator = {
      dueCount,
      dueSince: dueCount > 0 ? new Date(earliestDue.length > 0 ? Math.min(...earliestDue) : nowMs).toISOString() : null,
      nextDueAt: nextTimes.length > 0 ? new Date(Math.min(...nextTimes)).toISOString() : null,
    };
    const stalled: StalledSchedule[] = readings
      .filter((r) => r.earliest !== null && nowMs - r.earliest.getTime() > STALL_AFTER_MS)
      .map((r) => ({ source: r.name, since: r.earliest!.toISOString() }));
    await Promise.all([
      kv.put(DUE_KEY, JSON.stringify(indicator), { expirationTtl: DUE_TTL_SECONDS }),
      stalled.length > 0 ? kv.put(STALL_KEY, JSON.stringify(stalled), { expirationTtl: DUE_TTL_SECONDS }) : kv.delete(STALL_KEY),
    ]);
    return indicator;
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'publishNextDue', level: 'warning', context: { nowMs } });
    return NO_DUE;
  }
}

/** The due indicator the last publication left, or zeros. Never throws. */
export async function readDueIndicator(env: WorkIndicatorEnv): Promise<DueIndicator> {
  try {
    const raw = await env.AUTH_CACHE_KV?.get(DUE_KEY);
    if (!raw) return NO_DUE;
    const parsed = JSON.parse(raw) as Partial<DueIndicator>;
    return {
      dueCount: Number.isFinite(parsed.dueCount) ? Number(parsed.dueCount) : 0,
      dueSince: typeof parsed.dueSince === 'string' ? parsed.dueSince : null,
      nextDueAt: typeof parsed.nextDueAt === 'string' ? parsed.nextDueAt : null,
    };
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'readDueIndicator', level: 'warning' });
    return NO_DUE;
  }
}

/** Schedule sources whose earliest due row has waited past {@link STALL_AFTER_MS}, or `[]`. Never throws. */
export async function readScheduleStall(env: WorkIndicatorEnv): Promise<StalledSchedule[]> {
  try {
    const raw = await env.AUTH_CACHE_KV?.get(STALL_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is StalledSchedule =>
      Boolean(entry) && typeof entry.source === 'string' && typeof entry.since === 'string');
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'readScheduleStall', level: 'warning' });
    return [];
  }
}

/**
 * "Ran this window" marker: the ONE writer behind every once-per-window gate (the day's brief, a site's
 * nightly rollup, a tenant's daily nudge). The value is a fixed stamp; a reader only asks whether the key exists. Best-effort: a lost write costs a repeat of idempotent work, never a lost run.
 */
export async function markWindowRan(env: WorkIndicatorEnv, key: string, ttlSeconds: number): Promise<void> {
  await kvWrite(env, 'markWindowRan', (kv) => kv.put(key, WINDOW_RAN_STAMP, { expirationTtl: ttlSeconds }));
}

/** Whether {@link markWindowRan} stamped `key` and it has not expired. Unbound KV or a read error says no (the gate then re-runs). */
export async function hasWindowRan(env: WorkIndicatorEnv, key: string): Promise<boolean> {
  try {
    return (await env.AUTH_CACHE_KV?.get(key)) != null;
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'hasWindowRan', level: 'warning', context: { details: { key } } });
    return false;
  }
}

/** The deferred-LLM queue got a job: refresh the marker. Never deleted early, so a delete cannot race an enqueue. */
export async function markBatchWork(env: Env): Promise<void> {
  await kvWrite(env, 'markBatchWork', (kv) => kv.put(BATCH_KEY, String(Date.now()), { expirationTtl: BATCH_TTL_SECONDS }));
}

/** Whether the deferred-LLM queue may hold work. Fails OPEN (unbound KV or a read error says yes). */
export async function hasBatchWork(env: Env): Promise<boolean> {
  const kv = env.AUTH_CACHE_KV;
  if (!kv) return true;
  try {
    return (await kv.get(BATCH_KEY)) !== null;
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'hasBatchWork', level: 'warning' });
    return true;
  }
}
