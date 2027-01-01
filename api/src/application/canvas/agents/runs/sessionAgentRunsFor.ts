/** The session-agent run use cases with their real dependencies, bound once per request. */
import type { Db } from '../../../../infrastructure/database/connection';
import type { Env } from '../../../../env';
import { createSessionAgentRunStore } from '../../../../infrastructure/repositories/SessionAgentRunRepository';
import { canvasEditsWaitingByRun } from '../../../approval/canvasEditRequests';
import { SESSION_OBJECT_KIND } from '../../../creation/sessionMembers';
import { findObject } from '../../../kernel/ObjectRegistry';
import { sessionManifestSourceFor } from '../../../workspace/manifestSource';
import { appProjectIdOfSession } from '../../../workspace/sessionAppProject';
import { sessionWorkforceOrgOf } from '../../sessionWorkforceOrg';
import { agentRefsOfTenant } from '../seatedAgents';
import { findSessionAgents } from '../sessionAgentAssignments';
import { reviewerFor } from './reviewSessionAgentRun';
import { assertScheduledStart, type RunStarter } from './scheduledStart';
import { SessionAgentRuns, type SessionRef } from './sessionAgentRuns';

export function sessionAgentRunsFor(db: Db, env: Env, starter: RunStarter): SessionAgentRuns {
  return new SessionAgentRuns({
    store: createSessionAgentRunStore(db),
    // Read by a start only. Checked on the very row that start will use.
    assignment: async (ref, agentRef) => {
      const rows = await findSessionAgents(db, env, ref, [agentRef]);
      if (rows.length !== 1) return null;
      await assertScheduledStart(db, env, ref, rows[0]!, starter);
      return rows[0]!;
    },
    org: ({ tenantId, sessionId }) => sessionWorkforceOrgOf(env, sessionManifestSourceFor(db, env), tenantId, sessionId),
    projectId: ({ tenantId, sessionId }) => appProjectIdOfSession(db, tenantId, sessionId),
    reviewer: ({ tenantId }, userId, projectId) => reviewerFor(env, { tenantId, userId, projectId }),
    changesWaiting: ({ tenantId, sessionId }, now) => canvasEditsWaitingByRun(db, tenantId, sessionId, now),
    agentRefs: ({ tenantId }) => agentRefsOfTenant(db, env, tenantId),
    now: () => new Date(),
  });
}

/** The session as its runs address it, or null when it has no registry object (which no session a member can open lacks). */
export async function sessionRefOf(db: Db, session: { id: string; tenantId: number }): Promise<SessionRef | null> {
  const object = await findObject(db, session.tenantId, SESSION_OBJECT_KIND, session.id);
  return object ? { tenantId: session.tenantId, sessionId: session.id, objectId: object.id } : null;
}
