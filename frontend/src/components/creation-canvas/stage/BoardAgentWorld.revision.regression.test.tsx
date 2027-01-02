// @vitest-environment jsdom
/** regression: a board tells the ground at which of the workspace's revisions it is shown, and a draft, which has none, tells nothing. */
import type { ReactNode } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const placed = vi.hoisted(() => vi.fn());
vi.mock('../worldBoard/boardPlace', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../worldBoard/boardPlace')>()),
  BoardPlaceProvider: ({ children, ...props }: { children: ReactNode }) => { placed(props); return children; },
}));
vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../canvasLazyPanels', () => ({ CanvasWorldSurface: () => null }));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { BoardAgentWorld } from './BoardAgentWorld';

afterEach(cleanup);

it.each([['server', 6], ['local', undefined]] as const)('a board that is kept on the %s is placed at revision %s', (persistence, revision) => {
  render(<CanvasTestValues
    session={{ persistence }}
    boardState={{ setSurface: vi.fn(), revision: 6 }}
    sessionState={{ setDockPanel: vi.fn() }}
    controls={{ connectedAccountGate: vi.fn(() => true) }}
    actions={{ handlers: {} as never, view: { renderThreeDCard: () => null } as never }}
    runtime={{ boardLoaded: true, sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never}
  >
    <BoardAgentWorld reading="knowledge" background={false} projectId={35} />
  </CanvasTestValues>);
  const [shown] = placed.mock.lastCall as [{ revision?: number; loaded: boolean }];
  expect([shown.revision, shown.loaded]).toEqual([revision, true]);
});
