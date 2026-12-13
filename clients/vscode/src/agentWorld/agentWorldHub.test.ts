import { describe, expect, it, vi } from "vitest";
import { initialWorld, reduceWorld, type ProtocolBody, type ProtocolEvent } from "@builderforce/agent-world";
import type { AgentWorldEventFrame } from "../panels/agentWorldFrames";
import { AGENT_WORLD_STREAM, createAgentWorldHub, createAgentWorldLink, type AgentWorldHub, type AgentWorldSink } from "./agentWorldHub";

const said = (text: string): ProtocolBody => ({ type: "agent.said", agentId: "chat:1", text });
const sinkOf = () => {
  const frames: AgentWorldEventFrame[] = [];
  const sink: AgentWorldSink = { post: (frame) => void frames.push(frame) };
  return { sink, frames };
};

describe("AgentWorldHub", () => {
  it("numbers events into one stream, stamped with the version, the time and the stream", () => {
    const hub = createAgentWorldHub({ now: () => 42, log: vi.fn() });
    hub.emit([said("a"), said("b")]);
    expect(hub.history().map((event) => [event.v, event.seq, event.ts, event.stream])).toEqual([[1, 1, 42, AGENT_WORLD_STREAM], [1, 2, 42, AGENT_WORLD_STREAM]]);
  });

  it("broadcasts each event as an agentWorld.event frame to every attached sink", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    const one = sinkOf();
    const two = sinkOf();
    hub.attach(one.sink);
    hub.attach(two.sink);
    hub.emit([said("hi")]);
    expect(one.frames).toHaveLength(1);
    expect(one.frames[0]).toMatchObject({ type: "agentWorld.event", event: { type: "agent.said", text: "hi", seq: 1 } });
    expect(two.frames).toHaveLength(1);
  });

  it("attach streams only new events; replay sends the whole log when the panel asks; detach stops the stream", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    hub.emit([said("old")]);
    const late = sinkOf();
    const detach = hub.attach(late.sink);
    expect(late.frames).toEqual([]);
    hub.emit([said("new")]);
    hub.replay(late.sink);
    expect(late.frames.map((frame) => frame.event.text)).toEqual(["new", "old", "new"]);
    // Only the replayed frames are flagged as history (a panel never auto-swaps on them).
    expect(late.frames.map((frame) => (frame as { replayed?: true }).replayed)).toEqual([undefined, true, true]);
    detach();
    hub.emit([said("after")]);
    expect(late.frames).toHaveLength(3);
  });

  it("keeps only the newest events in its bounded ring, numbering on without reuse", () => {
    const hub = createAgentWorldHub({ limit: 3, log: vi.fn() });
    hub.emit([1, 2, 3, 4, 5].map((n) => said(String(n))));
    expect(hub.history().map((event) => event.seq)).toEqual([3, 4, 5]);
  });

  it("regression: a sink that throws is reported and does not stop the others or the log", () => {
    const log = vi.fn();
    const hub = createAgentWorldHub({ log });
    const good = sinkOf();
    hub.attach({ post: () => { throw new Error("webview gone"); } });
    hub.attach(good.sink);
    hub.emit([said("x")]);
    expect(good.frames).toHaveLength(1);
    expect(hub.history()).toHaveLength(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("webview gone"));
  });

  it("regression: after more than the ring's worth of tool events, a late replay still yields the agent row and its running status", () => {
    const hub = createAgentWorldHub({ limit: 5, log: vi.fn() });
    hub.emit([
      { type: "agent.joined", agentId: "a", role: "chat", source: "chat" },
      { type: "agent.status", agentId: "a", state: "executing" },
      { type: "agent.joined", agentId: "gone", role: "chat", source: "chat" },
      { type: "agent.left", agentId: "gone" },
      { type: "agent.waiting", agentId: "a", askId: "open", kind: "question", question: "?", options: [] },
      { type: "agent.waiting", agentId: "a", askId: "done", kind: "question", question: "?", options: [] },
      { type: "agent.answered", askId: "done" },
    ]);
    hub.emit(Array.from({ length: 20 }, (_, i) => ({ type: "agent.tool", agentId: "a", tool: `t${i}`, phase: "start" }) as ProtocolBody));
    const late = sinkOf();
    hub.replay(late.sink);
    const seqs = late.frames.map((frame) => frame.event.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    const types = late.frames.map((frame) => `${frame.event.type}`);
    expect(types.slice(0, 3)).toEqual(["agent.joined", "agent.status", "agent.waiting"]);
    expect(late.frames.filter((frame) => frame.event.type === "agent.joined")).toHaveLength(1);
    expect(late.frames.filter((frame) => frame.event.type === "agent.waiting")).toHaveLength(1);
    expect(late.frames.every((frame) => (frame as { replayed?: true }).replayed === true)).toBe(true);
  });

  it("regression: history is oldest-first after the ring wraps, and replay keeps that order", () => {
    const hub = createAgentWorldHub({ limit: 4, log: vi.fn() });
    hub.emit(Array.from({ length: 11 }, (_, i) => said(String(i + 1))));
    expect(hub.history().map((event) => event.seq)).toEqual([8, 9, 10, 11]);
    const late = sinkOf();
    hub.replay(late.sink);
    expect(late.frames.map((frame) => frame.event.seq)).toEqual([8, 9, 10, 11]);
  });

  it("regression: history hands out a copy, so a caller cannot change the log", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    hub.emit([said("a"), said("b")]);
    const first = hub.history() as ProtocolEvent[];
    first.length = 0;
    first.push({ ...said("x"), v: 1, seq: 99, ts: 0 } as ProtocolEvent);
    expect(hub.history().map((event) => event.seq)).toEqual([1, 2]);
  });

  it("regression: a finished chat agent is unpinned, so a late replay no longer resurrects it", () => {
    const hub = createAgentWorldHub({ limit: 3, log: vi.fn() });
    hub.emit([
      { type: "agent.joined", agentId: "chat:7", role: "chat", source: "chat" },
      { type: "agent.status", agentId: "chat:7", state: "executing" },
      { type: "agent.status", agentId: "chat:7", state: "idle", settled: true },
    ]);
    hub.emit(Array.from({ length: 5 }, (_, i) => said(String(i))));
    const late = sinkOf();
    hub.replay(late.sink);
    expect(late.frames.some((frame) => frame.event.type === "agent.joined")).toBe(false);
  });

  it("forgets everything on dispose", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    const one = sinkOf();
    hub.attach(one.sink);
    hub.claims.add("chat:1");
    hub.dispose();
    hub.emit([said("x")]);
    expect(one.frames).toHaveLength(0);
    expect(hub.claims.size).toBe(0);
  });
});

const joined: ProtocolBody = { type: "agent.joined", agentId: "chat:1", role: "chat", source: "chat" };

const linkOf = (hub: () => AgentWorldHub | undefined, log = vi.fn()) => {
  const frames: AgentWorldEventFrame[] = [];
  const link = createAgentWorldLink({ hub, post: (frame) => void frames.push(frame), log });
  return { link, frames, log };
};

describe("AgentWorldLink", () => {
  it("regression: a live event before the replay request cannot make the reducer drop the replayed agent.joined", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    hub.emit([joined]);
    const { link, frames } = linkOf(() => hub);
    // Activity that happens before the webview asks is NOT pushed ahead of the log...
    hub.emit([said("early")]);
    expect(frames).toEqual([]);
    link.replay();
    // ...so the log arrives first, then live frames follow it in order.
    hub.emit([said("late")]);
    expect(frames.map((frame) => frame.event.seq)).toEqual([1, 2, 3]);
    const world = frames.reduce((state, frame) => reduceWorld(state, frame.event as ProtocolEvent), initialWorld());
    expect(world.agents.map((agent) => agent.id)).toEqual(["chat:1"]);
  });

  it("regression: a panel built before the hub is installed still gets events once the hub is set", () => {
    let hub: AgentWorldHub | undefined;
    const { link, frames, log } = linkOf(() => hub);
    link.replay();
    expect(frames).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("not installed"));
    hub = createAgentWorldHub({ log: vi.fn() });
    hub.emit([joined]);
    link.replay();
    hub.emit([said("x")]);
    expect(frames.map((frame) => frame.event.type)).toEqual(["agent.joined", "agent.said"]);
  });

  it("regression: asking to replay twice attaches one live sink, and dispose detaches it", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    const { link, frames } = linkOf(() => hub);
    link.replay();
    link.replay();
    hub.emit([said("once")]);
    expect(frames.filter((frame) => frame.replayed !== true)).toHaveLength(1);
    link.dispose();
    hub.emit([said("after")]);
    expect(frames.filter((frame) => frame.replayed !== true)).toHaveLength(1);
  });
});
