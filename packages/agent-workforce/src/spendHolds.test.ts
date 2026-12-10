/** What the ledger remembers beside its buckets: holds, refusals, the recent average and what is unsaved. */
import { describe, expect, it, vi } from "vitest";
import { createHoldBook, RECENT_TURNS } from "./spendHolds.js";

const flushMicrotasks = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("the hold book", () => {
  it("sums what every other meter holds, and a placed hold overturns the meter's earlier refusal", () => {
    const book = createHoldBook({});
    book.place("a", 100);
    book.place("b", 250);
    expect(book.heldExcept("a")).toBe(250);
    expect(book.heldExcept()).toBe(350);
    book.refuse("c");
    expect(book.wasRefused("c")).toBe(true);
    book.place("c", 5);
    expect(book.wasRefused("c")).toBe(false);
  });

  it("regression: a refusal that deletes the meter's hold announces room; one with no hold to delete does not", async () => {
    const onRoom = vi.fn();
    const book = createHoldBook({ onRoom });
    book.refuse("none");
    await flushMicrotasks();
    expect(onRoom).not.toHaveBeenCalled();
    book.place("a", 10);
    book.refuse("a");
    await flushMicrotasks();
    expect(onRoom).toHaveBeenCalledTimes(1);
    expect(book.amount("a")).toBeUndefined();
  });

  it("announces room from a microtask, never from inside the call that made it", async () => {
    const onRoom = vi.fn();
    const book = createHoldBook({ onRoom });
    book.place("a", 10);
    book.release("a");
    expect(onRoom).not.toHaveBeenCalled();
    await flushMicrotasks();
    expect(onRoom).toHaveBeenCalledTimes(1);
  });

  it("a release keeps the run's refusal until it is forgotten", () => {
    const book = createHoldBook({});
    book.place("a", 10);
    book.refuse("a");
    book.release("a");
    expect(book.wasRefused("a")).toBe(true);
    book.forget("a");
    expect(book.wasRefused("a")).toBe(false);
  });

  it("saves soon on a change and now, once, before a decision reads it", () => {
    const persistSoon = vi.fn();
    const persistNow = vi.fn();
    const book = createHoldBook({ persistSoon, persistNow });
    book.flush();
    expect(persistNow).not.toHaveBeenCalled();
    book.markDirty();
    expect(persistSoon).toHaveBeenCalledTimes(1);
    book.flush();
    book.flush();
    expect(persistNow).toHaveBeenCalledTimes(1);
  });

  it("averages the last RECENT_TURNS settled turns, and snapshots only what is held", () => {
    const book = createHoldBook({});
    expect(book.averageMc()).toBeUndefined();
    for (let turn = 0; turn < RECENT_TURNS; turn += 1) book.record(1_000);
    book.record(9_000);
    expect(book.averageMc()).toBe((1_000 * (RECENT_TURNS - 1) + 9_000) / RECENT_TURNS);
    expect(book.snapshot()).toBeUndefined();
    book.place("a", 40);
    expect(book.snapshot()).toEqual({ a: 40 });
    book.reset();
    expect(book.snapshot()).toBeUndefined();
  });
});
