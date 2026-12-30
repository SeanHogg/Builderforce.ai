import { normalizeApiKeyInput } from "./auth-choice.api-key.js";
import {
  applyProviderModel,
  ensureApiKeyCredential,
  withApiKeyProfile,
} from "./auth-choice.apply.api-providers.shared.js";
import type { ApplyAuthChoiceParams, ApplyAuthChoiceResult } from "./auth-choice.apply.js";
import {
  applyXaiConfig,
  applyXaiProviderConfig,
  setXaiApiKey,
  XAI_DEFAULT_MODEL_REF,
} from "./onboard-auth.js";

export async function applyAuthChoiceXAI(
  params: ApplyAuthChoiceParams,
): Promise<ApplyAuthChoiceResult | null> {
  if (params.authChoice !== "xai-api-key") {
    return null;
  }

  // xAI has its own key option instead of the shared `--token`.
  const optsKey = params.opts?.xaiApiKey?.trim();
  if (optsKey) {
    await setXaiApiKey(normalizeApiKeyInput(optsKey), params.agentDir);
  } else {
    await ensureApiKeyCredential(params, {
      provider: "xai",
      envLabel: "XAI_API_KEY",
      tokenProviders: [],
      promptMessage: "Enter xAI API key",
      setApiKey: setXaiApiKey,
    });
  }

  return await applyProviderModel(params, withApiKeyProfile(params.config, "xai"), {
    defaultModel: XAI_DEFAULT_MODEL_REF,
    noteDefault: XAI_DEFAULT_MODEL_REF,
    applyDefaultConfig: applyXaiConfig,
    applyProviderConfig: applyXaiProviderConfig,
  });
}
