import { beforeEach, describe, expect, it } from "vitest";
import {
  AGENT_DIR,
  createRunner,
  defaultNote,
  ENV_KEY,
  envQuestion,
  h,
  keyQuestion,
  resetAuthChoiceHarness,
  type RecordedEvent,
} from "./auth-choice.apply.test-harness.js";
import type { AuthChoice } from "./onboard-types.js";

const { applyAuthChoiceApiProviders } = await import("./auth-choice.apply.api-providers.js");
const onboardAuth = await import("./onboard-auth.js");
const { OPENCODE_ZEN_DEFAULT_MODEL } = await import("./opencode-zen-model-default.js");

const run = createRunner(applyAuthChoiceApiProviders);

beforeEach(resetAuthChoiceHarness);

type OrdinaryProvider = {
  authChoice: AuthChoice;
  provider: string;
  tokenProvider: string;
  envLabel: string;
  setter: string;
  prompt: string;
  model: string;
  intro?: [title: string, message: string];
  /** Moonshot sets its default model without announcing it. */
  silentDefault?: boolean;
};

const ORDINARY_PROVIDERS: OrdinaryProvider[] = [
  {
    authChoice: "ai-gateway-api-key",
    provider: "vercel-ai-gateway",
    tokenProvider: "vercel-ai-gateway",
    envLabel: "AI_GATEWAY_API_KEY",
    setter: "setVercelAiGatewayApiKey",
    prompt: "Enter Vercel AI Gateway API key",
    model: onboardAuth.VERCEL_AI_GATEWAY_DEFAULT_MODEL_REF,
  },
  {
    authChoice: "moonshot-api-key",
    provider: "moonshot",
    tokenProvider: "moonshot",
    envLabel: "MOONSHOT_API_KEY",
    setter: "setMoonshotApiKey",
    prompt: "Enter Moonshot API key",
    model: onboardAuth.MOONSHOT_DEFAULT_MODEL_REF,
    silentDefault: true,
  },
  {
    authChoice: "moonshot-api-key-cn",
    provider: "moonshot",
    tokenProvider: "moonshot",
    envLabel: "MOONSHOT_API_KEY",
    setter: "setMoonshotApiKey",
    prompt: "Enter Moonshot API key (.cn)",
    model: onboardAuth.MOONSHOT_DEFAULT_MODEL_REF,
    silentDefault: true,
  },
  {
    authChoice: "kimi-code-api-key",
    provider: "kimi-coding",
    tokenProvider: "kimi-code",
    envLabel: "KIMI_API_KEY",
    setter: "setKimiCodingApiKey",
    prompt: "Enter Kimi Coding API key",
    model: onboardAuth.KIMI_CODING_MODEL_REF,
    intro: [
      "Kimi Coding",
      "Kimi Coding uses a dedicated endpoint and API key.\nGet your API key at: https://www.kimi.com/code/en",
    ],
  },
  {
    authChoice: "xiaomi-api-key",
    provider: "xiaomi",
    tokenProvider: "xiaomi",
    envLabel: "XIAOMI_API_KEY",
    setter: "setXiaomiApiKey",
    prompt: "Enter Xiaomi API key",
    model: onboardAuth.XIAOMI_DEFAULT_MODEL_REF,
  },
  {
    authChoice: "venice-api-key",
    provider: "venice",
    tokenProvider: "venice",
    envLabel: "VENICE_API_KEY",
    setter: "setVeniceApiKey",
    prompt: "Enter Venice AI API key",
    model: onboardAuth.VENICE_DEFAULT_MODEL_REF,
    intro: [
      "Venice AI",
      "Venice AI provides privacy-focused inference with uncensored models.\nGet your API key at: https://venice.ai/settings/api\nSupports 'private' (fully private) and 'anonymized' (proxy) modes.",
    ],
  },
  {
    authChoice: "opencode-zen",
    provider: "opencode",
    tokenProvider: "opencode",
    envLabel: "OPENCODE_API_KEY",
    setter: "setOpencodeZenApiKey",
    prompt: "Enter OpenCode Zen API key",
    model: OPENCODE_ZEN_DEFAULT_MODEL,
    intro: [
      "OpenCode Zen",
      "OpenCode Zen provides access to Claude, GPT, Gemini, and more models.\nGet your API key at: https://opencode.ai/auth\nOpenCode Zen bills per request. Check your OpenCode dashboard for details.",
    ],
  },
  {
    authChoice: "together-api-key",
    provider: "together",
    tokenProvider: "together",
    envLabel: "TOGETHER_API_KEY",
    setter: "setTogetherApiKey",
    prompt: "Enter Together AI API key",
    model: onboardAuth.TOGETHER_DEFAULT_MODEL_REF,
    intro: [
      "Together AI",
      "Together AI provides access to leading open-source models including Llama, DeepSeek, Qwen, and more.\nGet your API key at: https://api.together.xyz/settings/api-keys",
    ],
  },
  {
    authChoice: "qianfan-api-key",
    provider: "qianfan",
    tokenProvider: "qianfan",
    envLabel: "QIANFAN_API_KEY",
    setter: "setQianfanApiKey",
    prompt: "Enter QIANFAN API key",
    model: onboardAuth.QIANFAN_DEFAULT_MODEL_REF,
    intro: [
      "QIANFAN",
      "Get your API key at: https://console.bce.baidu.com/qianfan/ais/console/apiKey\nAPI key format: bce-v3/ALTAK-...",
    ],
  },
];

describe.each(ORDINARY_PROVIDERS)("ordinary provider $authChoice", (p) => {
  const intro: RecordedEvent[] = p.intro ? [["note", ...p.intro]] : [];
  const modelNote: RecordedEvent[] = p.silentDefault ? [] : [defaultNote(p.model)];
  const stored = (key: string): RecordedEvent => [p.setter, key, AGENT_DIR];
  const opts = { tokenProvider: p.tokenProvider, token: " token-key; " };

  it("stores --token without a prompt and selects the default model", async () => {
    const result = await run(p.authChoice, { opts });

    expect(h.events).toEqual([stored("token-key"), ...modelNote]);
    expect(result?.config.auth?.profiles).toEqual({
      [`${p.provider}:default`]: { provider: p.provider, mode: "api_key" },
    });
    expect(result?.config.agents?.defaults?.model).toMatchObject({ primary: p.model });
    expect(result?.agentModelOverride).toBeUndefined();
  });

  it("still offers the environment key after --token was stored", async () => {
    h.envKeys.set(p.provider, ENV_KEY);

    await run(p.authChoice, { opts, acceptEnv: true });
    expect(h.events).toEqual([
      stored("token-key"),
      envQuestion(p.envLabel),
      stored(ENV_KEY),
      ...modelNote,
    ]);

    h.events.length = 0;
    await run(p.authChoice, { opts, acceptEnv: false });
    expect(h.events).toEqual([stored("token-key"), envQuestion(p.envLabel), ...modelNote]);
  });

  it("stores an accepted environment key", async () => {
    h.envKeys.set(p.provider, ENV_KEY);
    await run(p.authChoice, { acceptEnv: true });
    expect(h.events).toEqual([...intro, envQuestion(p.envLabel), stored(ENV_KEY), ...modelNote]);
  });

  it("prompts when the environment key is declined", async () => {
    h.envKeys.set(p.provider, ENV_KEY);
    await run(p.authChoice, { answers: ["typed-key"] });
    expect(h.events).toEqual([
      ...intro,
      envQuestion(p.envLabel),
      keyQuestion(p.prompt),
      stored("typed-key"),
      ...modelNote,
    ]);
  });

  it("prompts when there is no key, and returns an agent override", async () => {
    const result = await run(p.authChoice, {
      answers: ['export KEY="typed-key"'],
      opts: { tokenProvider: "someone-else", token: "ignored" },
      setDefaultModel: false,
      agentId: "agent-1",
    });

    expect(h.events).toEqual([
      ...intro,
      keyQuestion(p.prompt),
      stored("typed-key"),
      ["note", "Model configured", `Default model set to ${p.model} for agent "agent-1".`],
    ]);
    expect(result?.agentModelOverride).toBe(p.model);
    expect(result?.config.agents?.defaults?.model).toBeUndefined();
    expect(result?.config.agents?.defaults?.models).toHaveProperty([p.model]);
  });
});

describe("choice resolution", () => {
  it.each([
    ["openrouter", "setOpenrouterApiKey"],
    ["litellm", "setLitellmApiKey"],
    ["vercel-ai-gateway", "setVercelAiGatewayApiKey"],
    ["moonshot", "setMoonshotApiKey"],
    ["kimi-code", "setKimiCodingApiKey"],
    ["kimi-coding", "setKimiCodingApiKey"],
    ["google", "setGeminiApiKey"],
    ["zai", "setZaiApiKey"],
    ["xiaomi", "setXiaomiApiKey"],
    ["synthetic", "setSyntheticApiKey"],
    ["venice", "setVeniceApiKey"],
    ["together", "setTogetherApiKey"],
    ["huggingface", "setHuggingfaceApiKey"],
    ["opencode", "setOpencodeZenApiKey"],
    ["qianfan", "setQianfanApiKey"],
  ])("maps apiKey + tokenProvider=%s to %s", async (tokenProvider, setter) => {
    const result = await run("apiKey", {
      opts: { tokenProvider, token: "token-key" },
      selected: "global",
    });
    expect(result).not.toBeNull();
    expect(h.events[0]).toEqual([setter, "token-key", AGENT_DIR]);
  });

  it("maps apiKey + tokenProvider=cloudflare-ai-gateway to the gateway flow", async () => {
    await run("apiKey", {
      opts: { tokenProvider: "cloudflare-ai-gateway" },
      answers: ["account", "gateway", "typed-key"],
    });
    expect(h.events[0]).toEqual(["text", "Enter Cloudflare Account ID", "Account ID is required"]);
  });

  it("maps moonshot to the global endpoint, not the .cn one", async () => {
    const result = await run("apiKey", { opts: { tokenProvider: "moonshot", token: "k" } });
    expect(result?.config.models?.providers?.moonshot?.baseUrl).toBe(onboardAuth.MOONSHOT_BASE_URL);
  });

  it.each(["anthropic", "openai", "unknown", "constructor", " Kimi-Code "])(
    "returns null for apiKey + tokenProvider=%s",
    async (tokenProvider) => {
      expect(await run("apiKey", { opts: { tokenProvider, token: "k" } })).toBeNull();
      expect(h.events).toEqual([]);
    },
  );

  it("returns null for choices it does not own", async () => {
    expect(await run("apiKey")).toBeNull();
    expect(await run("minimax-api")).toBeNull();
    expect(await run("skip")).toBeNull();
  });

  it("accepts a differently cased kimi token provider on the kimi choice itself", async () => {
    await run("kimi-code-api-key", { opts: { tokenProvider: " Kimi-Code ", token: "token-key" } });
    expect(h.events[0]).toEqual(["setKimiCodingApiKey", "token-key", AGENT_DIR]);
  });
});
