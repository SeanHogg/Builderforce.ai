// @vitest-environment jsdom
/** A 3D model that is a file is handed to the World with that file, so it stands on its plinth as itself. */
import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { BoardAgentWorld } from './BoardAgentWorld';

const seen = vi.hoisted(() => ({ places: undefined as CanvasWorldSurfaceProps['places'] }));
vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: ({ places }: CanvasWorldSurfaceProps) => { seen.places = places; return null; },
}));

const model = (id: string, data: object) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'model3d', title: id, ...data } });

it('regression: a dropped model stands as its own file, and one built from parts as the landmark', () => {
  const nodes = [
    model('dropped', { outputUrl: 'media:1', outputFormat: 'STL', outputFileName: 'part.stl' }),
    model('built', { modelState: { entities: [] } }),
  ];
  render(<CanvasTestValues
    board={{ nodes } as never}
    boardState={{ setSurface: vi.fn() }}
    sessionState={{ dockPanel: null, setDockPanel: vi.fn() } as never}
    controls={{ connectedAccountGate: vi.fn(() => true) }}
    actions={{ handlers: {} as never, view: { renderThreeDCard: () => null } as never }}
    runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never}
  >
    <BoardAgentWorld reading="knowledge" background={false} projectId={35} />
  </CanvasTestValues>);
  const place = (title: string) => seen.places?.find((row) => row.title === title);
  expect(place('dropped')).toMatchObject({ landmark: 'model', model: { url: 'media:1', format: 'stl' } });
  expect(place('built')).toMatchObject({ landmark: 'model' });
  expect(place('built')!.model).toBeUndefined();
});
