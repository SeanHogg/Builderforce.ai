/**
 * Coordinator activity reads — the live learning snapshot (pending queue + recent ring +
 * training / eval telemetry), one contribution's status, and the paged memory history.
 */
import type { Env } from '../../../env';
import { getOrSetCached, getCacheVersion } from '../../../infrastructure/cache/readThroughCache';
import type { RecordedSkipReason } from '../evermindTeacher';
import { versionKey } from './head';
import { coordinatorStub } from './coordinator';

/** One inspectable contribution the coordinator merged (mirrors the DO's RecentEntry). */
export interface ProjectEvermindRecentEntry {
  /** Stable unique id — targets a specific learned memory (e.g. Validate highlight).
   *  Backfilled from `at` for legacy ring entries written before ids were stamped. */
  id: number;
  kind: 'text' | 'delta';
  version: number;
  at: number;
  weight: number;
  /** True when this contribution's weights were fitted into the merge — i.e. it moved
   *  the neocortex. Absent on rows written before the flag existed (all of which were
   *  fitted), so read it as `fitted !== false`. */
  fitted?: boolean;
  prompt?: string;
  /** Absent when a pinned teacher failed on a teach-a-task — see `skipReason`. */
  text?: string;
  /** True when a frontier teacher shaped what was learned (text-path only). */
  distilled?: boolean;
  /** The frontier model that distilled this entry (present when `distilled`). */
  teacherModel?: string;
  /** Why distillation did NOT happen, so a broken teacher is visible in the console.
   *  {@link RecordedSkipReason}: the live teacher reasons plus the backfill buckets. */
  skipReason?: RecordedSkipReason;
  /** Operator-facing detail behind `skipReason` (HTTP status, exception message). */
  skipDetail?: string;
  /** The pinned teacher model that failed (present on a distillation fault). */
  attemptedTeacherModel?: string;
  /** The Brain chat that contributed this memory, when one did. Mirrors the DO's
   *  `RecentEntry.chatId`; absent means project-wide, never "no chat". */
  chatId?: number;
}

/** One measured training run the coordinator recorded (mirrors the DO's TrainingPoint).
 *  The real signal behind a version bump: mean loss + how far the neocortex moved. */
export interface ProjectEvermindTrainingPoint {
  version: number;
  at: number;
  /** Mean next-token loss across the adaptations folded into this version. */
  loss: number;
  /** Training sequences fed to the trainer this merge. */
  seqs: number;
  /** Distinct neocortex weights the merge changed. */
  moved: number;
  /** L2 norm of the weight movement base→merged. */
  deltaNorm: number;
  /** Contributions folded into this version. */
  merged: number;
}

/** The latest automatic regression check (mirrors the DO's EvalPoint): the PREVIOUS vs
 *  MERGED model scored on the same held-out set of prior taught examples. */
export interface ProjectEvermindEvalPoint {
  version: number;
  at: number;
  /** Mean held-out loss of the previous version's model. */
  baseLoss: number;
  /** Mean held-out loss of the merged (new) version's model. */
  newLoss: number;
  /** baseLoss - newLoss (positive = improved / retained on prior tasks, negative = regressed). */
  delta: number;
  /** How many held-out examples were scored. */
  evalSize: number;
}

/** The coordinator's live learning snapshot: queued count + recent merged contributions. */
export interface ProjectEvermindActivity {
  pending: number;
  recent: ProjectEvermindRecentEntry[];
  /** Per-version training telemetry (newest first) — loss + weight movement. */
  training: ProjectEvermindTrainingPoint[];
  /** The latest pre/post regression check, or null until a merge had a held-out set. */
  eval: ProjectEvermindEvalPoint | null;
  /** How many memories the coordinator holds IN TOTAL — `recent` is one page of them.
   *  Lets a surface say "24 of 812" instead of implying 24 is all there is. */
  total: number;
  /** Cursor for the next (older) page, or null at the end of the history. */
  nextBefore: number | null;
}

/**
 * Read the project coordinator's live learning activity (pending queue depth +
 * the recent-contributions ring). Read-only — never triggers a merge. Degrades to
 * an empty snapshot when the coordinator binding is unset or the DO has no state
 * yet, so a caller can always render the panel.
 */
const EMPTY_ACTIVITY: ProjectEvermindActivity = { pending: 0, recent: [], training: [], eval: null, total: 0, nextBefore: null };

export async function getProjectEvermindActivity(
  env: Env,
  tenantId: number,
  projectId: number,
  page: { limit?: number; before?: number } = {},
): Promise<ProjectEvermindActivity> {
  const stub = coordinatorStub(env, tenantId, projectId);
  if (!stub) return EMPTY_ACTIVITY;
  try {
    const url = new URL('https://coordinator/recent');
    if (page.limit !== undefined) url.searchParams.set('limit', String(page.limit));
    if (page.before !== undefined) url.searchParams.set('before', String(page.before));
    const res = await stub.fetch(url.toString());
    if (!res.ok) return EMPTY_ACTIVITY;
    const body = (await res.json().catch(() => ({}))) as Partial<ProjectEvermindActivity>;
    // Backfill a stable id for legacy ring entries written before ids were stamped,
    // so every entry the console sees can be targeted (Validate highlight / detail).
    const recent = Array.isArray(body.recent)
      ? body.recent.map((e) => ({ ...e, id: typeof e.id === 'number' ? e.id : e.at }))
      : [];
    // `training`/`eval` are absent from rings written before those shipped — degrade to
    // empty/null so an older project simply shows no training readout / no delta yet.
    const training = Array.isArray(body.training) ? body.training : [];
    const evalPoint = body.eval && typeof body.eval.delta === 'number' ? body.eval : null;
    return {
      pending: typeof body.pending === 'number' ? body.pending : 0,
      recent,
      training,
      eval: evalPoint,
      // A coordinator that predates paging reports neither; `recent.length` is then
      // the whole truth it has, and no cursor means "do not ask for another page".
      total: typeof body.total === 'number' ? body.total : recent.length,
      nextBefore: typeof body.nextBefore === 'number' ? body.nextBefore : null,
    };
  } catch {
    return EMPTY_ACTIVITY;
  }
}

/**
 * How a single enqueued contribution ended up. `pending` is transient; `merged` and
 * `dropped` are terminal, so a poller has a defined stopping condition.
 */
type ProjectEvermindContributionState = 'pending' | 'merged' | 'dropped' | 'unknown';

/**
 * The status of ONE contribution, from enqueue through to what the merge made of it.
 *
 * The provenance fields are the RING'S, verbatim — the surface that renders this grades
 * it with the same `evermindLearnedStatus` it grades the Learnings list with, so a
 * teach's outcome and the same memory's row in the history can never disagree. A
 * teacher fault is a `merged` row carrying a `skipReason`: the contribution DID learn,
 * un-distilled, which is exactly what the ring records.
 */
interface ProjectEvermindContributionStatus {
  contributionId: number;
  state: ProjectEvermindContributionState;
  /** 'text' = a run/exemplar — the only value written today. 'delta' (a pre-diffed
   *  weight delta pushed through `/learn` by an on-prem runner that ran the fit itself). Absent when unknown. */
  kind?: 'text' | 'delta';
  /** The version this contribution merged INTO (present only when `merged`). */
  version?: number;
  /** True when a frontier teacher shaped what was learned. */
  distilled?: boolean;
  /** The frontier model that distilled it (present when `distilled`). */
  teacherModel?: string;
  /** Why distillation did NOT happen — a broken teacher, made visible. */
  skipReason?: RecordedSkipReason;
  /** Operator-facing detail behind `skipReason` (HTTP status, exception message). */
  skipDetail?: string;
  /** The pinned teacher that failed (present on a distillation fault). */
  attemptedTeacherModel?: string;
}

/**
 * Read one contribution's status from the coordinator.
 *
 * Read-through cached, keyed on the per-project version token: a merge is the only
 * thing that can move a contribution off `pending`, and a merge bumps that token
 * (`recordProjectEvermindMerge`), so the cache is invalidated at precisely the moment
 * the answer changes. The short KV TTL on top covers the one transition the token does
 * NOT bump — a contribution consumed by a merge that produced no memory at all — so a
 * poller can never be pinned to a stale `pending` indefinitely.
 *
 * Degrades to `unknown` when the coordinator binding is unset, so a caller can always
 * render (and stop polling) rather than retrying against a door that does not exist.
 */
export async function getProjectEvermindContributionStatus(
  env: Env,
  tenantId: number,
  projectId: number,
  contributionId: number,
): Promise<ProjectEvermindContributionStatus> {
  const id = Math.trunc(contributionId);
  if (!Number.isFinite(id) || id <= 0) return { contributionId: 0, state: 'unknown' };
  const token = await getCacheVersion(env, versionKey(tenantId, projectId));
  return getOrSetCached(
    env,
    `project_evermind:contrib-status:${tenantId}:${projectId}:${id}:v:${token}`,
    async (): Promise<ProjectEvermindContributionStatus> => {
      const stub = coordinatorStub(env, tenantId, projectId);
      if (!stub) return { contributionId: id, state: 'unknown' };
      try {
        const url = new URL('https://coordinator/contribution');
        url.searchParams.set('id', String(id));
        const res = await stub.fetch(url.toString());
        if (!res.ok) return { contributionId: id, state: 'unknown' };
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        const state = body['status'];
        if (state !== 'pending' && state !== 'merged' && state !== 'dropped') {
          return { contributionId: id, state: 'unknown' };
        }
        const str = (k: string): string | undefined => (typeof body[k] === 'string' ? (body[k] as string) : undefined);
        return {
          contributionId: id,
          state,
          ...(body['kind'] === 'text' || body['kind'] === 'delta' ? { kind: body['kind'] } : {}),
          ...(typeof body['version'] === 'number' ? { version: body['version'] as number } : {}),
          ...(typeof body['distilled'] === 'boolean' ? { distilled: body['distilled'] as boolean } : {}),
          ...(str('teacherModel') ? { teacherModel: str('teacherModel')! } : {}),
          ...(str('skipReason') ? { skipReason: str('skipReason') as RecordedSkipReason } : {}),
          ...(str('skipDetail') ? { skipDetail: str('skipDetail')! } : {}),
          ...(str('attemptedTeacherModel') ? { attemptedTeacherModel: str('attemptedTeacherModel')! } : {}),
        };
      } catch {
        return { contributionId: id, state: 'unknown' };
      }
    },
    { kvTtlSeconds: 5 },
  );
}

/**
 * Walk a project's ENTIRE learned-memory history, newest first, in coordinator-sized
 * pages, up to `max`.
 *
 * The audit surface reads this rather than `getProjectEvermindContributions().recent`,
 * which is one page. Deliberately NOT cached: it is an operator action on an unbounded
 * keyspace (a cache key would have to carry the cursor and would be evicted before it
 * was ever re-read), and the cached single-page snapshot is what the console already
 * polls.
 */
export async function listProjectEvermindMemories(
  env: Env,
  tenantId: number,
  projectId: number,
  opts: { max: number; pageSize?: number } = { max: 200 },
): Promise<{ memories: ProjectEvermindRecentEntry[]; total: number; truncated: boolean }> {
  const pageSize = Math.max(1, Math.min(opts.pageSize ?? 100, 200));
  const memories: ProjectEvermindRecentEntry[] = [];
  let before: number | undefined;
  let total = 0;
  for (;;) {
    const page = await getProjectEvermindActivity(env, tenantId, projectId, {
      limit: pageSize,
      ...(before !== undefined ? { before } : {}),
    });
    total = page.total;
    memories.push(...page.recent);
    if (page.nextBefore === null || page.recent.length === 0) return { memories, total, truncated: false };
    if (memories.length >= opts.max) return { memories: memories.slice(0, opts.max), total, truncated: true };
    before = page.nextBefore;
  }
}
