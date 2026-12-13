import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { clearActiveCanvasSync, setActiveCanvasSync } from '@/lib/activeCanvasSyncStatus';
import { useLivePresence } from '@/lib/canvas/useLivePresence';
import { useSharedCanvasRoom } from '@/domains/canvas/presentation/useSharedCanvasRoom';
import type { LocalCreationSnapshot } from '@/domains/canvas/domain/boardSnapshot';
import type { CreationSessionDetail, CreationSessionInvitation } from '@/lib/builderforceApi';
import type { CanvasPresenceState } from '@builderforce/creation-canvas-contract';
import { createRequiredContext } from './canvasSliceContext';
import { useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasRefsSlice } from './canvasBoardSlices';
import { useCanvasSessionFacts } from './chrome/canvasSessionContext';
import { useCanvasPresenceRelay } from './hooks/useCanvasPresenceRelay';
import { useLatestRef } from './hooks/useLatestRef';

type Member = CreationSessionDetail['members'][number];
type RealtimeState = 'local' | 'connecting' | 'online' | 'reconnecting' | 'offline';

/**
 * THE RUNTIME'S OWN STATE — who is in the room, whether the board is still loading, the live connection, the presence relay and the
 * shared guest room. Owned by `CanvasRuntimeStateProvider`, so the hooks that open the board and keep it in step with the server
 * (`useBoardOpen`, `useCanvasSession`, `useCanvasSessionSync`) READ it instead of being handed its setters.
 */
function useRuntimeState() {
  const { sessionId, persistence } = useCanvasSessionFacts();
  const { canvasText } = useCanvasI18nSlice();
  const { setNotice } = useCanvasNoticeWriters();
  const { liveSocketRef } = useCanvasRefsSlice();
  // Whether the board is still loading, and the state of its live connection — PUBLISHED for the session rail, which lives outside the
  // canvas's tree (a sibling in the app shell) and so cannot read this as a prop. A local-only board has no connection to report, so it publishes nothing.
  const [loadingSession, setLoadingSession] = useState(persistence === 'server');
  const [realtimeState, setRealtimeState] = useState<RealtimeState>(persistence === 'local' ? 'local' : 'connecting');
  useEffect(() => {
    setActiveCanvasSync(sessionId, realtimeState === 'local' ? undefined : realtimeState);
  }, [sessionId, realtimeState]);
  useEffect(() => () => clearActiveCanvasSync(sessionId), [sessionId]);
  const [members, setMembers] = useState<Member[]>([]);
  const [joinedCollaborator, setJoinedCollaborator] = useState<Member | null>(null);
  const [allMembers, setAllMembers] = useState<Member[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<CreationSessionInvitation[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  // WHERE everyone's pointer, typing, body and Brain run is RIGHT NOW (`useLivePresence`), as opposed to `members`, which is where they were at the last 8s poll.
  const liveRelay = useLivePresence();
  const { receive: receivePresence, clear: clearPresence } = liveRelay;
  /** The open board's two answers to the shared room — adopt a peer's board, speak this one. `useCanvasSession` fills it; the room reads it when it needs either. */
  const roomBoardRef = useRef<{ adopt: (snapshot: LocalCreationSnapshot) => void; snapshot: () => LocalCreationSnapshot } | null>(null);
  const sharedRoom = useSharedCanvasRoom({
    enabled: persistence === 'local',
    sessionId,
    t: canvasText,
    notify: setNotice,
    adopt: (snapshot) => roomBoardRef.current?.adopt(snapshot),
    currentSnapshot: () => roomBoardRef.current!.snapshot(),
    onPresenceFrame: receivePresence,
  });
  const inRoom = sharedRoom.active;
  /** A live presence channel exists: the server session's relay, or a shared guest room's. */
  const presenceLive = persistence === 'server' || inRoom;
  const sendRoomPresenceRef = useLatestRef(sharedRoom.sendPresence);
  // This client's ephemeral state on the relay — see `useCanvasPresenceRelay`. It needs the shared room, so it is built here.
  const presenceRelay = useCanvasPresenceRelay(liveSocketRef, sendRoomPresenceRef);
  const sendPresence = useCallback((state: CanvasPresenceState) => presenceRelay.send(state), [presenceRelay]);
  return {
    loadingSession, setLoadingSession, realtimeState, setRealtimeState, members, setMembers, joinedCollaborator, setJoinedCollaborator, allMembers, setAllMembers,
    pendingInvitations, setPendingInvitations, currentUserId, setCurrentUserId, livePresence: liveRelay.live, receivePresence, clearPresence, roomBoardRef, sharedRoom, inRoom,
    persistSnapshot: sharedRoom.persist, presenceLive, presenceRelay, sendPresence,
  };
}

export type CanvasRuntimeState = ReturnType<typeof useRuntimeState>;

const [CanvasRuntimeStateValueProvider, useCanvasRuntimeState] = createRequiredContext<CanvasRuntimeState>('useCanvasRuntimeState', 'CanvasRuntimeStateProvider');
export { useCanvasRuntimeState };

/** Owns the runtime's state (under the board and the session, above everything that derives from them) and publishes it. */
export function CanvasRuntimeStateProvider({ children }: { children: ReactNode }) {
  return <CanvasRuntimeStateValueProvider value={useRuntimeState()}>{children}</CanvasRuntimeStateValueProvider>;
}
