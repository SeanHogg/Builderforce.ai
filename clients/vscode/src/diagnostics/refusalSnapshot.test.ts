import { describe, expect, it, vi } from "vitest";
import { refusalSnapshotPolicy, type RefusalSnapshotDeps } from "./refusalSnapshot";

const MB = 1048576;
const refusal = (op = "scan") => ({ op, usedBytes: 2144 * MB, budgetBytes: 1600 * MB, at: 1 });

function setup(over: Partial<RefusalSnapshotDeps> = {}) {
  const lines: string[] = [];
  const tasks: Array<() => void> = [];
  const write = vi.fn(async (_onPruneError: (e: unknown) => void) => "/s/heap/host-1.heapsnapshot");
  const policy = refusalSnapshotPolicy({
    write, log: (l) => lines.push(l), freeMemory: () => 16 * 1024 * MB, heapHeadroom: () => 2048 * MB, schedule: (t) => tasks.push(t), ...over,
  });
  const flush = async () => { for (const t of tasks.splice(0)) t(); await new Promise((r) => setTimeout(r, 0)); };
  return { policy, write, lines, tasks, flush };
}

describe("refusalSnapshotPolicy", () => {
  it("defers the write to the scheduler and logs the file on success", async () => {
    const { policy, write, lines, tasks, flush } = setup();
    policy(refusal());
    expect(write).not.toHaveBeenCalled();
    expect(tasks).toHaveLength(1);
    await flush();
    expect(write).toHaveBeenCalledTimes(1);
    expect(lines).toEqual(["heap: auto snapshot on refusal op=scan used=2144MB budget=1600MB file=/s/heap/host-1.heapsnapshot"]);
  });

  it("writes at most once per session", async () => {
    const { policy, write, flush } = setup();
    policy(refusal());
    policy(refusal("other"));
    await flush();
    policy(refusal());
    await flush();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("skips with a logged reason when free memory is below 2x the heap in use, and may capture later", async () => {
    let free = 4000 * MB;
    const { policy, write, lines, flush } = setup({ freeMemory: () => free });
    policy(refusal());
    await flush();
    expect(write).not.toHaveBeenCalled();
    expect(lines[0]).toContain("skipped");
    expect(lines[0]).toContain("free memory 4000MB");
    free = 16 * 1024 * MB;
    policy(refusal());
    await flush();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("skips with a logged reason when V8 has under 512MB of headroom, and may capture later", async () => {
    let headroom = 100 * MB;
    const { policy, write, lines, flush } = setup({ heapHeadroom: () => headroom });
    policy(refusal());
    await flush();
    expect(write).not.toHaveBeenCalled();
    expect(lines[0]).toContain("skipped");
    expect(lines[0]).toContain("heap headroom 100MB");
    headroom = 2048 * MB;
    policy(refusal());
    await flush();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("writes nothing when disabled", async () => {
    const { policy, write, tasks, flush } = setup({ enabled: () => false });
    policy(refusal());
    await flush();
    expect(tasks).toHaveLength(0);
    expect(write).not.toHaveBeenCalled();
  });

  it("logs a write failure instead of swallowing it", async () => {
    const { policy, lines, flush } = setup({ write: async () => { throw new Error("disk full"); } });
    policy(refusal());
    await flush();
    expect(lines).toEqual(["heap: auto snapshot on refusal op=scan failed: disk full"]);
  });

  it("logs prune errors and reports the written path through onWritten", async () => {
    const onWritten = vi.fn();
    const { policy, lines, flush } = setup({
      write: async (onPruneError) => { onPruneError(new Error("cannot remove")); return "/s/a.heapsnapshot"; },
      onWritten,
    });
    policy(refusal());
    await flush();
    expect(lines[0]).toBe("heap: auto snapshot retention: cannot remove");
    expect(onWritten).toHaveBeenCalledWith("/s/a.heapsnapshot");
  });
});
