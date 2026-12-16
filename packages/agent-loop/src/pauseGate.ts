/**
 * THE pause gate — the one primitive that holds a run at its next SAFE step boundary and lets it go on from exactly there.
 *
 * The kernel (`loop.ts`) awaits {@link PauseGate.wait} where nothing is in flight: before a model turn starts, and before
 * each tool dispatch of a turn. A run is never held mid tool call or mid stream: a Pause pressed while a call or a stream
 * is in flight takes effect when that step is over. Stop still wins: `wait(signal)` returns the moment the run's signal
 * aborts, so a paused run that is stopped unwinds as a cancel and never waits on a Resume that will not come.
 *
 * Every host (the web's run store, the editor's host) holds ONE gate per run cell and calls `pause` / `resume` on it; the
 * kernel only ever waits. Pure: no timers, no I/O.
 */

/** What a host and the kernel share of one run's pause. */
export interface PauseGate {
  /** True between a `pause()` and the `resume()` (or `reset()`) after it. */
  readonly paused: boolean;
  /** When the current pause began (ms since the epoch); undefined while not paused. */
  readonly pausedAt: number | undefined;
  /** Hold the run at its next step boundary. A second pause while paused changes nothing. Returns whether it changed. */
  pause(now?: number): boolean;
  /** Let a held run go on from where it stopped. Returns whether it changed. */
  resume(): boolean;
  /** Resolves at once while not paused; else when resumed, reset, or `signal` aborts (whichever is first). Never rejects. */
  wait(signal?: AbortSignal): Promise<void>;
  /** Called with the new state whenever it changes. Returns an unsubscribe. */
  subscribe(listener: (paused: boolean) => void): () => void;
}

export function createPauseGate(): PauseGate {
  let pausedAt: number | undefined;
  // Who waits for the gate to open: each resolves once, on resume or on its own abort.
  const waiters = new Set<() => void>();
  const listeners = new Set<(paused: boolean) => void>();
  const notify = (paused: boolean): void => {
    for (const listener of [...listeners]) listener(paused);
  };
  const release = (): void => {
    const open = [...waiters];
    waiters.clear();
    for (const go of open) go();
  };
  return {
    get paused() {
      return pausedAt !== undefined;
    },
    get pausedAt() {
      return pausedAt;
    },
    pause(now = Date.now()) {
      if (pausedAt !== undefined) return false;
      pausedAt = now;
      notify(true);
      return true;
    },
    resume() {
      if (pausedAt === undefined) return false;
      pausedAt = undefined;
      release();
      notify(false);
      return true;
    },
    wait(signal) {
      if (pausedAt === undefined || signal?.aborted) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = (): void => {
          waiters.delete(done);
          signal?.removeEventListener("abort", done);
          resolve();
        };
        waiters.add(done);
        signal?.addEventListener("abort", done, { once: true });
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
