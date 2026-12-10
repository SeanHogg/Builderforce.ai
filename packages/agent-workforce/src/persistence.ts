/**
 * When the workforce's state is saved. A charge changes the ledger the moment it lands, so the ledger is saved shortly after
 * (`soon`, debounced: a burst of charges is one save), and at once before the next admission decision reads it (`now`): money
 * charged after the last settled run is never lost to a reload that comes before the next one.
 *
 * Saves are SERIALIZED: each write starts only when the one before it has finished (at once, when none is in line), so an older
 * snapshot can never land after a newer one. The snapshot itself is taken when the save is asked for (synchronously), not when its turn to write comes. A save that
 * fails is reported, never swallowed, and never stops the workforce. Once `close`d (the workforce stopped, and wrote its last
 * state) nothing is saved again: a stopped workforce must not overwrite the checkpoint of the one that replaced it.
 */

export interface LedgerPersistence {
  /** The state changed: save it within the debounce window. */
  soon(): void;
  /** Save it now, without waiting for the save to finish (the snapshot is taken before this returns). */
  now(): void;
  /** Save it now and resolve when it is written; rejects if the write failed (the next save still goes on). */
  save(): Promise<void>;
  /** Save nothing more, ever. */
  close(): void;
  /** Whether `close` was called. */
  closed(): boolean;
}

export interface LedgerPersistenceDeps {
  /** Take the snapshot (synchronously) and return the write that hands it to the store; absent when there is nothing to save. */
  prepare(): (() => Promise<void> | void) | undefined;
  /** A save failed. */
  report(error: unknown): void;
  /** The debounce window; default 500 ms. */
  debounceMs?: number;
}

export function createLedgerPersistence(deps: LedgerPersistenceDeps): LedgerPersistence {
  const debounceMs = deps.debounceMs ?? 500;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  /** The write in line: a new write chains on it, success or failure. */
  let tail: Promise<void> = Promise.resolve();
  /** Writes started or waiting and not yet finished: when none, a new write starts at once (synchronously), else it queues behind the tail. */
  let pending = 0;
  const clearTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const begin = (write: () => Promise<void> | void): Promise<void> => {
    try {
      return Promise.resolve(write());
    } catch (error) {
      return Promise.reject(error);
    }
  };
  function save(): Promise<void> {
    clearTimer();
    if (closed) return Promise.resolve();
    let write: (() => Promise<void> | void) | undefined;
    try {
      write = deps.prepare();
    } catch (error) {
      return Promise.reject(error);
    }
    if (!write) return Promise.resolve();
    const start = write;
    const run = pending === 0 ? begin(start) : tail.then(() => begin(start));
    pending += 1;
    const finished = run.then(() => undefined, () => undefined).then(() => void (pending -= 1));
    tail = finished;
    return run;
  }
  const now = () => void save().catch((error: unknown) => deps.report(error));
  return {
    soon() {
      if (closed || timer !== undefined) return;
      timer = setTimeout(now, debounceMs);
    },
    now,
    save,
    close() {
      closed = true;
      clearTimer();
    },
    closed: () => closed,
  };
}
