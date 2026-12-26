/**
 * resolveDefaultRepoForTask — the repo a task's agent should code against. Shared
 * by the browser claim path (/api/agent-runtime/claim), the headless agentHost
 * dispatch-detail path, the cloud run loop, finalize (PR), CI auto-fix, and the
 * PRD commit — so EVERY surface resolves the same repo for a task (DRY: one source
 * of truth, no divergence between where the agent commits and where the PR opens).
 *
 * Precedence (via the pure {@link resolveRepoForTask}): explicit pin
 * (`tasks.explicit_repo_id`) → inferred by the repo's matchHints vs the task →
 * single default. Falls back to the legacy default-or-most-recent pick only when
 * the resolver makes no decision, so a currently-working single-repo project never
 * regresses.
 *
 * Returns the non-secret coordinates only; the git token is resolved separately,
 * server-side, via resolveRepoCredential at the moment of a git/PR operation.
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import { tasks, projectRepositories } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import { resolveRepoForTask } from './resolveRepo';

export const ticketRepoColumns = {
  id: tasks.id, tenantId: tasks.tenantId, projectId: tasks.projectId, title: tasks.title,
  description: tasks.description, explicitRepoId: tasks.explicitRepoId, gitBranch: tasks.gitBranch,
};
export type TicketRepoRow = Pick<typeof tasks.$inferSelect, keyof typeof ticketRepoColumns>;

export interface DefaultRepoRef {
  repoId: string;
  provider: string;
  owner: string;
  repo: string;
  defaultBranch: string | null;
}

type ProjectRepoRow = {
  id: string;
  isDefault: boolean;
  provider: string;
  owner: string;
  repo: string;
  defaultBranch: string | null;
  matchHints: string | null;
};

/** A project's repos, tenant-scoped, newest first — the one query both resolvers share. */
async function loadProjectRepos(db: Db, tenantId: number, projectId: number): Promise<ProjectRepoRow[]> {
  return db
    .select({
      id: projectRepositories.id,
      isDefault: projectRepositories.isDefault,
      provider: projectRepositories.provider,
      owner: projectRepositories.owner,
      repo: projectRepositories.repo,
      defaultBranch: projectRepositories.defaultBranch,
      matchHints: projectRepositories.matchHints,
    })
    .from(projectRepositories)
    .where(and(eq(projectRepositories.projectId, projectId), eq(projectRepositories.tenantId, tenantId)))
    .orderBy(desc(projectRepositories.createdAt));
}

function toRef(chosen: ProjectRepoRow): DefaultRepoRef {
  return {
    repoId: chosen.id,
    provider: chosen.provider,
    owner: chosen.owner,
    repo: chosen.repo,
    defaultBranch: chosen.defaultBranch,
  };
}

/**
 * The repo a PROJECT codes against when no task narrows it (e.g. blueprint detection
 * on a project): its default repo, else the most recently linked one — the same
 * legacy pick {@link resolveDefaultRepoForTask} falls back to.
 */
export async function resolveDefaultRepoForProject(
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<DefaultRepoRef | null> {
  const repos = await loadProjectRepos(db, tenantId, projectId);
  const chosen = repos.find((r) => r.isDefault) ?? repos[0];
  return chosen ? toRef(chosen) : null;
}

/**
 * The repo a tenant links under a known `owner/repo` slug on one provider, in ANY of
 * its projects — newest link first. Slugs compare case-insensitively, as GitHub,
 * GitLab and Bitbucket treat them. Used where the repo is named by the platform
 * rather than chosen by a project (`deploy.status` reading the platform's own CI).
 */
export async function resolveTenantRepoBySlug(
  db: Db,
  tenantId: number,
  slug: { provider: string; owner: string; repo: string },
): Promise<DefaultRepoRef | null> {
  const [row] = await db
    .select({
      id: projectRepositories.id,
      isDefault: projectRepositories.isDefault,
      provider: projectRepositories.provider,
      owner: projectRepositories.owner,
      repo: projectRepositories.repo,
      defaultBranch: projectRepositories.defaultBranch,
      matchHints: projectRepositories.matchHints,
    })
    .from(projectRepositories)
    .where(and(
      eq(projectRepositories.tenantId, tenantId),
      eq(projectRepositories.provider, slug.provider),
      sql`lower(${projectRepositories.owner}) = ${slug.owner.toLowerCase()}`,
      sql`lower(${projectRepositories.repo}) = ${slug.repo.toLowerCase()}`,
    ))
    .orderBy(desc(projectRepositories.createdAt))
    .limit(1);
  return row ? toRef(row) : null;
}

export async function resolveDefaultRepoForTask(
  db: Db,
  tenantId: number,
  taskId: number | null,
  held?: TicketRepoRow,
): Promise<DefaultRepoRef | null> {
  if (taskId == null) return null;
  // Scoped on tasks.tenant_id (0944). The repo lookup below was already tenant-
  // filtered, so a foreign taskId could never resolve a REPO — but it did read the
  // foreign task's title and description, which then fed the hint matcher.
  if (held && (held.tenantId !== tenantId || held.id !== taskId)) return null;
  const task = held ?? (await db
    .select(ticketRepoColumns)
    .from(tasks)
    .where(scopedToTenant(tasks, tenantId, eq(tasks.id, taskId)))
    .limit(1))[0];
  if (!task) return null;

  const repos = await loadProjectRepos(db, tenantId, task.projectId);
  if (repos.length === 0) return null;

  // explicit pin → inferred-by-hints → single default (pure, fail-closed on
  // ambiguity). Title+description feeds keyword/glob matching so a pin/hint on the
  // task text resolves automatically.
  const decided = resolveRepoForTask(
    { explicitRepoId: task.explicitRepoId ?? undefined, description: `${task.title} ${task.description ?? ''}`.trim() },
    repos.map((r) => ({ id: r.id, isDefault: r.isDefault, matchHints: r.matchHints })),
  );
  // No safe decision (no pin/hint match + no single default, or an ambiguous
  // inference) → preserve the legacy pick so an existing run never breaks.
  const chosen = (decided && repos.find((r) => r.id === decided.repoId))
    ?? repos.find((r) => r.isDefault)
    ?? repos[0]!;
  return toRef(chosen);
}
