import { expect, it, vi } from "vitest";
import { createCompactionScheduler, type CompactionSchedulerPorts } from "./localFirstCompactionScheduler";

it("regression: a failed partition fold retries after backoff even on an unrelated commit", async () => {
  const jobs: Array<() => Promise<void>> = [];
  let due = true;
  let cooling = false;
  const compact = vi.fn(async () => { due = false; return true; })
    .mockRejectedValueOnce(new Error("fold failed"));
  const report = vi.fn();
  const scheduler = createCompactionScheduler({
    io: { tail: () => ({ frames: 0, bytes: 0 }) } as CompactionSchedulerPorts["io"],
    view: vi.fn(), exclusive: vi.fn(),
    serialized: (job) => new Promise<void>((resolve, reject) => {
      jobs.push(() => job().then(resolve, reject));
    }),
    backoff: { allowed: () => !cooling, failed: () => { cooling = true; }, succeeded: () => undefined },
    onBackgroundError: report,
    partitions: { due: (among) => due && (!among || [...among].includes("p")) ? ["p"] : [], compact },
  });
  scheduler.schedule();
  await jobs.shift()!();
  expect(report).toHaveBeenCalled();
  cooling = false;
  scheduler.schedule();
  expect(jobs).toHaveLength(1);
  await jobs.shift()!();
  expect(compact).toHaveBeenCalledTimes(2);
});
