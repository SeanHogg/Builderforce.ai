import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { realClock } from "./indexBudget";
import { waitUntil } from "./indexWaits";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("waitUntil", () => {
  it("regression: resolves true once the condition holds, polling on the clock", async () => {
    let ok = false;
    const condition = vi.fn(() => ok);
    const done = waitUntil(realClock, 100, () => false, condition);
    await vi.advanceTimersByTimeAsync(250);
    expect(condition).toHaveBeenCalledTimes(3);
    ok = true;
    await vi.advanceTimersByTimeAsync(100);
    expect(await done).toBe(true);
  });

  it("regression: resolves true at once, without sleeping, when the condition already holds", async () => {
    expect(await waitUntil(realClock, 100, () => false, () => true)).toBe(true);
  });

  it("regression: resolves false when disposed while waiting, and never asks the condition again", async () => {
    let disposed = false;
    const condition = vi.fn(() => false);
    const done = waitUntil(realClock, 100, () => disposed, condition);
    await vi.advanceTimersByTimeAsync(150);
    disposed = true;
    const calls = condition.mock.calls.length;
    await vi.advanceTimersByTimeAsync(100);
    expect(await done).toBe(false);
    expect(condition).toHaveBeenCalledTimes(calls);
  });
});
