/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { createElement, useMemo } from 'react';
import type { ObjectViewModel } from '@builderforce/knowledge-graph-view';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { creationObjectName } from '../creationObjectRegistry';
import type { CreationFlowNode } from '../CreationNode';
import panelStyles from '../styles/worldPanel.module.css';
import { surfacePanelView } from './useSurfacePanelView';

/** The card's own face, drawn by the SAME component the board draws it with (`renderThreeDCard`: the board's `nodeTypes`). */
function BoardCardFace({ card }: { card: CreationFlowNode }) {
  return useCanvasActionGroup('view').renderThreeDCard(card);
}

/**
 * A board card opened from the World (P6.2): the card's own face as the body of the World's ONE object panel. A card the
 * card IS the object of has no authoring surface, so this is its whole reading. Undefined while no card is open.
 */
export function useBoardCardPanelView(
  card: CreationFlowNode | null,
  onClose: () => void,
  onRename?: ((title: string) => void) | undefined,
): ObjectViewModel | undefined {
  return useMemo(() => (card == null ? undefined : surfacePanelView({
    title: creationObjectName(card.data),
    onClose,
    onRename,
    body: createElement('div', { className: panelStyles.panelBody, 'data-testid': 'world-card-body' }, createElement(BoardCardFace, { card })),
  })), [card, onClose, onRename]);
}
