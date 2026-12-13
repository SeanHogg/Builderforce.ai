import { describe, expect, it, vi } from "vitest";
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { RunHostMessage } from "../brain/brainRunHostProtocol";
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
