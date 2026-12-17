import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AGENT_WORLD_COPY_EN } from '@builderforce/knowledge-graph-view';
import { ObjectPanel } from '@builderforce/knowledge-graph-view/testing';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';

/**
 * A surface opened in the World is the ONE object panel's body; what the surface contributes to the bar (Insights' days window,
 * Ideas' Prove it) rides the panel's slim bar, since the flat board's row is not on screen in the World.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@/lib/widgets/PinsProvider', () => ({ usePins: () => ({ pinned: [], loading: false }) }));
vi.mock('@/components/widgets/WidgetGrid', () => ({ WidgetGrid: () => null }));
vi.mock('@/components/widgets/ReorderableWidgetGrid', () => ({ ReorderableWidgetGrid: () => null }));
vi.mock('@/components/insights/LensShell', () => ({
  DaysWindowSelect: ({ value }: { value: number }) => <select aria-label="Days window" data-testid="days-window" value={value} onChange={() => undefined}><option value={value}>{value}</option></select>,
}));

const { surfacePanelView, useSurfacePanelView } = await import('./useSurfacePanelView');
const { CanvasSurfaceActionsProvider } = await import('../canvasSurfaceActions');
const { CanvasInsightsSurface } = await import('../CanvasInsightsSurface');
const { CanvasIdeasSurface } = await import('../CanvasIdeasSurface');
const { renderWithPhase } = await import('../phase/testPhaseProvider');

describe('surfacePanelView — the pure mapping', () => {
  it('maps a surface to a chromeless, non-runnable panel model with its title, body and close', () => {
    const onClose = vi.fn();
    const body = <p>body</p>;
    const view = surfacePanelView({ title: 'Insights', body, onClose });
    expect(view).toEqual({ title: 'Insights', body, onClose, running: false, runnable: false, chromeless: true });
    expect('toolbar' in view).toBe(false);
    expect('status' in view).toBe(false);
  });

  it('carries the surface\'s contributed controls as the toolbar and its status as the status', () => {
    const controls = <select aria-label="Window" />;
    const view = surfacePanelView({ title: 'Insights', body: null, onClose: vi.fn(), controls, status: 'Live' });
    expect(view.toolbar).toBe(controls);
    expect(view.status).toBe('Live');
    expect(view.chromeless).toBe(true);
  });
});

/** The stage's half: the hook turns the open surface (and what it contributed) into the panel the World draws. */
function PanelHarness({ surface, body, object = null, onRename }: {
  surface: CanvasSurfaceId; body: ReactNode; object?: { kind: 'document'; title: string } | null; onRename?: (title: string) => void;
}) {
  const view = useSurfacePanelView({ surface, body, object, onClose: () => undefined, onRename });
  return view ? <ObjectPanel copy={AGENT_WORLD_COPY_EN} view={view} /> : null;
}

function renderPanel(surface: CanvasSurfaceId, body: ReactNode) {
  renderWithPhase(<CanvasSurfaceActionsProvider><PanelHarness surface={surface} body={body} /></CanvasSurfaceActionsProvider>, { phase: 'measure', signals: {} });
  return screen.getByTestId('agent-world-object');
}

describe('regression: a surface\'s own controls in the World panel', () => {
  it('regression: Insights\' days-window select is in the World panel\'s bar', () => {
    const panel = renderPanel('insights', <CanvasInsightsSurface onExit={vi.fn()} />);
    expect(within(panel.querySelector('.aw-ohead') as HTMLElement).getByText('Insights')).toBeInTheDocument();
    const bar = within(panel).getByTestId('agent-world-object-bar');
    expect(within(bar).getByTestId('days-window')).toBeInTheDocument();
  });

  it('regression: the surface sits in the panel-body wrapper that makes it fill the panel (not its stage-sized offsets)', () => {
    const panel = renderPanel('insights', <section data-testid="the-surface" />);
    const wrapper = within(panel).getByTestId('world-panel-body');
    expect(wrapper.className).toContain('panelBody');
    expect(wrapper.parentElement?.classList.contains('aw-obody')).toBe(true);
    expect(wrapper).toContainElement(screen.getByTestId('the-surface'));
  });

  it('regression: Ideas offers Prove it in the World panel\'s bar, and pressing it proves the idea', () => {
    const prove = { run: vi.fn() };
    const panel = renderPanel('ideas', <CanvasIdeasSurface nodes={[]} onOpenObject={vi.fn()} onExit={vi.fn()} prove={prove} />);
    const bar = within(panel).getByTestId('agent-world-object-bar');
    fireEvent.click(within(bar).getByRole('button', { name: 'Prove it' }));
    expect(prove.run).toHaveBeenCalledTimes(1);
  });

  it('regression: opening Ideas in the World panel settles — a Prove handler rebuilt on every contribution does not loop', () => {
    // The session's handlers are rebuilt whenever a contribution changes (the Brain vocabulary reads them). Ideas re-published
    // on the handler's identity, so each publish rebuilt the handler and published again: "Maximum update depth exceeded".
    const run = vi.fn();
    const rendered = vi.fn();
    function SessionLike() {
      const view = useSurfacePanelView({
        surface: 'ideas',
        // A fresh handler every render, as the session's are after a contribution changes.
        body: <CanvasIdeasSurface nodes={[]} onOpenObject={vi.fn()} onExit={vi.fn()} prove={{ run }} />,
        object: null,
        onClose: () => undefined,
      });
      rendered();
      return view ? <ObjectPanel copy={AGENT_WORLD_COPY_EN} view={view} /> : null;
    }
    renderWithPhase(<CanvasSurfaceActionsProvider><SessionLike /></CanvasSurfaceActionsProvider>, { phase: 'idea', signals: {} });
    expect(rendered.mock.calls.length).toBeLessThan(10);
    fireEvent.click(within(screen.getByTestId('agent-world-object-bar')).getByRole('button', { name: 'Prove it' }));
    // The press reaches the latest handler.
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('regression: Ideas draws no Prove it where proving is unavailable (a local-only board)', () => {
    const panel = renderPanel('ideas', <CanvasIdeasSurface nodes={[]} onOpenObject={vi.fn()} onExit={vi.fn()} prove={{ run: vi.fn(), available: false }} />);
    expect(within(panel).queryByRole('button', { name: 'Prove it' })).toBeNull();
    expect(within(panel).queryByTestId('agent-world-object-bar')).toBeNull();
  });
});

describe('regression: renaming the object a surface panel shows', () => {
  const renderWith = (surface: CanvasSurfaceId, onRename: (title: string) => void) =>
    renderWithPhase(<CanvasSurfaceActionsProvider>
      <PanelHarness surface={surface} body={<p>body</p>} object={{ kind: 'document', title: 'Demo script' }} onRename={onRename} />
    </CanvasSurfaceActionsProvider>, { phase: 'measure', signals: {} });

  it('an object-scoped surface passes the host\'s rename to the panel title', () => {
    const onRename = vi.fn();
    renderWith('page', onRename);
    fireEvent.click(screen.getByTestId('agent-world-object-rename'));
    fireEvent.change(screen.getByTestId('agent-world-object-rename-input'), { target: { value: 'Launch script' } });
    fireEvent.click(screen.getByTestId('agent-world-object-rename-save'));
    expect(onRename).toHaveBeenCalledWith('Launch script');
  });

  it('a board surface keeps its fixed name: no rename', () => {
    renderWith('graph', vi.fn());
    expect(screen.queryByTestId('agent-world-object-rename')).toBeNull();
  });
});
