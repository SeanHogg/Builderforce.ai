// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { BoardAgentWorld } from './BoardAgentWorld';
import { CanvasSidePanels } from './CanvasSidePanels';

vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => <p data-testid="dock-body">dock tool</p> }));
vi.mock('../CanvasTalktrackPanel', () => ({ CanvasTalktrackPanel: () => null }));
vi.mock('../canvasLazyPanels', () => ({
  CanvasGamePanel: () => null,
  CanvasPublishPanel: () => null,
  CanvasReleasesPanel: () => null,
  // The World draws only its object panel's body: where an open dock lands when the World is the stage.
  CanvasWorldSurface: (props: CanvasWorldSurfaceProps) => <>{props.objectView?.body}</>,
}));

afterEach(cleanup);

const noop = () => undefined;

function panels(surface: string, surfaceOrigin: string | null, hostSurfaces?: Record<string, unknown>, withWorld = false) {
  render(<CanvasTestValues
    boardState={{ surface, surfaceOrigin, setSurface: noop, title: 'Board', gameShipFocus: null, talktrackOpen: false, publishFocus: null, releaseFocus: null } as never}
    sessionState={{ dockPanel: 'files', setDockPanel: noop } as never}
    host={{ hostSurfaces: hostSurfaces as never }}
    runtime={{ lockBlocked: false, sessionApp: { apps: [], selectApp: noop, startNewApp: noop } } as never}
    actions={{
      handlers: {} as never,
      view: { renderThreeDCard: () => null } as never,
      intake: { addHostCapture: noop } as never,
      publishing: { gamePanelTarget: null } as never,
    }}
  >
    <CanvasSidePanels />
    {withWorld && <BoardAgentWorld reading="room" background={false} projectId={35} />}
  </CanvasTestValues>);
}

describe('CanvasSidePanels — the dock beside the board', () => {
  it('regression: with the World on stage and a dock open, exactly ONE dock body renders (the World\'s object panel)', () => {
    panels('room', null, undefined, true);
    expect(screen.getAllByTestId('dock-body')).toHaveLength(1);
    expect(screen.getByTestId('world-dock-body').contains(screen.getByTestId('dock-body'))).toBe(true);
  });

  it.each([
    ['room', null],
    ['knowledge', null],
    ['graph', null],
    ['page', 'graph'],
  ])('regression: while the World is the stage (%s from %s) the dock is not mounted beside it', (surface, origin) => {
    panels(surface, origin);
    expect(screen.queryByTestId('dock-body')).toBeNull();
  });

  it('regression: an object opened with no board origin is drawn on its own, so the dock mounts beside it', () => {
    panels('page', null);
    expect(screen.getAllByTestId('dock-body')).toHaveLength(1);
  });

  it('regression: a surface the host draws itself replaces the World, so the dock mounts beside it', () => {
    panels('graph', null, { graph: <p /> });
    expect(screen.getAllByTestId('dock-body')).toHaveLength(1);
  });
});
