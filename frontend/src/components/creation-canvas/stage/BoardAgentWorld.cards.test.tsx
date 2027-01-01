// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { BoardAgentWorld } from './BoardAgentWorld';

const openAppPanel = vi.hoisted(() => vi.fn());
vi.mock('../chrome/openAppPanel', () => ({ openAppPanel }));
vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: ({ places, onPlace, objectView }: CanvasWorldSurfaceProps) => (
    <>
      {places?.map(place => (
        <button key={place.id} data-testid={place.id} data-landmark={place.landmark} onClick={() => onPlace?.(place.id)}>{place.title}</button>
      ))}
      {objectView && (
        <section aria-label={objectView.title}>
          {objectView.body}
          <button type="button" onClick={objectView.onClose}>close</button>
        </section>
      )}
    </>
  ),
}));

const NOTE = { id: 'n1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'Launch checklist' } };
const SITE = { id: 's1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'website', title: 'Yard' } };

const BRAIN = { id: 'b1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'chat', title: 'Brain' } };

function world(options: { setSurface?: () => void; openBrainDock?: () => void; app?: { store: { id: string } }; showApp?: () => void } = {}) {
  const renderThreeDCard = vi.fn((node: { data: { title: string } }) => <p>face of {node.data.title}</p>);
  render(<CanvasTestValues
    board={{ nodes: [NOTE, SITE, BRAIN] } as never}
    boardState={{ setSurface: options.setSurface ?? vi.fn() }}
    sessionState={{ setDockPanel: vi.fn() }}
    controls={{ connectedAccountGate: vi.fn() }}
    actions={{ handlers: {} as never, view: { renderThreeDCard } as never, interaction: { openBrainDock: options.openBrainDock ?? vi.fn() } as never }}
    runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn(), app: options.app }, showApp: options.showApp ?? vi.fn() } as never}
  >
    <BoardAgentWorld reading="knowledge" background={false} projectId={35} />
  </CanvasTestValues>);
  return { renderThreeDCard };
}

it('P6.2: a card with no authoring surface lies on the ground and opens its own face in the object panel', () => {
  const setSurface = vi.fn();
  const { renderThreeDCard } = world({ setSurface });
  const card = screen.getByTestId('object:n1');
  expect(card.dataset.landmark).toBe('card');
  expect(screen.queryByRole('region')).toBeNull();

  fireEvent.click(card);
  const panel = screen.getByRole('region', { name: 'Launch checklist' });
  expect(panel.textContent).toContain('face of Launch checklist');
  expect(renderThreeDCard).toHaveBeenCalledWith(NOTE);
  expect(setSurface).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'close' }));
  expect(screen.queryByRole('region')).toBeNull();
});

it('P6.2: opening any other place closes the open card, so one object is open at a time', () => {
  const setSurface = vi.fn();
  world({ setSurface });
  fireEvent.click(screen.getByTestId('object:n1'));
  expect(screen.getByRole('region', { name: 'Launch checklist' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Yard' }));
  expect(setSurface).toHaveBeenCalledWith('site', 's1', 'knowledge');
  expect(screen.queryByRole('region', { name: 'Launch checklist' })).toBeNull();
});

it('regression: opening the Brain object shows the Brain chat, and opens no card of it in the panel', () => {
  const openBrainDock = vi.fn();
  world({ openBrainDock });
  fireEvent.click(screen.getByTestId('object:n1'));
  fireEvent.click(screen.getByRole('button', { name: 'Brain' }));
  expect(openBrainDock).toHaveBeenCalledOnce();
  // The card that was open steps aside, as for any other place.
  expect(screen.queryByRole('region')).toBeNull();
});

it('P6.3: with no app there is no terminal to open, so no Terminal kiosk stands', () => {
  world();
  expect(screen.queryByTestId('canvas:terminal')).toBeNull();
});

it('P6.3: the Terminal kiosk opens the session app on its terminal', () => {
  const showApp = vi.fn();
  world({ app: { store: { id: 'ws-1' } }, showApp });
  const kiosk = screen.getByTestId('canvas:terminal');
  expect(kiosk.dataset.landmark).toBe('terminal');

  fireEvent.click(kiosk);
  expect(openAppPanel).toHaveBeenCalledWith('ws-1', showApp, 'terminal');
});
