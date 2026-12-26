import { describe, expect, it } from "vitest";
import { forEachLimited } from "./forEachLimited.js";

const lap = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("forEachLimited", () => {
  it("runs every item once with at most `width` in flight", async () => {
    let inFlight = 0;
    let most = 0;
    const seen: number[] = [];
    await forEachLimited([1, 2, 3, 4, 5], 2, async (item) => {
      most = Math.max(most, ++inFlight);
      seen.push(item);
      await lap();
      inFlight -= 1;
    });
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
  });

  it("runs one at a time for a width under one, and nothing for no items", async () => {
    const seen: string[] = [];
    await forEachLimited(["a", "b"], 0, async (item) => { seen.push(item); });
    await forEachLimited([], 4, async () => { seen.push("never"); });
    expect(seen).toEqual(["a", "b"]);
  });

  it("takes no new item once the signal is aborted", async () => {
    const stop = new AbortController();
    const seen: number[] = [];
    await forEachLimited([1, 2, 3], 1, async (item) => { seen.push(item); if (item === 2) stop.abort(); }, stop.signal);
    expect(seen).toEqual([1, 2]);
  });

  it("rejects when an item does", async () => {
    await expect(forEachLimited([1], 1, async () => { throw new Error("no"); })).rejects.toThrow("no");
  });
});
