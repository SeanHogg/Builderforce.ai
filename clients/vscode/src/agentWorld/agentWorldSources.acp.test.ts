import { describe, expect, it } from "vitest";
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import { installAgentWorld, mapAcpUpdate, newAcpTrack } from "./agentWorldSources";

const call = (extra: Record<string, unknown>): SessionUpdate => ({ sessionUpdate: "tool_call", toolCallId: "t1", title: "Edit a.ts", kind: "edit", status: "in_progress", locations: [{ path: "src/a.ts", line: 12 }], ...extra }) as SessionUpdate;
const update = (extra: Record<string, unknown>): SessionUpdate => ({ sessionUpdate: "tool_call_update", toolCallId: "t1", ...extra }) as SessionUpdate;

describe("acp source: mapAcpUpdate", () => {
  it("starts a tool call as executing and ends it with the file it wrote and the line it was at", () => {
    const track = newAcpTrack();
    expect(mapAcpUpdate("chat:1", call({}), track)).toEqual([
      { type: "agent.status", agentId: "chat:1", state: "executing" },
      { type: "agent.tool", agentId: "chat:1", tool: "Edit a.ts", phase: "start", label: "Edit a.ts" },
    ]);
    expect(mapAcpUpdate("chat:1", update({ status: "completed" }), track)).toEqual([
      { type: "agent.tool", agentId: "chat:1", tool: "Edit a.ts", phase: "end", label: "Edit a.ts", ok: true, mutating: true, path: "src/a.ts" },
      { type: "file.changed", agentId: "chat:1", path: "src/a.ts", tool: "Edit a.ts", change: "edit", range: { start: 12, end: 12 } },
    ]);
    expect(track.open.size).toBe(0);
  });

  it("uses writtenPathOf's rule: a command and a read name no file, a move names its destination", () => {
    const read = mapAcpUpdate("a", call({ kind: "read", status: "completed" }), newAcpTrack());
    expect(read.map((body) => body.type)).toEqual(["agent.status", "agent.tool", "agent.tool"]);
    expect(read[2]).toMatchObject({ mutating: false });
    const moved = mapAcpUpdate("a", call({ kind: "move", status: "completed", locations: [{ path: "old.ts" }, { path: "new.ts" }] }), newAcpTrack());
    expect(moved.at(-1)).toEqual({ type: "file.changed", agentId: "a", path: "new.ts", tool: "Edit a.ts", change: "move" });
  });

  it("marks a deleted file as deleted and a failed call as not ok with no file change", () => {
    const deleted = mapAcpUpdate("a", call({ kind: "delete", status: "completed" }), newAcpTrack());
    expect(deleted.at(-1)).toMatchObject({ type: "file.changed", change: "delete" });
    const failed = mapAcpUpdate("a", call({ status: "failed" }), newAcpTrack());
    expect(failed.map((body) => body.type)).toEqual(["agent.status", "agent.tool", "agent.tool"]);
    expect(failed[2]).toMatchObject({ ok: false });
  });

  it("remembers a call's title, kind and locations when a later update carries only the id", () => {
    const track = newAcpTrack();
    mapAcpUpdate("a", call({ title: "Run", kind: "other", locations: [] }), track);
    expect(mapAcpUpdate("a", update({ status: "in_progress" }), track)).toEqual([]);
    const done = mapAcpUpdate("a", update({ status: "completed", title: "Edit b.ts", kind: "edit", locations: [{ path: "b.ts" }] }), track);
    expect(done[0]).toMatchObject({ tool: "Edit b.ts", path: "b.ts" });
  });

  it("regression: a call carries the board objects its input names, from its start to its end", () => {
    const track = newAcpTrack();
    expect(mapAcpUpdate("a", call({ rawInput: { objectId: "prd", text: "x" } }), track).at(-1)).toMatchObject({ phase: "start", objects: ["prd"] });
    expect(mapAcpUpdate("a", update({ status: "completed" }), track)[0]).toMatchObject({ phase: "end", objects: ["prd"] });
  });

  it("ignores an update for a call it never saw", () => {
    expect(mapAcpUpdate("a", update({ status: "completed" }), newAcpTrack())).toEqual([]);
  });

  it("marks thinking once until a tool call, and carries the plan's current step as the task", () => {
    const track = newAcpTrack();
    expect(mapAcpUpdate("a", { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "hmm" } } as SessionUpdate, track)).toEqual([{ type: "agent.status", agentId: "a", state: "thinking" }]);
    expect(mapAcpUpdate("a", { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "more" } } as SessionUpdate, track)).toEqual([]);
    const plan = { sessionUpdate: "plan", entries: [{ content: "done step", status: "completed", priority: "low" }, { content: "write   tests", status: "in_progress", priority: "low" }] } as SessionUpdate;
    expect(mapAcpUpdate("a", plan, track)).toEqual([{ type: "agent.status", agentId: "a", task: "write tests" }]);
  });

  it("does not copy the reply text (the chat's own transcript carries it)", () => {
    expect(mapAcpUpdate("a", { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "secret-ish reply" } } as SessionUpdate, newAcpTrack())).toEqual([]);
  });
});

describe("acp source: installAgentWorld().acp", () => {
  it("joins the agent once under the chat, claims it so the run host's echoes are skipped, and forgets the turn at its end", () => {
    const { hub, acp: adapter } = installAgentWorld(() => undefined);
    adapter.update(4, "claude-code", call({}));
    adapter.update(4, "claude-code", update({ status: "completed" }));
    expect(hub.claims.has("chat:4")).toBe(true);
    expect(hub.history().filter((event) => event.type === "agent.joined")).toEqual([expect.objectContaining({ agentId: "chat:4", name: "claude-code", source: "acp" })]);
    adapter.end(4);
    adapter.update(4, "claude-code", call({ toolCallId: "t2" }));
    expect(hub.history().filter((event) => event.type === "agent.joined")).toHaveLength(2);
  });
});
