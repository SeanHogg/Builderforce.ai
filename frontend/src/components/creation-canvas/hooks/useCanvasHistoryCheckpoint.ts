/**
 * The board's history checkpoint: every settled board change becomes one undo step
 * and one journal row.
 *
 * Every board mutation — palette, drag, delete, inspector edit, an AI proposal being
 * applied, an undo — settles HERE, so this is the one place that can record what the
 * person did without a dozen handlers each remembering to. See `describeGraphChange`.
 *
 * A change confined to the Brain object's live-turn mirror (`withoutBrainMirror`) is
 * NOT a step: the baseline moves silently, so a later undo snapshot still carries the
 * current transcript, but the Brain's trace never lands on the undo stack or in the
 * journal as a person's edit. Neither is a change of what is selected (`withoutSelection`):
 * undoing one shows nothing, and it would stand between a person and their last edit.
 */
import { useEffect, useMemo } from 'react';
import { useCanvasGraph, useCanvasRefsSlice } from '../canvasBoardSlices';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { boardMoved } from '../worldBuild/buildHistory';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import { describeGraphChange } from '@/lib/canvasActionJournal';
import { withoutBrainMirror } from '@/lib/canvasBrainMirror';
import { reportBackgroundFailure } from '@/lib/reportError';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { withoutSelection } from '@/domains/canvas/domain/selection';

/** Bounded undo depth; the oldest step is dropped first. */
const UNDO_LIMIT = 50;

/** Board changes settle for this long before they become one step. */
const CHECKPOINT_SETTLE_MS = 500;

/** What a person can have edited, to compare two states by. */
const editedPart = (graph: { nodes: CanvasObject[]; edges: Edge[] }): string => JSON.stringify(withoutSelection(withoutBrainMirror(graph)));

export function useCanvasHistoryCheckpoint(): void {
  const { nodes, edges } = useCanvasGraph();
  const { hydratedRef } = useCanvasRefsSlice();
  const onScreen = useBoardOnScreen();
  const { droppedStepsRef, historyApplyingRef, historyBaselineRef, journalRef, redoStackRef, storePendingStepRef, undoStackRef } = useCanvasActionHistory();
  useEffect(() => {
    if (!hydratedRef.current || historyApplyingRef.current) return;
    const next = JSON.stringify({ nodes, edges });
    const store = () => {
      drop();
      const baseline = historyBaselineRef.current;
      if (baseline == null) { historyBaselineRef.current = next; return; }
      if (baseline === next) return;
      // An unreadable baseline is still a step: the catch REPORTS it and falls through to the push below.
      try {
        const before = JSON.parse(baseline) as { nodes: CanvasObject[]; edges: Edge[] };
        if (editedPart(before) === editedPart({ nodes, edges })) {
          historyBaselineRef.current = next;
          return;
        }
        const change = describeGraphChange(before, { nodes, edges });
        if (change) journalRef.current.record({ kind: 'user', label: change.label, detail: change.detail });
      } catch (error) {
        // The journal must never be able to break the history stack — but a baseline or a journal that cannot be read is a defect, not a non-event.
        void reportBackgroundFailure({
          title: 'CanvasHistoryCheckpointJournalFailed',
          message: error instanceof Error ? error.message : String(error),
          level: 'warning',
          context: { surface: 'history-checkpoint' },
        });
      }
      const held = undoStackRef.current.slice(-(UNDO_LIMIT - 1));
      droppedStepsRef.current += undoStackRef.current.length - held.length;
      undoStackRef.current = [...held, baseline];
      historyBaselineRef.current = next;
      redoStackRef.current = [];
      // Nor is a step of Build, once the board on show has a new one.
      if (onScreen) boardMoved();
    };
    const handle = window.setTimeout(store, CHECKPOINT_SETTLE_MS);
    /** The change no longer waits: it was stored, or a newer one took its place. */
    const drop = () => { window.clearTimeout(handle); storePendingStepRef.current = null; };
    storePendingStepRef.current = store;
    return drop;
  }, [droppedStepsRef, edges, historyApplyingRef, historyBaselineRef, hydratedRef, journalRef, nodes, onScreen, redoStackRef, storePendingStepRef, undoStackRef]);
}

/**
 * The ONE way to move in the history. A change that has not settled yet is stored first, so a step back takes away that change
 * and no more, and a step forward after a new edit finds nothing. Each answers whether there was a step to take.
 */
export function useCanvasHistorySteps(): { stepBack: () => boolean; stepForward: () => boolean } {
  const { nodes, setNodes, edges, setEdges } = useCanvasGraph();
  const { historyApplyingRef, historyBaselineRef, redoStackRef, storePendingStepRef, undoStackRef } = useCanvasActionHistory();
  return useMemo(() => {
    const step = (from: typeof undoStackRef, to: typeof undoStackRef): boolean => {
      storePendingStepRef.current?.();
      const target = from.current.pop();
      if (!target) return false;
      to.current.push(JSON.stringify({ nodes, edges }));
      const graph = JSON.parse(target) as { nodes: typeof nodes; edges: typeof edges };
      historyApplyingRef.current = true;
      historyBaselineRef.current = target;
      setNodes(graph.nodes); setEdges(graph.edges);
      window.setTimeout(() => { historyApplyingRef.current = false; }, 0);
      return true;
    };
    return { stepBack: () => step(undoStackRef, redoStackRef), stepForward: () => step(redoStackRef, undoStackRef) };
  }, [edges, historyApplyingRef, historyBaselineRef, nodes, redoStackRef, setEdges, setNodes, storePendingStepRef, undoStackRef]);
}
