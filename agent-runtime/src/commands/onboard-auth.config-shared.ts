import type { BuilderForceAgentsConfig } from "../config/config.js";
import type { AgentModelEntryConfig } from "../config/types.agent-defaults.js";
import type {
  ModelApi,
  ModelDefinitionConfig,
  ModelProviderConfig,
} from "../config/types.models.js";

function extractAgentDefaultModelFallbacks(model: unknown): string[] | undefined {
  if (!model || typeof model !== "object") {
    return undefined;
  }
  if (!("fallbacks" in model)) {
    return undefined;
  }
  const fallbacks = (model as { fallbacks?: unknown }).fallbacks;
  return Array.isArray(fallbacks) ? fallbacks.map((v) => String(v)) : undefined;
}

export function applyOnboardAuthAgentModelsAndProviders(
  cfg: BuilderForceAgentsConfig,
  params: {
    agentModels: Record<string, AgentModelEntryConfig>;
    providers: Record<string, ModelProviderConfig>;
  },
): BuilderForceAgentsConfig {
  return {
    ...cfg,
    agents: {
      ...cfg.agents,
      defaults: {
        ...cfg.agents?.defaults,
        models: params.agentModels,
      },
    },
    models: {
      mode: cfg.models?.mode ?? "merge",
      providers: params.providers,
    },
  };
}

export function applyAgentDefaultModelPrimary(
  cfg: BuilderForceAgentsConfig,
  primary: string,
): BuilderForceAgentsConfig {
  const existingFallbacks = extractAgentDefaultModelFallbacks(cfg.agents?.defaults?.model);
  return {
    ...cfg,
    agents: {
      ...cfg.agents,
      defaults: {
        ...cfg.agents?.defaults,
        model: {
          ...(existingFallbacks ? { fallbacks: existingFallbacks } : undefined),
          primary,
        },
      },
    },
  };
}

/** Allowlist map with `modelRef` seeded; an existing alias is preserved. */
export function withModelAlias(
  cfg: BuilderForceAgentsConfig,
  modelRef: string,
  alias: string,
): Record<string, AgentModelEntryConfig> {
  const models = { ...cfg.agents?.defaults?.models };
  models[modelRef] = {
    ...models[modelRef],
    alias: models[modelRef]?.alias ?? alias,
  };
  return models;
}

/** Seed only the allowlist alias for `modelRef` (no provider/model changes). */
export function applyAgentModelAlias(
  cfg: BuilderForceAgentsConfig,
  modelRef: string,
  alias: string,
): BuilderForceAgentsConfig {
  return {
    ...cfg,
    agents: {
      ...cfg.agents,
      defaults: {
        ...cfg.agents?.defaults,
        models: withModelAlias(cfg, modelRef, alias),
      },
    },
  };
}

/** Seed the alias, then register a provider with a catalog of models. */
export function applyAliasedProviderWithModelCatalog(
  cfg: BuilderForceAgentsConfig,
  params: {
    modelRef: string;
    alias: string;
    providerId: string;
    api: ModelApi;
    baseUrl: string;
    catalogModels: ModelDefinitionConfig[];
  },
): BuilderForceAgentsConfig {
  return applyProviderConfigWithModelCatalog(cfg, {
    agentModels: withModelAlias(cfg, params.modelRef, params.alias),
    providerId: params.providerId,
    api: params.api,
    baseUrl: params.baseUrl,
    catalogModels: params.catalogModels,
  });
}

/**
 * Data-driven pair of onboarding appliers for a catalog provider: `applyProvider`
 * registers the provider + catalog without touching the default model, `applyDefault`
 * also sets it as the primary model.
 */
export function defineCatalogProvider(spec: {
  modelRef: string;
  alias: string;
  providerId: string;
  api: ModelApi;
  baseUrl: string;
  buildCatalog: () => ModelDefinitionConfig[];
}): {
  applyProvider: (cfg: BuilderForceAgentsConfig) => BuilderForceAgentsConfig;
  applyDefault: (cfg: BuilderForceAgentsConfig) => BuilderForceAgentsConfig;
} {
  const applyProvider = (cfg: BuilderForceAgentsConfig) =>
    applyAliasedProviderWithModelCatalog(cfg, {
      modelRef: spec.modelRef,
      alias: spec.alias,
      providerId: spec.providerId,
      api: spec.api,
      baseUrl: spec.baseUrl,
      catalogModels: spec.buildCatalog(),
    });
  return {
    applyProvider,
    applyDefault: (cfg) => applyAgentDefaultModelPrimary(applyProvider(cfg), spec.modelRef),
  };
}

/** Seed the alias, then register a provider with a single default model. */
export function applyAliasedProviderWithDefaultModel(
  cfg: BuilderForceAgentsConfig,
  params: {
    modelRef: string;
    alias: string;
    providerId: string;
    api: ModelApi;
    baseUrl: string;
    defaultModel: ModelDefinitionConfig;
    defaultModelId?: string;
  },
): BuilderForceAgentsConfig {
  return applyProviderConfigWithDefaultModel(cfg, {
    agentModels: withModelAlias(cfg, params.modelRef, params.alias),
    providerId: params.providerId,
    api: params.api,
    baseUrl: params.baseUrl,
    defaultModel: params.defaultModel,
    defaultModelId: params.defaultModelId,
  });
}

export function applyProviderConfigWithDefaultModels(
  cfg: BuilderForceAgentsConfig,
  params: {
    agentModels: Record<string, AgentModelEntryConfig>;
    providerId: string;
    api: ModelApi;
    baseUrl: string;
    defaultModels: ModelDefinitionConfig[];
    defaultModelId?: string;
  },
): BuilderForceAgentsConfig {
  const providers = { ...cfg.models?.providers } as Record<string, ModelProviderConfig>;
  const existingProvider = providers[params.providerId] as ModelProviderConfig | undefined;

  const existingModels: ModelDefinitionConfig[] = Array.isArray(existingProvider?.models)
    ? existingProvider.models
    : [];

  const defaultModels = params.defaultModels;
  const defaultModelId = params.defaultModelId ?? defaultModels[0]?.id;
  const hasDefaultModel = defaultModelId
    ? existingModels.some((model) => model.id === defaultModelId)
    : true;
  const mergedModels =
    existingModels.length > 0
      ? hasDefaultModel || defaultModels.length === 0
        ? existingModels
        : [...existingModels, ...defaultModels]
      : defaultModels;
  providers[params.providerId] = buildProviderConfig({
    existingProvider,
    api: params.api,
    baseUrl: params.baseUrl,
    mergedModels,
    fallbackModels: defaultModels,
  });

  return applyOnboardAuthAgentModelsAndProviders(cfg, {
    agentModels: params.agentModels,
    providers,
  });
}

export function applyProviderConfigWithDefaultModel(
  cfg: BuilderForceAgentsConfig,
  params: {
    agentModels: Record<string, AgentModelEntryConfig>;
    providerId: string;
    api: ModelApi;
    baseUrl: string;
    defaultModel: ModelDefinitionConfig;
    defaultModelId?: string;
  },
): BuilderForceAgentsConfig {
  return applyProviderConfigWithDefaultModels(cfg, {
    agentModels: params.agentModels,
    providerId: params.providerId,
    api: params.api,
    baseUrl: params.baseUrl,
    defaultModels: [params.defaultModel],
    defaultModelId: params.defaultModelId ?? params.defaultModel.id,
  });
}

export function applyProviderConfigWithModelCatalog(
  cfg: BuilderForceAgentsConfig,
  params: {
    agentModels: Record<string, AgentModelEntryConfig>;
    providerId: string;
    api: ModelApi;
    baseUrl: string;
    catalogModels: ModelDefinitionConfig[];
  },
): BuilderForceAgentsConfig {
  const providers = { ...cfg.models?.providers } as Record<string, ModelProviderConfig>;
  const existingProvider = providers[params.providerId] as ModelProviderConfig | undefined;
  const existingModels: ModelDefinitionConfig[] = Array.isArray(existingProvider?.models)
    ? existingProvider.models
    : [];

  const catalogModels = params.catalogModels;
  const mergedModels =
    existingModels.length > 0
      ? [
          ...existingModels,
          ...catalogModels.filter(
            (model) => !existingModels.some((existing) => existing.id === model.id),
          ),
        ]
      : catalogModels;
  providers[params.providerId] = buildProviderConfig({
    existingProvider,
    api: params.api,
    baseUrl: params.baseUrl,
    mergedModels,
    fallbackModels: catalogModels,
  });

  return applyOnboardAuthAgentModelsAndProviders(cfg, {
    agentModels: params.agentModels,
    providers,
  });
}

function buildProviderConfig(params: {
  existingProvider: ModelProviderConfig | undefined;
  api: ModelApi;
  baseUrl: string;
  mergedModels: ModelDefinitionConfig[];
  fallbackModels: ModelDefinitionConfig[];
}): ModelProviderConfig {
  const { apiKey: existingApiKey, ...existingProviderRest } = (params.existingProvider ?? {}) as {
    apiKey?: string;
  };
  const normalizedApiKey = typeof existingApiKey === "string" ? existingApiKey.trim() : undefined;

  return {
    ...existingProviderRest,
    baseUrl: params.baseUrl,
    api: params.api,
    ...(normalizedApiKey ? { apiKey: normalizedApiKey } : {}),
    models: params.mergedModels.length > 0 ? params.mergedModels : params.fallbackModels,
  };
}
