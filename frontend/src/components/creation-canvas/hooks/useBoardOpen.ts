/**
 * Opening the board and keeping what is on screen the board the store holds.
 *
 * ONE path (studio-local-first design §2): the board opens from the device's replica at once, and
 * when it has a server behind it the same open reconciles with that server in the background — the
 * replica is what is rendered, so a server that is down or a network that is gone never shows
 * "load failed" over a board the device holds. The reads and writes themselves are `boardOpen`,
 * `boardSession` and `boardCommit`; this hook only puts their results into React state.
 */
import { type Dispatch, type RefObject, type SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { useLatestRef } from './useLatestRef';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import { creationSessionsApi, type CreationSessionSummary } from '@/lib/builderforceApi';
import type { CreationSessionCollaboration } from '@/lib/creationSessionCollaborationApi';
import { faultText } from '@/lib/apiClient';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import type { Edge, ReactFlowInstance } from '@xyflow/react';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';
import { drainSessionBoardWrites } from '../sessionBoardWriters';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { getStudioRuntime, studioDestination } from '@/lib/localFirst/studioRuntime';
import { listBoardConflicts } from '@/domains/canvas/infrastructure/localFirst/boardConflicts';
import { reconcileBoard } from '@/domains/canvas/infrastructure/localFirst/boardOpen';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { isBoardAccepted } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { openBoardSession, setOnScreenBoard, onScreenBoardId, type BoardSession, type BoardState } from '@/domains/canvas/infrastructure/localFirst/boardSession';
import { awaitBoardCreated, updateLocalCreationSession, writeLocalCreationSession } from '@/lib/pendingWork';
import type { useTranslations } from 'next-intl';
import { useBoardReadIn } from './useBoardReadIn';

export interface UseBoardOpenDeps {
  /** Whether this person's edits are saved at all: a viewer's screen is never "unsaved". */
  canEdit: boolean;
  commitRevision: (revision: number) => void;
  currentGraphRef: RefObject<string>;
  flowRef: RefObject<ReactFlowInstance<CanvasObject, Edge> | null>;
  hydratedRef: RefObject<boolean>;
  lastSavedGraphRef: RefObject<string>;
  noteSaveState: () => void;
  /** Told ONCE, with the board as it loaded (local snapshot or server copy) — never on later edits.
   *  The loader is the one place that knows when "the board" stops meaning the starter. */
  onBoardLoaded: (nodes: readonly CanvasObject[]) => void;
  pendingViewportRef: RefObject<{ x: number; y: number; zoom: number; } | null>;
  persistence: 'local' | 'server';
  sessionId: string;
  sessionOpenCorrelationRef: RefObject<string>;
  setAllMembers: Dispatch<SetStateAction<{ userId: string; role: CreationSessionSummary['role']; displayName: string | null; avatarUrl?: string | null; lastSeenAt?: string; viewport?: Record<string, unknown>; cursor?: { x?: number; y?: number; } | null; selection?: string[]; typing?: boolean; watchState?: 'all' | 'mentions' | 'muted'; followingUserId?: string | null; }[]>>;
  setBranchParentId: Dispatch<SetStateAction<string | null>>;
  setCurrentUserId: Dispatch<SetStateAction<string | null>>;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  setLoadingSession: Dispatch<SetStateAction<boolean>>;
  setMembers: Dispatch<SetStateAction<{ userId: string; role: CreationSessionSummary['role']; displayName: string | null; avatarUrl?: string | null; lastSeenAt?: string; viewport?: Record<string, unknown>; cursor?: { x?: number; y?: number; } | null; selection?: string[]; typing?: boolean; watchState?: 'all' | 'mentions' | 'muted'; followingUserId?: string | null; }[]>>;
  setNodes: Dispatch<SetStateAction<CanvasObject[]>>;
  setNotice: (text: string) => void;
  setPersistedObjectIds: Dispatch<SetStateAction<Set<string>>>;
  setSelectedId: Dispatch<SetStateAction<string | null>>;
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
  setSessionMode_: Dispatch<SetStateAction<'chat' | 'work'>>;
  setSessionRole: Dispatch<SetStateAction<'viewer' | 'commenter' | 'editor' | 'runner' | 'owner'>>;
  setTimeline: Dispatch<SetStateAction<CanvasTimelineMessage[]>>;
  setTitle: Dispatch<SetStateAction<string>>;
  t: ReturnType<typeof useTranslations<'creationCanvas'>>;
  viewportRef: RefObject<{ x: number; y: number; zoom: number; }>;
}

export function useBoardOpen({ canEdit, commitRevision, currentGraphRef, flowRef, hydratedRef, lastSavedGraphRef, noteSaveState, onBoardLoaded, pendingViewportRef, persistence, sessionId, sessionOpenCorrelationRef, setAllMembers, setBranchParentId, setCurrentUserId, setEdges, setLoadingSession, setMembers, setNodes, setNotice, setPersistedObjectIds, setSelectedId, setSelectedIds, setSessionMode_, setSessionRole, setTimeline, setTitle, t, viewportRef }: UseBoardOpenDeps) {
  /**
   * The board AS LOADED is on screen — STATE, not `hydratedRef`, because something has to
   * re-render on it: the entry app (`useCanvasEntryApp`) may only decide "this board has no
   * app" about the loaded board, never about the starter seed that precedes it. Set in the
   * same commit as the loaded nodes, so the first render that sees `true` sees them too.
   */
  const [boardLoaded, setBoardLoaded] = useState(false);
  /** The server has this board (it was seeded from it, or has accepted it): server-only calls may be made. */
  const [serverReady, setServerReady] = useState(false);
  /** This tab's open board (`boardSession`): what autosave commits through. */
  const boardSessionRef = useRef<BoardSession | null>(null);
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
    // Kept with the replica: a viewer who opens this board offline must not be offered an editor's board.
    void updateLocalCreationSession(sessionId, { role: detail.role }).catch((error: unknown) => reportLocalFirstFailure('useBoardOpen.role', error));
    const camera = detail.personalViewport;
    if (placeViewport && camera && typeof camera.x === 'number' && typeof camera.y === 'number' && typeof camera.zoom === 'number') {
      const restored = { x: camera.x, y: camera.y, zoom: camera.zoom };
      viewportRef.current = restored;
      pendingViewportRef.current = restored;
      void flowRef.current?.setViewport(restored);
    }
    pendingRevisionRef.current = detail.session.canvasRevision ?? 1;
  }, [flowRef, pendingViewportRef, setAllMembers, setBranchParentId, setCurrentUserId, setMembers, setPersistedObjectIds, setSelectedId, setSelectedIds, setSessionRole, sessionId, viewportRef]);
  const applyServerDetailRef = useLatestRef(applyServerDetail);

  // Putting a reconcile's board on screen, and the gate that holds a refresh back while this tab is busy.
  const { applyOutcome, flushRevision, reconcileOptions, refreshFromServer, refreshGate, renderable, screenIdleRef, showIfIdle, showReplica } = useBoardReadIn({
    canEdit, commitRevision, currentGraphRef, lastSavedGraphRef, persistence, sessionId, boardSessionRef, pendingRevisionRef, applyServerDetailRef,
    setServerReady, setSessionRole, setTitle, setNodes, setEdges, setTimeline, setSessionMode_, setBranchParentId, setNotice, t,
  });

  useEffect(() => {
    let cancelled = false;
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
        // Durable or visible, never fake: nothing on screen may claim to be saved where it is not.
        setNotice(t('noticeStorageUnavailable'));
        setLoadingSession(false);
        return;
      }
      await awaitBoardCreated(sessionId);
      const replica = await readBoard(runtime.store, sessionId);
      if (cancelled) return;
      let hadViewport = false;
      if (replica) {
        // One synchronous block: the board, its title and the loaded flags land in the SAME render.
        const board = showReplica(replica, await renderable(runtime, replica));
        if (cancelled) return;
        const viewport = replica.header.payload.viewport;
        if (viewport) { hadViewport = true; viewportRef.current = viewport; pendingViewportRef.current = viewport; void flowRef.current?.setViewport(viewport); }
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
        const seeded = await readBoard(runtime.store, sessionId);
        if (cancelled || !seeded) return;
        const board = showReplica(seeded, await renderable(runtime, seeded));
        flushRevision();
        boardSessionRef.current?.dispose();
        boardSessionRef.current = openBoardSession(runtime.ctx, seeded);
        onBoardLoaded(board.nodes);
        setBoardLoaded(true);
        hydratedRef.current = true;
        trackActivity('creation_session_opened', { sessionId, metadata: { clientSurface: canvasSurface(), objectKinds: [...new Set(board.nodes.map((node) => node.data.kind))] } });
        record('succeeded');
        noteSaveState();
      } else if (persistence === 'local') {
        // A guest's board nobody has written yet (an id typed or bookmarked): the starter board stays.
        onBoardLoaded([]);
        setBoardLoaded(true);
        hydratedRef.current = true;
      } else {
        record('failed');
        // Never opened on this device and the server is out of reach: say so; nothing is on screen to lose.
        setNotice(faultText(outcome.kind === 'offline' && outcome.error ? new Error(outcome.error) : new Error('load'), t('noticeLoadSessionFailed')));
      }
      setLoadingSession(false);
    })().catch((error: unknown) => {
      reportLocalFirstFailure('useCanvasSession.open', error);
      record('failed');
      setNotice(faultText(error, t('noticeLoadSessionFailed')));
      setLoadingSession(false);
    });
    return () => { cancelled = true; boardSessionRef.current?.dispose(); boardSessionRef.current = null; };
  // The open runs once per board: its callbacks are read through refs or are stable setters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  /**
   * Another TAB of this browser changed this board (or the upload queue rewrote a url): the store is
   * the truth, so what is on screen follows it — but never over edits this tab has not written yet.
   */
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    let timer: number | undefined;
    void getStudioRuntime().then((runtime) => {
      if (cancelled || !runtime) return;
      unsubscribe = runtime.store.subscribe(() => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          // The server accepting the board is what makes its server-only calls (presence, live room) worth making.
          const destination = studioDestination();
          if (persistence === 'server' && destination.kind === 'bound') {
            void isBoardAccepted(runtime.store, sessionId, destination).then((accepted) => { if (accepted && !cancelled) setServerReady(true); })
              .catch((error: unknown) => reportLocalFirstFailure('useBoardOpen.accepted', error));
          }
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
            showIfIdle(replica, board);
          }).catch((error: unknown) => reportLocalFirstFailure('useCanvasSession.follow', error));
        }, 150);
      });
    });
    return () => { cancelled = true; window.clearTimeout(timer); unsubscribe?.(); };
  }, [persistence, refreshGate, renderable, screenIdleRef, sessionId, showIfIdle]);

  /**
   * The board this tab has open but the device does not hold yet — a create that failed, a room joiner's
   * first board, a link whose import failed. The first commit CREATES it (the old store wrote a board
   * whole on its first save), then the session takes over; a create that fails again is the caller's
   * to tell the person about.
   */
  const ensureBoardSession = useCallback(async (state: BoardState): Promise<BoardSession> => {
    const existing = boardSessionRef.current;
    if (existing) return existing;
    const runtime = await getStudioRuntime();
    if (!runtime) throw new Error('studio_storage_unavailable');
    await writeLocalCreationSession(sessionId, { nodes: state.board.nodes, edges: state.board.edges, timeline: state.timeline, ...(state.viewport ? { viewport: state.viewport } : {}) });
    const replica = await readBoard(runtime.store, sessionId);
    if (!replica) throw new Error('board_not_created');
    const session = boardSessionRef.current ?? openBoardSession(runtime.ctx, replica);
    boardSessionRef.current = session;
    return session;
  }, [sessionId]);

  return { boardLoaded, boardSessionRef, ensureBoardSession, refreshFromServer, serverReady };
}
