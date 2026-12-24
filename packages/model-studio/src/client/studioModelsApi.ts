/**
 * Studio published-model calls — /api/llm/models + /api/studio/models/*. Moved from
 * `frontend/src/lib/studioModelsApi.ts` (UP-G006).
 *
 * Backs the "score a trained model" path in the benchmark: list the tenant's published Evermind
 * models and benchmark a chosen one against held-out text on the server (which reuses the model's
 * own persisted tokenizer), plus publish, test, roll back and export.
 */
import { publishedEvermindModels, type TenantModelRow } from '@seanhogg/builderforce-brain-ui';
import { bytesToBase64 } from '@builderforce/base64-bytes';
import { refusingRole } from '../studioError';
import { JSON_HEADERS, type StudioClientDeps } from './transport';

/** A published, callable Evermind model the tenant owns. */
export interface PublishedEvermindModel {
  slug: string;
  name: string;
}

export interface PublishedEvermindResult extends PublishedEvermindModel {
  ref: string;
  baseModel: string;
  evermindRef: string;
  testEndpoint: string;
}

export interface PublishEvermindInput {
  name: string;
  model: ArrayBuffer;
  tokenizer: { vocab: Record<string, number>; merges: string[] };
  description?: string;
  /** The dataset whose held-out (eval) split the server scores the model on before publishing. */
  datasetId: string;
  qualityGate?: { maxPerplexity?: number; minRougeL?: number };
}

/** Server-computed scorecard for a published model (mirrors api EvermindBenchmarkResult). */
export interface PublishedBenchmarkResult {
  tokens: number;
  perplexity: number;
  bitsPerToken: number;
  top1Accuracy: number;
  topKAccuracy: number;
  topK: number;
  tokensPerSecond?: number;
  vocabSize: number;
  sample: string;
}

/** Portable export formats (mirrors the engine's EXPORT_FORMATS; `ext` for display). */
export type EvermindExportFormat = 'huggingface' | 'onnx' | 'safetensors' | 'gguf';

export interface ExportFormatOption {
  id: EvermindExportFormat;
  /** i18n key suffix under `modelExport.format.*` for label + description. */
  key: EvermindExportFormat;
  ext: string;
}

export const EVERMIND_EXPORT_FORMATS: ExportFormatOption[] = [
  { id: 'huggingface', key: 'huggingface', ext: '.zip' },
  { id: 'onnx', key: 'onnx', ext: '.onnx' },
  { id: 'safetensors', key: 'safetensors', ext: '.safetensors' },
  { id: 'gguf', key: 'gguf', ext: '.gguf' },
];

const slugPath = (slug: string) => `/api/studio/models/${encodeURIComponent(slug)}`;

export function createStudioModelsApi({ transport, filenameFromResponse }: StudioClientDeps) {
  return {
    /** The tenant's PUBLISHED Evermind models (those pinned to `evermind/<ref>`) — the same rule the console's seed picker uses. */
    async listEvermindModels(): Promise<PublishedEvermindModel[]> {
      return publishedEvermindModels((await transport.json<{ models?: TenantModelRow[] }>('/api/llm/models')).models);
    },

    /** Publish the same validated `.evermind` package the live gateway executes. */
    publishEvermindModel(input: PublishEvermindInput): Promise<PublishedEvermindResult> {
      // Publish and roll back are Developer actions (the server's requireRole): a Viewer's 403 is told as `roleRequired`.
      return refusingRole(transport.json<PublishedEvermindResult>('/api/studio/models/publish', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ ...input, model: bytesToBase64(new Uint8Array(input.model)) }),
      }));
    },

    testPublishedEvermindModel(slug: string, prompt: string): Promise<{ choices?: Array<{ message?: { content?: string } }>; usage?: unknown }> {
      return transport.json(`${slugPath(slug)}/test`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ prompt, maxTokens: 64 }) });
    },

    /** Promote a prior immutable package behind an existing callable model slug. */
    rollbackPublishedEvermindModel(slug: string, target: { targetSlug?: string; targetEvermindRef?: string }): Promise<{ rolledBack: true; previousBaseModel: string; activeBaseModel: string; rollbackToken: string }> {
      return refusingRole(transport.json(`${slugPath(slug)}/rollback`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(target) }));
    },

    /** Benchmark a published model against held-out text. */
    benchmarkPublishedModel(slug: string, corpus: string, topK = 5): Promise<PublishedBenchmarkResult> {
      return transport.json<PublishedBenchmarkResult>(`${slugPath(slug)}/benchmark`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ corpus, topK }) });
    },

    /**
     * Fetch a published model's export as a Blob. Auth-gated, so it can't be a bare
     * <a href>. The one fetch behind both the download and the Hugging Face publish.
     */
    async fetchPublishedModelExport(slug: string, format: EvermindExportFormat, fp16 = false): Promise<{ blob: Blob; filename: string }> {
      const res = await transport.stream(`${slugPath(slug)}/export?format=${format}&fp16=${fp16 ? 'true' : 'false'}`);
      const blob = await res.blob();
      const safeSlug = slug.replace(/[^a-zA-Z0-9._-]/g, '_');
      const fallbackExt = EVERMIND_EXPORT_FORMATS.find((f) => f.id === format)?.ext ?? '';
      return { blob, filename: filenameFromResponse(res, `${safeSlug}${fallbackExt}`) };
    },
  };
}

export type StudioModelsApi = ReturnType<typeof createStudioModelsApi>;
