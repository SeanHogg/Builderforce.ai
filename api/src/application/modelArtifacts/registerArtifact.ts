/**
 * registerArtifact — make a stored artifact a named, routable tenant model
 * (docs/specs/own-model.md §4, Register). One `tenant_models` row points at one artifact;
 * re-registering an existing slug moves it to a new artifact (a publish, a rollback).
 *
 * During expand/contract an Evermind artifact also writes its ref into `baseModel` and the
 * deprecated `trainedModelRef`, so the Worker still live while 1422 rolls out resolves it the
 * same way. Every other format registers with no cloud base: it runs on device, and the cloud
 * refuses it with a typed error (tenantModelResolution.ts).
 *
 * Emits ONE `own_model.register` span (§4a) on the artifact's trace — on failure too.
 */
import { EVERMIND_VENDOR_PREFIX, startStage } from '@builderforce/model-artifact';
import type { TenantModelInput, TenantModelView } from '../llm/tenantModelService';
import type { ArtifactRecord, ArtifactRepository } from './artifactRepository';
import type { ModelEvalRepository } from './modelEvalRepository';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock, type OwnModelSpanSink } from './ownModelSpanSink';
import { DEFAULT_PROJECT_MODEL_NAME } from '../llm/projectEvermind/head';

/** The tenant-model writes this use case needs (`tenantModelWriter` in tenantModelService). */
export interface TenantModelWriter {
  findBySlug(tenantId: number, slug: string): Promise<TenantModelView | null>;
  /** The project's live Project Evermind registration, if any. */
  findLiveForProject(tenantId: number, projectId: number): Promise<TenantModelView | null>;
  create(tenantId: number, createdBy: string | null, input: TenantModelInput): Promise<TenantModelView | null>;
  update(tenantId: number, id: string, input: Partial<TenantModelInput>): Promise<TenantModelView | null>;
}

export interface RegisterArtifactDeps {
  artifacts: Pick<ArtifactRepository, 'findById'>;
  models: TenantModelWriter;
  /** Required for adapters from notebook jobs, even when the caller omitted a comparison dataset. */
  evals?: Pick<ModelEvalRepository, 'latestFor'> & { hasOptimizationVeto(tenantId: number, artifactId: string): Promise<boolean> };
  spans?: OwnModelSpanSink;
  clock?: () => number;
}

export interface RegisterArtifactInput {
  tenantId: number;
  artifactId: string;
  createdBy?: string | null;
  /** Re-point this existing model. Absent = create a new one named `name`. */
  slug?: string | null;
  name?: string | null;
  systemPrompt?: string | null;
  params?: Record<string, unknown> | null;
  visibility?: 'private' | 'tenant';
  /** The promotion gate's verdict for this artifact, when the caller ran one. */
  promotionPassed?: boolean;
  /**
   * Register as this project's LIVE Project Evermind: re-point its live row, or create it
   * (named `name`) when the project has none. Takes the place of `slug`.
   */
  liveProjectId?: number | null;
}

export type RegisterArtifactFailureCode = 'artifact_not_found' | 'model_not_found' | 'name_required' | 'register_failed' | 'optimization_veto';

export type RegisterArtifactResult =
  | { ok: true; model: TenantModelView; artifact: ArtifactRecord }
  | { ok: false; code: RegisterArtifactFailureCode; reason: string };

/** The model fields an artifact sets: its id, plus the legacy Evermind base while the old Worker is live. */
function artifactFields(artifact: ArtifactRecord): Pick<TenantModelInput, 'artifactId' | 'baseModel' | 'trainedModelRef'> {
  if (artifact.format === 'evermind') {
    return { artifactId: artifact.id, baseModel: `${EVERMIND_VENDOR_PREFIX}${artifact.r2Prefix}`, trainedModelRef: artifact.r2Prefix };
  }
  return { artifactId: artifact.id, baseModel: null, trainedModelRef: null };
}

export async function registerArtifact(deps: RegisterArtifactDeps, input: RegisterArtifactInput): Promise<RegisterArtifactResult> {
  const artifact = await deps.artifacts.findById(input.tenantId, input.artifactId);
  const timer = startStage('register', artifact?.traceId || newOwnModelTraceId(), deps.clock ?? wallClock);
  const metrics = {
    format: artifact?.format ?? 'unknown',
    live: false,
    promotionPassed: input.promotionPassed ?? false,
  };
  const finish = async (result: RegisterArtifactResult): Promise<RegisterArtifactResult> => {
    const span = result.ok ? timer.finish(metrics) : timer.finish(metrics, `${result.code}: ${result.reason}`);
    await emitOwnModelSpan(deps.spans, input.tenantId, span);
    return result;
  };

  if (!artifact) return finish({ ok: false, code: 'artifact_not_found', reason: `artifact ${input.artifactId} not found` });

  const fields = artifactFields(artifact);
  const prompt = {
    ...(input.systemPrompt !== undefined ? { systemPrompt: input.systemPrompt } : {}),
    ...(input.params !== undefined ? { params: input.params } : {}),
  };
  try {
    const requiresComparison = artifact.format === 'lora-adapter' && artifact.manifest.provenance?.optimization;
    if (requiresComparison || (artifact.format === 'lora-adapter' && artifact.sourceJobId && artifact.baseHfRepo)) {
      if (!deps.evals) return finish({ ok: false, code: 'register_failed', reason: 'optimization history unavailable' });
      // latestFor already excludes artifacts with any veto. A missing comparison (e.g. a failed
      // evaluation after upload) must also block marked adapters, including explicit rollbacks.
      const blocked = requiresComparison
        ? !artifact.sourceDatasetId ||
          (await deps.evals.latestFor(input.tenantId, artifact.id, artifact.sourceDatasetId))?.metrics.optimizationVerdict !== 'review'
        : await deps.evals.hasOptimizationVeto(input.tenantId, artifact.id);
      if (blocked) {
        metrics.promotionPassed = false;
        return finish({ ok: false, code: 'optimization_veto', reason: 'the optimization comparison has not cleared this artifact' });
      }
    }
    if (input.liveProjectId) {
      metrics.live = true;
      const live = await deps.models.findLiveForProject(input.tenantId, input.liveProjectId);
      const model = live
        ? await deps.models.update(input.tenantId, live.id, { ...fields, ...prompt })
        : await deps.models.create(input.tenantId, input.createdBy ?? null, {
            name: input.name?.trim() || DEFAULT_PROJECT_MODEL_NAME,
            ...fields,
            ...prompt,
            visibility: input.visibility ?? 'tenant',
            liveProjectId: input.liveProjectId,
          });
      return finish(model ? { ok: true, model, artifact } : { ok: false, code: 'register_failed', reason: 'the live model could not be written' });
    }
    const slug = input.slug?.trim();
    if (slug) {
      const existing = await deps.models.findBySlug(input.tenantId, slug);
      if (!existing) return finish({ ok: false, code: 'model_not_found', reason: `model ${slug} not found` });
      metrics.live = existing.live;
      const model = await deps.models.update(input.tenantId, existing.id, { ...fields, ...prompt });
      return finish(model ? { ok: true, model, artifact } : { ok: false, code: 'register_failed', reason: 'the model could not be updated' });
    }
    const name = input.name?.trim();
    if (!name) return finish({ ok: false, code: 'name_required', reason: 'name is required to register a new model' });
    const model = await deps.models.create(input.tenantId, input.createdBy ?? null, {
      name,
      ...fields,
      ...prompt,
      visibility: input.visibility ?? 'tenant',
    });
    return finish(model ? { ok: true, model, artifact } : { ok: false, code: 'register_failed', reason: 'the model could not be created' });
  } catch (err) {
    // Report through the span (error set) and re-throw: a failed write is the route's 500, not a silent miss.
    await finish({ ok: false, code: 'register_failed', reason: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}
