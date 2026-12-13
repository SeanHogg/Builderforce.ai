import { afterEach, describe, expect, it, vi } from "vitest";
import { initialWorld, type WorldState } from "@builderforce/agent-world";
import { notifyToolCallPrompt } from "../chat/toolCallPromptEvents";
import { bindApprovalAskPort, runConfirmRelease, runKeyOfAsk, type BoundAskPort } from "./askPort";

const resolveRunConfirm = vi.hoisted(() => vi.fn());
vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@seanhogg/builderforce-brain-embedded")>();
  return { ...actual, resolveRunConfirm };
});

function viewOf(start: WorldState = initialWorld()) {
  let state = start;
  return {
    current: () => state,
    apply: (next: WorldState) => {
      state = next;
    },
  };
}

describe("runKeyOfAsk", () => {
  it("reads a chat or child run key and ignores a bare confirm id", () => {
    expect(runKeyOfAsk("chat:7:confirm")).toBe(7);
    expect(runKeyOfAsk("child:-2:confirm")).toBe(-2);
    expect(runKeyOfAsk("confirm:1")).toBeUndefined();
  });
});

describe("bindApprovalAskPort", () => {
  const bound: BoundAskPort[] = [];
  afterEach(() => {
    bound.splice(0).forEach((port) => port.dispose());
    resolveRunConfirm.mockClear();
  });

  function install(inbox = runConfirmRelease(vi.fn())) {
    const world = viewOf();
    const hub = { emit: vi.fn() };
    const port = bindApprovalAskPort({ world, inbox, hub });
    bound.push(port);
    return { world, hub, port, inbox };
  }

  it("a world answer of a pending run ask releases the run, clears the ask, and tells the hub", async () => {
    const resolve = vi.fn();
    const { world, hub, port } = install(runConfirmRelease(resolve));
    notifyToolCallPrompt({ phase: "asked", askId: "chat:7:confirm", label: "edit  src/a.ts", runKey: 7 }, () => undefined);

    expect(world.current().asks.map((ask) => ask.id)).toEqual(["chat:7:confirm"]);
    expect(world.current().asks[0]?.question).toBe("edit src/a.ts");

    await port.port.answerFromWorld({ askId: "chat:7:confirm", approved: false });

    expect(resolve).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledWith(7, false);
    expect(world.current().asks).toEqual([]);
    expect(world.current().agents[0]?.state).toBe("executing");
    expect(hub.emit).toHaveBeenCalledTimes(1);
    expect(hub.emit).toHaveBeenCalledWith([{ type: "agent.approved", askId: "chat:7:confirm", approved: false, by: "person" }]);

    notifyToolCallPrompt({ phase: "answered", askId: "chat:7:confirm", decision: "apply" }, () => undefined);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(hub.emit).toHaveBeenCalledTimes(1);
  });

  it("a chat answer updates the world and does not release the run or emit again", async () => {
    const resolve = vi.fn();
    const { world, hub, port } = install(runConfirmRelease(resolve));
    notifyToolCallPrompt({ phase: "asked", askId: "child:-2:confirm", label: "write", runKey: -2, agentName: "Ada" }, () => undefined);
    notifyToolCallPrompt({ phase: "answered", askId: "child:-2:confirm", decision: "skip" }, () => undefined);

    expect(resolve).not.toHaveBeenCalled();
    expect(hub.emit).not.toHaveBeenCalled();
    expect(world.current().asks).toEqual([]);
    expect(world.current().agents[0]?.state).toBe("executing");

    await port.port.answerFromWorld({ askId: "child:-2:confirm", approved: true });
    expect(resolve).not.toHaveBeenCalled();
    expect(hub.emit).not.toHaveBeenCalled();
  });

  it("the default inbox releases through resolveRunConfirm, and a bare confirm id does not", async () => {
    const world = viewOf();
    const port = bindApprovalAskPort({ world });
    bound.push(port);
    notifyToolCallPrompt({ phase: "asked", askId: "chat:7067:confirm", label: "edit", runKey: 7067 }, () => undefined);
    await port.port.answerFromWorld({ askId: "chat:7067:confirm", approved: true });
    expect(resolveRunConfirm).toHaveBeenCalledTimes(1);
    expect(resolveRunConfirm).toHaveBeenCalledWith(7067, true);

    notifyToolCallPrompt({ phase: "asked", askId: "confirm:1", label: "edit" }, () => undefined);
    await port.port.answerFromWorld({ askId: "confirm:1", approved: true });
    expect(resolveRunConfirm).toHaveBeenCalledTimes(1);
    expect(world.current().asks.map((ask) => ask.id)).toEqual([]);
  });

  it("dispose stops the prompt from changing the world", () => {
    const { world, port } = install();
    port.dispose();
    notifyToolCallPrompt({ phase: "asked", askId: "chat:3:confirm", label: "edit", runKey: 3 }, () => undefined);
    expect(world.current().asks).toEqual([]);
  });
});
