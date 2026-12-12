/**
 * The {@link SessionRunHost} adapter: run a scheduled session in its headless web container.
 *
 *   1. mint a run-scoped browser session for the schedule's owner (`scheduledRunSession.ts`);
 *   2. `POST /run` to the session's container (`SessionContainerDO`, `api/session-container`) —
 *      the container loads the board with that session, runs Play and answers when the run
 *      reports done or its ceiling passes, then exits (so the container stops and its minutes
 *      are recorded by `ManagedContainerDO`);
 *   3. revoke the browser session, whatever happened.
 *
 * Without the `SESSION_CONTAINER` binding (local dev, any non-Containers deploy) the run fails
 * with a reason instead of throwing — the alarm still records it and stays armed.
 */
import type { Env } from '../../env';
import { buildDatabase } from '../database/connection';
import type { SessionRunHost, SessionRunOutcome, SessionRunRequest } from '../../application/schedule/scheduledSessionRun';
import { issueScheduledRunSession, revokeScheduledRunSession } from '../../application/schedule/scheduledRunSession';
import { SESSION_CONTAINER_PREFIX } from './SessionContainerDO';

/** The body the container's `/run` reads (`api/session-container/server.mjs`). */
export interface SessionContainerRunBody {
  runId: string;
  /** The board to load: `<app>/create/<sessionId>?play=scheduled&run=<runId>`. */
  sessionUrl: string;
  maxRunMs: number;
  /** The run-scoped session the container writes into the app's own storage, for that origin only. */
  session: { webToken: string; tenantToken: string; user: { id: string; email: string }; tenant: { id: number; name: string }; appBaseUrl: string; ttlSeconds: number };
}

/** The query the board reads to know it was opened by a scheduled run (`frontend/src/lib/workspace/scheduledPlay.ts` reads it). */
export function scheduledRunUrl(appBaseUrl: string, sessionId: string, runId: string): string {
  return `${appBaseUrl}/create/${encodeURIComponent(sessionId)}?play=scheduled&run=${encodeURIComponent(runId)}`;
}

export function sessionContainerRunHost(env: Env): SessionRunHost {
  return {
    async run(request: SessionRunRequest): Promise<SessionRunOutcome> {
      const ns = env.SESSION_CONTAINER;
      if (!ns) return { status: 'failed', detail: 'scheduled runs are not configured on this deployment' };
      const db = buildDatabase(env);
      const ttlSeconds = Math.ceil(request.maxRunMs / 1000) + 300;
      const issued = await issueScheduledRunSession(db, env, {
        tenantId: request.tenantId, userId: request.ownerUserId, runId: request.runId, sessionId: request.sessionId, ttlSeconds,
      });
      try {
        const { authSessionId: _authSessionId, ...session } = issued;
        const body: SessionContainerRunBody = {
          runId: request.runId,
          sessionUrl: scheduledRunUrl(issued.appBaseUrl, request.sessionId, request.runId),
          maxRunMs: request.maxRunMs,
          session,
        };
        const stub = ns.get(ns.idFromName(`${SESSION_CONTAINER_PREFIX}${request.sessionId}`));
        const res = await stub.fetch('https://session-container/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        // An unreadable reply is a failed run whose record carries why.
        const answer = (await res.json().catch((error: unknown) => ({
          detail: `session container reply was not JSON (${res.status}): ${error instanceof Error ? error.message : String(error)}`,
        }))) as { status?: string; detail?: string } | null;
        if (!res.ok || answer?.status !== 'succeeded') {
          return { status: 'failed', detail: answer?.detail ?? `session container answered ${res.status}` };
        }
        return { status: 'succeeded', ...(answer.detail ? { detail: answer.detail } : {}) };
      } finally {
        await revokeScheduledRunSession(db, env, issued);
      }
    },
  };
}
