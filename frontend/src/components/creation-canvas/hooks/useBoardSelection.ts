/** What is selected on the board: the ONE owner of the selection, so nobody reads an object the board no longer holds. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { selectionWithinBoard, selectionWithoutRemoved } from '@/domains/canvas/domain/selection';
import type { CreationFlowNode } from '../CreationNode';
import { shallowEqualGroup } from '../canvasSliceContext';

/**
 * The ids a person chose, read through the board (`selectionWithinBoard`): an undo, a collaborator or a restored version can take
 * an object away without asking the selection. What is read is DERIVED: it is right in the render the object goes in, and an object
 * selected just before it lands on the board is selected once it is there. Whoever removes an object leaves the selection alone: an
 * id whose object has left the board is forgotten here, so an undo that brings the object back does not select it again.
 */
export function useBoardSelection(nodes: CreationFlowNode[]) {
  const [chosenId, setSelectedId] = useState<string | null>(null);
  const [chosenIds, setSelectedIds] = useState<string[]>([]);
  const within = useMemo(() => selectionWithinBoard(chosenIds, nodes), [chosenIds, nodes]);
  // The same array until an id changes, or every edit of the board would be a new selection while one of the ids is missing.
  const held = useRef(within);
  if (!shallowEqualGroup(held.current, within)) held.current = within;
  const selectedNode = useMemo(() => (chosenId === null ? null : nodes.find((node) => node.id === chosenId) ?? null), [chosenId, nodes]);

  const boardBefore = useRef(nodes);
  useEffect(() => {
    const before = boardBefore.current;
    boardBefore.current = nodes;
    if (before === nodes) return;
    setSelectedIds((ids) => selectionWithoutRemoved(ids, before, nodes));
    setSelectedId((id) => (id === null ? null : selectionWithoutRemoved([id], before, nodes)[0] ?? null));
  }, [nodes]);

  return { selectedId: selectedNode ? chosenId : null, setSelectedId, selectedIds: held.current, setSelectedIds, selectedNode };
}
