import { describe, expect, it, vi } from "vitest";
import { createHostRunLifecycle, type HostRunLifecycleDeps } from "./hostRunLifecycle";

type Recovery = HostRunLifecycleDeps["recovery"];
type CheckpointArgs = Parameters<Recovery["recordCheckpoint"]>[0];

async function ticks(count = 10): Promise<void> {
  for (let index = 0; index < count; index += 1) await Promise.resolve();
}

/** A recovery whose checkpoint writes land only when released (a slow commit), recording the order of every write. */
function slowRecovery() {
  const order: string[] = [];
  const checkpoints: CheckpointArgs[] = [];
  const releases: Array<() => void> = [];
  const recovery: Recovery = {
    recordStarted: vi.fn(async () => undefined),
    recordCheckpoint: vi.fn((args: CheckpointArgs) => new Promise<void>((resolve) => {
      releases.push(() => {
        checkpoints.push(args);
        order.push(`checkpoint ${args.step}`);
        resolve();
      });
    })),
    recordFinished: vi.fn(async (args: Parameters<Recovery["recordFinished"]>[0]) => { order.push(`finished ${args.status}`); }),
    recordHeld: vi.fn(async () => undefined),
  };
  const release = async (): Promise<void> => {
    releases.shift()?.();
    await ticks();
  };
  return { recovery, order, checkpoints, release };
}

const tool = (chatId: number) => ({ type: "run.tool" as const, chatId, name: "read_file", mutating: false, remote: false, ok: true });

describe("regression: a run's checkpoints are coalesced while one is committing (2026-12-13 typing lag during a run)", () => {
  it("regression: ten tool steps during one slow checkpoint write become TWO writes, the second carrying the newest step", async () => {
    const slow = slowRecovery();
    const snapshot = vi.fn(() => ({ error: "", trace: [] }));
    const lifecycle = createHostRunLifecycle({ recovery: slow.recovery, snapshot, log: vi.fn() });
    lifecycle.started(7, "run-7", "Refactor billing");
    for (let step = 0; step < 10; step++) lifecycle.sink.post(tool(7));
    expect(slow.recovery.recordCheckpoint).toHaveBeenCalledTimes(1);
    await slow.release();
    await slow.release();
    expect(slow.recovery.recordCheckpoint).toHaveBeenCalledTimes(2);
    expect(slow.checkpoints.map((args) => args.step)).toEqual([1, 10]);
    // The resume state (a walk of the cell's trace) is built for the two writes that ran, not for all ten steps.
    expect(snapshot).toHaveBeenCalledTimes(2);
  });

  it("regression: the run's last checkpoint lands BEFORE its terminal status (always flushed at run end)", async () => {
    const slow = slowRecovery();
    const lifecycle = createHostRunLifecycle({ recovery: slow.recovery, snapshot: () => ({ error: "", trace: [] }), log: vi.fn() });
    lifecycle.started(3, "run-3");
    lifecycle.sink.post(tool(3));
    lifecycle.sink.post(tool(3));
    lifecycle.sink.post(tool(3));
    lifecycle.sink.post({ type: "run.settled", chatId: 3 });
    await ticks();
    expect(slow.recovery.recordFinished).not.toHaveBeenCalled(); // it waits for the checkpoints in flight
    await slow.release();
    await slow.release();
    await ticks();
    expect(slow.order).toEqual(["checkpoint 1", "checkpoint 3", "finished completed"]);
  });

  it("separate runs never wait on each other's checkpoints", async () => {
    const slow = slowRecovery();
    const lifecycle = createHostRunLifecycle({ recovery: slow.recovery, snapshot: () => ({ error: "", trace: [] }), log: vi.fn() });
    lifecycle.started(1, "run-1");
    lifecycle.started(2, "run-2");
    lifecycle.sink.post(tool(1));
    lifecycle.sink.post(tool(2));
    expect(slow.recovery.recordCheckpoint).toHaveBeenCalledTimes(2);
  });

  it("a checkpoint write that fails is logged, and the next step still writes", async () => {
    const log = vi.fn();
    let calls = 0;
    const recovery: Recovery = {
      recordStarted: async () => undefined,
      recordCheckpoint: async () => {
        calls += 1;
        if (calls === 1) throw new Error("store busy");
      },
      recordFinished: async () => undefined,
      recordHeld: async () => undefined,
    };
    const lifecycle = createHostRunLifecycle({ recovery, snapshot: () => ({ error: "", trace: [] }), log });
    lifecycle.started(5, "run-5");
    lifecycle.sink.post(tool(5));
    await ticks();
    lifecycle.sink.post(tool(5));
    await ticks();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("[run journal] checkpoint run-5 failed: store busy"));
    expect(calls).toBe(2);
  });
});
