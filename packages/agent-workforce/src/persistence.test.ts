/** When the ledger is saved: soon (debounced), or now; saves are serialized; a failed save is reported; a closed one saves nothing. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLedgerPersistence } from "./persistence.js";

afterEach(() => vi.useRealTimers());

const writing = (write: () => Promise<void> | void) => () => write;

describe("createLedgerPersistence", () => {
  it("saves once after the debounce window, however many changes came", () => {
    vi.useFakeTimers();
    const write = vi.fn();
    const persistence = createLedgerPersistence({ prepare: writing(write), report: () => undefined, debounceMs: 100 });
    persistence.soon();
    persistence.soon();
    persistence.soon();
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("saves now, takes the snapshot before returning, and drops the save that was waiting", async () => {
    vi.useFakeTimers();
    const order: string[] = [];
    const persistence = createLedgerPersistence({ prepare: () => (order.push("snapshot"), () => void order.push("write")), report: () => undefined, debounceMs: 100 });
    persistence.soon();
    persistence.now();
    order.push("returned");
    // Nothing is in line, so the write starts at once; the debounced save that was waiting is dropped (no second write follows).
    expect(order).toEqual(["snapshot", "write", "returned"]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(order).toEqual(["snapshot", "write", "returned"]);
  });

  it("regression: saves are serialized: the second write starts only after the first has finished, in the order asked", async () => {
    const log: string[] = [];
    let finishFirst!: () => void;
    let n = 0;
    const persistence = createLedgerPersistence({
      prepare: () => {
        const id = ++n;
        return () => {
          log.push(`start ${id}`);
          return id === 1 ? new Promise<void>((resolve) => (finishFirst = () => (log.push("end 1"), resolve()))) : void log.push(`end ${id}`);
        };
      },
      report: () => undefined,
    });
    const first = persistence.save();
    const second = persistence.save();
    await Promise.resolve();
    await Promise.resolve();
    expect(log).toEqual(["start 1"]);
    finishFirst();
    await Promise.all([first, second]);
    expect(log).toEqual(["start 1", "end 1", "start 2", "end 2"]);
  });

  it("regression: a failed write does not stop the saves behind it, and is reported by now()", async () => {
    const report = vi.fn();
    let n = 0;
    const persistence = createLedgerPersistence({ prepare: () => (++n === 1 ? () => Promise.reject(new Error("closed")) : () => undefined), report });
    persistence.now();
    await expect(persistence.save()).resolves.toBeUndefined();
    expect(report.mock.calls.map(([error]) => (error as Error).message)).toEqual(["closed"]);
  });

  it("regression: a save that cannot even take its snapshot is reported, not swallowed", async () => {
    const report = vi.fn();
    createLedgerPersistence({ prepare: () => { throw new Error("full"); }, report }).now();
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
    expect(report.mock.calls.map(([error]) => (error as Error).message)).toEqual(["full"]);
  });

  it("regression: once closed, nothing is saved: not soon, not now, not save", async () => {
    vi.useFakeTimers();
    const write = vi.fn();
    const persistence = createLedgerPersistence({ prepare: writing(write), report: () => undefined, debounceMs: 100 });
    persistence.soon();
    persistence.close();
    persistence.soon();
    persistence.now();
    await persistence.save();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(write).not.toHaveBeenCalled();
  });
});
