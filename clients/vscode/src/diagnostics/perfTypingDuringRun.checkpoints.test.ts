import { expect, it, vi } from "vitest";
import { CHECKPOINTS_DURING_RUN, TYPED_LINES_DURING_RUN, resumeState, typeWithCheckpoints } from "../../test-integration/perfTypingDuringRun";

it("regression: the real typing workload interleaves 60 checkpoints of about 11 KB with 200 input lines", async () => {
  const typeLine = vi.fn(async () => undefined);
  const checkpoint = vi.fn(async (step: number) => {
    const bytes = Buffer.byteLength(JSON.stringify(resumeState(step)));
    expect(bytes).toBeGreaterThan(10_000);
    expect(bytes).toBeLessThan(12_500);
  });
  await typeWithCheckpoints({ typeLine, gap: async () => undefined, startMeasuring: vi.fn(), stopMeasuring: vi.fn() }, checkpoint);
  expect(typeLine).toHaveBeenCalledTimes(TYPED_LINES_DURING_RUN);
  expect(checkpoint).toHaveBeenCalledTimes(CHECKPOINTS_DURING_RUN);
});

it("regression: failed input waits for its in-flight write and reports both errors without a measurement", async () => {
  let rejectWrite!: (reason: Error) => void;
  const writing = new Promise<void>((_, reject) => { rejectWrite = reject; });
  const stopMeasuring = vi.fn();
  const run = typeWithCheckpoints({
    typeLine: async () => { throw new Error("typing failed"); }, gap: async () => undefined,
    startMeasuring: vi.fn(), stopMeasuring,
  }, () => writing);
  const failure = expect(run).rejects.toThrow(/typing failed.*checkpoint failed/);
  await Promise.resolve();
  rejectWrite(new Error("checkpoint failed"));
  await failure;
  expect(stopMeasuring).not.toHaveBeenCalled();
});
