// @vitest-environment jsdom
/**
 * WP-K on the web Canvas: under the top bar the World draws no project menu, so the top bar's ONE project picker lists the
 * World's Sites and Library actions and answers What's where's `pop:proj`; and the timeline gets the workforce budget.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext, useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialWorld } from '@builderforce/agent-world';

const seen = vi.hoisted(() => ({ props: undefined as Record<string, unknown> | undefined, world: undefined as unknown, selectRoot: vi.fn() }));

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(''), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: vi.fn() }) }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('../workforce/useWorldWorkforce', () => ({ useWorldWorkforce: () => ({ world: seen.world, onAnswer: undefined, controls: null }) }));

vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@builderforce/knowledge-graph-view')>();
  /** Stands in for the shell: its header tools publish the stage's sites the way `usePublishProjectSites` does. */
  function FakeShell(props: Record<string, unknown>) {
    seen.props = props;
    const sink = useContext(actual.WorldProjectSitesContext);
    useEffect(() => {
      sink?.({ heading: 'Sites in this project', sites: [{ rootId: 'r1', title: 'shop' }, { rootId: 'r2', title: 'docs' }], current: 'r1', selectRoot: seen.selectRoot });
      return () => sink?.(null);
    }, [sink]);
    return <div data-testid="agent-world-surface" />;
  }
  return { ...actual, KnowledgeGraphView: () => <canvas data-testid="world-graph" />, AgentWorldSurface: FakeShell };
});

vi.mock('@builderforce/knowledge-browser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-browser')>()),
  createKnowledgeSource: () => ({ dispose: vi.fn() }),
}));

import { CanvasWorldSurface } from './CanvasWorldSurface';
import { ProjectSwitcher } from './chrome/ProjectSwitcher';
import { useWorldHeaderToolsMount, WorldHeaderToolsProvider } from './chrome/worldHeaderTools';

function TopBar({ onShare, onExit }: { onShare?: () => void; onExit?: () => void }) {
  const mount = useWorldHeaderToolsMount();
  return <header>
    <ProjectSwitcher currentId="s1" onShare={onShare} onExitToLibrary={onExit} />
    <div ref={mount} data-testid="top-bar-tools" />
  </header>;
}

const pickerName = 'Switch app (current: All projects)';

beforeEach(() => { seen.props = undefined; seen.world = undefined; seen.selectRoot.mockReset(); });

describe('regression: the web top bar\'s project picker is the World\'s project menu', () => {
  it('regression: What\'s where `pop:proj` resolves on the web — it opens the top bar\'s ONE picker', () => {
    render(<WorldHeaderToolsProvider><TopBar /><CanvasWorldSurface projectId={7} /></WorldHeaderToolsProvider>);
    expect(screen.queryByRole('dialog', { name: pickerName })).toBeNull();
    const onGo = seen.props?.onGo as (target: string) => boolean;
    let took = false;
    act(() => { took = onGo('pop:proj'); });
    expect(took).toBe(true);
    expect(screen.getByRole('dialog', { name: pickerName })).toBeInTheDocument();
    expect(onGo('pop:views')).toBe(false);
    // ONE picker: the World draws no project menu of its own.
    expect(screen.queryByTestId('agent-world-project')).toBeNull();
  });

  it('regression: with no picker drawn (no top bar) `pop:proj` is not taken, so the shell says it is not here', () => {
    render(<WorldHeaderToolsProvider><CanvasWorldSurface projectId={7} /></WorldHeaderToolsProvider>);
    expect((seen.props?.onGo as (target: string) => boolean)('pop:proj')).toBe(false);
  });

  it('regression: the picker lists the World\'s Sites (picking one flies there) and its Library actions (share, back to the library)', () => {
    const onShare = vi.fn();
    const onExit = vi.fn();
    render(<WorldHeaderToolsProvider><TopBar onShare={onShare} onExit={onExit} /><CanvasWorldSurface projectId={7} /></WorldHeaderToolsProvider>);
    fireEvent.click(screen.getByRole('button', { name: pickerName }));
    const menu = screen.getByRole('dialog', { name: pickerName });
    const sites = within(menu).getByTestId('project-switcher-sites');
    expect(within(sites).getByText('Sites in this project')).toBeInTheDocument();
    expect(within(sites).getByRole('button', { name: 'shop' })).toHaveAttribute('aria-current', 'true');
    fireEvent.click(within(sites).getByRole('button', { name: 'docs' }));
    expect(seen.selectRoot).toHaveBeenCalledWith('r2');
    fireEvent.click(screen.getByRole('button', { name: pickerName }));
    fireEvent.click(within(screen.getByRole('dialog', { name: pickerName })).getByTestId('project-switcher-share'));
    expect(onShare).toHaveBeenCalledTimes(1);
  });
});

describe('regression: the web timeline gets the workforce budget', () => {
  it('regression: a capped workforce passes the meter (dollars against the day\'s cap); no cap passes none', () => {
    seen.world = { ...initialWorld(), spentMc: 250_000, capMc: 1_000_000, budgetCap: 'day' };
    const { unmount } = render(<CanvasWorldSurface projectId={7} />);
    expect(seen.props?.budget).toEqual({ spent: 2.5, cap: 10, period: 'day' });
    unmount();
    seen.world = { ...initialWorld(), spentMc: 250_000 };
    render(<CanvasWorldSurface projectId={7} />);
    expect(seen.props?.budget).toBeUndefined();
  });
});
