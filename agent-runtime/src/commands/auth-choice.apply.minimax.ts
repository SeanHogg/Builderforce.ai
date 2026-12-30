import {
  applyProviderModel,
  ensureApiKeyCredential,
  withApiKeyProfile,
} from "./auth-choice.apply.api-providers.shared.js";
import type { ApplyAuthChoiceParams, ApplyAuthChoiceResult } from "./auth-choice.apply.js";
import { applyAuthChoicePluginProvider } from "./auth-choice.apply.plugin-provider.js";
import {
  applyMinimaxApiConfig,
  applyMinimaxApiConfigCn,
  applyMinimaxApiProviderConfig,
  applyMinimaxApiProviderConfigCn,
  applyMinimaxConfig,
  applyMinimaxProviderConfig,
  setMinimaxApiKey,
} from "./onboard-auth.js";

const MINIMAX_MODEL_ID = "MiniMax-M3";
const MINIMAX_LIGHTNING_MODEL_ID = "MiniMax-M2.7-highspeed";

/** Both regions read MINIMAX_API_KEY, but each keeps its key in its own profile. */
async function ensureMinimaxApiKey(
  params: ApplyAuthChoiceParams,
  profileId: string,
  promptMessage: string,
): Promise<void> {
  await ensureApiKeyCredential(params, {
    provider: "minimax",
    envLabel: "MINIMAX_API_KEY",
    tokenProviders: [],
    promptMessage,
    setApiKey: (key, agentDir) => setMinimaxApiKey(key, agentDir, profileId),
  });
}

async function applyMinimaxPortal(
  params: ApplyAuthChoiceParams,
): Promise<ApplyAuthChoiceResult | null> {
  // Let user choose between Global/CN endpoints
  const endpoint = await params.prompter.select({
    message: "Select MiniMax endpoint",
    options: [
      { value: "oauth", label: "Global", hint: "OAuth for international users" },
      { value: "oauth-cn", label: "CN", hint: "OAuth for users in China" },
    ],
  });

  return await applyAuthChoicePluginProvider(params, {
    authChoice: "minimax-portal",
    pluginId: "minimax-portal-auth",
    providerId: "minimax-portal",
    methodId: endpoint,
    label: "MiniMax",
  });
}

async function applyMinimaxGlobal(
  params: ApplyAuthChoiceParams,
  modelId: string,
): Promise<ApplyAuthChoiceResult> {
  await ensureMinimaxApiKey(params, "minimax:default", "Enter MiniMax API key");
  return await applyProviderModel(params, withApiKeyProfile(params.config, "minimax"), {
    defaultModel: `minimax/${modelId}`,
    applyDefaultConfig: (config) => applyMinimaxApiConfig(config, modelId),
    applyProviderConfig: (config) => applyMinimaxApiProviderConfig(config, modelId),
  });
}

async function applyMinimaxCn(params: ApplyAuthChoiceParams): Promise<ApplyAuthChoiceResult> {
  await ensureMinimaxApiKey(params, "minimax-cn:default", "Enter MiniMax China API key");
  return await applyProviderModel(params, withApiKeyProfile(params.config, "minimax-cn"), {
    defaultModel: `minimax-cn/${MINIMAX_MODEL_ID}`,
    applyDefaultConfig: (config) => applyMinimaxApiConfigCn(config, MINIMAX_MODEL_ID),
    applyProviderConfig: (config) => applyMinimaxApiProviderConfigCn(config, MINIMAX_MODEL_ID),
  });
}

export async function applyAuthChoiceMiniMax(
  params: ApplyAuthChoiceParams,
): Promise<ApplyAuthChoiceResult | null> {
  switch (params.authChoice) {
    case "minimax-portal":
      return await applyMinimaxPortal(params);
    case "minimax-cloud":
    case "minimax-api":
      return await applyMinimaxGlobal(params, MINIMAX_MODEL_ID);
    case "minimax-api-lightning":
      return await applyMinimaxGlobal(params, MINIMAX_LIGHTNING_MODEL_ID);
    case "minimax-api-key-cn":
      return await applyMinimaxCn(params);
    case "minimax":
      return await applyProviderModel(params, params.config, {
        defaultModel: "lmstudio/minimax-m2.1-gs32",
        applyDefaultConfig: applyMinimaxConfig,
        applyProviderConfig: applyMinimaxProviderConfig,
      });
    default:
      return null;
  }
}
