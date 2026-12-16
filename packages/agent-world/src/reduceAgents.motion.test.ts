import { describe, expect, it } from "vitest";
import { AGENT_PALETTE_SIZE, agentColourIndex, liveStateOf, workForTool } from "./activityModel.js";
import type { ProtocolBody } from "./protocol.js";
import { foldProtocol } from "./reduceAgents.js";
import { initialWorld, type WorldState } from "./worldModel.js";

const fold = (state: WorldState, ...bodies: ProtocolBody[]): WorldState => bodies.reduce((world, body, i) => foldProtocol(world, body, { seq: i + 1, ts: 1000 + i }), state);
const joined = (agentId: string, parentId?: string): ProtocolBody => ({ type: "agent.joined", agentId, role: "chat", source: "chat", ...(parentId ? { parentId } : {}) });
const agentOf = (state: WorldState, id: string) => state.agents.find((agent) => agent.id === id)!;

describe("live states: reading, editing, running", () => {
  it("derives the work from the tool (the mockup's stateFor)", () => {
    expect(workForTool("Read")).toBe("reading");
    expect(workForTool("Grep")).toBe("reading");
    expect(workForTool("read_file")).toBe("reading");
    expect(workForTool("Edit")).toBe("editing");
    expect(workForTool("write_file")).toBe("editing");
    expect(workForTool("Bash")).toBe("running");
    expect(workForTool("run_command")).toBe("running");
    expect(workForTool("ask_followup")).toBe("thinking");
    expect(workForTool(undefined)).toBe("thinking");
  });

  it("records the work on each tool call and shows it while the run works", () => {
    const reading = fold(initialWorld(), joined("a"), { type: "agent.status", agentId: "a", state: "executing", newRun: true }, { type: "agent.tool", agentId: "a", tool: "read_file", phase: "start" });
    expect(agentOf(reading, "a").work).toBe("reading");
    expect(liveStateOf(agentOf(reading, "a"))).toBe("reading");
    const editing = fold(reading, { type: "agent.tool", agentId: "a", tool: "edit_file", phase: "start" });
    expect(liveStateOf(agentOf(editing, "a"))).toBe("editing");
    const running = fold(editing, { type: "agent.tool", agentId: "a", tool: "Bash", phase: "start" });
    expect(liveStateOf(agentOf(running, "a"))).toBe("running");
  });

  it("clears the work when the run settles or starts afresh, and a person's wait outranks it", () => {
    const working = fold(initialWorld(), joined("a"), { type: "agent.status", agentId: "a", state: "executing" }, { type: "agent.tool", agentId: "a", tool: "Edit", phase: "start" });
    const settled = foldProtocol(working, { type: "agent.status", agentId: "a", state: "idle", settled: true }, { seq: 9, ts: 9 });
    expect(agentOf(settled, "a").work).toBeUndefined();
    expect(liveStateOf(agentOf(settled, "a"))).toBe("idle");
    const fresh = foldProtocol(working, { type: "agent.status", agentId: "a", state: "thinking", newRun: true }, { seq: 9, ts: 9 });
    expect(liveStateOf(agentOf(fresh, "a"))).toBe("thinking");
    const waiting = foldProtocol(working, { type: "agent.waiting", agentId: "a", askId: "k", kind: "question", question: "?", options: [] }, { seq: 9, ts: 9 });
    expect(liveStateOf(agentOf(waiting, "a"))).toBe("waiting");
  });

  it("stamps when an agent spoke, and counts its file changes and messages", () => {
    const world = fold(initialWorld(), joined("a"), joined("b"),
      { type: "agent.said", agentId: "a", text: "hello" },
      { type: "file.changed", agentId: "a", path: "src/a.ts" },
      { type: "file.changed", agentId: "a", path: "src/b.ts" },
      { type: "agent.message", from: "a", to: ["b"], event: "lead", summary: "go" });
    expect(agentOf(world, "a")).toMatchObject({ saidAt: 1002, edits: 2, sent: 1, sentTo: ["b"] });
    expect(agentOf(world, "b").sent).toBeUndefined();
  });
});

describe("agent colour", () => {
  it("gives every agent its id's palette slot, on join and from the organisation alike", () => {
    const world = fold(initialWorld(), joined("chat:1"), joined("child:2", "chat:1"));
    expect(agentOf(world, "chat:1").colorIndex).toBe(agentColourIndex("chat:1"));
    expect(agentOf(world, "child:2").colorIndex).toBe(agentColourIndex("child:2"));
    const org = initialWorld({ name: "o", autonomy: "supervised", agents: [{ id: "writer", role: "writer", lead: true, executive: false }], departments: [], budget: {} } as never);
    expect(org.agents[0]!.colorIndex).toBe(agentColourIndex("writer"));
  });

  it("regression: the slot is stable per id, always in the palette, and different ids spread across it", () => {
    const ids = Array.from({ length: 50 }, (_, i) => `agent-${i}`);
    for (const id of ids) {
      expect(agentColourIndex(id)).toBe(agentColourIndex(id));
      expect(agentColourIndex(id)).toBeGreaterThanOrEqual(0);
      expect(agentColourIndex(id)).toBeLessThan(AGENT_PALETTE_SIZE);
    }
    expect(new Set(ids.map(agentColourIndex)).size).toBe(AGENT_PALETTE_SIZE);
  });

  it("regression: the hash is the one the timeline lanes used before it moved here (same slot for the same id)", () => {
    // The timeline's original `agentColourIndex` (viewSpec/agentColours.ts, 9ea572f3b), restated as the oracle.
    const timeline = (id: string) => { let hash = 0; for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0; return Math.abs(hash) % 7; };
    for (const id of ["chat:1", "child:-1", "writer", "gh:dana", "a", ""]) expect(agentColourIndex(id)).toBe(timeline(id));
  });
});
