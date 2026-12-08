/**
 * The stale-execution reaper's deadlines, and the SQL form of the cloud silence ceiling.
 * Re-exported from `staleExecutionReaper.ts`, which is where callers import them.
 */
import { sql, type SQL } from 'drizzle-orm';
import { executions } from '../../infrastructure/database/schema';
import { cloudSilenceCeilingMs } from './orphanReasons';
import { REAP_BATCH_LIMIT } from './staleExecutionProbe';

/** A self-hosted host run executing longer than this is treated as hung. */
export const RUNNING_DEADLINE_MS = 30 * 60_000; // 30 min
/** Candidate-pull floor for stale CLOUD runs: a cheap SQL prefilter that surfaces every
 *  cloud run silent for more than 90s. It is deliberately SMALLER than any real ceiling
 *  — each candidate is then held against {@link cloudSilenceCeilingMs} in the loop
 *  of the reaper, so a live durable/container tick mid-LLM-step is pulled here but spared
 *  there. Only the true ceiling decides a run's fate; this value just bounds the scan. */
export const CLOUD_RUNNING_DEADLINE_MS = 90_000; // 90s
/** Text match for a payload stamped `"executor":"github_actions"` (see
 *  `cloudDispatch.withExecutor`). A regex on the text column rather than a jsonb cast,
 *  so one malformed payload cannot throw the whole sweep. */
const GITHUB_ACTIONS_EXECUTOR = '"executor"[[:space:]]*:[[:space:]]*"github_actions"';

/**
 * The per-surface silence ceiling, in SQL. The 90s floor alone let up to
 * {@link REAP_BATCH_LIMIT} live durable/container runs (inside their larger ceiling)
 * fill the LIMIT, and the JS ceiling check then dropped them — so a crowd of live runs
 * starved the genuinely dead ones out of every batch. With the ceiling in the WHERE,
 * LIMIT counts only reapable rows. Same rule as {@link cloudSilenceCeilingMs}: the
 * GitHub Actions ceiling for a run stamped on that executor, the long-lived ceiling
 * for every other (or unstamped) one.
 */
export function cloudPastCeiling(nowMs: number): SQL {
  const githubCutoff = new Date(nowMs - cloudSilenceCeilingMs('github_actions')).toISOString();
  const longLivedCutoff = new Date(nowMs - cloudSilenceCeilingMs(undefined)).toISOString();
  return sql`coalesce(${executions.updatedAt}, ${executions.createdAt}) < (case when coalesce(${executions.payload}, '') ~ ${GITHUB_ACTIONS_EXECUTOR} then ${githubCutoff} else ${longLivedCutoff} end)::timestamp`;
}

/** A run never picked up by any agent within this window is treated as dropped. */
export const QUEUED_DEADLINE_MS = 15 * 60_000; // 15 min
/** A run PAUSED on an `ask_human` question whose answer never came. Deliberately
 *  generous (72h — a question raised on Friday is still answerable Monday); the
 *  policy + message live with the other orphan reasons so the read-path repair
 *  ({@link ../runtime/RuntimeService}) applies the identical deadline. Re-exported
 *  here so all four reaper deadlines read together. */
export { PAUSED_DEADLINE_MS } from './orphanReasons';
