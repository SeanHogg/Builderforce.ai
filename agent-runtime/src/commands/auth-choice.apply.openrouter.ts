import {
  applyProviderModel,
  ensureTokenOrApiKeyCredential,
  findStoredProfile,
} from "./auth-choice.apply.api-providers.shared.js";
import type { ApplyAuthChoiceParams, ApplyAuthChoiceResult } from "./auth-choice.apply.js";
import {
  applyAuthProfileConfig,
  applyOpenrouterConfig,
  applyOpenrouterProviderConfig,
  setOpenrouterApiKey,
  OPENROUTER_DEFAULT_MODEL_REF,
} from "./onboard-auth.js";

export async function applyAuthChoiceOpenRouter(
  params: ApplyAuthChoiceParams,
): Promise<ApplyAuthChoiceResult> {
  // A stored profile of any type is kept, with its own mode, and nothing is asked.
  const stored = await findStoredProfile(params, "openrouter");
  if (!stored) {
    await ensureTokenOrApiKeyCredential(params, {
      provider: "openrouter",
      envLabel: "OPENROUTER_API_KEY",
      tokenProviders: ["openrouter"],
      promptMessage: "Enter OpenRouter API key",
      setApiKey: setOpenrouterApiKey,
    });
  }
  const config = applyAuthProfileConfig(params.config, {
    profileId: stored?.profileId ?? "openrouter:default",
    provider: "openrouter",
    mode: stored?.type ?? "api_key",
  });
  return await applyProviderModel(params, config, {
    defaultModel: OPENROUTER_DEFAULT_MODEL_REF,
    noteDefault: OPENROUTER_DEFAULT_MODEL_REF,
    applyDefaultConfig: applyOpenrouterConfig,
    applyProviderConfig: applyOpenrouterProviderConfig,
  });
}
