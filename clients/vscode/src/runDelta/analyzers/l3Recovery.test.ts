import { describe, expect, it } from "vitest";
import { createMemoryLocalFirstStore, newLocalRecord, type LocalFirstStore } from "@builderforce/local-first";
import type { RunDelta } from "@builderforce/run-delta";
import type { RunDeltaRecordValue } from "../runDeltaRecords";
import { normalizeStoredDelta } from "../normalizeStoredDelta";
import { settleInterruptedDeltas } from "./l3Recovery";

const asDelta = (raw: unknown): RunDelta => raw as RunDelta;

async function put(store: LocalFirstStore, id: string, delta: RunDelta): Promise<void> {
  const payload: RunDeltaRecordValue = { runId: `run-${id}`, repository: "r", changeSetId: `cs-${id}`, chatId: 1, mode: "autonomous", delta, computedMs: 1 };
  await store.transact(async (tx) => {
    await tx.put(newLocalRecord<RunDeltaRecordValue>({ id, entityType: "run-delta", deviceId: "d", occurredAt: "2026-01-01T00:00:00Z", schemaVersion: 1, payload }));
  });
}

describe("normalizeStoredDelta", () => {
  it("fills the arrays older rows lack and leaves a complete delta untouched", () => {
    const complete = asDelta({ dimensions: [{ id: "a", measuredBy: [], reasons: [] }], blocking: [], digest: "x" });
    expect(normalizeStoredDelta(complete)).toBe(complete);
    const old = normalizeStoredDelta(asDelta({ dimensions: [{ id: "a" }, null], digest: "x" }));
    expect(old.dimensions).toEqual([{ id: "a", measuredBy: [], reasons: [] }]);
    expect(old.blocking).toEqual([]);
    expect(normalizeStoredDelta(asDelta({ digest: "x" })).dimensions).toEqual([]);
  });
});

describe("settleInterruptedDeltas", () => {
  it("regression: a persisted row whose dimensions lack `measuredBy` (or `dimensions` itself) no longer throws `reading 'some'`", async () => {
    const store = createMemoryLocalFirstStore();
    await put(store, "legacy-1", asDelta({ dimensions: [{ id: "quality" }], digest: "a" }));
    await put(store, "legacy-2", asDelta({ digest: "b" }));
    const errors: unknown[] = [];
    const settled = await settleInterruptedDeltas(store, { post: () => undefined, onError: (e) => errors.push(e) });
    expect(errors).toEqual([]);
    expect(settled).toBe(0);
  });

  it("regression: a legacy row beside a row with pending analyzers does not make the sweep fail with `some`", async () => {
    const store = createMemoryLocalFirstStore();
    await put(store, "legacy", asDelta({ dimensions: [{ id: "quality" }], digest: "a" }));
    await put(store, "pending", asDelta({ dimensions: [{ id: "q", measuredBy: [{ tool: "t", status: "pending" }], reasons: [] }], blocking: [], digest: "p" }));
    const errors: unknown[] = [];
    await settleInterruptedDeltas(store, { post: () => undefined, onError: (e) => errors.push(e) });
    expect(errors.map(String).join()).not.toContain("reading 'some'");
  });

  it("a failing read is still REPORTED through onError, never skipped", async () => {
    const store = { read: () => Promise.reject(new Error("disk gone")) } as unknown as LocalFirstStore;
    const errors: unknown[] = [];
    expect(await settleInterruptedDeltas(store, { post: () => undefined, onError: (e) => errors.push(e) })).toBe(0);
    expect(errors).toHaveLength(1);
  });
});
