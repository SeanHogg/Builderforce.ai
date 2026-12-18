/**
 * mergeGrantAuthority — WHO may give a merge grant and WHERE one may apply (PRD 48 §4.6): the
 * caller's identity, the dispatch's cloud / single-repo shape, and the granter's standing at
 * merge time.
 */
import { eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tasks } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { hasMinRole } from '../../domain/shared/types';
import { PR_MERGE_MIN_ROLE } from '../repos/prMergeAuthority';
import { listTaskRepoBindings } from '../repos/taskRepoSet';
import { resolveTenantMembership } from '../auth/tenantMembership';
import { wouldRunOnHost } from './runHostBinding';
import { taskRunWritePaths } from './cloudAgent/runWritePaths';

/** Who is asking — read off the request's authenticated identity. */
interface MergeGrantCaller {
  role: string | null | undefined;
  /** Set for a machine token (an agent host, a run principal). */
  machineActor?: unknown;
  /** Set when the call is made on an agent's behalf (a replayed tool call carries `agt`). */
  agentActorRef?: string | null;
  /** Set when the call is authenticated by an API key rather than a person's session. */
  apiKeyId?: unknown;
  /** Set for a device client (VS Code, CLI, …) — a grant comes from the web app only. */
  clientSurface?: string | null;
}

/**
 * Why this caller may NOT grant a merge, or null when it may. A person's own web session only,
 * with the in-product merge role — the same tier `POST /pull-requests/:id/merge` requires.
 */
export function mergeGrantRefusal(caller: MergeGrantCaller): string | null {
  if (caller.machineActor || caller.agentActorRef) {
    return 'A merge grant can only be given by a person. A run or an agent cannot grant itself (or another run) a merge into main.';
  }
  if (caller.apiKeyId != null || caller.clientSurface) {
    return 'A merge grant can only be given by a person from the web app\'s run control — not through an API key or another client.';
  }
  if (!hasMinRole(caller.role ?? null, PR_MERGE_MIN_ROLE)) {
    return `Granting a merge into main needs the role that may merge a pull request in-product (at least '${PR_MERGE_MIN_ROLE}').`;
  }
  return null;
}

type MergeGrantDispatchRefusal = { code: 'merge_grant_not_cloud' | 'merge_grant_multi_repo'; error: string };

/**
 * Why THIS dispatch may not carry a grant, or null. Asked before anything is dispatched:
 *   - the run must be a CLOUD run — decided by the dispatcher's own routing rule
 *     (`runHostBinding.wouldRunOnHost`: the pinned host, the task's host, the agent's runtime);
 *   - the ticket must span ONE repository — a spanning ticket opens several PRs, and a grant
 *     covers exactly the run's one PR.
 */
export async function mergeGrantDispatchRefusal(
  env: Env, db: Db,
  a: { tenantId: number; taskId: number; agentHostId?: number | null; payload?: string },
): Promise<MergeGrantDispatchRefusal | null> {
  const [task] = await db
    .select({ assignedAgentHostId: tasks.assignedAgentHostId, assignedAgentRef: tasks.assignedAgentRef, writePaths: tasks.writePaths })
    .from(tasks)
    .where(scopedToTenant(tasks, a.tenantId, eq(tasks.id, a.taskId)))
    .limit(1);
  if (!task) return null;
  // The same write-scope answer the dispatcher routes by, so the two cannot disagree.
  const writeScoped = taskRunWritePaths(a.payload, task.writePaths) !== null;
  if (await wouldRunOnHost(env, a.tenantId, { agentHostId: a.agentHostId ?? null, task, payload: a.payload, ...(writeScoped ? { writeScoped } : {}) })) {
    return {
      code: 'merge_grant_not_cloud',
      error: 'A merge grant applies to cloud runs only. This run would execute on an on-prem agent host; merge its pull request in-product instead.',
    };
  }
  const repos = await listTaskRepoBindings(db, a.tenantId, a.taskId);
  if (repos.length > 1) {
    return {
      code: 'merge_grant_multi_repo',
      error: 'A merge grant covers one pull request. This ticket spans several repositories; merge each pull request in-product instead.',
    };
  }
  return null;
}

/**
 * Is the person who granted it STILL authorized to? A current active member of the tenant with
 * the in-product merge role. A deleted user (null `grantedBy`) is not.
 */
export async function granterStillAuthorized(env: Env, db: Db, tenantId: number, userId: string | null): Promise<boolean> {
  if (!userId) return false;
  const membership = await resolveTenantMembership(env, () => db, tenantId, userId);
  return !!membership && (membership.isSuperadmin || hasMinRole(membership.role, PR_MERGE_MIN_ROLE));
}
