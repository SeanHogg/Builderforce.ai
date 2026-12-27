/**
 * IDE training-job write routes — mounted at `/api/ide` BEFORE `ideRoutes`
 * (docs/specs/own-model.md §4, Train + Artifact upload). Auth is per route, because two of
 * them also admit a notebook's job token (presentation/middleware/trainJobTokenAuth.ts).
 * The read routes (list, get, logs, log stream) stay in `ideRoutes`.
 *
 *   POST /training                       createTrainingJob (method × format × executor, base, governance gate)  (developer)
 *   PUT  /training/:id                   progress / end of run; a terminal update with `metrics`
 *                                        emits the own_model.train span            (session or job token)
 *   POST /training/:id/artifact          multipart `files` → storeJobArtifact → storeArtifact  (developer)
 *   POST /training/:id/evaluate          evaluateArtifact on the job's output artifact          (developer)
 *   GET  /training/:id/notebook          the notebook executor's .ipynb (job token embedded)  (developer)
 *   GET  /training/:id/dataset[?split=]  the job's dataset JSONL   (session or job token, Authorization header only)
 *
 * Thin: parse → use case (application/training, application/modelArtifacts) → status.
 */
import { Hono, type Context } from 'hono';
import { TRAIN_EXECUTORS, type TrainExecutorId } from '@builderforce/model-artifact';
import type { Env, HonoEnv } from '../../env';
import { TenantRole } from '../../domain/shared/types';
import { requestDb } from '../../application/shared/dbHandle';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { trainJobTokenOrSession } from '../middleware/trainJobTokenAuth';
import { projectInTenant } from '../../application/project/projectOwnership';
import { modelArtifactServices } from '../../application/modelArtifacts/modelArtifactServices';
import { evaluateArtifact } from '../../application/modelArtifacts/evaluateArtifact';
import { trainingGateBody } from '../../application/finetune/trainingDatasetGate';
import { createTrainingJob } from '../../application/training/createTrainingJob';
import { recordTrainingUpdate } from '../../application/training/recordTrainingUpdate';
import { storeJobArtifact } from '../../application/training/storeJobArtifact';
import { readJobDataset } from '../../application/training/readJobDataset';
import { TRAINING_JOB_STATUSES, type TrainingJobStatus } from '../../application/training/trainingJobPorts';
import { readTrainingJobView } from '../../application/training/trainingJobView';
import {
  createTrainingJobDeps,
  readJobDatasetDeps,
  recordTrainingUpdateDeps,
  storeJobArtifactDeps,
  trainingJobs,
} from '../../application/training/trainingServices';
import { mintTrainJobToken } from '../../application/training/trainJobToken';
import { buildTrainingNotebook } from '../../application/training/notebook/buildTrainingNotebook';
import { downloadResponse } from '../../application/export/exportDownload';
import { InternalError } from '../../domain/shared/errors';
import { evaluateFailureStatus, evaluationBody } from './modelEvalHttp';
import { artifactUploadFiles, readArtifactForm } from './artifactUploadForm';
import { ARTIFACT_FORMAT_IDS, ARTIFACT_STORAGE_NOT_CONFIGURED, TRAIN_METHOD_IDS } from './artifactHttp';
import { parseBody, z, zNonEmptyString, zOptionalString, zProjectId } from './requestBody';

const EXECUTOR_IDS = TRAIN_EXECUTORS.map((e) => e.id) as [TrainExecutorId, ...TrainExecutorId[]];
const STATUS_IDS = TRAINING_JOB_STATUSES as unknown as [TrainingJobStatus, ...TrainingJobStatus[]];
/** Flat measured scalars; the use case keeps only the train stage's registry keys. */
const MAX_METRIC_KEYS = 32;

const CreateTrainingBody = z.object({
  projectId: zProjectId,
  datasetId: zOptionalString,
  baseModel: zNonEmptyString,
  baseRevision: z.string().trim().max(100).optional(),
  method: z.enum(TRAIN_METHOD_IDS).optional(),
  executor: z.enum(EXECUTOR_IDS).optional(),
  format: z.enum(ARTIFACT_FORMAT_IDS).optional(),
  baseArtifactId: z.string().trim().uuid().optional(),
  loraRank: z.number().int().positive().optional(),
  epochs: z.number().int().positive().optional(),
  batchSize: z.number().int().positive().optional(),
  learningRate: z.number().positive().optional(),
});
const UpdateTrainingBody = z.object({
  status: z.enum(STATUS_IDS).optional(),
  currentEpoch: z.number().optional(),
  currentLoss: z.number().optional(),
  errorMessage: z.string().max(2000).optional(),
  metrics: z.record(z.string(), z.union([z.number(), z.string().max(200), z.boolean()]))
    .refine((o) => Object.keys(o).length <= MAX_METRIC_KEYS, { message: `at most ${MAX_METRIC_KEYS} metrics` })
    .optional(),
});
const SplitQuery = z.enum(['train', 'eval']).optional();

const JOB_NOT_FOUND = { error: 'Training job not found' } as const;

const tenantOf = (c: Context<HonoEnv>) => c.get('tenantId') as number;

export function createIdeTrainingRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.post('/training', authMiddleware, requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = tenantOf(c);
    const body = await parseBody(c, CreateTrainingBody);
    if (!(await projectInTenant(db, tenantId, body.projectId))) return c.json({ error: 'Project not found' }, 404);
    const result = await createTrainingJob(createTrainingJobDeps(db), {
      tenantId,
      projectId: body.projectId,
      datasetId: body.datasetId ?? null,
      baseModel: body.baseModel,
      baseRevision: body.baseRevision ?? null,
      ...(body.method ? { method: body.method } : {}),
      ...(body.executor ? { executor: body.executor } : {}),
      ...(body.format ? { format: body.format } : {}),
      baseArtifactId: body.baseArtifactId ?? null,
      ...(body.loraRank !== undefined ? { loraRank: body.loraRank } : {}),
      ...(body.epochs !== undefined ? { epochs: body.epochs } : {}),
      ...(body.batchSize !== undefined ? { batchSize: body.batchSize } : {}),
      ...(body.learningRate !== undefined ? { learningRate: body.learningRate } : {}),
    });
    if (!result.ok) {
      if (result.code === 'dataset_not_found') return c.json({ error: result.reason }, 404);
      if (result.code === 'dataset_use_not_permitted') return c.json(trainingGateBody(result.verdict), 403);
      return c.json({ error: result.reason, code: result.code }, 422);
    }
    return c.json((await readTrainingJobView(db, result.jobId))!, 201);
  });

  router.put('/training/:id', trainJobTokenOrSession(), requireRole(TenantRole.DEVELOPER), async (c) => {
    const body = await parseBody(c, UpdateTrainingBody);
    const db = requestDb(c);
    const result = await recordTrainingUpdate(recordTrainingUpdateDeps(db), {
      tenantId: tenantOf(c),
      jobId: c.req.param('id'),
      patch: {
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.currentEpoch !== undefined ? { currentEpoch: body.currentEpoch } : {}),
        ...(body.currentLoss !== undefined ? { currentLoss: body.currentLoss } : {}),
        ...(body.errorMessage !== undefined ? { errorMessage: body.errorMessage } : {}),
      },
      metrics: body.metrics ?? null,
    });
    if (!result.ok) return c.json(JOB_NOT_FOUND, 404);
    return c.json((await readTrainingJobView(db, c.req.param('id')))!);
  });

  /** The browser trainer's output: multipart `files` (model.evermind + tokenizer.json), through storeArtifact. */
  router.post('/training/:id/artifact', authMiddleware, requireRole(TenantRole.DEVELOPER), async (c) => {
    const deps = storeJobArtifactDeps(c.env as Env, requestDb(c));
    if (!deps) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const form = await readArtifactForm(c);
    if (!form) return c.json({ error: 'multipart/form-data body with the artifact files is required' }, 400);
    const result = await storeJobArtifact(deps, {
      tenantId: tenantOf(c),
      jobId: c.req.param('id'),
      files: await artifactUploadFiles(form),
      createdBy: (c.get('userId') as string | undefined) ?? null,
    });
    if (!result.ok) {
      if (result.code === 'job_not_found') return c.json(JOB_NOT_FOUND, 404);
      if (result.code === 'storage_failed') throw new InternalError('The artifact could not be stored');
      return c.json({ error: result.reason, code: result.code, ...('traceId' in result ? { traceId: result.traceId } : {}) }, 400);
    }
    return c.json({ artifactId: result.artifact.id, artifact: result.artifact.manifest, r2Key: result.artifact.r2Prefix }, 201);
  });

  router.post('/training/:id/evaluate', authMiddleware, requireRole(TenantRole.DEVELOPER), async (c) => {
    const jobId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = tenantOf(c);
    const jobs = trainingJobs(db);
    const job = await jobs.findForTenant(tenantId, jobId);
    if (!job) return c.json(JOB_NOT_FOUND, 404);
    // Own Model eval (application/modelArtifacts/evaluateArtifact): the job's stored artifact,
    // LOADED and scored on its dataset's held-out split. Nothing is written onto the job.
    if (!job.outputArtifactId) return c.json({ error: 'This job has no stored artifact to evaluate yet', code: 'no_artifact' }, 409);
    if (!job.datasetId) return c.json({ error: 'This job has no dataset to evaluate against', code: 'no_dataset' }, 409);
    const services = modelArtifactServices(c.env as Env, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const result = await evaluateArtifact(services.evaluate, { tenantId, artifactId: job.outputArtifactId, datasetId: job.datasetId });
    if (!result.ok) return c.json({ error: result.reason, code: result.code, traceId: result.traceId }, evaluateFailureStatus(result.code));
    await jobs.appendLog(jobId, result.status === 'needs-client-eval'
      ? `Evaluation needs a ${result.engine} client (eval rows: ${result.evalRows})`
      : `Evaluation ${result.summary.scored ? 'complete' : 'could not score any row'} — ${result.summary.rows} held-out rows on ${result.summary.engine}`);
    return c.json(evaluationBody(result, { job_id: jobId }));
  });

  /**
   * The notebook executor: a Kaggle/Colab `.ipynb` for this job, carrying a 24 h job token. The
   * token can write the job's artifacts, so minting it takes what creating the job takes: the
   * developer role, and the job's project in the caller's tenant.
   */
  router.get('/training/:id/notebook', authMiddleware, requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = tenantOf(c);
    const db = requestDb(c);
    const jobs = trainingJobs(db);
    const job = await jobs.findForTenant(tenantId, c.req.param('id'));
    if (!job || !(await projectInTenant(db, tenantId, job.projectId))) return c.json(JOB_NOT_FOUND, 404);
    const flags = c.req.queries('optimization') ?? [];
    if (flags.length > 1 || flags.some((flag) => flag !== '1' && flag !== '0')) {
      return c.json({ error: 'optimization must be 1 or 0' }, 400);
    }
    const outputs = (c.req.query('outputs') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const jobToken = await mintTrainJobToken(c.env as Env, { tenantId, jobId: job.id });
    const built = buildTrainingNotebook({ apiBase: new URL(c.req.url).origin, job, jobToken, outputs, optimization: flags[0] === '1' });
    if (!built.ok) return c.json({ error: built.reason, code: built.code }, 409);
    // The log line names what was generated, never the token.
    await jobs.appendLog(job.id, `Notebook generated (exports: ${built.config.outputs.join(', ') || 'none'})`);
    return downloadResponse(JSON.stringify(built.notebook, null, 1), { filename: built.filename, contentType: 'application/x-ipynb+json' });
  });

  /** The job's dataset JSONL (optionally one split side) — the notebook downloads it with its job token. */
  router.get('/training/:id/dataset', trainJobTokenOrSession(), async (c) => {
    const split = SplitQuery.safeParse(c.req.query('split') || undefined);
    if (!split.success) return c.json({ error: 'split must be train or eval' }, 400);
    const deps = readJobDatasetDeps(c.env as Env, requestDb(c));
    if (!deps) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const read = await readJobDataset(deps, tenantOf(c), c.req.param('id'), split.data);
    if (!read.ok) {
      if (read.code === 'job_not_found') return c.json(JOB_NOT_FOUND, 404);
      if (read.code === 'dataset_not_ready') return c.json({ error: 'The dataset is not ready', code: read.code }, 409);
      return c.json({ error: 'This job has no dataset', code: read.code }, 404);
    }
    const suffix = split.data ? `.${split.data}` : '';
    return downloadResponse(read.jsonl, { filename: `${read.datasetId}${suffix}.jsonl`, contentType: 'application/jsonl' });
  });

  return router;
}
