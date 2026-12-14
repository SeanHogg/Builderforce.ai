import { expect, it, vi } from "vitest";
import { createLatestWinsWriter } from "./latestWinsWriter";

it("regression: a flush started while building the first value waits for the trailing write even when reporting fails", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const write = vi.fn(async (value: number) => {
    if (value === 1) { await gate; throw new Error("disk full"); }
  });
  const writer = createLatestWinsWriter(write, () => { throw new Error("logger failed"); });
  const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  let flushed = false;
  let flushing!: Promise<void>;
  try {
    writer.write("run", () => {
      flushing = writer.flush("run").then(() => { flushed = true; });
      writer.write("run", () => 2);
      return 1;
    });
    await Promise.resolve();
    expect(flushed).toBe(false);
    release();
    await flushing;
    expect(write.mock.calls).toEqual([[1], [2]]);
    expect(warning).toHaveBeenCalledOnce();
  } finally {
    release();
    warning.mockRestore();
  }
});
