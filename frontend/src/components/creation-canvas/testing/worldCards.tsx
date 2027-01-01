import { screen, within, fireEvent } from '@testing-library/react';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasGraph } from '../canvasBoardSlices';

/**
 * TEST-ONLY: the objects that stand on the World's ground. jsdom draws no 3D, so each one is drawn here as the face the World's own
 * panel gives it (`renderThreeDCard`), with the board's connections as attributes. Mount it beside the real `CanvasWorldSurface`.
 */
export function WorldCards() {
  const { nodes, edges } = useCanvasGraph();
  const { renderThreeDCard } = useCanvasActionGroup('view');
  return <div data-testid="world-cards" data-edge-ids={edges.map((edge) => edge.id).join(',')} data-edge-pairs={edges.map((edge) => `${edge.source}:${edge.target}`).join(',')}>
    {nodes.filter((node) => !node.hidden).map((node) => <div key={node.id}>{renderThreeDCard(node)}</div>)}
  </div>;
}

/** The ids of the board's connections. */
export const worldEdgeIds = (): string[] => screen.getByTestId('world-cards').getAttribute('data-edge-ids')!.split(',').filter(Boolean);

/** The board's connections, each as the two objects it joins. */
export const worldEdgePairs = (): string[][] => screen.getByTestId('world-cards').getAttribute('data-edge-pairs')!.split(',').filter(Boolean).map((pair) => pair.split(':'));

/** Opens everything about the object with this title, from its own card. */
export function openObjectDetails(title: string): void {
  const cards = within(screen.getByTestId('world-cards')).getAllByTestId(/^canvas-node-more-/);
  const more = cards.find((button) => button.closest('header')?.querySelector('strong')?.textContent === title);
  if (!more) throw new Error(`No object titled "${title}" stands on the ground`);
  fireEvent.click(more);
}
