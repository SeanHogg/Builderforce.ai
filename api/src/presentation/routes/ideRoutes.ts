/**
 * IDE (Builderforce) routes — project files, datasets, training, workforce agents.
 * Projects are the unified API projects (projects table). Project files in R2 under ide/projects/{projectId}/.
 */
import { statusResponse } from '../middleware/errorResponse';
import { Hono } from 'hono';
import { and, asc, desc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { Env, HonoEnv } from '../../env';
import { recordHit, scopedHitKey } from '../../application/counters/hitCounters';
import { type Db } from '../../infrastructure/database/connection';
import { requestDb } from '../../application/shared/dbHandle';
import {
  agentInferenceLogs,
  ideAgents,
  ideDatasets,
  ideTrainingJobs,
  ideTrainingLogs,
  projects,
} from '../../infrastructure/database/schema';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { optionalTenantId } from '../middleware/tenantContext';
import { getClientIp, getUserAgent } from '../middleware/requestClaims';
import { TenantRole } from '../../domain/shared/types';
import { mayWriteProjectFiles } from '../../application/ide/projectWriteAuthority';
import { invalidateCached, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import {
  type AgentDescriptor,
  resolveInferenceMode,
  buildAgentSystemPrompt,
  applyAgentSystem,
} from '../../application/agent/agentPrompt';
import { recallAgentKnowledge, ingestAgentKnowledge } from '../../application/agent/agentKnowledge';
import {
  importRepoToWorkspace,
  commitWorkspaceToRepo,
  createRemoteRepo,
  getRepoStatus,
  enableGitHubDeploys,
} from '../../application/ide/repoBridge';
import { PUBLIC_LIST_CACHE_KEY } from '../../application/workforce/agentDirectory';
import { publicAgentScope } from '../../application/marketplace/publicAgentScope';
import { completeJson } from '../../application/llm/completeJson';
import { parseBody, parseOptionalBody, z, zNonEmptyString, zOptionalString, zPositiveInt } from './requestBody';
import {
  ideProxy,
  readProxyChoice,
  newTraceId,
  type ChatCompletionRequest,
} from '../../application/llm/LlmProxyService';
import { logTrace, logStreamedTrace } from '../../application/llm/traceLogger';
import { evaluateFinetuneOutputs } from '../../application/finetune/evaluateFinetune';
import { tenantProxyForPlan } from '../../application/llm/tenantProxy';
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
import { validateLoRASafetensors } from '../../domain/training/loraArtifact';
// The dataset-use gate. Training is the one use that cannot be undone, so the boundary
// that dispatches it is the boundary that has to ask. See its own header.
import { evaluateTrainingDataset, trainingGateBody } from '../../application/finetune/trainingDatasetGate';
import { normalizeClassifications, normalizeUsePolicy } from '@builderforce/creation-canvas-contract';
import { wildcardPath } from '@builderforce/hono-wildcard-path';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { errorMessageOf } from '../../domain/shared/errors';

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
 */
/** Ceiling on one promoted corpus. Well above any board a person assembles by hand and
 *  well below a payload that would time the Worker out mid-write; `POST /datasets/generate`
 *  caps itself at 200 for the same reason. */
const MAX_IMPORTED_EXAMPLES = 5_000;

const datasetRow = {
  id: ideDatasets.id,
  project_id: ideDatasets.projectId,
  name: ideDatasets.name,
  description: ideDatasets.description,
  capability_prompt: ideDatasets.capabilityPrompt,
  r2_key: ideDatasets.r2Key,
  example_count: ideDatasets.exampleCount,
  status: ideDatasets.status,
  // GOVERNANCE (0936). Served so the IDE surface can show what a corpus is allowed to be
  // BEFORE somebody presses train, rather than discovering it in a 403.
  classifications: ideDatasets.classifications,
  use_policy: ideDatasets.usePolicy,
  source_session_id: ideDatasets.sourceSessionId,
  source_object_id: ideDatasets.sourceObjectId,
  created_at: ideDatasets.createdAt,
  updated_at: ideDatasets.updatedAt,
};

const trainingJobRow = {
  id: ideTrainingJobs.id,
  project_id: ideTrainingJobs.projectId,
  dataset_id: ideTrainingJobs.datasetId,
  base_model: ideTrainingJobs.baseModel,
  lora_rank: ideTrainingJobs.loraRank,
  epochs: ideTrainingJobs.epochs,
  batch_size: ideTrainingJobs.batchSize,
  learning_rate: ideTrainingJobs.learningRate,
  status: ideTrainingJobs.status,
  current_epoch: ideTrainingJobs.currentEpoch,
  current_loss: ideTrainingJobs.currentLoss,
  r2_artifact_key: ideTrainingJobs.r2ArtifactKey,
  error_message: ideTrainingJobs.errorMessage,
  eval_score: ideTrainingJobs.evalScore,
  eval_code_correctness: ideTrainingJobs.evalCodeCorrectness,
  eval_reasoning_quality: ideTrainingJobs.evalReasoningQuality,
  eval_hallucination_rate: ideTrainingJobs.evalHallucinationRate,
  eval_details: ideTrainingJobs.evalDetails,
  evaluated_at: ideTrainingJobs.evaluatedAt,
  created_at: ideTrainingJobs.createdAt,
  updated_at: ideTrainingJobs.updatedAt,
};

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

/** Complete workforce-agent wire projection. Keep the established snake_case API
 * keys while letting Drizzle own every column mapping (including ISO timestamps). */
const agentRow = {
  id: ideAgents.id,
  tenant_id: ideAgents.tenantId,
  project_id: ideAgents.projectId,
  job_id: ideAgents.jobId,
  name: ideAgents.name,
  builtin_kind: ideAgents.builtinKind,
  role_keys: ideAgents.roleKeys,
  title: ideAgents.title,
  bio: ideAgents.bio,
  skills: ideAgents.skills,
  base_model: ideAgents.baseModel,
  status: ideAgents.status,
  hire_count: ideAgents.hireCount,
  runtime_support: ideAgents.runtimeSupport,
  preferred_runtime: ideAgents.preferredRuntime,
  runtime_surface: ideAgents.runtimeSurface,
  psychometric: ideAgents.psychometric,
  price_cents: ideAgents.priceCents,
  pricing_model: ideAgents.pricingModel,
  price_unit: ideAgents.priceUnit,
  eval_score: ideAgents.evalScore,
  published: ideAgents.published,
  lora_rank: ideAgents.loraRank,
  r2_artifact_key: ideAgents.r2ArtifactKey,
  resume_md: ideAgents.resumeMd,
  package_version: ideAgents.packageVersion,
  mamba_state: ideAgents.mambaState,
  inference_mode: ideAgents.inferenceMode,
  request_count: ideAgents.requestCount,
  last_used_at: ideAgents.lastUsedAt,
  created_at: ideAgents.createdAt,
  updated_at: ideAgents.updatedAt,
} as const;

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

type DatasetExample = { instruction: string; input: string; output: string };

/** The rows a generated dataset keeps: objects with a non-empty instruction and output. */
function readDatasetExamples(value: unknown): DatasetExample[] | null {
  if (!Array.isArray(value)) return null;
  return value
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({
      instruction: String(item['instruction'] ?? ''),
      input: String(item['input'] ?? ''),
      output: String(item['output'] ?? ''),
    }))
    .filter((ex) => ex.instruction.length > 0 && ex.output.length > 0);
}

// ── Body schemas ───────────────────────────────────────────────────────────────
// `projectId` arrives as a number OR a numeric string from the different IDE
// clients; both read as the same positive integer (the rule `parseProjectIdInt`
// applies to the path param).
const zProjectId = z.union([zPositiveInt, z.string().trim().regex(/^[1-9]\d*$/)]).transform(Number);
/** A key that must be PRESENT (`z.unknown()` alone admits an absent key). */
const zPresent = z.unknown().refine((v) => v !== undefined, { message: 'Required' });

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
const CreateTrainingBody = z.object({
  projectId: zProjectId,
  datasetId: zOptionalString,
  baseModel: zNonEmptyString,
  loraRank: z.number().int().positive().optional(),
  epochs: z.number().int().positive().optional(),
  batchSize: z.number().int().positive().optional(),
  learningRate: z.number().positive().optional(),
});
const UpdateTrainingBody = z.object({
  status: z.string().optional(),
  currentEpoch: z.number().optional(),
  currentLoss: z.number().optional(),
  r2ArtifactKey: z.string().optional(),
  errorMessage: z.string().optional(),
});
const TrainingLogBody = z.object({
  epoch: z.number().optional(),
  step: z.number().optional(),
  loss: z.number().optional(),
  message: zNonEmptyString,
});
const PublishAgentBody = z.object({
  project_id: zProjectId,
  job_id: z.string().optional(),
  name: zNonEmptyString,
  title: z.string(),
  bio: z.string(),
  skills: z.array(z.string()).optional(),
  base_model: zNonEmptyString,
  lora_rank: z.number().optional(),
  r2_artifact_key: z.string().optional(),
  resume_md: z.string().optional(),
  eval_score: z.number().optional(),
  mamba_state: z.unknown().optional(),
  package_version: z.string().optional(),
});
const MambaSnapshotBody = z.looseObject({ data: zPresent, dim: zPresent, order: zPresent, channels: zPresent, step: zPresent });
const AgentChatBody = z.object({
  messages: z.array(z.object({ role: z.string(), content: z.string() })).min(1),
  stream: z.boolean().optional(),
});
const IngestKnowledgeBody = z.object({
  text: z.string().optional(),
  documents: z.array(z.object({ name: z.string().optional(), text: z.string().optional() })).optional(),
});
const ValidateAgentBody = z.object({
  name: zNonEmptyString,
  title: z.string().optional(),
  bio: z.string().optional(),
  skills: z.union([z.array(z.string()), z.string()]).optional(),
  base_model: zNonEmptyString,
  r2_artifact_key: z.string().nullable().optional(),
  mamba_state: z.unknown().optional(),
  prompt: z.string().optional(),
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
   * objects from them. Runs AFTER `projectInTenant`, so a foreign id is still a 404.
   */
  const canWriteFiles = (
    c: { get(key: 'userId'): unknown; get(key: 'role'): unknown },
    db: Db,
    tenantId: number,
    projectId: number,
  ) => mayWriteProjectFiles(db, tenantId, c.get('userId') as string | undefined, c.get('role') as string | undefined, projectId);
  const WRITE_REFUSED = 'Writing project files requires the developer role, or edit access to a canvas linked to this project';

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
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json({ error: WRITE_REFUSED }, 403);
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
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json({ error: WRITE_REFUSED }, 403);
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
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json({ error: WRITE_REFUSED }, 403);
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
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json({ error: WRITE_REFUSED }, 403);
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
    if (!(await canWriteFiles(c, db, tenantId, projectId))) return c.json({ error: WRITE_REFUSED }, 403);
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
  router.post('/projects/:projectId/import', async (c) => {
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
  router.post('/projects/:projectId/commit', async (c) => {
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
  router.post('/projects/:projectId/create-repo', async (c) => {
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
  router.post('/projects/:projectId/enable-deploys', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await resolveProjectId(db, tenantId, c.req.param('projectId'));
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const body = await parseOptionalBody(c, EnableDeploysBody);

    // Default to the repo already bound to this project, so the common case
    // needs no argument at all.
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
    const rows = await db
      .select(datasetRow)
      .from(ideDatasets)
      .where(eq(ideDatasets.projectId, projectId))
      .orderBy(desc(ideDatasets.createdAt)).limit(LIST_ROW_CAP);
    return c.json(rows);
  });

  router.get('/datasets/:id', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const [row] = await db.select(datasetRow).from(ideDatasets).where(eq(ideDatasets.id, c.req.param('id')));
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
  router.post('/datasets/import', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, ImportDatasetBody);
    const projectId = body.projectId;
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);

    const examples = body.examples
      .filter((row) => row && typeof row.instruction === 'string' && typeof row.output === 'string')
      .slice(0, MAX_IMPORTED_EXAMPLES)
      .map((row) => ({ instruction: row.instruction!, input: row.input ?? '', output: row.output! }));
    if (!examples.length) return c.json({ error: 'No usable examples: each row needs an instruction and an output' }, 400);

    const id = generateId();
    const r2Key = `datasets/${String(projectId)}/${id}.jsonl`;
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Object storage is not configured' }, 503);
    await bucket.put(IDE_PREFIX + r2Key, examples.map((row) => JSON.stringify(row)).join('\n'), {
      httpMetadata: { contentType: 'application/jsonl' },
    });

    await db.insert(ideDatasets).values({
      id,
      projectId,
      name: body.name,
      // A promoted corpus has no capability prompt — it was not generated FROM one. The
      // column is NOT NULL, so it records what the corpus IS instead of inventing a prompt
      // nobody wrote.
      capabilityPrompt: body.capabilityPrompt?.trim() || `Imported from the canvas: ${body.name}`,
      r2Key,
      exampleCount: examples.length,
      status: 'ready',
      classifications: normalizeClassifications(body.classifications),
      usePolicy: normalizeUsePolicy(body.usePolicy) ?? undefined,
      sourceSessionId: body.sourceSessionId ?? null,
      sourceObjectId: body.sourceObjectId ?? null,
    });
    const [dataset] = await db.select(datasetRow).from(ideDatasets).where(eq(ideDatasets.id, id));
    return c.json(dataset!, 201);
  });

  router.post('/datasets/generate', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, GenerateDatasetBody);
    const projectId = body.projectId;
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const id = generateId();
    const exampleCount = Math.min(body.exampleCount ?? 50, 200);
    await db.insert(ideDatasets).values({
      id,
      projectId,
      name: body.name,
      capabilityPrompt: body.capabilityPrompt,
      r2Key: '',
      status: 'generating',
    });

    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        const emit = (data: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        try {
          emit({ type: 'status', message: `Generating ${exampleCount} examples` });
          if (!c.env.OPENROUTER_API_KEY) {
            emit({ type: 'error', message: 'OPENROUTER_API_KEY not configured' });
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
            return;
          }
          // Dataset generation is the tenant's own training work → prefer their
          // connected BYO account (connected flagship leads), else the operator pool.
          const { proxy: service } = await tenantProxyForPlan(c.env, c.get('tenantId') as number);
          const systemPrompt = `You are an expert AI trainer. Generate instruction-tuning examples. Return ONLY a valid JSON array of objects: {"instruction":"...","input":"...","output":"..."}. No other text.`;
          const userPrompt = `Generate ${exampleCount} diverse examples for: ${body.capabilityPrompt}. Return ONLY the JSON array.`;
          const datasetTraceId = newTraceId();
          const generated = await completeJson(
            { kind: 'proxy', proxy: service },
            { system: systemPrompt, user: userPrompt, maxTokens: 4096, useCase: 'dataset_generation', traceId: datasetTraceId },
            readDatasetExamples,
          );
          // Diagnostic trace for dataset generation (surface `dataset-gen`) so training-
          // data synthesis is attributable in the superadmin trace view alongside chat.
          const traced = generated.result ?? null;
          if (traced) {
            logTrace(c.env, c.executionCtx, {
              traceId: datasetTraceId, surface: 'dataset-gen',
              tenantId: optionalTenantId(c),
              userId: c.get('userId') ?? null,
              result: traced, streamed: false,
              requestIp: getClientIp(c),
              origin: c.req.header('Origin') ?? null,
              userAgent: getUserAgent(c),
              requestBody: { system: systemPrompt, user: userPrompt, max_tokens: 4096 },
              responseBody: null, errorMessage: null,
            });
          }
          if (!generated.ok) {
            throw new Error(generated.reason === 'gateway'
              ? `Dataset generation failed: ${generated.detail}`
              : 'AI response did not contain a valid JSON array');
          }
          const examples = generated.value;
          const jsonl = examples.map(ex => JSON.stringify(ex)).join('\n');
          const r2Key = `datasets/${String(projectId)}/${id}.jsonl`;
          const bucket = r2(c);
          if (bucket) await bucket.put(IDE_PREFIX + r2Key, jsonl, { httpMetadata: { contentType: 'application/jsonl' } });
          await db
            .update(ideDatasets)
            .set({ r2Key, exampleCount: examples.length, status: 'ready', updatedAt: sql`NOW()` })
            .where(eq(ideDatasets.id, id));
          const [dataset] = await db.select(datasetRow).from(ideDatasets).where(eq(ideDatasets.id, id));
          emit({ type: 'done', dataset });
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Dataset generation failed';
          await db
            .update(ideDatasets)
            .set({ status: 'error', updatedAt: sql`NOW()` })
            .where(eq(ideDatasets.id, id));
          emit({ type: 'error', message: msg });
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

  router.post('/training', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, CreateTrainingBody);
    const projectId = body.projectId;
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    // THE GOVERNANCE GATE, before the job row exists rather than before the run starts:
    // a queued job is already a decision somebody has to reverse, and a refusal recorded
    // as a failed run reads as an outage instead of a policy answer.
    if (body.datasetId) {
      const verdict = await evaluateTrainingDataset(db as never, body.datasetId);
      if (verdict.notFound) return c.json({ error: 'Dataset not found' }, 404);
      if (!verdict.allowed) return c.json(trainingGateBody(verdict), 403);
    }
    const id = generateId();
    await db.insert(ideTrainingJobs).values({
      id,
      projectId,
      datasetId: body.datasetId ?? null,
      baseModel: body.baseModel,
      loraRank: body.loraRank ?? 8,
      epochs: body.epochs ?? 3,
      batchSize: body.batchSize ?? 4,
      learningRate: body.learningRate ?? 0.0002,
    });
    await db.insert(ideTrainingLogs).values({ id: generateId(), jobId: id, message: 'Training job created' });
    const [row] = await db.select(trainingJobRow).from(ideTrainingJobs).where(eq(ideTrainingJobs.id, id));
    return c.json(row!, 201);
  });

  router.get('/training/:id', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const [row] = await db.select(trainingJobRow).from(ideTrainingJobs).where(eq(ideTrainingJobs.id, c.req.param('id')));
    if (!row || !(await projectInTenant(db, tenantId, Number(row.project_id)))) return c.json({ error: 'Training job not found' }, 404);
    return c.json(row);
  });

  router.put('/training/:id', async (c) => {
    const body = await parseBody(c, UpdateTrainingBody);
    const id = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    if (!(await trainingJobInTenant(db, tenantId, id))) return c.json({ error: 'Training job not found' }, 404);
    // COALESCE(<param>, <column>) === "leave the column alone when the field was
    // absent or null", so an omitted key is simply left out of the SET.
    const [row] = await db
      .update(ideTrainingJobs)
      .set({
        ...(body.status != null ? { status: body.status } : {}),
        ...(body.currentEpoch != null ? { currentEpoch: body.currentEpoch } : {}),
        ...(body.currentLoss != null ? { currentLoss: body.currentLoss } : {}),
        ...(body.r2ArtifactKey != null ? { r2ArtifactKey: body.r2ArtifactKey } : {}),
        ...(body.errorMessage != null ? { errorMessage: body.errorMessage } : {}),
        updatedAt: sql`NOW()`,
      })
      .where(eq(ideTrainingJobs.id, id))
      .returning(trainingJobRow);
    if (!row) return c.json({ error: 'Training job not found' }, 404);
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

  router.post('/training/:id/logs', async (c) => {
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
          complete = currentJob.status === 'completed' || currentJob.status === 'failed';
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

  router.post('/training/:id/artifact', async (c) => {
    const jobId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const [job] = await db.select({ projectId: ideTrainingJobs.projectId }).from(ideTrainingJobs).where(eq(ideTrainingJobs.id, jobId));
    if (!job || !(await projectInTenant(db, tenantId, Number(job.projectId)))) return c.json({ error: 'Training job not found' }, 404);
    const projectId = Number(job.projectId);
    const body = await c.req.arrayBuffer();
    if (!body || body.byteLength === 0) return c.json({ error: 'Empty artifact body' }, 400);
    const format = c.req.query('format') === 'safetensors' ? 'safetensors' : 'evermind-lora';
    if (format === 'safetensors') {
      try {
        validateLoRASafetensors(body);
      } catch (error) {
        return c.json({ error: error instanceof Error ? error.message : 'Invalid LoRA safetensors artifact' }, 400);
      }
    }
    const extension = format === 'safetensors' ? 'safetensors' : 'bin';
    const contentType = format === 'safetensors' ? 'application/x-safetensors' : 'application/octet-stream';
    const r2Key = `artifacts/${String(projectId)}/${jobId}/adapter.${extension}`;
    const bucket = r2(c);
    if (!bucket) return c.json({ error: 'Storage not configured' }, 503);
    await bucket.put(IDE_PREFIX + r2Key, body, {
      httpMetadata: { contentType },
      customMetadata: {
        jobId,
        projectId: String(projectId),
        format,
        filename: c.req.header('X-Artifact-Filename') ?? `adapter.${extension}`,
        baseModel: c.req.header('X-Base-Model') ?? '',
        loraRank: c.req.header('X-LoRA-Rank') ?? '',
        loraAlpha: c.req.header('X-LoRA-Alpha') ?? '',
        uploadedAt: new Date().toISOString(),
      },
    });
    await db
      .update(ideTrainingJobs)
      .set({ r2ArtifactKey: r2Key, updatedAt: sql`NOW()` })
      .where(eq(ideTrainingJobs.id, jobId));
    await db.insert(ideTrainingLogs).values({ id: generateId(), jobId, message: 'LoRA adapter uploaded: ' + r2Key });
    return c.json({ r2Key }, 201);
  });

  router.post('/training/:id/evaluate', async (c) => {
    const jobId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const [job] = await db.select(trainingJobRow).from(ideTrainingJobs).where(eq(ideTrainingJobs.id, jobId));
    if (!job || !(await projectInTenant(db, tenantId, Number(job.project_id)))) return c.json({ error: 'Training job not found' }, 404);
    let examples: { instruction: string; input: string; output: string }[] = [];
    if (job.dataset_id) {
      const [ds] = await db.select({ r2Key: ideDatasets.r2Key }).from(ideDatasets).where(eq(ideDatasets.id, job.dataset_id));
      if (ds?.r2Key) {
        const bucket = r2(c);
        const key = IDE_PREFIX + ds.r2Key;
        const obj = bucket ? await bucket.get(key) : null;
        if (obj) {
          const text = await obj.text();
          examples = text.split('\n').filter(Boolean).slice(0, 10).map(line => {
            try { return JSON.parse(line) as { instruction: string; input: string; output: string }; } catch { return null; }
          }).filter((ex): ex is { instruction: string; input: string; output: string } => ex !== null);
        }
      }
    }
    const service = ideProxy(c.env);
    const modelOutputs: string[] = [];
    if (c.env.OPENROUTER_API_KEY && examples.length > 0) {
      for (const ex of examples) {
        try {
          const result = await service.complete({
            messages: [
              { role: 'system', content: `You are answering as a fine-tuned agent for: ${job.base_model}. Provide a high-quality output.` },
              { role: 'user', content: ex.instruction + (ex.input ? `\nContext: ${ex.input}` : '') },
            ],
            stream: false,
            max_tokens: 512,
          } as ChatCompletionRequest);
          const { content } = await readProxyChoice(result);
          modelOutputs.push(content || '(no output)');
        } catch {
          modelOutputs.push('(Error generating output)');
        }
      }
    }
    // Real AI-judge scoring against the dataset's expected outputs (replaces the
    // fabricated flat 0.85). Persist the full breakdown so it's queryable — the
    // training panel charts correctness/reasoning/hallucination instead of a log.
    const evaluated = await evaluateFinetuneOutputs(service, examples, modelOutputs);
    await db
      .update(ideTrainingJobs)
      .set({
        evalScore: evaluated.score,
        evalCodeCorrectness: evaluated.code_correctness,
        evalReasoningQuality: evaluated.reasoning_quality,
        evalHallucinationRate: evaluated.hallucination_rate,
        evalDetails: evaluated.details,
        evaluatedAt: sql`NOW()`,
        updatedAt: sql`NOW()`,
      })
      .where(eq(ideTrainingJobs.id, jobId));
    await db.insert(ideTrainingLogs).values({
      id: generateId(),
      jobId,
      message: `Evaluation complete — score: ${evaluated.score.toFixed(3)}`,
    });
    return c.json({ job_id: jobId, ...evaluated, created_at: new Date().toISOString() });
  });

  // ---------- Agents (workforce registry) ----------
  router.get('/agents', async (c) => {
    const db = requestDb(c);
    const rows = await db.select(agentRow).from(ideAgents)
      // The SAME registry `GET /api/workforce/agents` serves — one predicate, so
      // the two listings cannot disagree about what "published" means.
      .where(publicAgentScope(isNotNull(ideAgents.tenantId)))
      .orderBy(desc(ideAgents.hireCount), desc(ideAgents.createdAt)).limit(LIST_ROW_CAP);
    return c.json(rows);
  });

  router.post('/agents', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, PublishAgentBody);
    const projectId = body.project_id;
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const id = generateId();
    const skillsJson = JSON.stringify(body.skills ?? []);
    const hasLora = !!body.r2_artifact_key;
    const hasMamba = !!body.mamba_state;
    const inferenceMode = hasLora && hasMamba ? 'hybrid' : hasLora ? 'lora' : 'base';
    const packageVersion = body.package_version ?? (hasMamba ? '2.0' : hasLora ? '1.0' : '1.0');
    const mambaStateJson = hasMamba ? JSON.stringify(body.mamba_state) : null;
    // `tenant_id` MUST be written: it is what scopes the agent to this workspace.
    // Omitting it (as this INSERT previously did) left every agent published through
    // this route with tenant_id = NULL — i.e. owned by no tenant at all.
    const [row] = await db.insert(ideAgents).values({
      id, tenantId, projectId, jobId: body.job_id ?? null, name: body.name,
      title: body.title, bio: body.bio, skills: skillsJson, baseModel: body.base_model,
      loraRank: body.lora_rank ?? null, r2ArtifactKey: body.r2_artifact_key ?? null,
      resumeMd: body.resume_md ?? null, status: 'active', hireCount: 0,
      evalScore: body.eval_score ?? null, packageVersion,
      mambaState: mambaStateJson ? JSON.parse(mambaStateJson) : null, inferenceMode,
    }).returning(agentRow);
    // Publishing a trained agent (status 'active', carries its eval_score) makes it
    // appear in the public workforce registry — drop the cached listing so the new
    // agent and its evaluation score show up immediately.
    await invalidateCached(c.env as Env, PUBLIC_LIST_CACHE_KEY);
    return c.json(row!, 201);
  });

  router.get('/agents/:id', async (c) => {
    const db = requestDb(c);
    const [row] = await db.select(agentRow).from(ideAgents)
      .where(publicAgentScope(eq(ideAgents.id, c.req.param('id')), isNotNull(ideAgents.tenantId)))
      .limit(1);
    if (!row) return c.json({ error: 'Agent not found' }, 404);
    return c.json(row);
  });

  router.get('/agents/:id/package', async (c) => {
    const agentId = c.req.param('id');
    const db = requestDb(c);
    const [agent] = await db.select(agentRow).from(ideAgents)
      .where(publicAgentScope(eq(ideAgents.id, agentId), isNotNull(ideAgents.tenantId)))
      .limit(1);
    if (!agent) return c.json({ error: 'Agent not found' }, 404);
    // Buffered, not awaited per request: a pull of a public package is a read, and the
    // usage counter is applied by the `hit-counters` sweep (request_count + last_used_at).
    await recordHit(c.env as Env, db, 'agent.package', scopedHitKey(Number(agent.tenant_id), agentId));
    const skills: string[] = Array.isArray(agent.skills) ? agent.skills : JSON.parse(typeof agent.skills === 'string' ? agent.skills : '[]');
    const mambaState = agent.mamba_state ?? null;
    const version = mambaState ? '2.0' : '1.0';
    const basePkg = {
      platform: 'builderforce.ai' as const,
      name: agent.name as string,
      title: agent.title as string,
      bio: agent.bio as string,
      skills,
      base_model: agent.base_model as string,
      lora_config: { rank: (agent.lora_rank as number) ?? 8, alpha: ((agent.lora_rank as number) ?? 8) * 2, target_modules: ['q_proj', 'v_proj'] },
      training_job_id: agent.job_id as string | undefined,
      r2_artifact_key: agent.r2_artifact_key as string | undefined,
      resume_md: agent.resume_md as string | undefined,
      created_at: agent.created_at.toISOString(),
    };
    const pkg = mambaState
      ? { version: '2.0' as const, ...basePkg, mamba_state: mambaState }
      : { version: '1.0' as const, ...basePkg };
    const safeName = (agent.name as string).replace(/\s+/g, '-').toLowerCase().replace(/[^\w-]/g, '').replace(/^-+|-+$/g, '') || 'agent';
    c.header('Content-Disposition', `attachment; filename="${safeName}-package.json"`);
    return c.json(pkg);
  });

  router.get('/agents/:id/mamba-state', async (c) => {
    const db = requestDb(c);
    const [agent] = await db.select({ mamba_state: ideAgents.mambaState, package_version: ideAgents.packageVersion })
      .from(ideAgents)
      .where(publicAgentScope(eq(ideAgents.id, c.req.param('id')), isNotNull(ideAgents.tenantId)))
      .limit(1);
    if (!agent) return c.json({ error: 'Agent not found' }, 404);
    if (!agent.mamba_state) return c.json({ error: 'No mamba state stored for this agent' }, 404);
    return c.json(agent.mamba_state);
  });

  router.put('/agents/:id/mamba-state', async (c) => {
    const agentId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    // Owner-only write: an agent's brain state may only be overwritten by the tenant
    // whose project owns it (reads stay marketplace-public for hiring/inference).
    const [owner] = await db
      .select({ projectId: ideAgents.projectId })
      .from(ideAgents)
      .where(and(eq(ideAgents.id, agentId), eq(ideAgents.tenantId, tenantId)))
      .limit(1);
    if (!owner || !(await projectInTenant(db, tenantId, Number(owner.projectId)))) return c.json({ error: 'Agent not found' }, 404);
    const snapshot = await parseBody(c, MambaSnapshotBody);
    const [row] = await db.update(ideAgents).set({
      mambaState: snapshot,
      packageVersion: '2.0',
      inferenceMode: sql`CASE WHEN ${ideAgents.r2ArtifactKey} IS NOT NULL THEN 'hybrid' ELSE 'lora' END`,
      updatedAt: new Date(),
    }).where(and(eq(ideAgents.id, agentId), eq(ideAgents.tenantId, tenantId))).returning({
      id: ideAgents.id,
      package_version: ideAgents.packageVersion,
      inference_mode: ideAgents.inferenceMode,
    });
    if (!row) return c.json({ error: 'Agent not found' }, 404);
    return c.json({ ok: true, agent_id: agentId, package_version: row.package_version, inference_mode: row.inference_mode });
  });

  router.post('/agents/:id/chat', async (c) => {
    const agentId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, AgentChatBody);
    if (!c.env.OPENROUTER_API_KEY?.trim()) {
      return c.json({ error: 'LLM not configured' }, 503);
    }
    const [agent] = await db.select(agentRow).from(ideAgents)
      .where(publicAgentScope(eq(ideAgents.id, agentId), isNotNull(ideAgents.tenantId)))
      .limit(1);
    if (!agent) return c.json({ error: 'Agent not found' }, 404);

    // Recall grounded context from the agent's ingested proprietary knowledge,
    // keyed on the latest user message. '' when the agent has no knowledge or
    // nothing is relevant (read-through cached; invalidated on re-ingest).
    const latestUser = [...body.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const recalledContext = await recallAgentKnowledge(c.env, db, tenantId, agentId, latestUser);
    const descriptor: AgentDescriptor = {
      name: agent.name as string,
      title: agent.title as string,
      bio: agent.bio as string,
      skills: agent.skills as string[] | string | null,
      r2_artifact_key: agent.r2_artifact_key as string | null,
      mamba_state: agent.mamba_state,
      recalledContext,
    };
    const inferenceMode = (agent.inference_mode as string) ?? resolveInferenceMode(descriptor);
    const baseMessages = body.messages.map((m) => ({ role: m.role as 'system' | 'user' | 'assistant', content: m.content }));
    // Persona + recalled-knowledge + Mamba-memory system prompt is built by the
    // shared lowering (same helper as validate / the gateway).
    const messages = applyAgentSystem(baseMessages, buildAgentSystemPrompt(descriptor));

    const logId = generateId();
    const startMs = Date.now();
    // Workforce/hired-agent inference is the tenant's agent doing its job → run on the
    // tenant's connected BYO account when present (connected flagship leads), else the
    // operator pool. No explicit model here, so complete() seeds the BYO flagship.
    const { proxy: service } = await tenantProxyForPlan(c.env, tenantId);
    let status = 'ok';
    let errorMessage: string | null = null;
    const traceId = newTraceId();
    try {
      const streamed = body.stream !== false;
      const result = await service.complete({ messages, stream: streamed }, undefined, traceId);
      const latencyMs = Date.now() - startMs;
      // Diagnostic trace for workforce/hired-agent inference (surface `agent`) so these
      // runs are as observable in the superadmin trace view as gateway/IDE-chat traffic
      // — the `agent_inference_logs` row above is the product metric, this is the raw
      // model/vendor/attempt telemetry keyed to the same traceId.
      // A streamed turn is written ONCE at stream end with its tokens and completion
      // body (the shared tee); a non-streamed one (null source) is written now.
      const tracedStream = logStreamedTrace(c.env, c.executionCtx, {
        traceId, surface: 'agent',
        tenantId: optionalTenantId(c),
        userId: c.get('userId') ?? null,
        result, streamed,
        requestIp: getClientIp(c),
        origin: c.req.header('Origin') ?? null,
        userAgent: getUserAgent(c),
        requestBody: { agentId, messages, stream: streamed } as unknown as Record<string, unknown>,
        responseBody: null, errorMessage: null,
      }, streamed ? result.response.body : null);
      await db.insert(agentInferenceLogs).values({
        id: logId,
        agentId,
        modelRef: 'builderforce/workforce-' + agentId,
        latencyMs,
        status,
        inferenceMode,
        createdAt: sql`NOW()`,
      });
      await db.update(ideAgents).set({ requestCount: sql`${ideAgents.requestCount} + 1`, lastUsedAt: new Date() }).where(and(
        eq(ideAgents.id, agentId),
        eq(ideAgents.tenantId, Number(agent.tenant_id)),
      ));
      if (!result.response.body) return c.json({ error: 'No stream body' }, 502);
      const responseStream = tracedStream ?? result.response.body;
      return new Response(responseStream, {
        headers: {
          'Content-Type': body.stream !== false ? 'text/event-stream' : 'application/json',
          'Cache-Control': 'no-cache',
          'X-Inference-Mode': inferenceMode,
        },
      });
    } catch (err) {
      status = 'error';
      errorMessage = errorMessageOf(err);
      await db.insert(agentInferenceLogs).values({
        id: logId,
        agentId,
        modelRef: 'builderforce/workforce-' + agentId,
        latencyMs: Date.now() - startMs,
        status,
        errorMessage,
        inferenceMode,
        createdAt: sql`NOW()`,
      });
      return c.json({ error: errorMessage }, 502);
    }
  });

  // ── Knowledge ingestion ──────────────────────────────────────────────────
  // Ingest proprietary documents for a published agent: chunk → store → make
  // recallable at inference (grounded context). Replace semantics — re-ingesting
  // supersedes the agent's prior knowledge set. Body: { text?, documents?[] }.
  router.post('/agents/:id/ingest', async (c) => {
    const agentId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const [agent] = await db
      .select({ projectId: ideAgents.projectId })
      .from(ideAgents)
      .where(and(eq(ideAgents.id, agentId), eq(ideAgents.tenantId, tenantId)))
      .limit(1);
    if (!agent || !(await projectInTenant(db, tenantId, Number(agent.projectId)))) return c.json({ error: 'Agent not found' }, 404);
    const body = await parseBody(c, IngestKnowledgeBody);
    const docs = [
      ...(body.text?.trim() ? [{ text: body.text }] : []),
      ...((body.documents ?? []).filter((d): d is { name?: string; text: string } => Boolean(d?.text?.trim()))),
    ];
    if (docs.length === 0) return c.json({ error: 'text or documents required' }, 400);
    const chunks = await ingestAgentKnowledge(c.env, db, tenantId, agentId, docs);
    return c.json({ chunks });
  });

  // ── Pre-publish validation ───────────────────────────────────────────────
  // A user validates a freshly-trained model by CALLING it via API before it can
  // be published to the Workforce Registry. Runs one non-streaming test inference
  // against the CANDIDATE descriptor (no agent row required yet) and returns the
  // sample output + latency + resolved inference mode. The publish UI gates the
  // "Publish" button on a successful response here. Uses the SAME persona/memory
  // prompt builder as the live chat endpoint, so a green validate predicts live
  // behaviour rather than testing a different code path.
  router.post('/agents/validate', async (c) => {
    const body = await parseBody(c, ValidateAgentBody);
    if (!c.env.OPENROUTER_API_KEY?.trim()) return c.json({ ok: false, error: 'LLM not configured' }, 503);

    const descriptor: AgentDescriptor = {
      name: body.name,
      title: body.title ?? '',
      bio: body.bio ?? '',
      skills: body.skills ?? [],
      r2_artifact_key: body.r2_artifact_key ?? null,
      mamba_state: body.mamba_state,
    };
    const inferenceMode = resolveInferenceMode(descriptor);
    const prompt = body.prompt?.trim() || 'In one sentence, introduce yourself and your single strongest skill.';
    const messages = applyAgentSystem([{ role: 'user', content: prompt }], buildAgentSystemPrompt(descriptor));

    const startMs = Date.now();
    try {
      const result = await ideProxy(c.env).complete({ messages, stream: false });
      const latencyMs = Date.now() - startMs;
      const sample = (await readProxyChoice(result)).content;
      // The validation RAN; an empty/failed model response is a validation result
      // (ok:false), not a transport error — return 200 so the client reads it
      // uniformly and the publish gate stays closed.
      if (!sample) return c.json({ ok: false, error: 'Model returned an empty response', latency_ms: latencyMs });
      return c.json({
        ok: true,
        inference_mode: inferenceMode,
        latency_ms: latencyMs,
        model_ref: 'builderforce/workforce-candidate',
        sample,
      });
    } catch (err) {
      return c.json({ ok: false, error: errorMessageOf(err) });
    }
  });

  return router;
}
