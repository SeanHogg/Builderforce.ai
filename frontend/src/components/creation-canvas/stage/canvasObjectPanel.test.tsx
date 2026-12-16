// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { installMatchMedia, type PhoneViewportHandle } from '@/test/phoneViewport';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CanvasSurfaceActionsProvider, useCanvasSurfaceActions, type CanvasSurfaceContribution } from '../canvasSurfaceActions';
import { useObjectPanelOpen } from './objectPanelOpen';
import { CanvasObjectPanel } from './CanvasObjectPanel';

let viewport: PhoneViewportHandle;
beforeEach(() => { window.localStorage.clear(); viewport = installMatchMedia(1400); });
afterEach(() => { viewport.restore(); cleanup(); });

/** The open site: contributes its controls the way `CanvasAppWorkspace` does. */
function Site({ contribution }: { contribution: CanvasSurfaceContribution }) {
  const panelOpen = useObjectPanelOpen();
  useCanvasSurfaceActions(() => contribution, [contribution], panelOpen);
  return <div data-testid="site-marker" data-panel-open={panelOpen} />;
}

function Harness({ open, onClose = vi.fn(), contribution = {} }: { open: boolean; onClose?: () => void; contribution?: CanvasSurfaceContribution }) {
  return (
    <CanvasSurfaceActionsProvider>
      <div data-testid="world">the world</div>
      <CanvasObjectPanel open={open} onClose={onClose} title="Marketing site" setSurface={vi.fn()}>
        <Site contribution={contribution} />
      </CanvasObjectPanel>
    </CanvasSurfaceActionsProvider>
  );
}

describe('CanvasObjectPanel — object mode', () => {
  it('regression: opening an object does not replace the world — the panel overlays it', async () => {
    render(<Harness open />);
    const dialog = await screen.findByRole('dialog', { name: 'Marketing site' });
    expect(screen.getByTestId('world')).toBeInTheDocument();
    expect(screen.getByTestId('site-marker')).toBeInTheDocument();
    // The drawer controls the width. The editor fills it after each resize.
    expect(dialog.style.left).toBe('0px');
    expect(dialog.style.width).toBe('100%');
  });

  it('stays collapsed — nothing mounted, so nothing running — until it is first opened', () => {
    render(<Harness open={false} />);
    expect(screen.queryByTestId('site-marker')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('regression: closing the panel returns to the world and the site stays mounted (it keeps running)', async () => {
    const { rerender } = render(<Harness open />);
    await screen.findByRole('dialog');
    const first = screen.getByTestId('site-marker');
    rerender(<Harness open={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('world')).toBeInTheDocument();
    const marker = screen.getByTestId('site-marker');
    // The very same element: the site was parked, not remounted — a remount would restart it.
    expect(marker).toBe(first);
    expect(marker).toHaveAttribute('data-panel-open', 'false');
    expect(within(screen.getByTestId('object-panel-park')).getByTestId('site-marker')).toBe(marker);
    rerender(<Harness open />);
    await screen.findByRole('dialog');
    expect(screen.getAllByTestId('site-marker')).toHaveLength(1);
    expect(screen.getByTestId('site-marker')).toBe(first);
  });

  it('the object\'s controls live in the panel header: Play/Stop, Publish, and the panel\'s own X', async () => {
    const run = vi.fn();
    const stop = vi.fn();
    const contribution: CanvasSurfaceContribution = {
      runControl: <button type="button" onClick={stop}>Stop</button>,
      publish: { run, active: false },
      status: <span>Live · marketing.example.com</span>,
    };
    const onClose = vi.fn();
    render(<Harness open onClose={onClose} contribution={contribution} />);
    const actions = await screen.findByTestId('object-panel-actions');
    expect(within(actions).getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    expect(within(actions).getByText('Live · marketing.example.com')).toBeInTheDocument();
    fireEvent.click(within(actions).getByTestId('object-panel-publish'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Back to the world' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('regression: Open in new tab opens the live URL with window.open(url, _blank, noopener)', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(<Harness open contribution={{ liveUrl: 'https://marketing.example.com' }} />);
    const button = await screen.findByTestId('object-panel-open-tab');
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(open).toHaveBeenCalledWith('https://marketing.example.com', '_blank', 'noopener');
    open.mockRestore();
  });

  it('regression: Open in new tab is disabled, and says why, while nothing is live', async () => {
    render(<Harness open contribution={{ liveUrl: null }} />);
    const button = await screen.findByTestId('object-panel-open-tab');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', expect.stringContaining('no live address'));
  });

  it('regression: Full screen enters and exits (button and Esc) without remounting the site', async () => {
    render(<Harness open contribution={{ liveUrl: 'https://marketing.example.com' }} />);
    await screen.findByRole('dialog', { name: 'Marketing site' });
    const marker = screen.getByTestId('site-marker');
    fireEvent.click(screen.getByTestId('object-panel-fullscreen'));
    const layer = screen.getByTestId('object-panel-fullscreen-layer');
    expect(screen.getByTestId('site-marker')).toBe(marker);
    expect(within(layer).getByTestId('object-panel-open-tab')).toBeInTheDocument();
    fireEvent.click(within(layer).getByRole('button', { name: 'Exit full screen' }));
    expect(screen.queryByTestId('object-panel-fullscreen-layer')).toBeNull();
    expect(screen.getByTestId('site-marker')).toBe(marker);
    fireEvent.click(screen.getByTestId('object-panel-fullscreen'));
    expect(screen.getByTestId('object-panel-fullscreen-layer')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('object-panel-fullscreen-layer')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Marketing site' })).toBeInTheDocument();
    expect(screen.getByTestId('site-marker')).toBe(marker);
  });

  it('regression: full screen and close/re-open never re-parent the kept-alive host (an <iframe> would reload)', async () => {
    function Frame() { return <iframe title="site" data-testid="site-frame" />; }
    const harness = (open: boolean) => (
      <CanvasSurfaceActionsProvider>
        <CanvasObjectPanel open={open} onClose={vi.fn()} title="Marketing site" setSurface={vi.fn()}><Frame /></CanvasObjectPanel>
      </CanvasSurfaceActionsProvider>
    );
    const { rerender } = render(harness(true));
    await screen.findByRole('dialog', { name: 'Marketing site' });
    const frame = screen.getByTestId('site-frame');
    const parent = frame.parentNode;
    expect(parent).toBe(screen.getByTestId('object-panel-park').firstElementChild);
    fireEvent.click(screen.getByTestId('object-panel-fullscreen'));
    expect(screen.getByTestId('site-frame')).toBe(frame);
    expect(frame.parentNode).toBe(parent);
    fireEvent.click(screen.getByTestId('object-panel-fullscreen'));
    expect(frame.parentNode).toBe(parent);
    rerender(harness(false));
    expect(frame.parentNode).toBe(parent);
    rerender(harness(true));
    await screen.findByRole('dialog', { name: 'Marketing site' });
    expect(screen.getByTestId('site-frame')).toBe(frame);
    expect(frame.parentNode).toBe(parent);
  });

  it('regression: an idle open panel runs no requestAnimationFrame loop — the kept-alive host follows its slot by observer and events', async () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    const { rerender } = render(
      <CanvasSurfaceActionsProvider>
        <CanvasObjectPanel open onClose={vi.fn()} title="Marketing site" setSurface={vi.fn()}><div data-testid="idle-child" /></CanvasObjectPanel>
      </CanvasSurfaceActionsProvider>,
    );
    await screen.findByRole('dialog', { name: 'Marketing site' });
    await new Promise((resolve) => { setTimeout(resolve, 120); });
    const settled = raf.mock.calls.length;
    await new Promise((resolve) => { setTimeout(resolve, 120); });
    expect(raf.mock.calls.length).toBe(settled);
    // A window resize still repositions the host without any frame being requested for it.
    fireEvent(window, new Event('resize'));
    expect(raf.mock.calls.length).toBe(settled);
    rerender(<CanvasSurfaceActionsProvider><div /></CanvasSurfaceActionsProvider>);
    raf.mockRestore();
  });

  it('regression: no "Back to the world" control renders at 360px either', async () => {
    viewport.restore();
    viewport = installMatchMedia(360);
    render(<Harness open />);
    await screen.findByRole('dialog', { name: 'Marketing site' });
    expect(screen.queryByTestId('object-panel-back')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to the world' })).toBeNull();
  });

  it('puts Files / Terminal in the panel\'s foot', async () => {
    render(<Harness open contribution={{ controls: <button type="button">Terminal</button> }} />);
    const foot = await screen.findByTestId('object-panel-foot');
    expect(within(foot).getByRole('button', { name: 'Terminal' })).toBeInTheDocument();
  });

  it('regression: a closed panel contributes nothing to the board\'s own bar', async () => {
    const contribution: CanvasSurfaceContribution = { publish: { run: vi.fn(), active: false } };
    const { rerender } = render(<Harness open contribution={contribution} />);
    await screen.findByTestId('object-panel-publish');
    rerender(<Harness open={false} contribution={contribution} />);
    expect(screen.queryByTestId('object-panel-publish')).toBeNull();
  });
  it('regression: the running preview mounts in the World drawer without a modal backdrop', async () => {
    const slot = document.createElement('div');
    document.body.append(slot);
    try {
      render(<CanvasSurfaceActionsProvider><CanvasObjectPanel target={slot} open title="Shop" setSurface={vi.fn()} onClose={vi.fn()}>
        <iframe title="Shop preview" />
      </CanvasObjectPanel></CanvasSurfaceActionsProvider>);
      const panel = await within(slot).findByRole('dialog', { name: 'Shop' });
      expect(panel).not.toHaveAttribute('aria-modal', 'true');
      expect(screen.getByTitle('Shop preview')).toBeInTheDocument();
      expect(document.querySelector('[data-testid="object-panel-fullscreen-layer"]')).toBeNull();
    } finally { slot.remove(); }
  });

});

describe('regression: the object panel is laid out as the mockup\'s', () => {
  it('regression: ONE compact header — the name with its kind tag, Stop, Publish, Full screen and the X; no Open in new tab there when the address row has it', async () => {
    const contribution: CanvasSurfaceContribution = {
      kind: 'Website',
      runControl: <button type="button">Stop</button>,
      publish: { run: vi.fn(), active: false },
      liveUrl: 'https://shop.example',
      previewToolbar: <div data-testid="address-row"><button type="button" data-testid="row-open-tab">open</button></div>,
    };
    render(<Harness open contribution={contribution} />);
    const dialog = await screen.findByRole('dialog', { name: 'Marketing site' });
    const header = dialog.querySelector('header') as HTMLElement;
    expect(within(header).getByTestId('object-panel-kind')).toHaveTextContent('Website');
    expect(within(header).getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    expect(within(header).getByTestId('object-panel-publish')).toBeInTheDocument();
    expect(within(header).getByTestId('object-panel-fullscreen')).toBeInTheDocument();
    expect(within(header).queryByTestId('object-panel-open-tab')).toBeNull();
    expect(within(dialog).getByTestId('address-row')).toBeInTheDocument();
    expect(within(header).queryByTestId('address-row')).toBeNull();
  });

  it('regression: the readings (Preview · Code) are in the header, not a row of their own', async () => {
    const contribution: CanvasSurfaceContribution = { readings: { available: ['preview', 'code'], active: 'preview' } };
    render(<Harness open contribution={contribution} />);
    const dialog = await screen.findByRole('dialog', { name: 'Marketing site' });
    const readings = within(dialog).getByTestId('object-panel-readings');
    expect(readings.closest('header')).not.toBeNull();
    expect(within(readings).getAllByRole('button').length).toBeGreaterThan(0);
  });

  it('regression: the foot carries the panel foot (Problems, Terminal) instead of the view bar\'s App group, and the note that the world stays live', async () => {
    const contribution: CanvasSurfaceContribution = {
      foot: <button type="button">Problems (2)</button>,
      controls: <span>App group caption</span>,
    };
    render(<Harness open contribution={contribution} />);
    const foot = await screen.findByTestId('object-panel-foot');
    expect(within(foot).getByRole('button', { name: 'Problems (2)' })).toBeInTheDocument();
    expect(within(foot).queryByText('App group caption')).toBeNull();
    expect(within(foot).getByTestId('object-panel-note')).toHaveTextContent('The world stays live behind this panel. Drag its edge to resize.');
  });
});
