// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { AGENT_WORLD_COPY_EN as copy } from '@builderforce/knowledge-graph-view';
import { ObjectPanel } from '@builderforce/knowledge-graph-view/testing';
import { installMatchMedia, type PhoneViewportHandle } from '@/test/phoneViewport';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CanvasSurfaceActionsProvider, useCanvasSurfaceActions, type CanvasSurfaceContribution } from '../canvasSurfaceActions';
import { useObjectPanelOpen } from './objectPanelOpen';
import { ObjectKeepAlive } from './ObjectKeepAlive';
import { useObjectView } from './useObjectView';

let viewport: PhoneViewportHandle;
beforeEach(() => { window.localStorage.clear(); viewport = installMatchMedia(1400); });
afterEach(() => { viewport.restore(); cleanup(); });

const setSurface = vi.fn();

/** The open site: contributes its controls the way `CanvasAppWorkspace` does. */
function Site({ contribution }: { contribution: CanvasSurfaceContribution }) {
  const panelOpen = useObjectPanelOpen();
  useCanvasSurfaceActions(() => contribution, [contribution], panelOpen);
  return <div data-testid="site-marker" data-panel-open={panelOpen} />;
}

/** The World's ONE object panel, drawn from the open site's contribution (what `CanvasSurfaceStage` hands the World). */
function SharedPanel({ open, onClose, bodySlot }: { open: boolean; onClose: () => void; bodySlot: (frame: HTMLElement | null) => void }) {
  const view = useObjectView({ open, title: 'Marketing site', onClose, setSurface, bodySlot });
  return view ? <ObjectPanel copy={copy} view={view} /> : null;
}

/** The web host: the kept-alive site (`CanvasObjectPanelRegion`) laid over the shared panel's page frame. */
function Host({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <>
      <ObjectKeepAlive open={open} slot={slot} onClose={onClose}>{children}</ObjectKeepAlive>
      <SharedPanel open={open} onClose={onClose} bodySlot={setSlot} />
    </>
  );
}

function Harness({ open, onClose = vi.fn(), contribution = {} }: { open: boolean; onClose?: () => void; contribution?: CanvasSurfaceContribution }) {
  return (
    <CanvasSurfaceActionsProvider>
      <div data-testid="world">the world</div>
      <Host open={open} onClose={onClose}><Site contribution={contribution} /></Host>
    </CanvasSurfaceActionsProvider>
  );
}

describe('the web object panel — object mode, drawn by the shared panel', () => {
  it('regression: opening an object does not replace the world — the panel overlays it', async () => {
    render(<Harness open />);
    expect(await screen.findByTestId('agent-world-object')).toBeInTheDocument();
    expect(screen.getByTestId('world')).toBeInTheDocument();
    expect(screen.getByTestId('site-marker')).toBeInTheDocument();
    // The drawer controls the width; the page frame fills it, and the kept-alive host is laid over that frame.
    expect(screen.getByTestId('agent-world-object-slot')).toBeInTheDocument();
  });

  it('stays collapsed — nothing mounted, so nothing running — until it is first opened', () => {
    render(<Harness open={false} />);
    expect(screen.queryByTestId('site-marker')).toBeNull();
    expect(screen.queryByTestId('agent-world-object')).toBeNull();
  });

  it('regression: closing the panel returns to the world and the site stays mounted (it keeps running)', async () => {
    const { rerender } = render(<Harness open />);
    await screen.findByTestId('agent-world-object');
    const first = screen.getByTestId('site-marker');
    rerender(<Harness open={false} />);
    expect(screen.queryByTestId('agent-world-object')).toBeNull();
    expect(screen.getByTestId('world')).toBeInTheDocument();
    const marker = screen.getByTestId('site-marker');
    // The very same element: the site was parked, not remounted — a remount would restart it.
    expect(marker).toBe(first);
    expect(marker).toHaveAttribute('data-panel-open', 'false');
    expect(within(screen.getByTestId('object-panel-park')).getByTestId('site-marker')).toBe(marker);
    rerender(<Harness open />);
    await screen.findByTestId('agent-world-object');
    expect(screen.getAllByTestId('site-marker')).toHaveLength(1);
    expect(screen.getByTestId('site-marker')).toBe(first);
  });

  it('the object\'s controls live in the panel header: Play/Stop, Publish, and the panel\'s own X', async () => {
    const stop = vi.fn();
    const run = vi.fn();
    const contribution: CanvasSurfaceContribution = {
      run: { phase: 'live', active: true, toggle: stop },
      publish: { run, active: false },
      liveUrl: 'https://marketing.example.com',
    };
    const onClose = vi.fn();
    render(<Harness open onClose={onClose} contribution={contribution} />);
    const panel = await screen.findByTestId('agent-world-object');
    const header = panel.querySelector('.aw-ohead') as HTMLElement;
    fireEvent.click(within(header).getByRole('button', { name: copy.stop }));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('agent-world-object-address')).toHaveAttribute('data-state', 'live');
    fireEvent.click(within(header).getByTestId('agent-world-object-publish'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Back to the world' })).toBeNull();
    fireEvent.click(within(header).getByRole('button', { name: copy.close }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('regression: Open in new tab opens the live URL with window.open(url, _blank, noopener)', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(<Harness open contribution={{ liveUrl: 'https://marketing.example.com' }} />);
    const button = await screen.findByTestId('agent-world-object-newtab');
    expect(button).not.toHaveAttribute('aria-disabled');
    fireEvent.click(button);
    expect(open).toHaveBeenCalledWith('https://marketing.example.com/', '_blank', 'noopener,noreferrer');
    open.mockRestore();
  });

  it('regression: Open in new tab is disabled, and says why, while nothing is live', async () => {
    render(<Harness open contribution={{ liveUrl: null }} />);
    const button = await screen.findByTestId('agent-world-object-newtab');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('title', expect.stringContaining('no live address'));
  });

  it('regression: Full screen enters and exits (button and Esc) without remounting the site', async () => {
    render(<Harness open contribution={{ liveUrl: 'https://marketing.example.com' }} />);
    await screen.findByTestId('agent-world-object');
    const marker = screen.getByTestId('site-marker');
    fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
    const layer = screen.getByTestId('agent-world-object-full');
    expect(screen.getByTestId('site-marker')).toBe(marker);
    expect(within(layer).getByTestId('agent-world-object-newtab')).toBeInTheDocument();
    fireEvent.click(within(layer).getByRole('button', { name: copy.exitFullScreen }));
    expect(screen.queryByTestId('agent-world-object-full')).toBeNull();
    expect(screen.getByTestId('site-marker')).toBe(marker);
    fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
    expect(screen.getByTestId('agent-world-object-full')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('agent-world-object-full')).toBeNull();
    expect(screen.getByTestId('agent-world-object')).toBeInTheDocument();
    expect(screen.getByTestId('site-marker')).toBe(marker);
  });

  it('regression: full screen and close/re-open never re-parent the kept-alive host (an <iframe> would reload)', async () => {
    function Frame() { return <iframe title="site" data-testid="site-frame" />; }
    const harness = (open: boolean) => (
      <CanvasSurfaceActionsProvider>
        <Host open={open} onClose={vi.fn()}><Frame /></Host>
      </CanvasSurfaceActionsProvider>
    );
    const { rerender } = render(harness(true));
    await screen.findByTestId('agent-world-object');
    const frame = screen.getByTestId('site-frame');
    const parent = frame.parentNode;
    expect(parent).toBe(screen.getByTestId('object-panel-park').firstElementChild);
    fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
    expect(screen.getByTestId('site-frame')).toBe(frame);
    expect(frame.parentNode).toBe(parent);
    fireEvent.click(screen.getByRole('button', { name: copy.exitFullScreen }));
    expect(frame.parentNode).toBe(parent);
    rerender(harness(false));
    expect(frame.parentNode).toBe(parent);
    rerender(harness(true));
    await screen.findByTestId('agent-world-object');
    expect(screen.getByTestId('site-frame')).toBe(frame);
    expect(frame.parentNode).toBe(parent);
  });

  it('regression: an idle open panel runs no requestAnimationFrame loop — the kept-alive host follows its slot by observer and events', async () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    const { rerender } = render(
      <CanvasSurfaceActionsProvider>
        <Host open onClose={vi.fn()}><div data-testid="idle-child" /></Host>
      </CanvasSurfaceActionsProvider>,
    );
    await screen.findByTestId('agent-world-object');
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
    await screen.findByTestId('agent-world-object');
    expect(screen.queryByTestId('object-panel-back')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to the world' })).toBeNull();
  });

  it('puts Files / Terminal in the panel\'s foot', async () => {
    render(<Harness open contribution={{ controls: <button type="button">Terminal</button> }} />);
    const foot = await screen.findByTestId('agent-world-object-foot');
    expect(within(foot).getByRole('button', { name: 'Terminal' })).toBeInTheDocument();
  });

  it('regression: a closed panel contributes nothing to the board\'s own bar', async () => {
    const contribution: CanvasSurfaceContribution = { publish: { run: vi.fn(), active: false } };
    const { rerender } = render(<Harness open contribution={contribution} />);
    await screen.findByTestId('agent-world-object-publish');
    rerender(<Harness open={false} contribution={contribution} />);
    expect(screen.queryByTestId('agent-world-object-publish')).toBeNull();
  });

  it('regression: the running preview mounts in the World drawer without a modal backdrop', async () => {
    render(<CanvasSurfaceActionsProvider><Host open onClose={vi.fn()}><iframe title="Shop preview" /></Host></CanvasSurfaceActionsProvider>);
    const panel = await screen.findByTestId('agent-world-object');
    expect(panel).not.toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTitle('Shop preview')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-world-object-full')).toBeNull();
  });
});

describe('regression: the object panel is laid out as the mockup\'s', () => {
  it('regression: ONE compact header — the name with its kind tag, Stop, Publish, Full screen and the X; no Open in new tab there when the address row has it', async () => {
    const contribution: CanvasSurfaceContribution = {
      kind: 'Website',
      run: { phase: 'live', active: true, toggle: vi.fn() },
      publish: { run: vi.fn(), active: false },
      liveUrl: 'https://shop.example',
      previewToolbar: <div data-testid="address-row"><button type="button" data-testid="row-open-tab">open</button></div>,
    };
    render(<Harness open contribution={contribution} />);
    const panel = await screen.findByTestId('agent-world-object');
    const header = panel.querySelector('.aw-ohead') as HTMLElement;
    expect(within(header).getByTestId('agent-world-object-kind')).toHaveTextContent('Website');
    expect(within(header).getByRole('button', { name: copy.stop })).toBeInTheDocument();
    expect(within(header).getByTestId('agent-world-object-publish')).toBeInTheDocument();
    expect(within(header).getByTestId('agent-world-object-fullscreen')).toBeInTheDocument();
    expect(within(panel).queryByTestId('agent-world-object-newtab')).toBeNull();
    expect(within(panel).getByTestId('address-row')).toBeInTheDocument();
    expect(within(header).queryByTestId('address-row')).toBeNull();
  });

  it('regression: the readings (Preview · Code) are in the header, not a row of their own', async () => {
    const contribution: CanvasSurfaceContribution = { readings: { available: ['preview', 'code'], active: 'preview' } };
    render(<Harness open contribution={contribution} />);
    const panel = await screen.findByTestId('agent-world-object');
    const readings = within(panel).getByTestId('agent-world-object-readings');
    expect(readings.closest('.aw-ohead')).not.toBeNull();
    expect(within(readings).getAllByRole('button').length).toBeGreaterThan(0);
  });

  it('regression: the foot carries the panel foot (Problems, Terminal) instead of the view bar\'s App group, and the note that the world stays live', async () => {
    const contribution: CanvasSurfaceContribution = {
      foot: <button type="button">Problems (2)</button>,
      controls: <span>App group caption</span>,
    };
    render(<Harness open contribution={contribution} />);
    const foot = await screen.findByTestId('agent-world-object-foot');
    expect(within(foot).getByRole('button', { name: 'Problems (2)' })).toBeInTheDocument();
    expect(within(foot).queryByText('App group caption')).toBeNull();
    expect(within(foot).getByTestId('agent-world-object-note')).toHaveTextContent('The world stays live behind this panel. Drag its edge to resize.');
  });
});
