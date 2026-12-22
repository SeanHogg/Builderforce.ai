import { describe, expect, it } from "vitest";
import type { ProtocolBody } from "./protocol.js";
import { foldProtocol } from "./reduceAgents.js";
import { initialWorld, type WorldState } from "./worldModel.js";

const fold = (state: WorldState, ...bodies: ProtocolBody[]): WorldState => bodies.reduce((world, body, i) => foldProtocol(world, body, { seq: i + 1, ts: 1000 + i }), state);
const joined: ProtocolBody = { type: "agent.joined", agentId: "a", role: "chat", source: "chat" };
const atTerminal: ProtocolBody = { type: "agent.tool", agentId: "a", tool: "canvas_run_build_command", phase: "end", place: "canvas:terminal" };
const atFile: ProtocolBody = { type: "agent.tool", agentId: "a", tool: "edit_file", phase: "end", path: "src/a.ts" };

describe("a tool call sets the focus (mockup M:1325-1329)", () => {
  it("regression: a tool call that names a place focuses the agent on that place", () => {
    const world = fold(initialWorld(), joined, { type: "agent.tool", agentId: "a", tool: "canvas_write_build_file", phase: "end", place: "object:app-1" });
    expect(world.agents[0]?.focus).toBe("object:app-1");
  });

  it("regression: the place wins over the path when a call names both", () => {
    const world = fold(initialWorld(), joined, { type: "agent.tool", agentId: "a", tool: "write_file", phase: "end", path: "src/a.ts", place: "canvas:terminal" });
    expect(world.agents[0]?.focus).toBe("canvas:terminal");
  });

  it("a call with no place focuses its path", () => {
    const world = fold(initialWorld(), joined, atFile);
    expect(world.agents[0]?.focus).toBe("src/a.ts");
  });

  it("regression: a call that names neither clears a place focus", () => {
    const world = fold(initialWorld(), joined, atTerminal, { type: "agent.tool", agentId: "a", tool: "think", phase: "start" });
    expect(world.agents[0]?.focus).toBeUndefined();
  });

  it("regression: a call that names neither clears a file focus too", () => {
    const world = fold(initialWorld(), joined, atFile, { type: "agent.tool", agentId: "a", tool: "think", phase: "start" });
    expect(world.agents[0]?.focus).toBeUndefined();
    expect(world.agents[0]?.tool).toBe("think");
  });
});

describe("a status clears the focus (mockup M:1324: `a.focus = null`)", () => {
  it("regression: an agent at the terminal that goes idle has no focus (so the layout seats it in the HQ)", () => {
    const world = fold(initialWorld(), joined, atTerminal, { type: "agent.status", agentId: "a", state: "idle", settled: true });
    expect(world.agents[0]?.focus).toBeUndefined();
  });

  it("regression: an idle status clears a file focus; the written file stays in `files`", () => {
    const world = fold(initialWorld(), joined, atFile, { type: "file.changed", agentId: "a", tool: "edit_file", path: "src/a.ts" },
      { type: "agent.status", agentId: "a", state: "idle", settled: true });
    expect(world.agents[0]?.focus).toBeUndefined();
    expect(world.files.map((file) => file.path)).toEqual(["src/a.ts"]);
  });

  it("regression: a status naming any state clears it, as the mockup's does", () => {
    const world = fold(initialWorld(), joined, atTerminal, { type: "agent.status", agentId: "a", state: "thinking" });
    expect(world.agents[0]?.focus).toBeUndefined();
  });

  it("a status with no state (a model call's tokens, a task line) keeps the focus", () => {
    const world = fold(initialWorld(), joined, atTerminal, { type: "agent.status", agentId: "a", tokens: 12 }, { type: "agent.status", agentId: "a", task: "build" });
    expect(world.agents[0]?.focus).toBe("canvas:terminal");
  });

  it("an agent waiting at its ask's place stays there through its run's status", () => {
    const world = fold(initialWorld(), joined,
      { type: "agent.waiting", agentId: "a", askId: "k", kind: "approval", question: "npm i?", options: [], place: "canvas:terminal" },
      { type: "agent.status", agentId: "a", state: "executing" });
    expect(world.agents[0]).toMatchObject({ state: "waiting", focus: "canvas:terminal" });
  });
});

describe("a file change does not move the agent off where its own call stood it (the mockup's file.changed moves no one)", () => {
  it("regression: the same call's file change keeps the place focus", () => {
    const world = fold(initialWorld(), joined,
      { type: "agent.tool", agentId: "a", tool: "canvas_write_build_file", phase: "end", place: "object:app-1" },
      { type: "file.changed", agentId: "a", tool: "canvas_write_build_file", path: "src/main.ts" });
    expect(world.agents[0]).toMatchObject({ focus: "object:app-1", edits: 1 });
    expect(world.files.map((file) => file.path)).toEqual(["src/main.ts"]);
  });

  it("another call's file change focuses the file", () => {
    const world = fold(initialWorld(), joined,
      { type: "agent.tool", agentId: "a", tool: "canvas_write_build_file", phase: "end", place: "object:app-1" },
      { type: "file.changed", agentId: "a", tool: "write_file", path: "src/main.ts" });
    expect(world.agents[0]?.focus).toBe("src/main.ts");
  });
});

describe("an ask's place (mockup M:1356)", () => {
  it("regression: an approval that names a place stands the agent there while it waits", () => {
    const world = fold(initialWorld(), joined, atFile,
      { type: "agent.waiting", agentId: "a", askId: "k", kind: "approval", question: "run npm test?", options: [], tool: "canvas_run_build_command", place: "canvas:terminal" });
    expect(world.agents[0]).toMatchObject({ state: "waiting", focus: "canvas:terminal" });
  });

  it("an ask with no place leaves the focus as it was", () => {
    const world = fold(initialWorld(), joined, atFile, { type: "agent.waiting", agentId: "a", askId: "k", kind: "question", question: "which?", options: [] });
    expect(world.agents[0]?.focus).toBe("src/a.ts");
  });
});
