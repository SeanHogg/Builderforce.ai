/**
 * What the ledger keeps BESIDE its two buckets: the holds running turns have placed for their next turn, the runs the ledger
 * refused, the recent per-turn costs a rate-less agent's hold is averaged from, and whether the saved copy is behind (the
 * persistence callbacks). `spend.ts` decides; this only remembers, so the ledger's rules stay readable.
 */

/** How many settled turns the per-turn average is taken over (a model-less agent reserves what recent turns really cost). */
export const RECENT_TURNS = 8;

/**
 * The size a turn is EXPECTED to be when no size is given (an admission check, or a surface that cannot say): its input (the
 * transcript so far) and its output. A reservation is an estimate; the settlement corrects it to the real cost. The ONE default
 * reply size: a run that declares none (no model cap, no known ceiling, no `replyTokens`) is held to it, never sent it.
 */
export const EXPECTED_TURN_INPUT_TOKENS = 4_000;
export const EXPECTED_TURN_OUTPUT_TOKENS = 1_000;

/** The tokens of the typical turn: the average of the recent settled turns is a cost per THESE tokens, scaled to a bigger turn. */
export const TYPICAL_TURN_TOKENS = EXPECTED_TURN_INPUT_TOKENS + EXPECTED_TURN_OUTPUT_TOKENS;

export interface HoldBookDeps {
  /** Budget came back (a hold was released or settled, a cap was raised): work that waited on held budget may start. */
  onRoom?(): void;
  /** The ledger changed: save it soon. */
  persistSoon?(): void;
  /** Save the ledger now (called before an admission decision reads it, when it changed since the last save). */
  persistNow?(): void;
}

export function createHoldBook(deps: HoldBookDeps) {
  /** What each live meter has reserved for its next turn, by meter key (a run id once the host names it). */
  const holds = new Map<string, number>();
  /** The meters whose last reservation was refused: their run was contained by the ledger, not by its own cap. */
  const refused = new Set<string>();
  /** What the last settled turns cost, newest last: the per-turn average a rate-less agent reserves. */
  const recent: number[] = [];
  /** The ledger changed since it was last handed to `persistNow`. */
  let dirty = false;

  /** The runs waiting for room (`waitForRoom`): each is woken, once, by the next room, cap change or stop. */
  const waiters = new Set<() => void>();
  const wake = () => {
    for (const waiter of [...waiters]) waiter();
  };

  /** Room is announced from a microtask, never from inside the charge or release that made it: a listener may start a run, which reads the ledger. Waiting runs are woken then too. */
  const room = () => {
    queueMicrotask(() => {
      wake();
      deps.onRoom?.();
    });
  };

  return {
    room,
    /** Wake the waiting runs now (the ledger stopped: their next ask is refused for good). */
    wake,
    /** Resolves on the next room / cap change / stop, or when `signal` aborts; a waiting run holds nothing. */
    waitForRoom(signal?: AbortSignal): Promise<void> {
      return new Promise<void>((resolve) => {
        if (signal?.aborted) return resolve();
        const done = () => {
          waiters.delete(done);
          signal?.removeEventListener("abort", done);
          resolve();
        };
        waiters.add(done);
        signal?.addEventListener("abort", done, { once: true });
      });
    },
    /**
     * The ledger changed: save it soon. `soft`: a HOLD came or went (advisory state: a reload counts it, but it is no money moved),
     * so it is saved by the debounce alone and never forces a save before the next decision; a charge or a cap is not soft.
     */
    markDirty(soft = false): void {
      if (!soft) dirty = true;
      deps.persistSoon?.();
    },
    /** Before a decision that reads the ledger: save what changed since the last save, now (a reload cannot lose a charge or a hold). */
    flush(): void {
      if (!dirty) return;
      dirty = false;
      deps.persistNow?.();
    },
    /** What every meter OTHER than `except` holds. */
    heldExcept(except?: string): number {
      let held = 0;
      for (const [key, mc] of holds) if (key !== except) held += mc;
      return held;
    },
    amount: (key: string): number | undefined => holds.get(key),
    /** A reservation was granted: the hold is placed and the run's earlier refusal, if any, is overturned. */
    place(key: string, mc: number): void {
      refused.delete(key);
      holds.set(key, mc);
    },
    /** A reservation was refused for good: any hold the meter had is gone (that is room for others) and the run is marked contained by the ledger. True when a hold was deleted. */
    refuse(key: string): boolean {
      const had = holds.delete(key);
      refused.add(key);
      if (had) room();
      return had;
    },
    /** A reservation was refused only for others' holds: the meter waits, holding nothing, and is NOT marked contained. True when a hold was deleted. */
    stand(key: string): boolean {
      const had = holds.delete(key);
      if (had) room();
      return had;
    },
    /** A hold is dropped (released, or settled by a charge). True when there was one. */
    drop(key: string): boolean {
      return holds.delete(key);
    },
    /** Drop a hold nothing settled and say there is room. */
    release(key: string): void {
      if (holds.delete(key)) room();
    },
    wasRefused: (key: string): boolean => refused.has(key),
    forget: (key: string): void => void refused.delete(key),
    /** A settled turn counts toward the per-turn average. */
    record(mc: number): void {
      recent.push(mc);
      if (recent.length > RECENT_TURNS) recent.shift();
    },
    averageMc: (): number | undefined => (recent.length > 0 ? recent.reduce((sum, mc) => sum + mc, 0) / recent.length : undefined),
    /** The outstanding holds, for the saved ledger; absent when none. */
    snapshot: (): Record<string, number> | undefined => (holds.size > 0 ? Object.fromEntries(holds) : undefined),
    /** A restored ledger has no live meters: nothing is held, nothing was refused, and what was saved is what is in memory. */
    reset(): void {
      holds.clear();
      refused.clear();
      dirty = false;
    },
  };
}
