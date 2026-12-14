/**
 * Latest-wins, one-in-flight writes per key: a write asked for while the key's previous one is still landing REPLACES
 * whatever else waits for that key, so a burst becomes the write in flight plus ONE trailing write of the newest value.
 * `flush(key)` resolves once every write asked for so far has settled — what a final write waits on, so it never lands
 * before (or is overwritten by) a stale one.
 *
 * Different from `refreshCoalescer.ts` (a timed window for a refetch with no value) and `settledThrottle` (whole-graph
 * re-reads): this carries the newest VALUE per key and can be awaited. There is no timer: an isolated write lands at once
 * (a test or a person reading the row right after sees it), and the rate under load is whatever the store can commit.
 *
 * `make` is called only for the write that actually runs, so a value that is costly to build (a run's resume state) is
 * built once per landed write, not once per request.
 */

export interface LatestWinsWriter<A> {
  /** Write `make()` for `key`: now if nothing is in flight for it, else after the write in flight (replacing any other wait). */
  write(key: string, make: () => A): void;
  /** Resolves when every write asked for `key` so far has settled (landed or failed). */
  flush(key: string): Promise<void>;
}

interface Slot<A> {
  next: (() => A) | undefined;
  running: Promise<void>;
}

export function createLatestWinsWriter<A>(
  write: (value: A) => Promise<void>,
  onError: (key: string, error: unknown) => void,
): LatestWinsWriter<A> {
  const slots = new Map<string, Slot<A>>();

  const pump = async (key: string, slot: Slot<A>): Promise<void> => {
    while (slot.next) {
      const make = slot.next;
      slot.next = undefined;
      try {
        await write(make());
      } catch (error) {
        try {
          onError(key, error);
        } catch (reportError) {
          console.warn("Could not report failed checkpoint", key, error, reportError);
        }
      }
    }
    if (slots.get(key) === slot) slots.delete(key);
  };

  return {
    write(key, make) {
      const busy = slots.get(key);
      if (busy) {
        busy.next = make;
        return;
      }
      let settled!: () => void;
      const running = new Promise<void>(resolve => { settled = resolve; });
      const slot: Slot<A> = { next: make, running };
      slots.set(key, slot); // before the pump starts: its first write runs synchronously up to its first await
      void pump(key, slot).finally(settled);
    },
    flush: (key) => slots.get(key)?.running ?? Promise.resolve(),
  };
}
