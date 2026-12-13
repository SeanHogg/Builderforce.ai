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
import type { RuntimeToolId } from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import type { Db } from '../database/connection';
import { containerWorkforceReply, type ContainerWorkforceAnswer, type ContainerWorkforceArgs, type ContainerWorkforceHost } from '../../application/runtime/containerWorkforce';
import { appSessionIdOfProject } from '../../application/runtime/appSessionOfProject';
import { SESSION_CONTAINER_PREFIX } from './sessionContainerNames';

/** The container route a workforce tool call is POSTed to (`api/session-container/server.mjs`). */
export const WORKFORCE_CALL_PATH = '/workforce/call';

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
      return containerWorkforceReply(res);
    },
  };
}
