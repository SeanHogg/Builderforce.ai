// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('regression: Select several stays pressed while the picker that Add opened is open too', () => {
    bar({ objectPickerOpen: true, canvasGesture: 'select' });
    expect(screen.getByRole('button', { name: 'Add object' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Select several' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Draw' })).toHaveAttribute('aria-pressed', 'false');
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

  it.each<[string, Parameters<typeof bar>[0]]>([
    ['the conversation is open in the panel', { surface: 'chat' }],
    ['the pen is in hand', { drawing: { tool: 'pen' } }],
    ['a card covers the phone', { phone: true, openCardId: 'n1' }],
  ])('steps aside while %s', (_when, state) => {
    bar(state);
    expect(screen.queryByTestId('world-object-bar')).toBeNull();
  });
});
