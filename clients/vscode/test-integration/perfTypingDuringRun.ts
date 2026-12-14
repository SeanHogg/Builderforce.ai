/**
 * The "typing during a run" phase of the perf gate (`perfBaseline.scenario.ts`, budget `typingDuringRunP99Ms`).
 *
 * 2026-12-13: while an agent run executed, typing in the composer lagged because every local-first commit blocked the
 * host for hundreds of ms (`slow commit: 1888 ms, 11305 byte frame`, a 15 s host stall). A run commits a ~11 KB
 * checkpoint (its execution row with its resume state) every few seconds, next to its message and usage rows.
 *
 * This phase types the composer's 200 lines while ~60 such checkpoints commit through the REAL durable store
 * (`createDurableLocalFirstStore` over a temp directory, the production partitions, a store already holding thousands of
 * rows) with `recordRunCheckpoint`, the run journal's own write. The checkpoints are NOT awaited between lines: they land
 * while the person types, as they do during a run. The event-loop p99 of the phase is what the budget judges.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';
import { newLocalRecord } from '@builderforce/local-first';
import { createDurableLocalFirstStore } from '../src/localFirst/durableLocalFirstStore';
import { activePartitions, VSIX_KNOWN_PARTITIONS } from '../src/localFirst/localFirstPartitionRegistry';
import { recordRunCheckpoint, recordRunStarted } from '../src/run/runRecovery';

/** Composer lines typed per repetition. */
export const TYPED_LINES_DURING_RUN = 200;
/** Checkpoint commits interleaved with them. */
export const CHECKPOINTS_DURING_RUN = 60;
/** Rows the store already holds, so a commit whose cost grew with the store would show. */
const SEEDED_ROWS = 6_000;
const SEED_BATCH = 500;
const DEVICE_ID = 'perf-typing-device';

/** A run's resume state of about 11 KB: the ask, the plan, the files changed and the last steps (`resumeStateOf`). */
function resumeState(step: number): unknown {
  return {
    ask: `Refactor the billing module and keep every test green (perf scenario step ${step}). `.repeat(20),
    plan: Array.from({ length: 12 }, (_, index) => `${index + 1}. Update the ${index}th service and its contract tests`),
    filesChanged: Array.from({ length: 40 }, (_, index) => `src/services/billing/module-${index}/handler.ts`),
    lastSteps: Array.from({ length: 30 }, (_, index) => ({ tool: 'read_file', path: `src/services/billing/module-${index}.ts`, ok: true, step: step - index })),
  };
}

export interface TypingDuringRunPorts {
  /** Type one composer line (the scenario's `runComposerCommand`). */
  typeLine(index: number): Promise<void>;
  /** The pause between two lines. */
  gap(): Promise<void>;
  /** The measured window opens: the seeded store is ready, the first line is about to be typed. */
  startMeasuring(): void;
  /** The measured window closes: every line typed and every checkpoint landed (before the cleanup). */
  stopMeasuring(): void;
}

/** A store like the person's: the production partitions, thousands of rows already in it. */
async function seededStore(directory: string): Promise<ReturnType<typeof createDurableLocalFirstStore>> {
  const store = createDurableLocalFirstStore(directory, {
    partitions: VSIX_KNOWN_PARTITIONS,
    activePartitions: (declared) => activePartitions(declared),
    onBackgroundError: (error) => console.error('perf typing-during-run store:', error),
  });
  for (let start = 0; start < SEEDED_ROWS; start += SEED_BATCH) {
    await store.transact(async (tx) => {
      for (let index = start; index < Math.min(start + SEED_BATCH, SEEDED_ROWS); index++) {
        await tx.put(newLocalRecord({ id: `seed-${index}`, entityType: 'ticket', payload: { title: `Seeded ticket ${index}`, body: 'x'.repeat(400) }, deviceId: DEVICE_ID }));
      }
    });
  }
  await store.flush();
  return store;
}

/**
 * One repetition: `TYPED_LINES_DURING_RUN` lines with `CHECKPOINTS_DURING_RUN` checkpoint commits spread through them.
 * Resolves once every checkpoint landed; a checkpoint that failed fails the phase (missing evidence never passes).
 */
export async function typeDuringRun(ports: TypingDuringRunPorts, repetition: number): Promise<void> {
  const directory = await mkdtemp(nodePath.join(tmpdir(), 'bf-perf-typing-run-'));
  try {
    const store = await seededStore(directory);
    const deps = { deviceId: DEVICE_ID };
    const runId = `perf-run-${repetition}`;
    await recordRunStarted(store, deps, { runId, chatId: '1' });
    const landing: Promise<void>[] = [];
    const every = TYPED_LINES_DURING_RUN / CHECKPOINTS_DURING_RUN;
    let step = 0;
    ports.startMeasuring();
    for (let line = 0; line < TYPED_LINES_DURING_RUN; line++) {
      if (step < CHECKPOINTS_DURING_RUN && line >= Math.round(step * every)) {
        step += 1;
        landing.push(recordRunCheckpoint(store, deps, { runId, step, safeToResume: false, state: resumeState(step) }));
      }
      await ports.typeLine(line);
      await ports.gap();
    }
    await Promise.all(landing);
    ports.stopMeasuring();
    await store.flush();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
