/**
 * When the chat history can be shown: the host answers `local.historyReady` once its store's state is in memory
 * (`readWhenLoaded`). Until then the history shows its localized Loading state, never an empty list — a first open of
 * a large journal can outlast one bridge round-trip, and an empty list in the meantime reads as "your chats are gone".
 *
 * Pure (the ask and the timeout test are injected), so it is tested without the bridge.
 */

import { messageOf } from '../../../src/shared/messageOf';

/**
 * Waits until the host says the history is readable. A request that merely TIMED OUT is asked again (the store is still
 * opening); any other rejection ends the wait and is returned as its message (the host refused: the open failed), so the
 * caller leaves Loading and shows the error instead of waiting forever. Resolves `null` when ready, or when cancelled.
 */
export async function waitForHistoryReady(
  ask: () => Promise<unknown>,
  isTimeout: (error: unknown) => boolean,
  isCancelled: () => boolean = () => false,
): Promise<string | null> {
  for (;;) {
    try {
      await ask();
      return null;
    } catch (error) {
      if (isCancelled()) return null;
      if (!isTimeout(error)) return messageOf(error);
    }
  }
}

/**
 * Whether the list must be read again once the store is readable. The host answers `listChats` through the same
 * `readWhenLoaded` the readiness waits on, so a first read that did not fail already holds the loaded list (or is still
 * in flight and will): reading again would be a second, identical read. Only a failed first read (a bridge timeout on a
 * long open) is re-read.
 */
export const historyRereadNeeded = (firstReadError: string): boolean => firstReadError.length > 0;

/** The history shows Loading while its first list read is pending OR the host's store is not readable yet. */
export const historyListLoading = (listLoading: boolean, historyReady: boolean): boolean => listLoading || !historyReady;
