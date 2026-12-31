import { useSyncExternalStore } from 'react';
import { hasPendingRename, subscribeAdoptedRenames } from '@/lib/canvas/boardRenames';
import { useBoardRenames, useRenameOwner } from './useBoardRenames';
import { useRecentBoards } from './useRecentBoards';

function Replay() {
  useBoardRenames(useRecentBoards(null));
  return null;
}

/**
 * Finishes interrupted renames while the rail is collapsed to icons, where the session list that
 * otherwise does it is not mounted. Reads no board unless this person has a rename waiting, which one
 * can become while this is mounted: a bind at sign-in hands the guest's over (`adoptRename`).
 */
export function PendingRenames() {
  const owner = useRenameOwner();
  const waiting = useSyncExternalStore(subscribeAdoptedRenames, () => owner !== null && hasPendingRename(owner), () => false);
  return waiting ? <Replay /> : null;
}
