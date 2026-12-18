import { reportCaughtError } from '../observability/caughtErrorReporter';
import { IProjectRepository } from '../../domain/project/IProjectRepository';
import { ITaskRepository } from '../../domain/task/ITaskRepository';
import { Project } from '../../domain/project/Project';
import { ProjectId, ProjectStatus, TenantId, asProjectId, asTenantId } from '../../domain/shared/types';
import { NotFoundError, ConflictError, ForbiddenError } from '../../domain/shared/errors';
import { buildProjectKey } from './projectKey';
import { isUniqueViolation } from '../../infrastructure/database/uniqueViolation';

/**
 * The GLOBAL unique index on `projects.key` (delivery schema: `key … .unique()`).
 * Named so a key collision is recognised precisely — any other unique violation
 * raised by the same insert must keep surfacing as itself, not as "key taken".
 */
export const PROJECT_KEY_CONSTRAINT = 'projects_key_key';

/** Bounded retries when a generated key loses an insert race to a concurrent create. */
const MAX_GENERATED_KEY_ATTEMPTS = 5;

type SourceControlProvider = 'github' | 'bitbucket';

export interface CreateProjectDto {
  tenantId:       number;
  key:            string;
  name:           string;
  description?:   string | null;
  /** IDE: template to seed initial files (e.g. "vanilla"). */
  template?:      string | null;
  rootWorkingDirectory?: string | null;
  sourceControlIntegrationId?: number | null;
  sourceControlProvider?: SourceControlProvider | null;
  sourceControlRepoFullName?: string | null;
  sourceControlRepoUrl?: string | null;
  githubRepoUrl?: string | null;
  governance?:    string | null;
  modality?:      string | null;
  origin?:        string | null;
  /** Create the project directly under a company (W8). */
  companyId?:     number | null;
}

export interface UpdateProjectDto {
  key?: string;
  name?: string;
  description?: string | null;
  template?: string | null;
  rootWorkingDirectory?: string | null;
  status?: ProjectStatus;
  sourceControlIntegrationId?: number | null;
  sourceControlProvider?: SourceControlProvider | null;
  sourceControlRepoFullName?: string | null;
  sourceControlRepoUrl?: string | null;
  githubRepoUrl?: string | null;
  governance?: string | null;
  modality?: string | null;
  /** Explicit project deadline (0255). null clears it (falls back to the derived task deadline). */
  dueDate?: Date | null;
  /** Explicit project start (0942). null clears it (falls back to the derived task start). */
  startDate?: Date | null;
}

/**
 * Port for reclaiming the object storage a project owns (its canvas files and
 * its published site's assets).
 *
 * A port rather than a direct call so the service keeps depending on nothing but
 * interfaces — and so the ONE delete path covers every caller. Deleting a project
 * from the REST route and deleting it from the `projects.delete` MCP tool used to
 * differ only in that neither reclaimed anything; wiring the purge here means
 * neither can start to.
 */
export interface ProjectStoragePurge {
  /** Resolve which storage prefixes the project owns — BEFORE its rows are gone. */
  plan(projectId: number): Promise<readonly string[]>;
  /** Delete everything under those prefixes — called once the project's rows are gone. */
  run(prefixes: readonly string[], projectId: number): Promise<void>;
}

/**
 * Application service: orchestrates Project use cases.
 *
 * Depends only on the repository *interface* (Dependency Inversion Principle).
 * Contains no infrastructure concerns (SQL, HTTP, etc.).
 */
export class ProjectService {
  /**
   * `tasks` is optional: it's only needed on the key-change path (re-keying every
   * task to a renamed Project Key). Call sites that never change a project key
   * (MCP project.update, delta ingestion) may omit it.
   *
   * `onCountChanged` runs after every insert and delete — the plan-limit guard
   * caches the tenant's project count under a version token this bumps
   * (`application/tenant/tenantResourceCounts`). A port, like `purgeStorage`, so
   * the service keeps depending on nothing but interfaces.
   */
  constructor(
    private readonly projects: IProjectRepository,
    private readonly tasks?: ITaskRepository,
    private readonly purgeStorage?: ProjectStoragePurge | null,
    private readonly onCountChanged?: ((tenantId: number) => Promise<void>) | null,
  ) {}

  async listProjects(tenantId: number): Promise<Project[]> {
    return this.projects.findByTenant(asTenantId(tenantId));
  }

  async findByKey(key: string): Promise<Project | null> {
    return this.projects.findByKey(key);
  }

  /**
   * Derive a project key from `name` (via `buildProjectKey`) that is free of
   * collisions, suffixing `-2`, `-3`, … when the base key is already taken.
   * `createProjectWithGeneratedKey` uses this (and retries past insert races); an explicitly user-supplied key
   * keeps the hard `ConflictError` in `createProject` so the user learns their
   * chosen key is taken. The project key is globally unique, so an unsuffixed
   * collapse (e.g. every "Untitled" project → `<tid>-PROJECT`) would otherwise
   * make the second such project fail to create.
   */
  async buildUniqueKey(tenantId: number, name: string): Promise<string> {
    const base = buildProjectKey(tenantId, name);
    if (!(await this.projects.findByKey(base))) return base;
    for (let n = 2; n < 1000; n++) {
      const candidate = `${base}-${n}`.slice(0, 50);
      if (!(await this.projects.findByKey(candidate))) return candidate;
    }
    // Pathological fallback — keep it deterministic and bounded.
    return `${base}-${tenantId}`.slice(0, 50);
  }

  async getProject(id: number | string, callerTenantId: number): Promise<Project> {
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const project = typeof id === 'string' && UUID_RE.test(id)
      ? await this.projects.findByPublicId(id)
      : await this.projects.findById(asProjectId(Number(id)));
    if (!project) throw new NotFoundError('Project', id);
    if (project.tenantId !== callerTenantId) throw new ForbiddenError('Project belongs to a different workspace');
    return project;
  }

  /**
   * Create a project with an EXPLICIT, caller-chosen key. A taken key is the
   * caller's to fix, so it answers `ConflictError` (409) — both when the
   * pre-check sees it and when a concurrent create wins the insert race between
   * that check and the insert (the unique index is the real arbiter).
   */
  async createProject(dto: CreateProjectDto): Promise<Project> {
    const key = dto.key.trim().toUpperCase();
    const taken = () => new ConflictError(`Project key '${key}' is already taken`);
    if (await this.projects.findByKey(key)) throw taken();
    try {
      return await this.insertProject(dto);
    } catch (e) {
      if (isUniqueViolation(e, PROJECT_KEY_CONSTRAINT)) throw taken();
      throw e;
    }
  }

  /**
   * Create a project whose key is DERIVED from its name (`buildUniqueKey`).
   * The caller never chose the key, so a collision is never theirs to resolve:
   * when a concurrent create claims the derived key between the lookup and the
   * insert, the key is re-derived (the lookup now sees the winner and suffixes
   * past it) and the insert retried, a bounded number of times.
   */
  async createProjectWithGeneratedKey(dto: Omit<CreateProjectDto, 'key'>): Promise<Project> {
    for (let attempt = 0; ; attempt++) {
      const key = await this.buildUniqueKey(dto.tenantId, dto.name);
      try {
        return await this.insertProject({ ...dto, key });
      } catch (e) {
        if (!isUniqueViolation(e, PROJECT_KEY_CONSTRAINT)) throw e;
        if (attempt < MAX_GENERATED_KEY_ATTEMPTS - 1) continue;
        throw new ConflictError('Could not allocate a free project key — please try again');
      }
    }
  }

  private async insertProject(dto: CreateProjectDto): Promise<Project> {
    const { githubRepoOwner, githubRepoName } = parseGithubUrl(dto.githubRepoUrl ?? null);

    const project = Project.create({
      tenantId: asTenantId(dto.tenantId),
      key: dto.key,
      name: dto.name,
      description: dto.description ?? null,
      template: dto.template ?? null,
      rootWorkingDirectory: dto.rootWorkingDirectory ?? null,
      status: ProjectStatus.ACTIVE,
      sourceControlIntegrationId: dto.sourceControlIntegrationId ?? null,
      sourceControlProvider: dto.sourceControlProvider ?? null,
      sourceControlRepoFullName: dto.sourceControlRepoFullName ?? null,
      sourceControlRepoUrl: dto.sourceControlRepoUrl ?? null,
      githubRepoUrl: dto.githubRepoUrl ?? null,
      githubRepoOwner,
      githubRepoName,
      governance: dto.governance ?? null,
      modality: dto.modality ?? 'designer',
      origin: dto.origin ?? null,
      companyId: dto.companyId ?? null,
    });

    const saved = await this.projects.save(project);
    await this.onCountChanged?.(dto.tenantId);
    return saved;
  }

  async updateProject(id: number, dto: UpdateProjectDto, callerTenantId: number): Promise<Project> {
    const project = await this.getProject(id, callerTenantId);

    // if key is changing, make sure new key isn't already taken
    if (dto.key !== undefined) {
      const trimmed = dto.key.trim().toUpperCase();
      if (trimmed && trimmed !== project.key) {
        const existing = await this.projects.findByKey(trimmed as any);
        if (existing && existing.id !== project.id) {
          throw new ConflictError(`Project key '${trimmed}' is already taken`);
        }
      }
    }

    const { githubRepoOwner, githubRepoName } = dto.githubRepoUrl !== undefined
      ? parseGithubUrl(dto.githubRepoUrl)
      : { githubRepoOwner: project.githubRepoOwner, githubRepoName: project.githubRepoName };

    const updated = project.update({
      key: dto.key,
      name: dto.name,
      description: dto.description,
      template: dto.template,
      rootWorkingDirectory: dto.rootWorkingDirectory,
      status: dto.status,
      sourceControlIntegrationId: dto.sourceControlIntegrationId,
      sourceControlProvider: dto.sourceControlProvider,
      sourceControlRepoFullName: dto.sourceControlRepoFullName,
      sourceControlRepoUrl: dto.sourceControlRepoUrl,
      githubRepoUrl: dto.githubRepoUrl,
      githubRepoOwner,
      githubRepoName,
      governance: dto.governance,
      modality: dto.modality,
      dueDate: dto.dueDate,
      startDate: dto.startDate,
    });

    // Detect a Project Key change from the DTO: the domain `update` treats an
    // omitted key as "leave unchanged", so the intended new key can't be read
    // back off the saved aggregate. Normalize exactly as the domain does.
    const newKey = dto.key?.trim() ? dto.key.trim().toUpperCase() : null;
    const keyChanged = newKey !== null && newKey !== project.key;

    const saved = await this.projects.update(updated);

    // When the Project Key changes, carry every existing task onto the new
    // prefix (`<oldKey>-071` → `<newKey>-071`) so the whole project — existing
    // and future tasks alike — shares one key. New tasks already mint off
    // `project.key`, so this closes the gap for the ones created before the rename.
    if (keyChanged && this.tasks) {
      await this.tasks.rekeyProject(saved.id, newKey);
    }

    return saved;
  }

  /**
   * Delete a project and the object storage it owns.
   *
   * The storage purge runs AFTER the row is gone, and its failure is reported
   * rather than raised. Both halves of that are deliberate:
   *   - after, because a purge that succeeded and a delete that then failed
   *     would have destroyed the assets of a site that is still live;
   *   - non-fatal, because the database is the source of truth for what exists,
   *     and refusing to delete a project over a storage hiccup would leave the
   *     user unable to delete it at all.
   * The residue is an orphaned prefix, which is exactly what this closes for the
   * common case and what the reported error lets an operator clean up in the rare one.
   */
  async deleteProject(id: number, callerTenantId: number): Promise<void> {
    const project = await this.getProject(id, callerTenantId); // throws NotFoundError or ForbiddenError

    // Resolved first — the published site's prefix is stored on a row that the
    // delete cascades away, so asking afterwards is asking nothing.
    let prefixes: readonly string[] = [];
    if (this.purgeStorage) {
      try {
        prefixes = await this.purgeStorage.plan(id);
      } catch (error) {
        reportCaughtError(error, { source: 'application/project/ProjectService.ts', operation: 'planStoragePurge' });
      }
    }

    await this.projects.delete(asProjectId(id));
    await this.onCountChanged?.(Number(project.tenantId));

    if (this.purgeStorage && prefixes.length) {
      try {
        await this.purgeStorage.run(prefixes, id);
      } catch (error) {
        reportCaughtError(error, { source: 'application/project/ProjectService.ts', operation: 'runStoragePurge' });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

function parseGithubUrl(
  url: string | null,
): { githubRepoOwner: string | null; githubRepoName: string | null } {
  if (!url) return { githubRepoOwner: null, githubRepoName: null };
  try {
    const parts = new URL(url).pathname.replace(/^\//, '').replace(/\.git$/, '').split('/');
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return { githubRepoOwner: parts[0], githubRepoName: parts[1] };
    }
  } catch (error) {
    // fall through
  
    reportCaughtError(error, { source: "application/project/ProjectService.ts", operation: "parseGithubUrl" });
  }
  return { githubRepoOwner: null, githubRepoName: null };
}
