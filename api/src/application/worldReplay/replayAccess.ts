/**
 * World replay — what one person may see of a project's or a board's past, asked of the gates those records already have.
 *
 * Resolved on EVERY request, outside the page cache: a member who was removed stops reading the past at once, and the
 * answer is part of the cache key, so a page built for one access is never served to another. Null is "no such target" and
 * "not yours" alike, so an id cannot be probed.
 */
import { desc, eq, ne } from 'drizzle-orm';
import type { Env } from '../../env';
import type { DbHandle } from '../shared/dbHandle';
import { creationSessionProjectLinks, creationSessions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { PERMISSIONS, type Permission } from '../../domain/permissions/permissionRegistry';
import { TenantRole, hasMinRole } from '../../domain/shared/types';
import { isUuid } from '../../domain/shared/uuid';
import { SESSION_ROLE_RANK, requireSessionRole } from '../creation/sessionAccess';
import { boardsOfMember } from '../creation/sessionMemberSql';
import { canAccessProjectMeetings } from '../meetings/meetingAccess';
import { projectInTenantCached } from '../project/projectOwnership';
import { memberHasPermission } from '../rbac/effectivePermissions';
import { SecurityTicketAccessService } from '../security/SecurityTicketAccessService';
import { ticketViewerFor } from '../security/resolveTicketViewer';
import { appProjectIdOfSession } from '../workspace/sessionAppProject';
import type { ReplayAccess, ReplayTarget, ReplayViewer } from './replayModel';

/** How many of a project's boards one replay reads, the most recently used first. */
export const REPLAY_SESSION_LIMIT = 200;

export async function resolveReplayAccess(env: Env, db: DbHandle, viewer: ReplayViewer, target: ReplayTarget): Promise<ReplayAccess | null> {
  const { tenantId, userId, role } = viewer;
  // The route's auth supplies all three; a caller without one of them reads nothing.
  if (!tenantId || !userId || !role) return null;
  const may = (permission: Permission) => memberHasPermission(db, tenantId, userId, role, permission, env);

  if (target.kind === 'project') {
    const [inTenant, canReadProject] = await Promise.all([projectInTenantCached(env, db, tenantId, target.projectId), may(PERMISSIONS.PROJECT_READ)]);
    if (!inTenant || !canReadProject) return null;
    const boards = await boardsOfProject(db, tenantId, userId, target.projectId);
    return projectAccess(env, db, { viewer, projectId: target.projectId, boards, may });
  }

  if (!isUuid(target.sessionId)) return null;
  const board = await requireSessionRole(db, target.sessionId, tenantId, userId, 'viewer', env);
  if (!board || board.session.status === 'deleted') return null;
  const boards = { sessionIds: [board.session.id], sessionsPartial: false };
  // A superadmin may open a board of another workspace they were added to. That grants the board, never that workspace's project.
  const projectId = board.session.tenantId === tenantId && await may(PERMISSIONS.PROJECT_READ)
    ? await appProjectIdOfSession(db, tenantId, board.session.id)
    : null;
  if (projectId !== null) return projectAccess(env, db, { viewer, projectId, boards, may });
  return {
    tenantId: board.session.tenantId, viewer, projectId: null, ...boards,
    canReadTasks: false, canReadSecurityTickets: false, isManager: false, allMeetings: false,
  };
}

/** The access to a project the viewer may read: what of its tickets, commits and meetings is open to them. */
async function projectAccess(env: Env, db: DbHandle, { viewer, projectId, boards, may }: {
  viewer: ReplayViewer;
  projectId: number;
  boards: Pick<ReplayAccess, 'sessionIds' | 'sessionsPartial'>;
  may: (permission: Permission) => Promise<boolean>;
}): Promise<ReplayAccess> {
  const { tenantId, userId, role } = viewer;
  const [canReadTasks, ticketViewer, ticketConfig, allMeetings] = await Promise.all([
    may(PERMISSIONS.TASK_READ),
    ticketViewerFor(env, db, userId, role),
    new SecurityTicketAccessService(db, env).getConfig(tenantId),
    canAccessProjectMeetings(db, viewer, projectId),
  ]);
  return {
    tenantId, viewer, projectId, ...boards, canReadTasks, allMeetings,
    canReadSecurityTickets: SecurityTicketAccessService.canView(ticketViewer, ticketConfig),
    isManager: hasMinRole(role as TenantRole, TenantRole.MANAGER),
  };
}

/** The project's boards this person is a member of, with a role the board gate knows. */
async function boardsOfProject(db: DbHandle, tenantId: number, userId: string, projectId: number): Promise<Pick<ReplayAccess, 'sessionIds' | 'sessionsPartial'>> {
  const rows = await db
    .select({ id: creationSessions.id })
    .from(creationSessionProjectLinks)
    .innerJoin(creationSessions, eq(creationSessions.id, creationSessionProjectLinks.sessionId))
    .where(scopedToTenant(
      creationSessions, tenantId,
      eq(creationSessionProjectLinks.projectId, projectId),
      ne(creationSessions.status, 'deleted'),
      boardsOfMember(userId, { roles: Object.keys(SESSION_ROLE_RANK) }).isMember,
    ))
    .orderBy(desc(creationSessions.lastActivityAt), creationSessions.id)
    .limit(REPLAY_SESSION_LIMIT + 1);
  // A board may be linked both as a reference and as the project's app.
  const ids = [...new Set(rows.map((row) => row.id))];
  return { sessionIds: ids.slice(0, REPLAY_SESSION_LIMIT), sessionsPartial: rows.length > REPLAY_SESSION_LIMIT };
}
