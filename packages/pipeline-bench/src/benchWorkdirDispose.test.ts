/** `benchWorkdir.dispose` removes the copy even when the standards measurement throws (its module mocked to fail). */
import { stat } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./standardsScope.js", () => ({
  recordWorkdirStandards: vi.fn(async () => { throw new Error("measurement exploded"); }),
}));

const { benchWorkdir } = await import("./benchWorkdir.js");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("benchWorkdir.dispose", () => {
  it("regression: still removes the copy, and reports, when the standards measurement throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const workdir = await benchWorkdir({ id: "dispose", fixture: "basic", accept: {} });
    await expect(workdir.dispose()).resolves.toBeUndefined();
    await expect(stat(workdir.root)).rejects.toMatchObject({ code: "ENOENT" });
    expect(error).toHaveBeenCalledWith(expect.stringContaining("measurement exploded"));
  });
});
