/**
 * LIVE PREVIEW IS FOR PUBLISHED PROJECTS.
 *
 * Container preview ingress is not a deployment-wide switch: an execution may be
 * previewed only when its task belongs to a project that is published (`sitePublished`)
 * by the execution's own tenant. The operator QA allow-lists (`PREVIEW_INGRESS_EXECUTIONS`
 * / `PREVIEW_INGRESS_TASKS`) remain an override, decided in `previewIngress.previewAccess`.
 *
 * Both reads here run on every proxied preview request, so both are cached:
 *   • execution → task/project/tenant (`executionTaskRef`): an execution never changes
 *     task or tenant; a task can move project, so the entry still ages out.
 *   • project → published (`projectPublished`): short TTL, dropped by every site writer.
 */
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached, type CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { executionTaskRef, type ExecutionRefScope, type ExecutionTaskRef } from './sandbox/executionRolloutTask';
import { projectPublished } from '../ide/sitePublished';

/** What an agent, a route or a phone is told when preview is refused for an unpublished project. */
export const PREVIEW_UNPUBLISHED_MESSAGE = 'Live preview is available once this project is published.';

/**
 * How long an execution → task/project/tenant answer is served from cache. Nothing invalidates
 * it when a task moves project, so the TTL IS the staleness window of the published gate: kept
 * at KV's 60 s floor, in both layers.
 */
export const PREVIEW_EXECUTION_REF_TTL = { kvTtlSeconds: 60, l1TtlMs: 60_000 } as const;

/** Scope is part of the key: a tenant-scoped miss must never answer a share-token read, or the reverse. */
export function previewExecutionRefCacheKey(executionId: number, scope: ExecutionRefScope): string {
  return `preview:execution-ref:${executionId}:${scope === 'share_token' ? 'share' : `t${scope.tenantId}`}`;
}

/**
 * The execution's task, project and tenant, cached. A miss is `null`, which the cache
 * holds only in-isolate (KV treats null as absent), so an unknown id is never pinned.
 */
export async function previewExecutionRef(
  env: CacheEnv, db: Db, executionId: number, scope: ExecutionRefScope,
): Promise<ExecutionTaskRef | null> {
  return getOrSetCached<ExecutionTaskRef | null>(
    env,
    previewExecutionRefCacheKey(executionId, scope),
    async () => (await executionTaskRef(db, executionId, scope)) ?? null,
    { ...PREVIEW_EXECUTION_REF_TTL },
  );
}

/** Whether the execution's project is published by the execution's own tenant. */
export async function executionProjectPublished(env: CacheEnv, db: Db, ref: ExecutionTaskRef): Promise<boolean> {
  return projectPublished(env, db, ref.tenantId, ref.projectId);
}
