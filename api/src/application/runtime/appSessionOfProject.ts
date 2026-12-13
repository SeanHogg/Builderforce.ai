/**
 * The app session of a project (`creation_session_project_links`, link kind `app`): the session whose container runs the
 * project's workforce. Resolved here so the Durable Object adapter (`infrastructure/relay/sessionContainerWorkforceHost`)
 * only routes a call to the container it names.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { SESSION_PROJECT_LINK_APP, creationSessionProjectLinks, creationSessions } from '../../infrastructure/database/schema';

/** The app session of a project in this tenant, or null. The tenant gate is on the SESSION (the link has none). */
export async function appSessionIdOfProject(db: Db, tenantId: number, projectId: number): Promise<string | null> {
  const [row] = await db
    .select({ sessionId: creationSessions.id })
    .from(creationSessionProjectLinks)
    .innerJoin(creationSessions, eq(creationSessions.id, creationSessionProjectLinks.sessionId))
    .where(and(
      eq(creationSessionProjectLinks.projectId, projectId),
      eq(creationSessionProjectLinks.linkKind, SESSION_PROJECT_LINK_APP),
      eq(creationSessions.tenantId, tenantId),
    ))
    .limit(1);
  return row?.sessionId ?? null;
}
