import { useEffect, useState } from 'react';
import { useEffectEvent } from '@/hooks/useEffectEvent';
import { type BrainActionHandlers, type PendingBrainAction, performBrainObjectAction } from '../brainActionDispatch';
import { useCanvasGraph, useCanvasSelection } from '../canvasBoardSlices';
import { useSessionProposalsSlice } from '../chrome/canvasSessionSlices';

export interface UseCanvasBrainActionQueueDeps {
  handlers: BrainActionHandlers;
}

/**
 * Brain's queued object actions, one at a time. The queue (the session's `pendingBrainActions`, which the proposal review appends
 * to) and the board are READ from their providers; only the handlers — built from the canvas's own actions — are passed in.
 * An action is about ITS object, and several of them act on the selection, so the object is selected first; a queued action whose
 * object has gone is dropped. Both are adjusted in an effect on the head of the queue — the queue and the selection are the
 * PROVIDERS' state, which cannot be written while this component renders — and the action that is ready moves to `dispatched`,
 * which the effect below performs exactly once.
 */
export function useCanvasBrainActionQueue({ handlers }: UseCanvasBrainActionQueueDeps): void {
  const { nodes } = useCanvasGraph();
  const { selectedId, setSelectedId, setSelectedIds } = useCanvasSelection();
  const { pendingBrainActions, setPendingBrainActions } = useSessionProposalsSlice();
  const [dispatched, setDispatched] = useState<PendingBrainAction | null>(null);
  const head = pendingBrainActions[0];
  useEffect(() => {
    if (!head) return;
    const dropHead = (current: PendingBrainAction[]) => (current[0] === head ? current.slice(1) : current);
    const target = nodes.find((node) => node.id === head.objectId);
    if (!target) setPendingBrainActions(dropHead);
    else if (selectedId !== target.id) {
      setSelectedId(target.id);
      setSelectedIds([target.id]);
    } else {
      setDispatched(head);
      setPendingBrainActions(dropHead);
    }
  }, [head, nodes, selectedId, setPendingBrainActions, setSelectedId, setSelectedIds]);
  // An effect EVENT: the effect is keyed on the dispatched action alone, so it never performs twice.
  const perform = useEffectEvent((pending: PendingBrainAction) => {
    const target = nodes.find((node) => node.id === pending.objectId);
    if (target) performBrainObjectAction(target, pending, handlers);
  });
  useEffect(() => {
    if (dispatched) perform(dispatched);
  }, [dispatched]);
}
