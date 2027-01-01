import { describe, expect, it, vi } from "vitest";
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { RunHostMessage } from "../brain/brainRunHostProtocol";
import { notifyToolCallPrompt, promptAskId } from "../chat/toolCallPromptEvents";
import { AGENT_WORLD_LOG_LIMIT } from "../panels/agentWorldFrames";
import { installAgentWorld } from "./agentWorldSources";

vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

const sync = (chatId: number): RunHostMessage => ({ type: "run.sync", chatId, snapshot: { running: true, pendingConfirm: null, appended: [] }, text: "" }) as unknown as RunHostMessage;

describe("installAgentWorld", () => {
  it("routes one run-host message to every adapter and attaches panels to the one hub", () => {
    const world = installAgentWorld();
    const frames: string[] = [];
    world.runSink.post(sync(3));
    world.runSink.post({ type: "run.children", chatId: 3, children: [{ key: -1, handle: "h", name: "n", label: "", owner: "o", ownerKey: 3, depth: 1 }] });
    world.hub.replay({ post: (frame) => void frames.push(frame.event.type) });
    expect(frames).toEqual(["agent.joined", "agent.status", "agent.joined"]);
    world.dispose();
  });

  it("regression: an ACP update claims the chat, so the run host's tool echo for it adds nothing", () => {
    const world = installAgentWorld();
    world.runSink.post(sync(3));
    world.acp.update(3, "claude-code", { sessionUpdate: "tool_call", toolCallId: "t", title: "Edit", kind: "edit", status: "completed", locations: [{ path: "a.ts" }] } as SessionUpdate);
    const before = world.hub.history().length;
    world.runSink.post({ type: "run.tool", chatId: 3, name: "Edit", mutating: true, remote: false, ok: true, path: "a.ts" });
    expect(world.hub.history()).toHaveLength(before);
    world.dispose();
  });

  it("regression: a run joins as the workspace agent it works as, asked once per run, and as nobody when its next run is its own", () => {
    const refs = new Map<number, string>([[3, "a1"]]);
    const asked = vi.fn((key: number) => refs.get(key));
    const world = installAgentWorld(undefined, asked);
    const joins = () => world.hub.history().flatMap((event) => (event.type === "agent.joined" ? [event.agentRef] : []));
    world.runSink.post(sync(3));
    world.runSink.post(sync(3));
    expect(asked).toHaveBeenCalledTimes(1);
    refs.clear();
    world.runSink.post({ type: "run.settled", chatId: 3 });
    world.runSink.post(sync(3));
    expect(joins()).toEqual(["a1", null]);
    world.dispose();
  });

  it("regression: an approval prompt and a child list do not take a run's agent away from a World opened after the log overflowed", () => {
    const world = installAgentWorld(undefined, (key) => (key === 3 ? "a1" : "a2"));
    world.runSink.post(sync(3));
    world.runSink.post(sync(-1));
    notifyToolCallPrompt({ phase: "asked", askId: promptAskId(3), label: "Run it", runKey: 3 }, () => undefined);
    world.runSink.post({ type: "run.children", chatId: 3, children: [{ key: -1, handle: "h", name: "n", label: "", owner: "o", ownerKey: 3, depth: 1 }] });
    world.hub.emit(Array.from({ length: AGENT_WORLD_LOG_LIMIT }, () => ({ type: "agent.said" as const, agentId: "chat:3", text: "…" })));
    const joined = new Map<string, unknown>();
    world.hub.replay({ post: ({ event }) => { if (event.type === "agent.joined") joined.set(String(event.agentId), event.agentRef); } });
    expect([...joined]).toEqual(expect.arrayContaining([["chat:3", "a1"], ["child:-1", "a2"]]));
    world.dispose();
  });

  it("regression: a message that cannot be mapped is reported and does not stop the next one", async () => {
    const { hostLog } = await import("../host/hostLog");
    const world = installAgentWorld();
    world.runSink.post({ type: "run.children", chatId: 3, children: null } as unknown as RunHostMessage);
    expect(hostLog).toHaveBeenCalledWith(expect.stringContaining("run.children"));
    world.runSink.post(sync(3));
    expect(world.hub.history().map((event) => event.type)).toEqual(["agent.joined", "agent.status"]);
    world.dispose();
  });
});
