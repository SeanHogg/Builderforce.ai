import fsSync from "node:fs";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { defaultEmbedderLink, hostEmbeddingRevision } from "@builderforce/agent-tools/knowledge-index.js";
import { suppliedFileStamp } from "@builderforce/agent-tools/node-bfi-host";
import { customEmbeddingRevision, onPremEmbedder } from "../agents/knowledge/index/onPremEmbedder.js";
import { formatErrorMessage } from "../infra/errors.js";
import { createSubsystemLogger } from "../logging/subsystem.js";
import { resolveUserPath } from "../utils.js";
import type { EmbeddingEngine } from "./embedding-revision.js";
import {
  createGeminiEmbeddingProvider,
  createOpenAiEmbeddingProvider,
  createVoyageEmbeddingProvider,
  type BearerEmbeddingClient,
  type GeminiEmbeddingClient,
} from "./embeddings-hosted.js";

function sanitizeAndNormalizeEmbedding(vec: number[]): number[] {
  const sanitized = vec.map((value) => (Number.isFinite(value) ? value : 0));
  const magnitude = Math.sqrt(sanitized.reduce((sum, value) => sum + value * value, 0));
  if (magnitude < 1e-10) {
    return sanitized;
  }
  return sanitized.map((value) => value / magnitude);
}

export type { BearerEmbeddingClient, GeminiEmbeddingClient } from "./embeddings-hosted.js";

export type EmbeddingProvider = {
  id: string;
  model: string;
  maxInputTokens?: number;
  embedQuery: (text: string) => Promise<number[]>;
  embedBatch: (texts: string[]) => Promise<number[][]>;
  /** This machine's engine, where it makes the vectors: its revision is part of their key and label. */
  engine?: EmbeddingEngine;
};

export type EmbeddingProviderId = "openai" | "local" | "gemini" | "voyage";
export type EmbeddingProviderRequest = EmbeddingProviderId | "auto";
export type EmbeddingProviderFallback = EmbeddingProviderId | "none";

const REMOTE_EMBEDDING_PROVIDER_IDS = ["openai", "gemini", "voyage"] as const;

export type EmbeddingProviderResult = {
  provider: EmbeddingProvider | null;
  requestedProvider: EmbeddingProviderRequest;
  fallbackFrom?: EmbeddingProviderId;
  fallbackReason?: string;
  providerUnavailableReason?: string;
  openAi?: BearerEmbeddingClient;
  gemini?: GeminiEmbeddingClient;
  voyage?: BearerEmbeddingClient;
};

export type EmbeddingProviderOptions = {
  config: BuilderForceAgentsConfig;
  agentDir?: string;
  provider: EmbeddingProviderRequest;
  remote?: {
    baseUrl?: string;
    apiKey?: string;
    headers?: Record<string, string>;
  };
  model: string;
  fallback: EmbeddingProviderFallback;
  local?: {
    modelPath?: string;
    modelCacheDir?: string;
  };
};

function canAutoSelectLocal(options: EmbeddingProviderOptions): boolean {
  const modelPath = options.local?.modelPath?.trim();
  if (!modelPath) {
    return false;
  }
  if (/^(hf:|https?:)/i.test(modelPath)) {
    return false;
  }
  const resolved = resolveUserPath(modelPath);
  try {
    return fsSync.statSync(resolved).isFile();
  } catch {
    return false;
  }
}

function isMissingApiKeyError(err: unknown): boolean {
  const message = formatErrorMessage(err);
  return message.includes("No API key found for provider");
}

/** The user-supplied GGUF `local.modelPath` names, or undefined for the chain's own model. */
function userModelFile(options: EmbeddingProviderOptions): string | undefined {
  const modelPath = options.local?.modelPath?.trim();
  if (!modelPath || /^(hf:|https?:)/i.test(modelPath)) {
    return undefined;
  }
  return resolveUserPath(modelPath);
}

/**
 * `provider: "local"` is the ONE on-prem chain: the native default on `bfi`, through the shared host
 * (`onPremEmbedder`). A user-supplied GGUF is the model file that host loads. The model is warm
 * only after the host's idle pass has loaded it, so a request before then fails with the reason
 * (the caller falls back or serves FTS-only) instead of loading a model on its path.
 */
function createLocalEmbeddingProvider(options: EmbeddingProviderOptions): EmbeddingProvider {
  const modelFile = userModelFile(options);
  const fileStamp = modelFile ? suppliedFileStamp(modelFile) : undefined;
  const changed = "Local embedding file changed. Reload the host to use the new model.";
  let stale = false;
  const currentFile = () => {
    if (!stale && modelFile && suppliedFileStamp(modelFile) !== fileStamp) {
      stale = true;
      createSubsystemLogger("memory").warn(`${changed} Using keyword search.`);
    }
    return !stale;
  };
  const embed = async (texts: string[]): Promise<number[][]> => {
    if (!currentFile()) throw new Error(changed);
    const port = await onPremEmbedder(modelFile);
    if (!port) {
      throw new Error(
        "the local embedding model is not loaded yet (no native bfi engine on this machine, or the model file is still downloading)",
      );
    }
    const vectors = await port.embed(texts);
    if (!currentFile()) throw new Error(changed);
    return vectors.map((vector) => sanitizeAndNormalizeEmbedding(Array.from(vector)));
  };
  return {
    id: "local",
    model: modelFile ?? defaultEmbedderLink().model,
    embedQuery: async (text) => (await embed([text]))[0] ?? [],
    embedBatch: embed,
    engine: {
      ...(modelFile ? { fileStamp: fileStamp ?? "missing" } : {}),
      revision: async () => {
        if (!currentFile()) return undefined;
        await onPremEmbedder(modelFile);
        return modelFile ? customEmbeddingRevision(modelFile) : hostEmbeddingRevision();
      },
      warm: async () => currentFile()
        && (await onPremEmbedder(modelFile)) !== undefined,
    },
  };
}

export async function createEmbeddingProvider(
  options: EmbeddingProviderOptions,
): Promise<EmbeddingProviderResult> {
  const requestedProvider = options.provider;
  const fallback = options.fallback;

  const createProvider = async (id: EmbeddingProviderId) => {
    if (id === "local") {
      const provider = createLocalEmbeddingProvider(options);
      return { provider };
    }
    if (id === "gemini") {
      const { provider, client } = await createGeminiEmbeddingProvider(options);
      return { provider, gemini: client };
    }
    if (id === "voyage") {
      const { provider, client } = await createVoyageEmbeddingProvider(options);
      return { provider, voyage: client };
    }
    const { provider, client } = await createOpenAiEmbeddingProvider(options);
    return { provider, openAi: client };
  };

  const formatPrimaryError = (err: unknown, provider: EmbeddingProviderId) =>
    provider === "local" ? formatLocalSetupError(err) : formatErrorMessage(err);

  if (requestedProvider === "auto") {
    const missingKeyErrors: string[] = [];
    let localError: string | null = null;

    if (canAutoSelectLocal(options)) {
      try {
        const local = await createProvider("local");
        return { ...local, requestedProvider };
      } catch (err) {
        localError = formatLocalSetupError(err);
      }
    }

    for (const provider of REMOTE_EMBEDDING_PROVIDER_IDS) {
      try {
        const result = await createProvider(provider);
        return { ...result, requestedProvider };
      } catch (err) {
        const message = formatPrimaryError(err, provider);
        if (isMissingApiKeyError(err)) {
          missingKeyErrors.push(message);
          continue;
        }
        // Non-auth errors (e.g., network) are still fatal
        throw new Error(message, { cause: err });
      }
    }

    // All providers failed due to missing API keys - return null provider for FTS-only mode
    const details = [...missingKeyErrors, localError].filter(Boolean) as string[];
    const reason = details.length > 0 ? details.join("\n\n") : "No embeddings provider available.";
    return {
      provider: null,
      requestedProvider,
      providerUnavailableReason: reason,
    };
  }

  try {
    const primary = await createProvider(requestedProvider);
    return { ...primary, requestedProvider };
  } catch (primaryErr) {
    const reason = formatPrimaryError(primaryErr, requestedProvider);
    if (fallback && fallback !== "none" && fallback !== requestedProvider) {
      try {
        const fallbackResult = await createProvider(fallback);
        return {
          ...fallbackResult,
          requestedProvider,
          fallbackFrom: requestedProvider,
          fallbackReason: reason,
        };
      } catch (fallbackErr) {
        // Both primary and fallback failed - check if it's auth-related
        const fallbackReason = formatErrorMessage(fallbackErr);
        const combinedReason = `${reason}\n\nFallback to ${fallback} failed: ${fallbackReason}`;
        if (isMissingApiKeyError(primaryErr) && isMissingApiKeyError(fallbackErr)) {
          // Both failed due to missing API keys - return null for FTS-only mode
          return {
            provider: null,
            requestedProvider,
            fallbackFrom: requestedProvider,
            fallbackReason: reason,
            providerUnavailableReason: combinedReason,
          };
        }
        // Non-auth errors are still fatal
        throw new Error(combinedReason, { cause: fallbackErr });
      }
    }
    // No fallback configured - check if we should degrade to FTS-only
    if (isMissingApiKeyError(primaryErr)) {
      return {
        provider: null,
        requestedProvider,
        providerUnavailableReason: reason,
      };
    }
    throw new Error(reason, { cause: primaryErr });
  }
}

function formatLocalSetupError(err: unknown): string {
  return [
    "Local embeddings unavailable.",
    `Reason: ${formatErrorMessage(err)}`,
    "Local embeddings run the Builderforce on-prem embedder (Bonsai on bfi); it needs the native bfi addon for this platform.",
    ...REMOTE_EMBEDDING_PROVIDER_IDS.map(
      (provider) => `Or set agents.defaults.memorySearch.provider = "${provider}" (remote).`,
    ),
  ].join("\n");
}
