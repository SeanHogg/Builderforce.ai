/**
 * World replay — what people did in the project's connected repositories and trackers: commits, pull requests, issues. The
 * kind, the repository and the short id only: a commit's `title` is its message and is not read.
 *
 * Access: managers, as the contributor activity this comes from is (`contributorRoutes.ts`).
 */
import { asc, eq } from 'drizzle-orm';
import { activityEvents, contributors } from '../../../infrastructure/database/schema';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { inWindow, instantSql } from '../replayKeyset';
import type { ReplayActor, ReplayLane } from '../replayModel';

/** Enough of a commit's id to find it. */
const SHORT_ID = 12;

/** A contributor is the person or host they were matched to, else themselves by the name the provider gave. */
const contributorActor = (row: { contributorId: number; name: string; userId: string | null; agentHostId: number | null }): ReplayActor =>
  row.userId ? { kind: 'person', ref: row.userId, name: row.name }
    : row.agentHostId !== null ? { kind: 'host', ref: String(row.agentHostId), name: row.name }
      : { kind: 'contributor', ref: String(row.contributorId), name: row.name };

export const commits: ReplayLane = {
  source: 'commits', idType: 'integer',
  open: (access) => access.projectId !== null && access.isManager,
  async read({ db, access }, window) {
    const rows = await db
      .select({
        id: activityEvents.id, at: instantSql(activityEvents.occurredAt), eventType: activityEvents.eventType,
        externalId: activityEvents.externalId, repository: activityEvents.repositoryFullName,
        contributorId: contributors.id, name: contributors.displayName, userId: contributors.userId, agentHostId: contributors.agentHostId,
      })
      .from(activityEvents)
      .innerJoin(contributors, eq(contributors.id, activityEvents.contributorId))
      .where(scopedToTenant(
        activityEvents, access.tenantId,
        eq(contributors.tenantId, access.tenantId), eq(activityEvents.projectId, access.projectId ?? -1),
        inWindow(activityEvents.occurredAt, activityEvents.id, 'integer', window),
      ))
      .orderBy(asc(activityEvents.occurredAt), asc(activityEvents.id))
      .limit(window.limit);
    return {
      records: rows.map((row) => {
        const label = [row.repository, row.externalId?.slice(0, SHORT_ID)].filter(Boolean).join(' ');
        return {
          at: row.at, id: String(row.id), actor: contributorActor(row),
          bodies: (agentId) => [{ type: 'agent.tool', agentId, tool: row.eventType, phase: 'end', ...(label ? { label } : {}) }],
        };
      }),
    };
  },
};
