import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION, type ProtocolBody, type ProtocolEvent } from "./protocol.js";
import { appendReplay, emptyReplayLog, rewindReplay, type ReplayLog } from "./replayLog.js";

const event = (seq: number, body: ProtocolBody): ProtocolEvent => ({ ...body, v: PROTOCOL_VERSION, seq, ts: seq * 10, stream: "hub" });
const join = (seq: number, agentId: string) => event(seq, { type: "agent.joined", agentId, role: agentId, source: "chat" });
const logOf = (limit: number, ...events: ProtocolEvent[]): ReplayLog => events.reduce((log, next) => appendReplay(log, next, limit), emptyReplayLog());
const ids = (log: ReplayLog, at: number) => rewindReplay(log, at).agents.map((agent) => agent.id);

describe("a log that can be rewound", () => {
  it("shows each time as it was", () => {
    const log = logOf(10, join(1, "a"), join(2, "b"));
    expect(ids(log, 5)).toEqual([]);
    expect(ids(log, 10)).toEqual(["a"]);
    expect(ids(log, 20)).toEqual(["a", "b"]);
  });

  it("drops an event it already holds", () => {
    const log = logOf(10, join(1, "a"), join(2, "b"));
    expect(appendReplay(log, join(2, "c"), 10)).toBe(log);
    expect(appendReplay(log, join(1, "c"), 10)).toBe(log);
  });

  it("regression: an evicted join and its open ask stay in the world", () => {
    const ask = event(2, { type: "agent.waiting", agentId: "a", askId: "k", kind: "question", question: "Ship?", options: [] });
    const log = logOf(2, join(1, "a"), ask, join(3, "b"), join(4, "c"));
    expect(log.history.map((kept) => kept.seq)).toEqual([3, 4]);
    expect(log.baseAt).toBe(20);
    expect(rewindReplay(log, 40).asks.map((open) => open.id)).toEqual(["k"]);
    expect(ids(log, 30)).toEqual(["a", "b"]);
    // Before what is left of the log there is nothing to tell it from.
    expect(ids(log, 19)).toEqual([]);
  });
});
