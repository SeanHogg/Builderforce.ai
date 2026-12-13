/**
 * The project a session became (link kind `app`) — the workspace project whose files and manifest the session's app is.
 * Tenant-gated on the project. Lives with the manifest port (`manifestSource.ts`), which resolves the manifest through it.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { SESSION_PROJECT_LINK_APP, creationSessionProjectLinks, projects } from '../../infrastructure/database/schema';

export async function appProjectIdOfSession(db: Db, tenantId: number, sessionId: string): Promise<number | null> {
  const [row] = await db
    .select({ projectId: projects.id })
    .from(creationSessionProjectLinks)
    .innerJoin(projects, eq(projects.id, creationSessionProjectLinks.projectId))
    .where(and(
      eq(creationSessionProjectLinks.sessionId, sessionId),
      eq(creationSessionProjectLinks.linkKind, SESSION_PROJECT_LINK_APP),
      eq(projects.tenantId, tenantId),
    ))
    .limit(1);
  return row?.projectId ?? null;
}
