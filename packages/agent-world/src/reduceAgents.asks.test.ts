import { describe, expect, it } from "vitest";
import type { ProtocolBody } from "./protocol.js";
import { answerAsk, foldProtocol, isAsked, raiseAsk, withAsks } from "./reduceAgents.js";
import { initialWorld, type WorldState } from "./worldModel.js";

const fold = (state: WorldState, ...bodies: ProtocolBody[]): WorldState => bodies.reduce((world, body, i) => foldProtocol(world, body, { seq: i + 1, ts: 500 + i }), state);
const join = (agentId: string): ProtocolBody => ({ type: "agent.joined", agentId, role: "chat", source: "chat" });
const approval = (agentId: string, askId: string): ProtocolBody => ({ type: "agent.waiting", agentId, askId, kind: "approval", question: "write x?", options: [], tool: "write_file" });

describe("the ask model", () => {
  it("raises one pending ask with agent, question, options and kind, and holds the agent as waiting", () => {
    const world = fold(initialWorld(), join("a"), { type: "agent.waiting", agentId: "a", askId: "k1", kind: "question", question: "which db?", options: ["pg", "sqlite"] });
    expect(world.asks).toEqual([{ id: "k1", agentId: "a", kind: "question", question: "which db?", options: ["pg", "sqlite"], ts: 501 }]);
    expect(world.agents[0]!.state).toBe("waiting");
    expect(isAsked(world, "a")).toBe(true);
  });

  it("projects only approvals into the office view's list, from the one ask list", () => {
    const world = fold(initialWorld(), join("a"), approval("a", "p1"), { type: "agent.waiting", agentId: "a", askId: "q1", kind: "question", question: "?", options: [] });
    expect(world.asks.map((ask) => ask.id)).toEqual(["p1", "q1"]);
    expect(world.approvals).toEqual([{ id: "p1", agentId: "a", tool: "write_file", summary: "write x?", ts: 501 }]);
  });

  it("resolves an approval and a question through the one function, releasing the agent only when nothing else holds it", () => {
    const world = fold(initialWorld(), join("a"), approval("a", "p1"), { type: "agent.waiting", agentId: "a", askId: "q1", kind: "question", question: "?", options: [] });
    const one = answerAsk(world, "p1");
    expect(one.asks.map((ask) => ask.id)).toEqual(["q1"]);
    expect(one.approvals).toEqual([]);
    expect(one.agents[0]!.state).toBe("waiting");
    expect(answerAsk(one, "q1").agents[0]!.state).toBe("executing");
  });

  it("agent.answered and agent.approved both resolve by ask id", () => {
    const base = fold(initialWorld(), join("a"), approval("a", "p1"));
    expect(foldProtocol(base, { type: "agent.approved", askId: "p1", approved: false, by: "person" }, { seq: 9, ts: 9 }).asks).toEqual([]);
    expect(foldProtocol(base, { type: "agent.answered", askId: "p1" }, { seq: 9, ts: 9 }).asks).toEqual([]);
  });

  it("regression: the first answer wins, a second for the same ask changes nothing", () => {
    const base = fold(initialWorld(), join("a"), approval("a", "p1"));
    const answered = answerAsk(base, "p1");
    expect(answerAsk(answered, "p1")).toBe(answered);
  });

  it("raising the same ask twice keeps one record", () => {
    const world = fold(initialWorld(), join("a"), approval("a", "p1"), approval("a", "p1"));
    expect(world.asks).toHaveLength(1);
  });

  it("regression: raising an existing ask again updates it in place, keeping its position and the first non-empty question", () => {
    const world = fold(initialWorld(), join("a"), approval("a", "p1"), { type: "agent.waiting", agentId: "a", askId: "q1", kind: "question", question: "?", options: [] }, { ...approval("a", "p1"), question: "modal label" } as ProtocolBody);
    expect(world.asks.map((ask) => ask.id)).toEqual(["p1", "q1"]);
    expect(world.asks[0]!.question).toBe("write x?");
    expect(world.asks[0]!.tool).toBe("write_file");
    const empty = fold(initialWorld(), join("a"), { ...approval("a", "p2"), question: "" } as ProtocolBody, { ...approval("a", "p2"), question: "filled" } as ProtocolBody);
    expect(empty.asks[0]!.question).toBe("filled");
  });

  it("keeps the ask of an agent that is not in the world (its approval is still the person's to answer)", () => {
    const world = raiseAsk(initialWorld(), { type: "agent.waiting", agentId: "ghost", askId: "p1", kind: "approval", question: "?", options: [], tool: "t" }, 5);
    expect(world.asks).toHaveLength(1);
    expect(world.agents).toEqual([]);
  });

  it("withAsks is the one writer: asks and approvals never disagree", () => {
    const world = withAsks(initialWorld(), [{ id: "q", agentId: "a", kind: "question", question: "?", options: [], ts: 1 }]);
    expect(world.asks).toHaveLength(1);
    expect(world.approvals).toEqual([]);
  });
});
