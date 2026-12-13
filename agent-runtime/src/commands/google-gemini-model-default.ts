import { GOOGLE_GEMINI_DEFAULT_MODEL } from "../agents/provider-model-defaults.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { applyAgentDefaultPrimaryModel } from "./model-default.js";

export { GOOGLE_GEMINI_DEFAULT_MODEL };

export function applyGoogleGeminiModelDefault(cfg: BuilderForceAgentsConfig): {
  next: BuilderForceAgentsConfig;
  changed: boolean;
} {
  return applyAgentDefaultPrimaryModel({ cfg, model: GOOGLE_GEMINI_DEFAULT_MODEL });
}
