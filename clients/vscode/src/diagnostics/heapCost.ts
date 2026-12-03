/**
 * THE host cost meter (AE-G077): every heavy operation of the extension host is wrapped in {@link withHeapCost}, which reads the
 * heap before and after and samples the event loop's lag while it runs, then keeps the record (always) and writes ONE line, `op heapUsed=… delta=… lagMax=…`
 * (only when it cost a heap delta of 64 MB, a stall of 200 ms or 2 s of wall time: {@link worthLogging}), to
 * the persisted rolling `knowledge.log` (through the sink {@link useHeapCostSink} installs at activation) and to the diagnostic
 * journal (`knowledgeJournal.ts`). The session keeps the {@link HEAP_COST_KEPT} largest deltas ({@link largestHeapCosts}), which
 * Copy diagnostics prints, so the next memory regression names its operation without anyone pasting a log.
 *
 * The lag sampler is the review's one (`reviewHostLag.ts`); nothing else in the extension measures heap or loop stalls. A delta is
 * the heap's change across the call, so overlapping operations share each other's allocations: read it as "at least this much
 * grew while it ran". Pure apart from `node:v8` and `perf_hooks`, both behind injectable parameters; no `vscode` here.
 */

import { getHeapStatistics } from "node:v8";
import { journal } from "../knowledge/knowledgeJournal";
import { messageOf } from "../shared/messageOf";
import type { KnowledgeHostLag } from "../knowledge/knowledgeProtocol";
import { startHostLag, type LagSampler } from "../knowledge/review/reviewHostLag";

/** The largest deltas a session keeps. */
export const HEAP_COST_KEPT = 5;

/** What one finished operation cost. */
export interface HeapCost {
  op: string;
  /** Heap in use when it ended (bytes). */
  heapUsed: number;
  /** Heap in use at its end minus at its start (bytes; negative when it released more than it took). */
  delta: number;
  /** The longest main-thread stall sampled while it ran (ms). */
  lagMax: number;
  /** The full lag sample (the load trace and the run records carry it). */
  lag?: KnowledgeHostLag;
  /** Wall time (ms). */
  ms: number;
}

export interface HeapCostDeps {
  /** Heap in use now, in bytes (default: `v8.getHeapStatistics().used_heap_size`). */
  readHeap?: () => number;
  now?: () => number;
  lagSampler?: LagSampler;
  /** Where the finished cost goes (default: the journal and the installed log sink). */
  record?: (cost: HeapCost) => void;
  /** Told when `record` threw (default: a `heap-error` journal entry). */
  onError?: (error: unknown, cost: HeapCost) => void;
}

const reportCostError = (error: unknown, cost: HeapCost): void => {
  journal("heap-error", { op: cost.op, error: messageOf(error) });
};

const mb = (bytes: number): string => `${(bytes / 1048576).toFixed(1)}MB`;
const signedMb = (bytes: number): string => `${bytes < 0 ? "-" : "+"}${mb(Math.abs(bytes))}`;

/** `op heapUsed=812.3MB delta=+45.1MB lagMax=120ms`: one line, keys in a fixed order. */
export function heapCostLine(c: HeapCost): string {
  return `${c.op} heapUsed=${mb(c.heapUsed)} delta=${signedMb(c.delta)} lagMax=${c.lagMax}ms`;
}

let logSink: ((line: string) => void) | undefined;

/** Where each line is also written (the persisted rolling log); set once at activation. */
export function useHeapCostSink(next: ((line: string) => void) | undefined): void {
  logSink = next;
}

const kept: HeapCost[] = [];

/** The session's largest deltas, biggest first (at most {@link HEAP_COST_KEPT}). */
export function largestHeapCosts(): readonly HeapCost[] {
  return kept.map((c) => ({ ...c }));
}

/** Forgets the session's record (tests). */
export function resetHeapCosts(): void {
  kept.length = 0;
}

function keep(cost: HeapCost): void {
  kept.push(cost);
  kept.sort((a, b) => b.delta - a.delta);
  if (kept.length > HEAP_COST_KEPT) kept.length = HEAP_COST_KEPT;
}

/** A cost is written to the log and journal only from here up; every cost is still kept for the session's largest ({@link largestHeapCosts}). */
export const LOG_DELTA_BYTES = 64 * 1048576;
export const LOG_LAG_MS = 200;
export const LOG_WALL_MS = 2000;

/** Whether a finished cost is worth a line: a heap delta of 64 MB or more, a stall of 200 ms or more, or 2 s of wall time. */
export const worthLogging = (c: HeapCost): boolean => c.delta >= LOG_DELTA_BYTES || c.lagMax >= LOG_LAG_MS || c.ms >= LOG_WALL_MS;

/** The default destination: the journal (bounded ring, mirrored to the output channel) and the rolling log, above the thresholds only. */
function recordToDefaults(cost: HeapCost): void {
  if (!worthLogging(cost)) return;
  journal("heap", { op: cost.op, heapUsed: cost.heapUsed, delta: cost.delta, lagMax: cost.lagMax, ms: cost.ms });
  logSink?.(heapCostLine(cost));
}

/** A cost being measured: read the lag so far while it runs, close it once. */
export interface HeapCostHandle {
  /** The stall so far; undefined when nothing was sampled. */
  lag(): KnowledgeHostLag | undefined;
  /** Closes the measurement, records it and returns it; a second call returns the first answer. */
  finish(): HeapCost;
}

/** Starts measuring `op`. Use {@link withHeapCost} unless the operation's end is not a function return (a phase, a trace call). */
export function startHeapCost(op: string, deps: HeapCostDeps = {}): HeapCostHandle {
  const readHeap = deps.readHeap ?? ((): number => getHeapStatistics().used_heap_size);
  const now = deps.now ?? Date.now;
  const record = deps.record ?? recordToDefaults;
  const startedAt = now();
  const before = readHeap();
  const monitor = startHostLag(deps.lagSampler);
  let done: HeapCost | undefined;
  return {
    lag: () => monitor.read(),
    finish() {
      if (done) return done;
      const lag = monitor.read();
      monitor.stop();
      const heapUsed = readHeap();
      done = { op, heapUsed, delta: heapUsed - before, lagMax: lag?.maxMs ?? 0, ...(lag ? { lag } : {}), ms: Math.max(0, now() - startedAt) };
      keep(done);
      // A cost that cannot be written never fails the operation, but the failure is reported (the journal, never a throw).
      try { record(done); } catch (error) { (deps.onError ?? reportCostError)(error, done); }
      return done;
    },
  };
}

/** Runs `fn`, measuring what it cost; rethrows what `fn` throws (its cost is still recorded). */
export async function withHeapCost<T>(op: string, fn: () => Promise<T> | T, deps: HeapCostDeps = {}): Promise<T> {
  const handle = startHeapCost(op, deps);
  try {
    return await fn();
  } finally {
    handle.finish();
  }
}
