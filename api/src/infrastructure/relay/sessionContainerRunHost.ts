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
import type { GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import { resolveApiOrigin, type Env } from '../../env';
import { and, eq, inArray } from 'drizzle-orm';
import { declaredAgentIdsOfManifest } from '@builderforce/agent-workforce/declared';
import { resolveDueObjects, unsupportedLine, type DueAgent } from '@builderforce/agent-workforce/due-objects';
import { buildDatabase, type Db } from '../database/connection';
import { creationSessionObjects } from '../database/schema';
import { cachedSessionManifest, sessionManifestSourceFor } from '../../application/workspace/manifestSource';
import type { SessionRunHost, SessionRunOutcome, SessionRunRequest } from '../../application/schedule/scheduledSessionRun';
import { issueScheduledRunSession, revokeScheduledRunSession, type ScheduledRunBrowserSession } from '../../application/schedule/scheduledRunSession';
import { SESSION_CONTAINER_PREFIX } from './sessionContainerNames';
import { loadWorkforceRunSpec, type WorkforceRunSpec } from './sessionContainerWorkforceSpec';

/** The body the container's `/run` reads (`api/session-container/server.mjs`). */
export interface SessionContainerRunBody {
  runId: string;
  /** The board to load: `<app>/create/<sessionId>?play=scheduled&run=<runId>`. */
  sessionUrl: string;
  maxRunMs: number;
  /** The run-scoped session the container writes into the app's own storage, for that origin only. */
  session: { webToken: string; tenantToken: string; user: { id: string; email: string }; tenant: { id: number; name: string }; appBaseUrl: string; ttlSeconds: number };
  /**
   * Present when the session's app declares agents (WC-G019): the container then boots the runtime's OWN launcher page
   * over these files and runs the workforce itself, with the API only as model relay (`apiBaseUrl`, the metered
   * gateway) — it never loads `sessionUrl`. Absent: the board-driven Play of `sessionUrl`.
   */
  workforce?: WorkforceRunSpec & { apiBaseUrl: string; /** The board the workforce speaks in (its chat: `POST /api/creation-sessions/:id/timeline`). */ sessionId: string } & ScheduledRunScope;
  /**
   * The same scope for the board-driven path (no `workforce`): which wake this is. The board also reads it from
   * `sessionUrl` (`objects=`, `session=0`), so a page that only has the URL sees the scope too.
   */
  scope?: ScheduledRunScope;
}

/**
 * What a scheduled wake asks of the run beyond "play the session" (WC-G020 / WC-G023). Each field is present only when set.
 *  - `approvedGrants`: the grant set the schedule's owner pre-approved (`GrantApproval`: `{ fingerprint, grants, approvedBy,
 *    approvedAt }`). The runner accepts the workforce's grant review with `reviewUnattended(gate, approvedGrants)` — exactly
 *    that set, nothing wider — and fails with "needs re-approval" otherwise.
 *  - `dueObjectIds`: canvas objects whose own schedule is due at this wake; `sessionDue: false` means ONLY these (the run is
 *    scoped to them), true/absent means the session-level run (and these objects are folded into it).
 */
export interface ScheduledRunScope {
  approvedGrants?: GrantApproval | null;
  dueObjectIds?: string[];
  sessionDue?: boolean;
  /**
   * Workforce body only: the due objects that are agent cards, resolved to the manifest agent the runner must direct
   * (agent-workforce `resolveDueObjects`). When `sessionDue` is false the plugin does NOT autostart the team: it assigns
   * exactly these (`runtime.workforce_assign { agentId, task: brief }`).
   */
  dueAgents?: DueAgent[];
  /** Workforce body only: due objects the container cannot run, by name and why — the run reports them as unsupported. */
  unsupportedObjects?: string[];
}

/** The scope of a request: only what the wake actually carries, so a plain session-level run's body is unchanged. */
export function runScopeOf(request: SessionRunRequest): ScheduledRunScope {
  return {
    ...(request.approvedGrants ? { approvedGrants: request.approvedGrants } : {}),
    ...(request.dueObjectIds && request.dueObjectIds.length > 0 ? { dueObjectIds: request.dueObjectIds } : {}),
    ...(request.sessionDue === false ? { sessionDue: false } : {}),
  };
}

/** The `/run` body for one run: the board URL always, the workforce spec when the app has agents. */
export function sessionContainerRunBody(
  request: SessionRunRequest,
  issued: Omit<ScheduledRunBrowserSession, 'authSessionId'>,
  workforce: (WorkforceRunSpec & { apiBaseUrl: string } & Pick<ScheduledRunScope, 'dueAgents' | 'unsupportedObjects'>) | null,
): SessionContainerRunBody {
  const scope = runScopeOf(request);
  return {
    runId: request.runId,
    sessionUrl: scheduledRunUrl(issued.appBaseUrl, request.sessionId, request.runId, scope),
    maxRunMs: request.maxRunMs,
    session: issued,
    ...(workforce ? { workforce: { ...workforce, sessionId: request.sessionId, ...scope } } : {}),
    ...(!workforce && Object.keys(scope).length > 0 ? { scope } : {}),
  };
}

/**
 * The query the board reads to know it was opened by a scheduled run (`frontend/src/lib/workspace/scheduledPlay.ts` reads
 * it): `objects=<id,id>` the due objects, `session=0` when the wake is for those objects only.
 */
export function scheduledRunUrl(appBaseUrl: string, sessionId: string, runId: string, scope: ScheduledRunScope = {}): string {
  const base = `${appBaseUrl}/create/${encodeURIComponent(sessionId)}?play=scheduled&run=${encodeURIComponent(runId)}`;
  const objects = scope.dueObjectIds && scope.dueObjectIds.length > 0 ? `&objects=${scope.dueObjectIds.map(encodeURIComponent).join(',')}` : '';
  return `${base}${objects}${scope.sessionDue === false ? '&session=0' : ''}`;
}

/**
 * The due objects as the manifest agents to direct, read from the board (the container has no board of its own) against the
 * session's cached, parsed manifest — the same reading the declared grants and the agent-tool org use.
 */
async function resolveDueAgentsFor(db: Db, env: Env, tenantId: number, sessionId: string, objectIds: readonly string[]): Promise<Pick<ScheduledRunScope, 'dueAgents' | 'unsupportedObjects'>> {
  const rows = await db
    .select({ id: creationSessionObjects.id, kind: creationSessionObjects.kind, content: creationSessionObjects.content })
    .from(creationSessionObjects)
    .where(and(eq(creationSessionObjects.sessionId, sessionId), inArray(creationSessionObjects.id, [...objectIds])));
  const session = await cachedSessionManifest(env, sessionManifestSourceFor(db, env), tenantId, sessionId);
  const { agents, unsupported } = resolveDueObjects(rows, declaredAgentIdsOfManifest(session?.manifest));
  const gone = objectIds.filter((id) => !rows.some((row) => row.id === id)).map((id) => `${id}: the object is no longer on the board`);
  return { dueAgents: agents, unsupportedObjects: [...gone, ...unsupported.map((entry) => unsupportedLine(entry, 'the container'))] };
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
        const spec = await loadWorkforceRunSpec(db, env, request.tenantId, request.sessionId);
        const due = spec && request.dueObjectIds?.length ? await resolveDueAgentsFor(db, env, request.tenantId, request.sessionId, request.dueObjectIds) : null;
        const body = sessionContainerRunBody(request, session, spec ? { ...spec, apiBaseUrl: resolveApiOrigin(env), ...(due ?? {}) } : null);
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
