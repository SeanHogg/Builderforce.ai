/**
 * When the workforce's state is saved between its settled runs. A charge changes the ledger the moment it lands, so the ledger
 * is saved shortly after (`soon`, debounced: a burst of charges is one save), and at once before the next admission decision
 * reads it (`now`): money charged after the last settled run is never lost to a reload that comes before the next one.
 * A save that fails is reported, never swallowed, and never stops the workforce.
 */

export interface LedgerPersistence {
  /** The state changed: save it within the debounce window. */
  soon(): void;
  /** Save it now, without waiting for the save to finish (the snapshot is taken before this returns). */
  now(): void;
  /** Drop a save that is waiting (the workforce is stopping and saves itself). */
  cancel(): void;
}

export interface LedgerPersistenceDeps {
  /** Take the snapshot and hand it to the store. The snapshot is taken synchronously, before the first await. */
  save(): Promise<void> | void;
  /** A save failed. */
  report(error: unknown): void;
  /** The debounce window; default 500 ms. */
  debounceMs?: number;
}

export function createLedgerPersistence(deps: LedgerPersistenceDeps): LedgerPersistence {
  const debounceMs = deps.debounceMs ?? 500;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const now = () => {
    cancel();
    void (async () => {
      await deps.save();
    })().catch((error: unknown) => deps.report(error));
  };
  return {
    soon() {
      if (timer !== undefined) return;
      timer = setTimeout(now, debounceMs);
    },
    now,
    cancel,
  };
}
