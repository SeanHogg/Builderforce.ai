import { logConfigUpdated } from "../../config/logging.js";
import type { RuntimeEnv } from "../../runtime.js";
import { applyDefaultModelPrimaryUpdate, updateConfig } from "./shared.js";

function createSetPrimaryModelCommand(field: "model" | "imageModel", label: string) {
  return async (modelRaw: string, runtime: RuntimeEnv) => {
    const updated = await updateConfig((cfg) => {
      return applyDefaultModelPrimaryUpdate({ cfg, modelRaw, field });
    });

    logConfigUpdated(runtime);
    runtime.log(`${label}: ${updated.agents?.defaults?.[field]?.primary ?? modelRaw}`);
  };
}

export const modelsSetCommand = createSetPrimaryModelCommand("model", "Default model");
export const modelsSetImageCommand = createSetPrimaryModelCommand("imageModel", "Image model");
