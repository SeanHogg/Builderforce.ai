import { describe, expect, it, vi } from "vitest";
import { EMPTY_LOCAL_FIRST_SNAPSHOT } from "@builderforce/local-first";
import { createCompactionScheduler, type CompactionSchedulerPorts } from "./localFirstCompactionScheduler";
import type { PartitionCompactor } from "./localFirstPartitionCompaction";

/** A scheduler whose partition half records what each `due` was asked to judge. */
function harness() {
  const asked: Array<string[] | "all"> = [];
  const partitions: PartitionCompactor = {
    due: vi.fn((among?: Iterable<string>) => {
      asked.push(among ? [...among].sort() : "all");
      return [];
    }),
    compact: vi.fn(async () => false),
  };
  const ports: CompactionSchedulerPorts = {
    io: { tail: () => ({ frames: 0, bytes: 0 }) } as unknown as CompactionSchedulerPorts["io"],
    view: () => EMPTY_LOCAL_FIRST_SNAPSHOT,
    exclusive: (async (work: () => Promise<unknown>) => work()) as CompactionSchedulerPorts["exclusive"],
    serialized: async (work) => work(),
    backoff: { allowed: () => true, succeeded: vi.fn(), failed: vi.fn() } as unknown as CompactionSchedulerPorts["backoff"],
    onBackgroundError: vi.fn(),
    partitions,
  };
  return { scheduler: createCompactionScheduler(ports), asked };
}

const pointer = { file: "f", length: 1, generation: "g", commitSeq: 1, base: 0, tailFrames: 1 };

describe("regression: the per-commit compaction check costs the commit's partitions, not every partition of the store", () => {
  it("judges every partition once (what the open adopted), then only the partitions each commit moved", () => {
    const { scheduler, asked } = harness();
    scheduler.schedule();
    scheduler.noteCommit({ partitionPointers: { "message\u00001": pointer } });
    scheduler.schedule();
    scheduler.noteCommit({ records: [] });
    scheduler.schedule();
    scheduler.noteCommit({ partitionPointers: { "message\u00002": pointer, "usage\u0000c2": pointer } });
    scheduler.schedule();
    expect(asked).toEqual(["all", ["message\u00001"], [], ["message\u00002", "usage\u0000c2"]]);
  });
});
