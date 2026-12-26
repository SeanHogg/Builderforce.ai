import type { BuilderForceAgentsConfig } from "./types.js";

/** True when the config names a default model or carries any model catalog settings. */
export function hasConfiguredModelOrAuth(config: BuilderForceAgentsConfig): boolean {
  const defaultsModel = config.agents?.defaults?.model;
  const hasDefaultModel =
    typeof defaultsModel?.primary === "string" && defaultsModel.primary.trim().length > 0;
  const hasModelCatalog =
    Boolean(config.models) && Object.keys(config.models as Record<string, unknown>).length > 0;
  return hasDefaultModel || hasModelCatalog;
}
