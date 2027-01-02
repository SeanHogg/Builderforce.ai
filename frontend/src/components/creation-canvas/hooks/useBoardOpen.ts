/**
 * Opening the board and keeping what is on screen the board the store holds.
 *
 * ONE path (studio-local-first design §2): the board opens from the device's replica at once, and
 * when it has a server behind it the same open reconciles with that server in the background — the
 * replica is what is rendered, so a server that is down or a network that is gone never shows
 * "load failed" over a board the device holds. The reads and writes themselves are `boardOpen`,
 * `boardSession` and `boardCommit`; this hook only puts their results into React state.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import { useLatestRef } from './useLatestRef';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import { creationSessionsApi } from '@/lib/builderforceApi';
import type { CreationSessionCollaboration } from '@/lib/creationSessionCollaborationApi';
import { faultText } from '@/lib/apiClient';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { useCanvasBranchingSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasRefsSlice, useCanvasSelection, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasRuntimeState } from '../canvasRuntimeState';
import { useCanvasSessionControls, useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionObjectsSlice, useSessionProposalsSlice, useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { drainSessionBoardWrites } from '../sessionBoardWriters';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { getStudioRuntime, retryStudioRuntime, studioDestination, type StudioRuntime } from '@/lib/localFirst/studioRuntime';
import { useStudioBoots } from '@/lib/localFirst/useStudioBoots';
import { listBoardConflicts } from '@/domains/canvas/infrastructure/localFirst/boardConflicts';
import { reconcileBoard } from '@/domains/canvas/infrastructure/localFirst/boardOpen';
import { readBoardHeader, touchesHeader } from '@/domains/canvas/infrastructure/localFirst/boardHeader';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { draftTouched, isHostDraft, isUntouchedDraft } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { keepDraft } from '@/domains/canvas/infrastructure/localFirst/putAwayDrafts';
import { boardSignature } from '@/domains/canvas/application/PersistCanvas';
import { storedCameraOf } from '@/domains/canvas/infrastructure/localFirst/boardCamera';
import type { BoardViewport } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { isBoardAccepted } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { openBoardSession, setOnScreenBoard, onScreenBoardId, type BoardSession, type BoardState } from '@/domains/canvas/infrastructure/localFirst/boardSession';
import { awaitBoardCreated, updateLocalCreationSession, writeLocalCreationSession } from '@/lib/pendingWork';
import { BOARD_NOT_READABLE } from '@/domains/canvas/infrastructure/localFirst/pullBoardSource';
import { useBoardReadIn } from './useBoardReadIn';
import { useAskAgainWhenUnreadable, useReopenWhenReachable } from './useReopenWhenReachable';
import { useServerHold } from './useServerHold';
import { useBoardProblemWriters } from '../worldBoard/boardProblems';

export function useBoardOpen() {
  // The board, the session and the runtime's state are read, not carried. `canEdit`: whether this person's edits are saved at all — a viewer's screen is never "unsaved".
  const { sessionId, persistence, canEdit } = useCanvasSessionFacts();
  const { setRole: setSessionRole } = useCanvasSessionControls();
  const { t } = useCanvasI18nSlice();
  const { setNotice, noteSaveState } = useCanvasNoticeWriters();
  const { setNodesOnScreen: setNodes, setEdgesOnScreen: setEdges } = useCanvasGraph();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { commitRevision, currentGraphRef, hydratedRef, lastSavedGraphRef, pendingViewportRef, sessionOpenCorrelationRef, viewportRef } = useCanvasRefsSlice();
  const { setTitle, setCameraStored } = useCanvasViewSlice();
  const { setBranchParentId } = useCanvasBranchingSlice();
  /** Told ONCE, with the board as it loaded (local snapshot or server copy) — never on later edits. The loader is the one place that knows when "the board" stops meaning the starter. */
  const { settleLoadedPhase: onBoardLoaded } = useCanvasSurfaceSlice();
  const { setTimelineOnScreen: setTimeline } = useSessionTimelineSlice();
  const { setSessionMode_ } = useSessionProposalsSlice();
  const { setPersistedObjectIds } = useSessionObjectsSlice();
  const { setAllMembers, setCurrentUserId, setLoadingSession, setMembers } = useCanvasRuntimeState();
  /**
   * The board AS LOADED is on screen — STATE, not `hydratedRef`, because something has to
   * re-render on it: the entry app (`useCanvasEntryApp`) may only decide "this board has no
   * app" about the loaded board, never about the starter seed that precedes it. Set in the
   * same commit as the loaded nodes, so the first render that sees `true` sees them too.
   */
  const [boardLoaded, setBoardLoaded] = useState(false);
  /** Whether the server has this board (it was seeded from it, or has accepted it), or why not. Held: server-only calls may be made. */
  const { serverHold, setServerReady, noteServerGave, noteOpenFailed } = useServerHold(sessionId);
  const serverReady = serverHold === 'held';
  const [serverRoleResolved, setServerRoleResolved] = useState(false);
  /** This tab's open board (`boardSession`): what autosave commits through. */
  const boardSessionRef = useRef<BoardSession | null>(null);
  /** The board this canvas is on; null once it is closed. */
  const openBoardRef = useRef<string | null>(null);
  useEffect(() => {
    openBoardRef.current = sessionId;
    return () => { openBoardRef.current = null; };
  }, [sessionId]);
  /**
   * The server revision a detail read announced, committed only once that board is actually SHOWN (or
   * found current): a refused read-in must leave the revision behind so the poll asks again.
   */
  const pendingRevisionRef = useRef<number | null>(null);
  /**
   * A turn that outlived an earlier instance of this board wrote while no board was on
   * screen (`sessionBoardWriters`). Replayed only once the load has COMMITTED, so it lands
   * on top of the loaded board instead of being overwritten by it, and the next autosave
   * keeps it.
   */
  useEffect(() => { if (boardLoaded) drainSessionBoardWrites(sessionId); }, [boardLoaded, sessionId]);

  // Media added through a bare `File` (`storeCanvasMedia`) belongs to the board the person is looking at.
  const onScreen = useBoardOnScreen();
  useEffect(() => {
    if (!onScreen) return undefined;
    setOnScreenBoard(sessionId);
    return () => { if (onScreenBoardId() === sessionId) setOnScreenBoard(null); };
  }, [onScreen, sessionId]);

  /**
   * Hand the World the camera the board was left with: THE writer, for this device's copy and the server's alike. The World takes
   * it from the ref once its ground is there (`useWorldCamera`); the state tells a World that already is.
   */
  const placeStoredCamera = useCallback((camera: BoardViewport) => {
    viewportRef.current = camera;
    pendingViewportRef.current = camera;
    setCameraStored(true);
  }, [pendingViewportRef, setCameraStored, viewportRef]);

  /** The server's facts about this SESSION (role, roster, personal camera) — not board records. */
  const applyServerDetail = useCallback((detail: CreationSessionCollaboration, objectIds: Set<string>, placeViewport: boolean) => {
    setBranchParentId(detail.session.branchParentSessionId ?? null);
    setPersistedObjectIds(objectIds);
    setMembers(detail.members);
    setAllMembers(detail.members);
    setCurrentUserId(detail.currentUserId || null);
    const personalSelection = detail.members.find((member) => member.userId === detail.currentUserId)?.selection?.filter((id) => objectIds.has(id)) ?? [];
    setSelectedIds(personalSelection);
    setSelectedId(personalSelection.length === 1 ? personalSelection[0]! : null);
    setSessionRole(detail.role);
    setServerRoleResolved(true);
    // Kept with the replica: a viewer who opens this board offline must not be offered an editor's board.
    void updateLocalCreationSession(sessionId, { role: detail.role }).catch((error: unknown) => reportLocalFirstFailure('useBoardOpen.role', error));
    const camera = storedCameraOf(detail.personalViewport);
    if (placeViewport && camera) placeStoredCamera(camera);
    pendingRevisionRef.current = detail.session.canvasRevision ?? 1;
  }, [placeStoredCamera, setAllMembers, setBranchParentId, setCurrentUserId, setMembers, setPersistedObjectIds, setSelectedId, setSelectedIds, setSessionRole, sessionId]);
  const applyServerDetailRef = useLatestRef(applyServerDetail);

  // Putting a reconcile's board on screen, and the gate that holds a refresh back while this tab is busy.
  const { applyOutcome, boardReconciled, flushRevision, markReconciled, noteAccepted, reconcileOptions, refreshFromServer, refreshGate, renderable, screenIdleRef, showHeader, showIfIdle, showReplica } = useBoardReadIn({
    canEdit, commitRevision, currentGraphRef, lastSavedGraphRef, persistence, sessionId, boardSessionRef, pendingRevisionRef, applyServerDetailRef,
    setServerReady, noteServerGave, noteOpenFailed, setSessionRole, setTitle, setNodes, setEdges, setTimeline, setSessionMode_, setBranchParentId, setNotice, t,
  });

  const problems = useBoardProblemWriters();
  const [openAttempt, setOpenAttempt] = useState(0);
  const openAgain = useCallback(() => { setLoadingSession(true); setOpenAttempt((was) => was + 1); }, [setLoadingSession]);
  const asking = {
    sessionId, optionsFor: (runtime: StudioRuntime) => reconcileOptions(runtime, undefined, false),
    // A board made here meanwhile stays as it is on screen.
    reopen: () => { if (!boardSessionRef.current) openAgain(); },
  };
  const reopenWhenReachable = useReopenWhenReachable(asking);
  useAskAgainWhenUnreadable({
    ...asking, unreadable: persistence === 'server' && serverHold === 'unreadable' && onScreen,
    refresh: async () => {
      if (!boardSessionRef.current) return false;
      await refreshFromServer(t('noticeUpdatedLive'));
      return true;
    },
  });

  // A host's draft starts empty: neither the demo nor the board that was open before it is the person's. Before it is painted.
  useLayoutEffect(() => {
    if (!isHostDraft(sessionId)) return;
    setNodes([]);
    setEdges([]);
    setTimeline([]);
    setTitle(UNNAMED_SESSION);
  }, [sessionId, setEdges, setNodes, setTimeline, setTitle]);
  // Nothing was put on this draft, and its board is a workspace's now (another panel had it, and its work): read it there.
  useEffect(() => {
    if (persistence === 'server' && boardLoaded && isUntouchedDraft(sessionId)) openAgain();
  }, [boardLoaded, openAgain, persistence, sessionId]);

  useEffect(() => {
    let cancelled = false;
    let stopWaiting: (() => void) | undefined;
    let letGo: (() => void) | undefined;
    /** The device's store has the board: an open that fails now fails on this device, and asking the server again cannot mend it. */
    let onDevice = false;
    /** The server could not be asked for a board this device does not hold. */
    const unreachable = () => { noteOpenFailed('unreachable'); stopWaiting = reopenWhenReachable(); };
    problems.opening();
    /** Said in the pill and, until it is put right, in the World with a way to try again. */
    const failed = (text: string, retry: () => void = openAgain) => { setNotice(text); problems.openFailed({ text, retry }); };
    const openedAt = performance.now();
    // Telemetry about the SERVER's answer: only when the server was asked and the network is up — an
    // offline open is not an outage worth a request, or a report, per board.
    const record = (phase: 'succeeded' | 'failed') => {
      if (persistence !== 'server' || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      void creationSessionsApi.recordOutcome(sessionId, { correlationId: sessionOpenCorrelationRef.current, action: 'session.open', phase, durationMs: performance.now() - openedAt })
        .catch((error: unknown) => reportLocalFirstFailure('useCanvasSession.recordOutcome', error));
    };
    void (async () => {
      const runtime = await getStudioRuntime();
      if (cancelled) return;
      if (!runtime) {
        noteOpenFailed('unopened');
        // Durable or visible, never fake: nothing on screen may claim to be saved where it is not.
        failed(t('noticeStorageUnavailable'), () => { void retryStudioRuntime().then(openAgain, (error: unknown) => reportLocalFirstFailure('useBoardOpen.storage', error)); });
        setLoadingSession(false);
        return;
      }
      await awaitBoardCreated(sessionId);
      // Before it is read: a draft that was put away is not deleted under who has it open. Without the lock it opens all the same.
      letGo = await keepDraft(sessionId).catch((error: unknown) => { reportLocalFirstFailure('useBoardOpen.keepDraft', error); return undefined; });
      if (cancelled) { letGo?.(); return; }
      const replica = await readBoard(runtime.store, sessionId);
      if (cancelled) return;
      onDevice = replica !== undefined;
      let hadViewport = false;
      if (replica) {
        // One synchronous block: the board, its title and the loaded flags land in the SAME render.
        const board = showReplica(replica, await renderable(runtime, replica));
        if (cancelled) return;
        const camera = storedCameraOf(replica.header.payload.viewport);
        if (camera) { hadViewport = true; placeStoredCamera(camera); }
        boardSessionRef.current?.dispose();
        boardSessionRef.current = openBoardSession(runtime.ctx, replica);
        onBoardLoaded(board.nodes);
        setBoardLoaded(true);
        hydratedRef.current = true;
        setLoadingSession(false);
        trackActivity('creation_session_opened', { sessionId, metadata: { clientSurface: canvasSurface(), persistence } });
        noteSaveState();
      }
      const outcome = await reconcileBoard(await reconcileOptions(runtime, replica, !hadViewport), sessionId, replica);
      if (cancelled) return;
      if (replica) {
        await applyOutcome(runtime, outcome, null);
        if (outcome.kind !== 'offline') record('succeeded');
        return;
      }
      if (outcome.kind === 'seeded') {
        // First open of a server board on this device: it is seeded into the store, then shown.
        onDevice = true;
        const seeded = await readBoard(runtime.store, sessionId);
        if (cancelled || !seeded) return;
        noteServerGave();
        draftTouched(sessionId);
        const board = showReplica(seeded, await renderable(runtime, seeded));
        flushRevision();
        boardSessionRef.current?.dispose();
        boardSessionRef.current = openBoardSession(runtime.ctx, seeded);
        onBoardLoaded(board.nodes);
        setBoardLoaded(true);
        hydratedRef.current = true;
        trackActivity('creation_session_opened', { sessionId, metadata: { clientSurface: canvasSurface(), objectKinds: [...new Set(board.nodes.map((node) => node.data.kind))] } });
        record('succeeded');
        // Seeded from the server and shown: reconciled, though not through `applyOutcome`.
        markReconciled();
        noteSaveState();
      } else if (persistence === 'local') {
        // A guest's board nobody has written yet (an id typed or bookmarked): the starter board stays. A host's draft is empty, and stored
        // once something is on it (`useBoardAutosave`).
        if (isUntouchedDraft(sessionId)) lastSavedGraphRef.current = boardSignature({ nodes: [], edges: [] });
        onBoardLoaded([]);
        setBoardLoaded(true);
        hydratedRef.current = true;
      } else {
        record('failed');
        // Never opened on this device, and the server is out of reach or does not give this person the board: say so; nothing is on
        // screen to lose. The reconcile names its own outcomes with a code (`board_not_readable`), which is not a sentence to show.
        const reason = outcome.kind === 'offline' ? outcome.error : undefined;
        if (reason === BOARD_NOT_READABLE) noteOpenFailed('unreadable');
        else unreachable();
        failed(reason && !/^[a-z_]+$/.test(reason) ? faultText(new Error(reason), t('noticeLoadSessionFailed')) : t('noticeLoadSessionFailed'));
      }
      setLoadingSession(false);
    })().catch((error: unknown) => {
      reportLocalFirstFailure('useCanvasSession.open', error);
      if (cancelled) return;
      record('failed');
      if (persistence === 'server' && !boardSessionRef.current) {
        if (onDevice) noteOpenFailed('unopened');
        else unreachable();
      }
      // The device's copy is on screen, perhaps worked on already: only what the server has is asked for again.
      failed(faultText(error, t('noticeLoadSessionFailed')), boardSessionRef.current ? () => {
        // Being reconciled is what ends it (`markReconciled`), now or once a refused read-in is let in. Anything else is said again.
        const still = () => setNotice(t('noticeLoadSessionFailed'));
        void refreshFromServer(t('noticeUpdatedLive')).then((outcome) => { if (outcome !== 'reconciled') still(); }, (again: unknown) => {
          reportLocalFirstFailure('useBoardOpen.retry', again);
          still();
        });
      } : openAgain);
      setLoadingSession(false);
    });
    return () => { cancelled = true; stopWaiting?.(); letGo?.(); boardSessionRef.current?.dispose(); boardSessionRef.current = null; };
  // The open runs once per board, and again with each `openAgain` (the person's "Try again", the server answering at last, an untouched
  // draft whose board is a workspace's now): its callbacks are read through refs or are stable setters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, openAttempt]);

  // Read through a ref: the follow below must not start over, and drop a change it was about to read, when a permission resolves.
  const showIfIdleRef = useLatestRef(showIfIdle);
  const boots = useStudioBoots();
  /** This board was opened as one of this device alone, whatever it is called since. */
  const wasLocalRef = useRef(persistence === 'local');
  /**
   * Another TAB of this browser changed this board (or the upload queue rewrote a url): the store is
   * the truth, so what is on screen follows it — but never over edits this tab has not written yet. The
   * header (a rename from the rail, say) is one record and no edit of this screen: it is followed at once.
   */
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    let timer: number | undefined;
    /** The header was written since it was last read. */
    let headerMoved = false;
    // The server accepting the board is what makes its server-only calls (presence, live room) worth making.
    const checkAccepted = (runtime: StudioRuntime) => {
      const destination = studioDestination();
      if (persistence !== 'server' || destination.kind !== 'bound') return;
      void isBoardAccepted(runtime.store, sessionId, destination).then((accepted) => { if (accepted && !cancelled) { setServerReady(true); noteAccepted(); } })
        .catch((error: unknown) => reportLocalFirstFailure('useBoardOpen.accepted', error));
    };
    void getStudioRuntime().then((runtime) => {
      if (cancelled || !runtime) return;
      // A draft the workspace took while it was on screen: it was accepted before this board was called a saved one.
      if (wasLocalRef.current) checkAccepted(runtime);
      unsubscribe = runtime.store.subscribe((change) => {
        headerMoved ||= touchesHeader(change, sessionId);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          if (headerMoved) {
            headerMoved = false;
            void readBoardHeader(runtime.store, sessionId).then((header) => { if (header && !cancelled) showHeader(header); })
              .catch((error: unknown) => reportLocalFirstFailure('useBoardOpen.header', error));
          }
          checkAccepted(runtime);
          const session = boardSessionRef.current;
          if (!session || !screenIdleRef.current()) return;
          // The tab went idle (a push was acknowledged, an edit saved): the refresh that was held back runs now.
          if (refreshGate.flushIfIdle()) return;
          void readBoard(runtime.store, sessionId).then(async (replica) => {
            if (cancelled || !replica || !session.changedExternally(replica)) return;
            if ((await listBoardConflicts(runtime.store, sessionId)).length > 0) return;
            const board = await renderable(runtime, replica);
            // Idle is re-checked AFTER the awaits, with none between it and the replacement; refused ⇒ the
            // next store event (the edit's save / the push ack) re-runs this follow, since the store still differs.
            showIfIdleRef.current(replica, board);
          }).catch((error: unknown) => reportLocalFirstFailure('useCanvasSession.follow', error));
        }, 150);
      });
    });
    return () => { cancelled = true; window.clearTimeout(timer); unsubscribe?.(); };
  }, [boots, noteAccepted, persistence, refreshGate, renderable, screenIdleRef, sessionId, showHeader, showIfIdleRef]);

  /**
   * The board this tab has open but the device does not hold yet — a create that failed, a room joiner's
   * first board, a link whose import failed. The first commit CREATES it, then the session takes over. A save
   * made meanwhile waits for that same session and commits its own state to it, in turn, also when the board
   * closed in between. A create that fails is each caller's to tell the person about; the next one tries again.
   */
  const ensureBoardSession = useMemo(() => {
    let opening: Promise<BoardSession> | null = null;
    const create = async (state: BoardState): Promise<BoardSession> => {
      const runtime = await getStudioRuntime();
      if (!runtime) throw new Error('studio_storage_unavailable');
      await writeLocalCreationSession(sessionId, { nodes: state.board.nodes, edges: state.board.edges, timeline: state.timeline, ...(state.viewport ? { viewport: state.viewport } : {}) });
      const replica = await readBoard(runtime.store, sessionId);
      if (!replica) throw new Error('board_not_created');
      // The board closed meanwhile: its last write still goes through, and nothing is left open behind it.
      if (openBoardRef.current !== sessionId) return openBoardSession(runtime.ctx, replica, false);
      const session = boardSessionRef.current ?? openBoardSession(runtime.ctx, replica);
      boardSessionRef.current = session;
      return session;
    };
    return async (state: BoardState): Promise<BoardSession> => {
      if (boardSessionRef.current) return boardSessionRef.current;
      opening ??= create(state).finally(() => { opening = null; });
      return opening;
    };
  }, [sessionId]);

  return { boardLoaded, boardReconciled, boardSessionRef, ensureBoardSession, refreshFromServer, serverHold, serverReady, serverRoleResolved: serverReady && serverRoleResolved };
}
