import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { rendersAppShell } from '@/lib/shellRouting';
import type { AssessmentMode } from '@/lib/academic/assessment';
import type { CanvasLens } from '@/lib/canvasLens';
import type { WorkspaceReading } from '@/lib/workspaceViews';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { recordedFailure } from '@/lib/reportError';
import { boardKey,boardsToRelease, type RetainedBoard } from './boardRetention';

/**
 * WHICH board is on the stage — shell state, so the board is no longer owned by
 * the route that happens to be on screen.
 *
 * The route used to BE the canvas: `/create/<id>` rendered `<CreationCanvas>`, so
 * every navigation unmounted the board and every return re-fetched and re-laid it
 * out. That is also why switching between canvas-like surfaces (create,
 * brainstorm, workflow authoring, and Builder) could never be a mode change — each
 * was a different component tree.
 *
 * Now the route only says WHAT should be on the stage; the shell decides where
 * the stage lives and keeps it mounted. See {@link CanvasStage}.
 */

export interface ActiveCanvas {
  sessionId: string;
  persistence: 'local' | 'server';
  /** Board object to focus on open (`?focus=`). */
  focusId: string | null;
  /** Which opening asked for `focusId`: another number ⇒ the same object was opened again, and is selected again. */
  focusRequest?: number;
  /** Open the share panel on arrival (`?share=1`). */
  shareOpen: boolean;
  /** Workspace presentation and explicit entry surface, if one was requested. */
  lens: CanvasLens;
  surface: CanvasSurfaceId | null;
  starter?: 'designer';
  reading?: WorkspaceReading;
  /** One-shot Brain prompt carried by a legacy creation deep link. */
  prompt: string | null;
  /** Arrive in presentation mode (`?present=1`). */
  present: boolean;
  /** Models explicitly selected for a prompt comparison launched from Marketplace. */
  modelComparisonIds: string[];
}

export interface ActiveCanvasValue {
  active: ActiveCanvas | null;
  /** Every board opened in this shell session. Each owns one mounted canvas. */
  opened: ActiveCanvas[];
  /**
   * True when THIS shell renders the stage — which is now every shell that
   * renders a canvas route, signed in or not. An anonymous board is a real
   * board and gets the real stage; see {@link shellHostsCanvasStage}.
   */
  stageHosted: boolean;
  /** A Brain turn or an agent's run is in flight on the board on stage (what `publishBusy` reported); false with none on stage. */
  busy: boolean;
  /** The same for one opened board, on stage or not; without an id, for any of them. Closing such a board ends its work. */
  works: (sessionId?: string) => boolean;
  /** Canonical project ids referenced by the board, published by the canvas. */
  projectIds: number[];
  /**
   * The strictest assessment being SAT on the board on stage, as that board published
   * it. Held here because every composer in the shell must obey it, not only the ones
   * drawn inside the board: a closed-book exam that the floating Brain could still
   * answer is not closed. Composers read it through `useAssistantGate`, which runs it
   * through THE evaluator. `open` when no board is on stage or nothing is being sat.
   */
  assessmentMode: AssessmentMode;
  open: (canvas: ActiveCanvas) => void;
  /** Put every board away — a project switch. */
  close: () => void;
  /**
   * Put ONE board away: its mounted instance (and whatever runtime it holds — an App
   * surface's preview, its polls) is released. The board itself is untouched; it is in
   * All sessions and opens again from there. Closing the board on stage leaves no board on it.
   */
  closeBoard: (board: RetainedBoard) => void;
  /** The session `closeBoard` put away last, until a board is opened: an address that still names it has nothing to show. */
  closedBoard: string | null;
  /** A board says whether a Brain turn or an agent's run is in flight on it — such a board is never released. */
  publishBusy: (sessionId: string, busy: boolean) => void;
  publishProjectIds: (sessionId: string, ids: number[]) => void;
  publishAssessmentMode: (sessionId: string, mode: AssessmentMode) => void;
}

const ActiveCanvasContext = createContext<ActiveCanvasValue | null>(null);

/**
 * Does the shell for this route host the persistent stage?
 *
 * Derived rather than reported by the stage on mount: a boolean that arrives one
 * commit late makes the route render the board for a frame and then hand it over,
 * which loads the same canvas twice.
 *
 * It is the SAME predicate that picks the chrome, so "which shell is on screen"
 * and "who owns the board" can never disagree — the guest canvas is hosted by the
 * operator shell exactly as a signed-in one is.
 */
export function shellHostsCanvasStage(pathname: string, isAuthenticated: boolean): boolean {
  return rendersAppShell(pathname, isAuthenticated);
}

export function ActiveCanvasProvider({
  children,
  stageHosted,
}: {
  children: React.ReactNode;
  stageHosted: boolean;
}) {
  const [active, setActive] = useState<ActiveCanvas | null>(null);
  const activeSessionId = active?.sessionId ?? null;
  // Readable outside React: the browser workforce's canvas port names the open board (`activeBoardSessionId`).
  // Loaded on demand: the tiny holder is read only by a workforce tool, so the root layout's static closure never carries it.
  useEffect(() => {
    void import('./activeBoardSessionId')
      .then((holder) => holder.publishActiveBoardSessionId(activeSessionId))
      .catch(recordedFailure('Publishing the open board for the workforce canvas port', undefined));
  }, [activeSessionId]);
  const [opened, setOpened] = useState<ActiveCanvas[]>([]);
  const [closedBoard, setClosedBoard] = useState<string | null>(null);
  const [projectIdsBySession, setProjectIdsBySession] = useState<Record<string, number[]>>({});
  const [assessmentModeBySession, setAssessmentModeBySession] = useState<Record<string, AssessmentMode>>({});
  const [busyBySession, setBusyBySession] = useState<Record<string, boolean>>({});
  /** When each kept board last left the stage (`boardRetention`). A ref: it decides, it never renders. */
  const leftAtRef = useRef(new Map<string, number>());
  const [retentionTick, setRetentionTick] = useState(0);

  const open = useCallback((canvas: ActiveCanvas) => {
    setClosedBoard(null);
    setActive((current) => {
      // Re-registering the SAME board (a re-render, a `?focus=` change landing on
      // the identical value) must not produce a new object — the stage keys on
      // this, and a fresh identity would remount the board it is meant to keep.
      if (
        current
        && current.sessionId === canvas.sessionId
        && current.persistence === canvas.persistence
        && current.focusId === canvas.focusId
        && current.focusRequest === canvas.focusRequest
        && current.shareOpen === canvas.shareOpen
        && current.lens === canvas.lens
        && current.surface === canvas.surface
        && current.starter === canvas.starter
        && current.reading === canvas.reading
        && current.prompt === canvas.prompt
        && current.present === canvas.present
        && current.modelComparisonIds.length === canvas.modelComparisonIds.length
        && current.modelComparisonIds.every((id, index) => id === canvas.modelComparisonIds[index])
      ) return current;
      return canvas;
    });
    setOpened((current) => {
      const index = current.findIndex((item) => item.sessionId === canvas.sessionId && item.persistence === canvas.persistence);
      if (index < 0) return [...current, canvas];
      const existing = current[index];
      if (existing === canvas) return current;
      const next = current.slice();
      next[index] = canvas;
      return next;
    });
  }, []);

  const close = useCallback(() => {
    setActive(null);
    setClosedBoard(null);
    setOpened([]);
    setProjectIdsBySession({});
    setAssessmentModeBySession({});
    setBusyBySession({});
    leftAtRef.current.clear();
  }, []);

  const closeBoard = useCallback((board: RetainedBoard) => {
    const key = boardKey(board);
    setActive((current) => (current && boardKey(current) === key ? null : current));
    setClosedBoard(board.sessionId);
    setOpened((current) => (current.some((item) => boardKey(item) === key) ? current.filter((item) => boardKey(item) !== key) : current));
    setBusyBySession((current) => (current[board.sessionId] ? { ...current, [board.sessionId]: false } : current));
    leftAtRef.current.delete(key);
  }, []);

  const works = useCallback(
    (sessionId?: string) => opened.some((board) => (sessionId === undefined || board.sessionId === sessionId) && busyBySession[board.sessionId] === true),
    [busyBySession, opened],
  );

  const publishBusy = useCallback((sessionId: string, busy: boolean) => {
    setBusyBySession((current) => (Boolean(current[sessionId]) === busy ? current : { ...current, [sessionId]: busy }));
  }, []);

  // The board that just left the stage starts its idle clock; the one arriving stops its.
  const activeKey = active ? boardKey(active) : null;
  const priorActiveKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const prior = priorActiveKeyRef.current;
    if (prior === activeKey) return;
    if (prior) leftAtRef.current.set(prior, Date.now());
    if (activeKey) leftAtRef.current.delete(activeKey);
    priorActiveKeyRef.current = activeKey;
  }, [activeKey]);

  // THE BOUND. Kept boards past `KEPT_BOARD_CAP` are released once releasing one loses
  // nothing; one not yet releasable is checked again the moment it becomes so.
  useEffect(() => {
    const decision = boardsToRelease(opened, { activeKey, leftAt: leftAtRef.current, busy: busyBySession, now: Date.now() });
    if (decision.release.length) {
      const released = new Set(decision.release);
      for (const key of released) leftAtRef.current.delete(key);
      setOpened((current) => current.filter((item) => !released.has(boardKey(item))));
      return;
    }
    if (decision.recheckAt == null) return;
    const timer = window.setTimeout(() => setRetentionTick((tick) => tick + 1), Math.max(0, decision.recheckAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [activeKey, busyBySession, opened, retentionTick]);

  const publishProjectIds = useCallback((sessionId: string, ids: number[]) => {
    setProjectIdsBySession((current) => {
      const prior = current[sessionId] ?? [];
      if (prior.length === ids.length && prior.every((id, index) => id === ids[index])) return current;
      return { ...current, [sessionId]: ids };
    });
  }, []);

  const publishAssessmentMode = useCallback((sessionId: string, mode: AssessmentMode) => {
    setAssessmentModeBySession((current) => (current[sessionId] === mode ? current : { ...current, [sessionId]: mode }));
  }, []);

  const projectIds = active ? (projectIdsBySession[active.sessionId] ?? []) : [];
  const busy = active ? Boolean(busyBySession[active.sessionId]) : false;
  const assessmentMode: AssessmentMode = active ? (assessmentModeBySession[active.sessionId] ?? 'open') : 'open';

  /**
   * Once this shell HAS a board, it keeps hosting it.
   *
   * The prop answers "does this route put a board on the stage", which is the
   * right question on arrival and the wrong one afterwards: navigating to a
   * panel destination makes it false, and a stage that stops being hosted is a
   * board that unmounts — for a guest, permanently, because an anonymous board
   * lives in memory. `rendersOperatorShell` is the matching half on the chrome
   * side; these two must agree or the board is mounted twice or not at all.
   */
  const hosted = stageHosted || active != null;

  const value = useMemo<ActiveCanvasValue>(
    () => ({ active, opened, stageHosted: hosted, busy, works, projectIds, assessmentMode, open, close, closeBoard, closedBoard, publishBusy, publishProjectIds, publishAssessmentMode }),
    [active, assessmentMode, busy, close, closeBoard, closedBoard, hosted, open, opened, projectIds, publishAssessmentMode, publishBusy, publishProjectIds, works],
  );

  return <ActiveCanvasContext.Provider value={value}>{children}</ActiveCanvasContext.Provider>;
}

/** Non-throwing: the embed tree and the marketing shell have no stage. */
export function useOptionalActiveCanvas(): ActiveCanvasValue | null {
  return useContext(ActiveCanvasContext);
}
