/** When the ledger is saved: soon (debounced), or now; a failed save is reported, never swallowed. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLedgerPersistence } from "./persistence.js";

afterEach(() => vi.useRealTimers());

describe("createLedgerPersistence", () => {
  it("saves once after the debounce window, however many changes came", () => {
    vi.useFakeTimers();
    const save = vi.fn();
    const persistence = createLedgerPersistence({ save, report: () => undefined, debounceMs: 100 });
    persistence.soon();
    persistence.soon();
    persistence.soon();
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("saves now, takes the snapshot before returning, and drops the save that was waiting", () => {
    vi.useFakeTimers();
    const order: string[] = [];
    const persistence = createLedgerPersistence({ save: () => void order.push("snapshot"), report: () => undefined, debounceMs: 100 });
    persistence.soon();
    persistence.now();
    order.push("returned");
    expect(order).toEqual(["snapshot", "returned"]);
    vi.advanceTimersByTime(1_000);
    expect(order).toEqual(["snapshot", "returned"]);
  });

  it("cancel drops a waiting save", () => {
    vi.useFakeTimers();
    const save = vi.fn();
    const persistence = createLedgerPersistence({ save, report: () => undefined, debounceMs: 100 });
    persistence.soon();
    persistence.cancel();
    vi.advanceTimersByTime(1_000);
    expect(save).not.toHaveBeenCalled();
  });

  it("regression: a save that fails (throws, or rejects) is reported, not swallowed", async () => {
    const report = vi.fn();
    createLedgerPersistence({ save: () => { throw new Error("full"); }, report }).now();
    createLedgerPersistence({ save: () => Promise.reject(new Error("closed")), report }).now();
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
    expect(report.mock.calls.map(([error]) => (error as Error).message).sort()).toEqual(["closed", "full"]);
  });
});
