/**
 * Evermind grouping — "which Evermind(s) does a project read / teach". A container
 * project groups dedicated Evermind IDE builds; this is the ONE place that structural
 * model is resolved (read target, learn targets) and its cache invalidated.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { ideProjects } from '../../../infrastructure/database/schema';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { getOrSetCached, invalidateCached } from '../../../infrastructure/cache/readThroughCache';
import { getProjectEvermindHead, type ProjectEvermindHead } from './head';

/** The IDE-build modalities that carry an Evermind of their own (`llm` = the retired alias). */
const EVERMIND_BUILD_MODALITIES = ['evermind', 'llm'];
/** Bound on the dedicated Evermind builds read under one container — a real project has a handful. */
const EVERMIND_BUILDS_CAP = 50;

const buildsUnderKey = (tenantId: number, projectId: number) => `evermind:builds-under:${tenantId}:${projectId}`;
const containerOfKey = (tenantId: number, projectId: number) => `evermind:container-of:${tenantId}:${projectId}`;
const targetChildrenKey = (tenantId: number, projectId: number) => `evermind:targets:children:${tenantId}:${projectId}`;

/**
 * The storage projects of the dedicated Evermind builds grouped under `projectId`,
 * NEWEST FIRST — the same order `/api/ide-projects` lists them, so the editor's
 * Evermind view and this resolver name the same build. Cached; dropped by
 * {@link invalidateEvermindGrouping} whenever a build is created, moved or deleted.
 */
async function evermindBuildsUnder(env: Env, db: Db, tenantId: number, projectId: number): Promise<number[]> {
  return getOrSetCached(
    env,
    buildsUnderKey(tenantId, projectId),
    async () => {
      const rows = await db
        .select({ sid: ideProjects.storageProjectId, createdAt: ideProjects.createdAt })
        .from(ideProjects)
        .where(and(
          eq(ideProjects.tenantId, tenantId),
          eq(ideProjects.containerProjectId, projectId),
          inArray(ideProjects.modality, EVERMIND_BUILD_MODALITIES),
        ))
        .limit(EVERMIND_BUILDS_CAP);
      return rows
        .filter((r) => Number.isInteger(r.sid) && r.sid > 0 && r.sid !== projectId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((r) => r.sid);
    },
    { kvTtlSeconds: 300 },
  );
}

/**
 * Drop the cached build↔container grouping for the given projects — the ONE
 * invalidation an IDE-build write (create / re-parent / delete) calls, so "which
 * Evermind does this project read" and "which Everminds does it teach" follow the
 * write instead of lagging it. Pass every container the write touched (old AND new)
 * plus the build's storage project.
 */
export async function invalidateEvermindGrouping(
  env: Env,
  tenantId: number,
  projectIds: ReadonlyArray<number | null | undefined>,
): Promise<void> {
  const ids = [...new Set(projectIds.filter((p): p is number => Number.isInteger(p) && (p as number) > 0))];
  await Promise.all(ids.flatMap((pid) => [
    invalidateCached(env, buildsUnderKey(tenantId, pid)),
    invalidateCached(env, containerOfKey(tenantId, pid)),
    invalidateCached(env, targetChildrenKey(tenantId, pid)),
  ]));
}

/**
 * Resolve the project whose Evermind a READ surface bound to `projectId` should show —
 * THE one answer to "which Evermind is this project's", shared by the head badge, the
 * chat's recall, the console, memory-first answering and the inference pin, so no two
 * surfaces can name different models (or versions) for the same project.
 *
 * Precedence:
 *  1. A container project that groups a SEEDED dedicated Evermind build reads that
 *     build's model (the newest, when there are several). That build is the project's
 *     Evermind — it is what the Evermind view opens — even when the container also
 *     carries an auto-provisioned default head of its own. Reading the container's own
 *     head instead had the chat recalling from "v115" while the Evermind view showed
 *     the build at "v10217".
 *  2. Otherwise the project's OWN seeded Evermind (so per-build Everminds keep working).
 *  3. Otherwise, for an IDE build with none of its own (video, voice, designer,
 *     finetune…), the Evermind of the container project it was created under.
 * A project with none of these resolves to itself.
 *
 * Read-path only — {@link resolveEvermindTargets} and the WRITE/fan-out paths keep
 * exact-id semantics so a contribution never silently lands on the wrong project.
 */
export async function resolveEffectiveEvermindProjectId(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<number> {
  if (!Number.isInteger(projectId) || projectId <= 0) return projectId;
  // Sequential on purpose: the first seeded build wins, and every head read is a
  // version-token cache hit once warm.
  for (const buildId of await evermindBuildsUnder(env, db, tenantId, projectId)) {
    if ((await getProjectEvermindHead(env, db, tenantId, buildId)).version > 0) return buildId;
  }
  const own = await getProjectEvermindHead(env, db, tenantId, projectId);
  if (own.version > 0) return projectId;
  const containerId = await getOrSetCached(
    env,
    containerOfKey(tenantId, projectId),
    async () => {
      const [row] = await db
        .select({ cid: ideProjects.containerProjectId })
        .from(ideProjects)
        .where(and(eq(ideProjects.tenantId, tenantId), eq(ideProjects.storageProjectId, projectId)))
        .limit(1);
      // `0` is the "no container" sentinel — getOrSetCached can't cache `undefined`.
      return Number.isInteger(row?.cid) && (row!.cid as number) > 0 ? (row!.cid as number) : 0;
    },
    { kvTtlSeconds: 60 },
  );
  return containerId > 0 ? containerId : projectId;
}

/**
 * Resolve ALL Evermind heads a surface bound to `projectId` should target — the ONE
 * place "which Evermind(s)" is decided, so every surface (learn, inference, panel)
 * agrees instead of each assuming a single head. Structural model (there is no
 * assignment table): a container project groups many IDE builds
 * (`ide_projects.container_project_id`); each build's `storage_project_id` is its own
 * `projects` row carrying its own `project_evermind`. So the target set = the project
 * ITSELF plus the storage projects of the IDE builds grouped under it. Returns EVERY
 * candidate head — including unseeded (`version:0`) — so callers can both contribute to
 * the live ones AND report the skipped ones BY ID for triage. Deduped by projectId.
 * The child-grouping lookup is briefly cached; each head read is version-token cached
 * (always fresh). Empty for an invalid project.
 */
export async function resolveEvermindTargets(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<ProjectEvermindHead[]> {
  if (!Number.isInteger(projectId) || projectId <= 0) return [];
  const childIds = await getOrSetCached(
    env,
    targetChildrenKey(tenantId, projectId),
    async () => {
      const rows = await db
        .select({ sid: ideProjects.storageProjectId })
        .from(ideProjects)
        .where(and(eq(ideProjects.tenantId, tenantId), eq(ideProjects.containerProjectId, projectId)));
      return rows.map((r) => r.sid).filter((n): n is number => Number.isInteger(n) && n > 0);
    },
    { kvTtlSeconds: 60 },
  );
  const ids = [...new Set<number>([projectId, ...childIds])];
  // Sequential (not Promise.all) for a deterministic, ordered result — each head read
  // is version-token cached (L1 Map + L2 KV), so the cost is a Map hit once warm and the
  // target count is bounded by a project's IDE builds. Order = [self, …builds].
  const heads: ProjectEvermindHead[] = [];
  for (const pid of ids) heads.push(await getProjectEvermindHead(env, db, tenantId, pid));
  return heads;
}

/** Is this head a LIVE learning target — seeded (has a base model) AND connected
 *  (not frozen/read-only)? The ONE predicate every fan-out shares, so "which Everminds
 *  actually receive a contribution" is defined in a single place. */
export function isLiveLearnTarget(head: ProjectEvermindHead): boolean {
  return head.version >= 1 && head.mode === 'connected';
}
