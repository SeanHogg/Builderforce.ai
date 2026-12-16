import { describe, expect, it } from "vitest";
import { mapChildAgents, type ChildAgent } from "./childAgents.js";
import { foldProtocol } from "./reduceAgents.js";
import { initialWorld } from "./worldModel.js";

const child = (id: string, extra: Partial<ChildAgent> = {}): ChildAgent => ({ agentId: id, parentId: "chat:5", name: `worker ${id}`, label: "check the diff", ...extra });

describe("mapChildAgents (the ONE child mapping both hosts use)", () => {
  it("joins a new child under its owner with its task", () => {
    const { bodies, ids } = mapChildAgents([child("child:1")], new Set());
    expect(bodies).toEqual([
      { type: "agent.joined", agentId: "child:1", role: "child", name: "worker child:1", parentId: "chat:5", source: "child" },
      { type: "agent.status", agentId: "child:1", task: "check the diff" },
    ]);
    expect([...ids]).toEqual(["child:1"]);
  });

  it("joins a review or verify slice as crew; a code slice or one with no role is not", () => {
    const { bodies } = mapChildAgents([child("a", { role: "review" }), child("b", { role: "verify" }), child("c", { role: "code" }), child("d")], new Set());
    expect(bodies.flatMap((body) => (body.type === "agent.joined" ? [[body.agentId, body.crew === true]] : []))).toEqual([["a", true], ["b", true], ["c", false], ["d", false]]);
  });

  it("says nothing of a known child, leaves the ones no longer listed, and leaves out an empty name or task", () => {
    expect(mapChildAgents([child("a")], new Set(["a", "b"])).bodies).toEqual([{ type: "agent.left", agentId: "b", reason: "finished" }]);
    expect(mapChildAgents([child("a", { name: "", label: "" })], new Set()).bodies).toEqual([{ type: "agent.joined", agentId: "a", role: "child", parentId: "chat:5", source: "child" }]);
  });

  it("folds to a crew figure tethered to its owner, gone once it left", () => {
    const joined = mapChildAgents([child("r", { role: "review" })], new Set());
    let state = joined.bodies.reduce((world, body, seq) => foldProtocol(world, body, { seq, ts: seq }), initialWorld());
    expect(state.agents[0]).toMatchObject({ id: "r", parentId: "chat:5", crew: true });
    state = mapChildAgents([], joined.ids).bodies.reduce((world, body) => foldProtocol(world, body, { seq: 9, ts: 9 }), state);
    expect(state.agents).toEqual([]);
  });
});
