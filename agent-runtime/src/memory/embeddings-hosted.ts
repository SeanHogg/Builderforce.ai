/**
 * The HTTP adapters of the hosted embedding APIs a user may configure (OpenAI, Gemini,
 * Voyage). They are wire formats only: every model id, default, config prefix and input cap
 * lives in memory's declared chain (`hostedEmbedderLink` / `HOSTED_EMBEDDER_PROVIDERS`,
 * `@seanhogg/builderforce-memory/knowledge`), and the fingerprint an index records for them
 * is that link's (`hostedEmbedderFingerprint`). Replaces the per-provider modules that each
 * named their own models.
 */

import {
  HOSTED_EMBEDDER_PROVIDERS,
  declaredEmbedderFingerprint,
  hostedEmbedderLink,
  hostedEmbedderModel,
  type HostedEmbedderProvider,
} from "@seanhogg/builderforce-memory/knowledge";
import {
  collectProviderApiKeysForExecution,
  executeWithApiKeyRotation,
} from "../agents/api-key-rotation.js";
import { requireApiKey, resolveApiKeyForProvider } from "../agents/model-auth.js";
import { parseGeminiAuth } from "../infra/gemini-auth.js";
import { normalizeBaseUrl } from "../utils/normalize-base-url.js";
import { debugEmbeddingsLog } from "./embeddings-debug.js";
import type { EmbeddingProvider, EmbeddingProviderOptions } from "./embeddings.js";
import { resolveRemoteEmbeddingBearerClient } from "./embeddings-remote-client.js";
import { fetchRemoteEmbeddingVectors } from "./embeddings-remote-fetch.js";

/** The client of a bearer-token provider (OpenAI, Voyage). */
export type BearerEmbeddingClient = {
  baseUrl: string;
  headers: Record<string, string>;
  model: string;
};

export type GeminiEmbeddingClient = BearerEmbeddingClient & {
  modelPath: string;
  apiKeys: string[];
};

const DEFAULT_BASE_URL: Record<HostedEmbedderProvider, string> = {
  openai: "https://api.openai.com/v1",
  voyage: "https://api.voyageai.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
};

/** The default model of a hosted provider: the chain's, never a constant of this module. */
export function hostedDefaultModel(provider: HostedEmbedderProvider): string {
  return HOSTED_EMBEDDER_PROVIDERS[provider].defaultModel;
}

/**
 * The fingerprint an index records for `provider`'s `model` at the width the API answered
 * (the chain link's own: another provider, model or width is another fingerprint).
 */
export function hostedEmbedderFingerprint(
  provider: HostedEmbedderProvider,
  model: string,
  dimension: number,
): string {
  return declaredEmbedderFingerprint(hostedEmbedderLink(provider, model), dimension);
}

function maxInputTokens(provider: HostedEmbedderProvider, model: string): number | undefined {
  return HOSTED_EMBEDDER_PROVIDERS[provider].maxInputTokens[model];
}

export async function resolveBearerEmbeddingClient(
  provider: "openai" | "voyage",
  options: EmbeddingProviderOptions,
): Promise<BearerEmbeddingClient> {
  const { baseUrl, headers } = await resolveRemoteEmbeddingBearerClient({
    provider,
    options,
    defaultBaseUrl: DEFAULT_BASE_URL[provider],
  });
  return { baseUrl, headers, model: hostedEmbedderModel(provider, options.model) };
}

export async function createOpenAiEmbeddingProvider(
  options: EmbeddingProviderOptions,
): Promise<{ provider: EmbeddingProvider; client: BearerEmbeddingClient }> {
  const client = await resolveBearerEmbeddingClient("openai", options);
  const url = `${client.baseUrl.replace(/\/$/, "")}/embeddings`;
  const embed = async (input: string[]): Promise<number[][]> =>
    input.length === 0
      ? []
      : await fetchRemoteEmbeddingVectors({
          url,
          headers: client.headers,
          body: { model: client.model, input },
          errorPrefix: "openai embeddings failed",
        });
  return {
    provider: {
      id: "openai",
      model: client.model,
      maxInputTokens: maxInputTokens("openai", client.model),
      embedQuery: async (text) => (await embed([text]))[0] ?? [],
      embedBatch: embed,
    },
    client,
  };
}

export async function createVoyageEmbeddingProvider(
  options: EmbeddingProviderOptions,
): Promise<{ provider: EmbeddingProvider; client: BearerEmbeddingClient }> {
  const client = await resolveBearerEmbeddingClient("voyage", options);
  const url = `${client.baseUrl.replace(/\/$/, "")}/embeddings`;
  const embed = async (input: string[], input_type?: "query" | "document"): Promise<number[][]> => {
    if (input.length === 0) {
      return [];
    }
    const body: { model: string; input: string[]; input_type?: "query" | "document" } = {
      model: client.model,
      input,
    };
    if (input_type) {
      body.input_type = input_type;
    }
    return await fetchRemoteEmbeddingVectors({
      url,
      headers: client.headers,
      body,
      errorPrefix: "voyage embeddings failed",
    });
  };
  return {
    provider: {
      id: "voyage",
      model: client.model,
      maxInputTokens: maxInputTokens("voyage", client.model),
      embedQuery: async (text) => (await embed([text], "query"))[0] ?? [],
      embedBatch: async (texts) => embed(texts, "document"),
    },
    client,
  };
}

function resolveRemoteApiKey(remoteApiKey?: string): string | undefined {
  const trimmed = remoteApiKey?.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed === "GOOGLE_API_KEY" || trimmed === "GEMINI_API_KEY") {
    return process.env[trimmed]?.trim();
  }
  return trimmed;
}

function normalizeGeminiBaseUrl(raw: string): string {
  const trimmed = normalizeBaseUrl(raw);
  const openAiIndex = trimmed.indexOf("/openai");
  return openAiIndex > -1 ? trimmed.slice(0, openAiIndex) : trimmed;
}

export async function resolveGeminiEmbeddingClient(
  options: EmbeddingProviderOptions,
): Promise<GeminiEmbeddingClient> {
  const remote = options.remote;
  const remoteApiKey = resolveRemoteApiKey(remote?.apiKey);
  const remoteBaseUrl = remote?.baseUrl?.trim();
  const apiKey = remoteApiKey
    ? remoteApiKey
    : requireApiKey(
        await resolveApiKeyForProvider({
          provider: "google",
          cfg: options.config,
          agentDir: options.agentDir,
        }),
        "google",
      );
  const providerConfig = options.config.models?.providers?.google;
  const rawBaseUrl = remoteBaseUrl || providerConfig?.baseUrl?.trim() || DEFAULT_BASE_URL.gemini;
  const baseUrl = normalizeGeminiBaseUrl(rawBaseUrl);
  const headers: Record<string, string> = { ...Object.assign({}, providerConfig?.headers, remote?.headers) };
  const apiKeys = collectProviderApiKeysForExecution({ provider: "google", primaryApiKey: apiKey });
  const model = hostedEmbedderModel("gemini", options.model);
  const modelPath = `models/${model}`;
  debugEmbeddingsLog("memory embeddings: gemini client", {
    rawBaseUrl,
    baseUrl,
    model,
    modelPath,
    embedEndpoint: `${baseUrl}/${modelPath}:embedContent`,
    batchEndpoint: `${baseUrl}/${modelPath}:batchEmbedContents`,
  });
  return { baseUrl, headers, model, modelPath, apiKeys };
}

export async function createGeminiEmbeddingProvider(
  options: EmbeddingProviderOptions,
): Promise<{ provider: EmbeddingProvider; client: GeminiEmbeddingClient }> {
  const client = await resolveGeminiEmbeddingClient(options);
  const baseUrl = client.baseUrl.replace(/\/$/, "");
  const embedUrl = `${baseUrl}/${client.modelPath}:embedContent`;
  const batchUrl = `${baseUrl}/${client.modelPath}:batchEmbedContents`;

  const fetchWithGeminiAuth = async (apiKey: string, endpoint: string, body: unknown) => {
    const headers = { ...parseGeminiAuth(apiKey).headers, ...client.headers };
    const res = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
    if (!res.ok) {
      throw new Error(`gemini embeddings failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as {
      embedding?: { values?: number[] };
      embeddings?: Array<{ values?: number[] }>;
    };
  };

  const embedQuery = async (text: string): Promise<number[]> => {
    if (!text.trim()) {
      return [];
    }
    const payload = await executeWithApiKeyRotation({
      provider: "google",
      apiKeys: client.apiKeys,
      execute: (apiKey) =>
        fetchWithGeminiAuth(apiKey, embedUrl, {
          content: { parts: [{ text }] },
          taskType: "RETRIEVAL_QUERY",
        }),
    });
    return payload.embedding?.values ?? [];
  };

  const embedBatch = async (texts: string[]): Promise<number[][]> => {
    if (texts.length === 0) {
      return [];
    }
    const requests = texts.map((text) => ({
      model: client.modelPath,
      content: { parts: [{ text }] },
      taskType: "RETRIEVAL_DOCUMENT",
    }));
    const payload = await executeWithApiKeyRotation({
      provider: "google",
      apiKeys: client.apiKeys,
      execute: (apiKey) => fetchWithGeminiAuth(apiKey, batchUrl, { requests }),
    });
    const embeddings = Array.isArray(payload.embeddings) ? payload.embeddings : [];
    return texts.map((_, index) => embeddings[index]?.values ?? []);
  };

  return {
    provider: {
      id: "gemini",
      model: client.model,
      maxInputTokens: maxInputTokens("gemini", client.model),
      embedQuery,
      embedBatch,
    },
    client,
  };
}
