import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import { CanvasBoardMenuBody } from './CanvasBoardMenuBody';
import { HostWorldProvider } from './hostWorld/hostWorldContext';
import { CanvasTestValues } from './testing/CanvasTestValues';
import { hostWorldPorts } from './testing/hostWorldPorts';

/*
 * regression: on a phone the ••• menu fills the screen between the app bar and the navigation, and opening the outline or the
 * files from it left the menu up, over the panel the person had just asked for.
 */

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));
vi.mock('./phase/PhaseFocusToggle', () => ({ PhaseFocusToggle: () => null }));
vi.mock('./canvasDocks', async (importOriginal) => ({ ...(await importOriginal<typeof import('./canvasDocks')>()), useCanvasDockTitle: () => (id: string) => `dock:${id}` }));

afterEach(cleanup);

function menu(phoneViewport: boolean, { onDismiss = vi.fn(), toggleDockPanel = vi.fn(), openHistory = vi.fn() } = {}) {
  return (
    <CanvasTestValues
      boardState={{ phoneViewport, showHidden: false, surfaceDef: {},canvasGesture: 'pan', connectionKind: 'flow', connectionStyle: 'smooth' } as never}
      sessionState={{ dockPanel: null, toggleDockPanel } as never}
      runtime={{ sectionTour: { openOffer: vi.fn() } } as never}
      actions={{ view: {}, intake: {}, files: { openHistory }, interaction: {} } as never}
    >
      <CanvasBoardMenuBody onDismiss={onDismiss} />
    </CanvasTestValues>
  );
}

function openOutline(phoneViewport: boolean) {
  const onDismiss = vi.fn();
  const toggleDockPanel = vi.fn();
  render(menu(phoneViewport, { onDismiss, toggleDockPanel }));
  fireEvent.click(screen.getByRole('button', { name: 'dock:outline' }));
  expect(toggleDockPanel).toHaveBeenCalledWith('outline');
  return onDismiss;
}

describe('CanvasBoardMenuBody on a phone', () => {
  it('regression: opening the outline closes the full-screen menu that would cover it', () => {
    expect(openOutline(true)).toHaveBeenCalledTimes(1);
  });

  it('keeps the desktop popover open, where the panel opens beside it', () => {
    expect(openOutline(false)).not.toHaveBeenCalled();
  });
});

describe('CanvasBoardMenuBody under a host that draws the World', () => {
  const rows = () => ['conversation', 'tutorial', 'history'].filter((name) => screen.queryByRole('button', { name: new RegExp(`${name}$`) }));

  it('regression: the history is there, and not the chat or the tour of a page header the host does not have', () => {
    render(menu(false));
    expect(rows()).toEqual(['conversation', 'tutorial', 'history']);
    cleanup();
    const openHistory = vi.fn();
    render(<HostWorldProvider ports={hostWorldPorts()} world={initialWorld()} log={emptyReplayLog()}>{menu(false, { openHistory })}</HostWorldProvider>);
    expect(rows()).toEqual(['history']);
    fireEvent.click(screen.getByRole('button', { name: /history$/ }));
    expect(openHistory).toHaveBeenCalledTimes(1);
  });
});
