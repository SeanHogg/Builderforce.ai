/** Who is here — following a collaborator's viewport, the self id, the live member list. */
import { useEffect, useMemo } from 'react';
import { mergeLivePresence } from '@/lib/canvas/livePresence';
import type { CreationSessionDetail } from '@/lib/builderforceApi';
import { useCanvasLiveSlice } from '../canvasBoardSlices';
import { useBoardCamera } from '../boardCamera';
import { useCanvasRuntimeState } from '../canvasRuntimeState';

export function useCanvasPresence() {
  const camera = useBoardCamera();
  const { followingUserId } = useCanvasLiveSlice();
  const { currentUserId, inRoom, livePresence, members, sharedRoom } = useCanvasRuntimeState();
  /**
   * Follow, driven live. The poll's copy of this only runs when the relay is down,
   * so a follower moves WITH the person they are following rather than catching up
   * to where they were.
   */
  const followedViewport = followingUserId ? livePresence[followingUserId]?.viewport : undefined;
  useEffect(() => {
    if (!followedViewport) return;
    camera()?.show(followedViewport, { duration: 120 });
  }, [camera, followedViewport]);

  /**
   * Who "you" are in the live roster. A saved board keys the viewer by account; an
   * account-less guest room keys every person by `guestRoomOccupantId`, so the viewer
   * is the room's own answer (`sharedRoom.selfId`).
   */
  const presenceSelfId = inRoom ? sharedRoom.selfId : currentUserId;
  /**
   * One roster to draw. Identity (name, role) comes from the poll — or, in a guest
   * room, from the room's roster; position comes from the relay. Merging rather than
   * keeping two lists is why a name and a pointer can never disagree — see
   * `lib/canvas/livePresence`. (Unretracted pointers are retired by `useLivePresence`.)
   */
  const liveMembers = useMemo(
    () => mergeLivePresence<CreationSessionDetail['members'][number]>(inRoom ? sharedRoom.roster : members, livePresence, presenceSelfId),
    [inRoom, livePresence, members, presenceSelfId, sharedRoom.roster],
  );
  return { liveMembers, presenceSelfId };
}
