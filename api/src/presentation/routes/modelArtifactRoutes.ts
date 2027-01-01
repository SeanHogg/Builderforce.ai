/**
 * Model artifact routes (docs/specs/own-model.md §4) — mounted at `/api`, auth per route.
 *
 *   POST /api/models/artifacts                 multipart upload of an artifact of ANY format
 *                                              (fields: format, license?, architecture?, adapterOf?,
 *                                              baseArtifactId? | baseHfRepo?, baseRevision?, baseFingerprint?,
 *                                              traceId?; one `files` entry per file, its filename = its path).
 *                                              Also a notebook's job token: then the artifact is that job's
 *                                              (storeJobArtifact). The 201 carries `artifactDigest`.
 *                                              A file too large for one request uses the chunked door,
 *                                              `/api/models/artifacts/uploads*` (artifactUploadRoutes.ts).
 *   GET  /api/models/artifacts                 this tenant's artifacts (cached)
 *   GET  /api/models/artifacts/:id             one artifact + manifest (cached)
 *   GET  /api/models/artifacts/:id/files/*     stream one manifest-listed file (tenant-scoped)
 *   POST /api/tenant-models/:slug/artifact     { artifactId, datasetId? } → re-point a tenant model at an
 *                                              artifact (with datasetId: the promotion gate's verdict is recorded)
 *   POST /api/models/artifacts/:id/evaluate    { datasetId, judge? } → held-out eval (cloud engine, or
 *                                              `needs-client-eval` with the engines a client may use)
 *   POST /api/models/artifacts/:id/evals       a client-run EvalSummary + transcriptDigest, checked and recorded;
 *                                              an optional full `record` (EvaluationRecord) is validated against
 *                                              the shared contract, bound to the artifact's digest and stored
 *                                              (session, or the job token of the job that produced the artifact)
 *
 * Thin: parse → use case (application/modelArtifacts) → status. The Studio publish
 * (`/api/studio/models/publish`) goes through the same `storeArtifact` + `registerArtifact`.
 */
import { Hono, type Context } from 'hono';
import { wildcardPath } from '@builderforce/hono-wildcard-path';
import { artifactBaseOf, isArtifactFormat } from '@builderforce/model-artifact';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import type { DbHandle as Db } from '../../application/shared/dbHandle';
import type { Env, HonoEnv } from '../../env';
import { InternalError } from '../../domain/shared/errors';
import { modelArtifactServices } from '../../application/modelArtifacts/modelArtifactServices';
import { ARTIFACT_STORAGE_NOT_CONFIGURED, artifactCreated, storeFailure } from './artifactHttp';
import { storeJobArtifact } from '../../application/training/storeJobArtifact';
import { storeJobArtifactDeps } from '../../application/training/trainingServices';
import { trainJobOf, trainJobTokenOrSession } from '../middleware/trainJobTokenAuth';
import { artifactUploadFiles, readArtifactForm } from './artifactUploadForm';
import { storeArtifact } from '../../application/modelArtifacts/storeArtifact';
import { registerArtifact, type RegisterArtifactResult } from '../../application/modelArtifacts/registerArtifact';
import { getArtifact, listArtifacts, readArtifactFile } from '../../application/modelArtifacts/artifactReads';
import { downloadResponse } from '../../application/export/exportDownload';
import { INVALID_TRACE_ID, parseBody, z, zNonEmptyString, zOptionalTraceId, zOptionalUuid } from './requestBody';
import { evaluateArtifact, type EvaluateArtifactDeps } from '../../application/modelArtifacts/evaluateArtifact';
import { recordClientEval } from '../../application/modelArtifacts/recordClientEval';
import { evaluatePromotion, type PromotionDecision } from '../../application/modelArtifacts/promotionGate';
import { finetuneJudge } from '../../application/finetune/evaluateFinetune';
import { tenantProxyForPlan } from '../../application/llm/tenantProxy';
import { evaluateFailureStatus, evaluationBody } from './modelEvalHttp';

const RegisterBody = z.object({ artifactId: z.string().trim().uuid(), datasetId: z.string().trim().min(1).optional() });
const EvaluateBody = z.object({ datasetId: zNonEmptyString, judge: z.boolean().optional() });
const zMs = z.number().nonnegative().optional();
const ClientEvalBody = z.object({
  datasetId: zNonEmptyString,
  summary: z.object({
    rows: z.number().int().nonnegative(),
    metrics: z.object({
      exact: z.number().optional(),
      rougeL: z.number().optional(),
      perplexity: z.number().optional(),
      judge: z.number().optional(),
    }),
    scored: z.boolean(),
    engine: zNonEmptyString,
    artifactDigest: zNonEmptyString,
  }),
  transcriptDigest: zNonEmptyString,
  optimization: z.unknown().optional(),
  rowScores: z.array(z.number()).max(10_000).optional(),
  timing: z.object({ loadMs: zMs, latencyP50Ms: zMs, latencyP95Ms: zMs, tokensPerSec: zMs }).optional(),
  // The full EvaluationRecord; its shape is the shared contract's, checked in the use case
  // (`evaluationRecordProblems`), so it passes through unshaped here.
  record: z.unknown().optional(),
});

/** The optional judge, bound only when the caller asked for it and a gateway key is configured. */
function withOptionalJudge(env: Env, tenantId: number, deps: EvaluateArtifactDeps, wanted: boolean): EvaluateArtifactDeps {
  if (!wanted || !env.OPENROUTER_API_KEY) return deps;
  return {
    ...deps,
    judge: {
      async judge(rows) {
        const { proxy } = await tenantProxyForPlan(env, tenantId);
        return finetuneJudge(proxy).judge(rows);
      },
    },
  };
}

function formText(form: FormData, key: string): string | null {
  const v = form.get(key);
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** The form fields that name an artifact id (a uuid column): absent, or a uuid — never anything else. */
const FORM_ARTIFACT_IDS = ['adapterOf', 'baseArtifactId'] as const;

/** The first artifact-id field that is present but not a uuid, or null when every one is fine. */
function badFormArtifactId(form: FormData): string | null {
  return FORM_ARTIFACT_IDS.find((key) => !zOptionalUuid.safeParse(formText(form, key)).success) ?? null;
}

function registerFailure(c: Context<HonoEnv>, result: Extract<RegisterArtifactResult, { ok: false }>) {
  if (result.code === 'register_failed') throw new InternalError('The model could not be registered');
  const status = result.code === 'optimization_veto' ? 409 : result.code === 'name_required' ? 400 : 404;
  return c.json({ error: result.reason, code: result.code }, status);
}

export function createModelArtifactRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // Storing bytes is a developer's act; a job token binds DEVELOPER (trainJobTokenAuth), a viewer gets 403.
  router.post('/models/artifacts', trainJobTokenOrSession(), requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const services = modelArtifactServices(c.env as Env, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);

    const form = await readArtifactForm(c);
    if (!form) return c.json({ error: 'multipart/form-data body is required' }, 400);
    const format = formText(form, 'format');
    if (!isArtifactFormat(format)) return c.json({ error: 'format is required and must be a known artifact format' }, 400);
    const files = await artifactUploadFiles(form);

    // A notebook's job token: the artifact is the JOB's — provenance, base and trace come from
    // the job the token names (storeJobArtifact), never from the form.
    const jobId = trainJobOf(c);
    if (jobId) {
      const jobDeps = storeJobArtifactDeps(c.env as Env, db);
      if (!jobDeps) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
      const stored = await storeJobArtifact(jobDeps, {
        ...(c.req.header('X-BuilderForce-Optimization') === '1' ? { optimization: true } : {}),
        tenantId, jobId, format, files, architecture: formText(form, 'architecture'), license: formText(form, 'license'),
      });
      if (!stored.ok) {
        if (stored.code === 'job_not_found') return c.json({ error: stored.reason, code: stored.code }, 404);
        if (stored.code === 'format_not_produced') return c.json({ error: stored.reason, code: stored.code }, 400);
        return storeFailure(c, stored);
      }
      return artifactCreated(c, stored.artifact);
    }

    const badId = badFormArtifactId(form);
    if (badId) return c.json({ error: `${badId} must be an artifact id (a uuid)`, code: 'invalid_reference' }, 400);
    const trace = zOptionalTraceId.safeParse(formText(form, 'traceId'));
    if (!trace.success) return c.json({ error: 'traceId must be 32 lowercase hex digits', code: INVALID_TRACE_ID }, 400);
    const result = await storeArtifact(services.store, {
      tenantId,
      format,
      files,
      createdBy: (c.get('userId') as string | undefined) ?? null,
      architecture: formText(form, 'architecture'),
      base: artifactBaseOf({
        baseArtifactId: formText(form, 'baseArtifactId'),
        baseHfRepo: formText(form, 'baseHfRepo'),
        baseRevision: formText(form, 'baseRevision'),
        baseFingerprint: formText(form, 'baseFingerprint'),
      }),
      adapterOf: formText(form, 'adapterOf'),
      license: formText(form, 'license'),
      traceId: trace.data ?? null,
    });
    if (!result.ok) return storeFailure(c, result);
    return artifactCreated(c, result.artifact);
  });

  router.get('/models/artifacts', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const services = modelArtifactServices(c.env as Env, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    return c.json({ artifacts: await listArtifacts(c.env as Env, services.store.repo, tenantId, services.evals) });
  });

  router.get('/models/artifacts/:id', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const services = modelArtifactServices(c.env as Env, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const artifact = await getArtifact(c.env as Env, services.store.repo, tenantId, c.req.param('id'));
    return artifact ? c.json({ artifact }) : c.json({ error: 'Artifact not found' }, 404);
  });

  router.get('/models/artifacts/:id/files/*', authMiddleware, async (c) => {
    const tenantId = c.get('tenantId') as number;
    const services = modelArtifactServices(c.env as Env, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const read = await readArtifactFile(services.store, tenantId, c.req.param('id'), wildcardPath(c));
    if (!read.ok) return read.code === 'invalid_path' ? c.json({ error: 'Invalid file path' }, 400) : c.json({ error: 'File not found' }, 404);
    return downloadResponse(read.blob.body, {
      filename: read.path.split('/').pop() ?? read.path,
      contentType: read.blob.contentType ?? 'application/octet-stream',
      // An artifact is immutable, so a client may keep its copy.
      cacheControl: 'private, max-age=3600',
      headers: {
        'content-length': String(read.blob.size),
        // The digest and HOW it was computed (`sha256` whole file, or `sha256-parts-32MiB`
        // composed from part digests): a client verifies with the package's `verifyArtifactFile`.
        ...(read.sha256 ? { 'x-artifact-sha256': read.sha256, 'x-artifact-digest-alg': read.digestAlg } : {}),
      },
    });
  });

  // Re-pointing a served model is a developer's act (the same gate as starting a training job).
  router.post('/tenant-models/:slug/artifact', authMiddleware, requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const services = modelArtifactServices(c.env as Env, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const body = await parseBody(c, RegisterBody);
    // With a dataset, the promotion gate compares the candidate with the artifact this model
    // serves today on that dataset's held-out evals; the verdict is recorded, not enforced.
    let promotion: PromotionDecision | null = null;
    if (body.datasetId) {
      const current = await services.register.models.findBySlug(tenantId, c.req.param('slug'));
      promotion = await evaluatePromotion(services, {
        tenantId,
        candidateArtifactId: body.artifactId,
        incumbentArtifactId: current?.artifactId ?? null,
        datasetId: body.datasetId,
      });
    }
    const result = await registerArtifact(services.register, {
      tenantId,
      artifactId: body.artifactId,
      slug: c.req.param('slug'),
      createdBy: (c.get('userId') as string | undefined) ?? null,
      ...(promotion ? { promotionPassed: promotion.promote } : {}),
    });
    if (!result.ok) return registerFailure(c, result);
    return c.json({ model: result.model, artifactId: result.artifact.id, ...(promotion ? { promotion } : {}) });
  });

  /**
   * Score an artifact on a dataset's held-out split: in the Worker, or `needs-client-eval`. An eval
   * feeds the promotion gate, so it is a developer's act (SECP-G021), as re-pointing a model is.
   */
  router.post('/models/artifacts/:id/evaluate', authMiddleware, requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const services = modelArtifactServices(c.env as Env, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const body = await parseBody(c, EvaluateBody);
    const result = await evaluateArtifact(withOptionalJudge(c.env as Env, tenantId, services.evaluate, body.judge === true), {
      tenantId,
      artifactId: c.req.param('id'),
      datasetId: body.datasetId,
      judge: body.judge === true,
    });
    if (!result.ok) return c.json({ error: result.reason, code: result.code, traceId: result.traceId }, evaluateFailureStatus(result.code));
    return c.json(evaluationBody(result));
  });

  /**
   * A client-run eval (bfi / onnx-web / notebook) of the artifact, checked then recorded. DEVELOPER
   * (SECP-G021): a job token already binds it (`bindTrainJobRun`); a session must hold it.
   */
  router.post('/models/artifacts/:id/evals', trainJobTokenOrSession(), requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const services = modelArtifactServices(c.env as Env, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const body = await parseBody(c, ClientEvalBody);
    const result = await recordClientEval(services.recordClientEval, {
      tenantId,
      artifactId: c.req.param('id'),
      datasetId: body.datasetId,
      summary: { ...body.summary, suite: 'held-out' },
      transcriptDigest: body.transcriptDigest,
      ...(body.optimization !== undefined ? { optimization: body.optimization } : {}),
      ...(body.rowScores ? { rowScores: body.rowScores } : {}),
      ...(body.timing ? { timing: body.timing } : {}),
      ...(body.record !== undefined ? { record: body.record } : {}),
    });
    if (!result.ok) return c.json({ error: result.reason, code: result.code }, result.code === 'invalid_eval' ? 400 : 404);
    return c.json({ evalId: result.evalId, traceId: result.traceId }, 201);
  });

  return router;
}
