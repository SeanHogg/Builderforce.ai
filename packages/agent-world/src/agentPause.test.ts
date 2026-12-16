import { describe, expect, it } from "vitest";
import { PAUSE_LIMIT, foldPause } from "./agentPause.js";
import { liveStateOf } from "./activityModel.js";
import { limbsFor, poseAnimates, poseFor } from "./layer/motion.js";
import type { ProtocolBody } from "./protocol.js";
import { foldProtocol } from "./reduceAgents.js";
import { initialWorld, type WorldState } from "./worldModel.js";

const fold = (state: WorldState, ...bodies: ProtocolBody[]): WorldState => bodies.reduce((world, body, i) => foldProtocol(world, body, { seq: i + 1, ts: 1000 + i }), state);
const joined: ProtocolBody = { type: "agent.joined", agentId: "chat:1", role: "chat", source: "chat" };
const agentOf = (state: WorldState) => state.agents.find((agent) => agent.id === "chat:1")!;

describe("foldPause", () => {
  it("opens a span on pause, closes the open one on resume, and keeps the list when nothing changed", () => {
    const opened = foldPause(undefined, "a", true, 10);
    expect(opened).toEqual([{ agentId: "a", from: 10 }]);
    expect(foldPause(opened, "a", true, 20)).toBe(opened);
    const closed = foldPause(opened, "a", false, 30);
    expect(closed).toEqual([{ agentId: "a", from: 10, to: 30 }]);
    expect(foldPause(closed, "a", false, 40)).toBe(closed);
    expect(foldPause(closed, "b", true, 50)).toEqual([{ agentId: "a", from: 10, to: 30 }, { agentId: "b", from: 50 }]);
  });

  it("keeps the newest spans only, and never ends a span before it began", () => {
    let spans = foldPause(undefined, "a", true, 0);
    for (let i = 1; i <= PAUSE_LIMIT + 5; i++) spans = foldPause(foldPause(spans, "a", false, i * 10), "a", true, i * 10 + 1);
    expect(spans).toHaveLength(PAUSE_LIMIT);
    expect(foldPause([{ agentId: "a", from: 100 }], "a", false, 50)).toEqual([{ agentId: "a", from: 100, to: 100 }]);
  });
});

describe("agent.status paused (AE-G103)", () => {
  it("regression: a paused status holds the agent and opens a span; a resume closes it", () => {
    const paused = fold(initialWorld(), joined, { type: "agent.status", agentId: "chat:1", state: "executing", newRun: true }, { type: "agent.status", agentId: "chat:1", paused: true });
    expect(agentOf(paused)).toMatchObject({ state: "executing", paused: true });
    expect(paused.pauses).toEqual([{ agentId: "chat:1", from: 1002 }]);
    expect(liveStateOf(agentOf(paused))).toBe("paused");

    const resumed = foldProtocol(paused, { type: "agent.status", agentId: "chat:1", paused: false }, { seq: 9, ts: 2000 });
    expect(agentOf(resumed).paused).toBe(false);
    expect(resumed.pauses).toEqual([{ agentId: "chat:1", from: 1002, to: 2000 }]);
    expect(liveStateOf(agentOf(resumed))).not.toBe("paused");
  });

  it("a status that names no pause keeps it; a settled run is never held", () => {
    const paused = fold(initialWorld(), joined, { type: "agent.status", agentId: "chat:1", paused: true }, { type: "agent.status", agentId: "chat:1", tokens: 5 });
    expect(agentOf(paused).paused).toBe(true);
    const settled = foldProtocol(paused, { type: "agent.status", agentId: "chat:1", state: "idle", settled: true }, { seq: 9, ts: 3000 });
    expect(agentOf(settled).paused).toBe(false);
    expect(settled.pauses?.at(-1)?.to).toBe(3000);
  });

  it("an agent never paused carries no flag and the world no spans", () => {
    const world = fold(initialWorld(), joined, { type: "agent.status", agentId: "chat:1", state: "thinking" });
    expect("paused" in agentOf(world)).toBe(false);
    expect(world.pauses).toBeUndefined();
  });

  it("a waiting ask outranks the pause; the paused pose is still, bowed, and holds even at a desk", () => {
    expect(liveStateOf({ state: "waiting", paused: true })).toBe("waiting");
    expect(poseFor("paused", { moving: false }, { seated: true })).toBe("paused");
    expect(poseFor("paused", { moving: true }, { seated: true })).toBe("walking");
    expect(poseAnimates("paused")).toBe(false);
    expect(limbsFor("paused", 0, 0).headX).toBeGreaterThan(0);
  });

  it("an agent that leaves while held ends its span there", () => {
    const paused = fold(initialWorld(), joined, { type: "agent.status", agentId: "chat:1", paused: true });
    const left = foldProtocol(paused, { type: "agent.left", agentId: "chat:1" }, { seq: 9, ts: 5000 });
    expect(left.pauses).toEqual([{ agentId: "chat:1", from: 1001, to: 5000 }]);
  });
});
