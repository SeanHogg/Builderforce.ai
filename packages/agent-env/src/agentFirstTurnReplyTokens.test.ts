import { describe, expect, it } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import { agentFirstTurnReplyTokens } from "./createEnvAgentHost.js";

const model = (ceiling?: number): ModelTransport => ({ complete: async () => ({ content: "" }), ...(ceiling !== undefined ? { maxOutput: () => ceiling } : {}) });

describe("agentFirstTurnReplyTokens", () => {
  it("is the agent's own model-policy cap for its first turn: a fresh run plans (4096) with tools and chats (4096) without", () => {
    expect(agentFirstTurnReplyTokens({ id: "a", role: "code", tools: ["knowledge.search"] }, model())).toBe(4_096);
    expect(agentFirstTurnReplyTokens({ id: "a", role: "code", tools: [] }, model())).toBe(4_096);
  });

  it("regression: the policy's own role cap beats both a declared reply size and the model's known ceiling", () => {
    expect(agentFirstTurnReplyTokens({ id: "a", role: "code", tools: ["knowledge.search"], budget: { replyTokens: 50 } }, model(64_000))).toBe(4_096);
  });
});
