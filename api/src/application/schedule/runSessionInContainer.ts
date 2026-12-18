/**
 * The use case behind {@link SessionRunHost}: run a scheduled session in its headless web container.
 *
 *   1. mint a run-scoped browser session for the schedule's owner (`scheduledRunSession.ts`);
 *   2. send the container (`SessionContainerDO`, `api/session-container`) the `/run` body (`scheduledRunBody.ts`) — it
 *      loads the board with that session, runs Play and answers when the run reports done or its ceiling passes, then
 *      exits (so the container stops and its minutes are recorded by `ManagedContainerDO`);
 *   3. revoke the browser session, whatever happened.
 *
 * The container itself is a port (`postRun`): the Durable Object adapter (`infrastructure/relay/
 * sessionContainerRunHost.ts`) only addresses the session's container and POSTs.
 */
import { resolveApiOrigin, type Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { resolveDueAgentsFor, sessionContainerRunBody, type SessionContainerRunBody } from './scheduledRunBody';
import { issueScheduledRunSession, revokeScheduledRunSession } from './scheduledRunSession';
import type { SessionRunOutcome, SessionRunRequest } from './scheduledSessionRun';
import { loadWorkforceRunSpec } from './workforceRunSpec';
import { errorMessageOf } from '../../domain/shared/errors';

/** Deliver one `/run` body to the session's container and return its reply. */
export type PostContainerRun = (sessionId: string, body: SessionContainerRunBody) => Promise<Response>;

/** What a container's `/run` reply means: only a `succeeded` answer on an ok response is a success. */
export async function outcomeOfContainerReply(res: Response): Promise<SessionRunOutcome> {
  // An unreadable reply is a failed run whose record carries why.
  const answer = (await res.json().catch((error: unknown) => ({
    detail: `session container reply was not JSON (${res.status}): ${errorMessageOf(error)}`,
  }))) as { status?: string; detail?: string } | null;
  if (!res.ok || answer?.status !== 'succeeded') return { status: 'failed', detail: answer?.detail ?? `session container answered ${res.status}` };
  return { status: 'succeeded', ...(answer.detail ? { detail: answer.detail } : {}) };
}

export async function runSessionInContainer(env: Env, db: Db, postRun: PostContainerRun, request: SessionRunRequest): Promise<SessionRunOutcome> {
  const ttlSeconds = Math.ceil(request.maxRunMs / 1000) + 300;
  const issued = await issueScheduledRunSession(db, env, {
    tenantId: request.tenantId, userId: request.ownerUserId, runId: request.runId, sessionId: request.sessionId, ttlSeconds,
  });
  try {
    const { authSessionId: _authSessionId, ...session } = issued;
    const spec = await loadWorkforceRunSpec(db, env, request.tenantId, request.sessionId);
    const due = spec && request.dueObjectIds?.length ? await resolveDueAgentsFor(db, env, request.tenantId, request.sessionId, request.dueObjectIds) : null;
    const body = sessionContainerRunBody(request, session, spec ? { ...spec, apiBaseUrl: resolveApiOrigin(env), ...(due ?? {}) } : null);
    return await outcomeOfContainerReply(await postRun(request.sessionId, body));
  } finally {
    await revokeScheduledRunSession(db, env, issued);
  }
}
