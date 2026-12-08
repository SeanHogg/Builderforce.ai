/**
 * Stream continuity for anything that folds a workforce's event stream (the Agent World store, the room-run publisher).
 * DOM-free and dependency-free (types only), so a host imports it through its own lean entry
 * (`@builderforce/agent-world/stream`) without pulling the view, DOM or styles modules.
 *
 * Events are numbered per stream (`workforceId`). A live event that skips numbers means the source's history changed
 * without a notice, so the fold must be rebuilt from `history()`. A remote history can also lag the live event it
 * announced: the live event is then folded on top, which leaves a hole (the skipped seqs). The tracker remembers the
 * hole and asks for another rebuild once the history holds those seqs, so nothing between is lost for good.
 */
import type { WorkforceEvent } from "@builderforce/agent-workforce";

/** The stream an event is numbered in: each workforce's log counts its own `seq`. */
export const streamOf = (event: WorkforceEvent): string => event.workforceId ?? "";

/** Whether `event` skips numbers after `lastSeq`, the last `seq` seen in its stream. */
export const hasSeqGap = (lastSeq: number | undefined, event: WorkforceEvent): boolean => event.seq > (lastSeq ?? 0) + 1;

/** Whether the history already holds `event` (same stream, same `seq`): a remote source's history may lag the live event it announced. */
export const historyHasEvent = (history: readonly WorkforceEvent[], event: WorkforceEvent): boolean =>
  history.some((past) => past.seq === event.seq && streamOf(past) === streamOf(event));

/** What the caller does with a live event: fold it in, or rebuild from `events` (the history, plus the live event when the history lacks it). */
export type StreamPlan = { rebuild: false } | { rebuild: true; events: readonly WorkforceEvent[] };

interface Hole {
  from: number;
  to: number;
  /** How many of the hole's seqs the history held at the last rebuild. */
  have: number;
}

const holeSize = (hole: Hole): number => hole.to - hole.from + 1;

/** How many distinct seqs of `hole` the history holds in `stream`. */
function seqsInHole(history: readonly WorkforceEvent[], stream: string, hole: Hole): number {
  const seen = new Set<number>();
  for (const past of history) if (streamOf(past) === stream && past.seq >= hole.from && past.seq <= hole.to) seen.add(past.seq);
  return seen.size;
}

/** The lowest and highest seq the history holds for `stream` (`min` is Infinity, `max` 0, when it holds none). */
function boundsOf(history: readonly WorkforceEvent[], stream: string): { min: number; max: number } {
  let min = Infinity;
  let max = 0;
  for (const item of history) {
    if (streamOf(item) !== stream) continue;
    min = Math.min(min, item.seq);
    max = Math.max(max, item.seq);
  }
  return { min, max };
}

/**
 * Hole lifetime (so a hole that can never fill does not make every later event re-read and scan `history()`):
 *  - seqs below the history's lowest seq are unrecoverable (the log started past them, or evicted them): trimmed off, and a
 *    hole left empty is deleted;
 *  - a hole stays open only while the history keeps growing toward it: a check that finds no new seq of the hole closes it.
 */
function trimHole(hole: Hole, min: number): Hole | undefined {
  const trimmed = { ...hole, from: Math.max(hole.from, min === Infinity ? hole.from : min) };
  return trimmed.from > trimmed.to ? undefined : trimmed;
}

export function createStreamTracker() {
  const last = new Map<string, number>();
  const holes = new Map<string, Hole>();
  return {
    /** Start (or start over, after a restore) from `history`: every stream's last seq is its newest, none has a hole. */
    seed(history: readonly WorkforceEvent[]): void {
      last.clear();
      holes.clear();
      for (const event of history) last.set(streamOf(event), Math.max(last.get(streamOf(event)) ?? 0, event.seq));
    },
    /** What to do with a live event. `history` is read only when a seq gap or an open hole may need a rebuild. */
    observe(event: WorkforceEvent, history: () => readonly WorkforceEvent[]): StreamPlan {
      const stream = streamOf(event);
      const prev = last.get(stream) ?? 0;
      const hole = holes.get(stream);
      const gap = hasSeqGap(prev, event);
      const fold = (): StreamPlan => {
        last.set(stream, Math.max(prev, event.seq));
        return { rebuild: false };
      };
      if (!gap && !hole) return fold();
      const past = history();
      const { min, max } = boundsOf(past, stream);
      let open = hole ? trimHole(hole, min) : undefined;
      if (!gap) {
        // No new seq of the hole since the last rebuild: it is not filling, so stop looking.
        if (!open || seqsInHole(past, stream, open) <= open.have) {
          holes.delete(stream);
          return fold();
        }
      }
      // A stale event (seq at or before the last folded) is never appended: `reduceWorld` would ignore it anyway.
      const appended = !historyHasEvent(past, event) && event.seq > prev;
      if (appended && event.seq > max + 1) {
        open = { from: open ? Math.min(open.from, max + 1) : max + 1, to: Math.max(open?.to ?? 0, event.seq - 1), have: 0 };
      }
      if (open) {
        open.have = seqsInHole(past, stream, open);
        if (open.have >= holeSize(open)) open = undefined;
      }
      if (open) holes.set(stream, open);
      else holes.delete(stream);
      last.set(stream, Math.max(max, appended ? event.seq : 0));
      return { rebuild: true, events: appended ? [...past, event] : past };
    },
  };
}

export type StreamTracker = ReturnType<typeof createStreamTracker>;
