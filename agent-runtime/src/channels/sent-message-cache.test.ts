import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSentMessageCache } from "./sent-message-cache.js";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("createSentMessageCache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps ids per conversation, for string and numeric ids", () => {
    const strings = createSentMessageCache<string>({ sweepAbove: 200 });
    strings.record("a", "m1");
    expect(strings.has("a", "m1")).toBe(true);
    expect(strings.has("b", "m1")).toBe(false);

    const numbers = createSentMessageCache<number>({ sweepAbove: 100 });
    numbers.record("a", 1);
    expect(numbers.has("a", 1)).toBe(true);
    expect(numbers.has("a", 2)).toBe(false);
  });

  it("forgets ids older than 24 hours, and a repeat send renews one", () => {
    const cache = createSentMessageCache<number>({ sweepAbove: 100 });
    cache.record("a", 1);
    cache.record("a", 2);
    vi.setSystemTime(DAY_MS);
    expect(cache.has("a", 1)).toBe(true);
    cache.record("a", 2);
    vi.setSystemTime(DAY_MS + 1);
    expect(cache.has("a", 1)).toBe(false);
    expect(cache.has("a", 2)).toBe(true);
  });

  it("sweeps on write past the limit without dropping live ids", () => {
    const cache = createSentMessageCache<number>({ sweepAbove: 1 });
    cache.record("a", 1);
    vi.setSystemTime(DAY_MS + 1);
    cache.record("a", 2);
    expect(cache.has("a", 1)).toBe(false);
    expect(cache.has("a", 2)).toBe(true);
  });

  it("clears every conversation", () => {
    const cache = createSentMessageCache<number>({ sweepAbove: 100 });
    cache.record("a", 1);
    cache.clear();
    expect(cache.has("a", 1)).toBe(false);
  });
});
