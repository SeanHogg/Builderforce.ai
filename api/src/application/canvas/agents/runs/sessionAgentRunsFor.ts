/** The session-agent run use cases with their real dependencies, bound once per request. */
import type { Db } from '../../../../infrastructure/database/connection';
import type { Env } from '../../../../env';
import { createSessionAgentRunStore } from '../../../../infrastructure/repositories/SessionAgentRunRepository';
import { SESSION_OBJECT_KIND } from '../../../creation/sessionMembers';
import { findObject } from '../../../kernel/ObjectRegistry';
import { sessionManifestSourceFor } from '../../../workspace/manifestSource';
import { appProjectIdOfSession } from '../../../workspace/sessionAppProject';
import { sessionWorkforceOrgOf } from '../../sessionWorkforceOrg';
import { findSessionAgents } from '../sessionAgentAssignments';
import { reviewerFor } from './reviewSessionAgentRun';
import { SessionAgentRuns, type SessionRef } from './sessionAgentRuns';

export function sessionAgentRunsFor(db: Db, env: Env): SessionAgentRuns {
  return new SessionAgentRuns({
    store: createSessionAgentRunStore(db),
    assignment: async ({ tenantId, sessionId }, agentRef) => {
      const rows = await findSessionAgents(db, env, tenantId, sessionId, [agentRef]);
      return rows.length === 1 ? rows[0]! : null;
    },
    org: ({ tenantId, sessionId }) => sessionWorkforceOrgOf(env, sessionManifestSourceFor(db, env), tenantId, sessionId),
    projectId: ({ tenantId, sessionId }) => appProjectIdOfSession(db, tenantId, sessionId),
    reviewer: ({ tenantId }, userId, projectId) => reviewerFor(env, { tenantId, userId, projectId }),
    now: () => new Date(),
  });
}

/** The session as its runs address it, or null when it has no registry object (which no session a member can open lacks). */
export async function sessionRefOf(db: Db, session: { id: string; tenantId: number }): Promise<SessionRef | null> {
  const object = await findObject(db, session.tenantId, SESSION_OBJECT_KIND, session.id);
  return object ? { tenantId: session.tenantId, sessionId: session.id, objectId: object.id } : null;
}
