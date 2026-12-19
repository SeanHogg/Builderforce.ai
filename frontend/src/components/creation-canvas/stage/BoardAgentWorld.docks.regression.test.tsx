// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { CANVAS_DOCK_IDS } from '@builderforce/knowledge-graph-view';
import { BoardAgentWorld } from './BoardAgentWorld';

vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => <p>dock tool</p> }));
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: (props: CanvasWorldSurfaceProps) => (
    <>
      <output data-testid="has-place-content">{String('placeContent' in props)}</output>
      {props.places?.map(place => (
        <button key={place.id} data-testid={place.id} data-landmark={place.landmark} onClick={() => props.onPlace?.(place.id)}>{place.title}</button>
      ))}
      {props.objectView && (
        <section aria-label={props.objectView.title}>
          {props.objectView.body}
          <button type="button" onClick={props.objectView.onClose}>close</button>
        </section>
      )}
    </>
  ),
}));

const NOTE = { id: 'n1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'Launch checklist' } };

function world(dockPanel: string | null, setDockPanel = vi.fn()) {
  render(<CanvasTestValues
    board={{ nodes: [NOTE] } as never}
    boardState={{ setSurface: vi.fn() }}
    sessionState={{ dockPanel, setDockPanel } as never}
    controls={{ connectedAccountGate: vi.fn(() => true) }}
    actions={{ handlers: {} as never, view: { renderThreeDCard: () => <p>face</p> } as never }}
    runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never}
  >
    <BoardAgentWorld reading="knowledge" background={false} projectId={35} />
  </CanvasTestValues>);
  return setDockPanel;
}

it('regression: an open connector dock is the World\'s ONE object panel, titled with the dock, not a Places tab body', () => {
  const setDockPanel = world('files');
  const panel = screen.getByRole('region', { name: 'creationCanvas.files.title' });
  expect(panel.textContent).toContain('dock tool');
  expect(screen.getByTestId('world-dock-body')).toBeTruthy();
  // No place-content path is handed to the World any more.
  expect(screen.getByTestId('has-place-content').textContent).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: 'close' }));
  expect(setDockPanel).toHaveBeenCalledWith(null);
});

it('regression: every dock is a place in the world, standing as its own landmark, and opens its panel', () => {
  const setDockPanel = world(null);
  const docks = ['files', 'outline', 'environments', 'miro', 'social', 'ads'];
  // The shared dock list is exactly the canvas's docks.
  expect([...CANVAS_DOCK_IDS].sort()).toEqual([...docks].sort());
  for (const id of docks) {
    const kiosk = screen.getByTestId('dock:' + id);
    expect(kiosk.dataset.landmark).toBe(id);
    fireEvent.click(kiosk);
  }
  expect(setDockPanel.mock.calls).toEqual([['files'], ['outline'], ['environments'], ['miro'], ['social'], ['ads']]);
  expect(screen.queryByRole('region')).toBeNull();
});

it('regression: opening any other place closes the open dock; opening another dock replaces it', () => {
  const setDockPanel = world('files');
  fireEvent.click(screen.getByTestId('dock:outline'));
  expect(setDockPanel.mock.calls).toEqual([['outline']]);
  fireEvent.click(screen.getByTestId('canvas:graph'));
  expect(setDockPanel).toHaveBeenLastCalledWith(null);
});

it('regression: a card opened over an open dock takes the panel and closes the dock', () => {
  const setDockPanel = world('files');
  fireEvent.click(screen.getByTestId('object:n1'));
  expect(setDockPanel).toHaveBeenCalledWith(null);
  expect(screen.getByRole('region', { name: 'Launch checklist' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'creationCanvas.files.title' })).toBeNull();
});

it('regression: every place the World is handed stands in the world (each carries a landmark), so no menu lists them', () => {
  world(null);
  const places = screen.getAllByRole('button').filter(button => button.dataset.testid?.includes(':'));
  expect(places.length).toBeGreaterThan(6);
  expect(places.filter(place => !place.dataset.landmark).map(place => place.dataset.testid)).toEqual([]);
});
