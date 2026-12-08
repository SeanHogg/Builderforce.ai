import { type Dispatch, type SetStateAction, useEffect, useState } from 'react';
import { useEffectEvent } from '@/hooks/useEffectEvent';
import { type BrainActionHandlers, type PendingBrainAction, performBrainObjectAction } from '../brainActionDispatch';
import type { CreationFlowNode } from '../CreationNode';

export interface UseCanvasBrainActionQueueDeps {
  /** The queue itself stays with the canvas: the proposal review appends to it. */
  pendingBrainActions: PendingBrainAction[];
  setPendingBrainActions: Dispatch<SetStateAction<PendingBrainAction[]>>;
  nodes: CreationFlowNode[];
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  setSelectedIds: (ids: string[]) => void;
  handlers: BrainActionHandlers;
}

/**
 * Brain's queued object actions, one at a time. An action is about ITS object, and several of them act on the selection, so the
 * object is selected first; a queued action whose object has gone is dropped. Both are adjusted while rendering - on the render
 * the queue changed in - and the action that is ready moves to `dispatched`, which the effect below performs exactly once.
 */
export function useCanvasBrainActionQueue({ pendingBrainActions, setPendingBrainActions, nodes, selectedId, setSelectedId, setSelectedIds, handlers }: UseCanvasBrainActionQueueDeps): void {
  const [dispatched, setDispatched] = useState<PendingBrainAction | null>(null);
  const head = pendingBrainActions[0];
  if (head) {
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
  }
  // An effect EVENT: the effect is keyed on the dispatched action alone, so it never performs twice.
  const perform = useEffectEvent((pending: PendingBrainAction) => {
    const target = nodes.find((node) => node.id === pending.objectId);
    if (target) performBrainObjectAction(target, pending, handlers);
  });
  useEffect(() => {
    if (dispatched) perform(dispatched);
  }, [dispatched]);
}
