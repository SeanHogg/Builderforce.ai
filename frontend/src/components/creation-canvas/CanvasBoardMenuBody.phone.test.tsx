import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useRef } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import { CanvasBoardMenuBody } from './CanvasBoardMenuBody';
import { HostWorldProvider } from './hostWorld/hostWorldContext';
import { CanvasTestValues } from './testing/CanvasTestValues';
import { hostWorldPorts } from './testing/hostWorldPorts';
import { WorldToolsMenu } from './worldBoard/WorldToolsMenu';

/*
 * regression: on a phone the ••• menu fills the screen between the header and the navigation, and opening the outline or the
 * files from it left the menu up, over the panel the person had just asked for.
 */

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));
vi.mock('./phase/PhaseFocusToggle', () => ({ PhaseFocusToggle: () => null }));
vi.mock('./stage/CanvasSelectionToolbar', () => ({ CanvasSelectionToolbar: () => null }));
vi.mock('./canvasDocks', async (importOriginal) => ({ ...(await importOriginal<typeof import('./canvasDocks')>()), useCanvasDockTitle: () => (id: string) => `dock:${id}` }));

afterEach(cleanup);

/** The World bar's Tools, open: where the history is now. */
function OpenTools() {
  const anchor = useRef<HTMLButtonElement>(null);
  return <><button type="button" ref={anchor}>tools</button><WorldToolsMenu open ground anchorRef={anchor} onClose={vi.fn()} /></>;
}

function menu(phoneViewport: boolean, { onDismiss = vi.fn(), toggleDockPanel = vi.fn(), openHistory = vi.fn(), history = false } = {}) {
  return (
    <CanvasTestValues
      boardState={{ phoneViewport, showHidden: false, surfaceDef: {},canvasGesture: 'pan', connectionKind: 'flow', connectionStyle: 'smooth' } as never}
      sessionState={{ dockPanel: null, toggleDockPanel } as never}
      runtime={{ sectionTour: { openOffer: vi.fn() } } as never}
      actions={{ view: {}, intake: {}, files: { openHistory }, interaction: {}, handlers: {} } as never}
    >
      <div data-testid="body"><CanvasBoardMenuBody onDismiss={onDismiss} history={history} /></div>
      <OpenTools />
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

it('regression: selecting several is in the World\'s Tools, and not in this menu as well', () => {
  const { container } = render(menu(false));
  expect(screen.getByRole('button', { name: /worldBar\.select$/ })).toBeInTheDocument();
  expect(container.querySelector('[aria-label="canvasGestureToggle"]')).toBeNull();
  expect(readFileSync(resolve(__dirname, 'CanvasBoardMenuBody.tsx'), 'utf8')).not.toContain('setCanvasGesture');
});

describe('the history of a surface drawn on its own', () => {
  it('regression: with no World, whose Tools have it, the menu has it', () => {
    const openHistory = vi.fn();
    const onDismiss = vi.fn();
    render(menu(false, { openHistory, onDismiss, history: true }));
    fireEvent.click(within(screen.getByTestId('body')).getByRole('button', { name: /history$/ }));
    expect(openHistory).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('CanvasBoardMenuBody under a host that draws the World', () => {
  const rows = () => ['conversation', 'tutorial', 'history'].filter((name) => within(screen.getByTestId('body')).queryByRole('button', { name: new RegExp(`${name}$`) }));

  it('regression: the history is in the World\'s Tools, once, and the menu has neither the chat nor the tour of a page header the host does not have', () => {
    render(menu(false));
    expect(rows()).toEqual(['conversation', 'tutorial']);
    cleanup();
    const openHistory = vi.fn();
    render(<HostWorldProvider ports={hostWorldPorts()} world={initialWorld()} log={emptyReplayLog()}>{menu(false, { openHistory })}</HostWorldProvider>);
    expect(rows()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: /history$/ }));
    expect(openHistory).toHaveBeenCalledTimes(1);
  });
});
