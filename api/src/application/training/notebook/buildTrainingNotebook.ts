/**
 * buildTrainingNotebook — the notebook executor's `.ipynb` for ONE training job
 * (docs/specs/own-model.md §4, Train: Kaggle / Colab, a $0 GPU).
 *
 * Pure: a config in, an nbformat 4.5 document out. The cells are the fixed data in
 * `notebookTemplate.ts`; the only generated cell is the config cell, which hands every value
 * to the Python as ONE JSON document (`json.loads` of a JSON string literal, which is also a
 * valid Python string literal) — no value is ever concatenated into Python source, so a quote
 * or a newline in a repo name or a URL cannot change what runs.
 */
import type { EngineId } from '@builderforce/model-artifact';
import { MAX_EVAL_ROWS } from '../../modelArtifacts/evaluateArtifact';
import { isTerminalTrainingStatus, type TrainingJobRecord } from '../trainingJobPorts';
import { jobOutputFormat, parseHfBase } from '../trainingJobTarget';
import { OPTIMIZATION_CELLS, OPTIMIZATION_INTRO } from './optimizationNotebook';
import { INTRO_CELL, NOTEBOOK_CELLS_AFTER_CONFIG, type NotebookCell } from './notebookTemplate';

/** The serving formats a notebook may export the merged model to. */
export const NOTEBOOK_EXPORT_FORMATS = ['gguf', 'onnx'] as const;
export type NotebookExportFormat = (typeof NOTEBOOK_EXPORT_FORMATS)[number];

/**
 * The notebook scores the weights it just trained in its own PyTorch, BEFORE any serving export,
 * so its eval names the registry's eval-only engine (`evalOn` of safetensors / lora-adapter /
 * hf-bundle), not a serving engine it never ran.
 */
export const NOTEBOOK_EVAL_ENGINE: EngineId = 'torch-notebook';

/**
 * A file larger than this goes through the chunked upload (init → parts → complete); smaller
 * ones keep the one-request multipart POST, whose per-file limit is 100 MiB.
 */
export const NOTEBOOK_CHUNKED_UPLOAD_BYTES = 90_000_000;

/** The longest training sequence the notebook tokenizes (free-tier GPU memory). */
export const NOTEBOOK_MAX_LENGTH = 1024;

/** Everything the Python reads — the config cell's JSON. */
export interface NotebookConfig {
  apiBase: string;
  jobId: string;
  jobToken: string;
  traceId: string;
  datasetId: string;
  datasetPath: string;
  jobPath: string;
  artifactsPath: string;
  /** `{id}` is replaced by the uploaded primary artifact id. */
  evalsPathTemplate: string;
  spansPath: string;
  method: string;
  baseRepo: string;
  baseRevision: string;
  primaryFormat: string;
  outputs: NotebookExportFormat[];
  evalEngine: EngineId;
  /** The chunked upload door, for a file over `chunkedUploadBytes`. */
  uploadsPath: string;
  chunkedUploadBytes: number;
  epochs: number;
  batchSize: number;
  learningRate: number;
  loraRank: number;
  maxLength: number;
  maxEvalRows: number;
  optimization?: true;
}

export interface BuildNotebookInput {
  /** The API origin the notebook calls back, e.g. `https://api.builderforce.ai` (no trailing slash). */
  apiBase: string;
  job: TrainingJobRecord;
  jobToken: string;
  outputs: readonly string[];
  optimization?: boolean;
}

export type BuildNotebookResult =
  | { ok: true; notebook: Record<string, unknown>; config: NotebookConfig; filename: string }
  | { ok: false; code: 'not_notebook_job' | 'no_dataset' | 'no_hf_base' | 'no_trace' | 'job_finished' | 'optimization_requires_lora' | 'optimization_requires_pin'; reason: string };

/** The requested export formats, known ones only, each once, in registry order. */
export function notebookOutputs(requested: readonly string[]): NotebookExportFormat[] {
  return NOTEBOOK_EXPORT_FORMATS.filter((f) => requested.includes(f));
}

export function notebookConfig(input: BuildNotebookInput): Extract<BuildNotebookResult, { ok: false }> | NotebookConfig {
  const { job } = input;
  if (job.executor !== 'notebook') return { ok: false, code: 'not_notebook_job', reason: 'this job does not run on the notebook executor' };
  if (isTerminalTrainingStatus(job.status)) return { ok: false, code: 'job_finished', reason: 'this job has already ended' };
  if (!job.datasetId) return { ok: false, code: 'no_dataset', reason: 'a notebook job needs a dataset' };
  if (!job.traceId) return { ok: false, code: 'no_trace', reason: 'the job has no journey trace' };
  const base = parseHfBase(job.baseModel);
  if (!base) return { ok: false, code: 'no_hf_base', reason: 'the job base is not a Hugging Face repository' };
  if (input.optimization && job.method !== 'lora') {
    return { ok: false, code: 'optimization_requires_lora', reason: 'optimization requires a LoRA job' };
  }
  if (input.optimization && !/^[0-9a-f]{40}$/.test(base.revision)) {
    return { ok: false, code: 'optimization_requires_pin', reason: 'optimization requires a full lowercase Hugging Face commit SHA' };
  }
  const primaryFormat = jobOutputFormat(job);
  const apiBase = input.apiBase.replace(/\/+$/, '');
  const jobPath = `/api/ide/training/${encodeURIComponent(job.id)}`;
  return {
    apiBase,
    jobId: job.id,
    jobToken: input.jobToken,
    traceId: job.traceId,
    datasetId: job.datasetId,
    datasetPath: `${jobPath}/dataset`,
    jobPath,
    artifactsPath: '/api/models/artifacts',
    evalsPathTemplate: '/api/models/artifacts/{id}/evals',
    spansPath: '/api/telemetry/spans',
    method: job.method,
    baseRepo: base.repo,
    baseRevision: base.revision,
    primaryFormat,
    outputs: notebookOutputs(input.outputs),
    evalEngine: NOTEBOOK_EVAL_ENGINE,
    uploadsPath: '/api/models/artifacts/uploads',
    chunkedUploadBytes: NOTEBOOK_CHUNKED_UPLOAD_BYTES,
    epochs: job.epochs,
    batchSize: job.batchSize,
    learningRate: job.learningRate,
    loraRank: job.loraRank,
    maxLength: NOTEBOOK_MAX_LENGTH,
    maxEvalRows: MAX_EVAL_ROWS,
    ...(input.optimization ? { optimization: true as const } : {}),
  };
}

/** nbformat stores source as lines, each but the last ending in a newline. */
function sourceOf(lines: readonly string[]): string[] {
  return lines.map((line, i) => (i < lines.length - 1 ? `${line}\n` : line));
}

function cellJson(cell: NotebookCell): Record<string, unknown> {
  const base = { id: cell.id, metadata: {}, source: sourceOf(cell.lines) };
  return cell.kind === 'markdown'
    ? { cell_type: 'markdown', ...base }
    : { cell_type: 'code', execution_count: null, outputs: [], ...base };
}

/** The generated cell: the config as a JSON document, parsed by the Python. */
export function configCell(config: NotebookConfig): NotebookCell {
  return {
    kind: 'code',
    id: 'bf-config',
    lines: [
      '# Generated for this job. CONFIG holds the job token: do not share or print it.',
      'import json',
      `CONFIG = json.loads(${JSON.stringify(JSON.stringify(config))})`,
    ],
  };
}

export function buildTrainingNotebook(input: BuildNotebookInput): BuildNotebookResult {
  const config = notebookConfig(input);
  if ('ok' in config) return config;
  const intro = config.optimization ? OPTIMIZATION_INTRO : INTRO_CELL;
  const body = config.optimization ? OPTIMIZATION_CELLS : NOTEBOOK_CELLS_AFTER_CONFIG;
  const cells = [intro, configCell(config), ...body].map(cellJson);
  const notebook = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' },
      language_info: { name: 'python' },
      accelerator: 'GPU',
      builderforce: { jobId: config.jobId, traceId: config.traceId, method: config.method, primaryFormat: config.primaryFormat },
    },
    cells,
  };
  return { ok: true, notebook, config, filename: `builderforce-train-${input.job.id.slice(0, 8)}.ipynb` };
}
