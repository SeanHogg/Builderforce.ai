import { describe, expect, it, vi } from "vitest";
import { createGroupCommit, type GroupCommitPorts } from "./localFirstGroupCommit";

/** Serial-queue ports whose `hold` runs the batch body, then fails in its own follow-up work (or does not). */
function harness(over: Partial<GroupCommitPorts> = {}) {
  let tail: Promise<unknown> = Promise.resolve();
  const counts = { barriers: 0, rollbacks: 0 };
  const report = vi.fn();
  const ports: GroupCommitPorts = {
    serialized: (job) => {
      const run = tail.then(job);
      tail = run.then(() => undefined, () => undefined);
      return run;
    },
    hold: async (body) => { await body(); },
    apply: async (run) => ({ result: await run(), wrote: true }),
    barrier: async () => { counts.barriers += 1; },
    rollback: async () => { counts.rollbacks += 1; },
    report,
    ...over,
  };
  return { commits: createGroupCommit(ports), counts, report };
}

describe("group commit after its commit point", () => {
  it("regression: a hold that fails AFTER the fsync (lock release, slow-commit callback) resolves every durable transaction and reports the failure", async () => {
    const released = new Error("EPERM: lock release");
    const { commits, counts, report } = harness({
      hold: async (body) => {
        await body();
        throw released; // the follow-up work after the batch body, the fsync already returned
      },
    });
    const outcomes = await Promise.allSettled([commits.submit(async () => "a"), commits.submit(async () => "b")]);
    expect(outcomes).toEqual([{ status: "fulfilled", value: "a" }, { status: "fulfilled", value: "b" }]);
    expect(counts).toEqual({ barriers: 1, rollbacks: 0 });
    expect(report).toHaveBeenCalledWith(released);
  });

  it("regression: a batch that wrote nothing is past its commit point too: a later hold failure is reported, not thrown at the callers", async () => {
    const late = new Error("late");
    const { commits, counts, report } = harness({
      apply: async (run) => ({ result: await run(), wrote: false }),
      hold: async (body) => { await body(); throw late; },
    });
    expect(await commits.submit(async () => "read")).toBe("read");
    expect(counts.barriers).toBe(0);
    expect(report).toHaveBeenCalledWith(late);
  });

  it("regression: a transaction that threw keeps its own rejection when the hold fails after the commit point", async () => {
    const { commits, report } = harness({ hold: async (body) => { await body(); throw new Error("late"); } });
    const outcomes = await Promise.allSettled([
      commits.submit(async () => "kept"),
      commits.submit(async () => { throw new Error("boom"); }),
    ]);
    expect(outcomes[0]).toEqual({ status: "fulfilled", value: "kept" });
    expect((outcomes[1] as PromiseRejectedResult).reason).toEqual(new Error("boom"));
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("regression: a failure BEFORE the commit point still rejects the whole batch and is not reported as background", async () => {
    const { commits, counts, report } = harness({ barrier: async () => { throw new Error("EIO: fsync"); } });
    const outcomes = await Promise.allSettled([commits.submit(async () => 1), commits.submit(async () => 2)]);
    expect(outcomes.map((outcome) => outcome.status)).toEqual(["rejected", "rejected"]);
    expect(counts.rollbacks).toBe(1);
    expect(report).not.toHaveBeenCalled();
  });
});
