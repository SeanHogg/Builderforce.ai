import { describe, expect, it } from "vitest";
import { createAutoApproveState } from "./autoApproveState";

const lineage = (rootChatId: number) => ({ rootChatId, ownerKey: rootChatId, ownerName: "Lead", handle: "a1", label: "work", agent: { ref: "acp:x", name: "X" }, depth: 1 }) as never;

describe("createAutoApproveState", () => {
  it("answers the fallback until the panel says something, then the person's last word", () => {
    const state = createAutoApproveState();
    expect(state.of(1)).toBe(false);
    expect(state.of(1, true)).toBe(true);
    state.set(1, true);
    expect(state.of(1, false)).toBe(true);
    state.set(1, false);
    expect(state.of(1, true)).toBe(false);
  });

  it("keeps one chat's switch out of another's", () => {
    const state = createAutoApproveState();
    state.set(1, true);
    expect(state.of(2)).toBe(false);
  });

  it("a run key follows its own chat; a sub-agent follows its owner tree's root", () => {
    const state = createAutoApproveState();
    state.set(7, true);
    expect(state.forRun(7, undefined)).toBe(true);
    expect(state.forRun(-2_000_000_000, lineage(7))).toBe(true);
    expect(state.forRun(-2_000_000_000, lineage(8))).toBe(false);
  });

  it("regression: a sub-agent started when no root run is live reads the person's current switch, not false", () => {
    const state = createAutoApproveState();
    state.set(7, true);
    // The spawn's own captured value was false (the root's last spec); the person's switch wins.
    expect(state.forRun(-2_000_000_001, lineage(7), false)).toBe(true);
  });

  it("regression: a flip after a sub-agent started is seen by its next read", () => {
    const state = createAutoApproveState();
    const read = () => state.forRun(-2_000_000_002, lineage(7), false);
    expect(read()).toBe(false);
    state.set(7, true);
    expect(read()).toBe(true);
  });
});

describe("createAutoApproveState: forgetting chats", () => {
  it("clear forgets a chat's word, so the run's own start value is the fallback again", () => {
    const state = createAutoApproveState();
    state.set(4, true);
    state.clear(4);
    expect(state.of(4)).toBe(false);
    expect(state.of(4, true)).toBe(true);
  });

  it("regression: the map is bounded - past the cap the least recently said chat is forgotten, a re-said one is kept", () => {
    const state = createAutoApproveState(3);
    state.set(1, true);
    state.set(2, true);
    state.set(3, true);
    state.set(1, true); // chat 1 said again: chat 2 is now the oldest
    state.set(4, true);
    expect(state.of(2)).toBe(false);
    expect(state.of(1)).toBe(true);
    expect(state.of(3)).toBe(true);
    expect(state.of(4)).toBe(true);
  });
});
