/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useEffect, useMemo } from 'react';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { useCanvasI18nSlice, useCanvasNoticeWriters } from '../canvasBoardSlices';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { useLatestRef } from '../hooks/useLatestRef';
import { redoBuild, redoIsBoards, setHistoryPorts, undoBuild, undoIsBoards, type BoardHistory } from './buildHistory';
import { buildState, sayInBuild } from './worldBuildStore';

/**
 * ONE UNDO FOR THE PERSON: the board's own steps and Build's, whichever came last, behind the same buttons and keys (`buildHistory`).
 * `undo` and `redo` are the board's own. What was taken back is told in the canvas's one notice line, and so is why a step could not
 * be once Build is left (while it is on, its own line says it). A board that is not on screen keeps to its own steps.
 */
export function useOneHistory({ undo, redo }: Pick<BoardHistory, 'undo' | 'redo'>): Pick<BoardHistory, 'undo' | 'redo'> {
  const { lastStep, undoStackRef, redoStackRef, storePendingStepRef } = useCanvasActionHistory();
  const { setNotice } = useCanvasNoticeWriters();
  const { t } = useCanvasI18nSlice();
  const onScreen = useBoardOnScreen();
  const own = useLatestRef({ undo, redo });

  useEffect(() => {
    if (!onScreen) return undefined;
    setHistoryPorts({ board: {
      // Counted with the change that has not settled yet. Asking whether there is one at all leaves that change waiting.
      get step() { return lastStep(); },
      get canUndo() { return undoStackRef.current.length > 0 || storePendingStepRef.current !== null; },
      get canRedo() { return redoStackRef.current.length > 0; },
      undo: () => own.current.undo(),
      redo: () => own.current.redo(),
      forgetRedo: () => { redoStackRef.current = []; },
    } });
    return () => setHistoryPorts({ board: null });
  }, [lastStep, onScreen, own, redoStackRef, storePendingStepRef, undoStackRef]);

  return useMemo(() => {
    const step = async (act: () => Promise<boolean>, done: string) => {
      // What was said of an older step is not why this one could not be.
      if (!buildState().on) sayInBuild(null);
      if (await act()) { setNotice(done); return; }
      const { on, said } = buildState();
      if (said && !on) setNotice(said);
    };
    return {
      undo: () => { if (!onScreen || undoIsBoards()) undo(); else void step(undoBuild, t('noticeChangeUndone')); },
      redo: () => { if (!onScreen || redoIsBoards()) redo(); else void step(redoBuild, t('noticeChangeRedone')); },
    };
  }, [onScreen, redo, setNotice, t, undo]);
}
