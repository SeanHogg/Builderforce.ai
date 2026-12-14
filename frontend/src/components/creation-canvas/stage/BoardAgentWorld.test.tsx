// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { BoardAgentWorld } from './BoardAgentWorld';

vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: ({ places, onPlace, prompt }: CanvasWorldSurfaceProps) => (
    <>{prompt}{places?.map(place => (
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
  >
    <BoardAgentWorld reading="knowledge" background={false} projectId={35} prompt={<textarea aria-label="Composer" />} />
  </CanvasTestValues>);

  fireEvent.click(screen.getByRole('button', { name: 'Yard' }));
  expect(setSurface).toHaveBeenCalledWith('site', 'yard', 'knowledge');
  fireEvent.click(screen.getByTestId('canvas:graph'));
  expect(setSurface).toHaveBeenCalledWith('graph', null, 'knowledge');
  fireEvent.click(screen.getByTestId('dock:files'));
  fireEvent.click(screen.getByTestId('dock:social'));
  expect(setDockPanel.mock.calls).toEqual([['files']]);
  expect(connectedAccountGate).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByTestId('tour'));
  expect(present).toHaveBeenCalledOnce();
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
});
