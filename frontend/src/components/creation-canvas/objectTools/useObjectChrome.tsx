/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { canvasNodeDensity } from '@/lib/canvasNodeDensity';
import { useCanvasActionGroup, type CanvasActions } from '../canvasActionsContext';
import type { CreationFlowNode } from '../CreationNode';
import { CanvasObjectTools } from './CanvasObjectTools';

export interface ObjectChrome {
  /** The object's tools for the panel's bar; absent while its card is shown, which carries its own. */
  tools?: ReactNode;
  /** The object's card at the density chosen for it, shown in place of its surface. */
  face?: ReactNode;
}

/** The object this person chose to see less of; `landed` once the density they wrote has come back on it. */
interface Folded { id: string; landed: boolean }

/**
 * The fold, given the density the object has now. At full size again after the write landed, it is over: a density somebody else
 * sets later does not take this person's open surface away.
 */
function foldedAt(folded: Folded, expanded: boolean): Folded | null {
  if (folded.landed) return expanded ? null : folded;
  return expanded ? folded : { ...folded, landed: true };
}

/**
 * What an object opened as its surface gets around it in the World's panel. It always opens at full size; a person who can edit may
 * then show less of it, which is its card at that density, and the card's own toggle or open button brings the surface back.
 * `folds`: false for a page that is kept running and cannot be swapped for a card.
 */
export function useObjectChrome(node: CreationFlowNode | null, { folds }: { folds: boolean }): ObjectChrome {
  const view = useCanvasActionGroup('view') as CanvasActions['view'] | undefined;
  const handlers = view?.cardHandlers;
  const renderCard = view?.renderThreeDCard;
  const expanded = !node || canvasNodeDensity(node.data) === 'expanded';
  const [folded, setFolded] = useState<Folded | null>(null);
  // Adjusted while rendering.
  const fold = folded && node?.id === folded.id ? foldedAt(folded, expanded) : null;
  if (fold !== folded) setFolded(fold);
  const showsCard = fold !== null && !expanded;
  return useMemo<ObjectChrome>(() => {
    if (!node || !handlers) return {};
    const { onEditData, onOpenSurface } = handlers;
    if (folds && onEditData && renderCard && showsCard) {
      return { face: renderCard(node, { onOpenSurface: (id, surface) => { setFolded(null); onOpenSurface?.(id, surface); } }) };
    }
    const onFold = folds && onEditData ? () => { onEditData(node.id, { density: 'preview' }); setFolded({ id: node.id, landed: false }); } : undefined;
    // Keyed: what is being read aloud and an open export row belong to one object, not to the next one opened in its place.
    return { tools: <CanvasObjectTools key={node.id} node={node} handlers={handlers} onFold={onFold} /> };
  }, [folds, handlers, node, renderCard, showsCard]);
}
