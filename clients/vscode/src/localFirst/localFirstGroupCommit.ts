/**
 * GROUP COMMIT for the durable store (split from `durableLocalFirstStore.ts`): the transactions this window submits while
 * a batch is already queued or running share ONE lock hold and ONE fsync.
 *
 * Before, every transaction took the cross-window lock, caught up, appended its frame and fsynced on its own. During an
 * agent run a checkpoint, a streamed message, a usage row and a run-delta write land within a few hundred ms of each
 * other, so each waited behind the previous one's lock and fsync (a measured 1.3 s fsync and 440 ms lock waits).
 *
 * Now a transaction is QUEUED; the first one schedules a batch on the store's serial queue, and every transaction that
 * arrives before that batch starts joins it. The batch:
 *
 *   1. holds the lock once (`hold`: open, caught up with the journal);
 *   2. runs each transaction in submit order (`apply`): its callback, its frame APPENDED UNSYNCED, its delta published
 *      to memory, so the next one reads it — exactly as consecutive commits always did;
 *   3. fsyncs once (`barrier`): the commit point of every frame in the batch;
 *   4. only then resolves each caller. A caller is never told its write was saved before the fsync that saves it.
 *
 * Durability is unchanged: every resolved transaction is on disk, a run's last write, a chat message and a flush on
 * dispose included. There is no timer — a batch is whatever queued while the previous one held the lock — so a lone
 * commit pays no added latency, and a burst pays one lock and one fsync. A batch is capped (`MAX_BATCH`) so the lock is
 * never held long enough to time another window out.
 *
 * Failure: a callback that throws (or a frame that fails to append) rejects THAT transaction only; nothing of it was
 * published. A failed fsync rejects every transaction of the batch and `rollback` takes the batch's frames back, so
 * memory and the file agree again. A failure AFTER the fsync returned (the hold's follow-up work, the lock release)
 * does not un-commit anything: the applied transactions resolve and the failure is `report`ed. No `vscode` import.
 */

/** Most transactions one batch runs under one lock hold; the rest form the next batch. */
export const MAX_BATCH = 32;

export interface GroupCommitPorts {
  /** The store's serial queue (`CommitLane.serialized`): a batch runs as one job on it. */
  serialized(job: () => Promise<void>): Promise<unknown>;
  /** Hold the cross-window lock, caught up with the journal, for the whole of `body`. */
  hold(body: () => Promise<void>): Promise<void>;
  /**
   * Run one transaction with its frame appended UNSYNCED. `wrote`: it appended a frame (an empty one writes nothing).
   * One that REJECTS must leave no frame behind (a frame that landed before the failure is taken back), so the
   * batch's fsync never makes a write durable that its caller was told failed.
   */
  apply<T>(run: () => Promise<T>): Promise<{ result: T; wrote: boolean }>;
  /** The batch's commit point: one fsync for every frame it appended. */
  barrier(): Promise<void>;
  /** The barrier failed: take the batch's frames back. A failed rollback rejects the batch. */
  rollback(cause: unknown): Promise<void>;
  /** A batch job failed outside every transaction (a bug, not a failed commit). */
  report(error: unknown): void;
}

export interface GroupCommit {
  /** Queue one transaction; resolves once the fsync that makes it durable has returned. */
  submit<T>(run: () => Promise<T>): Promise<T>;
}

interface Entry {
  run(): Promise<unknown>;
  resolve(value: unknown): void;
  reject(error: unknown): void;
  settled: boolean;
}

export function createGroupCommit(ports: GroupCommitPorts): GroupCommit {
  let queue: Entry[] = [];
  let nextEntry = 0;
  let scheduled = false;

  const settle = (entry: Entry, outcome: { error: unknown } | { value: unknown }): void => {
    if (entry.settled) return;
    entry.settled = true;
    if ("error" in outcome) entry.reject(outcome.error);
    else entry.resolve(outcome.value);
  };

  const runBatch = async (): Promise<void> => {
    scheduled = false;
    const batch = queue.slice(nextEntry, nextEntry + MAX_BATCH);
    nextEntry += batch.length;
    if (nextEntry < queue.length) {
      // Amortize retirement of completed entries. Copying the entire waiting suffix for every batch is quadratic.
      if (nextEntry >= queue.length / 2) {
        queue = queue.slice(nextEntry);
        nextEntry = 0;
      }
      schedule();
    } else {
      queue = [];
      nextEntry = 0;
    }
    if (batch.length === 0) return;
    const applied: Array<{ entry: Entry; result: unknown }> = [];
    /** Set once the batch's commit point has passed (the fsync returned, or nothing needed one). */
    let durable = false;
    try {
      await ports.hold(async () => {
        let wrote = false;
        for (const entry of batch) {
          try {
            const { result, wrote: appended } = await ports.apply(entry.run);
            wrote ||= appended;
            applied.push({ entry, result });
          } catch (error) {
            settle(entry, { error }); // this transaction only: nothing of it was published
          }
        }
        if (wrote) {
          try {
            await ports.barrier();
          } catch (error) {
            await ports.rollback(error);
            throw error;
          }
        }
        durable = true;
      });
    } catch (error) {
      if (!durable) {
        // The lock, the catch-up or the fsync failed: no transaction of this batch is durable.
        for (const entry of batch) settle(entry, { error });
        return;
      }
      // A failure AFTER the commit point (the hold's own follow-up work, releasing the lock): every applied
      // transaction is on disk, so telling its caller it failed would invite a duplicate retry. Reported instead.
      ports.report(error);
    }
    for (const { entry, result } of applied) settle(entry, { value: result });
  };

  function schedule(): void {
    if (scheduled) return;
    scheduled = true;
    ports.serialized(runBatch).catch(ports.report);
  }

  return {
    submit<T>(run: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        queue.push({ run, resolve: resolve as (value: unknown) => void, reject, settled: false });
        schedule();
      });
    },
  };
}
