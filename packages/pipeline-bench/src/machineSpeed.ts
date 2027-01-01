/**
 * How fast the machine that ran the bench is, against the machine the budgets were measured on. CI runners differ by almost a
 * factor of two, and the replay stage times move with them, so an unscaled ms budget gates the runner instead of the code.
 *
 * One fixed CPU workload ({@link machineWorkload}) does what a host's setup does: parse and stringify JSON, scan text, fill Maps,
 * sort, hash. Its time against `baseline.json` `machineReferenceMs` is the speed factor the ms budgets are multiplied by
 * (`baseline.ts`). It runs none of the bench's subject code, so slower product code cannot raise the factor and excuse itself.
 *
 * Where it is sampled (`cli.ts`): before the first suite and after each one. The suites run one at a time and the CLI only waits
 * for them, so a sample between two suites sees the machine as the suites do: one busy process, plus whatever else the runner's
 * host is doing at that moment. Sampling during a suite would compete with the run being measured and slow both. The median of the
 * samples is used, so a pause that hits one of them does not move the factor. `percentile` is nearest-rank, so an even count (2 or 8
 * samples) takes the lower of the two middle ones: at worst the factor is slightly low and the gate slightly stricter.
 *
 * Pure: the clock is a parameter.
 */

import { createHash } from "node:crypto";
import { percentile } from "./stats.js";

/** What the CLI needs from the real machine. */
export interface MachinePort {
  /** A monotonic clock, in ms. */
  now: () => number;
  /** The CPU's model name (`os.cpus()[0].model`). */
  cpuModel: () => string;
}

/** The machine as the report carries it. */
export interface MachineSpeed {
  cpuModel: string;
  /** The median of {@link samplesMs}. */
  medianMs: number;
  /** One per sampling point, in order: each the median of that point's timed passes. */
  samplesMs: number[];
  /** `baseline.json` `machineReferenceMs`; absent when the baseline has none (not calibrated). */
  referenceMs?: number;
  /** {@link medianMs} ÷ {@link referenceMs}, before the floor and the cap; absent when not calibrated. */
  ratio?: number;
  /** What the ms budgets are multiplied by: the ratio, at least 1 and at most {@link MAX_MACHINE_FACTOR}; 1 when not calibrated. */
  factor: number;
}

/** The most a slow machine may stretch a budget. Past it the machine no longer explains the time, and a real slowdown must fail. */
export const MAX_MACHINE_FACTOR = 1.5;

/** Untimed passes before the first sample, so the workload is compiled by the time it is timed. */
export const WARMUP_PASSES = 10;
/** Untimed passes before each later sample: a suite ran in between and left the CPU caches cold. */
export const REWARM_PASSES = 1;
/** Timed passes per sample; the sample is their median. */
export const TIMED_PASSES = 5;

/** Rows of the fixed document: sets a pass to some 10-20 ms on a CI runner. Changing it, or the workload, voids the pinned reference. */
const DOCUMENT_ROWS = 1_600;
const STAGES = ["surface", "route", "start", "compose", "opening", "kernel", "dispatch", "finish"] as const;

interface DocumentRow { id: string; stage: string; ms: number; text: string; tags: string[] }

const fixedDocument = (): string => JSON.stringify(Array.from({ length: DOCUMENT_ROWS }, (_, i): DocumentRow => ({
  id: `step-${(i * 7_919) % DOCUMENT_ROWS}`,
  stage: STAGES[i % STAGES.length]!,
  ms: (i * 31) % 997,
  text: `read src/module${i % 97}/file${i}.ts:${(i * 13) % 1_000} "const value${i} = load(${i % 53});"`,
  tags: [`lane-${i % 5}`, `turn-${i % 11}`],
})));

/** The workload over its fixed document. Each call is one pass: the same work and the same digest every time. */
export function machineWorkload(): () => string {
  const document = fixedDocument();
  return () => {
    const rows = JSON.parse(document) as DocumentRow[];
    const byModule = new Map<string, number>();
    for (const match of document.matchAll(/src\/(module\d+)\/file\d+\.ts:(\d+)/g)) {
      byModule.set(match[1]!, (byModule.get(match[1]!) ?? 0) + Number(match[2]));
    }
    const byTag = new Map<string, string[]>();
    for (const row of rows) for (const tag of row.tags) {
      const ids = byTag.get(tag);
      if (ids) ids.push(row.id);
      else byTag.set(tag, [row.id]);
    }
    rows.sort((a, b) => a.ms - b.ms || (a.id < b.id ? -1 : 1));
    return createHash("sha256").update(JSON.stringify([rows, [...byModule], [...byTag]])).digest("hex");
  };
}

/** A sampler over one workload: each call takes one sample, in ms. The first call warms the workload up in full. */
export function machineSampler(now: MachinePort["now"], pass: () => unknown = machineWorkload()): () => number {
  let warmup = WARMUP_PASSES;
  return () => {
    for (let i = 0; i < warmup; i++) pass();
    warmup = REWARM_PASSES;
    const times = Array.from({ length: TIMED_PASSES }, () => {
      const started = now();
      pass();
      return now() - started;
    });
    return percentile(times, 50);
  };
}

/** `baseline.json` `machineReferenceMs` checked: absent is not calibrated; anything but a positive number is an error. */
export function machineReference(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) throw new Error(`baseline.json machineReferenceMs must be a positive number of ms (got ${String(value)})`);
  return value;
}

/** The speed factor of a run from its samples and the pinned reference ({@link machineReference}). */
export function machineSpeed(samplesMs: readonly number[], cpuModel: string, referenceMs?: number): MachineSpeed {
  const measured = { cpuModel, medianMs: percentile(samplesMs, 50), samplesMs: [...samplesMs] };
  const reference = machineReference(referenceMs);
  if (reference === undefined) return { ...measured, factor: 1 };
  const ratio = measured.medianMs / reference;
  return { ...measured, referenceMs: reference, ratio, factor: Math.min(MAX_MACHINE_FACTOR, Math.max(1, ratio)) };
}

/**
 * What a measured ms is divided by to read as on the reference machine: the unclamped ratio, so a fast machine's times are
 * raised as a slow one's are lowered. 1 when there is no usable ratio.
 */
export function normalisingRatio(machine: MachineSpeed | undefined): number {
  const ratio = machine?.ratio;
  return ratio !== undefined && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/** The machine is slower than the budgets may be stretched for. */
export const pastMachineCap = (machine: MachineSpeed | undefined): boolean => (machine?.ratio ?? 1) > MAX_MACHINE_FACTOR;
