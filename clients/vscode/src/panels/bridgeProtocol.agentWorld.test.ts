import { describe, expect, it } from "vitest";
import { AGENT_WORLD_HOST_MESSAGES, HOST_MESSAGES, KNOWLEDGE_HOST_MESSAGES } from "./bridgeProtocol";
import { worldGoPlace } from "./agentWorldFrames";

it("only accepts known Agent World destinations", () => {
  expect(worldGoPlace("insights:health")).toBe("health");
  expect(worldGoPlace("place:card:idea")).toBe("board");
  for (const target of ["insights:healthx", "place:card:", "place:card:other", "constructor", 1]) expect(worldGoPlace(target)).toBeUndefined();
});

describe("bridgeProtocol: Agent World messages", () => {
  it("accepts the Agent World messages in the Agent World set only", () => {
    expect(AGENT_WORLD_HOST_MESSAGES).toEqual([
      "agentWorld.replay",
      "agentWorld.openCommit",
      "agentWorld.projects",
      "agentWorld.selectProject",
      "agentWorld.library",
      "agentWorld.connect",
      "agentWorld.go",
    ]);
    for (const type of AGENT_WORLD_HOST_MESSAGES) {
      expect(KNOWLEDGE_HOST_MESSAGES).not.toContain(type);
      expect(HOST_MESSAGES).toContain(type);
    }
  });
});
