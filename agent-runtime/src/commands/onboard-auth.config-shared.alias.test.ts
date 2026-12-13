import { describe, expect, it } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import {
  applyAgentModelAlias,
  applyAliasedProviderWithDefaultModel,
  applyAliasedProviderWithModelCatalog,
  defineCatalogProvider,
  withModelAlias,
} from "./onboard-auth.config-shared.js";
import {
  applyKimiCodeProviderConfig,
  applyHuggingfaceProviderConfig,
  applyOpenrouterProviderConfig,
  applyTogetherProviderConfig,
  applyVeniceProviderConfig,
  applyXaiProviderConfig,
} from "./onboard-auth.config-core.js";
import { applyVercelAiGatewayProviderConfig } from "./onboard-auth.config-gateways.js";
import { applyOpencodeZenProviderConfig } from "./onboard-auth.config-opencode.js";
import { applyOpenAIProviderConfig, OPENAI_DEFAULT_MODEL } from "./openai-model-default.js";
import { KIMI_CODING_MODEL_REF } from "./onboard-auth.models.js";
import {
  OPENROUTER_DEFAULT_MODEL_REF,
  VERCEL_AI_GATEWAY_DEFAULT_MODEL_REF,
} from "./onboard-auth.credentials.js";
import { OPENCODE_ZEN_DEFAULT_MODEL_REF } from "../agents/opencode-zen-models.js";

const EMPTY = {} as BuilderForceAgentsConfig;

describe("withModelAlias", () => {
  it("seeds the alias without mutating the input", () => {
    const cfg = { agents: { defaults: { models: { "a/b": { params: { x: 1 } } } } } } as unknown as BuilderForceAgentsConfig;
    const models = withModelAlias(cfg, "a/b", "AB");
    expect(models).toEqual({ "a/b": { params: { x: 1 }, alias: "AB" } });
    expect(cfg.agents?.defaults?.models?.["a/b"]).toEqual({ params: { x: 1 } });
  });

  it("keeps an existing alias", () => {
    const cfg = { agents: { defaults: { models: { "a/b": { alias: "Mine" } } } } } as unknown as BuilderForceAgentsConfig;
    expect(withModelAlias(cfg, "a/b", "AB")["a/b"]?.alias).toBe("Mine");
  });
});

describe("applyAgentModelAlias", () => {
  it("returns cfg with only the allowlist alias seeded, preserving siblings", () => {
    const cfg = { agents: { defaults: { workspace: "w" } }, auth: {} } as unknown as BuilderForceAgentsConfig;
    expect(applyAgentModelAlias(cfg, "a/b", "AB")).toEqual({
      agents: { defaults: { workspace: "w", models: { "a/b": { alias: "AB" } } } },
      auth: {},
    });
  });
});

describe("aliased provider helpers", () => {
  it("catalog variant seeds the alias and registers the catalog", () => {
    const next = applyAliasedProviderWithModelCatalog(EMPTY, {
      modelRef: "p/m",
      alias: "PM",
      providerId: "p",
      api: "openai-completions",
      baseUrl: "https://p.test",
      catalogModels: [{ id: "m", name: "M", reasoning: false, input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 1, maxTokens: 1 }],
    });
    expect(next.agents?.defaults?.models).toEqual({ "p/m": { alias: "PM" } });
    expect(next.models?.providers?.p?.baseUrl).toBe("https://p.test");
    expect(next.models?.providers?.p?.models?.map((m) => m.id)).toEqual(["m"]);
  });

  it("default-model variant seeds the alias and registers the model", () => {
    const next = applyAliasedProviderWithDefaultModel(EMPTY, {
      modelRef: "p/m",
      alias: "PM",
      providerId: "p",
      api: "anthropic-messages",
      baseUrl: "https://p.test",
      defaultModel: { id: "m", name: "M", reasoning: false, input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 1, maxTokens: 1 },
    });
    expect(next.agents?.defaults?.models).toEqual({ "p/m": { alias: "PM" } });
    expect(next.models?.providers?.p?.api).toBe("anthropic-messages");
    expect(next.models?.providers?.p?.models?.map((m) => m.id)).toEqual(["m"]);
  });
});

describe("defineCatalogProvider", () => {
  const spec = {
    modelRef: "p/m",
    alias: "PM",
    providerId: "p",
    api: "openai-completions" as const,
    baseUrl: "https://p.test",
    buildCatalog: () => [
      { id: "m", name: "M", reasoning: false, input: ["text" as const], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 1, maxTokens: 1 },
    ],
  };

  it("applyProvider registers the catalog but leaves the primary model alone", () => {
    const next = defineCatalogProvider(spec).applyProvider(EMPTY);
    expect(next.models?.providers?.p?.models?.map((m) => m.id)).toEqual(["m"]);
    expect(next.agents?.defaults?.model).toBeUndefined();
  });

  it("applyDefault also sets the primary model", () => {
    const next = defineCatalogProvider(spec).applyDefault(EMPTY);
    expect(next.agents?.defaults?.model).toEqual({ primary: "p/m" });
    expect(next.agents?.defaults?.models).toEqual({ "p/m": { alias: "PM" } });
  });
});

describe("regression: migrated alias-seeding callers produce the same config", () => {
  it("alias-only providers", () => {
    expect(applyOpenrouterProviderConfig(EMPTY)).toEqual({
      agents: { defaults: { models: { [OPENROUTER_DEFAULT_MODEL_REF]: { alias: "OpenRouter" } } } },
    });
    expect(applyKimiCodeProviderConfig(EMPTY)).toEqual({
      agents: { defaults: { models: { [KIMI_CODING_MODEL_REF]: { alias: "Kimi Coding" } } } },
    });
    expect(applyVercelAiGatewayProviderConfig(EMPTY)).toEqual({
      agents: { defaults: { models: { [VERCEL_AI_GATEWAY_DEFAULT_MODEL_REF]: { alias: "Vercel AI Gateway" } } } },
    });
    expect(applyOpencodeZenProviderConfig(EMPTY)).toEqual({
      agents: { defaults: { models: { [OPENCODE_ZEN_DEFAULT_MODEL_REF]: { alias: "Opus" } } } },
    });
    expect(applyOpenAIProviderConfig(EMPTY).agents?.defaults?.models?.[OPENAI_DEFAULT_MODEL]).toEqual({ alias: "GPT" });
  });

  it("venice provider config", () => {
    const next = applyVeniceProviderConfig(EMPTY);
    expect(next.agents?.defaults?.models).toEqual({ "venice/llama-3.3-70b": { alias: "Llama 3.3 70B" } });
    expect(next.models?.mode).toBe("merge");
    const provider = next.models?.providers?.venice;
    expect(provider?.baseUrl).toBe("https://api.venice.ai/api/v1");
    expect(provider?.api).toBe("openai-completions");
    expect(provider?.models?.[0]).toMatchObject({ id: "llama-3.3-70b", name: "Llama 3.3 70B" });
  });

  it("together provider config", () => {
    const next = applyTogetherProviderConfig(EMPTY);
    expect(next.agents?.defaults?.models).toEqual({ "together/moonshotai/Kimi-K2.5": { alias: "Together AI" } });
    const provider = next.models?.providers?.together;
    expect(provider?.baseUrl).toBe("https://api.together.xyz/v1");
    expect(provider?.api).toBe("openai-completions");
    expect(provider?.models?.[0]).toMatchObject({ id: "zai-org/GLM-4.7", name: "GLM 4.7 Fp8" });
  });

  it("huggingface provider config", () => {
    const next = applyHuggingfaceProviderConfig(EMPTY);
    expect(next.agents?.defaults?.models).toEqual({ "huggingface/deepseek-ai/DeepSeek-R1": { alias: "Hugging Face" } });
    const provider = next.models?.providers?.huggingface;
    expect(provider?.baseUrl).toBe("https://router.huggingface.co/v1");
    expect(provider?.api).toBe("openai-completions");
    expect(provider?.models?.[0]).toMatchObject({ id: "deepseek-ai/DeepSeek-R1", name: "DeepSeek R1" });
  });

  it("xai provider config", () => {
    const next = applyXaiProviderConfig(EMPTY);
    expect(next.agents?.defaults?.models).toEqual({ "xai/grok-4.7": { alias: "Grok" } });
    const provider = next.models?.providers?.xai;
    expect(provider?.baseUrl).toBe("https://api.x.ai/v1");
    expect(provider?.api).toBe("openai-completions");
    expect(provider?.models).toHaveLength(1);
    expect(provider?.models?.[0]).toMatchObject({ id: "grok-4.7", name: "Grok 4.7" });
  });
});
