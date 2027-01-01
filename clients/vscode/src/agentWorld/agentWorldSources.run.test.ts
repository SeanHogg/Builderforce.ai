import { describe, expect, it } from "vitest";
import type { RunHostMessage } from "../brain/brainRunHostProtocol";
import { installAgentWorld } from "./agentWorldSources";
import { mapRunHostMessage, type RunTrack } from "./runHostMapping";

const sync = (chatId: number, snapshot: Record<string, unknown> = {}, text = ""): RunHostMessage =>
  ({ type: "run.sync", chatId, snapshot: { running: true, pendingConfirm: null, appended: [], ...snapshot }, text }) as unknown as RunHostMessage;
const tool = (chatId: number, extra: Record<string, unknown> = {}): RunHostMessage =>
  ({ type: "run.tool", chatId, name: "edit_file", mutating: true, remote: false, ok: true, label: "edit src/a.ts", path: "src/a.ts", ...extra }) as RunHostMessage;
const none = new Set<string>();

describe("run source: mapRunHostMessage", () => {
  it("joins a chat on its first sync and marks a started run as thinking, counting it", () => {
    const { bodies, track } = mapRunHostMessage(sync(7), undefined, none);
    expect(bodies).toEqual([
      { type: "agent.joined", agentId: "chat:7", role: "chat", source: "chat" },
      { type: "agent.status", agentId: "chat:7", state: "thinking", newRun: true },
    ]);
    expect(track).toEqual({ phase: "thinking", running: true, asked: false });
  });

  it("joins a sub-agent's run key as a child", () => {
    expect(mapRunHostMessage(sync(-3), undefined, none).bodies[0]).toEqual({ type: "agent.joined", agentId: "child:-3", role: "child", source: "child" });
  });

  it("says nothing more for a later sync that changes nothing", () => {
    const track: RunTrack = { phase: "thinking", running: true, asked: false };
    expect(mapRunHostMessage(sync(7), track, none).bodies).toEqual([]);
  });

  it("raises an approval ask when the run pauses on a confirm and answers it when the pause clears", () => {
    const thinking: RunTrack = { phase: "thinking", running: true, asked: false };
    const paused = mapRunHostMessage(sync(7, { pendingConfirm: { name: "run_command", args: {} } }), thinking, none);
    expect(paused.bodies).toEqual([{ type: "agent.waiting", agentId: "chat:7", askId: "chat:7:confirm", kind: "approval", question: "run_command", options: [], tool: "run_command" }]);
    expect(paused.track!.asked).toBe(true);
    const resumed = mapRunHostMessage(sync(7), paused.track, none);
    expect(resumed.bodies).toEqual([{ type: "agent.answered", askId: "chat:7:confirm" }]);
  });

  it("regression: a call, and a pause on one, carry the board objects they name, so the World walks the agent there", () => {
    const thinking: RunTrack = { phase: "thinking", running: true, asked: false };
    const paused = mapRunHostMessage(sync(7, { pendingConfirm: { name: "canvas_update_object", args: { objectId: "prd" } } }), thinking, none);
    expect(paused.bodies[0]).toMatchObject({ type: "agent.waiting", tool: "canvas_update_object", objects: ["prd"] });
    expect(mapRunHostMessage(tool(7, { objects: ["prd"] }), thinking, none).bodies).toContainEqual(expect.objectContaining({ type: "agent.tool", objects: ["prd"] }));
  });

  it("does not raise the same pause twice", () => {
    const asked: RunTrack = { phase: "thinking", running: true, asked: true };
    expect(mapRunHostMessage(sync(7, { pendingConfirm: { name: "x", args: {} } }), asked, none).bodies).toEqual([]);
  });

  it("carries the last assistant words of an appended delta", () => {
    const track: RunTrack = { phase: "thinking", running: true, asked: false };
    const { bodies } = mapRunHostMessage(sync(7, { appended: [{ role: "user", content: "q" }, { role: "assistant", content: "first" }, { role: "assistant", content: "second" }] }), track, none);
    expect(bodies).toEqual([{ type: "agent.said", agentId: "chat:7", text: "second" }]);
  });

  it("goes back to thinking when reply text streams after a tool", () => {
    const executing: RunTrack = { phase: "executing", running: true, asked: false };
    const { bodies, track } = mapRunHostMessage(sync(7, {}, "Now I will"), executing, none);
    expect(bodies).toEqual([{ type: "agent.status", agentId: "chat:7", state: "thinking" }]);
    expect(track!.phase).toBe("thinking");
  });

  it("maps a mutating tool call to an executing status, a tool end and a changed file (the path the run host already extracted)", () => {
    const track: RunTrack = { phase: "thinking", running: true, asked: false };
    const { bodies, track: next } = mapRunHostMessage(tool(7), track, none);
    expect(bodies).toEqual([
      { type: "agent.status", agentId: "chat:7", state: "executing" },
      { type: "agent.tool", agentId: "chat:7", tool: "edit_file", phase: "end", ok: true, mutating: true, label: "edit src/a.ts", path: "src/a.ts" },
      { type: "file.changed", agentId: "chat:7", path: "src/a.ts", tool: "edit_file", change: "edit" },
    ]);
    expect(next!.phase).toBe("executing");
  });

  it("reports no file for a failed or read-only call", () => {
    const track: RunTrack = { phase: "executing", running: true, asked: false };
    expect(mapRunHostMessage(tool(7, { ok: false }), track, none).bodies.map((body) => body.type)).toEqual(["agent.tool"]);
    expect(mapRunHostMessage(tool(7, { mutating: false, path: undefined }), track, none).bodies.map((body) => body.type)).toEqual(["agent.tool"]);
  });

  it("regression: leaves a claimed agent's tool echo alone (one report per tool call)", () => {
    const track: RunTrack = { phase: "thinking", running: true, asked: false };
    const result = mapRunHostMessage(tool(7), track, new Set(["chat:7"]));
    expect(result.bodies).toEqual([]);
    expect(result.track).toBe(track);
  });

  it("moved from useRunToolCalls (nextRunToolCalls): a path of only blanks names no file", () => {
    const track: RunTrack = { phase: "executing", running: true, asked: false };
    expect(mapRunHostMessage(tool(7, { path: "  " }), track, none).bodies.map((body) => body.type)).toEqual(["agent.tool"]);
  });

  it("moved from useRunToolCalls: a tool frame that arrives before any running sync is that run's first activity (joins, counts a run) and clears nothing already there", () => {
    const { bodies, track } = mapRunHostMessage(tool(7), undefined, none);
    expect(bodies.map((body) => body.type)).toEqual(["agent.joined", "agent.status", "agent.tool", "file.changed"]);
    expect(bodies[1]).toEqual({ type: "agent.status", agentId: "chat:7", state: "executing", newRun: true });
    // The sync that follows does not start a second run.
    expect(mapRunHostMessage(sync(7), track, none).bodies).toEqual([]);
  });

  it("settles a run idle, or failed with its clipped error, and forgets it", () => {
    const track: RunTrack = { phase: "executing", running: true, asked: false };
    expect(mapRunHostMessage({ type: "run.settled", chatId: 7 }, track, none)).toEqual({
      bodies: [{ type: "agent.status", agentId: "chat:7", state: "idle", settled: true }],
      track: undefined,
      ended: "chat:7",
    });
    const failed = mapRunHostMessage({ type: "run.failed", chatId: 7, error: "no  model\navailable" }, track, none);
    expect(failed.bodies[0]).toEqual({ type: "agent.status", agentId: "chat:7", state: "failed", settled: true, output: "no model available" });
  });

  it("answers a pause that is still open when the run ends", () => {
    const track: RunTrack = { phase: "thinking", running: true, asked: true };
    expect(mapRunHostMessage({ type: "run.settled", chatId: 7 }, track, none).bodies[1]).toEqual({ type: "agent.answered", askId: "chat:7:confirm" });
  });

  it("ignores a run it never saw settle, and messages that carry no activity", () => {
    expect(mapRunHostMessage({ type: "run.settled", chatId: 7 }, undefined, none).bodies).toEqual([]);
    expect(mapRunHostMessage({ type: "run.tools", chatId: 7, count: 12 }, undefined, none).bodies).toEqual([]);
  });
});

describe("run source: installAgentWorld().runSink", () => {
  it("feeds the hub and releases a claim when the run settles", () => {
    const { hub, runSink: adapter } = installAgentWorld(() => undefined);
    adapter.post(sync(7));
    hub.claims.add("chat:7");
    adapter.post({ type: "run.settled", chatId: 7 });
    expect(hub.claims.has("chat:7")).toBe(false);
    expect(hub.history().map((event) => event.type)).toEqual(["agent.joined", "agent.status", "agent.status"]);
  });

  it("ignores messages that name no run", () => {
    const { hub, runSink } = installAgentWorld(() => undefined);
    runSink.post({ type: "run.interrupted", runs: [] });
    expect(hub.history()).toEqual([]);
  });
});
