import { describe, expect, it } from "vitest";
import type { JournalEvent, LocalEntityType, LocalFirstChange } from "@builderforce/local-first";
import { buildSyncSummary, changesSyncSummary } from "./syncSummary";

/** A payload that counts how often it is serialized. */
function countedPayload(size: number): { payload: { toJSON(): unknown }; encodes: () => number } {
  let encodes = 0;
  const body = "p".repeat(size);
  return { payload: { toJSON: () => { encodes += 1; return { body }; } }, encodes: () => encodes };
}

const queued = (id: string, payload: unknown): JournalEvent => ({
  eventId: id, clientEntityId: id, entityType: "message", operation: "create", schemaVersion: 1, localSequence: 1,
  occurredAt: "2026-12-13T00:00:00.000Z", dependsOn: [], destination: { kind: "bound", tenantId: "tenant-1" }, payload, payloadHash: id,
});

const context = { mode: "hybrid" as const, destination: { kind: "bound" as const, tenantId: "tenant-1" } };

describe("regression: the sync summary's repaint does not re-encode the whole queue on every commit (2026-12-13 typing lag during a run)", () => {
  it("regression: each queued payload is encoded ONCE however many repaints read it, with the same byte count", () => {
    const counted = Array.from({ length: 50 }, () => countedPayload(1_000));
    const events = counted.map((entry, index) => queued(`e${index}`, entry.payload));
    const first = buildSyncSummary({ events, receipts: [], conflicts: [] }, context);
    for (let repaint = 0; repaint < 20; repaint++) {
      expect(buildSyncSummary({ events, receipts: [], conflicts: [] }, context).queued).toEqual(first.queued);
    }
    expect(first.queued.items).toBe(50);
    expect(first.queued.bytes).toBe(50 * JSON.stringify({ body: "p".repeat(1_000) }).length);
    expect(counted.map((entry) => entry.encodes())).toEqual(counted.map(() => 1));
  });

  it("a NEW event object (a dead letter, a hold, a materialized payload) is measured afresh", () => {
    const small = queued("e1", { text: "a" });
    const grown = { ...small, payload: { text: "a much longer materialized payload" } };
    const before = buildSyncSummary({ events: [small], receipts: [], conflicts: [] }, context).queued.bytes;
    const after = buildSyncSummary({ events: [grown], receipts: [], conflicts: [] }, context).queued.bytes;
    expect(after).toBeGreaterThan(before);
  });

  it("regression: a run's checkpoint commit (an execution row, no event, no sync state) does not repaint; a queue or sync change does", () => {
    const records = (type: LocalEntityType): LocalFirstChange["records"] => new Map([[type, new Set(["row"])]]);
    expect(changesSyncSummary({ records: records("execution"), events: false, syncState: false })).toBe(false);
    expect(changesSyncSummary({ records: records("message"), events: true, syncState: false })).toBe(true);
    expect(changesSyncSummary({ records: new Map(), events: false, syncState: true })).toBe(true);
    expect(changesSyncSummary(undefined)).toBe(true); // an unknown change (a reload) may have moved anything
  });
});
