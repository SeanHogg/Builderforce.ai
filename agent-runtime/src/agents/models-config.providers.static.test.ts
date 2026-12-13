import { describe, expect, it } from "vitest";
import {
  buildBuilderForceAgentsllmProvider,
  buildMinimaxApiProvider,
  buildMinimaxPortalProvider,
  buildNvidiaProvider,
  buildQianfanProvider,
} from "./models-config.providers.js";
import { buildStaticOpenAiProvider } from "./staticOpenAiProvider.js";

const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const MINIMAX_COST = { input: 15, output: 60, cacheRead: 2, cacheWrite: 10 };

describe("buildStaticOpenAiProvider", () => {
  it("applies text-only, non-reasoning defaults and the shared cost", () => {
    const provider = buildStaticOpenAiProvider({
      baseUrl: "https://example.test/v1",
      cost: ZERO_COST,
      models: [
        { id: "a", name: "A", contextWindow: 10, maxTokens: 5 },
        { id: "b", name: "B", contextWindow: 20, maxTokens: 6, reasoning: true, input: ["text", "image"] },
      ],
    });
    expect(provider).toEqual({
      baseUrl: "https://example.test/v1",
      api: "openai-completions",
      models: [
        { id: "a", name: "A", reasoning: false, input: ["text"], cost: ZERO_COST, contextWindow: 10, maxTokens: 5 },
        { id: "b", name: "B", reasoning: true, input: ["text", "image"], cost: ZERO_COST, contextWindow: 20, maxTokens: 6 },
      ],
    });
  });
});

describe("regression: static provider builders keep their exact output", () => {
  it("minimax api provider = portal models + VL vision model", () => {
    const api = buildMinimaxApiProvider();
    const portal = buildMinimaxPortalProvider();
    expect(api.baseUrl).toBe("https://api.minimax.io/anthropic");
    expect(api.api).toBe("anthropic-messages");
    expect(portal.baseUrl).toBe(api.baseUrl);
    expect(portal.api).toBe("anthropic-messages");
    expect(portal.models).toEqual([
      { id: "MiniMax-M3.1-Flash-Preview", name: "MiniMax M3.1 Flash Preview", reasoning: true, input: ["text", "image"], cost: MINIMAX_COST, contextWindow: 1_000_000, maxTokens: 8192 },
      { id: "MiniMax-M3", name: "MiniMax M3", reasoning: true, input: ["text", "image"], cost: MINIMAX_COST, contextWindow: 1_000_000, maxTokens: 8192 },
      { id: "MiniMax-M2.7", name: "MiniMax M2.7", reasoning: true, input: ["text"], cost: MINIMAX_COST, contextWindow: 204_800, maxTokens: 8192 },
      { id: "MiniMax-M2.7-highspeed", name: "MiniMax M2.7 Highspeed", reasoning: true, input: ["text"], cost: MINIMAX_COST, contextWindow: 204_800, maxTokens: 8192 },
    ]);
    expect(api.models).toEqual([
      ...(portal.models ?? []),
      { id: "MiniMax-VL-01", name: "MiniMax VL 01", reasoning: false, input: ["text", "image"], cost: MINIMAX_COST, contextWindow: 204800, maxTokens: 8192 },
    ]);
  });

  it("qianfan provider", () => {
    const provider = buildQianfanProvider();
    expect(provider.baseUrl).toBe("https://qianfan.baidubce.com/v2");
    expect(provider.api).toBe("openai-completions");
    expect(provider.models).toEqual([
      { id: "deepseek-v3.2", name: "DEEPSEEK V3.2", reasoning: true, input: ["text"], cost: ZERO_COST, contextWindow: 98304, maxTokens: 32768 },
      { id: "ernie-5.0-thinking-preview", name: "ERNIE-5.0-Thinking-Preview", reasoning: true, input: ["text", "image"], cost: ZERO_COST, contextWindow: 119000, maxTokens: 64000 },
    ]);
  });

  it("nvidia provider", () => {
    const provider = buildNvidiaProvider();
    expect(provider.baseUrl).toBe("https://integrate.api.nvidia.com/v1");
    expect(provider.api).toBe("openai-completions");
    expect(provider.models).toEqual([
      { id: "nvidia/llama-3.1-nemotron-70b-instruct", name: "NVIDIA Llama 3.1 Nemotron 70B Instruct", reasoning: false, input: ["text"], cost: ZERO_COST, contextWindow: 131072, maxTokens: 4096 },
      { id: "meta/llama-3.3-70b-instruct", name: "Meta Llama 3.3 70B Instruct", reasoning: false, input: ["text"], cost: ZERO_COST, contextWindow: 131072, maxTokens: 4096 },
      { id: "nvidia/mistral-nemo-minitron-8b-8k-instruct", name: "NVIDIA Mistral NeMo Minitron 8B Instruct", reasoning: false, input: ["text"], cost: ZERO_COST, contextWindow: 8192, maxTokens: 2048 },
    ]);
  });

  it("builderforce agents-llm provider", () => {
    const provider = buildBuilderForceAgentsllmProvider();
    expect(provider.api).toBe("openai-completions");
    expect(provider.models?.map((m) => [m.id, m.name])).toEqual([
      ["auto", "BuilderForceAgentsLLM Auto (free pool)"],
      ["poolside/laguna-s-2.1:free", "Laguna S 2.1 coder (262k ctx)"],
      ["google/gemma-4-31b-it:free", "Gemma 4 31B (262k ctx)"],
      ["nvidia/nemotron-3-super-120b-a12b:free", "Nemotron 3 Super 120B (262k ctx)"],
    ]);
    for (const model of provider.models ?? []) {
      expect(model).toMatchObject({
        reasoning: false,
        input: ["text"],
        cost: ZERO_COST,
        contextWindow: 262144,
        maxTokens: 8192,
      });
    }
  });
});
