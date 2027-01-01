/**
 * The Model Studio's wire types: datasets, training jobs, their logs and the base models a browser
 * run can start from. Moved here from `frontend/src/lib/types.ts` (UP-G006) — the web re-exports them
 * from this module, so there is one definition for every host.
 */
import type { ColumnClassification, DatasetUsePolicy } from '@builderforce/creation-canvas-contract';

/** A project file as the host lists it (the web's `FileEntry` satisfies this). */
export interface StudioProjectFile {
  path: string;
  type: string;
}

/** Training mode for the AI training pipeline */
export type TrainingMode = 'behavior' | 'memory' | 'hybrid' | 'mamba';

export interface ModelOption {
  id: string;
  name: string;
  parameters: string;
  task: string;
  webgpu: boolean;
  maxParams: number;
  modelConfig?: { dModel: number; numLayers: number; hiddenDim: number };
}

export const SUPPORTED_MODELS: ModelOption[] = [
  { id: 'evermind-browser-500k', name: 'BuilderForce Browser Small', parameters: '~500K', task: 'Private browser adaptation', webgpu: false, maxParams: 500e3, modelConfig: { dModel: 96, numLayers: 2, hiddenDim: 192 } },
  { id: 'evermind-browser-2m', name: 'BuilderForce Browser Medium', parameters: '~2M', task: 'Browser LoRA experiments', webgpu: false, maxParams: 2e6, modelConfig: { dModel: 160, numLayers: 3, hiddenDim: 320 } },
  { id: 'evermind-browser-8m', name: 'BuilderForce Browser Large', parameters: '~8M', task: 'Higher-capacity browser LoRA', webgpu: false, maxParams: 8e6, modelConfig: { dModel: 256, numLayers: 4, hiddenDim: 512 } },
];

export interface TrainingConfig {
  baseModel: string;
  capabilityPrompt: string;
  loraRank: number;
  epochs: number;
  batchSize: number;
  learningRate: number;
}

export interface Dataset {
  id: string;
  project_id: number | string;
  name: string;
  description?: string;
  capability_prompt: string;
  r2_key: string;
  example_count: number;
  status: 'pending' | 'generating' | 'ready' | 'error';
  /**
   * GOVERNANCE (0936). What the corpus is ALLOWED to be, carried so a surface can say
   * whether training is permitted BEFORE somebody presses the button rather than after the
   * 403. Null on every generated corpus — synthetic instruction pairs hold nobody's
   * personal data — and on every row that predates the migration.
   */
  classifications?: ColumnClassification[] | null;
  use_policy?: DatasetUsePolicy | null;
  /** The canvas session and object this corpus was promoted from, so a refusal can name
   *  the CARD to go and fix rather than an opaque dataset id. */
  source_session_id?: string | null;
  source_object_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TrainingJob {
  id: string;
  project_id: number | string;
  dataset_id?: string;
  base_model: string;
  lora_rank: number;
  epochs: number;
  batch_size: number;
  learning_rate: number;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  current_epoch: number;
  current_loss?: number;
  r2_artifact_key?: string;
  /** Own Model Phase 5: the train method, the executor that runs it, the base and output artifacts, the journey trace. */
  method?: string | null;
  executor?: string | null;
  base_artifact_id?: string | null;
  output_format?: string | null;
  output_artifact_id?: string | null;
  trace_id?: string | null;
  error_message?: string;
  /** Persisted AI-judge evaluation breakdown (migration 0323) — null until the job
   *  is evaluated. Lets the training panel show correctness/reasoning/hallucination
   *  durably instead of only in an ephemeral log line. */
  eval_score?: number | null;
  eval_code_correctness?: number | null;
  eval_reasoning_quality?: number | null;
  eval_hallucination_rate?: number | null;
  eval_details?: string | null;
  evaluated_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TrainingLog {
  id: string;
  job_id: string;
  epoch?: number;
  step?: number;
  loss?: number;
  message: string;
  created_at: string;
}

/**
 * A held-out eval of a job's stored artifact (`POST /api/ide/training/:id/evaluate`, Own Model).
 * `score` is the headline (ROUGE-L, else exact match) and is null whenever nothing scored —
 * there is no neutral fallback number. `needs-client-eval`: a local engine scores this format.
 */
export interface EvaluationResult {
  job_id: string;
  status: 'scored' | 'not-scored' | 'needs-client-eval';
  scored: boolean;
  score: number | null;
  metrics?: { exact?: number; rougeL?: number; perplexity?: number; judge?: number };
  rows?: number;
  engine: string;
  /** `needs-client-eval`: the client engines that may score the artifact, the held-out rows the
   *  server counted, and the artifact digest a posted eval must name. */
  engines?: string[];
  evalRows?: number;
  artifactDigest?: string;
  /** `needs-client-eval`: the seed and ratio the dataset was BUILT with, so the client reproduces
   *  the same split. Absent on an older server ⇒ the plan tries the build's defaults. */
  seed?: string;
  evalRatio?: number;
  traceId: string;
  details: string;
  created_at: string;
}
