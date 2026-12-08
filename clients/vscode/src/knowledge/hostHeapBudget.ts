/**
 * THE host heap gate (AE-G077): heavy work asks {@link admitHeavy} before it starts, and nothing else decides whether the
 * extension host has the memory for it. The observed failure point of the host is about 2.3 GB of heap (a V8 out-of-memory exit,
 * not the nominal 4.4 GB limit), so the budget defaults to 1.6 GB (`builderforce.knowledge.hostHeapBudgetMB`, applied through
 * {@link setHostHeapBudget} at activation). Over it, a review fails with `host_memory_low` through the failure path every review
 * failure takes, a background pass is deferred and asks again, and the host-built pack load says why it did not run. Callers never
 * compute a threshold: they get the answer and the numbers to word.
 *
 * What is measured is robust against garbage, not just against live data: V8's `used_heap_size` counts garbage not yet collected,
 * so a host that is merely between collections would be refused. The figure is therefore the smaller of the heap in use now and
 * the heap in use right after the LAST MAJOR GC ({@link observeMajorGc}, at most {@link POST_GC_FRESH_MS} old), and an async
 * caller ({@link admitHeavyResampled}) re-reads once after {@link RESAMPLE_MS} before it refuses. The sync {@link admitHeavy}
 * (the background indexer's per-slice check) is its own resample: it asks again at its next slice or tick.
 *
 * Pure apart from `node:v8` and `node:perf_hooks` (both injectable); no `vscode` here.
 */

import { getHeapStatistics } from "node:v8";
import { constants, PerformanceObserver } from "node:perf_hooks";
import { journal } from "./knowledgeJournal";

/** The default budget: 1.6 GB of used heap. */
export const HOST_HEAP_BUDGET_BYTES = Math.round(1.6 * 1024 * 1024 * 1024);

/** A refusal is journaled at most once per operation in this window (a background poll asks every few hundred ms). */
export const REFUSAL_LOG_WINDOW_MS = 60_000;

/** How long an async caller waits before it re-reads the heap and only then refuses. */
export const RESAMPLE_MS = 250;

/** A post-major-GC reading older than this is not trusted (the live heap may have grown a lot since). */
export const POST_GC_FRESH_MS = 120_000;

export type Admission =
  | { admitted: true }
  | { admitted: false; code: "host_memory_low"; usedBytes: number; budgetBytes: number };

export interface AdmitDeps {
  readHeap?: () => number;
  budgetBytes?: number;
  now?: () => number;
  /** The heap in use right after the last major GC and when it was read; absent ⇒ none known. */
  postGc?: () => { bytes: number; at: number } | undefined;
  /** The wait before the re-read of {@link admitHeavyResampled} (tests). */
  wait?: (ms: number) => Promise<void>;
}

/** What a refusal listener is told (once per op per {@link REFUSAL_LOG_WINDOW_MS}, same moment the refusal is journaled). */
export interface HeapRefusal { op: string; usedBytes: number; budgetBytes: number; at: number }
export type HeapRefusalListener = (refusal: HeapRefusal) => void;

const refusalListeners = new Set<HeapRefusalListener>();

/** Subscribes to journaled refusals (evidence capture); returns the unsubscribe. A throwing listener never changes admission. */
export function onHeapRefusal(listener: HeapRefusalListener): () => void {
  refusalListeners.add(listener);
  return () => { refusalListeners.delete(listener); };
}

function notifyRefusal(refusal: HeapRefusal): void {
  for (const listener of [...refusalListeners]) {
    try {
      listener(refusal);
    } catch (error) {
      journal("heap-admission-listener-error", { op: refusal.op, message: error instanceof Error ? error.message : String(error) });
    }
  }
}

let budgetBytes = HOST_HEAP_BUDGET_BYTES;
let heapReader: () => number = () => getHeapStatistics().used_heap_size;
let afterGc: { bytes: number; at: number } | undefined;
const lastLogged = new Map<string, number>();

/** Replaces the budget (the setting, tests); undefined (or a non-positive value) restores the default. */
export function setHostHeapBudget(bytes: number | undefined): void {
  budgetBytes = bytes !== undefined && bytes > 0 ? bytes : HOST_HEAP_BUDGET_BYTES;
}

/** The budget in force now (bytes). */
export const hostHeapBudget = (): number => budgetBytes;

/** Replaces the heap reader (tests); undefined restores `v8`'s. */
export function useHostHeapReader(read: (() => number) | undefined): void {
  heapReader = read ?? ((): number => getHeapStatistics().used_heap_size);
}

/** Forgets the journaled refusals and the post-GC reading (tests). */
export function resetHostHeapBudget(): void {
  budgetBytes = HOST_HEAP_BUDGET_BYTES;
  heapReader = (): number => getHeapStatistics().used_heap_size;
  afterGc = undefined;
  lastLogged.clear();
  refusalListeners.clear();
}

/** Records the heap in use now as "right after a major GC" (called when the GC observer reports one). */
export function noteMajorGc(bytes: number, at: number): void {
  afterGc = { bytes, at };
}

/** The GC entry kinds `PerformanceObserver` reports: major collections are the ones that free the old space. */
const isMajorGc = (entry: PerformanceEntry): boolean => {
  const gc = entry as { kind?: number; detail?: { kind?: number } };
  return (gc.detail?.kind ?? gc.kind) === constants.NODE_PERFORMANCE_GC_MAJOR;
};

/**
 * Starts reading the heap after each major GC; returns the stop function. A runtime without GC entries (or an observer that
 * throws) arms nothing and says so through `onError`: the gate then judges by the heap in use now.
 */
export function observeMajorGc(onError: (error: unknown) => void, now: () => number = Date.now): () => void {
  try {
    const observer = new PerformanceObserver((list) => {
      if (list.getEntries().some(isMajorGc)) noteMajorGc(getHeapStatistics().used_heap_size, now());
    });
    observer.observe({ entryTypes: ["gc"] });
    return () => observer.disconnect();
  } catch (error) {
    onError(error);
    return () => undefined;
  }
}

/** The figure the gate judges: the heap in use now, or the post-major-GC reading when that is smaller and fresh. */
export function heapFigure(deps: AdmitDeps = {}): number {
  const used = (deps.readHeap ?? heapReader)();
  const post = (deps.postGc ?? ((): typeof afterGc => afterGc))();
  const now = (deps.now ?? Date.now)();
  return post && now - post.at <= POST_GC_FRESH_MS ? Math.min(used, post.bytes) : used;
}

/** Whether the host has the heap for heavy operation `op` now. A refusal is journaled (once per window per `op`). */
export function admitHeavy(op: string, deps: AdmitDeps = {}): Admission {
  const usedBytes = heapFigure(deps);
  const budget = deps.budgetBytes ?? budgetBytes;
  if (usedBytes <= budget) return { admitted: true };
  const now = (deps.now ?? Date.now)();
  const last = lastLogged.get(op);
  if (last === undefined || now - last >= REFUSAL_LOG_WINDOW_MS) {
    lastLogged.set(op, now);
    journal("heap-admission", { op, admitted: false, code: "host_memory_low", usedBytes, budgetBytes: budget });
    notifyRefusal({ op, usedBytes, budgetBytes: budget, at: now });
  }
  return { admitted: false, code: "host_memory_low", usedBytes, budgetBytes: budget };
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * {@link admitHeavy} for an async caller: a reading over the budget is read again after {@link RESAMPLE_MS} (a collection or a
 * finishing operation may have freed the heap), and only the second reading refuses (and is journaled).
 */
export async function admitHeavyResampled(op: string, deps: AdmitDeps = {}): Promise<Admission> {
  if (heapFigure(deps) <= (deps.budgetBytes ?? budgetBytes)) return { admitted: true };
  await (deps.wait ?? sleep)(RESAMPLE_MS);
  return admitHeavy(op, deps);
}
