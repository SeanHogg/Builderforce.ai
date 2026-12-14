/**
 * What a scheduled wake asks of its headless container run, and the `/run` body that carries it (WC-G019 / WC-G020 /
 * WC-G023). These are the run's rules — which scope the wake has, which due objects are manifest agents, which URL the
 * board is opened with — so they live here, not in the Durable Object adapter (`infrastructure/relay/
 * sessionContainerRunHost.ts`), which only mints the browser session and POSTs the body this builds.
 */
import type { GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import { and, eq, inArray } from 'drizzle-orm';
import { declaredAgentIdsOfManifest } from '@builderforce/agent-workforce/declared';
import { resolveDueObjects, unsupportedLine, type DueAgent } from '@builderforce/agent-workforce/due-objects';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionObjects } from '../../infrastructure/database/schema';
import { cachedSessionManifest, sessionManifestSourceFor } from '../workspace/manifestSource';
import type { SessionRunRequest } from './scheduledSessionRun';
import type { ScheduledRunBrowserSession } from './scheduledRunSession';
import type { WorkforceRunSpec } from './workforceRunSpec';

/** The body the container's `/run` reads (`api/session-container/server.mjs`). */
export interface SessionContainerRunBody {
  runId: string;
  /** The board to load: `<app>/create/<sessionId>?surface=app&play=scheduled&run=<runId>`. */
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
  const base = `${appBaseUrl}/create/${encodeURIComponent(sessionId)}?surface=app&play=scheduled&run=${encodeURIComponent(runId)}`;
  const objects = scope.dueObjectIds && scope.dueObjectIds.length > 0 ? `&objects=${scope.dueObjectIds.map(encodeURIComponent).join(',')}` : '';
  return `${base}${objects}${scope.sessionDue === false ? '&session=0' : ''}`;
}

/**
 * The due objects as the manifest agents to direct, read from the board (the container has no board of its own) against the
 * session's cached, parsed manifest — the same reading the declared grants and the agent-tool org use.
 */
export async function resolveDueAgentsFor(db: Db, env: Env, tenantId: number, sessionId: string, objectIds: readonly string[]): Promise<Pick<ScheduledRunScope, 'dueAgents' | 'unsupportedObjects'>> {
  const rows = await db
    .select({ id: creationSessionObjects.id, kind: creationSessionObjects.kind, content: creationSessionObjects.content })
    .from(creationSessionObjects)
    .where(and(eq(creationSessionObjects.sessionId, sessionId), inArray(creationSessionObjects.id, [...objectIds])));
  const session = await cachedSessionManifest(env, sessionManifestSourceFor(db, env), tenantId, sessionId);
  const { agents, unsupported } = resolveDueObjects(rows, declaredAgentIdsOfManifest(session?.manifest));
  const gone = objectIds.filter((id) => !rows.some((row) => row.id === id)).map((id) => `${id}: the object is no longer on the board`);
  return { dueAgents: agents, unsupportedObjects: [...gone, ...unsupported.map((entry) => unsupportedLine(entry, 'the container'))] };
}
