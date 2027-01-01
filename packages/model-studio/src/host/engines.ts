import type { ContainerTrainingRequest, ContainerResult } from '../engine/containerTypes';
import type { DatasetRow, EvaluationRecord } from '@builderforce/model-artifact';
import type { ClientEvalPost } from '../client/artifactsApi';
/**
 * Every engine the Studio drives, constructed by the HOST (MAINT-G042: no presentation `new`s an
 * engine). The web creates the training worker with `new Worker(new URL(...))`; the VS Code webview
 * wraps the same bundled worker in its same-origin `blob:` module (`resourceModuleWorker`), the
 * wrapper `bfiWorker` already uses. The structural types below are the slice the Studio calls.
 */

/** The browser LoRA training worker (`engine/training.worker.ts`), one per run. */
export type TrainingWorkerFactory = () => Worker;

/** The project's Mamba state engine (memory training). */
export interface MambaMemoryEngine {
  init(): Promise<void>;
  loadFromIndexedDB(): Promise<unknown>;
  trainMemory(sequences: string[], onProgress?: (index: number, total: number) => void): Promise<unknown>;
  save(): Promise<unknown>;
  getSnapshot(): { step: number; channels: number };
  dispose(): void;
}

export interface MambaModelConfig {
  dModel: number;
  numLayers: number;
  dState: number;
  dConv: number;
  expand: number;
  wsla: boolean;
}

/** Full-model Mamba training on the memory engine. */
export interface MambaModelTrainer {
  isReady(): boolean;
  failureReason(): string | null | undefined;
  train(text: string, options: { learningRate: number; epochs: number; wsla: boolean; onEpochEnd?: (epoch: number, loss: number) => void }): Promise<number[]>;
  dispose(): void;
}

/** The on-device train-and-score benchmark (the memory engine's `trainAndBenchmark`). */
export type OnDeviceBenchmark = (corpus: string, options: { epochs?: number }) => Promise<unknown>;

export interface StudioEngines {
  trainingWorker: TrainingWorkerFactory;
  runContainerTraining?(request: ContainerTrainingRequest, base: ArrayBuffer | undefined, signal: AbortSignal): Promise<ContainerResult>;
  mambaMemory(projectId: string | number): Promise<MambaMemoryEngine>;
  mambaModel(config: MambaModelConfig): Promise<MambaModelTrainer>;
  benchmark: OnDeviceBenchmark;
  /**
   * A host with a local engine (the VSIX host's native `bfi`) evaluates GGUF and base+LoRA
   * artifacts on-device when the server answers `needs-client-eval`. Absent ⇒ the host cannot
   * run a local evaluation and the Studio says so, in the reader's language.
   */
  localEvaluator?: StudioLocalEvaluator;
}

/**
 * What a local evaluation runs on, assembled by the Studio from the job and the downloaded
 * dataset: the artifact to score, the dataset's held-out rows (and its training rows, for the
 * overlap check and the retrieval control), and the identities the server reported so the
 * evaluator can prove it scored the same bytes (`artifactDigest`) the server listed.
 */
export interface StudioLocalEvalRequest {
  jobId: string;
  artifactId: string;
  /** The job's base artifact, when it names one: the comparison's base arm. */
  baseArtifactId?: string | null;
  datasetId: string;
  /** Lowercase hex sha256 of the dataset JSONL the rows were parsed from. */
  datasetDigest: string;
  /** The predetermined split identity the held-out rows were computed with. */
  seed: string;
  evalRatio: number;
  evalRows: DatasetRow[];
  trainRows: DatasetRow[];
  /** The engine the server named for this artifact's eval (`bfi` for GGUF / LoRA). */
  engine: string;
  /** The digest the server computes over the artifact's manifest; a local copy must match it. */
  artifactDigest: string;
  traceId: string;
}

/** Why a local evaluation would not run, as a CODE the Studio words through its catalogs. */
export type StudioLocalEvalRefusal =
  | 'artifact_unknown'
  | 'digest_mismatch'
  | 'download_failed'
  | 'engine_unavailable'
  | 'eval_overlap'
  | 'load_failed'
  | 'record_invalid'
  /** The run was aborted (the panel asking for it closed); nothing is posted. */
  | 'cancelled'
  /** Another local evaluation is already running on this host. */
  | 'busy'
  /** Whether the base and candidate fit in memory together could not be determined — never assumed. */
  | 'memory_unavailable'
  /** The base and candidate do not fit in memory together, as the engine's own fit reports say. */
  | 'memory_exceeded';

export type StudioLocalEvalOutcome =
  | {
    ok: true;
    /** The immutable run account (`@builderforce/model-artifact`); the Studio logs from it. */
    record: EvaluationRecord;
    /** The summary the server records (`postArtifactEval`); derived from the record's candidate arm. */
    post: ClientEvalPost;
  }
  | { ok: false; code: StudioLocalEvalRefusal; detail?: string };

export interface StudioLocalEvaluator {
  /**
   * `signal` aborts the run (a host that can cancel — the VSIX panel closing): an aborted run
   * answers `cancelled` and posts nothing. Hosts whose transport cannot carry a signal (the
   * webview bridge) leave it out.
   */
  evaluate(request: StudioLocalEvalRequest, signal?: AbortSignal): Promise<StudioLocalEvalOutcome>;
}
