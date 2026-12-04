import { afterEach, describe, expect, it, vi } from "vitest";
import { readOrDegrade } from "./degradedRead";

afterEach(() => vi.useRealTimers());

describe("readOrDegrade", () => {
  it("returns the read's value and reports nothing when it lands in time", async () => {
    const log = vi.fn();
    await expect(readOrDegrade("catalog", async () => "live", 50, "fallback", "no catalog", log)).resolves.toBe("live");
    expect(log).not.toHaveBeenCalled();
  });

  it("regression: an unreachable read (fetch failed) degrades to the fallback and is reported with its kind", async () => {
    const log = vi.fn();
    const result = await readOrDegrade("catalog", async () => { throw new TypeError("fetch failed"); }, 50, "fallback", "no catalog", log);
    expect(result).toBe("fallback");
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain("catalog unavailable (unreachable: fetch failed); no catalog.");
  });

  it("regression: a hung read is cut off at its budget, falls back and is reported", async () => {
    vi.useFakeTimers();
    const log = vi.fn();
    const settled = vi.fn();
    const pending = readOrDegrade("catalog", () => new Promise<string>(() => undefined), 3_000, "fallback", "no catalog", log).then(settled);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    await pending;
    expect(settled).toHaveBeenCalledWith("fallback");
    expect(log.mock.calls[0]![0]).toContain("did not answer within 3000 ms; no catalog.");
  });

  it("regression: a read that fails AFTER its budget fired is still reported (never an unhandled rejection)", async () => {
    vi.useFakeTimers();
    const log = vi.fn();
    let reject!: (e: Error) => void;
    const work = new Promise<string>((_, r) => { reject = r; });
    const pending = readOrDegrade("catalog", () => work, 10, "fallback", "none", log);
    await vi.advanceTimersByTimeAsync(11);
    await pending;
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain("did not answer within 10 ms");
    reject(new Error("late"));
    await vi.advanceTimersByTimeAsync(1);
    // The late rejection gets its own line, with its reason.
    expect(log).toHaveBeenCalledTimes(2);
    expect(log.mock.calls[1]![0]).toContain("catalog unavailable (other: late); none.");
  });
});
