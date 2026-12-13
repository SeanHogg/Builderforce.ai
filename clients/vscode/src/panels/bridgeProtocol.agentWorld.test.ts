import { describe, expect, it } from "vitest";
import { AGENT_WORLD_HOST_MESSAGES, HOST_MESSAGES, KNOWLEDGE_HOST_MESSAGES } from "./bridgeProtocol";

describe("bridgeProtocol: Agent World messages", () => {
  it("regression: agentWorld.replay is accepted and listed under the agent-world set, not the knowledge set", () => {
    expect(AGENT_WORLD_HOST_MESSAGES).toEqual(["agentWorld.replay"]);
    expect((KNOWLEDGE_HOST_MESSAGES as readonly string[]).includes("agentWorld.replay")).toBe(false);
    expect((HOST_MESSAGES as readonly string[]).includes("agentWorld.replay")).toBe(true);
  });
});
