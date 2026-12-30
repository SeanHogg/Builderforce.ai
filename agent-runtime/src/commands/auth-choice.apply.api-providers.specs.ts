import type {
  ApiKeyCredentialSpec,
  ProviderModelSpec,
} from "./auth-choice.apply.api-providers.shared.js";
import {
  applyKimiCodeConfig,
  applyKimiCodeProviderConfig,
  applyMoonshotConfig,
  applyMoonshotConfigCn,
  applyMoonshotProviderConfig,
  applyMoonshotProviderConfigCn,
  applyOpencodeZenConfig,
  applyOpencodeZenProviderConfig,
  applyQianfanConfig,
  applyQianfanProviderConfig,
  applyTogetherConfig,
  applyTogetherProviderConfig,
  applyVeniceConfig,
  applyVeniceProviderConfig,
  applyVercelAiGatewayConfig,
  applyVercelAiGatewayProviderConfig,
  applyXiaomiConfig,
  applyXiaomiProviderConfig,
  KIMI_CODING_MODEL_REF,
  MOONSHOT_DEFAULT_MODEL_REF,
  QIANFAN_DEFAULT_MODEL_REF,
  setKimiCodingApiKey,
  setMoonshotApiKey,
  setOpencodeZenApiKey,
  setQianfanApiKey,
  setTogetherApiKey,
  setVeniceApiKey,
  setVercelAiGatewayApiKey,
  setXiaomiApiKey,
  TOGETHER_DEFAULT_MODEL_REF,
  VENICE_DEFAULT_MODEL_REF,
  VERCEL_AI_GATEWAY_DEFAULT_MODEL_REF,
  XIAOMI_DEFAULT_MODEL_REF,
} from "./onboard-auth.js";
import type { AuthChoice } from "./onboard-types.js";
import { OPENCODE_ZEN_DEFAULT_MODEL } from "./opencode-zen-model-default.js";

/** A provider that only needs an API key, its `<provider>:default` profile and a default model. */
export type ApiKeyProviderSpec = {
  authChoice: AuthChoice;
  credential: ApiKeyCredentialSpec;
  model: ProviderModelSpec;
};

const MOONSHOT_CREDENTIAL = {
  provider: "moonshot",
  envLabel: "MOONSHOT_API_KEY",
  tokenProviders: ["moonshot"],
  setApiKey: setMoonshotApiKey,
} satisfies Partial<ApiKeyCredentialSpec>;

/** When two entries accept the same token provider, `apiKey` + that provider selects the first. */
export const API_KEY_PROVIDER_SPECS: readonly ApiKeyProviderSpec[] = [
  {
    authChoice: "ai-gateway-api-key",
    credential: {
      provider: "vercel-ai-gateway",
      envLabel: "AI_GATEWAY_API_KEY",
      tokenProviders: ["vercel-ai-gateway"],
      promptMessage: "Enter Vercel AI Gateway API key",
      setApiKey: setVercelAiGatewayApiKey,
    },
    model: {
      defaultModel: VERCEL_AI_GATEWAY_DEFAULT_MODEL_REF,
      noteDefault: VERCEL_AI_GATEWAY_DEFAULT_MODEL_REF,
      applyDefaultConfig: applyVercelAiGatewayConfig,
      applyProviderConfig: applyVercelAiGatewayProviderConfig,
    },
  },
  {
    authChoice: "moonshot-api-key",
    credential: { ...MOONSHOT_CREDENTIAL, promptMessage: "Enter Moonshot API key" },
    model: {
      defaultModel: MOONSHOT_DEFAULT_MODEL_REF,
      applyDefaultConfig: applyMoonshotConfig,
      applyProviderConfig: applyMoonshotProviderConfig,
    },
  },
  {
    authChoice: "moonshot-api-key-cn",
    credential: { ...MOONSHOT_CREDENTIAL, promptMessage: "Enter Moonshot API key (.cn)" },
    model: {
      defaultModel: MOONSHOT_DEFAULT_MODEL_REF,
      applyDefaultConfig: applyMoonshotConfigCn,
      applyProviderConfig: applyMoonshotProviderConfigCn,
    },
  },
  {
    authChoice: "kimi-code-api-key",
    credential: {
      provider: "kimi-coding",
      envLabel: "KIMI_API_KEY",
      tokenProviders: ["kimi-code", "kimi-coding"],
      normalizeTokenProvider: (raw) => raw.trim().toLowerCase(),
      introNote: {
        title: "Kimi Coding",
        lines: [
          "Kimi Coding uses a dedicated endpoint and API key.",
          "Get your API key at: https://www.kimi.com/code/en",
        ],
      },
      promptMessage: "Enter Kimi Coding API key",
      setApiKey: setKimiCodingApiKey,
    },
    model: {
      defaultModel: KIMI_CODING_MODEL_REF,
      noteDefault: KIMI_CODING_MODEL_REF,
      applyDefaultConfig: applyKimiCodeConfig,
      applyProviderConfig: applyKimiCodeProviderConfig,
    },
  },
  {
    authChoice: "xiaomi-api-key",
    credential: {
      provider: "xiaomi",
      envLabel: "XIAOMI_API_KEY",
      tokenProviders: ["xiaomi"],
      promptMessage: "Enter Xiaomi API key",
      setApiKey: setXiaomiApiKey,
    },
    model: {
      defaultModel: XIAOMI_DEFAULT_MODEL_REF,
      noteDefault: XIAOMI_DEFAULT_MODEL_REF,
      applyDefaultConfig: applyXiaomiConfig,
      applyProviderConfig: applyXiaomiProviderConfig,
    },
  },
  {
    authChoice: "venice-api-key",
    credential: {
      provider: "venice",
      envLabel: "VENICE_API_KEY",
      tokenProviders: ["venice"],
      introNote: {
        title: "Venice AI",
        lines: [
          "Venice AI provides privacy-focused inference with uncensored models.",
          "Get your API key at: https://venice.ai/settings/api",
          "Supports 'private' (fully private) and 'anonymized' (proxy) modes.",
        ],
      },
      promptMessage: "Enter Venice AI API key",
      setApiKey: setVeniceApiKey,
    },
    model: {
      defaultModel: VENICE_DEFAULT_MODEL_REF,
      noteDefault: VENICE_DEFAULT_MODEL_REF,
      applyDefaultConfig: applyVeniceConfig,
      applyProviderConfig: applyVeniceProviderConfig,
    },
  },
  {
    authChoice: "opencode-zen",
    credential: {
      provider: "opencode",
      envLabel: "OPENCODE_API_KEY",
      tokenProviders: ["opencode"],
      introNote: {
        title: "OpenCode Zen",
        lines: [
          "OpenCode Zen provides access to Claude, GPT, Gemini, and more models.",
          "Get your API key at: https://opencode.ai/auth",
          "OpenCode Zen bills per request. Check your OpenCode dashboard for details.",
        ],
      },
      promptMessage: "Enter OpenCode Zen API key",
      setApiKey: setOpencodeZenApiKey,
    },
    model: {
      defaultModel: OPENCODE_ZEN_DEFAULT_MODEL,
      noteDefault: OPENCODE_ZEN_DEFAULT_MODEL,
      applyDefaultConfig: applyOpencodeZenConfig,
      applyProviderConfig: applyOpencodeZenProviderConfig,
    },
  },
  {
    authChoice: "together-api-key",
    credential: {
      provider: "together",
      envLabel: "TOGETHER_API_KEY",
      tokenProviders: ["together"],
      introNote: {
        title: "Together AI",
        lines: [
          "Together AI provides access to leading open-source models including Llama, DeepSeek, Qwen, and more.",
          "Get your API key at: https://api.together.xyz/settings/api-keys",
        ],
      },
      promptMessage: "Enter Together AI API key",
      setApiKey: setTogetherApiKey,
    },
    model: {
      defaultModel: TOGETHER_DEFAULT_MODEL_REF,
      noteDefault: TOGETHER_DEFAULT_MODEL_REF,
      applyDefaultConfig: applyTogetherConfig,
      applyProviderConfig: applyTogetherProviderConfig,
    },
  },
  {
    authChoice: "qianfan-api-key",
    credential: {
      provider: "qianfan",
      envLabel: "QIANFAN_API_KEY",
      tokenProviders: ["qianfan"],
      introNote: {
        title: "QIANFAN",
        lines: [
          "Get your API key at: https://console.bce.baidu.com/qianfan/ais/console/apiKey",
          "API key format: bce-v3/ALTAK-...",
        ],
      },
      promptMessage: "Enter QIANFAN API key",
      setApiKey: setQianfanApiKey,
    },
    model: {
      defaultModel: QIANFAN_DEFAULT_MODEL_REF,
      noteDefault: QIANFAN_DEFAULT_MODEL_REF,
      applyDefaultConfig: applyQianfanConfig,
      applyProviderConfig: applyQianfanProviderConfig,
    },
  },
];
