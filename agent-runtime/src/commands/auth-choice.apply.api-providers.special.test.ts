import { beforeEach, describe, expect, it, vi } from "vitest";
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

const detectZaiEndpoint = vi.hoisted(() => vi.fn());
vi.mock("./zai-endpoint-detect.js", () => ({ detectZaiEndpoint }));

const { applyAuthChoiceApiProviders } = await import("./auth-choice.apply.api-providers.js");
const onboardAuth = await import("./onboard-auth.js");
const { GOOGLE_GEMINI_DEFAULT_MODEL } = await import("./google-gemini-model-default.js");

const run = createRunner(applyAuthChoiceApiProviders);

beforeEach(() => {
  resetAuthChoiceHarness();
  detectZaiEndpoint.mockReset();
  detectZaiEndpoint.mockResolvedValue(null);
});

describe("builderforcellm", () => {
  it("needs no key and writes no profile", async () => {
    const result = await run("builderforcellm");
    expect(h.events).toEqual([
      [
        "note",
        "BuilderForceAgentsLLM",
        "Using BuilderForceAgentsLLM default proxy (no local API key required).",
      ],
      defaultNote("builderforcellm/auto"),
    ]);
    expect(result?.config.auth).toBeUndefined();
    expect(result?.config.agents?.defaults?.model).toEqual({ primary: "builderforcellm/auto" });
  });
});

describe("litellm", () => {
  const model = onboardAuth.LITELLM_DEFAULT_MODEL_REF;
  const intro: RecordedEvent = [
    "note",
    "LiteLLM",
    "LiteLLM provides a unified API to 100+ LLM providers.\nGet your API key from your LiteLLM proxy or https://litellm.ai\nDefault proxy runs on http://localhost:4000",
  ];

  it("keeps an existing API-key profile and asks nothing", async () => {
    h.envKeys.set("litellm", ENV_KEY);
    h.storedProfiles = { "litellm:work": { type: "api_key", provider: "litellm" } };
    const result = await run("litellm-api-key", {
      opts: { tokenProvider: "litellm", token: "ignored" },
    });
    expect(h.events).toEqual([defaultNote(model)]);
    expect(result?.config.auth?.profiles).toEqual({
      "litellm:work": { provider: "litellm", mode: "api_key" },
    });
  });

  it("does not offer the environment key after --token was stored", async () => {
    h.envKeys.set("litellm", ENV_KEY);
    await run("litellm-api-key", { opts: { tokenProvider: "litellm", token: "token-key" } });
    expect(h.events).toEqual([["setLitellmApiKey", "token-key", AGENT_DIR], defaultNote(model)]);
  });

  it("shows the intro, then the environment question, then the prompt", async () => {
    h.envKeys.set("litellm", ENV_KEY);
    await run("litellm-api-key", { answers: ["typed-key"] });
    expect(h.events).toEqual([
      intro,
      envQuestion("LITELLM_API_KEY"),
      keyQuestion("Enter LiteLLM API key"),
      ["setLitellmApiKey", "typed-key", AGENT_DIR],
      defaultNote(model),
    ]);
  });
});

describe("huggingface", () => {
  it("shows the intro, the environment question, the prompt, then the model list", async () => {
    h.envKeys.set("huggingface", ENV_KEY);
    const model = `${onboardAuth.HUGGINGFACE_DEFAULT_MODEL_REF}:cheapest`;
    const result = await run("huggingface-api-key", { answers: ["typed-key"], selected: model });
    expect(h.events).toEqual([
      [
        "note",
        "Hugging Face",
        "Hugging Face Inference Providers offer OpenAI-compatible chat completions.\nCreate a token at: https://huggingface.co/settings/tokens (fine-grained, 'Make calls to Inference Providers').",
      ],
      envQuestion("Hugging Face token"),
      keyQuestion("Enter Hugging Face API key (HF token)"),
      ["setHuggingfaceApiKey", "typed-key", AGENT_DIR],
      ["select", "Default Hugging Face model"],
      ["note", "Hugging Face", "Provider locked — router will choose backend by cost or speed."],
      defaultNote(model),
    ]);
    expect(result?.config.agents?.defaults?.model).toEqual({ primary: model });
  });
});

describe("cloudflare-ai-gateway", () => {
  const model = onboardAuth.CLOUDFLARE_AI_GATEWAY_DEFAULT_MODEL_REF;
  const label = "CLOUDFLARE_AI_GATEWAY_API_KEY";
  const accountQuestion = ["text", "Enter Cloudflare Account ID", "Account ID is required"];
  const gatewayQuestion = ["text", "Enter Cloudflare AI Gateway ID", "Gateway ID is required"];
  const stored = (key: string): RecordedEvent => [
    "setCloudflareAiGatewayConfig",
    "account",
    "gateway",
    key,
    AGENT_DIR,
  ];

  it("asks nothing when the options are complete, even with an environment key", async () => {
    h.envKeys.set("cloudflare-ai-gateway", ENV_KEY);
    const result = await run("cloudflare-ai-gateway-api-key", {
      opts: {
        cloudflareAiGatewayAccountId: " account ",
        cloudflareAiGatewayGatewayId: " gateway ",
        cloudflareAiGatewayApiKey: " opts-key ",
      },
    });
    expect(h.events).toEqual([stored("opts-key"), defaultNote(model)]);
    expect(result?.config.models?.providers?.["cloudflare-ai-gateway"]?.baseUrl).toContain(
      "account/gateway",
    );
  });

  it("asks for the missing ids only after the environment key is accepted", async () => {
    h.envKeys.set("cloudflare-ai-gateway", ENV_KEY);
    await run("cloudflare-ai-gateway-api-key", {
      acceptEnv: true,
      opts: { cloudflareAiGatewayAccountId: "account", cloudflareAiGatewayApiKey: "opts-key" },
      answers: [" gateway "],
    });
    expect(h.events).toEqual([
      envQuestion(label),
      gatewayQuestion,
      stored(ENV_KEY),
      defaultNote(model),
    ]);
  });

  it("falls back to the option key when the environment key is declined", async () => {
    h.envKeys.set("cloudflare-ai-gateway", ENV_KEY);
    await run("cloudflare-ai-gateway-api-key", {
      opts: { cloudflareAiGatewayApiKey: "opts-key" },
      answers: ["account", "gateway"],
    });
    expect(h.events).toEqual([
      envQuestion(label),
      accountQuestion,
      gatewayQuestion,
      stored("opts-key"),
      defaultNote(model),
    ]);
  });

  it("asks for the ids before the key when nothing is known", async () => {
    await run("cloudflare-ai-gateway-api-key", { answers: ["account", "gateway", "typed-key"] });
    expect(h.events).toEqual([
      accountQuestion,
      gatewayQuestion,
      keyQuestion("Enter Cloudflare AI Gateway API key"),
      stored("typed-key"),
      defaultNote(model),
    ]);
  });
});

describe("gemini", () => {
  const opts = { tokenProvider: "google", token: "token-key" };
  const stored = (key: string): RecordedEvent => ["setGeminiApiKey", key, AGENT_DIR];

  it("offers the environment key after --token and notes a changed default", async () => {
    h.envKeys.set("google", ENV_KEY);
    const result = await run("gemini-api-key", { opts, acceptEnv: true });
    expect(h.events).toEqual([
      stored("token-key"),
      envQuestion("GEMINI_API_KEY"),
      stored(ENV_KEY),
      defaultNote(GOOGLE_GEMINI_DEFAULT_MODEL),
    ]);
    expect(result?.config.auth?.profiles).toEqual({
      "google:default": { provider: "google", mode: "api_key" },
    });
  });

  it("stays quiet when Gemini already is the default", async () => {
    await run("gemini-api-key", {
      answers: ["typed-key"],
      config: { agents: { defaults: { model: { primary: GOOGLE_GEMINI_DEFAULT_MODEL } } } },
    });
    expect(h.events).toEqual([keyQuestion("Enter Gemini API key"), stored("typed-key")]);
  });

  it("returns an agent override without touching the model allowlist", async () => {
    const result = await run("gemini-api-key", { opts, setDefaultModel: false });
    expect(result?.agentModelOverride).toBe(GOOGLE_GEMINI_DEFAULT_MODEL);
    expect(result?.config.agents).toBeUndefined();
  });
});

describe("synthetic", () => {
  const model = onboardAuth.SYNTHETIC_DEFAULT_MODEL_REF;

  it("trims --token but does not unwrap it, and ignores the environment", async () => {
    h.envKeys.set("synthetic", ENV_KEY);
    await run("synthetic-api-key", {
      opts: { tokenProvider: "synthetic", token: ' KEY="token-key" ' },
    });
    expect(h.events).toEqual([
      ["setSyntheticApiKey", 'KEY="token-key"', AGENT_DIR],
      defaultNote(model),
    ]);
  });

  it("trims the typed key only", async () => {
    await run("synthetic-api-key", { answers: [" typed-key; "] });
    expect(h.events).toEqual([
      keyQuestion("Enter Synthetic API key"),
      ["setSyntheticApiKey", "typed-key;", AGENT_DIR],
      defaultNote(model),
    ]);
  });
});

describe("zai", () => {
  const stored = (key: string): RecordedEvent => ["setZaiApiKey", key, AGENT_DIR];

  it("uses the detected endpoint and model, probing with the key that was kept", async () => {
    h.envKeys.set("zai", ENV_KEY);
    detectZaiEndpoint.mockResolvedValue({
      endpoint: "coding-global",
      baseUrl: onboardAuth.ZAI_CODING_GLOBAL_BASE_URL,
      modelId: "glm-4.7",
      note: "detected",
    });
    const result = await run("zai-api-key", {
      acceptEnv: true,
      opts: { tokenProvider: "zai", token: "token-key" },
    });
    expect(detectZaiEndpoint).toHaveBeenCalledWith({ apiKey: ENV_KEY });
    expect(h.events).toEqual([
      stored("token-key"),
      envQuestion("ZAI_API_KEY"),
      stored(ENV_KEY),
      ["note", "Z.AI endpoint", "detected"],
      defaultNote("zai/glm-4.7"),
    ]);
    expect(result?.config.models?.providers?.zai?.baseUrl).toBe(
      onboardAuth.ZAI_CODING_GLOBAL_BASE_URL,
    );
    expect(result?.config.agents?.defaults?.model).toMatchObject({ primary: "zai/glm-4.7" });
  });

  it("asks for the endpoint after storing the key when none is detected", async () => {
    const result = await run("zai-api-key", { answers: ["typed-key"], selected: "cn" });
    expect(h.events).toEqual([
      keyQuestion("Enter Z.AI API key"),
      stored("typed-key"),
      ["select", "Select Z.AI endpoint"],
      defaultNote(onboardAuth.ZAI_DEFAULT_MODEL_REF),
    ]);
    expect(result?.config.models?.providers?.zai?.baseUrl).toBe(onboardAuth.ZAI_CN_BASE_URL);
  });

  it.each([
    ["zai-coding-global", onboardAuth.ZAI_CODING_GLOBAL_BASE_URL],
    ["zai-coding-cn", onboardAuth.ZAI_CODING_CN_BASE_URL],
    ["zai-global", onboardAuth.ZAI_GLOBAL_BASE_URL],
    ["zai-cn", onboardAuth.ZAI_CN_BASE_URL],
  ] as const)("%s fixes the endpoint without probing or asking", async (authChoice, baseUrl) => {
    const result = await run(authChoice, { answers: ["typed-key"] });
    expect(detectZaiEndpoint).not.toHaveBeenCalled();
    expect(h.events.map(([kind]) => kind)).toEqual(["text", "setZaiApiKey", "note"]);
    expect(result?.config.models?.providers?.zai?.baseUrl).toBe(baseUrl);
  });
});
