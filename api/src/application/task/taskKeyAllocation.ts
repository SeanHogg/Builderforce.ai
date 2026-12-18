/**
 * Collision-free task-key allocation, in one place for every key-minting path of
 * `TaskService` (create, move, Epic fan-out). Extracted from the service (HOST-G015
 * round 5, L8) so it stays one small, testable rule instead of a private method.
 *
 * The key sequence is derived from the project's HIGHEST existing key number — not a
 * row count, which skips the gaps left by deletes/moves and would collide on the
 * globally-unique key (the bug that 500'd board moves). `run` receives that base
 * sequence and does the actual save/update. On the rare insert race (a concurrent
 * writer grabbed the same number), the base is re-read and bumped so each retry tries
 * a higher, strictly-increasing number until one is free.
 *
 * Inside a transaction a failed INSERT aborts the whole transaction, so the retry would
 * fail too. `attempt` wraps each try — a savepoint when the caller is transactional
 * (`ITaskRepository.inSavepoint`), the plain call otherwise — so a lost race rolls back
 * only that try.
 */

import { isUniqueViolation } from '../../infrastructure/database/uniqueViolation';

/** How many times to re-derive a key and retry a persist that lost a key race. */
const MAX_KEY_ATTEMPTS = 5;

/** Runs one attempt; a savepoint inside a transaction. */
export type KeyAttempt = <R>(work: () => Promise<R>) => Promise<R>;

const direct: KeyAttempt = (work) => work();

export async function withKeyAllocation<T>(
  maxKeySeq: () => Promise<number>, run: (lastKeySeq: number) => Promise<T>, attempt: KeyAttempt = direct,
): Promise<T> {
  for (let n = 0; ; n++) {
    const lastKeySeq = (await maxKeySeq()) + n;
    try {
      return await attempt(() => run(lastKeySeq));
    } catch (e) {
      if (n < MAX_KEY_ATTEMPTS - 1 && isUniqueViolation(e)) continue;
      throw e;
    }
  }
}
