/**
 * Training-job calls: create, list, the log stream, the job evaluation, the status/metrics update,
 * the browser-trained artifact upload and the generated notebook. Moved from `frontend/src/lib/api.ts`
 * (UP-G006); the web's `lib/api.ts` delegates here for the importers outside the Studio.
 */
import { readSseDataPayloads } from '@seanhogg/builderforce-memory/wire';
import type { ArtifactFormat, TrainExecutorId, TrainMethod } from '@builderforce/model-artifact';
import type { EvaluationResult, TrainingJob, TrainingLog } from '../types';
import { IDE, JSON_HEADERS, type StudioTransport } from './transport';
import { StudioError, refusingRole, streamFailure } from '../studioError';

export interface CreateTrainingJobInput {
  projectId: number | string;
  datasetId?: string;
  /** For the notebook executor, the Hugging Face repo id of the base. */
  baseModel: string;
  loraRank: number;
  epochs: number;
  batchSize: number;
  learningRate: number;
  /** Default `lora` on the server. */
  method?: Exclude<TrainMethod, 'rag-index'>;
  executor?: TrainExecutorId;
  /** The target format; the server defaults it from the executor. */
  format?: ArtifactFormat;
  baseArtifactId?: string;
  baseRevision?: string;
}

export interface TrainingJobUpdate {
  status?: TrainingJob['status'];
  currentEpoch?: number;
  currentLoss?: number;
  errorMessage?: string;
  /** What the client MEASURED; on a terminal status the server emits the `own_model.train` span from it. */
  metrics?: Record<string, number | string | boolean>;
}

export interface JobArtifactUpload {
  artifactId: string;
  artifact: unknown;
  r2Key: string;
}

/** An SSE data payload that carries no log row by design: empty, or a keep-alive ping. */
export function isKeepAliveFrame(data: string): boolean {
  const frame = data.trim().toLowerCase();
  return frame === '' || frame === 'keep-alive' || frame === 'keepalive' || frame === 'ping';
}

/** The extra exports a generated training notebook runs after the merge. */
export type NotebookOutput = 'gguf' | 'onnx';

export function createTrainingApi(transport: StudioTransport) {
  return {
    // Creating, evaluating, storing a job's artifact and its notebook are Developer actions (the
    // server's requireRole): a Viewer's 403 is told as `roleRequired` (`refusingRole`).
    createTrainingJob(data: CreateTrainingJobInput): Promise<TrainingJob> {
      return refusingRole(transport.json<TrainingJob>(`${IDE}/training`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(data) }));
    },

    listTrainingJobs(projectId: number | string): Promise<TrainingJob[]> {
      return transport.json<TrainingJob[]>(`${IDE}/training?projectId=${encodeURIComponent(String(projectId))}`);
    },

    fetchTrainingJob(jobId: string): Promise<TrainingJob> {
      return transport.json<TrainingJob>(`${IDE}/training/${jobId}`);
    },

    fetchTrainingLogs(jobId: string): Promise<TrainingLog[]> {
      return transport.json<TrainingLog[]>(`${IDE}/training/${jobId}/logs`);
    },

    async streamTrainingLogs(jobId: string, onLog: (log: TrainingLog) => void): Promise<void> {
      const res = await transport.stream(`${IDE}/training/${jobId}/logs/stream`);
      if (!res.ok) throw new StudioError('trainingLogStreamFailed', res.status);
      for await (const data of readSseDataPayloads(res.body)) {
        // An empty or keep-alive frame carries no log row; anything else that does not parse is a
        // defect on the wire and is REPORTED, never silently dropped.
        if (isKeepAliveFrame(data)) continue;
        let log: TrainingLog | null = null;
        try {
          log = JSON.parse(data) as TrainingLog;
        } catch (error) {
          transport.reportError(`Parsing a training log frame of job ${jobId}`, error);
        }
        if (log) onLog(log);
      }
    },

    evaluateModel(jobId: string): Promise<EvaluationResult> {
      return refusingRole(transport.json<EvaluationResult>(`${IDE}/training/${jobId}/evaluate`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({}) }));
    },

    /** A Developer action (the server's requireRole): a Viewer's 403 is told as `roleRequired`. */
    updateTrainingJob(jobId: string, data: TrainingJobUpdate): Promise<TrainingJob> {
      return refusingRole(transport.json<TrainingJob>(`${IDE}/training/${jobId}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(data) }));
    },

    /**
     * Store a browser-trained job's artifact: multipart `files` entries `model.evermind` (the
     * merged runtime package) and `tokenizer.json`. The server validates and digests each file.
     */
    uploadJobArtifact(jobId: string, files: { model: ArrayBuffer; tokenizer: { vocab: Record<string, number>; merges: string[] } }): Promise<JobArtifactUpload> {
      const form = new FormData();
      form.append('files', new Blob([files.model], { type: 'application/octet-stream' }), 'model.evermind');
      form.append('files', new Blob([JSON.stringify(files.tokenizer)], { type: 'application/json' }), 'tokenizer.json');
      // No headers: the FormData sets its own multipart boundary.
      return refusingRole(transport.json<JobArtifactUpload>(`${IDE}/training/${jobId}/artifact`, { method: 'POST', body: form }));
    },

    /** The Kaggle/Colab `.ipynb` the server generates for a notebook-executor job; throws on a refusal (a 403 as `roleRequired`). */
    trainingNotebook(jobId: string, outputs: readonly NotebookOutput[], options?: { optimization: boolean }): Promise<Response> {
      const params = new URLSearchParams();
      if (outputs.length) params.set('outputs', outputs.join(','));
      if (options?.optimization) params.set('optimization', '1');
      const query = params.size ? `?${params.toString()}` : '';
      return refusingRole(transport.stream(`${IDE}/training/${jobId}/notebook${query}`).then(async (res) => {
        // The status rides on the error, so `refusingRole` reads a 403 the same way as a thrown transport error.
        if (!res.ok) throw await streamFailure('trainingNotebookFailed', res);
        return res;
      }));
    },
  };
}

export type TrainingApi = ReturnType<typeof createTrainingApi>;
