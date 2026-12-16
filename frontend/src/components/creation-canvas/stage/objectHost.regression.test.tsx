// @vitest-environment jsdom
/**
 * AE-G105: the web Canvas draws its open app through the World's ONE object panel. The shell renders the shared `ObjectPanel`
 * from the web's object view; the app stays alive in the web host and is laid over the panel's page frame (never re-parented);
 * and a lot's or kiosk's Run in the world reaches the app's own Play on the web, as it does in the editor.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useContext, useState, type ReactNode } from 'react';
import { AgentWorldSurface } from '@builderforce/knowledge-graph-view';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '@builderforce/knowledge-graph-view/testing';
import { installMatchMedia, type PhoneViewportHandle } from '@/test/phoneViewport';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CanvasSurfaceActionsProvider, useCanvasSurfaceActions, type CanvasSurfaceContribution } from '../canvasSurfaceActions';
import { useObjectPanelOpen } from './objectPanelOpen';
import { ObjectKeepAlive } from './ObjectKeepAlive';
import { useObjectView } from './useObjectView';

let viewport: PhoneViewportHandle;
beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); viewport = installMatchMedia(1400); });
afterEach(() => { viewport.restore(); cleanup(); });

const APP = { id: 'canvas:app', title: 'App', landmark: 'app' as const };
const setSurface = vi.fn();

/** The app: its preview frame, and the controls it contributes once it has mounted (as `CanvasAppWorkspace` does). */
function App({ contribution }: { contribution: CanvasSurfaceContribution }) {
  const shown = useObjectPanelOpen();
  useCanvasSurfaceActions(() => contribution, [contribution], shown);
  return <iframe title="Preview" data-testid="preview" />;
}

/** What the stage last read of the shell's site port. */
const probe = vi.hoisted(() => ({ site: null as WorkspaceSiteValue | null }));
/** A stage that reads the shell's site port, as the world's lots and kiosks do. */
function SiteProbe() {
  probe.site = useContext(WorkspaceSiteContext);
  return null;
}

/** The web Canvas in small: the region's kept-alive app, and the stage's object view handed to the ONE World shell. */
function WebCanvas({ open, onPlace = vi.fn(), children }: { open: boolean; onPlace?: (id: string) => void; children: ReactNode }) {
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  const objectView = useObjectView({ open, title: 'App', onClose: vi.fn(), setSurface, bodySlot: setFrame });
  return (
    <>
      <ObjectKeepAlive open={open} slot={frame} onClose={vi.fn()}>{children}</ObjectKeepAlive>
      <AgentWorldSurface stage={<SiteProbe />} places={[APP]} onPlace={onPlace} {...(objectView && { objectView })} />
    </>
  );
}

const canvas = (open: boolean, contribution: CanvasSurfaceContribution = {}, onPlace?: (id: string) => void) => (
  <CanvasSurfaceActionsProvider>
    <WebCanvas open={open} {...(onPlace && { onPlace })}><App contribution={contribution} /></WebCanvas>
  </CanvasSurfaceActionsProvider>
);

describe('regression: the web host renders the shared object panel', () => {
  it('regression: the open app is the World\'s shared ObjectPanel in the drawer, with the app laid over its page frame', async () => {
    render(canvas(true, { kind: 'Website', run: { phase: 'live', active: true, toggle: vi.fn() } }));
    const drawer = screen.getByTestId('agent-world-drawer');
    const panel = await within(drawer).findByTestId('agent-world-object');
    expect(within(panel).getByTestId('agent-world-object-kind')).toHaveTextContent('Website');
    expect(within(panel).getByTestId('agent-world-object-run')).toBeInTheDocument();
    const preview = screen.getByTestId('preview');
    // Kept alive in the web host's park, never inside the panel: the panel's frame is empty and the host is laid over it.
    expect(within(screen.getByTestId('object-panel-park')).getByTestId('preview')).toBe(preview);
    expect(within(panel).getByTestId('agent-world-object-slot').childElementCount).toBe(0);
    const host = screen.getByTestId('object-panel-park').firstElementChild as HTMLElement;
    expect(host.style.position).toBe('fixed');
  });

  it('regression: the preview is never remounted or re-parented as the panel opens, closes, resizes and goes full screen', async () => {
    const { rerender } = render(canvas(true));
    await screen.findByTestId('agent-world-object');
    const preview = screen.getByTestId('preview');
    const parent = preview.parentNode;
    fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
    expect(screen.getByTestId('preview')).toBe(preview);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('agent-world-object-full')).toBeNull();
    fireEvent.keyDown(screen.getByTestId('agent-world-resizer'), { key: 'ArrowRight' });
    fireEvent(window, new Event('resize'));
    expect(screen.getByTestId('preview')).toBe(preview);
    rerender(canvas(false));
    expect(screen.queryByTestId('agent-world-object')).toBeNull();
    expect(screen.getByTestId('preview')).toBe(preview);
    rerender(canvas(true));
    await screen.findByTestId('agent-world-object');
    expect(screen.getByTestId('preview')).toBe(preview);
    expect(preview.parentNode).toBe(parent);
  });
});

describe('regression: Run from a lot runs on the web', () => {
  it('regression: a lot\'s Run opens the app and presses its own Play once the app has contributed it', async () => {
    const toggle = vi.fn();
    const contribution: CanvasSurfaceContribution = { run: { phase: 'idle', active: false, toggle } };
    let opened = false;
    const onPlace = vi.fn(() => { opened = true; });
    const { rerender } = render(canvas(false, contribution, onPlace));
    act(() => probe.site!.placeAction!('canvas:app', 'run'));
    expect(onPlace).toHaveBeenCalledWith('canvas:app');
    expect(toggle).not.toHaveBeenCalled();
    // The host opens the app surface (`setSurface('app')`); the app mounts, contributes its Play, and the ask runs it once.
    rerender(canvas(opened, contribution, onPlace));
    await screen.findByTestId('agent-world-object');
    await waitFor(() => expect(toggle).toHaveBeenCalledTimes(1));
    // On the open app, Run runs at once.
    act(() => probe.site!.placeAction!('canvas:app', 'run'));
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(onPlace).toHaveBeenCalledTimes(1);
  });
});
