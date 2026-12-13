import { describe, expect, it, vi } from "vitest";
import type { ProtocolBody } from "@builderforce/agent-world";
import { AGENT_WORLD_STREAM, createAgentWorldHub, type AgentWorldSink } from "./agentWorldHub";

const said = (text: string): ProtocolBody => ({ type: "user.said", text });
const sinkOf = () => {
  const frames: Array<{ type: string; event: { seq: number; type: string; text?: string } }> = [];
  const sink: AgentWorldSink = { post: (frame) => void frames.push(frame as never) };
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
    expect(one.frames[0]).toMatchObject({ type: "agentWorld.event", event: { type: "user.said", text: "hi", seq: 1 } });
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

  it("regression: a listener that throws is reported and does not stop the others", () => {
    const log = vi.fn();
    const hub = createAgentWorldHub({ log });
    const heard: number[] = [];
    hub.subscribe(() => { throw new Error("boom"); });
    hub.subscribe((event) => heard.push(event.seq));
    hub.emit([said("x")]);
    expect(heard).toEqual([1]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("boom"));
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
