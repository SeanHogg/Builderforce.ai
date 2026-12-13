import { describe, expect, it } from "vitest";
import { FOCUS_DIM_OPACITY } from "./constants.js";
import type { LayerAgent } from "./types.js";
import { chatEyes, focusDim, setChatVisible, visibleAgents } from "./visibility.js";

const agents: LayerAgent[] = [
  { id: "a", role: "chat", chatId: "c1" },
  { id: "b", role: "chat", chatId: "c2" },
  { id: "crew", role: "worker" },
];

describe("chat visibility", () => {
  it("lists each chat once, shut when it is in the hidden set", () => {
    expect(chatEyes(["c1", "c2", "c1"], new Set(["c2"]))).toEqual([
      { chatId: "c1", visible: true },
      { chatId: "c2", visible: false },
    ]);
  });

  it("toggles one eye without mutating the set it was given", () => {
    const hidden = new Set(["c1"]);
    expect([...setChatVisible(hidden, "c1", true)]).toEqual([]);
    expect([...setChatVisible(hidden, "c2", false)].sort()).toEqual(["c1", "c2"]);
    expect([...hidden]).toEqual(["c1"]);
  });

  it("hides a chat's agents and always shows an agent with no chat", () => {
    expect(visibleAgents(agents, new Set(["c1"])).map((agent) => agent.id)).toEqual(["b", "crew"]);
  });
});

describe("focusDim", () => {
  it("leaves everyone full when no chat is drilled into", () => {
    expect(focusDim(agents, undefined).every((agent) => agent.opacity === 1 && agent.dimmed === false)).toBe(true);
  });

  it("dims other chats and leaves the focused chat and chat-less agents full", () => {
    const dim = focusDim(agents, "c1");
    expect(dim).toEqual([
      { id: "a", opacity: 1, dimmed: false },
      { id: "b", opacity: FOCUS_DIM_OPACITY, dimmed: true },
      { id: "crew", opacity: 1, dimmed: false },
    ]);
  });
});
