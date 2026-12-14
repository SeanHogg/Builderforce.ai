import { describe, expect, it } from "vitest";
import type { ProtocolBody } from "./protocol.js";
import { foldProtocol } from "./reduceAgents.js";
import { initialWorld, type WorldState } from "./worldModel.js";

const fold = (state: WorldState, ...bodies: ProtocolBody[]): WorldState => bodies.reduce((world, body, i) => foldProtocol(world, body, { seq: i + 1, ts: 1000 + i }), state);
const joined: ProtocolBody = { type: "agent.joined", agentId: "a", role: "chat", source: "chat" };

describe("dependency and build churn in the file feed", () => {
  it("regression: npm-install churn under node_modules / dist is neither listed nor focused", () => {
    const world = fold(initialWorld(), joined,
      { type: "file.changed", agentId: "a", path: "src/a.ts" },
      { type: "file.changed", agentId: "a", path: "app/node_modules/left-pad/index.js" },
      { type: "file.changed", agentId: "a", path: "dist/bundle.js" });
    expect(world.files.map((file) => file.path)).toEqual(["src/a.ts"]);
    expect(world.agents[0]?.focus).toBe("src/a.ts");
  });

  it("regression: a tool touching a dependency path does not move the agent's focus", () => {
    const world = fold(initialWorld(), joined,
      { type: "agent.tool", agentId: "a", tool: "read_file", phase: "start", path: "src/a.ts" },
      { type: "agent.tool", agentId: "a", tool: "read_file", phase: "start", path: "node_modules/x/i.js" });
    expect(world.agents[0]?.focus).toBe("src/a.ts");
  });
});
