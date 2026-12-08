/**
 * mergeGrantSettlement — the sweep's housekeeping over LIVE and CLAIMED merge grants (PRD 48 §4.6):
 * expire the stale, settle the ones whose PR is no longer open, and recover stuck claims.
 */
import { and, eq, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { mergeGrantPullRequests, mergeGrants, pullRequests } from '../../infrastructure/database/schema';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { reconcilePullRequestState } from '../repos/reconcilePullRequestState';
import { MERGE_GRANT_TTL_MS, releaseMergeGrant, voidMergeGrant } from './mergeGrantStore';

/**
 * Void live grants older than {@link MERGE_GRANT_TTL_MS}. The sweep spans tenants, so the stale
 * cohort is selected first and each grant is voided by its own tenant-scoped write (never one
 * unscoped cross-tenant UPDATE). Returns how many expired.
 */
export async function expireMergeGrants(db: Db, now: Date = new Date(), limit = 50): Promise<number> {
  const stale = await db
    .select({ grantId: mergeGrants.id, tenantId: mergeGrants.tenantId })
    .from(mergeGrants)
    .where(acrossTenants(mergeGrants, 'scheduled_sweep',
      isNull(mergeGrants.consumedAt), isNull(mergeGrants.voidedAt), lt(mergeGrants.createdAt, new Date(now.getTime() - MERGE_GRANT_TTL_MS))))
    .limit(limit);
  for (const g of stale) {
    await voidMergeGrant(db, { tenantId: g.tenantId, grantId: g.grantId, reason: 'expired' });
  }
  return stale.length;
}

/**
 * Settle live grants whose bound PRs are ALL no longer open: merged by someone else → the grant is
 * spent (`consumed_at`); closed unmerged → voided `pr_closed`. Returns how many were settled.
 */
export async function settleGrantsWithoutOpenPr(db: Db, limit = 50): Promise<number> {
  const rows = await db
    .select({
      grantId: mergeGrants.id, tenantId: mergeGrants.tenantId,
      anyMerged: sql<boolean>`bool_or(${pullRequests.status} = 'merged')`,
    })
    .from(mergeGrants)
    .innerJoin(mergeGrantPullRequests, and(eq(mergeGrantPullRequests.grantId, mergeGrants.id), eq(mergeGrantPullRequests.tenantId, mergeGrants.tenantId)))
    .innerJoin(pullRequests, and(eq(pullRequests.id, mergeGrantPullRequests.pullRequestId), eq(pullRequests.tenantId, mergeGrants.tenantId)))
    .where(acrossTenants(mergeGrants, 'scheduled_sweep', isNull(mergeGrants.consumedAt), isNull(mergeGrants.voidedAt)))
    .groupBy(mergeGrants.id, mergeGrants.tenantId)
    .having(sql`bool_and(${pullRequests.status} in ('merged', 'closed'))`)
    .limit(limit);
  for (const r of rows) {
    if (r.anyMerged) {
      await db.update(mergeGrants).set({ consumedAt: new Date() })
        .where(and(eq(mergeGrants.tenantId, r.tenantId), eq(mergeGrants.id, r.grantId), isNull(mergeGrants.consumedAt)));
    } else {
      await voidMergeGrant(db, { tenantId: r.tenantId, grantId: r.grantId, reason: 'pr_closed' });
    }
  }
  return rows.length;
}

/** A claim older than this with its PR still open is STUCK — the merge attempt died mid-way. */
export const MERGE_GRANT_STUCK_CLAIM_MS = 30 * 60 * 1000;

/**
 * Settle STUCK claims. The sweep keeps a claim when the merge THROWS (the merge may have landed),
 * so a throw before the provider was ever reached leaves a claimed grant over an open PR that
 * {@link settleGrantsWithoutOpenPr} (live grants only) never revisits — "pending" forever. For a
 * claim older than {@link MERGE_GRANT_STUCK_CLAIM_MS} whose bound PR is still open here, ask the
 * PROVIDER: merged → the reconcile records the merge and the grant stays spent; not merged → the
 * claim is released (back to live, so the cohort tries again) and reported. A provider that cannot
 * be reached leaves the claim for the next tick. Returns how many claims were settled.
 */
export async function reconcileStuckMergeClaims(env: Env, db: Db, now: Date = new Date(), limit = 10): Promise<number> {
  const stuck = await db
    .select({
      grantId: mergeGrants.id, tenantId: mergeGrants.tenantId, consumedAt: mergeGrants.consumedAt,
      id: pullRequests.id, number: pullRequests.number, repoId: pullRequests.repoId,
      status: pullRequests.status, updatedAt: pullRequests.updatedAt,
    })
    .from(mergeGrants)
    .innerJoin(mergeGrantPullRequests, and(eq(mergeGrantPullRequests.grantId, mergeGrants.id), eq(mergeGrantPullRequests.tenantId, mergeGrants.tenantId)))
    .innerJoin(pullRequests, and(eq(pullRequests.id, mergeGrantPullRequests.pullRequestId), eq(pullRequests.tenantId, mergeGrants.tenantId)))
    .where(acrossTenants(mergeGrants, 'scheduled_sweep',
      isNotNull(mergeGrants.consumedAt), isNull(mergeGrants.voidedAt), eq(pullRequests.status, 'open'),
      lt(mergeGrants.consumedAt, new Date(now.getTime() - MERGE_GRANT_STUCK_CLAIM_MS))))
    .limit(limit);
  let settled = 0;
  for (const s of stuck) {
    const state = await reconcilePullRequestState(env, db, s.tenantId, s, { forceFresh: true });
    if (!state.checked) continue;
    settled += 1;
    if (state.providerState === 'merged') continue;
    await releaseMergeGrant(db, s.tenantId, s.grantId);
    reportCaughtError(new Error('merge grant claim was stuck with its pull request unmerged; released'), {
      source: 'application/runtime/mergeGrantSettlement.ts', operation: 'reconcileStuckMergeClaims', level: 'warning',
      context: { tenantId: s.tenantId, grantId: s.grantId, pullRequestId: s.id, providerState: state.providerState, claimedAt: s.consumedAt?.toISOString() ?? null },
    });
  }
  return settled;
}
