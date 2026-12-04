/**
 * Files the manifest does not know (new, or a root never mapped): a reconcile picks them up — only for files the plan would list
 * (an ignored build output or a file under a skipped folder never walks the tree), and at most once per {@link UNKNOWN_RECONCILE_MS};
 * later ones in the window share one reconcile at its end.
 */

import { UNKNOWN_RECONCILE_MS, type Clock } from "./indexBudget";

export interface UnknownReconcileDeps {
  clock: Clock;
  /** Of these paths, the ones the plan would list; absent ⇒ all. */
  wouldList?(paths: readonly string[]): Promise<string[]>;
  reconcile(): unknown;
  disposed(): boolean;
  log(what: string, error: unknown): void;
}

export class UnknownReconcile {
  private last = Number.NEGATIVE_INFINITY;
  private timer: unknown;

  constructor(private readonly deps: UnknownReconcileDeps) {}

  async ask(paths: readonly string[]): Promise<void> {
    const { clock } = this.deps;
    const listed = this.deps.wouldList ? await this.deps.wouldList(paths).catch((error: unknown) => { this.deps.log("would list", error); return [...paths]; }) : paths;
    if (listed.length === 0 || this.deps.disposed() || this.timer !== undefined) return;
    const wait = this.last + UNKNOWN_RECONCILE_MS - clock.now();
    const go = (): void => {
      this.timer = undefined;
      this.last = clock.now();
      void this.deps.reconcile();
    };
    if (wait <= 0) go();
    else this.timer = clock.setTimeout(go, wait);
  }

  dispose(): void {
    if (this.timer !== undefined) this.deps.clock.clearTimeout(this.timer);
  }
}
