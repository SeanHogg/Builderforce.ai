import { OPENAI_DEFAULT_MODEL } from "../agents/provider-model-defaults.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { ensureModelAllowlistEntry } from "./model-allowlist.js";
import { applyAgentModelAlias } from "./onboard-auth.config-shared.js";

export { OPENAI_DEFAULT_MODEL };

export function applyOpenAIProviderConfig(cfg: BuilderForceAgentsConfig): BuilderForceAgentsConfig {
  const next = ensureModelAllowlistEntry({
    cfg,
    modelRef: OPENAI_DEFAULT_MODEL,
  });
  return applyAgentModelAlias(next, OPENAI_DEFAULT_MODEL, "GPT");
}

export function applyOpenAIConfig(cfg: BuilderForceAgentsConfig): BuilderForceAgentsConfig {
  const next = applyOpenAIProviderConfig(cfg);
  return {
    ...next,
    agents: {
      ...next.agents,
      defaults: {
        ...next.agents?.defaults,
        model:
          next.agents?.defaults?.model && typeof next.agents.defaults.model === "object"
            ? {
                ...next.agents.defaults.model,
                primary: OPENAI_DEFAULT_MODEL,
              }
            : { primary: OPENAI_DEFAULT_MODEL },
      },
    },
  };
}
