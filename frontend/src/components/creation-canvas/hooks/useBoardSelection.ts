/** What is selected on the board: the ONE owner of the selection, so nobody reads an object the board no longer holds. */
import { useMemo, useState } from 'react';
import { selectionWithinBoard } from '@/domains/canvas/domain/selection';
import type { CreationFlowNode } from '../CreationNode';

/**
 * The ids a person chose, read through the board (`selectionWithinBoard`): an undo, a collaborator or a restored version can take
 * an object away without asking the selection. DERIVED, never pruned by an effect: it is right in the render the object goes in,
 * and an object selected just before it lands on the board is selected once it is there.
 */
export function useBoardSelection(nodes: CreationFlowNode[]) {
  const [chosenId, setSelectedId] = useState<string | null>(null);
  const [chosenIds, setSelectedIds] = useState<string[]>([]);
  const within = useMemo(() => selectionWithinBoard(chosenIds, nodes), [chosenIds, nodes]);
  // Something has gone: what is left is kept the same array until it changes, or every edit of the board would be a new selection.
  const left = within === chosenIds ? null : JSON.stringify(within);
  const selectedIds = useMemo(() => (left === null ? chosenIds : JSON.parse(left) as string[]), [chosenIds, left]);
  const selectedNode = useMemo(() => (chosenId === null ? null : nodes.find((node) => node.id === chosenId) ?? null), [chosenId, nodes]);
  return { selectedId: selectedNode ? chosenId : null, setSelectedId, selectedIds, setSelectedIds, selectedNode };
}
