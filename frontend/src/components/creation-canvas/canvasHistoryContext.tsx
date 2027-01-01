import { useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { useCanvasBrainRuntime } from './hooks/useCanvasBrainRuntime';
import { createRequiredContext } from './canvasSliceContext';
import type { CanvasAction } from '@/lib/canvasActionJournal';

/**
 * WHAT HAPPENED ON THIS BOARD — the action journal (what a bug report reads) and the undo / redo stacks (what Ctrl+Z reads).
 * ONE concern, shared by editing, the turn, the file intake, diagnostics and the history checkpoint, which used to be handed
 * six refs each. Refs, not state: recording an action must never re-render the canvas it is observing.
 */
export interface CanvasHistoryValue extends ReturnType<typeof useCanvasBrainRuntime> {
  undoStackRef: RefObject<string[]>;
  redoStackRef: RefObject<string[]>;
  /** The serialized graph the next change is measured against. */
  historyBaselineRef: RefObject<string | null>;
  /** True while an undo / redo is being applied, so the checkpoint effect does not record it as a new edit. */
  historyApplyingRef: RefObject<boolean>;
  /** Stores the change that has not settled yet, at once; null while none waits. Set by `useCanvasHistoryCheckpoint` alone. */
  storePendingStepRef: RefObject<(() => void) | null>;
  /** What a report says of the history, the change that has not settled yet included. */
  readHistory: () => { undoDepth: number; actions: CanvasAction[] };
}

/** The raw provider, for a test that already holds the value. */
export const [CanvasHistoryValueProvider, useCanvasActionHistory] = createRequiredContext<CanvasHistoryValue>('useCanvasActionHistory', 'CanvasHistoryProvider');

export function CanvasHistoryProvider({ sessionId, children }: { sessionId: string; children: ReactNode }) {
  const { journalRef, recentJournalEvidence: settledEvidence } = useCanvasBrainRuntime({ sessionId });
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const historyBaselineRef = useRef<string | null>(null);
  const historyApplyingRef = useRef(false);
  const storePendingStepRef = useRef<(() => void) | null>(null);
  const value = useMemo<CanvasHistoryValue>(() => ({
    journalRef, undoStackRef, redoStackRef, historyBaselineRef, historyApplyingRef, storePendingStepRef,
    recentJournalEvidence: (limit) => { storePendingStepRef.current?.(); return settledEvidence(limit); },
    readHistory: () => { storePendingStepRef.current?.(); return { undoDepth: undoStackRef.current.length, actions: journalRef.current.entries() }; },
  }), [journalRef, settledEvidence]);
  return <CanvasHistoryValueProvider value={value}>{children}</CanvasHistoryValueProvider>;
}
