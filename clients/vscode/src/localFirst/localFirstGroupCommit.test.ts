import { describe, expect, it, vi } from "vitest";
import { createGroupCommit, MAX_BATCH, type GroupCommitPorts } from "./localFirstGroupCommit";

/** Fake ports over a serial queue, counting every lock hold and every fsync. */
function harness(over: Partial<GroupCommitPorts> = {}) {
  let tail: Promise<unknown> = Promise.resolve();
  const counts = { holds: 0, barriers: 0, rollbacks: 0, applied: 0 };
  const order: string[] = [];
  const ports: GroupCommitPorts = {
    serialized: (job) => {
      const run = tail.then(job);
      tail = run.then(() => undefined, () => undefined);
      return run;
    },
    hold: async (body) => {
      counts.holds += 1;
      await body();
    },
    apply: async (run) => {
      counts.applied += 1;
      const result = await run();
      return { result, wrote: true };
    },
    barrier: async () => {
      counts.barriers += 1;
      order.push("fsync");
    },
    rollback: async () => {
      counts.rollbacks += 1;
    },
    report: vi.fn(),
    ...over,
  };
  return { commits: createGroupCommit(ports), counts, order, ports };
}

describe("group commit", () => {
  it("regression: transactions submitted together share ONE lock hold and ONE fsync, and none resolves before it", async () => {
    const { commits, counts, order } = harness();
    const results = await Promise.all(Array.from({ length: 10 }, (_, index) => commits.submit(async () => {
      order.push(`tx${index}`);
      return index;
    }).then((value) => {
      order.push(`resolved${value}`);
      return value;
    })));
    expect(results).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(counts.holds).toBe(1);
    expect(counts.barriers).toBe(1);
    expect(counts.barriers).toBeLessThan(counts.applied);
    // Every transaction ran (in submit order) before the fsync; every caller was told after it.
    expect(order.indexOf("fsync")).toBe(10);
    expect(order.slice(0, 10)).toEqual(Array.from({ length: 10 }, (_, index) => `tx${index}`));
    expect(order.slice(11).every((entry) => entry.startsWith("resolved"))).toBe(true);
  });

  it("a lone transaction is one batch of one: one hold, one fsync, no waiting for company", async () => {
    const { commits, counts } = harness();
    expect(await commits.submit(async () => "only")).toBe("only");
    expect(counts).toMatchObject({ holds: 1, barriers: 1 });
  });

  it("a transaction submitted while a batch runs joins the NEXT batch", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { commits, counts } = harness();
    const first = commits.submit(async () => { await gate; return "first"; });
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0)); // the first batch is running, blocked on the gate
    const second = commits.submit(async () => "second");
    const third = commits.submit(async () => "third");
    release();
    expect(await Promise.all([first, second, third])).toEqual(["first", "second", "third"]);
    expect(counts.holds).toBe(2);
    expect(counts.barriers).toBe(2);
  });

  it("a callback that throws rejects only its own transaction; the rest of the batch commits", async () => {
    const { commits, counts } = harness();
    const outcomes = await Promise.allSettled([
      commits.submit(async () => "a"),
      commits.submit(async () => { throw new Error("boom"); }),
      commits.submit(async () => "c"),
    ]);
    expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect((outcomes[1] as PromiseRejectedResult).reason).toEqual(new Error("boom"));
    expect(counts.barriers).toBe(1);
  });

  it("regression: a failed fsync rejects EVERY transaction of the batch and rolls its frames back", async () => {
    const { commits, counts } = harness({ barrier: async () => { throw new Error("EIO: fsync"); } });
    const outcomes = await Promise.allSettled([commits.submit(async () => 1), commits.submit(async () => 2)]);
    expect(outcomes.every((outcome) => outcome.status === "rejected")).toBe(true);
    expect(outcomes.map((outcome) => (outcome as PromiseRejectedResult).reason.message)).toEqual(["EIO: fsync", "EIO: fsync"]);
    expect(counts.rollbacks).toBe(1);
  });

  it("a lock that cannot be taken rejects the whole batch with its error", async () => {
    const { commits, counts } = harness({ hold: async () => { throw new Error("local_first_store_busy"); } });
    const outcomes = await Promise.allSettled([commits.submit(async () => 1), commits.submit(async () => 2)]);
    expect(outcomes.map((outcome) => (outcome as PromiseRejectedResult).reason.message)).toEqual(["local_first_store_busy", "local_first_store_busy"]);
    expect(counts.barriers).toBe(0);
  });

  it("a batch that wrote nothing (only reads under the lock) skips the fsync", async () => {
    const { commits, counts } = harness({ apply: async (run) => ({ result: await run(), wrote: false }) });
    expect(await commits.submit(async () => "read")).toBe("read");
    expect(counts.barriers).toBe(0);
  });

  it(`caps a batch at MAX_BATCH (${MAX_BATCH}) transactions, so the lock is never held for an unbounded burst`, async () => {
    const { commits, counts } = harness();
    await Promise.all(Array.from({ length: MAX_BATCH * 2 + 1 }, (_, index) => commits.submit(async () => index)));
    expect(counts.holds).toBe(3);
    expect(counts.barriers).toBe(3);
    expect(counts.applied).toBe(MAX_BATCH * 2 + 1);
  });
});
