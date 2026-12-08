/**
 * mergeGrantView — READS over merge grants (PRD 48 §4.6): the grant as the run view shows it, and
 * the "is this PR in the granted cohort" questions the sweep and the managed queue ask.
 */
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { mergeGrantPullRequests, mergeGrants, pullRequests } from '../../infrastructure/database/schema';
import type { MergeGrantHoldCode, MergeGrantVoidCode } from './mergeGrantStore';

/** Does this task have an open PR bound to a LIVE grant — i.e. a PR in the sweep's granted cohort? */
export async function taskHasBoundMergeGrant(db: Db, tenantId: number, taskId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: mergeGrantPullRequests.id })
    .from(mergeGrantPullRequests)
    .innerJoin(mergeGrants, and(eq(mergeGrants.id, mergeGrantPullRequests.grantId), eq(mergeGrants.tenantId, mergeGrantPullRequests.tenantId)))
    .innerJoin(pullRequests, and(eq(pullRequests.id, mergeGrantPullRequests.pullRequestId), eq(pullRequests.tenantId, mergeGrantPullRequests.tenantId)))
    .where(and(
      eq(mergeGrantPullRequests.tenantId, tenantId), eq(pullRequests.taskId, taskId), eq(pullRequests.status, 'open'),
      isNull(mergeGrants.consumedAt), isNull(mergeGrants.voidedAt),
    ))
    .limit(1);
  return !!row;
}

/**
 * Which of these PRs are bound to a LIVE grant. The MANAGED queue skips them: its base sync and
 * conflict recovery would move the head off the commit the person granted (PRD 48 §4.6).
 */
export async function prsBoundToLiveGrants(db: Db, tenantId: number, prIds: readonly string[]): Promise<Set<string>> {
  if (prIds.length === 0) return new Set();
  const rows = await db
    .select({ prId: mergeGrantPullRequests.pullRequestId })
    .from(mergeGrantPullRequests)
    .innerJoin(mergeGrants, and(eq(mergeGrants.id, mergeGrantPullRequests.grantId), eq(mergeGrants.tenantId, mergeGrantPullRequests.tenantId)))
    .where(and(
      eq(mergeGrantPullRequests.tenantId, tenantId),
      inArray(mergeGrantPullRequests.pullRequestId, [...prIds]),
      isNull(mergeGrants.consumedAt), isNull(mergeGrants.voidedAt),
    ));
  return new Set(rows.map((r) => r.prId));
}

/** The grant as the run view shows it — codes the UI words, derived from CURRENT state. */
export interface MergeGrantView {
  grantedBy: string | null;
  grantedByName: string;
  reason: string;
  createdAt: Date;
  status: 'pending' | 'merged' | 'held' | 'voided';
  /** Set when `status` is `held`. */
  heldCode: MergeGrantHoldCode | null;
  /** Set when `status` is `voided`. */
  voidCode: MergeGrantVoidCode | null;
}

/**
 * The grant for an execution, with who granted it and where it stands — null when it has none.
 * `merged` is read off a bound PR row that IS merged — never off `consumed_at` alone, which a
 * claim sets before the provider answers.
 */
export async function mergeGrantView(db: Db, tenantId: number, executionId: number): Promise<MergeGrantView | null> {
  const [row] = await db
    .select({
      id: mergeGrants.id, grantedBy: mergeGrants.grantedBy, grantedByLabel: mergeGrants.grantedByLabel, reason: mergeGrants.reason,
      createdAt: mergeGrants.createdAt, voidedAt: mergeGrants.voidedAt, voidReason: mergeGrants.voidReason,
    })
    .from(mergeGrants)
    .where(and(eq(mergeGrants.tenantId, tenantId), eq(mergeGrants.executionId, executionId)))
    .limit(1);
  if (!row) return null;
  const base = {
    grantedBy: row.grantedBy, grantedByName: row.grantedByLabel, reason: row.reason, createdAt: row.createdAt,
    heldCode: null, voidCode: null,
  };
  const bindings = await db
    .select({ holdCode: mergeGrantPullRequests.holdCode, prStatus: pullRequests.status })
    .from(mergeGrantPullRequests)
    .innerJoin(pullRequests, and(eq(pullRequests.id, mergeGrantPullRequests.pullRequestId), eq(pullRequests.tenantId, mergeGrantPullRequests.tenantId)))
    .where(and(eq(mergeGrantPullRequests.tenantId, tenantId), eq(mergeGrantPullRequests.grantId, row.id)))
    .orderBy(asc(mergeGrantPullRequests.createdAt));
  if (bindings.some((b) => b.prStatus === 'merged')) return { ...base, status: 'merged' };
  if (row.voidedAt) return { ...base, status: 'voided', voidCode: (row.voidReason as MergeGrantVoidCode | null) ?? null };
  const held = bindings.find((b) => b.holdCode);
  return held?.holdCode
    ? { ...base, status: 'held', heldCode: held.holdCode as MergeGrantHoldCode }
    : { ...base, status: 'pending' };
}
