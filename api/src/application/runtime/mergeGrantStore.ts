/**
 * mergeGrantStore — the persistence of a merge grant (PRD 48 §4.6): the row, its audit line and
 * the atomic state transitions (record, void, claim, release, hold, touch). The WHO / WHERE rules
 * live in `mergeGrantAuthority`, the binding to a PR in `mergeGrantBinding`.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { mergeGrantPullRequests, mergeGrants } from '../../infrastructure/database/schema';
import { recordActivity, type ActorIdentity } from '../activity/activityLog';
import { reportCaughtError } from '../observability/caughtErrorReporter';

/** The journal type the sweep writes when it HOLDS a granted merge (the PR timeline line). */
export const MERGE_GRANT_HELD_ACTION = 'merge_grant_held';

/** The longest reason stored — a sentence or two, not a document. */
export const MERGE_GRANT_REASON_MAX = 2000;

/** A grant expires this long after it was given — a hotfix grant is not a standing permission. */
export const MERGE_GRANT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Why the sweep is holding a bound PR right now — a code the UI words. */
export type MergeGrantHoldCode = 'ci_pending' | 'ci_failed' | 'security' | 'merge_refused';

/** Why a grant can no longer apply — a code the UI words. */
export type MergeGrantVoidCode =
  | 'cancelled' | 'run_failed' | 'no_pull_request' | 'head_moved' | 'no_head'
  | 'pr_closed' | 'expired' | 'granter_revoked' | 'foreign_commits';

/** The grant row for an execution, or null. */
export async function loadMergeGrant(
  db: Db, tenantId: number, executionId: number,
): Promise<{ id: string; grantedBy: string | null; reason: string; createdAt: Date; consumedAt: Date | null; voidedAt: Date | null } | null> {
  const [row] = await db
    .select({
      id: mergeGrants.id, grantedBy: mergeGrants.grantedBy, reason: mergeGrants.reason,
      createdAt: mergeGrants.createdAt, consumedAt: mergeGrants.consumedAt, voidedAt: mergeGrants.voidedAt,
    })
    .from(mergeGrants)
    .where(and(eq(mergeGrants.tenantId, tenantId), eq(mergeGrants.executionId, executionId)))
    .limit(1);
  return row ?? null;
}

/**
 * Record a grant for an execution and audit it on the shared activity timeline. Idempotent
 * per execution (the first grant stands). The caller has already passed `mergeGrantRefusal`
 * and `mergeGrantDispatchRefusal`.
 */
export async function recordMergeGrant(
  env: Env | undefined, db: Db,
  a: { tenantId: number; executionId: number; grantedBy: string; reason: string; actor: ActorIdentity; projectId?: number | null },
): Promise<void> {
  const reason = a.reason.trim().slice(0, MERGE_GRANT_REASON_MAX);
  await db.insert(mergeGrants)
    .values({ tenantId: a.tenantId, executionId: a.executionId, grantedBy: a.grantedBy, grantedByLabel: a.actor.name || a.grantedBy, reason })
    .onConflictDoNothing({ target: mergeGrants.executionId });
  await recordActivity(env, db, {
    tenantId: a.tenantId,
    projectId: a.projectId ?? null,
    actor: a.actor,
    verb: 'merge_grant.created',
    targetType: 'execution',
    targetId: a.executionId,
    summary: `Granted a merge into main for run #${a.executionId} once its security scan and CI pass: ${reason}`,
    metadata: { executionId: a.executionId, reason },
  }).catch((error) => {
    reportCaughtError(error, { source: 'application/runtime/mergeGrantStore.ts', operation: 'recordMergeGrant.activity', context: { tenantId: a.tenantId, executionId: a.executionId } });
  });
}

/** Void a run's live grant — it can no longer apply. A no-op when the run has none. */
export async function voidMergeGrant(
  db: Db, a: { tenantId: number; reason: MergeGrantVoidCode } & ({ executionId: number } | { grantId: string }),
): Promise<void> {
  await db.update(mergeGrants)
    .set({ voidedAt: new Date(), voidReason: a.reason })
    .where(and(
      eq(mergeGrants.tenantId, a.tenantId),
      'grantId' in a ? eq(mergeGrants.id, a.grantId) : eq(mergeGrants.executionId, a.executionId),
      isNull(mergeGrants.consumedAt), isNull(mergeGrants.voidedAt),
    ));
}

/**
 * THE terminal hook: a run that lands anything but `completed` voids its grant — unless that grant
 * is already bound to a PR (the merge of an opened PR stands on its own evidence). Covers a run that
 * fails before finalize, an approval-gate rejection and an admission refusal after the grant write.
 */
export async function voidUnboundGrantOnTerminal(
  db: Db, e: { id: unknown; tenantId: unknown; status: string },
): Promise<void> {
  if (e.status === 'completed') return;
  const reason: MergeGrantVoidCode = e.status === 'cancelled' ? 'cancelled' : 'run_failed';
  await db.update(mergeGrants)
    .set({ voidedAt: new Date(), voidReason: reason })
    .where(and(
      eq(mergeGrants.tenantId, Number(e.tenantId)),
      eq(mergeGrants.executionId, Number(e.id)),
      isNull(mergeGrants.consumedAt), isNull(mergeGrants.voidedAt),
      sql`not exists (select 1 from ${mergeGrantPullRequests} where ${mergeGrantPullRequests.grantId} = ${mergeGrants.id})`,
    ));
}

/**
 * CLAIM a grant for one merge, atomically: only the caller whose update flips `consumed_at`
 * from null may merge. Concurrent sweeps — or two PRs bound to one grant — cannot both merge.
 */
export async function claimMergeGrant(db: Db, tenantId: number, grantId: string): Promise<boolean> {
  const claimed = await db.update(mergeGrants)
    .set({ consumedAt: new Date() })
    .where(and(eq(mergeGrants.tenantId, tenantId), eq(mergeGrants.id, grantId), isNull(mergeGrants.consumedAt), isNull(mergeGrants.voidedAt)))
    .returning({ id: mergeGrants.id });
  return claimed.length > 0;
}

/** Give a claimed grant back — ONLY after a definite provider refusal (the merge did not happen). */
export async function releaseMergeGrant(db: Db, tenantId: number, grantId: string): Promise<void> {
  await db.update(mergeGrants)
    .set({ consumedAt: null })
    .where(and(eq(mergeGrants.tenantId, tenantId), eq(mergeGrants.id, grantId)));
}

/** Record the sweep's CURRENT reason for holding a bound PR (null clears it). */
export async function setMergeGrantHold(db: Db, tenantId: number, bindingId: string, code: MergeGrantHoldCode | null): Promise<void> {
  await db.update(mergeGrantPullRequests)
    .set({ holdCode: code })
    .where(and(eq(mergeGrantPullRequests.tenantId, tenantId), eq(mergeGrantPullRequests.id, bindingId)));
}

/** Stamp that the sweep visited a grant — the cohort's rotation key. */
export async function touchMergeGrant(db: Db, tenantId: number, grantId: string): Promise<void> {
  await db.update(mergeGrants)
    .set({ lastConsideredAt: new Date() })
    .where(and(eq(mergeGrants.tenantId, tenantId), eq(mergeGrants.id, grantId)));
}
