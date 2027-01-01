import { describe, expect, it } from "vitest";
import type { ProtocolBody } from "./protocol.js";
import { foldProtocol } from "./reduceAgents.js";
import { WORLD_LIMITS, initialWorld, type WorldState } from "./worldModel.js";

const stamp = { seq: 1, ts: 1000 };
const fold = (state: WorldState, ...bodies: ProtocolBody[]): WorldState => bodies.reduce((world, body, i) => foldProtocol(world, body, { seq: i + 1, ts: 1000 + i }), state);
const joined = (agentId: string, extra: Partial<Extract<ProtocolBody, { type: "agent.joined" }>> = {}): ProtocolBody => ({ type: "agent.joined", agentId, role: "chat", source: "chat", ...extra });
const agentOf = (state: WorldState, id: string) => state.agents.find((agent) => agent.id === id)!;

describe("foldProtocol: agents", () => {
  it("adds an agent on join and ignores a second join of the same agent", () => {
    const once = fold(initialWorld(), joined("chat:1", { name: "Claude Code", parentId: "chat:0" }));
    expect(agentOf(once, "chat:1")).toMatchObject({ role: "chat", name: "Claude Code", parentId: "chat:0", source: "chat", state: "idle", lead: false, executive: false });
    expect(foldProtocol(once, joined("chat:1"), stamp)).toBe(once);
  });

  it("fills the name and parent a second source knew, never overwriting what is there", () => {
    const first = fold(initialWorld(), joined("child:-1"));
    const named = foldProtocol(first, joined("child:-1", { name: "reviewer", parentId: "chat:1" }), stamp);
    expect(agentOf(named, "child:-1")).toMatchObject({ name: "reviewer", parentId: "chat:1" });
    const again = foldProtocol(named, joined("child:-1", { name: "other", parentId: "chat:9" }), stamp);
    expect(again).toBe(named);
  });

  it("regression: whom a run works as follows its latest join, and a source that does not know changes nothing", () => {
    const named = fold(initialWorld(), joined("chat:1", { agentRef: "a1" }));
    expect(agentOf(named, "chat:1").agentRef).toBe("a1");
    expect(foldProtocol(named, joined("chat:1"), stamp)).toBe(named);
    expect(foldProtocol(named, joined("chat:1", { agentRef: "a1" }), stamp)).toBe(named);
    expect(agentOf(foldProtocol(named, joined("chat:1", { name: "Ada" }), stamp), "chat:1")).toMatchObject({ name: "Ada", agentRef: "a1" });
    expect(agentOf(foldProtocol(named, joined("chat:1", { agentRef: "a2" }), stamp), "chat:1").agentRef).toBe("a2");
    expect(agentOf(foldProtocol(named, joined("chat:1", { agentRef: null }), stamp), "chat:1")).not.toHaveProperty("agentRef");
    const itself = fold(initialWorld(), joined("chat:1", { agentRef: null }));
    expect(foldProtocol(itself, joined("chat:1", { agentRef: null }), stamp)).toBe(itself);
  });

  it("removes an agent on leave", () => {
    const world = fold(initialWorld(), joined("a"), { type: "agent.left", agentId: "a" });
    expect(world.agents).toEqual([]);
  });

  it("sets state, task and a run count from a status, and clears the task when the run settles", () => {
    const world = fold(initialWorld(), joined("a"), { type: "agent.status", agentId: "a", state: "thinking", task: "fix it", newRun: true });
    expect(agentOf(world, "a")).toMatchObject({ state: "thinking", task: "fix it", runs: 1 });
    const done = foldProtocol(world, { type: "agent.status", agentId: "a", state: "idle", settled: true, output: "fixed" }, stamp);
    expect(agentOf(done, "a")).toMatchObject({ state: "idle", task: undefined, output: "fixed", runs: 1 });
  });

  it("adds tokens and price from a status and keeps the state when it names none", () => {
    const world = fold(initialWorld(), joined("a"), { type: "agent.status", agentId: "a", state: "executing" }, { type: "agent.status", agentId: "a", tokens: 10, pricedMc: 4 }, { type: "agent.status", agentId: "a", tokens: 5 });
    expect(agentOf(world, "a")).toMatchObject({ state: "executing", tokens: 15, spentMc: 4 });
  });

  it("regression: an agent waiting on a person stays waiting whatever its run says, until it settles", () => {
    const waiting = fold(initialWorld(), joined("a"), { type: "agent.waiting", agentId: "a", askId: "k", kind: "question", question: "which?", options: ["x"] });
    const noisy = foldProtocol(waiting, { type: "agent.status", agentId: "a", state: "thinking" }, stamp);
    expect(agentOf(noisy, "a").state).toBe("waiting");
    const settled = foldProtocol(noisy, { type: "agent.status", agentId: "a", state: "idle", settled: true }, stamp);
    expect(agentOf(settled, "a").state).toBe("idle");
  });

  it("records the last tool and the file it named", () => {
    const world = fold(initialWorld(), joined("a"), { type: "agent.tool", agentId: "a", tool: "edit", phase: "end", path: "src/a.ts" });
    expect(agentOf(world, "a")).toMatchObject({ tool: "edit", focus: "src/a.ts" });
  });

  it("changes nothing for a status or tool of an agent that never joined", () => {
    const world = initialWorld();
    expect(foldProtocol(world, { type: "agent.tool", agentId: "ghost", tool: "t", phase: "start" }, stamp)).toBe(world);
    expect(foldProtocol(world, { type: "agent.status", agentId: "ghost", state: "thinking" }, stamp)).toBe(world);
  });
});

describe("foldProtocol: said lines, files, messages, budget", () => {
  it("keeps what agents said, clipped, newest last and bounded", () => {
    let world = fold(initialWorld(), joined("a"), joined("b"), { type: "agent.said", agentId: "a", text: "x".repeat(400) }, { type: "agent.said", agentId: "b", text: "ok" });
    expect(world.said.map((line) => line.from)).toEqual(["a", "b"]);
    expect(world.said[0]!.text).toHaveLength(280);
    expect(agentOf(world, "a").said).toHaveLength(280);
    for (let i = 0; i < WORLD_LIMITS.said + 5; i += 1) world = foldProtocol(world, { type: "agent.said", agentId: "b", text: `m${i}` }, { seq: 10 + i, ts: 2000 + i });
    expect(world.said).toHaveLength(WORLD_LIMITS.said);
    expect(world.said.at(-1)!.text).toBe(`m${WORLD_LIMITS.said + 4}`);
  });

  it("records a changed file with its range (a path and lines, never contents) and moves the agent's focus", () => {
    const world = fold(initialWorld(), joined("a"), { type: "file.changed", agentId: "a", path: "src/a.ts", change: "edit", range: { start: 4, end: 9 } });
    expect(world.files).toEqual([{ seq: 2, ts: 1001, agentId: "a", path: "src/a.ts", change: "edit", range: { start: 4, end: 9 } }]);
    expect(agentOf(world, "a").focus).toBe("src/a.ts");
  });

  it("keeps the tool that wrote a file, and a new run clears only that agent's files (a finished run's stay until then)", () => {
    const world = fold(
      initialWorld(),
      joined("a"),
      joined("b"),
      { type: "file.changed", agentId: "a", path: "a.ts", tool: "write_file" },
      { type: "file.changed", agentId: "b", path: "b.ts" },
      { type: "agent.status", agentId: "a", state: "idle", settled: true },
    );
    expect(world.files.map((file) => [file.path, file.tool])).toEqual([["a.ts", "write_file"], ["b.ts", undefined]]);
    const next = foldProtocol(world, { type: "agent.status", agentId: "a", state: "thinking", newRun: true }, stamp);
    expect(next.files.map((file) => file.path)).toEqual(["b.ts"]);
  });

  it("bounds the file list", () => {
    let world = initialWorld();
    for (let i = 0; i < WORLD_LIMITS.files + 3; i += 1) world = foldProtocol(world, { type: "file.changed", agentId: "a", path: `f${i}` }, { seq: i + 1, ts: i });
    expect(world.files).toHaveLength(WORLD_LIMITS.files);
    expect(world.files[0]!.path).toBe("f3");
  });

  it("keeps the bus messages", () => {
    const world = foldProtocol(initialWorld(), { type: "agent.message", from: "a", to: ["b"], event: "lead", summary: "one" }, { seq: 7, ts: 70 });
    expect(world.messages).toEqual([{ seq: 7, ts: 70, from: "a", to: ["b"], event: "lead", summary: "one" }]);
  });

  it("sets the running budget and whether it is an estimate", () => {
    const world = foldProtocol(initialWorld(), { type: "budget.updated", spentMc: 300, capMc: 1000, estimated: true }, stamp);
    expect(world).toMatchObject({ spentMc: 300, capMc: 1000, spentEstimated: true });
  });

  it("ends a day-cap stop when a later update is back under the cap, but not for an update that landed after the stop", () => {
    const stopped = { ...initialWorld(), budgetReached: true, budgetCap: "day" as const, budgetEstimated: true, capMc: 100, spentMc: 100 };
    expect(foldProtocol(stopped, { type: "budget.updated", spentMc: 10, capMc: 100, stopped: true }, stamp).budgetReached).toBe(true);
    const over = foldProtocol(stopped, { type: "budget.updated", spentMc: 10, capMc: 100 }, stamp);
    expect(over).toMatchObject({ budgetReached: false, budgetEstimated: false });
  });
});
