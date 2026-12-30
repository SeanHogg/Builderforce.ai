import { normalizeApiKeyInput } from "./auth-choice.api-key.js";
import { createAuthChoiceAgentModelNoter } from "./auth-choice.apply-helpers.js";
import {
  applyProviderModel,
  confirmEnvApiKey,
  ensureApiKeyCredential,
  ensureTokenOrApiKeyCredential,
  findStoredProfile,
  promptApiKey,
  withApiKeyProfile,
  type ApiKeyCredentialSpec,
} from "./auth-choice.apply.api-providers.shared.js";
import { applyAuthChoiceHuggingface } from "./auth-choice.apply.huggingface.js";
import type { ApplyAuthChoiceParams, ApplyAuthChoiceResult } from "./auth-choice.apply.js";
import { applyAuthChoiceOpenRouter } from "./auth-choice.apply.openrouter.js";
import {
  applyGoogleGeminiModelDefault,
  GOOGLE_GEMINI_DEFAULT_MODEL,
} from "./google-gemini-model-default.js";
import { applyAgentDefaultModelPrimary } from "./onboard-auth.config-shared.js";
import {
  applyCloudflareAiGatewayConfig,
  applyCloudflareAiGatewayProviderConfig,
  applyLitellmConfig,
  applyLitellmProviderConfig,
  applySyntheticConfig,
  applySyntheticProviderConfig,
  applyZaiConfig,
  applyZaiProviderConfig,
  CLOUDFLARE_AI_GATEWAY_DEFAULT_MODEL_REF,
  LITELLM_DEFAULT_MODEL_REF,
  setCloudflareAiGatewayConfig,
  setGeminiApiKey,
  setLitellmApiKey,
  setSyntheticApiKey,
  setZaiApiKey,
  SYNTHETIC_DEFAULT_MODEL_REF,
  ZAI_DEFAULT_MODEL_REF,
} from "./onboard-auth.js";
import type { AuthChoice } from "./onboard-types.js";
import { detectZaiEndpoint, type ZaiEndpointId } from "./zai-endpoint-detect.js";

export type SpecialApiProvider = {
  authChoice: AuthChoice;
  /** `--token-provider` values that select this entry for the generic `apiKey` choice. */
  tokenProviders: readonly string[];
  apply: (params: ApplyAuthChoiceParams) => Promise<ApplyAuthChoiceResult | null>;
};

const BUILDERFORCELLM_DEFAULT_MODEL = "builderforcellm/auto";

async function applyBuilderforceLlm(params: ApplyAuthChoiceParams): Promise<ApplyAuthChoiceResult> {
  await params.prompter.note(
    "Using BuilderForceAgentsLLM default proxy (no local API key required).",
    "BuilderForceAgentsLLM",
  );
  return await applyProviderModel(params, params.config, {
    defaultModel: BUILDERFORCELLM_DEFAULT_MODEL,
    noteDefault: BUILDERFORCELLM_DEFAULT_MODEL,
    applyDefaultConfig: (config) =>
      applyAgentDefaultModelPrimary(config, BUILDERFORCELLM_DEFAULT_MODEL),
    applyProviderConfig: (config) => config,
  });
}

const LITELLM_CREDENTIAL: ApiKeyCredentialSpec = {
  provider: "litellm",
  envLabel: "LITELLM_API_KEY",
  tokenProviders: ["litellm"],
  introNote: {
    title: "LiteLLM",
    lines: [
      "LiteLLM provides a unified API to 100+ LLM providers.",
      "Get your API key from your LiteLLM proxy or https://litellm.ai",
      "Default proxy runs on http://localhost:4000",
    ],
  },
  promptMessage: "Enter LiteLLM API key",
  setApiKey: setLitellmApiKey,
};

/** LiteLLM keeps the first stored profile, but only when it holds an API key. */
async function applyLitellm(params: ApplyAuthChoiceParams): Promise<ApplyAuthChoiceResult> {
  const stored = await findStoredProfile(params, "litellm");
  const existingProfileId = stored?.type === "api_key" ? stored.profileId : undefined;
  if (!existingProfileId) {
    await ensureTokenOrApiKeyCredential(params, LITELLM_CREDENTIAL);
  }
  return await applyProviderModel(
    params,
    withApiKeyProfile(params.config, "litellm", existingProfileId),
    {
      defaultModel: LITELLM_DEFAULT_MODEL_REF,
      noteDefault: LITELLM_DEFAULT_MODEL_REF,
      applyDefaultConfig: applyLitellmConfig,
      applyProviderConfig: applyLitellmProviderConfig,
    },
  );
}

type CloudflareGatewayIds = { accountId: string; gatewayId: string };

async function promptMissingCloudflareIds(
  params: ApplyAuthChoiceParams,
  given: CloudflareGatewayIds,
): Promise<CloudflareGatewayIds> {
  const promptId = async (message: string, requiredMessage: string): Promise<string> => {
    const value = await params.prompter.text({
      message,
      validate: (val) => (String(val ?? "").trim() ? undefined : requiredMessage),
    });
    return String(value ?? "").trim();
  };
  const accountId =
    given.accountId || (await promptId("Enter Cloudflare Account ID", "Account ID is required"));
  const gatewayId =
    given.gatewayId || (await promptId("Enter Cloudflare AI Gateway ID", "Gateway ID is required"));
  return { accountId, gatewayId };
}

/**
 * A complete set of options is stored without questions. Otherwise the environment key is
 * offered first, then the missing ids are asked for, then the key if there is still none.
 */
async function ensureCloudflareCredential(
  params: ApplyAuthChoiceParams,
): Promise<CloudflareGatewayIds> {
  const optsApiKey = normalizeApiKeyInput(params.opts?.cloudflareAiGatewayApiKey ?? "");
  let ids: CloudflareGatewayIds = {
    accountId: params.opts?.cloudflareAiGatewayAccountId?.trim() ?? "",
    gatewayId: params.opts?.cloudflareAiGatewayGatewayId?.trim() ?? "",
  };
  let apiKey = optsApiKey;
  if (!(ids.accountId && ids.gatewayId && optsApiKey)) {
    const envKey = await confirmEnvApiKey(params, {
      provider: "cloudflare-ai-gateway",
      envLabel: "CLOUDFLARE_AI_GATEWAY_API_KEY",
    });
    ids = await promptMissingCloudflareIds(params, ids);
    if (envKey !== undefined) {
      apiKey = normalizeApiKeyInput(envKey);
    } else if (!optsApiKey) {
      apiKey = await promptApiKey(params, "Enter Cloudflare AI Gateway API key");
    }
  }
  await setCloudflareAiGatewayConfig(ids.accountId, ids.gatewayId, apiKey, params.agentDir);
  return ids;
}

async function applyCloudflareAiGateway(
  params: ApplyAuthChoiceParams,
): Promise<ApplyAuthChoiceResult> {
  const ids = await ensureCloudflareCredential(params);
  const gateway = {
    accountId: ids.accountId || params.opts?.cloudflareAiGatewayAccountId,
    gatewayId: ids.gatewayId || params.opts?.cloudflareAiGatewayGatewayId,
  };
  return await applyProviderModel(
    params,
    withApiKeyProfile(params.config, "cloudflare-ai-gateway"),
    {
      defaultModel: CLOUDFLARE_AI_GATEWAY_DEFAULT_MODEL_REF,
      noteDefault: CLOUDFLARE_AI_GATEWAY_DEFAULT_MODEL_REF,
      applyDefaultConfig: (config) => applyCloudflareAiGatewayConfig(config, gateway),
      applyProviderConfig: (config) => applyCloudflareAiGatewayProviderConfig(config, gateway),
    },
  );
}

/** Gemini notes the global default only when it changed, and never touches the model allowlist. */
async function applyGemini(params: ApplyAuthChoiceParams): Promise<ApplyAuthChoiceResult> {
  await ensureApiKeyCredential(params, {
    provider: "google",
    envLabel: "GEMINI_API_KEY",
    tokenProviders: ["google"],
    promptMessage: "Enter Gemini API key",
    setApiKey: setGeminiApiKey,
  });
  const config = withApiKeyProfile(params.config, "google");
  if (!params.setDefaultModel) {
    await createAuthChoiceAgentModelNoter(params)(GOOGLE_GEMINI_DEFAULT_MODEL);
    return { config, agentModelOverride: GOOGLE_GEMINI_DEFAULT_MODEL };
  }
  const applied = applyGoogleGeminiModelDefault(config);
  if (applied.changed) {
    await params.prompter.note(
      `Default model set to ${GOOGLE_GEMINI_DEFAULT_MODEL}`,
      "Model configured",
    );
  }
  return { config: applied.next, agentModelOverride: undefined };
}

/** Synthetic never reads the environment, and only trims the key it is given. */
async function applySynthetic(params: ApplyAuthChoiceParams): Promise<ApplyAuthChoiceResult> {
  const optsToken = params.opts?.tokenProvider === "synthetic" ? params.opts.token : undefined;
  const key =
    optsToken ||
    (await params.prompter.text({
      message: "Enter Synthetic API key",
      validate: (value) => (value?.trim() ? undefined : "Required"),
    }));
  await setSyntheticApiKey(String(key ?? "").trim(), params.agentDir);
  return await applyProviderModel(params, withApiKeyProfile(params.config, "synthetic"), {
    defaultModel: SYNTHETIC_DEFAULT_MODEL_REF,
    noteDefault: SYNTHETIC_DEFAULT_MODEL_REF,
    applyDefaultConfig: applySyntheticConfig,
    applyProviderConfig: applySyntheticProviderConfig,
  });
}

/** Probe for the endpoint the key works on (and its model); ask when none answers. */
async function resolveZaiEndpoint(
  params: ApplyAuthChoiceParams,
  apiKey: string,
): Promise<{ endpoint: ZaiEndpointId; modelId?: string }> {
  const detected = await detectZaiEndpoint({ apiKey });
  if (detected) {
    await params.prompter.note(detected.note, "Z.AI endpoint");
    return { endpoint: detected.endpoint, modelId: detected.modelId };
  }
  const endpoint = await params.prompter.select<ZaiEndpointId>({
    message: "Select Z.AI endpoint",
    options: [
      {
        value: "coding-global",
        label: "Coding-Plan-Global",
        hint: "GLM Coding Plan Global (api.z.ai)",
      },
      {
        value: "coding-cn",
        label: "Coding-Plan-CN",
        hint: "GLM Coding Plan CN (open.bigmodel.cn)",
      },
      { value: "global", label: "Global", hint: "Z.AI Global (api.z.ai)" },
      { value: "cn", label: "CN", hint: "Z.AI CN (open.bigmodel.cn)" },
    ],
    initialValue: "global",
  });
  return { endpoint };
}

async function applyZai(
  params: ApplyAuthChoiceParams,
  fixedEndpoint?: ZaiEndpointId,
): Promise<ApplyAuthChoiceResult> {
  const apiKey = await ensureApiKeyCredential(params, {
    provider: "zai",
    envLabel: "ZAI_API_KEY",
    tokenProviders: ["zai"],
    promptMessage: "Enter Z.AI API key",
    setApiKey: setZaiApiKey,
  });
  const { endpoint, modelId } = fixedEndpoint
    ? { endpoint: fixedEndpoint, modelId: undefined }
    : await resolveZaiEndpoint(params, apiKey);
  const target = { endpoint, ...(modelId ? { modelId } : {}) };
  const defaultModel = modelId ? `zai/${modelId}` : ZAI_DEFAULT_MODEL_REF;
  return await applyProviderModel(params, withApiKeyProfile(params.config, "zai"), {
    defaultModel,
    noteDefault: defaultModel,
    applyDefaultConfig: (config) => applyZaiConfig(config, target),
    applyProviderConfig: (config) => applyZaiProviderConfig(config, target),
  });
}

/** Providers whose flow differs from the ordinary API-key one. */
export const SPECIAL_API_PROVIDERS: readonly SpecialApiProvider[] = [
  {
    authChoice: "openrouter-api-key",
    tokenProviders: ["openrouter"],
    apply: applyAuthChoiceOpenRouter,
  },
  { authChoice: "builderforcellm", tokenProviders: [], apply: applyBuilderforceLlm },
  { authChoice: "litellm-api-key", tokenProviders: ["litellm"], apply: applyLitellm },
  {
    authChoice: "cloudflare-ai-gateway-api-key",
    tokenProviders: ["cloudflare-ai-gateway"],
    apply: applyCloudflareAiGateway,
  },
  { authChoice: "gemini-api-key", tokenProviders: ["google"], apply: applyGemini },
  { authChoice: "zai-api-key", tokenProviders: ["zai"], apply: (params) => applyZai(params) },
  {
    authChoice: "zai-coding-global",
    tokenProviders: [],
    apply: (params) => applyZai(params, "coding-global"),
  },
  {
    authChoice: "zai-coding-cn",
    tokenProviders: [],
    apply: (params) => applyZai(params, "coding-cn"),
  },
  { authChoice: "zai-global", tokenProviders: [], apply: (params) => applyZai(params, "global") },
  { authChoice: "zai-cn", tokenProviders: [], apply: (params) => applyZai(params, "cn") },
  { authChoice: "synthetic-api-key", tokenProviders: ["synthetic"], apply: applySynthetic },
  {
    authChoice: "huggingface-api-key",
    tokenProviders: ["huggingface"],
    // The Hugging Face handler checks the choice itself, so it needs the resolved one.
    apply: (params) => applyAuthChoiceHuggingface({ ...params, authChoice: "huggingface-api-key" }),
  },
];
