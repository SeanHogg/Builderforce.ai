import type { ModelDefinitionConfig, ModelProviderConfig } from "../config/types.models.js";

export type StaticModelEntry = {
  id: string;
  name: string;
  contextWindow: number;
  maxTokens: number;
  reasoning?: boolean;
  input?: ModelDefinitionConfig["input"];
};

/**
 * One builder for static OpenAI-completions providers: shared cost and defaults
 * (text-only, non-reasoning) apply to each entry unless the entry overrides them.
 */
export function buildStaticOpenAiProvider(params: {
  baseUrl: string;
  cost: ModelDefinitionConfig["cost"];
  models: StaticModelEntry[];
}): ModelProviderConfig {
  return {
    baseUrl: params.baseUrl,
    api: "openai-completions",
    models: params.models.map((entry) => ({
      id: entry.id,
      name: entry.name,
      reasoning: entry.reasoning ?? false,
      input: entry.input ?? ["text"],
      cost: params.cost,
      contextWindow: entry.contextWindow,
      maxTokens: entry.maxTokens,
    })),
  };
}
