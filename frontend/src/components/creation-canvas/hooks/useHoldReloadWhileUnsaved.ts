import { useEffect, type RefObject } from 'react';
import { holdChunkReloadWhile } from '@/lib/chunkErrorRecovery';

interface BoardSaveRefs {
  /** The board as it is now (`JSON.stringify({ nodes, edges })`, kept by the session sync). */
  currentGraphRef: RefObject<string>;
  /** The board as last committed to the store (`boardSignature`, the same shape). */
  lastSavedGraphRef: RefObject<string>;
  saveInFlightRef: RefObject<boolean>;
}

/**
 * True while the board holds work a reload would lose: a save in flight, or an edit the 300 ms autosave has not committed
 * yet. Before the board is read in (both empty) there is nothing to lose.
 */
export function boardHasUnsavedWork({ currentGraphRef, lastSavedGraphRef, saveInFlightRef }: BoardSaveRefs): boolean {
  if (saveInFlightRef.current) return true;
  const current = currentGraphRef.current ?? '';
  return current !== '' && current !== (lastSavedGraphRef.current ?? '');
}

/**
 * While the board is open, a stale-chunk recovery does not reload it out from under unsaved work (local or guest boards
 * included: they save through the same store): it raises the "new version" notice instead, and the person reloads.
 */
export function useHoldReloadWhileUnsaved(refs: BoardSaveRefs): void {
  const { currentGraphRef, lastSavedGraphRef, saveInFlightRef } = refs;
  useEffect(
    () => holdChunkReloadWhile(() => boardHasUnsavedWork({ currentGraphRef, lastSavedGraphRef, saveInFlightRef })),
    [currentGraphRef, lastSavedGraphRef, saveInFlightRef],
  );
}
