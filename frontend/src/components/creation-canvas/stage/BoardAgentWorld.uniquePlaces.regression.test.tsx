// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { BoardAgentWorld } from './BoardAgentWorld';

const seen = vi.hoisted(() => ({ places: [] as NonNullable<CanvasWorldSurfaceProps['places']>, toolPlaces: [] as unknown[] }));

vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: ({ places, onPlace, toolPlaces }: CanvasWorldSurfaceProps) => {
    seen.places = places ?? [];
    seen.toolPlaces.push(toolPlaces);
    return <>{places?.map(place => <button key={place.id} data-testid={place.id} onClick={() => onPlace?.(place.id)}>{place.title}</button>)}</>;
  },
}));

const board = (x: number) => (
  { nodes: [{ id: 'a1', position: { x, y: 0 }, data: { kind: 'builder', title: 'Angular 19' } }, { id: 'n2', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'Note' } }] }
);
const world = (x: number, setSurface = vi.fn(), selectApp = vi.fn()) => (
  <CanvasTestValues
    board={board(x) as never}
    boardState={{ setSurface }} sessionState={{ setDockPanel: vi.fn() }} controls={{ connectedAccountGate: vi.fn() }}
    actions={{ handlers: {} as never }}
    runtime={{ sessionApp: { apps: [{ nodeId: 'a1', title: 'Angular 19' }], selectApp, startNewApp: vi.fn() } } as never}>
    <BoardAgentWorld reading="knowledge" background={false} projectId={35} />
  </CanvasTestValues>
);

it('regression: an app\'s board node is ONE place (its kiosk), so every destination id names one place', () => {
  const setSurface = vi.fn();
  const selectApp = vi.fn();
  render(world(0, setSurface, selectApp));
  const ids = seen.places.map(place => place.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.filter(id => id === 'object:a1')).toHaveLength(1);
  expect(ids).toContain('object:n2');
  // The one `object:a1` is the kiosk: it opens the app, not a card.
  fireEvent.click(screen.getByTestId('object:a1'));
  expect(selectApp).toHaveBeenCalledWith('a1');
  expect(setSurface).toHaveBeenLastCalledWith('app', null, 'knowledge');
});

it('regression: moving a node keeps the same tool places (no World refold), and they name the board\'s objects', () => {
  seen.toolPlaces.length = 0;
  const view = render(world(0));
  const first = seen.toolPlaces.at(-1);
  expect(first).toEqual({ appNodeIds: ['a1'], objectIds: ['a1', 'n2'], terminal: false });
  view.rerender(world(240));
  expect(seen.toolPlaces.at(-1)).toBe(first);
});
