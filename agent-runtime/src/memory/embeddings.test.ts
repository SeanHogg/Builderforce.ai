import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as authModule from "../agents/model-auth.js";
import { HOSTED_EMBEDDER_PROVIDERS } from "@seanhogg/builderforce-memory/knowledge";
import { defaultEmbedderLink } from "@builderforce/agent-tools/knowledge-index.js";
import { createEmbeddingProvider } from "./embeddings.js";

const DEFAULT_GEMINI_EMBEDDING_MODEL = HOSTED_EMBEDDER_PROVIDERS.gemini.defaultModel;

vi.mock("../agents/model-auth.js", async () => {
  const { createModelAuthMockModule } = await import("../test-utils/model-auth-mock.js");
  return createModelAuthMockModule();
});

const onPremEmbedderMock = vi.fn();
vi.mock("../agents/knowledge/index/onPremEmbedder.js", () => ({
  onPremEmbedder: (...args: unknown[]) => onPremEmbedderMock(...args),
}));

/** The warm host embedder, answering `vectors` per embed call (or none warm yet). */
function mockHostEmbedder(vectors?: number[][]) {
  onPremEmbedderMock.mockResolvedValue(
    vectors
      ? {
          fingerprint: "fp",
          dims: vectors[0]?.length ?? 0,
          embed: async (texts: string[]) => texts.map((_, i) => new Float32Array(vectors[i % vectors.length]!)),
        }
      : undefined,
  );
}

const createFetchMock = () =>
  vi.fn(async (_input?: unknown, _init?: unknown) => ({
    ok: true,
    status: 200,
    json: async () => ({ data: [{ embedding: [1, 2, 3] }] }),
  }));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function requireProvider(result: Awaited<ReturnType<typeof createEmbeddingProvider>>) {
  if (!result.provider) {
    throw new Error("Expected embedding provider");
  }
  return result.provider;
}

function mockResolvedProviderKey(apiKey = "provider-key") {
  vi.mocked(authModule.resolveApiKeyForProvider).mockResolvedValue({
    apiKey,
    mode: "api-key",
    source: "test",
  });
}

/** No native bfi engine / model not warm: the host has no embedder. */
function mockMissingLocalEmbeddingDependency() {
  mockHostEmbedder(undefined);
}

function createLocalProvider(options?: { fallback?: "none" | "openai" }) {
  return createEmbeddingProvider({
    config: {} as never,
    provider: "local",
    model: "text-embedding-3-small",
    fallback: options?.fallback ?? "none",
  });
}

describe("embedding provider remote overrides", () => {
  it("uses remote baseUrl/apiKey and merges headers", async () => {
    const fetchMock = createFetchMock();
    vi.stubGlobal("fetch", fetchMock);
    mockResolvedProviderKey("provider-key");

    const cfg = {
      models: {
        providers: {
          openai: {
            baseUrl: "https://provider.example/v1",
            headers: {
              "X-Provider": "p",
              "X-Shared": "provider",
            },
          },
        },
      },
    };

    const result = await createEmbeddingProvider({
      config: cfg as never,
      provider: "openai",
      remote: {
        baseUrl: "https://remote.example/v1",
        apiKey: "  remote-key  ",
        headers: {
          "X-Shared": "remote",
          "X-Remote": "r",
        },
      },
      model: "text-embedding-3-small",
      fallback: "openai",
    });

    const provider = requireProvider(result);
    await provider.embedQuery("hello");

    expect(authModule.resolveApiKeyForProvider).not.toHaveBeenCalled();
    const url = fetchMock.mock.calls[0]?.[0];
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(url).toBe("https://remote.example/v1/embeddings");
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer remote-key");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["X-Provider"]).toBe("p");
    expect(headers["X-Shared"]).toBe("remote");
    expect(headers["X-Remote"]).toBe("r");
  });

  it("falls back to resolved api key when remote apiKey is blank", async () => {
    const fetchMock = createFetchMock();
    vi.stubGlobal("fetch", fetchMock);
    mockResolvedProviderKey("provider-key");

    const cfg = {
      models: {
        providers: {
          openai: {
            baseUrl: "https://provider.example/v1",
          },
        },
      },
    };

    const result = await createEmbeddingProvider({
      config: cfg as never,
      provider: "openai",
      remote: {
        baseUrl: "https://remote.example/v1",
        apiKey: "   ",
      },
      model: "text-embedding-3-small",
      fallback: "openai",
    });

    const provider = requireProvider(result);
    await provider.embedQuery("hello");

    expect(authModule.resolveApiKeyForProvider).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    const headers = (init?.headers as Record<string, string>) ?? {};
    expect(headers.Authorization).toBe("Bearer provider-key");
  });

  it("builds Gemini embeddings requests with api key header", async () => {
    const fetchMock = vi.fn(async (_input?: unknown, _init?: unknown) => ({
      ok: true,
      status: 200,
      json: async () => ({ embedding: { values: [1, 2, 3] } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    mockResolvedProviderKey("provider-key");

    const cfg = {
      models: {
        providers: {
          google: {
            baseUrl: "https://generativelanguage.googleapis.com/v1beta",
          },
        },
      },
    };

    const result = await createEmbeddingProvider({
      config: cfg as never,
      provider: "gemini",
      remote: {
        apiKey: "gemini-key",
      },
      model: "text-embedding-004",
      fallback: "openai",
    });

    const provider = requireProvider(result);
    await provider.embedQuery("hello");

    const url = fetchMock.mock.calls[0]?.[0];
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent",
    );
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("gemini-key");
    expect(headers["Content-Type"]).toBe("application/json");
  });
});

describe("embedding provider auto selection", () => {
  it("prefers openai when a key resolves", async () => {
    vi.mocked(authModule.resolveApiKeyForProvider).mockImplementation(async ({ provider }) => {
      if (provider === "openai") {
        return { apiKey: "openai-key", source: "env: OPENAI_API_KEY", mode: "api-key" };
      }
      throw new Error(`No API key found for provider "${provider}".`);
    });

    const result = await createEmbeddingProvider({
      config: {} as never,
      provider: "auto",
      model: "",
      fallback: "none",
    });

    expect(result.requestedProvider).toBe("auto");
    const provider = requireProvider(result);
    expect(provider.id).toBe("openai");
  });

  it("uses gemini when openai is missing", async () => {
    const fetchMock = vi.fn(async (_input?: unknown, _init?: unknown) => ({
      ok: true,
      status: 200,
      json: async () => ({ embedding: { values: [1, 2, 3] } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(authModule.resolveApiKeyForProvider).mockImplementation(async ({ provider }) => {
      if (provider === "openai") {
        throw new Error('No API key found for provider "openai".');
      }
      if (provider === "google") {
        return { apiKey: "gemini-key", source: "env: GEMINI_API_KEY", mode: "api-key" };
      }
      throw new Error(`Unexpected provider ${provider}`);
    });

    const result = await createEmbeddingProvider({
      config: {} as never,
      provider: "auto",
      model: "",
      fallback: "none",
    });

    expect(result.requestedProvider).toBe("auto");
    const provider = requireProvider(result);
    expect(provider.id).toBe("gemini");
    await provider.embedQuery("hello");
    const [url] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_EMBEDDING_MODEL}:embedContent`,
    );
  });

  it("keeps explicit model when openai is selected", async () => {
    const fetchMock = vi.fn(async (_input?: unknown, _init?: unknown) => ({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ embedding: [1, 2, 3] }] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(authModule.resolveApiKeyForProvider).mockImplementation(async ({ provider }) => {
      if (provider === "openai") {
        return { apiKey: "openai-key", source: "env: OPENAI_API_KEY", mode: "api-key" };
      }
      throw new Error(`Unexpected provider ${provider}`);
    });

    const result = await createEmbeddingProvider({
      config: {} as never,
      provider: "auto",
      model: "text-embedding-3-small",
      fallback: "none",
    });

    expect(result.requestedProvider).toBe("auto");
    const provider = requireProvider(result);
    expect(provider.id).toBe("openai");
    await provider.embedQuery("hello");
    const url = fetchMock.mock.calls[0]?.[0];
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(url).toBe("https://api.openai.com/v1/embeddings");
    const payload = JSON.parse(init?.body as string) as { model?: string };
    expect(payload.model).toBe("text-embedding-3-small");
  });
});

describe("embedding provider local fallback", () => {
  it("embeds through the host embedder; reports a cold host without calling OpenAI", async () => {
    mockMissingLocalEmbeddingDependency();
    mockResolvedProviderKey();
    vi.stubGlobal("fetch", createFetchMock());
    const result = await createLocalProvider({ fallback: "openai" });
    // The local provider is created lazily; its first embed is what finds the host cold.
    expect(result.provider?.id).toBe("local");
    await expect(requireProvider(result).embedQuery("x")).rejects.toThrow(/not loaded yet/i);
  });

  it("regression: provider local is the native chain via the host, never node-llama-cpp", async () => {
    mockHostEmbedder([[3, 4]]);
    const result = await createLocalProvider();
    const provider = requireProvider(result);
    expect(provider.id).toBe("local");
    expect(provider.model).toBe(defaultEmbedderLink().model);
    expect(onPremEmbedderMock).not.toHaveBeenCalled();
    expect(await provider.embedQuery("q")).toEqual([0.6, 0.8]);
    expect(onPremEmbedderMock).toHaveBeenCalledWith(undefined);
  });

  it("regression: a user-supplied GGUF path becomes the model file the host loads", async () => {
    mockHostEmbedder([[1, 0]]);
    const modelPath = path.join(os.tmpdir(), "models", "mine.gguf");
    const result = await createEmbeddingProvider({
      config: {} as never,
      provider: "local",
      model: "",
      fallback: "none",
      local: { modelPath },
    });
    const provider = requireProvider(result);
    await provider.embedQuery("q");
    const file = onPremEmbedderMock.mock.calls[0]?.[0] as string;
    expect(file.endsWith("mine.gguf")).toBe(true);
    expect(provider.model).toBe(file);
  });

  it("regression: a replacement file at the same path gets a new cache identity", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "memory-custom-"));
    try {
      const modelPath = path.join(dir, "custom");
      const open = async () => requireProvider(await createEmbeddingProvider({
        config: {} as never, provider: "local", model: "", fallback: "none", local: { modelPath },
      }));
      writeFileSync(modelPath, "one");
      const first = await open();
      expect(first.engine?.fileStamp).toBeTruthy();
      writeFileSync(modelPath, "two weights");
      expect(await first.engine?.revision()).toBeUndefined();
      expect(await first.engine?.warm()).toBe(false);
      await expect(first.embedQuery("text")).rejects.toThrow(/file changed/);
      expect((await open()).engine?.fileStamp).not.toBe(first.engine?.fileStamp);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("regression: an hf: or https: modelPath is the retired embeddinggemma setting and is ignored", async () => {
    mockHostEmbedder([[1, 0]]);
    const result = await createEmbeddingProvider({
      config: {} as never,
      provider: "local",
      model: "",
      fallback: "none",
      local: { modelPath: "hf:ggml-org/embeddinggemma-300m-qat-q8_0-GGUF/embeddinggemma-300m-qat-Q8_0.gguf" },
    });
    const provider = requireProvider(result);
    await provider.embedQuery("q");
    expect(provider.model).toBe(defaultEmbedderLink().model);
    expect(onPremEmbedderMock).toHaveBeenCalledWith(undefined);
  });
});

describe("local embedding normalization", () => {
  async function createLocalProviderForTest() {
    return createEmbeddingProvider({
      config: {} as never,
      provider: "local",
      model: "",
      fallback: "none",
    });
  }

  it("normalizes local embeddings to magnitude ~1.0", async () => {
    mockHostEmbedder([[2.35, 3.45, 0.63, 4.3, 1.2, 5.1, 2.8, 3.9]]);
    const provider = requireProvider(await createLocalProviderForTest());
    const embedding = await provider.embedQuery("test query");
    const magnitude = Math.sqrt(embedding.reduce((sum, x) => sum + x * x, 0));
    expect(magnitude).toBeCloseTo(1.0, 5);
  });

  it("handles zero vector without division by zero", async () => {
    mockHostEmbedder([[0, 0, 0, 0]]);
    const embedding = await requireProvider(await createLocalProviderForTest()).embedQuery("test");
    expect(embedding).toEqual([0, 0, 0, 0]);
  });

  it("sanitizes non-finite values before normalization", async () => {
    mockHostEmbedder([[1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]]);
    const embedding = await requireProvider(await createLocalProviderForTest()).embedQuery("test");
    expect(embedding).toEqual([1, 0, 0, 0]);
  });

  it("normalizes batch embeddings to magnitude ~1.0", async () => {
    mockHostEmbedder([
      [2.35, 3.45, 0.63, 4.3],
      [10.0, 0.0, 0.0, 0.0],
      [1.0, 1.0, 1.0, 1.0],
    ]);
    const provider = requireProvider(await createLocalProviderForTest());
    const embeddings = await provider.embedBatch(["text1", "text2", "text3"]);
    expect(embeddings).toHaveLength(3);
    for (const embedding of embeddings) {
      const magnitude = Math.sqrt(embedding.reduce((sum, x) => sum + x * x, 0));
      expect(magnitude).toBeCloseTo(1.0, 5);
    }
  });
});

describe("FTS-only fallback when no provider available", () => {
  it("returns null provider with reason when auto mode finds no providers", async () => {
    vi.mocked(authModule.resolveApiKeyForProvider).mockRejectedValue(
      new Error('No API key found for provider "openai"'),
    );

    const result = await createEmbeddingProvider({
      config: {} as never,
      provider: "auto",
      model: "",
      fallback: "none",
    });

    expect(result.provider).toBeNull();
    expect(result.requestedProvider).toBe("auto");
    expect(result.providerUnavailableReason).toBeDefined();
    expect(result.providerUnavailableReason).toContain("No API key");
  });

  it("returns null provider when explicit provider fails with missing API key", async () => {
    vi.mocked(authModule.resolveApiKeyForProvider).mockRejectedValue(
      new Error('No API key found for provider "openai"'),
    );

    const result = await createEmbeddingProvider({
      config: {} as never,
      provider: "openai",
      model: "text-embedding-3-small",
      fallback: "none",
    });

    expect(result.provider).toBeNull();
    expect(result.requestedProvider).toBe("openai");
    expect(result.providerUnavailableReason).toBeDefined();
  });

  it("returns null provider when both primary and fallback fail with missing API keys", async () => {
    vi.mocked(authModule.resolveApiKeyForProvider).mockRejectedValue(
      new Error("No API key found for provider"),
    );

    const result = await createEmbeddingProvider({
      config: {} as never,
      provider: "openai",
      model: "text-embedding-3-small",
      fallback: "gemini",
    });

    expect(result.provider).toBeNull();
    expect(result.requestedProvider).toBe("openai");
    expect(result.fallbackFrom).toBe("openai");
    expect(result.providerUnavailableReason).toContain("Fallback to gemini failed");
  });
});
