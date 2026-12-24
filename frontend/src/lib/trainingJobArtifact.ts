/**
 * Which stored model a training job produced, as the agent-publish API takes it.
 *
 * A job trained since Own Model (1422) names its output by `output_artifact_id`: sending it as
 * `artifact_id` registers that artifact as the new agent's model (`ide_agents.tenant_model_id`).
 * The legacy `r2_artifact_key` (one adapter object key) is sent ONLY for an old row that has no
 * artifact, so the two are never mixed for one job.
 */
import type { TrainingJob } from '@builderforce/model-studio/types';

export type TrainingJobArtifactSource = Pick<TrainingJob, 'output_artifact_id' | 'r2_artifact_key'>;

export interface TrainingJobArtifactRef {
  artifact_id?: string;
  r2_artifact_key?: string;
}

export function trainingJobArtifactRef(job: TrainingJobArtifactSource | undefined): TrainingJobArtifactRef {
  if (!job) return {};
  if (job.output_artifact_id) return { artifact_id: job.output_artifact_id };
  return job.r2_artifact_key ? { r2_artifact_key: job.r2_artifact_key } : {};
}

/** The one label a surface shows for the job's output: the artifact id, else the legacy key. */
export function trainingJobArtifactLabel(job: TrainingJobArtifactSource | undefined): string | undefined {
  const ref = trainingJobArtifactRef(job);
  return ref.artifact_id ?? ref.r2_artifact_key;
}
