import { describe, expect, it } from "vitest";
import { AGENT_WORLD_HOST_MESSAGES, HOST_MESSAGES, KNOWLEDGE_HOST_MESSAGES } from "./bridgeProtocol";

describe("bridgeProtocol: Agent World messages", () => {
  it("accepts replay and openCommit in the Agent World set only", () => {
    expect(AGENT_WORLD_HOST_MESSAGES).toEqual(["agentWorld.replay", "agentWorld.openCommit"]);
    for (const type of AGENT_WORLD_HOST_MESSAGES) {
      expect(KNOWLEDGE_HOST_MESSAGES).not.toContain(type);
      expect(HOST_MESSAGES).toContain(type);
    }
  });
});
