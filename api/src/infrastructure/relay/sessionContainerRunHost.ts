/**
 * The {@link SessionRunHost} adapter: address the session's container (`SessionContainerDO`, `api/session-container`)
 * and `POST /run` to it. The run itself — the browser session, the body, the outcome — is the application's
 * (`application/schedule/runSessionInContainer.ts`).
 *
 * Without the `SESSION_CONTAINER` binding (local dev, any non-Containers deploy) the run fails with a reason instead
 * of throwing — the alarm still records it and stays armed.
 */
import type { Env } from '../../env';
import { buildDatabase } from '../database/connection';
import { runSessionInContainer } from '../../application/schedule/runSessionInContainer';
import type { SessionRunHost, SessionRunRequest } from '../../application/schedule/scheduledSessionRun';
import { SESSION_CONTAINER_PREFIX } from './sessionContainerNames';

export function sessionContainerRunHost(env: Env): SessionRunHost {
  return {
    async run(request: SessionRunRequest) {
      const ns = env.SESSION_CONTAINER;
      if (!ns) return { status: 'failed', detail: 'scheduled runs are not configured on this deployment' };
      return runSessionInContainer(env, buildDatabase(env), (sessionId, body) => ns.get(ns.idFromName(`${SESSION_CONTAINER_PREFIX}${sessionId}`)).fetch('https://session-container/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }), request);
    },
  };
}
