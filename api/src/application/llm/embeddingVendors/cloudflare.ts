/**
 * Cloudflare Workers AI embeddings vendor module — BGE text embedders on the account's
 * own Workers AI quota, via the native REST endpoint the chat and image Cloudflare
 * vendors already use:
 *
 *   POST https://api.cloudflare.com/client/v4/accounts/<id>/ai/run/<model>
 *   { text: string[] }  →  { result: { shape: [n, d], data: number[][] }, success: true }
 *
 * Authenticates with the same `<token>::<accountId>` sentinel as `vendors/cloudflare.ts`
 * and `imageVendors/cloudflare.ts` (CLOUDFLARE_AI_API_TOKEN + CLOUDFLARE_ACCOUNT_ID);
 * either half missing reads as "unbound" and the cascade skips it.
 *
 * DIMENSIONS DIFFER between the models this vendor serves. It serves the general
 * `/v1/embeddings` cascade, whose callers receive `model` with every vector. The DEFAULT model
 * is the embedder chain's declared cloud link (`EMBEDDER_CHAIN`, builderforce-memory) — the
 * one model the Worker embeds its own stores with (`application/knowledge/knowledgeEmbedder.ts`);
 * its id and width are read from that declaration, never spelled here.
 */

import { embedderChainFor } from '@seanhogg/builderforce-memory/knowledge';
import {
  VendorFatalError,
  VendorRetryableError,
  executeEmbeddings,
  type EmbeddingGenParams,
  type EmbeddingGenResult,
  type EmbeddingVendorModelEntry,
  type EmbeddingVendorModule,
} from './types';
import { workersAiCredentials, workersAiRunEndpoint } from '../../../infrastructure/workersAi/workersAiEndpoint';

/** The chain's cloud link: the default model of this vendor, and its width. */
const CHAIN_LINK = embedderChainFor('api')[0]!;
export const DEFAULT_CLOUDFLARE_EMBEDDING_MODEL = CHAIN_LINK.model;

const CATALOG: ReadonlyArray<EmbeddingVendorModelEntry> = [
  { id: DEFAULT_CLOUDFLARE_EMBEDDING_MODEL,  label: 'BGE M3 (Cloudflare)',         brand: 'BAAI', dimensions: CHAIN_LINK.dimension!, inputUsdPerMillionTokens: 0 },
  { id: '@cf/baai/bge-large-en-v1.5',        label: 'BGE Large EN v1.5 (Cloudflare)', brand: 'BAAI', dimensions: 1024, inputUsdPerMillionTokens: 0 },
  { id: '@cf/baai/bge-base-en-v1.5',         label: 'BGE Base EN v1.5 (Cloudflare)',  brand: 'BAAI', dimensions: 768, inputUsdPerMillionTokens: 0 },
  { id: '@cf/baai/bge-small-en-v1.5',        label: 'BGE Small EN v1.5 (Cloudflare)', brand: 'BAAI', dimensions: 384, inputUsdPerMillionTokens: 0 },
];

export function buildCloudflareEmbeddingBody(params: EmbeddingGenParams): Record<string, unknown> {
  return {
    text: Array.isArray(params.input) ? params.input : [params.input],
    ...(params.extraBody ?? {}),
  };
}

/**
 * Normalise Workers AI's `{ result: { data: number[][] } }` into the OpenAI-shaped
 * envelope every embeddings caller reads. A 200 without vectors is retryable so the
 * cascade advances, exactly like the OpenAI-shaped parser.
 */
export function parseCloudflareEmbeddings(model: string, raw: unknown): EmbeddingGenResult {
  const r = raw as { result?: { data?: unknown }; data?: unknown } | null;
  const rows = Array.isArray(r?.result?.data) ? r!.result!.data as unknown[] : Array.isArray(r?.data) ? r!.data as unknown[] : [];
  const vectors = rows.filter((v): v is number[] => Array.isArray(v) && v.length > 0);
  if (vectors.length === 0) {
    throw new VendorRetryableError('cloudflare', model, 502, 'embedded:empty: cloudflare returned 200 with no embedding data');
  }
  return {
    object: 'list',
    data: vectors.map((embedding, index) => ({ object: 'embedding' as const, embedding, index })),
    model,
    raw,
  };
}

export const cloudflareEmbeddingModule: EmbeddingVendorModule = {
  id: 'cloudflare',
  catalog: CATALOG,
  defaultModel: DEFAULT_CLOUDFLARE_EMBEDDING_MODEL,
  apiKeyFrom(env) {
    const creds = workersAiCredentials(env);
    return creds ? `${creds.token}::${creds.accountId}` : null;
  },
  async embed(params: EmbeddingGenParams): Promise<EmbeddingGenResult> {
    const [token, accountId] = params.apiKey.split('::');
    if (!token || !accountId) {
      throw new VendorFatalError('cloudflare', 500, 'malformed cloudflare apiKey sentinel (expected "<token>::<accountId>")');
    }
    return executeEmbeddings({
      vendorId: 'cloudflare',
      endpoint: workersAiRunEndpoint(accountId, params.model),
      apiKey: token,
      model: params.model,
      body: buildCloudflareEmbeddingBody(params),
      ...(params.timeoutMs ? { timeoutMs: params.timeoutMs } : {}),
      parseResponse: (raw) => parseCloudflareEmbeddings(params.model, raw),
    });
  },
};
