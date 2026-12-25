/**
 * Dataset calls: list, download, the streaming generate door, and the ONE build route every
 * source goes through (`POST /api/ide/datasets/build`, docs/specs/own-model.md §4).
 * Moved from `frontend/src/lib/api.ts` (UP-G006).
 */
import { readSseDataPayloads } from '@seanhogg/builderforce-memory/wire';
import type { DatasetRow, TrainMethod } from '@builderforce/model-artifact';
import type { ColumnClassification, DatasetUsePolicy } from '@builderforce/creation-canvas-contract';
import type { Dataset } from '../types';
import { IDE, JSON_HEADERS, type StudioTransport } from './transport';
import { refusingRole, streamFailure } from '../studioError';

/** A dataset source the API's registry accepts (`GET /api/ide/datasets/sources`). */
export interface DatasetSourceInfo {
  id: string;
}

/**
 * The sources the API registers today (`api/src/application/dataset/sources/index.ts`), used only
 * when the sources read answers nothing — an older API without the route.
 */
export const KNOWN_DATASET_SOURCES: readonly DatasetSourceInfo[] = [
  { id: 'knowledge-pack' },
  { id: 'run-traces' },
  { id: 'canvas-import' },
  { id: 'generate' },
];

export interface BuildDatasetRequest {
  projectId: number | string;
  source: string;
  name?: string;
  method?: TrainMethod;
  evalRatio?: number;
  seed?: string;
  /** Source-specific: `rootIds` (knowledge-pack), `requireMerged` (run-traces), `examples` (canvas-import), `capabilityPrompt` (generate). */
  options?: Record<string, unknown>;
}

/** A classified canvas dataset to import as a fine-tune corpus ({@link DatasetsApi.importDataset}). */
export interface ImportDatasetRequest {
  projectId: number | string;
  name: string;
  /** A row's `group` keeps the rows that share it on one side of the train/eval split. */
  examples: DatasetRow[];
  capabilityPrompt?: string;
  classifications?: readonly ColumnClassification[];
  usePolicy?: DatasetUsePolicy | null;
  sourceSessionId?: string;
  sourceObjectId?: string;
}

/** The 201 body: the dataset row plus its manifest and the journey trace minted for it. */
export type BuiltDataset = Dataset & { manifest?: unknown; traceId: string };

/** A canvas-import build from rows a host assembled itself (VSIX Teach recordings → DatasetRow). */
export function rowsBuildRequest(projectId: number | string, name: string, rows: readonly DatasetRow[], capabilityPrompt?: string): BuildDatasetRequest {
  return {
    projectId,
    source: 'canvas-import',
    name,
    options: { examples: rows.map((row) => ({ instruction: row.instruction, input: row.input ?? '', output: row.output, ...(row.group ? { group: row.group } : {}) })), ...(capabilityPrompt ? { capabilityPrompt } : {}) },
  };
}

export function createDatasetsApi(transport: StudioTransport) {
  return {
    /** A Developer action (the server's requireRole): a Viewer's 403 is told as `roleRequired`. */
    generateDataset(
      projectId: number | string,
      capabilityPrompt: string,
      name: string,
      onChunk?: (chunk: string) => void,
      /** Optional generation model id (e.g. an OpenRouter model). Routed by the gateway; omit for the default pool. */
      model?: string,
    ): Promise<Dataset> {
      return refusingRole(generate(transport, { projectId, capabilityPrompt, name, ...(model ? { model } : {}) }, onChunk));
    },

    listDatasets(projectId: number | string): Promise<Dataset[]> {
      return transport.json<Dataset[]>(`${IDE}/datasets?projectId=${encodeURIComponent(String(projectId))}`);
    },

    downloadDataset(datasetId: string): Promise<string> {
      return transport.text(`${IDE}/datasets/${datasetId}/download`);
    },

    /**
     * Promote a CLASSIFIED canvas dataset into a fine-tune corpus (`POST /api/ide/datasets/import`):
     * the rows a person uploaded, sent together with the classification and the use policy authored
     * on the board — one request, so a corpus is never trainable before it is classified. A Developer
     * action (the server's requireRole): a Viewer's 403 is told as `roleRequired`.
     */
    importDataset(request: ImportDatasetRequest): Promise<Dataset> {
      return refusingRole(transport.json<Dataset>(`${IDE}/datasets/import`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(request) }));
    },

    /** A Developer action (the server's requireRole): a Viewer's 403 is told as `roleRequired`. */
    buildDataset(request: BuildDatasetRequest): Promise<BuiltDataset> {
      return refusingRole(transport.json<BuiltDataset>(`${IDE}/datasets/build`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(request) }));
    },

    /**
     * The registered sources; the known set when the API predates the read (an empty answer, or a
     * 404 / failed read — that failure is REPORTED through the transport's reporter, never swallowed).
     */
    async listDatasetSources(): Promise<DatasetSourceInfo[]> {
      let body: { sources?: DatasetSourceInfo[] } | undefined;
      try {
        body = await transport.json<{ sources?: DatasetSourceInfo[] }>(`${IDE}/datasets/sources`);
      } catch (error) {
        transport.reportError('Reading the dataset sources (using the known set)', error);
      }
      return body?.sources?.length ? body.sources : [...KNOWN_DATASET_SOURCES];
    },
  };
}

/** The streaming generate door: the SSE chunks to `onChunk`, the dataset the stream ends with. */
async function generate(transport: StudioTransport, request: Record<string, unknown>, onChunk?: (chunk: string) => void): Promise<Dataset> {
  const res = await transport.stream(`${IDE}/datasets/generate`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(request) });
  // The status (and the server's code) ride on the error, so `refusingRole` reads a 403 like a thrown transport error.
  if (!res.ok) throw await streamFailure('datasetGenerationFailed', res);
  if (onChunk && res.headers.get('content-type')?.includes('text/event-stream') && res.body) {
    let finalDataset: Dataset | undefined;
    for await (const data of readSseDataPayloads(res.body)) {
      try {
        const parsed = JSON.parse(data);
        if (parsed.type === 'chunk' && parsed.content) onChunk(parsed.content);
        if (parsed.type === 'done') finalDataset = parsed.dataset;
      } catch {
        // A payload that is not JSON is the model's raw text: shown as it came.
        if (data) onChunk(data);
      }
    }
    if (finalDataset) return finalDataset;
  }
  return res.json() as Promise<Dataset>;
}

export type DatasetsApi = ReturnType<typeof createDatasetsApi>;
