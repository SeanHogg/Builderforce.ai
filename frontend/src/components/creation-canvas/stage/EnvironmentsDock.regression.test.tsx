// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useDockPanelView } from './useDockPanelView';

vi.mock('../canvasLazyPanels', async () => ({
  EnvironmentsPanel: (await import('../../environments/EnvironmentsPanel')).EnvironmentsPanel,
}));

function OpenDock() {
  const view = useDockPanelView('Environments', () => undefined);
  return <>{view?.body}</>;
}

it('regression: Environments renders inside world-dock-body without a second header or portal', () => {
  render(<CanvasTestValues runtime={{}} actions={{ files: {} as never, intake: {} as never }} boardState={{ openNodePanel: vi.fn() }} sessionState={{ dockPanel: 'environments' } as never}><OpenDock /></CanvasTestValues>);
  const body = screen.getByTestId('world-dock-body');
  expect(within(body).getByText('environments.empty')).toBeTruthy();
  expect(document.querySelector('.slide-panel-header, .slide-panel-drawer')).toBeNull();
});
