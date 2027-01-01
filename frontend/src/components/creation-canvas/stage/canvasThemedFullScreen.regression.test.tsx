// @vitest-environment jsdom
/**
 * A document turned white in dark mode in full screen: the World's object panel draws it on <body>, outside `.canvasShell`,
 * where no `--canvas-*` variable is defined. Whatever the panel shows, its full screen must carry `.canvasPortal`.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN } from '@builderforce/knowledge-graph-view';
import { ObjectPanel } from '@builderforce/knowledge-graph-view/testing';
import shellStyles from '../CreationCanvas.module.css';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { BoardAgentWorld } from './BoardAgentWorld';
import { surfacePanelView } from './useSurfacePanelView';

vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => <p>dock tool</p> }));
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: ({ places, onPlace, objectView }: CanvasWorldSurfaceProps) => (
    <>
      {places?.map(place => <button key={place.id} data-testid={place.id} onClick={() => onPlace?.(place.id)}>{place.title}</button>)}
      {objectView && <ObjectPanel copy={AGENT_WORLD_COPY_EN} view={objectView} />}
    </>
  ),
}));

const NOTE = { id: 'n1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'Launch checklist' } };

function world({ dockPanel = null, objectView }: { dockPanel?: string | null; objectView?: CanvasWorldSurfaceProps['objectView'] } = {}) {
  render(<CanvasTestValues
    board={{ nodes: [NOTE] } as never}
    boardState={{ setSurface: vi.fn() }}
    sessionState={{ dockPanel, setDockPanel: vi.fn() } as never}
    controls={{ connectedAccountGate: vi.fn(() => true) }}
    actions={{ handlers: {} as never, view: { renderThreeDCard: () => <p>card face</p> } as never }}
    runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never}
  >
    <BoardAgentWorld reading="knowledge" background={false} projectId={35} objectView={objectView} />
  </CanvasTestValues>);
}

function expectThemedFullScreen(text: string) {
  expect(shellStyles.canvasPortal).toBeTruthy();
  fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
  const full = screen.getByTestId('agent-world-object-full');
  expect(full).toHaveTextContent(text);
  expect(full).toHaveClass('aw-objfull', shellStyles.canvasPortal);
}

it('regression: a surface (a document) keeps the canvas palette in full screen', () => {
  world({ objectView: surfacePanelView({ title: 'Document', body: <p>page body</p>, onClose: vi.fn() }) });
  expectThemedFullScreen('page body');
});

it('regression: a connector dock keeps the canvas palette in full screen', () => {
  world({ dockPanel: 'files' });
  expectThemedFullScreen('dock tool');
});

it('regression: a board card keeps the canvas palette in full screen', () => {
  world();
  fireEvent.click(screen.getByTestId('object:n1'));
  expectThemedFullScreen('card face');
});
