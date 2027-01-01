/** Keeping the session in sync — saving, realtime, polled members and invitations. */
import { useEffect, useMemo, useRef } from 'react';
import { boardSignature } from '@/domains/canvas/application/PersistCanvas';
import type { BoardState } from '@/domains/canvas/infrastructure/localFirst/boardSession';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { isPlanLimitError } from '@/lib/planLimitError';
import { usePolledResource } from '@/hooks/usePolledResource';
import { createReconnector, openSocket } from '@/lib/polling/reconnectPolicy';
import { createCoalescedRefresh } from '@/lib/polling/coalescedRefresh';
import { useLatestRef } from './useLatestRef';
import { fetchTimelineTail, mergeTimelineTail, timelineCursor } from './canvasTimelineTail';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { BRAIN_RUN_HEARTBEAT_MS } from '@/lib/canvas/livePresence';
import { createPresenceTracker } from '@/lib/canvas/presenceDelta';
import { frameCanvasCards } from '../frameCanvasCards';
import { importSaveKey } from '../importActivity';
import { timelineToLocal } from '../localTimeline';
import { journalableTimeline } from './journalableTimeline';
import { useCanvasFlowRefs, useCanvasGraph, useCanvasI18nSlice, useCanvasLiveSlice, useCanvasNoticeWriters, useCanvasRefsSlice, useCanvasSelection, useCanvasSurfaceSlice, useCanvasTurnSlice } from '../canvasBoardSlices';
import { useBoardCamera } from '../boardCamera';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasRuntimeState } from '../canvasRuntimeState';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionObjectsSlice, useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { useReadingRequest } from '../canvasSurfaceActions';
import type { useBoardOpen } from './useBoardOpen';
import type { useOpenCanvasApp } from './useCanvasSessionApp';

type PresenceMember = Awaited<ReturnType<typeof creationSessionsApi.presence>>['members'][number];

/**
 * Saving, realtime, polled members and invitations. The board, the session and the runtime's state are READ; what is handed in
 * is only what the sibling hooks of the runtime built — the open board's writer and refresh (`useBoardOpen`) and the app opener.
 */
export function useCanvasSessionSync({ ensureBoardSession, refreshFromServer, serverReady, openApp }: Pick<ReturnType<typeof useBoardOpen>, 'ensureBoardSession' | 'refreshFromServer' | 'serverReady'> & { openApp: ReturnType<typeof useOpenCanvasApp> }) {
  const { sessionId, persistence, canEdit } = useCanvasSessionFacts();
  const { initialSurface, initialFocusId, initialReading } = useCanvasHost();
  const { request: requestReading } = useReadingRequest();
  const { nodes, edges } = useCanvasGraph();
  const { selectedIds, setSelectedId } = useCanvasSelection();
  const { setNotice, noteSaveState } = useCanvasNoticeWriters();
  const { flowRef } = useCanvasFlowRefs();
  const camera = useBoardCamera();
  const { activeMemberIdsRef, activePresenceInitializedRef, currentGraphRef, cursorRef, hydratedRef, lastSavedGraphRef, liveSocketRef, mobileViewportFittedRef, revisionRef, viewportRef } = useCanvasRefsSlice();
  const { followingUserId } = useCanvasLiveSlice();
  const { setSurface } = useCanvasSurfaceSlice();
  const { t } = useCanvasI18nSlice();
  const { thinking, brainRunStartedAt } = useCanvasTurnSlice();
  const { isComposingPrompt } = useSessionObjectsSlice();
  const { timeline, setTimelineOnScreen: setTimeline } = useSessionTimelineSlice();
  const { clearPresence, currentUserId, joinedCollaborator, loadingSession, presenceLive, presenceRelay, receivePresence, sendPresence, setCurrentUserId, setJoinedCollaborator, setMembers, setRealtimeState } = useCanvasRuntimeState();
  useEffect(() => { currentGraphRef.current = JSON.stringify({ nodes, edges }); }, [currentGraphRef, edges, nodes]);

  // A persisted viewport is expressed in screen pixels, so restoring a camera
  // saved on desktop can put the useful part of the graph beyond a phone's
  // narrow viewport. Reframe once after hydration; subsequent pans and zooms
  // remain entirely under the user's control.
  useEffect(() => {
    if (loadingSession || mobileViewportFittedRef.current || !nodes.length || typeof window === 'undefined' || window.innerWidth > 760) return;
    const handle = window.setTimeout(() => {
      if (!flowRef.current) return;
      mobileViewportFittedRef.current = true;
      // A full desktop graph can otherwise shrink to an illegible thumbnail on
      // a phone. Keep objects readable and let the user pan to off-screen work.
      void flowRef.current.fitView({ padding: 0.18, minZoom: 0.62, maxZoom: 0.82, duration: 280 });
    }, 80);
    return () => window.clearTimeout(handle);
  }, [flowRef, loadingSession, mobileViewportFittedRef, nodes]);

  const appliedEntry = useRef<string | null>(null);
  useEffect(() => {
    const entry = JSON.stringify([initialSurface, initialFocusId, initialReading]);
    if (appliedEntry.current === entry) return;
    const target = initialFocusId ? nodes.find((node) => node.id === initialFocusId) : undefined;
    if (loadingSession && initialFocusId && !target) return;
    if (initialSurface === 'timeline' && target?.data.kind !== 'video') return;
    appliedEntry.current = entry;
    if (target) {
      setSelectedId(target.id);
      frameCanvasCards(camera, [target.id], { padding: 0.45, duration: 350 });
    }
    if (initialSurface === 'app') requestReading(initialReading ?? 'preview');
    if (initialSurface === 'app' && target?.data.kind === 'build') openApp(target.id);
    else if (initialSurface) setSurface(initialSurface, target?.id ?? null);
  }, [camera, initialFocusId, initialReading, initialSurface, loadingSession, nodes, openApp, requestReading, setSelectedId, setSurface]);

  /**
   * AUTOSAVE. Debounced 300ms behind the edit that triggered it; a dropped file's card, and then its content, is saved at once
   * (`importSaveKey`), because further edits keep resetting the debounce and a reload meanwhile would interrupt the import.
   * One path, whoever the person is and whatever the network is doing: the board is committed to the store through the open
   * `BoardSession` (a per-object diff and its journal events in ONE transaction) and the sync driver sends it when it can. A server that is
   * down is a held count, never a failed save. Here is only the SCHEDULING and the React state; the rest is `boardSession` / `boardCommit`. */
  const savedImportsRef = useRef('');
  useEffect(() => {
    if (!hydratedRef.current || !canEdit) return;
    const imports = importSaveKey(nodes);
    const handle = window.setTimeout(() => {
      savedImportsRef.current = imports;
      const signature = boardSignature({ nodes, edges });
      noteSaveState();
      const state: BoardState = { board: { nodes, edges }, timeline: timelineToLocal(timeline), viewport: viewportRef.current };
      void ensureBoardSession(state)
        .then((session) => session.commit(state))
        .then((result) => {
          lastSavedGraphRef.current = signature;
          if (result.conflicts.length > 0) setNotice(t('noticeConflictsHeld', { count: result.conflicts.length }));
          noteSaveState();
        })
        .catch((error: unknown) => {
          reportLocalFirstFailure('canvasAutosave', error);
          setNotice(t('noticeSaveFailed'));
        });
    }, imports === savedImportsRef.current ? 300 : 0);
    return () => window.clearTimeout(handle);
  }, [ensureBoardSession, canEdit, edges, hydratedRef, lastSavedGraphRef, nodes, noteSaveState, setNotice, t, timeline, viewportRef]);

  /**
   * TRANSCRIPT ROWS ARE KEPT AT ONCE. A turn's reply is the one thing a person cannot redo, and it must
   * not wait on the board's debounce — nor on the board's debounce. The server takes a transcript row from an editor or above only, so a person who cannot
   * edit keeps their `/` command rows local (see `journalableTimeline`).
   */
  useEffect(() => {
    if (!hydratedRef.current || timeline.length === 0) return;
    // A viewer's `/` command rows stay local: the server refuses a non-editor's transcript row (a dead letter), see `journalableTimeline`.
    const kept = journalableTimeline(timeline, canEdit);
    if (kept.length === 0) return;
    const state: BoardState = { board: { nodes, edges }, timeline: timelineToLocal(kept), viewport: viewportRef.current };
    void ensureBoardSession(state)
      .then((session) => session.appendMessages(state.timeline))
      .catch((error: unknown) => reportLocalFirstFailure('canvasTimelineAppend', error));
  // The board in `state` is only what `ensureBoardSession` creates a missing board from.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ensureBoardSession, hydratedRef, timeline, canEdit]);

  // A kept board off stage (or the last board held behind a full-screen route) is
  // not being looked at: it must not announce presence, nor keep the API awake.
  // Coming back on screen restarts the poll with its immediate tick.
  const onScreen = useBoardOnScreen();
  // The roster between presence ticks: each answer carries only the members whose
  // drawn presence changed (`lib/canvas/presenceDelta`). One per board.
  const presenceTracker = useMemo(() => createPresenceTracker<PresenceMember>(), []);
  useEffect(() => { presenceTracker.reset(); }, [presenceTracker, sessionId]);
  // The board this tab was refused a realtime-editor seat on (402 `realtime_editor_limit_reached`):
  // the wall opened once, and the poll stops asking so it does not reopen every tick.
  const realtimeRefusedRef = useRef<string | null>(null);

  // The board-reconcile poll. Its load reads the CURRENT selection, composer state
  // and follow target at call time (the hook holds the latest closure), so a click
  // or a keystroke no longer tears the timer down and fires a round-trip.
  usePolledResource(async (signal) => {
      if (realtimeRefusedRef.current === sessionId) return;
      try {
        // The cursor is STILL written here, on purpose. The relay is what makes a
        // pointer live; this row is what makes it survive a client with no socket at
        // all (a blocked WebSocket behind a corporate proxy) — such a client is both
        // seen by everyone and able to see everyone, exactly as before, because the
        // merge simply has no live entry to prefer. And it costs nothing: this tick
        // already UPDATEs the row for `lastSeenAt`, which is what makes a member
        // count as active, so dropping one column out of a write that happens anyway
        // would have bought staleness rather than saved a write.
        const relayed = liveSocketRef.current?.readyState === WebSocket.OPEN;
        const answer = await creationSessionsApi.presence(sessionId, { revision: revisionRef.current, viewport: viewportRef.current, cursor: cursorRef.current, selection: selectedIds, typing: isComposingPrompt, followingUserId, known: presenceTracker.known() });
        if (signal.aborted) return;
        const presence = { ...answer, members: presenceTracker.apply(answer) };
        const nextActiveIds = new Set(presence.members.map((member) => member.userId));
        if (activePresenceInitializedRef.current) {
          const joined = presence.members.find((member) => member.userId !== (presence.currentUserId || currentUserId) && !activeMemberIdsRef.current.has(member.userId));
          if (joined) setJoinedCollaborator(joined);
        } else activePresenceInitializedRef.current = true;
        activeMemberIdsRef.current = nextActiveIds;
        setMembers(presence.members);
        // Following is driven by the relay when it is up (see the follow effect);
        // this is the same move at poll speed for a client with no socket.
        const followed = relayed ? undefined : presence.members.find((member) => member.userId === followingUserId && member.viewport && typeof member.viewport.x === 'number' && typeof member.viewport.y === 'number' && typeof member.viewport.zoom === 'number');
        if (followed?.viewport) camera()?.show({ x: Number(followed.viewport.x), y: Number(followed.viewport.y), zoom: Number(followed.viewport.zoom) }, { duration: 350 });
        if (presence.currentUserId) setCurrentUserId(presence.currentUserId);
        // The poll's own revision is the cheap probe; whether the board may
        // actually be replaced — and what happens to the objects this build
        // cannot render — belongs to `AdoptRemoteBoard`.
        if (presence.revision <= revisionRef.current) return;
        await refreshFromServer(t('noticeUpdatedByCollaborator'));
      } catch (error) {
        if (isPlanLimitError(error) && error.code === 'realtime_editor_limit_reached') {
          realtimeRefusedRef.current = sessionId;
          return;
        }
        // Presence and polling are best-effort and local edits continue — but an online failure is a fact
        // (offline, the poll failing is the expected shape of the outage, not a report per tick).
        if (typeof navigator === 'undefined' || navigator.onLine !== false) reportLocalFirstFailure('canvasPresencePoll', error);
      }
  }, { intervalMs: 8_000, enabled: persistence === 'server' && serverReady && onScreen, restartKey: sessionId });

  useEffect(() => {
    if (!joinedCollaborator) return;
    const timer = window.setTimeout(() => setJoinedCollaborator(null), 4_500);
    return () => window.clearTimeout(timer);
  }, [joinedCollaborator, setJoinedCollaborator]);

  // The live socket reads the held timeline for its `after` cursor without
  // re-opening the socket every time a message lands.
  const timelineLatest = useLatestRef(timeline);
  useEffect(() => {
    if (persistence !== 'server' || !serverReady) return;
    const liveUrl = creationSessionsApi.liveUrl(sessionId);
    if (!liveUrl) { setRealtimeState('offline'); return; }
    let stopped = false;
    let socket: WebSocket | null = null;
    let attempted = false;
    const syncRevision = async (hint?: number) => {
      if (stopped) return;
      try {
        // `events` is this channel's cheap probe, exactly as the poll's payload is
        // the other channel's. Everything after it is the same act, and lives in
        // one place so the two doors cannot answer differently.
        const caughtUp = await creationSessionsApi.events(sessionId, revisionRef.current);
        if (Math.max(Number(hint || 0), Number(caughtUp.revision || 0)) <= revisionRef.current) return;
        await refreshFromServer(t('noticeUpdatedLive'));
      } catch (error) {
        // The presence reconciliation remains a durable fallback; the failure is still reported.
        if (typeof navigator === 'undefined' || navigator.onLine !== false) reportLocalFirstFailure('canvasLiveRevision', error);
      }
    };
    // Frames arrive in bursts (a Brain turn writes many rows, a drag saves many
    // revisions); each burst is ONE read, never two in flight. The hints carry the
    // highest revision / timeline id announced, so this client's own writes echoed
    // back cost nothing.
    let revisionHint = 0;
    const boardRefresh = createCoalescedRefresh(async () => {
      const hint = revisionHint;
      revisionHint = 0;
      if (hint && hint <= revisionRef.current) return;
      await syncRevision(hint);
    });
    let timelineHint = 0;
    const timelineRefresh = createCoalescedRefresh(async () => {
      const after = timelineCursor(timelineLatest.current);
      const hint = timelineHint;
      timelineHint = 0;
      if (hint && hint <= after) return;
      const rows = await fetchTimelineTail(sessionId, after);
      if (!stopped && rows.length) setTimeline((current) => mergeTimelineTail(current, rows));
    });
    const reconnector = createReconnector({
      baseMs: 1_000,
      maxMs: 15_000,
      onRetryScheduled: () => setRealtimeState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'),
      onGiveUp: () => setRealtimeState('offline'),
      connect: () => {
        setRealtimeState(attempted ? 'reconnecting' : 'connecting');
        attempted = true;
        const opened = openSocket(liveUrl);
        if (!opened) { reconnector.closed(); return; }
        socket = opened;
        opened.onopen = () => {
          reconnector.opened();
          setRealtimeState('online');
          // Publishing the socket is what arms `sendPresence`; until this runs, the
          // pointer keeps riding the presence poll.
          liveSocketRef.current = opened;
          void syncRevision();
        };
        opened.onmessage = (event) => {
          try {
            const frame = JSON.parse(String(event.data)) as { type?: string; revision?: number; lastId?: number; action?: string; peer?: { id?: string } };
            if (frame.type === 'canvas.changed') { revisionHint = Math.max(revisionHint, Number(frame.revision || 0)); boardRefresh.trigger(); }
            if (frame.type === 'timeline.changed') { timelineHint = Math.max(timelineHint, Number(frame.lastId || 0)); timelineRefresh.trigger(); }
            // A peer's pointer at pointer speed, and the `leave` that retires it. Relayed
            // frames are attributed by the SERVER (`userId`), never by the sender — see
            // `SessionRoomDO`; the folding is `useLivePresence`'s, shared with the guest room.
            receivePresence(frame);
          } catch { /* Ignore malformed relay frames. */ }
        };
        opened.onclose = (event) => {
          if (liveSocketRef.current === opened) liveSocketRef.current = null;
          if (socket === opened) socket = null;
          // Nobody's pointer is live while this client is deaf; the poll takes over.
          clearPresence();
          if (!stopped) reconnector.closed(event?.code);
        };
      },
    });
    reconnector.start();
    return () => {
      stopped = true;
      reconnector.stop();
      boardRefresh.cancel();
      timelineRefresh.cancel();
      liveSocketRef.current = null;
      // Drop the pending flush with the socket it was going to be written to.
      presenceRelay.dispose();
      socket?.close();
    };
  }, [clearPresence, liveSocketRef, persistence, presenceRelay, receivePresence, refreshFromServer, revisionRef, serverReady, sessionId, setRealtimeState, setTimeline, t, timelineLatest]);

  /**
   * Composing a prompt is presence too — the cursor label says so. It changes at
   * human speed, so it is sent on the state change rather than throttled per frame.
   */
  useEffect(() => {
    if (!presenceLive) return;
    sendPresence({ typing: isComposingPrompt });
  }, [isComposingPrompt, presenceLive, sendPresence]);

  /**
   * A Brain turn in flight is presence too. The run executes in THIS browser, so
   * without announcing it everyone else on the board saw an idle Brain for the
   * minutes a long turn takes. Re-sent on a heartbeat because a still requester
   * sends nothing else and would otherwise expire off their screens mid-run — the
   * same beat also reaches a collaborator who joins after the turn began.
   */
  const brainRun = thinking && brainRunStartedAt != null ? { startedAt: brainRunStartedAt } : null;
  useEffect(() => {
    if (!presenceLive) return;
    sendPresence({ brainRun });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `brainRun` is derived from the two deps below
  }, [brainRunStartedAt, presenceLive, sendPresence, thinking]);
  // The beat: only while a turn runs, in a background tab too (a requester who switched tabs is still working).
  usePolledResource(() => sendPresence({ brainRun }), {
    intervalMs: BRAIN_RUN_HEARTBEAT_MS,
    enabled: presenceLive && brainRun !== null,
    immediate: false,
    pauseWhenHidden: false,
    backoffOnError: false,
    restartKey: brainRunStartedAt,
  });
}
