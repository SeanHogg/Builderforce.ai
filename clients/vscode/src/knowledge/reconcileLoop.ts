/**
 * The coalescing of a root's reconciles: a request while a cycle runs does not start a second one, it makes the running loop run
 * once more after it. A long pass that was stopped (a keystroke, a person's review) marks the next cycle to wait for quiet first.
 */

export interface ReconcileLoopDeps {
  /** One reconcile cycle. */
  once(): Promise<void>;
  /** Resolves true once the person is quiet; false when the owner was disposed meanwhile. */
  whenQuiet(): Promise<boolean>;
  disposed(): boolean;
  log(what: string, error: unknown): void;
  /** Runs when the loop has ended (no cycle left to run). */
  settled(): void;
}

export class ReconcileLoop {
  private current: Promise<void> | undefined;
  private again = false;
  /** The last long pass was aborted: the next cycle waits for quiet before it plans again. */
  private resumeAfterAbort = false;

  constructor(private readonly deps: ReconcileLoopDeps) {}

  /** The loop in flight, when one runs. */
  get running(): Promise<void> | undefined { return this.current; }

  /** A long pass was stopped: what it did not finish is still owed; the reconcile reruns when quiet. */
  passAborted(): void {
    this.resumeAfterAbort = true;
    this.again = true;
  }

  /** Runs a cycle; a call while one runs runs once more after it, and shares its promise. */
  request(): Promise<void> {
    if (this.deps.disposed()) return Promise.resolve();
    if (this.current) { this.again = true; return this.current; }
    const loop = async (): Promise<void> => {
      do {
        this.again = false;
        if (this.resumeAfterAbort && !(await this.deps.whenQuiet())) return;
        this.resumeAfterAbort = false;
        await this.deps.once().catch((error: unknown) => this.deps.log("reconcile", error));
      } while (this.again && !this.deps.disposed());
    };
    this.current = loop().finally(() => {
      this.current = undefined;
      this.deps.settled();
    });
    return this.current;
  }
}
