/**
 * The {@link ContainerWorkforceHost} adapter (WC-G019): reach the workforce a session's headless container is running.
 *
 *   project → its app session (`creation_session_project_links`, link kind `app`, tenant-gated on the SESSION) →
 *   that session's `SessionContainerDO` (`session-schedule:<sessionId>`) → `POST /workforce/call` → the container's
 *   `createWorkforceRuntime().call`.
 *
 * A call NEVER starts a container: `SessionContainerDO` answers 409 `{ attached: false }` while no run is live, which
 * is read here as "not attached" (the caller's own `workforceNotAttached()`), so a status question costs no minutes.
 * Any other failure throws with why — the caller reports it, it is never read as "nothing attached".
 */
import { and, eq } from 'drizzle-orm';
import type { RuntimeToolId } from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import type { Db } from '../database/connection';
import { SESSION_PROJECT_LINK_APP, creationSessionProjectLinks, creationSessions } from '../database/schema';
import type { ContainerWorkforceAnswer, ContainerWorkforceArgs, ContainerWorkforceHost } from '../../application/runtime/containerWorkforce';
import { SESSION_CONTAINER_PREFIX } from './sessionContainerNames';

/** The container route a workforce tool call is POSTed to (`api/session-container/server.mjs`). */
export const WORKFORCE_CALL_PATH = '/workforce/call';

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

/** What a reply must look like to be read as the runtime's `WorkforceToolResult`. */
function isAnswer(value: unknown): value is ContainerWorkforceAnswer {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as { ok?: unknown; result?: unknown; refusal?: unknown };
  if (v.ok === true) return typeof v.result === 'object' && v.result !== null;
  return v.ok === false && typeof v.refusal === 'object' && v.refusal !== null;
}

export function sessionContainerWorkforceHost(env: Env, db: Db, tenantId: number): ContainerWorkforceHost {
  return {
    async call(projectId: number, tool: RuntimeToolId, args: ContainerWorkforceArgs): Promise<ContainerWorkforceAnswer | null> {
      const ns = env.SESSION_CONTAINER;
      if (!ns) return null;
      const sessionId = await appSessionIdOfProject(db, tenantId, projectId);
      if (!sessionId) return null;
      const stub = ns.get(ns.idFromName(`${SESSION_CONTAINER_PREFIX}${sessionId}`));
      const res = await stub.fetch(`https://session-container${WORKFORCE_CALL_PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, args }),
      });
      if (res.status === 409) return null;
      const reply: unknown = await res.json().catch((error: unknown) => {
        throw new Error(`reply was not JSON (${res.status}): ${error instanceof Error ? error.message : String(error)}`);
      });
      if (!res.ok || !isAnswer(reply)) {
        const detail = typeof (reply as { detail?: unknown } | null)?.detail === 'string' ? (reply as { detail: string }).detail : `status ${res.status}`;
        throw new Error(detail);
      }
      return reply;
    },
  };
}
