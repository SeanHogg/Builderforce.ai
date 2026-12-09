/**
 * Unified engagement scoring (slice 3) — gauges how engaged each human teammate
 * is by folding EVERY signal we already capture into one score, instead of the
 * task-only board behaviour that {@link ./workforceMetrics} measures:
 *
 *   - external dev activity — commits / PRs / issues from connected repos & boards
 *     (activity_events), attributed to the person via the contributor↔user link
 *     (contributors.user_id, the link the merge flow maintains);
 *   - platform usage — actions taken in Builderforce itself (audit_events);
 *   - tooling presence — a live VS Code extension connection (vscode_connections);
 *   - delivery — tasks the person completed in the window (tasks).
 *
 * One pure scorer ({@link scoreEngagement}) so the weighting is unit-testable.
 * The DB fetch ({@link computeTenantEngagement}) lists every active human member
 * — including people who are engaged but carry no assigned tasks (whom the
 * task-only scorecard misses entirely).
 */
import { and, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { activePersonMember } from '../tenant/activePersonMember';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { readWorkforceMetricsVersion } from './workforceMetrics';
import { claimDailyMemberSnapshot, memberSnapshotPeriod } from './memberMetricsSnapshot';
import {
  activityEvents,
  activityLog,
  contributors,
  memberMetricsPeriod,
  projects,
  tasks,
  tenantMembers,
  users,
  vscodeConnections,
} from '../../infrastructure/database/schema';
import { clampScore as clamp } from '../../domain/shared/numbers';
import { notSystemTask } from '../task/taskScope';
import { HOUR_MS } from '../../domain/shared/time';
import { excluded } from '../../infrastructure/database/upsert';

export interface EngagementSignals {
  /** External dev activity events (commits/PRs/issues) attributed to this person. */
  activityEvents: number;
  /** In-product actions (audit_events). */
  platformActions: number;
  /** A VS Code extension was seen connected within the window. */
  vscodeActive: boolean;
  /** Tasks completed in the window. */
  completedTasks: number;
}

export type EngagementLevel = 'inactive' | 'low' | 'moderate' | 'high' | 'very_high';

export interface EngagementBreakdown {
  activityPts: number;
  platformPts: number;
  toolingPts: number;
  deliveryPts: number;
}

export interface EngagementScore {
  score: number;       // 0..100 composite
  level: EngagementLevel;
  breakdown: EngagementBreakdown;
}

/**
 * Pure composite. Each signal contributes up to a capped ceiling so no single
 * dimension dominates; the caps sum to 100. Weights documented inline.
 */
export function scoreEngagement(s: EngagementSignals): EngagementScore {
  const activityPts = Math.min(40, s.activityEvents * 2);   // dev activity is the strongest signal — up to 40
  const platformPts = Math.min(25, s.platformActions * 0.5); // in-product usage — up to 25
  const toolingPts = s.vscodeActive ? 20 : 0;                // live editor connection — 20
  const deliveryPts = Math.min(15, s.completedTasks * 3);    // shipped work — up to 15
  const score = clamp(activityPts + platformPts + toolingPts + deliveryPts);
  const level: EngagementLevel =
    score <= 0 ? 'inactive' : score < 25 ? 'low' : score < 50 ? 'moderate' : score < 75 ? 'high' : 'very_high';
  return { score, level, breakdown: { activityPts, platformPts, toolingPts, deliveryPts } };
}

export interface MemberEngagement extends EngagementScore {
  userId: string;
  displayName: string;
  role: string;
  signals: EngagementSignals;
  lastVscodeSeenAt: string | null;
}

export async function computeTenantEngagement(db: Db, tenantId: number, days: number): Promise<MemberEngagement[]> {
  const since = new Date(Date.now() - days * 24 * HOUR_MS);

  // Every active human member (the population — including the task-less but
  // otherwise-engaged, whom the task scorecard never lists).
  const members = await db
    .select({ userId: tenantMembers.userId, role: tenantMembers.role, displayName: users.displayName, email: users.email })
    .from(tenantMembers)
    .innerJoin(users, eq(users.id, tenantMembers.userId))
    .where(activePersonMember(tenantId));
  if (members.length === 0) return [];

  // The four per-user aggregates are independent of one another; one round-trip of
  // wall-clock, not four in a row, on a member-page request path.
  const [activityRows, auditRows, vscodeRows, completedRows] = await Promise.all([
  // External dev activity per linked user (activity_events → contributors.user_id).
  db
    .select({ userId: contributors.userId, c: sql<number>`count(*)::int` })
    .from(activityEvents)
    .innerJoin(contributors, eq(contributors.id, activityEvents.contributorId))
    .where(and(eq(activityEvents.tenantId, tenantId), gte(activityEvents.occurredAt, since), isNotNull(contributors.userId)))
    .groupBy(contributors.userId),

  // Platform actions per user (unified activity_log — human/hire actors).
  db
    .select({ userId: activityLog.actorRef, c: sql<number>`count(*)::int` })
    .from(activityLog)
    .where(and(
      eq(activityLog.tenantId, tenantId),
      inArray(activityLog.actorType, ['human', 'hire']),
      isNotNull(activityLog.actorRef),
      gte(activityLog.occurredAt, since),
    ))
    .groupBy(activityLog.actorRef),

  // VS Code presence per user (most-recent heartbeat).
  db
    .select({ userId: vscodeConnections.userId, lastSeenAt: sql<Date>`max(${vscodeConnections.lastSeenAt})` })
    .from(vscodeConnections)
    .where(and(eq(vscodeConnections.tenantId, tenantId), isNotNull(vscodeConnections.userId)))
    .groupBy(vscodeConnections.userId),

  // Tasks completed per user in the window (tasks carry no tenant_id → scope via projects).
  db
    .select({ userId: tasks.assignedUserId, c: sql<number>`count(*)::int` })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(projects.tenantId, tenantId), isNotNull(tasks.assignedUserId), isNotNull(tasks.completedAt), gte(tasks.completedAt, since), notSystemTask))
    .groupBy(tasks.assignedUserId),
  ]);

  const activityBy = new Map(activityRows.map((r) => [r.userId, Number(r.c)]));
  const auditBy = new Map(auditRows.map((r) => [r.userId, Number(r.c)]));
  const vscodeBy = new Map(vscodeRows.map((r) => [r.userId, r.lastSeenAt ? new Date(r.lastSeenAt) : null]));
  const completedBy = new Map(completedRows.map((r) => [r.userId, Number(r.c)]));

  const out = members.map((m) => {
    const lastSeen = vscodeBy.get(m.userId) ?? null;
    const signals: EngagementSignals = {
      activityEvents: activityBy.get(m.userId) ?? 0,
      platformActions: auditBy.get(m.userId) ?? 0,
      vscodeActive: lastSeen != null && lastSeen.getTime() >= since.getTime(),
      completedTasks: completedBy.get(m.userId) ?? 0,
    };
    const scored = scoreEngagement(signals);
    return {
      userId: m.userId,
      displayName: m.displayName || m.email || m.userId,
      role: m.role,
      signals,
      lastVscodeSeenAt: lastSeen ? lastSeen.toISOString() : null,
      ...scored,
    } satisfies MemberEngagement;
  });

  // Most engaged first; stable name tiebreak.
  return out.sort((a, b) => b.score - a.score || a.displayName.localeCompare(b.displayName));
}

/** Cached read-through. Reuses the workforce-metrics version token (engagement
 *  shares the task/merge write paths that bump it); 5-min KV TTL backstop. */
export async function getTenantEngagement(env: Env, db: Db, tenantId: number, days: number): Promise<MemberEngagement[]> {
  const version = await readWorkforceMetricsVersion(env, tenantId);
  return getOrSetCached(env, `engagement:tenant:${tenantId}:v:${version}:days:${days}`, () => computeTenantEngagement(db, tenantId, days), { kvTtlSeconds: 300 });
}

/**
 * Snapshot the composite engagement score into member_metrics_period so it has
 * trend history (parity with the board scorecard's {@link ./workforceMetrics}
 * snapshot). Keyed per (member, period) like the scorecard; we write ONLY
 * engagement_score (+ name/computed_at) via upsert so a co-windowed board
 * snapshot's other columns aren't clobbered. memberRef = the user id.
 *
 * At most once per tenant, window and UTC day ({@link claimDailyMemberSnapshot}):
 * this runs from a read path, which must not write on every view.
 */
export async function persistTenantEngagement(
  db: Db, env: Env, tenantId: number, days: number, members: MemberEngagement[],
): Promise<void> {
  if (members.length === 0) return;
  if (!(await claimDailyMemberSnapshot(env, 'engagement', tenantId, days))) return;
  const { periodStart, periodEnd } = memberSnapshotPeriod(days);
  const computedAt = new Date();
  // ONE multi-row upsert per chunk instead of one statement per member — this runs
  // on the member-page request path (waitUntil), so it must not scale with roster
  // size. Chunked so a large roster stays under the bind-parameter limit (the same
  // shape `migrationStore.replaceStagedItems` uses); `excluded.*` carries each row's
  // own values into the conflict branch.
  const CHUNK = 200;
  for (let i = 0; i < members.length; i += CHUNK) {
    await db
      .insert(memberMetricsPeriod)
      .values(members.slice(i, i + CHUNK).map((m) => ({
        tenantId,
        memberKind: 'human' as const,
        memberRef: m.userId,
        memberName: m.displayName,
        periodStart,
        periodEnd,
        engagementScore: m.score,
        computedAt,
      })))
      .onConflictDoUpdate({
        target: [
          memberMetricsPeriod.tenantId,
          memberMetricsPeriod.memberKind,
          memberMetricsPeriod.memberRef,
          memberMetricsPeriod.periodStart,
          memberMetricsPeriod.periodEnd,
        ],
        set: {
          memberName: excluded(memberMetricsPeriod.memberName),
          engagementScore: excluded(memberMetricsPeriod.engagementScore),
          computedAt: excluded(memberMetricsPeriod.computedAt),
        },
      });
  }
}
