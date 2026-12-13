import { OPENCODE_ZEN_DEFAULT_MODEL_REF } from "../agents/opencode-zen-models.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { applyAgentDefaultModelPrimary, applyAgentModelAlias } from "./onboard-auth.config-shared.js";

export function applyOpencodeZenProviderConfig(cfg: BuilderForceAgentsConfig): BuilderForceAgentsConfig {
  // Use the built-in opencode provider from pi-ai; only seed the allowlist alias.
  return applyAgentModelAlias(cfg, OPENCODE_ZEN_DEFAULT_MODEL_REF, "Opus");
}

export function applyOpencodeZenConfig(cfg: BuilderForceAgentsConfig): BuilderForceAgentsConfig {
  const next = applyOpencodeZenProviderConfig(cfg);
  return applyAgentDefaultModelPrimary(next, OPENCODE_ZEN_DEFAULT_MODEL_REF);
}
