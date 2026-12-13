import { describe, expect, it, vi } from "vitest";
import { boundedTouchedPaths } from "./runChatTouchedPaths";

describe("boundedTouchedPaths", () => {
  it("regression: a read that never answers proceeds with an empty set and logs, instead of holding the run's start", async () => {
    const log = vi.fn();
    const never = () => new Promise<readonly string[] | undefined>(() => undefined);
    await expect(boundedTouchedPaths(never, 1, 10, log)).resolves.toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("not read in time"));
  });

  it("a read inside the deadline is passed through untouched", async () => {
    const log = vi.fn();
    await expect(boundedTouchedPaths(async () => ["k:a.ts"], 1, 1000, log)).resolves.toEqual(["k:a.ts"]);
    expect(log).not.toHaveBeenCalled();
  });
});
