/**
 * Putting a reconcile's board on screen — the read-in half of `useBoardOpen`.
 *
 * What a server read-in brings is shown only when nothing of this tab is in flight (`screenIdle`), the
 * session is rebased onto it, and the announced server revision is committed only once that board is
 * shown or known to be current. The refresh gate (`refreshGate`) holds a refresh back while the tab is
 * busy and keeps one that was refused after it passed. The open itself, the follow-the-store effect and
 * the session lifecycle stay in `useBoardOpen`; this module only owns the "apply a reconcile" sequence.
 */
import { type Dispatch, type RefObject, type SetStateAction, useCallback, useMemo, useRef, useState } from 'react';
import type { useTranslations } from 'next-intl';
import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import { normalizeChatMode } from '@/lib/brain';
import { useLatestCallback } from '@/hooks/useLatestCallback';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { getStudioRuntime, studioDestination, type StudioRuntime } from '@/lib/localFirst/studioRuntime';
import { hydrateBoardMedia } from '@/domains/canvas/infrastructure/localFirst/boardMediaUrls';
import { captureBoardConflicts, listBoardConflicts } from '@/domains/canvas/infrastructure/localFirst/boardConflicts';
import { reconcileBoard, type BoardOpenOptions, type ReconcileOutcome } from '@/domains/canvas/infrastructure/localFirst/boardOpen';
import { readBoard, type BoardReplica } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { isBoardAccepted } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import type { BoardHeader } from '@/domains/canvas/infrastructure/localFirst/boardHeader';
import type { BoardSession } from '@/domains/canvas/infrastructure/localFirst/boardSession';
import { BOARD_NOT_READABLE, createPullBoardSource } from '@/domains/canvas/infrastructure/localFirst/pullBoardSource';
import { storedTimelineOf } from '@/domains/canvas/infrastructure/localFirst/studioBoards';
import { boardSignature } from '@/domains/canvas/application/PersistCanvas';
import { noteSessionMerged } from '@/lib/canvas/mergedSession';
import { withoutBrainMirror } from '@/lib/canvasBrainMirror';
import { updateLocalCreationSession } from '@/lib/pendingWork';
import type { CanvasBoard } from '@/domains/canvas/domain/canvasBoard';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import type { CreationSessionCollaboration } from '@/lib/creationSessionCollaborationApi';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';
import { rejectedObjectKinds } from '../canvasBoardLoad';
import { timelineFromLocal } from '../localTimeline';
import { timelineOfStore } from './canvasTimelineTail';
import { createRefreshGate, isScreenIdle, REFRESH_REFUSED, type RefreshResult } from './refreshGate';
import { useLatestRef } from './useLatestRef';
import { useBoardProblemWriters } from '../worldBoard/boardProblems';
import type { Edge } from '@/domains/canvas/domain/boardGraph';

/**
 * Whether two board signatures (`JSON.stringify({ nodes, edges })`) are the same board once the Brain
 * object's live-turn mirror is set aside: the mirror moves on every tool call and is not an edit.
 */
function sameBoardIgnoringMirror(a: string, b: string): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(withoutBrainMirror(JSON.parse(a) as { nodes: { id: string; data?: object }[] })) === JSON.stringify(withoutBrainMirror(JSON.parse(b) as { nodes: { id: string; data?: object }[] }));
  } catch (error) {
    reportLocalFirstFailure('useBoardOpen.sameBoard', error);
    return false;
  }
}

/** What applying a reconcile did: put a board on screen, was refused for a write in flight (to be asked again), or had nothing to show. */
export type ApplyResult = 'shown' | typeof REFRESH_REFUSED | 'skipped';

/** What asking for the server's board came to. `refused`: this tab is busy, and the gate asks again. `offline`: the server did not give it. */
export type RefreshOutcome = 'reconciled' | 'offline' | typeof REFRESH_REFUSED;

export interface UseBoardReadInDeps {
  canEdit: boolean;
  commitRevision: (revision: number) => void;
  currentGraphRef: RefObject<string>;
  lastSavedGraphRef: RefObject<string>;
  persistence: 'local' | 'server';
  sessionId: string;
  boardSessionRef: RefObject<BoardSession | null>;
  /** The server revision a detail read announced, committed only once its board is shown (or found current). */
  pendingRevisionRef: RefObject<number | null>;
  applyServerDetailRef: RefObject<(detail: CreationSessionCollaboration, objectIds: Set<string>, placeViewport: boolean) => void>;
  /** What is known of the server's hold on this board (`useServerHold`). */
  setServerReady: (accepted: boolean) => void;
  noteServerGave: () => void;
  noteOpenFailed: (why: 'unreadable') => void;
  setSessionRole: Dispatch<SetStateAction<'viewer' | 'commenter' | 'editor' | 'runner' | 'owner'>>;
  setTitle: Dispatch<SetStateAction<string>>;
  setNodes: Dispatch<SetStateAction<CanvasObject[]>>;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  setTimeline: Dispatch<SetStateAction<CanvasTimelineMessage[]>>;
  setSessionMode_: Dispatch<SetStateAction<'chat' | 'work'>>;
  setBranchParentId: Dispatch<SetStateAction<string | null>>;
  setNotice: (text: string) => void;
  t: ReturnType<typeof useTranslations<'creationCanvas'>>;
}

export function useBoardReadIn({
  canEdit, commitRevision, currentGraphRef, lastSavedGraphRef, persistence, sessionId, boardSessionRef, pendingRevisionRef, applyServerDetailRef,
  setServerReady, noteServerGave, noteOpenFailed, setSessionRole, setTitle, setNodes, setEdges, setTimeline, setSessionMode_, setBranchParentId, setNotice, t,
}: UseBoardReadInDeps) {
  const problems = useBoardProblemWriters();
  /** The page's own copy of a board: `media:<id>` → the object URL of its bytes. */
  const renderable = useCallback((runtime: StudioRuntime, replica: BoardReplica, board = replica.board): Promise<CanvasBoard> =>
    hydrateBoardMedia(runtime.blobs, board, replica.media), []);

  /**
   * The board on screen has been reconciled with the server (the replica is current), so a stage read off it is not
   * stale. Owned HERE, set through {@link markReconciled} only: every applied reconcile reports it ({@link applyOutcome}),
   * and so do the open that seeds a board the device did not hold and the server accepting a board this device
   * created ({@link noteAccepted}). Keyed on the board: switching boards starts unreconciled, and a late mark for the
   * board left behind never counts for the next. A later offline read-in does not make what was reconciled stale.
   */
  const [reconciledBoard, setReconciledBoard] = useState<string | null>(null);
  const boardReconciled = reconciledBoard === sessionId;
  /** Nothing is wrong any more with how the board was opened: that notice goes here, and nowhere else. */
  const markReconciled = useCallback(() => { setReconciledBoard(sessionId); problems.openFailed(null); }, [problems, sessionId]);
  /** The board the open found on this device but NOT yet accepted by the server (created here, its create unsent). */
  const awaitingAcceptRef = useRef<string | null>(null);
  /**
   * The server has accepted this board's create. A board this device created and the server has just accepted IS the
   * server's board, so it is reconciled: no read-in follows (its own push moves no revision it does not already hold).
   * Only for a board the open found unaccepted; an accepted board opened offline still waits for a real read-in.
   */
  const noteAccepted = useCallback(() => {
    if (awaitingAcceptRef.current !== sessionId) return;
    awaitingAcceptRef.current = null;
    markReconciled();
  }, [markReconciled, sessionId]);

  /** The server, when this board has one and it is reachable — a board the server has never heard of has nothing to reconcile with. */
  const reconcileOptions = useCallback(async (runtime: StudioRuntime, replica: BoardReplica | undefined, placeViewport: boolean): Promise<BoardOpenOptions> => {
    const destination = studioDestination();
    const serverBacked = persistence === 'server' && (!replica || (destination.kind === 'bound' && await isBoardAccepted(runtime.store, sessionId, destination)));
    // No replica yet means the server is ASKED for the board, not that it holds it: its answer says that (`useBoardOpen`).
    if (replica) setServerReady(serverBacked);
    // A local draft too: signing in may send it while it is open.
    if (replica && !serverBacked) awaitingAcceptRef.current = sessionId;
    return {
      store: runtime.store,
      destination,
      ...(serverBacked ? { source: createPullBoardSource({
        transport: runtime.transport,
        destination,
        onDetail: (detail, ids) => applyServerDetailRef.current(detail, ids, placeViewport),
        onMerged: (into) => noteSessionMerged(sessionId, into),
        onSnapshot: (snapshot) => captureBoardConflicts(runtime.store, snapshot),
      }) } : {}),
      isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      // The read-in is a write of this board: it queues behind this tab's own commits, never beside them.
      exclusive: (work) => boardSessionRef.current?.exclusive(work) ?? work(),
    };
  }, [applyServerDetailRef, boardSessionRef, persistence, sessionId, setServerReady]);

  /**
   * Nothing of this tab is in flight: no commit running or queued, and the screen is what was last saved.
   * A server board may only be put on screen (and the session rebased onto it) when this holds - an
   * older board must never replace what the person, or the Brain, just changed.
   */
  const screenIdle = useCallback((): boolean => isScreenIdle({
    busy: boardSessionRef.current?.busy() === true,
    canEdit,
    screenIsSaved: () => sameBoardIgnoringMirror(currentGraphRef.current, lastSavedGraphRef.current),
  }), [boardSessionRef, canEdit, currentGraphRef, lastSavedGraphRef]);

  /** Record the revision the last detail read announced - only once its board is shown, or known to be what is shown. */
  const flushRevision = useCallback((): void => {
    const revision = pendingRevisionRef.current;
    pendingRevisionRef.current = null;
    if (revision !== null) commitRevision(revision);
  }, [commitRevision, pendingRevisionRef]);

  /** The header last shown. A read begun before a rename can finish after it: an older header never replaces this one. */
  const shownHeaderRef = useRef<BoardHeader | null>(null);
  /**
   * Put a board's name and mode on screen. They are not edits in progress, so this waits for no idle screen
   * and touches no object. With `whole` both are set; otherwise only what the STORE changed since the last
   * header, so an unrelated header write (the camera) leaves what a guest room put on screen.
   */
  const showHeader = useCallback((header: BoardHeader, whole = false): void => {
    const last = shownHeaderRef.current?.id === header.id ? shownHeaderRef.current : null;
    if (last && header.version < last.version) return;
    shownHeaderRef.current = header;
    if (whole || last?.payload.title !== header.payload.title) setTitle(header.payload.title ?? UNNAMED_SESSION);
    // The mode a person armed (a guest in the homepage composer) rides on the board itself.
    if (whole || last?.payload.mode !== header.payload.mode) setSessionMode_(normalizeChatMode(header.payload.mode));
  }, [setSessionMode_, setTitle]);

  /** Put a replica's board on screen — the whole of it, title and mode and transcript included. */
  const showReplica = useCallback((replica: BoardReplica, board: CanvasBoard): CanvasBoard => {
    const header = replica.header.payload;
    showHeader(replica.header, true);
    setNodes(board.nodes);
    setEdges(board.edges);
    setTimeline((current) => timelineOfStore(current, timelineFromLocal(storedTimelineOf(replica))));
    if (header.role) setSessionRole(header.role);
    if (header.branchParentId !== undefined) setBranchParentId(header.branchParentId);
    const rejected = replica.rejected.length ? t('objectsRejected', { count: replica.rejected.length, kinds: rejectedObjectKinds(replica.rejected) }) : null;
    if (rejected) setNotice(rejected);
    problems.rejected(rejected);
    if (replica.serverRevision !== undefined) commitRevision(replica.serverRevision);
    lastSavedGraphRef.current = boardSignature(board);
    currentGraphRef.current = lastSavedGraphRef.current;
    return board;
  }, [commitRevision, currentGraphRef, lastSavedGraphRef, problems, setBranchParentId, setEdges, setNodes, setNotice, setSessionRole, setTimeline, showHeader, t]);

  /**
   * The ONE place a store/server board replaces the screen: re-checked idle with nothing awaited between
   * the check and the replacement, so an edit or commit that started during the caller's reads wins.
   * Refused ⇒ nothing was rebased or shown; the store-follow path (or the gate) tries again once idle.
   */
  const showIfIdle = useCallback((replica: BoardReplica, board: CanvasBoard): CanvasBoard | typeof REFRESH_REFUSED => {
    if (!screenIdle()) return REFRESH_REFUSED;
    boardSessionRef.current?.rebase(replica);
    return showReplica(replica, board);
  }, [boardSessionRef, screenIdle, showReplica]);

  /** What a reconcile brought: the server's board (this device's unsent edits laid over it) replaces what is shown. */
  const showOutcome = useCallback(async (runtime: StudioRuntime, outcome: ReconcileOutcome, notice: string | null): Promise<ApplyResult> => {
    if (outcome.kind === 'offline' && outcome.error === BOARD_NOT_READABLE) {
      noteOpenFailed('unreadable');
      setSessionRole('viewer');
      await updateLocalCreationSession(sessionId, { role: 'viewer' });
    }
    if (outcome.kind === 'offline') {
      pendingRevisionRef.current = null;
      return 'skipped';
    }
    if (outcome.kind === 'current') {
      flushRevision();
      return 'skipped';
    }
    // Two writers touched the same object: the person's own value stays on screen until they choose
    // (the store holds the server's board; the follow path shows it once they have).
    if ((await listBoardConflicts(runtime.store, sessionId)).length > 0) {
      flushRevision();
      return 'skipped';
    }
    // Refused while this tab has writes in flight: the revision is NOT advanced, so the poll asks again.
    if (!screenIdle()) return REFRESH_REFUSED;
    const shown = await renderable(runtime, outcome.replica, outcome.rebased);
    const stored = await renderable(runtime, outcome.replica);
    // Re-checked after the reads above, with nothing awaited between it and the replacement: a commit or an edit
    // that started meanwhile wins, and the store-follow path puts the newer board up once the tab is idle.
    // The session diffs from what the STORE holds; the screen shows `shown`, and the next autosave writes any difference.
    if (showIfIdle(outcome.replica, shown) === REFRESH_REFUSED) return REFRESH_REFUSED;
    lastSavedGraphRef.current = boardSignature(stored);
    flushRevision();
    if (notice && outcome.rejected.length === 0) setNotice(notice);
    return 'shown';
  }, [flushRevision, lastSavedGraphRef, noteOpenFailed, pendingRevisionRef, renderable, screenIdle, sessionId, setNotice, setSessionRole, showIfIdle]);

  /**
   * THE apply of a reconcile, for the open and every later read-in alike: one that reached the server and was not
   * refused (a refused one is deferred, and reconciles when the gate applies it) leaves the board reconciled.
   */
  const applyOutcome = useCallback(async (runtime: StudioRuntime, outcome: ReconcileOutcome, notice: string | null): Promise<ApplyResult> => {
    if (outcome.kind !== 'offline') noteServerGave();
    const applied = await showOutcome(runtime, outcome, notice);
    if (outcome.kind !== 'offline' && applied !== REFRESH_REFUSED) markReconciled();
    return applied;
  }, [markReconciled, noteServerGave, showOutcome]);

  /**
   * The server has a newer board than the one on screen (the presence poll or the live room said
   * so): reconcile the replica with it and show the result. A refusal is silent on purpose — "your
   * unsent edits kept a newer board out" is not something to interrupt someone with: unsent edits are
   * rebased over the server's board, never refused. It is REPORTED to the gate, though, which keeps it.
   */
  const lastReadIn = useRef<Exclude<RefreshOutcome, typeof REFRESH_REFUSED>>('offline');
  const readInFromServer = useCallback(async (notice: string): Promise<RefreshResult> => {
    lastReadIn.current = 'offline';
    const runtime = await getStudioRuntime();
    if (!runtime) return undefined;
    const replica = await readBoard(runtime.store, sessionId);
    if (!replica) return undefined;
    const outcome = await reconcileBoard(await reconcileOptions(runtime, replica, false), sessionId, replica);
    const applied = await applyOutcome(runtime, outcome, notice);
    if (applied === REFRESH_REFUSED) return REFRESH_REFUSED;
    if (outcome.kind !== 'offline') lastReadIn.current = 'reconciled';
    return undefined;
  }, [applyOutcome, reconcileOptions, sessionId]);
  const readIn = useLatestCallback(readInFromServer);
  const isIdle = useLatestCallback(screenIdle);
  const screenIdleRef = useLatestRef(screenIdle);
  // OWN ECHO: every push this tab makes raises the server revision and the room announces it back. While
  // this tab has a commit running or queued, or an unsaved screen, the board on screen is newer than any
  // snapshot, so the refresh waits (`refreshGate`). Deferred, not dropped: the store-follow effect runs it
  // once the tab is idle, and the presence poll asks again because the revision was not advanced.
  // Unsent or HELD journal events never make it wait.
  const refreshGate = useMemo(() => createRefreshGate({
    isIdle,
    run: readIn,
    onError: (error) => reportLocalFirstFailure('useBoardOpen.deferredRefresh', error),
  }), [isIdle, readIn]);
  const refreshFromServer = useCallback(async (notice: string): Promise<RefreshOutcome> =>
    (await refreshGate.request(notice) ? lastReadIn.current : REFRESH_REFUSED), [refreshGate]);

  return { applyOutcome, boardReconciled, flushRevision, markReconciled, noteAccepted, reconcileOptions, refreshFromServer, refreshGate, renderable, screenIdleRef, showHeader, showIfIdle, showReplica };
}
