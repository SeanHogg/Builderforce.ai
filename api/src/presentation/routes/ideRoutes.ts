/**
 * IDE (Builderforce) routes — project files, datasets, training; workforce agents are
 * `ideAgentRoutes.ts`, mounted here at the same `/agents*` paths.
 * Projects are the unified API projects (projects table). Project files in R2 under ide/projects/{projectId}/.
 */
import { statusResponse } from '../middleware/errorResponse';
import { Hono } from 'hono';
import { and, asc, desc, eq, gt } from 'drizzle-orm';
import type { Env, HonoEnv } from '../../env';
import { type Db } from '../../infrastructure/database/connection';
import { requestDb } from '../../application/shared/dbHandle';
import {
  ideDatasets,
  ideTrainingJobs,
  ideTrainingLogs,
  projects,
} from '../../infrastructure/database/schema';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { TenantRole, roleRefusalFields } from '../../domain/shared/types';
import { mayWriteProjectFiles } from '../../application/ide/projectWriteAuthority';
import { invalidateCached, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import {
  importRepoToWorkspace,
  commitWorkspaceToRepo,
  createRemoteRepo,
  getRepoStatus,
  enableGitHubDeploys,
} from '../../application/ide/repoBridge';
import { parseBody, parseOptionalBody, z, zNonEmptyString, zOptionalString, zProjectId } from './requestBody';
import { ARTIFACT_STORAGE_NOT_CONFIGURED } from './artifactHttp';
import { buildDataset } from '../../application/dataset/buildDataset';
import { trainingJobRow } from '../../application/training/trainingJobView';
import { isTerminalTrainingStatus } from '../../application/training/trainingJobPorts';
import { buildFailureStatus, datasetServicesFor } from './ideDatasetHttp';
import { datasetViewById, datasetViewsForProject } from '../../application/dataset/datasetView';
import {
  IDE_PREFIX,
  ensureProjectTemplate,
  ensureRunnableScaffold,
  templateLooksUnseeded,
  templateNeedsBackfill,
  type SeedableProject,
} from '../../application/project/projectTemplate';
import { projectInTenant as projectOwnedByTenant, loadProjectInTenant } from '../../application/project/projectOwnership';
import {
  listWorkspaceFiles,
  readWorkspaceFile,
  readWorkspaceObject,
  writeWorkspaceFile,
  writeWorkspaceBinary,
  deleteWorkspaceFile,
  listWorkspaceHistory,
  restoreWorkspaceVersion,
} from '../../application/ide/workspaceStore';
import { searchWorkspace, SEARCH_QUERY_MAX, SEARCH_QUERY_MIN } from '../../application/ide/searchWorkspace';
import { createCheckpoint, listCheckpoints, restoreCheckpoint } from '../../application/ide/workspaceCheckpoints';
import { onCanvasWrite } from '../../application/backend';
import { HOSTING_APEX, publishedSiteRecord } from '../../application/ide/siteHosting';
import { listSiteReleases, restoreSiteRelease } from '../../application/ide/siteReleases';
import { APP_PACKAGE_TARGETS, isAppPackageTarget, packageAppTarget } from '../../application/ide/packageApp';
import { publishStaticSite, assetsFromFormData } from '../../application/ide/publishStaticSite';
import { publishPreviewRelease } from '../../application/ide/publishPreviewRelease';
import { listDeployTargets } from '../../application/deploy/deployTargets';
import { listDeployRuns, redeployWorker } from '../../application/deploy/deployRuns';
import { notePrescriptionPreview } from '../../application/replay/prescriptionReleases';
import { wildcardPath } from '@builderforce/hono-wildcard-path';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { createIdeAgentRoutes } from './ideAgentRoutes';

function generateId(): string {
  return crypto.randomUUID();
}

function parseProjectIdInt(param: string): number {
  const n = Number(param);
  if (!Number.isInteger(n) || n < 1) throw new Error('Invalid project id');
  return n;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `SELECT *` projections that keep the raw snake_case keys these endpoints expose.
 * Timestamp columns stay typed so JSON serialization uses the API-wide ISO-8601
 * UTC contract; only bigint values that cannot safely be JSON numbers stay text.
 * (The dataset wire view is read through `application/dataset/datasetView.ts`.)
 */
// The training job's wire projection is `trainingJobRow` (application/training/trainingJobView),
// shared with ideTrainingRoutes.

/** Training-log tail bounds — see the `/training/:id/logs/stream` route. */
const TRAINING_LOG_PAGE = 500;
const TRAINING_LOG_POLL_MIN_MS = 1_000;
const TRAINING_LOG_POLL_MAX_MS = 8_000;
const TRAINING_LOG_STREAM_MAX_MS = 15 * 60_000;

const trainingLogRow = {
  id: ideTrainingLogs.id,
  job_id: ideTrainingLogs.jobId,
  epoch: ideTrainingLogs.epoch,
  step: ideTrainingLogs.step,
  loss: ideTrainingLogs.loss,
  message: ideTrainingLogs.message,
  created_at: ideTrainingLogs.createdAt,
};

async function resolveProjectId(db: Db, tenantId: number, param: string): Promise<number> {
  if (UUID_RE.test(param)) {
    const [row] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.publicId, param), eq(projects.tenantId, tenantId)))
      .limit(1);
    if (!row) throw new Error('Project not found');
    return row.id;
  }
  return parseProjectIdInt(param);
}

/** Fetch the fields the template-seeding decision needs, by numeric project id. */
async function fetchSeedableProject(db: Db, tenantId: number, id: number): Promise<SeedableProject | null> {
  const row = await loadProjectInTenant(db, tenantId, id, {
      template: projects.template,
      modality: projects.modality,
      sourceControlRepoFullName: projects.sourceControlRepoFullName,
      githubRepoUrl: projects.githubRepoUrl,
    });
  if (!row) return null;
  return {
    id,
    template: row.template,
    modality: row.modality,
    sourceControlRepoFullName: row.sourceControlRepoFullName,
    githubRepoUrl: row.githubRepoUrl,
  };
}

// ── Body schemas ───────────────────────────────────────────────────────────────
// `projectId` arrives as a number OR a numeric string from the different IDE
// clients; both read as the same positive integer (the rule `parseProjectIdInt`
// applies to the path param) — the shared `zProjectId` (requestBody.ts).
/** `POST /projects/:projectId/enable-deploys` — an optional body; every field has a default. */
const EnableDeploysBody = z.object({
  repoId: z.string().nullish(),
  subdomain: z.string().nullish(),
  distDir: z.string().optional(),
});
const RestoreVersionBody = z.object({ path: zNonEmptyString, at: z.coerce.number() });
/** A full commit SHA — the allow-list (recorded Worker deploys) is checked in the use case. */
const WorkerRedeployBody = z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/) });
/** A version the client may ask for: the automatic ones and a person's named save. `beforeRestore` is the server's own. */
const CreateCheckpointBody = z.object({
  kind: z.enum(['baseline', 'auto', 'manual']),
  name: z.string().max(200).optional(),
  changed: z.array(z.string().max(500)).max(50).optional(),
});
const ImportRepoBody = z.object({ repoId: zNonEmptyString, ref: zOptionalString });
const CommitBody = z.object({ repoId: zNonEmptyString, message: zOptionalString, branch: zOptionalString, force: z.boolean().optional() });
const CreateRepoBody = z.object({
  provider: zOptionalString,
  name: zNonEmptyString,
  private: z.boolean().optional(),
  credentialId: zNonEmptyString,
});
const ImportDatasetBody = z.object({
  projectId: zProjectId,
  name: zNonEmptyString,
  capabilityPrompt: zOptionalString,
  /** The corpus itself: {instruction, input?, output} rows, as the trainer expects. */
  examples: z.array(z.object({ instruction: z.string().optional(), input: z.string().optional(), output: z.string().optional() })),
  classifications: z.unknown().optional(),
  usePolicy: z.unknown().optional(),
  sourceSessionId: z.string().optional(),
  sourceObjectId: z.string().optional(),
});
const GenerateDatasetBody = z.object({
  projectId: zProjectId,
  capabilityPrompt: zNonEmptyString,
  name: zNonEmptyString,
  exampleCount: z.number().int().positive().optional(),
});
const TrainingLogBody = z.object({
  epoch: z.number().optional(),
  step: z.number().optional(),
  loss: z.number().optional(),
  message: zNonEmptyString,
});

export function createIdeRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  const storage = (env: HonoEnv['Bindings']) => env.UPLOADS;
  const r2 = (c: { env: HonoEnv['Bindings'] }) => storage(c.env);

  /**
   * Ownership gate for every project-scoped IDE resource. Files, sites, datasets,
   * training jobs and agents are tenant-owned ONLY via projects.tenant_id, so a
   * request-supplied projectId (or a resource's project_id) MUST be checked — else a
   * caller could read/overwrite another tenant's source, datasets, models or sites by
   * guessing an id. Returns false when the project is missing or another tenant's.
   */
  // Extracted to `application/project/projectOwnership` so every route file that
  // needs the same gate (QA's journey ingest and heatmap, notably) shares one
  // definition instead of re-implementing it. Kept as a local alias so the call
  // sites below read unchanged.
  const projectInTenant = projectOwnedByTenant;

  /**
   * Write gate for a project's files — developer+, or an editor of a canvas linked
   * to the project (application/ide/projectWriteAuthority). Reads stay open to any
   * member: `project:read` is a viewer permission and a canvas renders its Builder
   * objects from them. Runs AFTER `projectInTenant`, so a foreign id is still a 404. Its refusal carries the role code.
   */
  const canWriteFiles = (
    c: { get(key: 'userId'): unknown; get(key: 'role'): unknown },
    db: Db,
    tenantId: number,
    projectId: number,
  ) => mayWriteProjectFiles(db, tenantId, c.get('userId') as string | undefined, c.get('role') as string | undefined, projectId);
  const WRITE_REFUSED = { error: 'Writing project files requires the developer role, or edit access to a canvas linked to this project', ...roleRefusalFields(TenantRole.DEVELOPER) };

  /** Ownership gate for a training job (and its logs), via its project's tenant. */
  const trainingJobInTenant = async (db: Db, tenantId: number, jobId: string): Promise<boolean> => {
    const [job] = await db
      .select({ projectId: ideTrainingJobs.projectId })
      .from(ideTrainingJobs)
      .where(eq(ideTrainingJobs.id, jobId))
      .limit(1);
    return !!job && projectInTenant(db, tenantId, Number(job.projectId));
  };

  // ---------- Project files (R2) — projectId accepts integer or public UUID ----
  // All object access goes through application/ide/workspaceStore — the single
  // tested contract for keys, path validation, missing-vs-empty, and the
  // structural content guard. Routes only do auth/lookup + HTTP mapping.
  router.get('/projects/:projectId/files', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    let rel = await listWorkspaceFiles(bucket, projectId);

    // Lazy self-heal: projects created before template seeding (or via the
    // scaffold/upsert paths that historically didn't seed) open with their
    // template files missing or empty. The cheap in-memory `templateNeedsBackfill`
    // gate runs first, so healthy projects never incur the project lookup or any
    // writes — only a freshly-, un-, or PARTIALLY-seeded project does.
    const hasRealPackageJson = (objs: { path: string; size: number }[]) =>
      objs.some((o) => o.path === 'package.json' && o.size > 0);

    if (templateNeedsBackfill(rel)) {
      // getRepoStatus is cached (~30s), so a healthy repo-backed project pays only
      // this — no Neon read — on the hot file-list path.
      const repoStatus = await getRepoStatus(c.env as Env, tenantId, projectId).catch(() => ({ linked: false as const }));

      if (repoStatus.linked && repoStatus.repoId) {
        // Prefer importing a linked repo's files (open an existing repo-mapped
        // project like VS Code) — but only for a brand-new/fully-empty workspace,
        // so we never clobber a repo project's real files.
        if (templateLooksUnseeded(rel)) {
          const imported = await importRepoToWorkspace(c.env as Env, tenantId, projectId, repoStatus.repoId).catch(() => null);
          if (imported?.ok && imported.imported > 0) rel = await listWorkspaceFiles(bucket, projectId);
        }
        // Guarantee runnability. A repo-linked project whose backing repo was
        // effectively empty (auto-created README-only, or a first push that found
        // R2 empty and bailed) would otherwise import a near-empty tree and —
        // because seeding is skipped for repo-linked projects — be left with
        // nothing runnable. THIS is the wipe. Only touch it when there's STILL no
        // real package.json, so a genuine imported repo skips the Neon read too.
        if (!hasRealPackageJson(rel)) {
          const project = await fetchSeedableProject(db, tenantId, projectId);
          if (project && (await ensureRunnableScaffold(bucket, project, rel)) > 0) {
            rel = await listWorkspaceFiles(bucket, projectId);
          }
        }
      } else {
        // Non-repo project: seed the modality scaffold's missing/empty files
        // (also heals the partial-empty "blank editor" case).
        const project = await fetchSeedableProject(db, tenantId, projectId);
        if (project && (await ensureProjectTemplate(bucket, project, rel)) > 0) {
          rel = await listWorkspaceFiles(bucket, projectId);
        }
      }
    }

    return c.json(rel.map((f) => ({ path: f.path, type: 'file' as const, content: '' })));
  });

  // Project-wide text search (the IDE's Search panel). Bounded, uncached by design:
  // see application/ide/searchWorkspace.ts.
  router.get('/projects/:projectId/search', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const query = (c.req.query('q') ?? '').trim();
    if (query.length < SEARCH_QUERY_MIN || query.length > SEARCH_QUERY_MAX) {
      return c.json({ error: `Search for ${SEARCH_QUERY_MIN} to ${SEARCH_QUERY_MAX} characters.` }, 400);
    }
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    return c.json(await searchWorkspace(bucket, projectId, query));
  });

  router.get('/projects/:projectId/files/*', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const path = wildcardPath(c);
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const wasm = path.endsWith('.wasm');
    if (wasm) c.header('Vary', 'Accept', { append: true });
    if (wasm && c.req.header('accept') === 'application/wasm') {
      const object = await readWorkspaceObject(bucket, projectId, path);
      if (!object) return c.json({ error: 'File not found' }, 404);
      return c.body(object.body, 200, { 'Content-Type': 'application/wasm' });
    }
    const content = await readWorkspaceFile(bucket, projectId, path);
    // Missing is 404, NOT an empty 200 — a blank body for a file that was never
    // written let callers cache '' as if it were real content, which is how
    // silent-empty states propagated into saves.
    if (content === null) return c.json({ error: 'File not found' }, 404);
    return c.text(content);
  });

  router.put('/projects/:projectId/files/*', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const path = wildcardPath(c);
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json(WRITE_REFUSED, 403);
    // The store enforces the path + structural-content contracts, so no caller
    // (editor, agent, script) can persist a traversal path or another file's
    // content (JSON into .js, source into .html) — 400/422 with the reason.
    const contentType = c.req.header('content-type')?.split(';', 1)[0]?.trim().toLowerCase() ?? 'text/plain';
    const binary = /^(?:video|audio|image|font)\//.test(contentType) || contentType === 'application/octet-stream';
    const result = binary
      ? await writeWorkspaceBinary(bucket, projectId, path, new Uint8Array(await c.req.arrayBuffer()), contentType)
      : await writeWorkspaceFile(bucket, projectId, path, await c.req.text());
    if (!result.ok) return c.json({ error: result.reason }, result.status);
    // Editing a handler in the editor must change what the live ingress serves on
    // the very next request — the canvas is the source of truth, and the ingress
    // reads it through a cache.
    await onCanvasWrite(c.env, projectId, path);
    return c.json({ success: true });
  });

  router.delete('/projects/:projectId/files/*', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const path = wildcardPath(c);
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json(WRITE_REFUSED, 403);
    await deleteWorkspaceFile(bucket, projectId, path);
    await onCanvasWrite(c.env, projectId, path);
    return c.json({ success: true });
  });

  // ---------- File history (undo what a prompt did) ----------
  // Every write through `writeWorkspaceFile` archives the version it replaces, so
  // these two routes are the whole revert story for code: list what a file used to
  // be, and put one of those back. Restoring goes through the same write path, so
  // the restore is itself archived and an unwanted revert is not a one-way door.

  router.get('/projects/:projectId/history', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const path = c.req.query('path')?.trim() || undefined;
    return c.json(await listWorkspaceHistory(bucket, projectId, path));
  });

  router.post('/projects/:projectId/history/restore', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json(WRITE_REFUSED, 403);
    const { path, at } = await parseBody(c, RestoreVersionBody);
    const result = await restoreWorkspaceVersion(bucket, projectId, path, at);
    if (!result.ok) return c.json({ error: result.reason }, result.status);
    await onCanvasWrite(c.env, projectId, path);
    return c.json({ success: true, path, at });
  });

  // ---------- Project versions (checkpoints) ----------
  // A version is a manifest of the whole project at a moment; restoring makes the
  // project match it from file history. See application/ide/workspaceCheckpoints.ts.

  router.get('/projects/:projectId/checkpoints', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    return c.json(await listCheckpoints(bucket, projectId));
  });

  router.post('/projects/:projectId/checkpoints', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json(WRITE_REFUSED, 403);
    const body = await parseBody(c, CreateCheckpointBody);
    return c.json(await createCheckpoint(bucket, projectId, body), 201);
  });

  router.post('/projects/:projectId/checkpoints/:checkpointId/restore', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json(WRITE_REFUSED, 403);
    const outcome = await restoreCheckpoint(bucket, projectId, Number(c.req.param('checkpointId')));
    if (!outcome) return c.json({ error: 'That version is no longer available.' }, 404);
    for (const path of [...outcome.restored, ...outcome.removed]) await onCanvasWrite(c.env, projectId, path);
    return c.json(outcome);
  });

  // ---------- Site releases (roll a published site back) ----------

  router.get('/projects/:projectId/site/releases', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    return c.json(await listSiteReleases(db, projectId, tenantId));
  });

  // Rolling a live site back is a publish act, not a canvas edit — developer+.
  router.post('/projects/:projectId/site/releases/:versionToken/restore', requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const result = await restoreSiteRelease(c.env, db, projectId, tenantId, c.req.param('versionToken'), HOSTING_APEX);
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json({ success: true, versionToken: result.versionToken, url: result.url });
  });

  // ---------- Deploy runs (site + backend Worker pipelines, Worker rollback) ----------

  router.get('/projects/:projectId/deploys', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    return c.json(await listDeployRuns(c.env, db, tenantId, projectId));
  });

  // Redeploying a recorded Worker commit is a publish act, like a site restore — developer+.
  router.post('/projects/:projectId/deploys/worker/redeploy', requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const { sha } = await parseBody(c, WorkerRedeployBody);
    const result = await redeployWorker(c.env, db, tenantId, projectId, sha);
    if (!result.ok) return c.json({ error: result.error, ...(result.code ? { code: result.code } : {}) }, result.status);
    return c.json({ success: true, sha });
  });

  // ---------- Designer ↔ repo bridge (import / commit / create / status) ----------
  // R2 is the working store; these sync it with a linked git repo using the shared
  // cloud-native repo helpers (no on-prem host). All tenant-scoped via projectInTenant.

  const repoStatusKey = (projectId: number) => `ide:repo-status:${projectId}`;

  // GET status — the linked default repo + import baseline (cached; invalidated on
  // any import/commit/create below).
  router.get('/projects/:projectId/repo-status', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const status = await getOrSetCached(
      c.env as Env,
      repoStatusKey(projectId),
      () => getRepoStatus(c.env as Env, tenantId, projectId),
      { kvTtlSeconds: 30 },
    );
    return c.json(status);
  });

  // POST import — pull a repo's files into the R2 workspace so it opens in the IDE.
  router.post('/projects/:projectId/import', requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const body = await parseBody(c, ImportRepoBody);
    const result = await importRepoToWorkspace(c.env as Env, tenantId, projectId, body.repoId, body.ref);
    if (!result.ok) return statusResponse(c, { error: result.error }, result.status, { source: 'presentation/routes/ideRoutes.ts', operation: 'importRepo' });
    await invalidateCached(c.env as Env, repoStatusKey(projectId));
    return c.json(result);
  });

  // POST commit — push R2 workspace edits back to the repo as a branch + PR.
  router.post('/projects/:projectId/commit', requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const body = await parseBody(c, CommitBody);
    const result = await commitWorkspaceToRepo(c.env as Env, tenantId, projectId, body.repoId, { message: body.message, branch: body.branch, force: body.force });
    if (!result.ok) return statusResponse(c, { error: result.error }, result.status, { source: 'presentation/routes/ideRoutes.ts', operation: 'commitRepo' });
    await invalidateCached(c.env as Env, repoStatusKey(projectId));
    return c.json(result);
  });

  // POST create-repo — make a clean remote repo, bind it, push the workspace.
  router.post('/projects/:projectId/create-repo', requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const body = await parseBody(c, CreateRepoBody);
    const result = await createRemoteRepo(c.env as Env, tenantId, projectId, {
      provider: body.provider, name: body.name, private: body.private, credentialId: body.credentialId,
    });
    if (!result.ok) return statusResponse(c, { error: result.error }, result.status, { source: 'presentation/routes/ideRoutes.ts', operation: 'createRemoteRepo' });
    await invalidateCached(c.env as Env, repoStatusKey(projectId));
    return c.json(result);
  });

  // POST enable-deploys — write the GitHub Actions deploy workflow into the repo,
  // switching this project from "build in the browser and upload" to "GitHub
  // builds every push and deploys". Returns the committed workflow so the UI can
  // show exactly what was added.
  router.post('/projects/:projectId/enable-deploys', requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const body = await parseOptionalBody(c, EnableDeploysBody);

    // Default to the repo already bound to this project: the common case needs no argument.
    const repoId = body.repoId
      ?? (await getRepoStatus(c.env as Env, tenantId, projectId)).repoId;
    if (!repoId) {
      return c.json({ error: 'Connect a GitHub repository to this project first.' }, 400);
    }

    // The runner posts back to whichever origin served this request, so a
    // preview/staging API writes a workflow pointing at itself, not production.
    const apiOrigin = new URL(c.req.url).origin;
    const result = await enableGitHubDeploys(c.env as Env, tenantId, projectId, repoId, {
      apiOrigin,
      subdomain: body.subdomain ?? null,
      distDir: body.distDir,
    });
    if (!result.ok) return statusResponse(c, { error: result.error }, result.status, { source: 'presentation/routes/ideRoutes.ts', operation: 'deploySite' });
    await invalidateCached(c.env as Env, repoStatusKey(projectId));
    const { ok: _ok, ...enabled } = result;
    return c.json(enabled);
  });

  // ---------- Package a built app as something installable ----------
  // The built `dist/` arrives exactly as it does for publishing (it is built in
  // the in-browser runtime, in the tab), so what goes into the APK is byte-for-byte
  // what was previewed and published. The packaging itself is the shared game
  // adapters — see `application/ide/packageApp.ts` for why that is reuse rather
  // than a category error.
  router.post('/projects/:projectId/package', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    const project = await loadProjectInTenant(db, tenantId, projectId, { name: projects.name });
    if (!project) return c.json({ error: 'Project not found' }, 404);
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json(WRITE_REFUSED, 403);

    const form = await c.req.formData();
    const target = String(form.get('target') ?? '');
    if (!isAppPackageTarget(target)) {
      return c.json({ error: `Unknown target. Use one of: ${APP_PACKAGE_TARGETS.join(', ')}.` }, 422);
    }

    // Text and binary halves are separated here rather than in the packager: the
    // multipart body is the only place that knows a part's content type, and a
    // PNG decoded to a string to be re-encoded later is a corrupted PNG.
    const files: Record<string, string> = {};
    const binaryFiles: Record<string, Uint8Array> = {};
    for (const [name, value] of form.entries()) {
      if (name === 'target' || name === 'description' || name === 'accent' || typeof value === 'string') continue;
      const file = value as unknown as File;
      const path = name.replace(/^\/+/, '').replace(/^dist\//, '');
      if (!path) continue;
      if (/^(?:image|font|audio|video)\//.test(file.type) || file.type === 'application/wasm') {
        binaryFiles[path] = new Uint8Array(await file.arrayBuffer());
      } else {
        files[path] = await file.text();
      }
    }

    const result = await packageAppTarget({
      env: c.env,
      db,
      bucket,
      tenantId,
      projectId,
      projectName: project.name ?? '',
      target,
      bundle: { files, binaryFiles },
      description: typeof form.get('description') === 'string' ? String(form.get('description')) : undefined,
      accent: typeof form.get('accent') === 'string' ? String(form.get('accent')) : undefined,
    });
    if (!result.ok) return statusResponse(c, { error: result.reason }, result.status, { source: 'presentation/routes/ideRoutes.ts', operation: 'uploadSite' });
    return c.json({ success: true, target, state: result.state, writtenPaths: result.writtenPaths });
  });

  // ---------- Site hosting (publish a Designer project to a subdomain) ----------

  // GET /projects/:projectId/site — current published-site record (or null).
  router.get('/projects/:projectId/site', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    return c.json({ site: await publishedSiteRecord(db, tenantId, projectId) });
  });

  // GET /projects/:projectId/deploy-targets — which deploy targets are usable now,
  // with a decline code per unavailable target (DEP-G001).
  router.get('/projects/:projectId/deploy-targets', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    return c.json({ targets: await listDeployTargets(c.env as Env, tenantId, projectId) });
  });

  // POST /projects/:projectId/publish — deploy built static assets to a subdomain.
  // Body: multipart/form-data — optional `subdomain` field + one file part per
  // asset, the part NAME being the dist-relative path (e.g. `assets/app.4f3a.js`).
  router.post('/projects/:projectId/publish', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);

    const [proj] = await db
      .select({ tenantId: projects.tenantId, name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!proj) return c.json({ error: 'Project not found' }, 404);
    if (Number(proj.tenantId) !== tenantId) return c.json({ error: 'Forbidden' }, 403);
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json(WRITE_REFUSED, 403);

    const form = await c.req.formData();

    // `preview=1`: a release beside the live one, never live (an Insights fix, PRD 33
    // §5.1.4); `prescription=<id>` records it on that fix. A person publishes it.
    if (form.get('preview') === '1') {
      const preview = await publishPreviewRelease({
        db, bucket, projectId, tenantId,
        assets: assetsFromFormData(form, ['subdomain', 'preview', 'prescription']),
      });
      if (!preview.ok) return c.json({ error: preview.error }, preview.status);
      const prescriptionId = form.get('prescription');
      // `recorded` is whether the preview landed on the fix; the release exists either way,
      // but the publish panel must not say "published for this fix" when it did not.
      const recorded = typeof prescriptionId === 'string' && prescriptionId
        ? await notePrescriptionPreview(c.env, db, { tenantId, projectId, prescriptionId, versionToken: preview.versionToken })
        : false;
      const { ok: _okPreview, ...previewBody } = preview;
      return c.json({ ...previewBody, preview: true, recorded }, 201);
    }

    // Subdomain claiming, stale-asset cleanup, the project_sites upsert and cache
    // invalidation all live in the shared core, so a browser publish and a GitHub
    // Actions deploy produce an identical site.
    const result = await publishStaticSite({
      env: c.env,
      db,
      bucket,
      projectId,
      tenantId,
      projectName: String(proj.name ?? ''),
      requestedSubdomain: form.get('subdomain') as string | null,
      assets: assetsFromFormData(form, ['subdomain']),
    });
    if (!result.ok) return c.json({ error: result.error }, result.status);

    const { ok: _ok, ...body } = result;
    return c.json(body, 201);
  });

  // ---------- Datasets (project_id = API project id, integer) ----------
  router.get('/datasets', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const raw = c.req.query('projectId');
    if (!raw) return c.json({ error: 'projectId query parameter is required' }, 400);
    const projectId = parseProjectIdInt(raw);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    return c.json(await datasetViewsForProject(db, projectId, LIST_ROW_CAP));
  });

  router.get('/datasets/:id', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const row = await datasetViewById(db, c.req.param('id'));
    if (!row || !(await projectInTenant(db, tenantId, Number(row.project_id)))) return c.json({ error: 'Dataset not found' }, 404);
    return c.json(row);
  });

  router.get('/datasets/:id/download', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const [row] = await db
      .select({ r2Key: ideDatasets.r2Key, status: ideDatasets.status, projectId: ideDatasets.projectId })
      .from(ideDatasets)
      .where(eq(ideDatasets.id, c.req.param('id')));
    if (!row || !(await projectInTenant(db, tenantId, Number(row.projectId)))) return c.json({ error: 'Dataset not found' }, 404);
    if (row.status !== 'ready') return c.json({ error: 'Dataset is not ready' }, 409);
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    const key = IDE_PREFIX + row.r2Key;
    const obj = await bucket.get(key);
    if (!obj) return c.json({ error: 'Dataset file not found' }, 404);
    return new Response(await obj.text(), {
      headers: { 'Content-Type': 'application/jsonl', 'Cache-Control': 'no-cache' },
    });
  });

  /**
   * PROMOTE A CANVAS DATASET INTO A FINE-TUNE CORPUS, governance and all.
   *
   * The half of the gate that had no producer. `POST /datasets/generate` synthesises
   * instruction pairs from a prompt — nobody's personal data, nothing to classify — so
   * every corpus the platform could make was, correctly, unclassified. The corpora that
   * NEED a policy are the ones made of real rows a person uploaded and then classified on
   * the board, and there was no path that carried one across: the classification stayed on
   * the canvas object and the training row never learned it existed.
   *
   * So this route takes the rows AND the classification AND the policy AND the canvas
   * object they came from, in one call, because splitting them is how a corpus ends up
   * created and classified in two steps with a train dispatched in between. Both governance
   * documents go through the contract's normalizers, so a malformed tag is DROPPED rather
   * than trusted — an unreadable `pii` silently read as `none` would turn a refusal into a
   * permission.
   */
  router.post('/datasets/import', requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, ImportDatasetBody);
    const projectId = body.projectId;
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    // The `canvas-import` source (application/dataset/sources/canvasImportSource) owns the rows
    // and the governance normalisation; buildDataset writes the JSONL, manifest and row.
    const services = datasetServicesFor(c, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const options = {
      examples: body.examples,
      capabilityPrompt: body.capabilityPrompt,
      classifications: body.classifications,
      usePolicy: body.usePolicy,
      sourceSessionId: body.sourceSessionId,
      sourceObjectId: body.sourceObjectId,
    };
    const built = await buildDataset(services, { tenantId, projectId, source: 'canvas-import', name: body.name, options });
    if (!built.ok) return c.json({ error: built.error, code: built.code, traceId: built.traceId }, buildFailureStatus(built.code));
    const dataset = await datasetViewById(db, built.datasetId);
    return c.json(dataset!, 201);
  });

  router.post('/datasets/generate', requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, GenerateDatasetBody);
    const projectId = body.projectId;
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    // The `generate` source (application/dataset/sources/generateSource) owns the gateway call;
    // buildDataset reserves the `generating` row, writes the JSONL + manifest, and marks the
    // row `ready` (or `error`). This route only streams its progress.
    const services = datasetServicesFor(c, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);

    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        const emit = (data: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        const built = await buildDataset(
          services,
          { tenantId, projectId, source: 'generate', name: body.name, options: { capabilityPrompt: body.capabilityPrompt, exampleCount: body.exampleCount } },
          { onStatus: (message) => emit({ type: 'status', message }) },
        );
        if (built.ok) {
          const dataset = await datasetViewById(db, built.datasetId);
          emit({ type: 'done', dataset });
        } else {
          emit({ type: 'error', message: built.error });
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Transfer-Encoding': 'chunked' },
    });
  });

  // ---------- Training (project_id = API project id, integer) ----------
  router.get('/training', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const raw = c.req.query('projectId');
    if (!raw) return c.json({ error: 'projectId query parameter is required' }, 400);
    const projectId = parseProjectIdInt(raw);
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const rows = await db
      .select(trainingJobRow)
      .from(ideTrainingJobs)
      .where(eq(ideTrainingJobs.projectId, projectId))
      .orderBy(desc(ideTrainingJobs.createdAt)).limit(LIST_ROW_CAP);
    return c.json(rows);
  });

  // POST /training, PUT /training/:id, /artifact, /evaluate, /notebook, /dataset: ideTrainingRoutes.ts (mounted first).

  router.get('/training/:id', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const [row] = await db.select(trainingJobRow).from(ideTrainingJobs).where(eq(ideTrainingJobs.id, c.req.param('id')));
    if (!row || !(await projectInTenant(db, tenantId, Number(row.project_id)))) return c.json({ error: 'Training job not found' }, 404);
    return c.json(row);
  });

  router.get('/training/:id/logs', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    if (!(await trainingJobInTenant(db, tenantId, c.req.param('id')))) return c.json({ error: 'Training job not found' }, 404);
    const rows = await db
      .select(trainingLogRow)
      .from(ideTrainingLogs)
      .where(eq(ideTrainingLogs.jobId, c.req.param('id')))
      .orderBy(asc(ideTrainingLogs.createdAt)).limit(LIST_ROW_CAP);
    return c.json(rows);
  });

  router.post('/training/:id/logs', requireRole(TenantRole.DEVELOPER), async (c) => {
    const body = await parseBody(c, TrainingLogBody);
    const jobId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    if (!(await trainingJobInTenant(db, tenantId, jobId))) return c.json({ error: 'Training job not found' }, 404);
    const [row] = await db
      .insert(ideTrainingLogs)
      .values({
        id: generateId(),
        jobId,
        epoch: body.epoch ?? null,
        step: body.step ?? null,
        loss: body.loss ?? null,
        message: body.message,
      })
      .returning(trainingLogRow);
    return c.json(row!, 201);
  });

  // A tail over a training job's log rows. Bounded three ways, because a job that
  // never reaches a terminal status used to keep this loop — two queries a second,
  // an unlimited log read — alive for as long as the client held the socket, and
  // that stuck job presented in the browser as "CORS error on every endpoint":
  //   • the client going away ends it (the request signal);
  //   • a hard ceiling ends it, after which the client reconnects and resumes from
  //     its own watermark;
  //   • the idle wait backs off while nothing new lands, and every read is paged,
  //     a full page going straight back for the next one.
  router.get('/training/:id/logs/stream', async (c) => {
    const jobId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    if (!(await trainingJobInTenant(db, tenantId, jobId))) return c.json({ error: 'Training job not found' }, 404);
    const signal = c.req.raw.signal;
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        let afterTimestamp = new Date(0);
        let complete = false;
        let idleMs = TRAINING_LOG_POLL_MIN_MS;
        const startedAt = Date.now();
        while (!complete && !signal.aborted && Date.now() - startedAt < TRAINING_LOG_STREAM_MAX_MS) {
          const jobRows = await db.select({ status: ideTrainingJobs.status }).from(ideTrainingJobs).where(eq(ideTrainingJobs.id, jobId));
          const currentJob = jobRows[0];
          if (!currentJob) break;
          complete = isTerminalTrainingStatus(currentJob.status);
          // Keep the watermark as the typed timestamp returned by Drizzle so the
          // comparison and the ISO wire serialization share one precise value.
          const logRows = await db
            .select(trainingLogRow)
            .from(ideTrainingLogs)
            .where(and(eq(ideTrainingLogs.jobId, jobId), gt(ideTrainingLogs.createdAt, afterTimestamp)))
            .orderBy(asc(ideTrainingLogs.createdAt))
            .limit(TRAINING_LOG_PAGE);
          for (const row of logRows) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(row)}\n\n`));
            afterTimestamp = row.created_at;
          }
          if (complete) break;
          if (logRows.length === TRAINING_LOG_PAGE) continue;
          await new Promise((r) => setTimeout(r, idleMs));
          idleMs = logRows.length > 0 ? TRAINING_LOG_POLL_MIN_MS : Math.min(idleMs * 2, TRAINING_LOG_POLL_MAX_MS);
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Transfer-Encoding': 'chunked' },
    });
  });

  // ---------- Agents (workforce registry) — ideAgentRoutes.ts, at the same paths ----------
  router.route('/', createIdeAgentRoutes());
  return router;
}
