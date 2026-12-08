/**
 * The evidence capture for a heap-gate refusal (AE-G077): when the gate refuses heavy work, ONE heap snapshot is written for the
 * session so the next report says what holds the heap. The policy is a listener for `onHeapRefusal`; everything it touches
 * (free memory, scheduler, the writer, the log) is injected, so it is tested without v8 or the editor. The writer is the
 * existing `writeSnapshot` of heapSnapshots.ts: this module owns only the policy.
 *
 * The write is synchronous (`v8.writeHeapSnapshot`) and blocks the host for the duration of the serialisation. That is accepted:
 * it happens at most once per session and the setting `builderforce.diagnostics.snapshotOnHeapRefusal` turns it off. Because
 * serialising needs memory too, the capture is skipped (and says so) when the machine lacks free memory or V8 lacks headroom
 * below its own heap limit; a skip does not use up the session's one snapshot.
 *
 * No `vscode` here.
 */

import { freemem } from "node:os";
import { getHeapStatistics } from "node:v8";
import type { HeapRefusal } from "../knowledge/hostHeapBudget";
import { messageOf } from "../shared/messageOf";

const MB = 1048576;

/** Serialising adds to the heap; below this much room under V8's heap limit the snapshot could push the host over it. */
export const SNAPSHOT_MIN_HEADROOM_BYTES = 512 * MB;

/** Serialising a heap needs about this many times the heap in use as free system memory. */
export const SNAPSHOT_FREE_MEMORY_FACTOR = 2;

export interface RefusalSnapshotDeps {
  /** Writes one snapshot; resolves to its path (`writeSnapshot(heapFolder(storageDir), …)`). */
  write: (onPruneError: (error: unknown) => void) => Promise<string>;
  /** Appends one line to the diagnostics log. */
  log: (line: string) => void;
  /** Free system memory in bytes. Default `os.freemem`. */
  freeMemory?: () => number;
  /** Bytes between the heap in use and V8's heap limit. Default `heap_size_limit - used_heap_size`. */
  heapHeadroom?: () => number;
  /** Runs `task` after the refusing caller has returned. Default `setImmediate`. */
  schedule?: (task: () => void) => void;
  /** Whether the person allows the capture. Default true. */
  enabled?: () => boolean;
  /** Called with the path after a successful write (the one message the person sees). */
  onWritten?: (path: string) => void;
}

const mb = (bytes: number): number => Math.round(bytes / MB);

/** The refusal listener: at most one snapshot per policy instance (an extension-host session). */
export function refusalSnapshotPolicy(deps: RefusalSnapshotDeps): (refusal: HeapRefusal) => void {
  const freeMemory = deps.freeMemory ?? freemem;
  const heapHeadroom = deps.heapHeadroom ?? ((): number => { const s = getHeapStatistics(); return s.heap_size_limit - s.used_heap_size; });
  const schedule =deps.schedule ?? ((task: () => void): void => { setImmediate(task); });
  let taken = false;
  return (refusal) => {
    if (taken) return;
    if (deps.enabled && !deps.enabled()) return;
    const free = freeMemory();
    if (free < SNAPSHOT_FREE_MEMORY_FACTOR * refusal.usedBytes) {
      // Not marked taken: a later refusal (more memory free by then) may still capture.
      deps.log(`heap: auto snapshot skipped on refusal op=${refusal.op}: free memory ${mb(free)}MB is below ${SNAPSHOT_FREE_MEMORY_FACTOR}x the ${mb(refusal.usedBytes)}MB in use`);
      return;
    }
    const headroom = heapHeadroom();
    if (headroom < SNAPSHOT_MIN_HEADROOM_BYTES) {
      deps.log(`heap: auto snapshot skipped on refusal op=${refusal.op}: heap headroom ${mb(headroom)}MB is below ${mb(SNAPSHOT_MIN_HEADROOM_BYTES)}MB`);
      return;
    }
    taken = true;
    schedule(() => {
      deps.write((error) => deps.log(`heap: auto snapshot retention: ${messageOf(error)}`)).then(
        (path) => {
          deps.log(`heap: auto snapshot on refusal op=${refusal.op} used=${mb(refusal.usedBytes)}MB budget=${mb(refusal.budgetBytes)}MB file=${path}`);
          deps.onWritten?.(path);
        },
        (error: unknown) => deps.log(`heap: auto snapshot on refusal op=${refusal.op} failed: ${messageOf(error)}`),
      );
    });
  };
}
