import { describe, expect, it } from "vitest";
import type { RunHostMessage } from "../brain/brainRunHostProtocol";
import { runAgentId, runKeyOfAgent } from "./agentRunKey";
import { mapRunHostMessage, type RunTrack } from "./agentWorldSources";

const sync = (chatId: number, snapshot: Record<string, unknown> = {}): RunHostMessage =>
  ({ type: "run.sync", chatId, snapshot: { running: true, pendingConfirm: null, appended: [], ...snapshot }, text: "" }) as unknown as RunHostMessage;
const none = new Set<string>();

describe("runKeyOfAgent", () => {
  it("reads back the run key runAgentId named, for a chat and a sub-agent", () => {
    expect(runKeyOfAgent(runAgentId(7))).toBe(7);
    expect(runKeyOfAgent(runAgentId(-3))).toBe(-3);
  });

  it("names no run for any other agent", () => {
    expect(runKeyOfAgent("acp:claude-code")).toBeUndefined();
    expect(runKeyOfAgent("chat:7:confirm")).toBeUndefined();
    expect(runKeyOfAgent("chat:abc")).toBeUndefined();
  });
});

describe("run source: a paused run (AE-G103)", () => {
  const thinking: RunTrack = { phase: "thinking", running: true, asked: false };

  it("regression: a sync that reads paused holds the agent, and the next that does not lets it go on", () => {
    const held = mapRunHostMessage(sync(7, { paused: true, pausedAt: 5 }), thinking, none);
    expect(held.bodies).toEqual([{ type: "agent.status", agentId: "chat:7", paused: true }]);
    expect(held.track).toEqual({ ...thinking, paused: true });

    expect(mapRunHostMessage(sync(7, { paused: true }), held.track, none).bodies).toEqual([]);

    const resumed = mapRunHostMessage(sync(7), held.track, none);
    expect(resumed.bodies).toEqual([{ type: "agent.status", agentId: "chat:7", paused: false }]);
    expect(resumed.track).toEqual(thinking);
  });
});
