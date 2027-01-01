import { describe, expect, it, vi } from "vitest";
import { initialWorld, reduceWorld, type ProtocolBody, type ProtocolEvent } from "@builderforce/agent-world";
import type { AgentWorldEventFrame } from "../panels/agentWorldFrames";
import { PINNED_AGENTS_MAX } from "./agentWorldPins";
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

  it("regression: an agent that joins again from a source that knows only its id keeps its workspace agent, name and parent for a World opened after the ring overflowed", () => {
    const hub = createAgentWorldHub({ limit: 5, log: vi.fn() });
    hub.emit([{ type: "agent.joined", agentId: "child:-1", role: "child", name: "Tester", parentId: "chat:1", source: "child", agentRef: "a1" }]);
    hub.emit([{ type: "agent.joined", agentId: "child:-1", role: "child", source: "child" }]);
    hub.emit(Array.from({ length: 20 }, (_, i) => said(String(i))));
    const late = sinkOf();
    hub.replay(late.sink);
    const world = late.frames.reduce((state, frame) => reduceWorld(state, frame.event as ProtocolEvent), initialWorld());
    expect(world.agents.find((agent) => agent.id === "child:-1")).toMatchObject({ agentRef: "a1", name: "Tester", parentId: "chat:1" });
  });

  it("regression: a join that says the run works as nobody is not given the last one's agent, nor is the next run of a finished one", () => {
    const refs = (next: ProtocolBody[]) => {
      const hub = createAgentWorldHub({ log: vi.fn() });
      hub.emit([{ ...joined, agentRef: "a1" } as ProtocolBody, ...next]);
      return hub.history().flatMap((event) => (event.type === "agent.joined" ? [event.agentRef] : []));
    };
    expect(refs([{ ...joined, agentRef: null } as ProtocolBody, joined])).toEqual(["a1", null, null]);
    expect(refs([{ type: "agent.status", agentId: "chat:1", state: "idle", settled: true }, joined])).toEqual(["a1", undefined]);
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

  /** The agents a World opened after the ring overflowed shows. */
  const shownLate = (hub: AgentWorldHub): string[] => {
    hub.emit(Array.from({ length: 5 }, (_, i) => said(String(i))));
    const late = sinkOf();
    hub.replay(late.sink);
    return late.frames.reduce((state, frame) => reduceWorld(state, frame.event as ProtocolEvent), initialWorld()).agents.map((agent) => agent.id);
  };
  const asking = (agentId: string, askId: string): ProtocolBody[] => [
    { type: "agent.joined", agentId, role: "child", source: "child" },
    { type: "agent.waiting", agentId, askId, kind: "approval", question: "?", options: [] },
  ];

  it("regression: an agent known only because it asked is kept until its last ask is answered, and no longer", () => {
    const hub = createAgentWorldHub({ limit: 3, log: vi.fn() });
    hub.emit(asking("agent:Tester", "one"));
    hub.emit(asking("agent:Tester", "two"));
    hub.emit([{ type: "agent.approved", askId: "one", approved: true, by: "person" }]);
    expect(shownLate(hub)).toEqual(["agent:Tester"]);
    hub.emit([{ type: "agent.approved", askId: "two", approved: true, by: "person" }]);
    expect(shownLate(hub)).toEqual([]);
  });

  it("regression: an agent at work stays after its ask is answered, whichever of the two was said first", () => {
    const hub = createAgentWorldHub({ limit: 3, log: vi.fn() });
    hub.emit([{ type: "agent.joined", agentId: "child:-1", role: "child", source: "child" }]);
    hub.emit(asking("child:-1", "one"));
    hub.emit(asking("child:-2", "two"));
    hub.emit([{ type: "agent.status", agentId: "child:-2", state: "executing" }]);
    hub.emit(["one", "two"].map((askId) => ({ type: "agent.approved", askId, approved: true, by: "person" }) as ProtocolBody));
    expect(shownLate(hub).sort()).toEqual(["child:-1", "child:-2"]);
  });

  it("regression: agents that never say they left do not add up; the ones heard from last and the ones that wait stay", () => {
    const hub = createAgentWorldHub({ limit: 3, log: vi.fn() });
    const join = (n: number): ProtocolBody => ({ type: "agent.joined", agentId: `report:${n}`, role: "agent", source: "acp" });
    hub.emit([join(0), { type: "agent.waiting", agentId: "report:0", askId: "open", kind: "question", question: "?", options: [] }, join(1), join(2)]);
    hub.emit([{ type: "agent.said", agentId: "report:1", text: "Still here" }]);
    for (let n = 3; n <= PINNED_AGENTS_MAX; n += 1) hub.emit([join(n)]);
    const shown = shownLate(hub);
    expect(shown).toHaveLength(PINNED_AGENTS_MAX);
    expect(shown).toEqual(expect.arrayContaining(["report:0", "report:1", `report:${PINNED_AGENTS_MAX}`]));
    expect(shown).not.toContain("report:2");
  });

  it("regression: an agent first seen through its ask that then only calls tools stays after the ask is answered", () => {
    const hub = createAgentWorldHub({ limit: 3, log: vi.fn() });
    hub.emit(asking("child:-1", "one"));
    hub.emit([{ type: "agent.tool", agentId: "child:-1", tool: "read_file", phase: "start" }]);
    hub.emit([{ type: "agent.approved", askId: "one", approved: true, by: "person" }]);
    hub.emit(Array.from({ length: 5 }, (_, i) => said(String(i))));
    expect(shownLate(hub)).toEqual(["child:-1"]);
  });

  it("regression: an agent that lost its pin for lack of room is whole again when it next reports a status or asks", () => {
    const hub = createAgentWorldHub({ limit: 3, log: vi.fn() });
    const join = (n: number): ProtocolBody => ({ type: "agent.joined", agentId: `report:${n}`, role: "agent", source: "acp" });
    for (let n = 0; n < PINNED_AGENTS_MAX + 2; n += 1) hub.emit([join(n)]);
    expect(shownLate(hub)).not.toContain("report:0");
    hub.emit([{ type: "agent.status", agentId: "report:0", state: "executing" }]);
    hub.emit([{ type: "agent.waiting", agentId: "report:1", askId: "one", kind: "question", question: "?", options: [] }]);
    hub.emit(Array.from({ length: 5 }, (_, i) => said(String(i))));
    const shown = shownLate(hub);
    expect(shown).toHaveLength(PINNED_AGENTS_MAX);
    expect(shown).toEqual(expect.arrayContaining(["report:0", "report:1"]));
  });

  /** An open World, which folds every event as it comes. */
  const openWorld = (hub: AgentWorldHub) => {
    let world = initialWorld();
    hub.attach({ post: ({ event }) => { world = reduceWorld(world, event as ProtocolEvent); } });
    return { agent: (id: string) => world.agents.find((agent) => agent.id === id), count: () => world.agents.length };
  };

  it("regression: an open World lets go of an agent that only asked once it is answered, and keeps one at work", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    const open = openWorld(hub);
    hub.emit(asking("agent:Tester", "one"));
    hub.emit([{ type: "agent.joined", agentId: "child:-1", role: "child", source: "child" }]);
    hub.emit(asking("child:-1", "two"));
    expect(open.count()).toBe(2);
    hub.emit(["one", "two"].map((askId) => ({ type: "agent.approved", askId, approved: true, by: "person" }) as ProtocolBody));
    expect([open.agent("agent:Tester"), open.agent("child:-1")?.id]).toEqual([undefined, "child:-1"]);
    // A World opened now, while the ring still holds all of it, shows the same.
    const late = sinkOf();
    hub.replay(late.sink);
    expect(late.frames.reduce((state, frame) => reduceWorld(state, frame.event as ProtocolEvent), initialWorld()).agents.map(({ id }) => id)).toEqual(["child:-1"]);
  });

  it("regression: an open World lets go of an agent there is no more room for, and shows it whole when it is heard from again", () => {
    const hub = createAgentWorldHub({ log: vi.fn() });
    const open = openWorld(hub);
    const join = (n: number): ProtocolBody => ({ type: "agent.joined", agentId: `report:${n}`, role: "agent", name: `Agent ${n}`, source: "acp" });
    hub.emit([join(0), { type: "agent.status", agentId: "report:0", state: "executing" }]);
    for (let n = 1; n <= PINNED_AGENTS_MAX; n += 1) hub.emit([join(n)]);
    expect([open.count(), open.agent("report:0")]).toEqual([PINNED_AGENTS_MAX, undefined]);
    hub.emit([{ type: "agent.said", agentId: "report:0", text: "Still here" }]);
    expect(open.agent("report:0")).toMatchObject({ name: "Agent 0", state: "executing" });
    expect([open.count(), open.agent("report:1")]).toEqual([PINNED_AGENTS_MAX, undefined]);
  });

  it.each([["an open World it comes back to", false], ["a World opened after the ring overflowed", true]])("regression: a status without a state does not take the agent's state away in %s", (_where, late) => {
    const hub = createAgentWorldHub({ limit: 3, log: vi.fn() });
    const open = openWorld(hub);
    hub.emit([
      { type: "agent.joined", agentId: "chat:9", role: "chat", source: "chat" },
      { type: "agent.status", agentId: "chat:9", state: "executing", task: "Fix it" },
      { type: "agent.status", agentId: "chat:9", paused: true },
      { type: "agent.status", agentId: "chat:9", tokens: 5 },
    ]);
    if (!late) {
      for (let n = 0; n < PINNED_AGENTS_MAX; n += 1) hub.emit([{ type: "agent.joined", agentId: `report:${n}`, role: "agent", source: "acp" }]);
      expect(open.agent("chat:9")).toBeUndefined();
      hub.emit([{ type: "agent.said", agentId: "chat:9", text: "Back" }]);
    } else hub.emit(Array.from({ length: 5 }, (_, i) => said(String(i))));
    const frames = sinkOf();
    hub.replay(frames.sink);
    const replayed = frames.frames.reduce((state, frame) => reduceWorld(state, frame.event as ProtocolEvent), initialWorld()).agents.find(({ id }) => id === "chat:9");
    expect(late ? replayed : open.agent("chat:9")).toMatchObject({ state: "executing", task: "Fix it", paused: true, tokens: 5 });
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
