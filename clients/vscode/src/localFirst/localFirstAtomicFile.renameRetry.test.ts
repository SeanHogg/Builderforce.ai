import nodeFs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const sleep = vi.hoisted(() => vi.fn(async (_ms: number) => undefined));
vi.mock("../shared/sleep", () => ({ sleep }));

import { renameDurably } from "./localFirstAtomicFile";

/** `renameDurably` retries through THE shared blocked-rename policy with the journal's own backoff. */

afterEach(() => {
  vi.restoreAllMocks();
  sleep.mockClear();
});

describe("renameDurably retry policy", () => {
  it("regression: a held-open rename waits 20, 40, 80, 160 ms between its 5 tries, on every platform", async () => {
    const rename = vi.spyOn(nodeFs.promises, "rename").mockRejectedValue(Object.assign(new Error("EPERM: rename"), { code: "EPERM" }));
    await expect(renameDurably("from", "to")).rejects.toMatchObject({ code: "EPERM" });
    expect(rename).toHaveBeenCalledTimes(5);
    expect(sleep.mock.calls.map((call) => call[0])).toEqual([20, 40, 80, 160]);
  });

  it("regression: a refusal that is not a held-open file is thrown at once, with no wait", async () => {
    const rename = vi.spyOn(nodeFs.promises, "rename").mockRejectedValue(Object.assign(new Error("EXDEV: rename"), { code: "EXDEV" }));
    await expect(renameDurably("from", "to")).rejects.toMatchObject({ code: "EXDEV" });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
