import { describe, expect, it } from "vitest";
import { bodyOf, occurredAtOf, queueNameOf, reasonOf, retentionOf } from "./deadLetterRecord.js";

describe("dead letter record fields", () => {
  it("names the queue from `queue`, else a string key, trimmed", () => {
    expect(queueNameOf({ id: "a", queue: " runs ", key: "lane" })).toBe("runs");
    expect(queueNameOf({ id: "a", queue: "  ", key: " lane " })).toBe("lane");
    expect(queueNameOf({ id: "a", key: 7 })).toBe("");
  });

  it("prefers the letter's own reason and time over the record's", () => {
    const record = { id: "a", reason: "old", occurredAt: "t0", deadLetter: { reason: "refused", at: "t1" } };
    expect([reasonOf(record), occurredAtOf(record)]).toEqual(["refused", "t1"]);
    const blank = { ...record, deadLetter: { reason: " ", at: "" } };
    expect([reasonOf(blank), occurredAtOf(blank)]).toEqual(["old", "t0"]);
    expect([reasonOf({ id: "a" }), occurredAtOf({ id: "a" })]).toEqual(["", ""]);
  });

  it("an explicit payload, even null, wins over the item", () => {
    expect(bodyOf({ id: "a", payload: null, item: { x: 1 } })).toEqual({ present: false, value: null });
    expect(bodyOf({ id: "a", payload: 0 })).toEqual({ present: true, value: 0 });
    expect(bodyOf({ id: "a", item: { x: 1 } })).toEqual({ present: true, value: { x: 1 } });
    expect(bodyOf({ id: "a" })).toEqual({ present: false, value: undefined });
  });

  it("a classified queue wins over the stamp; an unknown one keeps a valid stamp", () => {
    expect(retentionOf({ id: "a", retention: "durable" }, { retention: "best-effort" })).toBe("best-effort");
    expect(retentionOf({ id: "a", retention: "durable" }, null)).toBe("durable");
    expect(retentionOf({ id: "a" }, undefined)).toBe("unclassified");
  });
});
