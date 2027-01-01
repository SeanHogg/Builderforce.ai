import { afterEach, describe, expect, it, vi } from "vitest";
import { notifyToolCallPrompt, observeToolCallPrompts, promptAskId } from "../chat/toolCallPromptEvents";
import { PROTOCOL_VERSION, initialWorld, reduceWorld, type ProtocolEvent } from "@builderforce/agent-world";
import type { RunHostMessage } from "../brain/brainRunHostProtocol";
import { installAgentWorld, mapToolCallPrompt } from "./agentWorldSources";
import { mapRunHostMessage } from "./runHostMapping";

describe("approval source: mapToolCallPrompt", () => {
  it("raises an approval ask for the native turn when no sub-agent is named", () => {
    expect(mapToolCallPrompt({ phase: "asked", askId: "confirm:1", label: "edit  src/a.ts" })).toEqual([
      { type: "agent.joined", agentId: "native", role: "chat", source: "chat" },
      { type: "agent.waiting", agentId: "native", askId: "confirm:1", kind: "approval", question: "edit src/a.ts", options: [] },
    ]);
  });

  it("raises it for a named sub-agent", () => {
    const [joined, waiting] = mapToolCallPrompt({ phase: "asked", askId: "confirm:2", label: "run tests", agentName: "tester" });
    expect(joined).toEqual({ type: "agent.joined", agentId: "agent:tester", role: "child", name: "tester", source: "child" });
    expect(waiting).toMatchObject({ agentId: "agent:tester", askId: "confirm:2" });
  });

  it("regression: a sub-agent's pause reported by its run cell AND by the approval modal is ONE ask, answered once", () => {
    const fromCell = mapRunHostMessage({ type: "run.sync", chatId: -2, snapshot: { running: true, pendingConfirm: { name: "write_file", args: {} }, appended: [] }, text: "" } as unknown as RunHostMessage, undefined, new Set());
    const fromModal = mapToolCallPrompt({ phase: "asked", askId: promptAskId(-2), label: "edit a.ts", agentName: "Ada", runKey: -2 });
    const world = [...fromCell.bodies, ...fromModal].reduce((state, body, i) => reduceWorld(state, { ...body, v: PROTOCOL_VERSION, seq: i + 1, ts: i } as ProtocolEvent), initialWorld());
    expect(world.asks.map((ask) => ask.id)).toEqual(["child:-2:confirm"]);
    expect(world.agents.map((agent) => [agent.id, agent.name])).toEqual([["child:-2", "Ada"]]);
    const answered = mapToolCallPrompt({ phase: "answered", askId: promptAskId(-2), decision: "apply" });
    const after = answered.reduce((state, body, i) => reduceWorld(state, { ...body, v: PROTOCOL_VERSION, seq: 50 + i, ts: 50 } as ProtocolEvent), world);
    expect(after.asks).toEqual([]);
  });

  it("resolves the ask with the person's decision (only Apply approves)", () => {
    expect(mapToolCallPrompt({ phase: "answered", askId: "confirm:1", decision: "apply" })).toEqual([{ type: "agent.approved", askId: "confirm:1", approved: true, by: "person" }]);
    expect(mapToolCallPrompt({ phase: "answered", askId: "confirm:1", decision: "skip" })[0]).toMatchObject({ approved: false });
    expect(mapToolCallPrompt({ phase: "answered", askId: "confirm:1", decision: "cancelled" })[0]).toMatchObject({ approved: false });
  });
});

describe("approval source: installAgentWorld()", () => {
  const offs: Array<() => void> = [];
  afterEach(() => offs.splice(0).forEach((off) => off()));

  it("feeds the hub from the approval modal's observer seam until disposed", () => {
    const world = installAgentWorld(() => undefined);
    const askId = promptAskId();
    notifyToolCallPrompt({ phase: "asked", askId, label: "edit" }, () => undefined);
    notifyToolCallPrompt({ phase: "answered", askId, decision: "apply" }, () => undefined);
    expect(world.hub.history().map((event) => event.type)).toEqual(["agent.joined", "agent.waiting", "agent.approved"]);
    const emit = vi.spyOn(world.hub, "emit");
    world.dispose();
    notifyToolCallPrompt({ phase: "answered", askId, decision: "apply" }, () => undefined);
    expect(emit).not.toHaveBeenCalled();
  });

  it("regression: a hub that throws on emit is reported and never stops the prompt or the other observers", () => {
    const log = vi.fn();
    const broken = installAgentWorld(log);
    vi.spyOn(broken.hub, "emit").mockImplementation(() => { throw new Error("hub down"); });
    const healthy = installAgentWorld(() => undefined);
    offs.push(broken.dispose, healthy.dispose);
    const onError = vi.fn();
    notifyToolCallPrompt({ phase: "asked", askId: "confirm:99", label: "x" }, onError);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("hub down"));
    expect(onError).not.toHaveBeenCalled();
    expect(healthy.hub.history().map((event) => event.type)).toEqual(["agent.joined", "agent.waiting"]);
  });

  it("regression: an observer that throws is reported and never stops the prompt or the other observers", () => {
    const heard: string[] = [];
    const onError = vi.fn();
    offs.push(observeToolCallPrompts(() => { throw new Error("observer down"); }), observeToolCallPrompts((event) => void heard.push(event.askId)));
    notifyToolCallPrompt({ phase: "asked", askId: "confirm:98", label: "x" }, onError);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "observer down" }));
    expect(heard).toEqual(["confirm:98"]);
  });

  it("numbers prompts uniquely", () => {
    expect(promptAskId()).not.toBe(promptAskId());
  });
});
