import { describe, expect, it, vi } from "vitest";
import { foldProtocol } from "../reduceAgents.js";
import { initialWorld, type WorldAsk, type WorldState } from "../worldModel.js";
import { presentationFor } from "./ask.js";
import { createAskPort, type AskDecision } from "./askPort.js";

const ask: WorldAsk = {
  id: "ask-1",
  agentId: "agent-1",
  kind: "approval",
  question: "Allow the write?",
  options: [],
  tool: "write_file",
  ts: 1,
};

function worldWith(asks: WorldAsk[]): WorldState {
  const joined = foldProtocol(initialWorld(), { type: "agent.joined", agentId: "agent-1", role: "chat", source: "chat" }, { seq: 1, ts: 1 });
  // A pending ask holds its agent in waiting, the same way `agent.waiting` does. Spreading `asks` onto an idle agent would hide the release.
  return asks.reduce((state, item, index) => foldProtocol(state, {
    type: "agent.waiting",
    agentId: item.agentId,
    askId: item.id,
    kind: item.kind,
    question: item.question,
    options: [...item.options],
    ...(item.tool ? { tool: item.tool } : {}),
  }, { seq: index + 2, ts: item.ts }), joined);
}

function viewOf(start: WorldState) {
  let state = start;
  return {
    current: () => state,
    apply: (next: WorldState) => {
      state = next;
    },
  };
}

describe("presentationFor", () => {
  it("uses overlay for the focused ask, panel when the drawer is open, and agent otherwise", () => {
    expect(presentationFor(ask, true, false)).toBe("overlay");
    expect(presentationFor(ask, true, true)).toBe("panel");
    expect(presentationFor(ask, false, true)).toBe("agent");
  });
});

describe("createAskPort", () => {
  const decision: AskDecision = { askId: "ask-1", approved: false };

  it("releases the run only when the world answers a pending ask, and always updates the world", async () => {
    const release = vi.fn(async () => undefined);
    const world = viewOf(worldWith([ask]));
    const port = createAskPort({ release }, world);

    await port.answerFromWorld(decision);
    port.answerFromChat(decision);

    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(decision);
    expect(world.current().asks).toEqual([]);
    expect(world.current().agents[0]?.state).toBe("executing");
  });

  it("a chat answer updates the world and does not release the run", () => {
    const release = vi.fn(async () => undefined);
    const world = viewOf(worldWith([ask]));
    createAskPort({ release }, world).answerFromChat(decision);
    expect(release).not.toHaveBeenCalled();
    expect(world.current().asks).toEqual([]);
  });

  it("does not release a run whose ask is already gone", async () => {
    const release = vi.fn(async () => undefined);
    const world = viewOf(worldWith([]));
    await createAskPort({ release }, world).answerFromWorld(decision);
    expect(release).not.toHaveBeenCalled();
  });
});
