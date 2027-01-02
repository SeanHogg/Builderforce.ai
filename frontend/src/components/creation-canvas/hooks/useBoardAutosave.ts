import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { boardSignature } from '@/domains/canvas/application/PersistCanvas';
import type { BoardState } from '@/domains/canvas/infrastructure/localFirst/boardSession';
import { draftTouched, isUntouchedDraft, nothingOnBoard } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { offerWaitingSave } from '@/domains/canvas/infrastructure/localFirst/waitingSaves';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasRefsSlice } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { importSaveKey } from '../importActivity';
import { timelineToLocal } from '../localTimeline';
import { useBoardProblemWriters } from '../worldBoard/boardProblems';
import type { useBoardOpen } from './useBoardOpen';

interface PendingSave {
  /** Whether the board or its conversation is not as last saved. */
  changed: () => boolean;
  save: () => void;
}

/**
 * AUTOSAVE. Debounced 300ms behind the edit that triggered it; a dropped file's card, and then its content, is saved at once
 * (`importSaveKey`), because further edits keep resetting the debounce and a reload meanwhile would interrupt the import.
 * One path, whoever the person is and whatever the network is doing: the board is committed to the store through the open
 * `BoardSession` (a per-object diff and its journal events in ONE transaction) and the sync driver sends it when it can. A server that is
 * down is a held count, never a failed save. Here is only the SCHEDULING and the React state; the rest is `boardSession` / `boardCommit`.
 *
 * A save that still waits is made at once when the board goes (closed, left for another, or the page with it): the last edit is kept too. Each edit is
 * sent once: what was saved, or is being saved, is no longer waiting. A save that failed is said until one got through, with a retry.
 */
export function useBoardAutosave({ ensureBoardSession }: Pick<ReturnType<typeof useBoardOpen>, 'ensureBoardSession'>) {
  const { canEdit, sessionId } = useCanvasSessionFacts();
  const onScreen = useBoardOnScreen();
  const { nodes, edges } = useCanvasGraph();
  const { hydratedRef, lastSavedGraphRef, viewportRef } = useCanvasRefsSlice();
  const { timeline } = useSessionTimelineSlice();
  const { setNotice, noteSaveState } = useCanvasNoticeWriters();
  const { t } = useCanvasI18nSlice();
  const problems = useBoardProblemWriters();
  const savedImportsRef = useRef('');
  /** The conversation as last saved. The board's own is `lastSavedGraphRef`. */
  const savedTimelineRef = useRef<typeof timeline | null>(null);
  /** What the newest save under way is writing, until it is done. */
  const sending = useRef<{ graph: string; timeline: typeof timeline } | null>(null);
  /** The newest save to end failed. It may have been written all the same, so nothing is known to be saved until one gets through. */
  const unsure = useRef(false);
  /** Whether the newest save got through, once it is done. */
  const through = useRef<Promise<boolean>>(Promise.resolve(true));
  const waiting = useRef<PendingSave | null>(null);
  /** The save of what is on screen now, whether it waits, runs or is done. */
  const newest = useRef<PendingSave | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((was) => was + 1), []);

  useEffect(() => {
    if (!hydratedRef.current || !canEdit) return;
    const imports = importSaveKey(nodes);
    let signed: string | undefined;
    const signature = () => (signed ??= boardSignature({ nodes, edges }));
    // A draft only looked at is not stored. The first thing on it is its first save, which creates the board.
    if (isUntouchedDraft(sessionId)) {
      if (nothingOnBoard({ nodes, timeline })) {
        lastSavedGraphRef.current = signature();
        return;
      }
      draftTouched(sessionId);
    }
    const save = () => {
      waiting.current = null;
      savedImportsRef.current = imports;
      const sent = { graph: signature(), timeline };
      sending.current = sent;
      const ended = () => { if (sending.current === sent) sending.current = null; };
      noteSaveState();
      const state: BoardState = { board: { nodes, edges }, timeline: timelineToLocal(timeline), viewport: viewportRef.current };
      through.current = ensureBoardSession(state)
        .then((session) => session.commit(state))
        .then((result) => {
          ended();
          unsure.current = false;
          lastSavedGraphRef.current = sent.graph;
          savedTimelineRef.current = timeline;
          if (result.conflicts.length > 0) setNotice(t('noticeConflictsHeld', { count: result.conflicts.length }));
          noteSaveState();
          problems.saved(nodes.map(({ id }) => id));
          return true;
        })
        .catch((error: unknown) => {
          ended();
          unsure.current = true;
          reportLocalFirstFailure('canvasAutosave', error);
          // It waits again, for when the board goes, unless a later edit has taken its place.
          if (newest.current === pending) waiting.current = pending;
          const text = t('noticeSaveFailed');
          setNotice(text);
          problems.saveFailed({ text, retry });
          return false;
        });
    };
    // Against the save under way while there is one: an edit taken back meanwhile is an edit of what that save writes. After a save that
    // failed, an edit taken back is sent too: the session writes only what its store does not have, and the problem goes when that got through.
    const changed = () => {
      if (!sending.current && unsure.current) return true;
      const last = sending.current ?? { graph: lastSavedGraphRef.current, timeline: savedTimelineRef.current };
      return signature() !== last.graph || timeline !== last.timeline;
    };
    const pending = { changed, save };
    newest.current = pending;
    waiting.current = pending;
    // Not when the page's going saved it already, nor when the board was only drawn again: that is no edit.
    const handle = window.setTimeout(() => { if (waiting.current === pending && changed()) save(); }, imports === savedImportsRef.current ? 300 : 0);
    return () => { window.clearTimeout(handle); waiting.current = null; newest.current = null; };
  }, [attempt, ensureBoardSession, canEdit, edges, hydratedRef, lastSavedGraphRef, nodes, noteSaveState, problems, retry, sessionId, setNotice, t, timeline, viewportRef]);

  // A layout effect: it is undone before the passive ones, while the open board's session is still there to write through. Undone
  // for another board too (`ensureBoardSession` is one board's): what waits is the last edit of the one that goes. And when the board
  // leaves the screen, where it may stay open: its edit does not wait behind the session that is entered next.
  useLayoutEffect(() => {
    const flush = () => {
      const last = waiting.current;
      if (last?.changed()) last.save();
    };
    window.addEventListener('pagehide', flush);
    // And when the board is put away: a save after that would bring it back (`updateLocalCreationSession`).
    const stopOffering = offerWaitingSave(sessionId, () => { flush(); return through.current; });
    return () => { window.removeEventListener('pagehide', flush); stopOffering(); flush(); };
  }, [ensureBoardSession, onScreen, sessionId]);
}
