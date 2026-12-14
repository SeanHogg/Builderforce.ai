import type { LocalFirstChange, LocalFirstListener } from "@builderforce/local-first";

/** Foreign commits are already durable. This window's grouped changes reach its observers after the fsync. */
export function createCommitObservers(report: (error: unknown) => void) {
  const listeners = new Set<LocalFirstListener>();
  let pending: (LocalFirstChange | undefined)[] | undefined;

  function notify(change?: LocalFirstChange): void {
    for (const listener of [...listeners]) {
      try {
        listener(change);
      } catch (error) {
        report(error);
      }
    }
  }

  return {
    subscribe(listener: LocalFirstListener): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    changed(change?: LocalFirstChange): void {
      if (pending) pending.push(change);
      else notify(change);
    },
    async duringBatch(commit: () => Promise<void>): Promise<void> {
      const changes: (LocalFirstChange | undefined)[] = [];
      pending = changes;
      try {
        await commit();
      } finally {
        pending = undefined;
      }
      for (const change of changes) notify(change);
    },
  };
}
