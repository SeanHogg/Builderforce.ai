// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { BoardAgentWorld } from './BoardAgentWorld';

vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: ({ places, onPlace }: CanvasWorldSurfaceProps) => (
    <>{places?.map(place => (
      <button key={place.id} data-testid={place.id} onClick={() => onPlace?.(place.id)}>{place.title}</button>
    ))}</>
  ),
}));

it('regression: World places open the current board and its objects through their registered actions', () => {
  const setSurface = vi.fn();
  const setDockPanel = vi.fn();
  const connectedAccountGate = vi.fn(() => false);
  const present = vi.fn();
  render(<CanvasTestValues
    board={{ nodes: [{ id: 'yard', data: { kind: 'website', title: 'Yard' } }] } as never}
    boardState={{ setSurface }}
    sessionState={{ setDockPanel }}
    actions={{ handlers: { present: { run: present } } as never }}
    controls={{ connectedAccountGate }}
    runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never}
  >
    <BoardAgentWorld reading="knowledge" background={false} projectId={35} />
  </CanvasTestValues>);

  fireEvent.click(screen.getByRole('button', { name: 'Yard' }));
  expect(setSurface).toHaveBeenCalledWith('site', 'yard', 'knowledge');
  fireEvent.click(screen.getByTestId('canvas:ideas'));
  expect(setSurface).toHaveBeenCalledWith('ideas', null, 'knowledge');
  fireEvent.click(screen.getByTestId('dock:files'));
  fireEvent.click(screen.getByTestId('dock:social'));
  expect(setDockPanel.mock.calls).toEqual([['files']]);
  expect(connectedAccountGate).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByTestId('tour'));
  expect(present).toHaveBeenCalledOnce();
  // The chat is the Brain's: the World draws no text box of its own.
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('regression: with no app, App opens the choice of what to make; with apps, each is a kiosk and App makes a new one', () => {
  const setSurface = vi.fn();
  const selectApp = vi.fn();
  const startNewApp = vi.fn();
  const values = (apps: Array<{ nodeId: string; title: string }>) => (
    <CanvasTestValues boardState={{ setSurface }} sessionState={{ setDockPanel: vi.fn() }} controls={{ connectedAccountGate: vi.fn() }}
      actions={{ handlers: {} as never }} runtime={{ sessionApp: { apps, selectApp, startNewApp } } as never}>
      <BoardAgentWorld reading="knowledge" background={false} projectId={35} />
    </CanvasTestValues>
  );
  const { rerender } = render(values([]));
  fireEvent.click(screen.getByTestId('canvas:app'));
  expect(setSurface).toHaveBeenLastCalledWith('app', null, 'knowledge');
  expect(startNewApp).not.toHaveBeenCalled();
  expect(screen.queryByTestId('object:a1')).toBeNull();

  rerender(values([{ nodeId: 'a1', title: 'Phone line' }, { nodeId: 'a2', title: 'Admin' }]));
  expect(screen.getByTestId('canvas:app').textContent).toContain('surface.app.newApp');
  fireEvent.click(screen.getByTestId('canvas:app'));
  expect(startNewApp).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Admin' }));
  expect(selectApp).toHaveBeenCalledWith('a2');
  expect(setSurface).toHaveBeenLastCalledWith('app', null, 'knowledge');
  expect(screen.getByTestId('object:a1').textContent).toBe('Phone line');
});
