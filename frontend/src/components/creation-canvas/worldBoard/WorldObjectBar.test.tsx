// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { WorldObjectBar } = await import('./WorldObjectBar');

const setObjectPicker = vi.fn();
const setDrawing = vi.fn();
const setCanvasGesture = vi.fn();
const camera = { fit: vi.fn(), fromAbove: vi.fn() };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function bar({ surface = 'room', editable = true, drawing = null as object | null, phone = false, openCardId = null as string | null, objectPickerOpen = false, canvasGesture = 'pan', container = undefined as HTMLElement | undefined } = {}) {
  render(<CanvasTestValues
    board={{ worldCameraRef: { current: camera } } as never}
    boardState={{ surface, surfaceOrigin: null, phoneViewport: phone, presentMode: false, objectPickerOpen, setObjectPicker, setNodePanel: vi.fn(), drawing, setDrawing, canvasGesture, setCanvasGesture } as never}
    sessionState={{ dockPanel: null, openCardId } as never}
    runtime={{ cardsEditable: editable } as never}
    host={{}}
  ><WorldObjectBar /></CanvasTestValues>, container && { container });
}

describe('the bar over the World\'s ground', () => {
  it('adds, selects several, draws from above, and shows it all', () => {
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Add object' }));
    expect(setObjectPicker).toHaveBeenCalledWith({ anchor: { x: expect.any(Number), y: expect.any(Number) } });
    fireEvent.click(screen.getByRole('button', { name: 'Select several' }));
    expect(setCanvasGesture.mock.calls[0]![0]('pan')).toBe('select');
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }));
    expect(camera.fromAbove).toHaveBeenCalledTimes(1);
    expect(setDrawing).toHaveBeenCalledWith(expect.objectContaining({ tool: expect.any(String) }));
    fireEvent.click(screen.getByRole('button', { name: 'See everything' }));
    expect(camera.fit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Map from above' }));
    expect(camera.fromAbove).toHaveBeenCalledTimes(2);
    expect(camera.fit).toHaveBeenCalledTimes(2);
  });

  it('regression: it is one row with one Tab stop, and the arrow keys reach every icon, Map from above too', () => {
    bar();
    const icons = within(screen.getByRole('toolbar')).getAllByRole('button');
    expect(icons).toHaveLength(5);
    expect(icons.filter((icon) => icon.tabIndex === 0)).toEqual([icons[0]]);
    icons[0]!.focus();
    for (const next of icons.slice(1)) {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
      expect(next).toHaveFocus();
      expect(next).toHaveAttribute('tabindex', '0');
    }
    expect(screen.getByRole('button', { name: 'Map from above' })).toHaveFocus();
  });

  it('regression: Select several stays pressed while the picker that Add opened is open too', () => {
    bar({ objectPickerOpen: true, canvasGesture: 'select' });
    expect(screen.getByRole('button', { name: 'Add object' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Select several' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('regression: what acts once is not announced as a switch that is off, and the row\'s name covers arranging and looking', () => {
    bar();
    for (const name of ['Draw', 'See everything', 'Map from above']) expect(screen.getByRole('button', { name })).not.toHaveAttribute('aria-pressed');
    expect(screen.getByRole('toolbar', { name: 'Arrange and view the ground' })).toBeInTheDocument();
  });

  it('regression: on a phone one icon brings out the questions and the timeline, and puts them away again', () => {
    bar({ phone: true });
    const row = screen.getByTestId('world-object-bar');
    const tools = screen.getByRole('button', { name: 'Questions and timeline' });
    expect(row).toHaveAttribute('data-tools', 'folded');
    fireEvent.click(tools);
    expect(row).toHaveAttribute('data-tools', 'open');
    expect(tools).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(tools);
    expect(row).toHaveAttribute('data-tools', 'folded');
  });

  it('regression: the bar stands over the timeline\'s real height, also when a recorded time wraps, and over none once it is folded', async () => {
    let height = 64;
    const resized = new Set<ResizeObserverCallback>();
    vi.stubGlobal('ResizeObserver', class { constructor(private cb: ResizeObserverCallback) {} observe() { resized.add(this.cb); } unobserve() {} disconnect() { resized.delete(this.cb); } });
    const shell = document.createElement('div'), timeline = document.createElement('footer');
    shell.dataset.canvasShell = '';
    timeline.className = 'aw-timeline';
    Object.defineProperty(timeline, 'offsetHeight', { get: () => height });
    shell.append(timeline, document.createElement('div'));
    document.body.append(shell);
    const foot = () => shell.style.getPropertyValue('--world-foot');
    try {
      bar({ phone: true, container: shell.lastElementChild as HTMLElement });
      expect(foot()).toBe('');
      const tools = screen.getByRole('button', { name: 'Questions and timeline' });
      fireEvent.click(tools);
      expect(foot()).toBe('64px');
      height = 203;
      for (const cb of resized) cb([], {} as ResizeObserver);
      await waitFor(() => expect(foot()).toBe('203px'));
      fireEvent.click(tools);
      expect(foot()).toBe('');
    } finally {
      cleanup();
      shell.remove();
      vi.unstubAllGlobals();
    }
  });

  it('a desktop, where both are always out, has no such icon and folds nothing', () => {
    bar();
    expect(screen.getByTestId('world-object-bar')).not.toHaveAttribute('data-tools');
    expect(screen.queryByRole('button', { name: 'Questions and timeline' })).toBeNull();
  });

  it('offers a reader who cannot edit only looking and selecting', () => {
    bar({ editable: false });
    expect(screen.queryByRole('button', { name: 'Add object' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Draw' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Select several' })).toBeInTheDocument();
  });

  it.each([false, true])('regression: the row inside the styled box is the toolbar, by its translated name (phone: %s)', (phone) => {
    bar({ phone });
    const toolbar = screen.getByRole('toolbar', { name: 'Arrange and view the ground' });
    expect(toolbar.parentElement).toBe(screen.getByTestId('world-object-bar'));
    expect(within(toolbar).getAllByRole('button')).toHaveLength(screen.getAllByRole('button').length);
  });

  it.each<[string, Parameters<typeof bar>[0]]>([
    ['the conversation is open in the panel', { surface: 'chat' }],
    ['the pen is in hand', { drawing: { tool: 'pen' } }],
    ['a card covers the phone', { phone: true, openCardId: 'n1' }],
  ])('steps aside while %s', (_when, state) => {
    bar(state);
    expect(screen.queryByTestId('world-object-bar')).toBeNull();
  });
});
