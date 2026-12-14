/** CI-only warmed journal benchmark. All rows are synthetic. Output contains counts, byte lengths and timings. */
import { strict as assert } from "node:assert";
import fs from "node:fs";
import { mkdtemp, readdir, rm, stat, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import {
  EMPTY_LOCAL_FIRST_SNAPSHOT, newLocalRecord, partitionDeclarationOf, snapshotFrames, type ExecutionValue,
} from "@builderforce/local-first";
import { createDurableLocalFirstStore } from "../src/localFirst/durableLocalFirstStore";
import { writeFrameFile } from "../src/localFirst/localFirstAtomicFile";
import { PARTITIONS_DIR, V4_JOURNAL_FILE } from "../src/localFirst/localFirstPartitionNames";
import { activePartitions, VSIX_KNOWN_PARTITIONS, VSIX_PARTITIONS } from "../src/localFirst/localFirstPartitionRegistry";
import { withBacklogMigrated } from "../src/localFirst/localFirstV4Migration";
import { recordRunCheckpoint, recordRunStarted } from "../src/run/runRecovery";
import { resumeState } from "./perfTypingDuringRun";

const LARGE_FRAMES = 7_212;
const GROUPS = 60;
const MAX_LOOP_MS = 40;
const deviceId = "ci-device";
const runId = "ci-run";
const at = new Date().toISOString();

/** A closed multi-frame base avoids launching a historical-tail compaction during the warmed comparison. */
async function seed(directory: string, frames: number) {
  const body = "x".repeat(Math.floor(157_000_000 / LARGE_FRAMES) - 350);
  const records = Array.from({ length: frames }, (_, i) =>
    newLocalRecord({ id: String(i), entityType: "ticket", payload: { body }, occurredAt: at, deviceId }));
  const snapshot = withBacklogMigrated({
    ...EMPTY_LOCAL_FIRST_SNAPSHOT, records, partitionDeclarations: VSIX_PARTITIONS.map(partitionDeclarationOf),
  }, at, false);
  const built = await writeFrameFile(path.join(directory, V4_JOURNAL_FILE),
    snapshotFrames(snapshot, async () => undefined, { maxRows: 1, maxBytes: 32_768 }));
  assert.equal(built.frames, frames);
  if (frames === LARGE_FRAMES) assert.ok(built.bytes >= 154_000_000 && built.bytes <= 160_000_000);
  return built;
}

async function journalBytes(directory: string) {
  const main = await stat(path.join(directory, V4_JOURNAL_FILE));
  const partitionDir = path.join(directory, PARTITIONS_DIR);
  const names = (await readdir(partitionDir)).filter(name => name.endsWith(".journal"));
  const partitions = await Promise.all(names.map(name => stat(path.join(partitionDir, name))));
  return main.size + partitions.reduce((bytes, file) => bytes + file.size, 0);
}

/** Count the real file barriers during this isolated Node process's measurement. Directory syncs are counted separately. */
function countBarriers(directory: string) {
  const open = fs.promises.open;
  const counts = { main: 0, partitions: 0, directories: 0 };
  fs.promises.open = (async (...args: Parameters<typeof open>) => {
    const handle: FileHandle = await open(...args);
    const file = String(args[0]);
    const isMain = file === path.join(directory, V4_JOURNAL_FILE);
    const isPartition = path.dirname(file) === path.join(directory, PARTITIONS_DIR) && file.endsWith(".journal");
    const isDirectory = file === directory || file === path.join(directory, PARTITIONS_DIR);
    if (isMain || isPartition || isDirectory) {
      const sync = handle.sync.bind(handle);
      handle.sync = async () => {
        await sync();
        if (isMain) counts.main++;
        else if (isPartition) counts.partitions++;
        else counts.directories++;
      };
    }
    return handle;
  }) as typeof open;
  return { counts, restore: () => { fs.promises.open = open; } };
}

function distribution(samples: readonly number[]) {
  assert.ok(samples.length > 0);
  const ordered = [...samples].sort((a, b) => a - b);
  return {
    samples: samples.length, p50Ms: ordered[Math.ceil(samples.length * 0.5) - 1]!,
    p99Ms: ordered[Math.ceil(samples.length * 0.99) - 1]!, maxMs: ordered.at(-1)!,
  };
}

async function measure(frames: number) {
  const directory = await mkdtemp(path.join(tmpdir(), "bf-warmed-journal-"));
  try {
    const seedSize = await seed(directory, frames);
    const faults: unknown[] = [];
    const stages = { "commit.total": [] as number[], "commit.serialize": [] as number[], "commit.fsync": [] as number[] };
    let measuring = false;
    const store = createDurableLocalFirstStore(directory, {
      partitions: VSIX_KNOWN_PARTITIONS, activePartitions, onBackgroundError: error => faults.push(error),
      onStageTiming: ({ stage, ms }) => {
        if (measuring && Object.hasOwn(stages, stage)) stages[stage as keyof typeof stages].push(ms);
      },
    });
    await recordRunStarted(store, { deviceId }, { runId, chatId: "1" });
    const group = async (step: number) => {
      const state = resumeState(step);
      const write = (entityType: "message" | "usage", id: number) => store.transact(tx => tx.put(newLocalRecord({
        id: String(id), entityType, occurredAt: at, deviceId, payload: entityType === "message"
          ? { chatId: 1, message: { id, role: "user", content: "synthetic message" } }
          : { clientChatId: "1", clientEventId: String(id), at, runKey: 1, route: "gateway", model: "ci", promptTokens: 1, completionTokens: 1 },
      })));
      await Promise.all([
        recordRunCheckpoint(store, { deviceId }, { runId, step, safeToResume: false, state }),
        write("message", step * 2), write("message", step * 2 + 1), write("usage", step * 2), write("usage", step * 2 + 1),
      ]);
    };
    try {
      for (let i = 0; i < 10; i++) await group(i);
      const before = await journalBytes(directory);
      global.gc?.();
      const loop = monitorEventLoopDelay({ resolution: 1 });
      const durations: number[] = [];
      const barriers = countBarriers(directory);
      try {
        loop.enable();
        await delay(5);
        loop.reset();
        measuring = true;
        for (let step = 10; step < 10 + GROUPS; step++) {
          const started = performance.now();
          await group(step);
          durations.push(performance.now() - started);
        }
        await delay(3); // record the interval containing the final commit
      } finally {
        measuring = false;
        loop.disable();
        barriers.restore();
      }
      const result = {
        seedFrames: seedSize.frames, seedBytes: seedSize.bytes, mainAndPartitionBytesAdded: await journalBytes(directory) - before,
        transactions: GROUPS * 5, barriers: barriers.counts, durableBatch: distribution(durations),
        stages: Object.fromEntries(Object.entries(stages).map(([name, times]) => [name, distribution(times)])),
        checkpointStateBytes: Buffer.byteLength(JSON.stringify(resumeState(10))),
        loop: { samples: loop.count, p99Ms: loop.percentile(99) / 1e6, maxMs: loop.max / 1e6 },
      };
      console.log("Warmed journal measurement", JSON.stringify(result));
      assert.ok(result.loop.samples > 0);
      assert.ok(result.checkpointStateBytes >= 10_000 && result.checkpointStateBytes <= 12_500);
      assert.deepEqual(result.barriers, { main: GROUPS, partitions: GROUPS * 2, directories: 0 });
      const run = await store.read(tx => tx.get<ExecutionValue>("execution", runId));
      assert.equal(run?.payload.checkpoint?.step, 10 + GROUPS - 1);
      assert.equal(run?.version, 1 + 10 + GROUPS);
      assert.equal((await store.read(tx => tx.list("message"))).length, 2 * (10 + GROUPS));
      assert.equal((await store.read(tx => tx.list("usage"))).length, 2 * (10 + GROUPS));
      return result;
    } finally {
      await store.flush();
      assert.equal(faults.length, 0, "storage reported a background fault");
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function main() {
  const small = await measure(32);
  const large = await measure(LARGE_FRAMES);
  assert.equal(large.mainAndPartitionBytesAdded, small.mainAndPartitionBytesAdded, "identical deltas grew with store size");
  for (const sample of [small, large]) {
    assert.ok(sample.loop.maxMs <= MAX_LOOP_MS, `warmed ${sample.seedFrames}-frame store: max event-loop interval ${sample.loop.maxMs} ms > ${MAX_LOOP_MS} ms`);
  }
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
