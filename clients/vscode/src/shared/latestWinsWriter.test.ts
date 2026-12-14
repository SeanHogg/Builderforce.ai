import { describe, expect, it, vi } from "vitest";
import { createLatestWinsWriter } from "./latestWinsWriter";

/** A write port whose writes land only when released, recording what each wrote. */
function gatedPort() {
  const written: number[] = [];
  const releases: Array<() => void> = [];
  const write = vi.fn((value: number) => new Promise<void>((resolve) => {
    releases.push(() => {
      written.push(value);
      resolve();
    });
  }));
  const releaseNext = async (): Promise<void> => {
    releases.shift()?.();
    for (let tick = 0; tick < 5; tick++) await Promise.resolve();
  };
  return { write, written, releaseNext };
}

describe("latest-wins writer", () => {
  it("regression: a burst becomes the write in flight plus ONE write of the newest value", async () => {
    const port = gatedPort();
    const writer = createLatestWinsWriter(port.write, vi.fn());
    for (let value = 1; value <= 10; value++) writer.write("run", () => value);
    expect(port.write).toHaveBeenCalledTimes(1); // the first lands at once
    await port.releaseNext();
    expect(port.write).toHaveBeenCalledTimes(2);
    await port.releaseNext();
    await writer.flush("run");
    expect(port.written).toEqual([1, 10]);
  });

  it("builds a value only for the write that runs", async () => {
    const port = gatedPort();
    const writer = createLatestWinsWriter(port.write, vi.fn());
    const made: number[] = [];
    for (let value = 1; value <= 5; value++) writer.write("run", () => { made.push(value); return value; });
    await port.releaseNext();
    await port.releaseNext();
    expect(made).toEqual([1, 5]);
  });

  it("an isolated write lands at once; keys never wait on each other", async () => {
    const port = gatedPort();
    const writer = createLatestWinsWriter(port.write, vi.fn());
    writer.write("a", () => 1);
    writer.write("b", () => 2);
    expect(port.write).toHaveBeenCalledTimes(2);
  });

  it("flush resolves only after the trailing write landed (what a run's final write waits on)", async () => {
    const port = gatedPort();
    const writer = createLatestWinsWriter(port.write, vi.fn());
    writer.write("run", () => 1);
    writer.write("run", () => 2);
    let flushed = false;
    const flushing = writer.flush("run").then(() => { flushed = true; });
    await port.releaseNext();
    expect(flushed).toBe(false);
    await port.releaseNext();
    await flushing;
    expect(port.written).toEqual([1, 2]);
    expect(await writer.flush("idle")).toBeUndefined(); // nothing asked: resolves at once
  });

  it("a failed write is reported with its key and does not stop the next one", async () => {
    const onError = vi.fn();
    let calls = 0;
    const writer = createLatestWinsWriter<number>(async () => {
      calls += 1;
      if (calls === 1) throw new Error("disk full");
    }, onError);
    writer.write("run", () => 1);
    writer.write("run", () => 2);
    await writer.flush("run");
    expect(onError).toHaveBeenCalledWith("run", new Error("disk full"));
    expect(calls).toBe(2);
  });
});
