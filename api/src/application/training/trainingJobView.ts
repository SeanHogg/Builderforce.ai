/**
 * The training job as the HTTP API serves it: the raw snake_case `SELECT *` projection the IDE
 * clients read (`GET/POST/PUT /api/ide/training…`). One projection, shared by `ideRoutes`
 * (list / get / logs) and `ideTrainingRoutes` (create / update), so the two cannot drift.
 * Timestamp columns stay typed so JSON serialization uses the API-wide ISO-8601 UTC contract.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { ideTrainingJobs } from '../../infrastructure/database/schema';

export const trainingJobRow = {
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
  /** DEPRECATED (1422): set only on rows written before artifacts existed; read `output_artifact_id`. */
  r2_artifact_key: ideTrainingJobs.r2ArtifactKey,
  method: ideTrainingJobs.method,
  executor: ideTrainingJobs.executor,
  base_artifact_id: ideTrainingJobs.baseArtifactId,
  output_format: ideTrainingJobs.outputFormat,
  output_artifact_id: ideTrainingJobs.outputArtifactId,
  trace_id: ideTrainingJobs.traceId,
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

/** One job's wire row (no tenancy check — the caller's use case already scoped the id). */
export async function readTrainingJobView(db: Db, id: string) {
  const [row] = await db.select(trainingJobRow).from(ideTrainingJobs).where(eq(ideTrainingJobs.id, id));
  return row ?? null;
}
