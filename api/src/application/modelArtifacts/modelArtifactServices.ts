/**
 * Binds the Own Model artifact ports to their infrastructure for one request: the
 * `model_artifacts` and `model_evals` repositories, the R2 blob store (UPLOADS), the dataset
 * split reader, the in-Worker eval engines, the span sink and the tenant-model writer. The ONE
 * place the routes (modelArtifactRoutes, evermindModelRoutes, ideRoutes' job evaluate) and the
 * Project Evermind merge path get them from, so every entry point is wired identically.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { UploadSessionDbRepository } from '../../infrastructure/modelArtifacts/uploadSessionDbRepository';
import { R2ArtifactMultipartStore } from '../../infrastructure/modelArtifacts/r2ArtifactMultipartStore';
import { ArtifactDbRepository } from '../../infrastructure/modelArtifacts/artifactDbRepository';
import { ModelEvalDbRepository } from '../../infrastructure/modelArtifacts/modelEvalDbRepository';
import { R2ArtifactBlobStore } from '../../infrastructure/modelArtifacts/r2ArtifactBlobStore';
import { OwnModelSpanDbSink } from '../../infrastructure/modelArtifacts/ownModelSpanDbSink';
import { tenantModelWriter } from '../llm/tenantModelService';
import { datasetSplitDeps } from '../dataset/datasetServices';
import type { StoreArtifactDeps } from './storeArtifact';
import type { RegisterArtifactDeps } from './registerArtifact';
import type { EvaluateArtifactDeps } from './evaluateArtifact';
import type { RecordClientEvalDeps } from './recordClientEval';
import type { AdvanceLiveEvermindDeps } from './advanceLiveEvermind';
import type { ModelEvalRepository } from './modelEvalRepository';
import { evermindCloudEvalEngine } from './evermindEvalEngine';

export interface ModelArtifactServices {
  store: StoreArtifactDeps;
  register: RegisterArtifactDeps;
  /** No judge bound: a route that offers one adds it (`finetuneJudge`). */
  evaluate: EvaluateArtifactDeps;
  recordClientEval: RecordClientEvalDeps;
  evals: ModelEvalRepository;
  liveEvermind: AdvanceLiveEvermindDeps;
}

/** null when R2 is not configured (the routes answer 503). */
export function modelArtifactServices(env: Env, db: Db): ModelArtifactServices | null {
  const datasets = datasetSplitDeps(env, db);
  if (!env.UPLOADS || !datasets) return null;
  const repo = new ArtifactDbRepository(db);
  const blobs = new R2ArtifactBlobStore(env.UPLOADS);
  const evals = new ModelEvalDbRepository(db);
  const spans = new OwnModelSpanDbSink(db);
  const register: RegisterArtifactDeps = { artifacts: repo, evals, models: tenantModelWriter(env, db), spans };
  return {
    store: { repo, blobs, cache: env, spans, uploads: { sessions: new UploadSessionDbRepository(db), multipart: new R2ArtifactMultipartStore(env.UPLOADS) } },
    register,
    evaluate: { artifacts: repo, datasets, evals, engines: { 'evermind-cloud': evermindCloudEvalEngine(env.UPLOADS) }, spans },
    recordClientEval: { artifacts: repo, datasets, evals, spans, cache: env },
    evals,
    liveEvermind: { artifacts: { repo, blobs, cache: env, spans }, register },
  };
}
