import { describe, expect, it } from "vitest";
import { placeCalls, type CallPlace } from "./placeCalls.js";
import type { ProtocolBody } from "./protocol.js";
import { foldProtocol } from "./reduceAgents.js";
import { initialWorld, type WorldState } from "./worldModel.js";

const fold = (...bodies: ProtocolBody[]): WorldState => bodies.reduce((world, body, i) => foldProtocol(world, body, { seq: i + 1, ts: 1000 + i }), initialWorld());
const joined: ProtocolBody = { type: "agent.joined", agentId: "a", role: "chat", source: "chat" };
const executing: ProtocolBody = { type: "agent.status", agentId: "a", state: "executing" };
const call = (extra: Partial<Extract<ProtocolBody, { type: "agent.tool" }>>): ProtocolBody => ({ type: "agent.tool", agentId: "a", tool: "update", phase: "end", ...extra });
const placeOf: CallPlace = (tool, objects) => (tool === "shell" ? "canvas:terminal" : objects.includes("prd") ? "object:prd" : undefined);
const at = (...bodies: ProtocolBody[]) => placeCalls(fold(joined, executing, ...bodies), placeOf).agents[0]!.focus;

describe("placeCalls", () => {
  it("regression: an agent stands at the object its call names, before the file it also names", () => {
    expect(at(call({ objects: ["gone", "prd"], path: "src/a.ts" }))).toBe("object:prd");
  });

  it("regression: a tool that is a place by itself needs no object", () => {
    expect(at(call({ tool: "shell" }))).toBe("canvas:terminal");
  });

  it("a call that names no place leaves the agent at its file, and the world the same object", () => {
    expect(at(call({ path: "src/a.ts" }))).toBe("src/a.ts");
    const world = fold(joined, executing, call({ path: "src/a.ts" }));
    expect(placeCalls(world, placeOf)).toBe(world);
  });

  it("regression: the next call, and thinking again, leave the object", () => {
    expect(at(call({ objects: ["prd"] }), call({ path: "src/b.ts" }))).toBe("src/b.ts");
    expect(at(call({ objects: ["prd"] }), { type: "agent.status", agentId: "a", state: "thinking" })).toBeUndefined();
  });

  it("regression: an agent waits where the call it asks about works", () => {
    const ask: ProtocolBody = { type: "agent.waiting", agentId: "a", askId: "a:confirm", kind: "approval", question: "?", options: [], tool: "update", objects: ["prd"] };
    expect(at(call({ path: "src/a.ts" }), ask)).toBe("object:prd");
    expect(at(call({ path: "src/a.ts" }), { ...ask, tool: "shell", objects: undefined } as ProtocolBody)).toBe("canvas:terminal");
  });

  it("regression: of several questions, each agent waits at its own last one that names a call", () => {
    const ask = (agentId: string, askId: string, extra: object): ProtocolBody => ({ type: "agent.waiting", agentId, askId, kind: "approval", question: "?", options: [], ...extra });
    const world = placeCalls(fold(
      joined, { ...joined, agentId: "b" }, ask("a", "1", { tool: "update", objects: ["prd"] }), ask("b", "2", { tool: "update", objects: ["prd"] }),
      ask("a", "3", { tool: "shell" }), ask("a", "4", {}),
    ), placeOf);
    expect(world.agents.map(({ focus }) => focus)).toEqual(["canvas:terminal", "object:prd"]);
  });
});
