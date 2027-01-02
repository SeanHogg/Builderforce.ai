// @vitest-environment jsdom
/** regression: every page has one header. Where the page brings the World's, the shell adds only the brand cell, for a guest too. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ signedIn: false, pathname: '/create/abc', accountType: 'standard', board: null as string | null }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
// Everything the shell loads later: none of it is a header, and only the team's band is asked about.
vi.mock('next/dynamic', () => ({
  default: (load: () => unknown) => {
    const from = String(load);
    function TeamBand() { return <div data-testid="team-band" />; }
    function WholeWorld() { return <div data-testid="whole-world" />; }
    function Nothing() { return null; }
    function Board() { return <div data-testid="board" />; }
    if (from.includes('TeamBar')) return TeamBand;
    if (from.includes('CanvasStage')) return Board;
    return from.includes('CanvasWorldClient') ? WholeWorld : Nothing;
  },
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.signedIn, user: { accountType: state.accountType } }) }));
vi.mock('@/lib/EmulationContext', () => ({ useEmulation: () => ({ emulation: null }) }));
vi.mock('@/lib/useSidebarCollapse', () => ({ useSidebarCollapse: () => ({ collapsed: true, toggle: () => {}, collapse: () => {} }) }));
vi.mock('@/lib/navCounts', () => ({ NavCountsProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => ({ active: state.board ? { sessionId: state.board } : null, stageHosted: true }) }));
vi.mock('./TopBar', () => ({ default: ({ boardSlot }: { boardSlot?: HTMLElement | null }) => <header data-testid="top-bar" data-slot={boardSlot === undefined ? 'inline' : 'page'} /> }));
vi.mock('./MarketingHeader', () => ({ default: () => <header data-testid="marketing-header" /> }));
vi.mock('./Sidebar', () => ({ default: () => null }));
vi.mock('./MobileBottomNav', () => ({ default: () => null }));
vi.mock('./EmulationBar', () => ({ default: () => null }));
vi.mock('./beta/BetaBanner', () => ({ default: () => null }));
vi.mock('./PermissionDebuggerPanel', () => ({ default: () => null }));
vi.mock('./QaTelemetry', () => ({ default: () => null }));
vi.mock('./shell/ShellIndex', () => ({ ShellIndex: () => null }));
vi.mock('./shell/PlaceInWorld', () => ({ PlaceInWorld: ({ world, children }: { world: string; children: React.ReactNode }) => <div data-testid="place" data-world={world}>{children}</div> }));

const { default: AppShell } = await import('./AppShell');
const { rememberWorld } = await import('@/lib/canvas/worldAddress');

const shell = <AppShell><p>page</p></AppShell>;
const frame = () => document.querySelector<HTMLElement>('.shell')!;

beforeEach(() => {
  Object.assign(state, { signedIn: false, pathname: '/create/abc', accountType: 'standard', board: null });
  rememberWorld('/create');
});

describe('the page that brings the World\'s header', () => {
  it.each([
    ['/create/abc', false], ['/create/abc', true], ['/create', false], ['/create', true], ['/media/abc', false],
  ] as const)('regression: %s has the brand cell beside it and no marketing bar (signed in: %s)', (pathname, signedIn) => {
    Object.assign(state, { pathname, signedIn });
    render(shell);
    expect(screen.queryByTestId('marketing-header')).toBeNull();
    expect(screen.getByTestId('top-bar')).toHaveAttribute('data-slot', 'page');
    expect(frame()).toHaveAttribute('data-board-header', 'merged');
    expect(frame()).toHaveAttribute('data-phone-chrome', 'stage');
    expect(screen.getByText('page')).toBeInTheDocument();
  });

  it('regression: it is laid out so from the first frame, before any header has said it is there', () => {
    expect(renderToString(shell)).toContain('data-board-header="merged"');
  });

  it.each([['/create', 1], ['/create/abc', 1], ['/projects', 1], ['/projects/7', 0]] as const)('regression: until the World has loaded, its header\'s ground stands in its place on %s', (pathname, grounds) => {
    state.pathname = pathname;
    render(shell);
    expect(screen.queryAllByTestId('world-header-ground')).toHaveLength(grounds);
  });

  it('regression: the whole World and a session whose board is still on its way keep the one World\'s element', () => {
    const { rerender } = render(shell);
    const element = screen.getByTestId('world-stage-base').firstElementChild;
    expect(element).not.toBeNull();
    for (const pathname of ['/create', '/create/def', '/projects', '/create/local', '/insights', '/create']) {
      state.pathname = pathname;
      // A new element: the shell reads its address from a mock, which re-renders nothing by itself.
      rerender(<AppShell><p>page</p></AppShell>);
      expect(screen.getByTestId('world-stage-base').firstElementChild, pathname).toBe(element);
    }
  });

  it('regression: the team\'s band, whose chips join a board, is not drawn over the whole World', () => {
    state.pathname = '/create';
    render(shell);
    expect(screen.queryByTestId('team-band')).toBeNull();
  });
});

describe('the board, whose files are as large as the World\'s', () => {
  it.each([
    ['/create', null, 0], ['/projects', null, 0], ['/create', 'abc', 1], ['/create/abc', null, 1], ['/projects', 'abc', 1],
  ] as const)('regression: on %s with the board %s open, %i is asked for', (pathname, board, boards) => {
    Object.assign(state, { pathname, board, signedIn: true });
    render(shell);
    expect(screen.queryAllByTestId('board')).toHaveLength(boards);
  });
});

describe('a page of the workbench is a place in the World', () => {
  it('regression: opened by its own address it stands over the whole World, whose header and ground it keeps', () => {
    Object.assign(state, { pathname: '/projects', signedIn: true });
    render(shell);
    expect(screen.getByTestId('place')).toHaveAttribute('data-world', '/create');
    expect(screen.getByTestId('place')).toHaveTextContent('page');
    expect(screen.getByTestId('whole-world')).toBeInTheDocument();
    expect(frame()).toHaveAttribute('data-board-header', 'merged');
    expect(screen.queryByTestId('team-band')).toBeNull();
  });

  it('regression: opened from a session it stands over that session, and no other World is drawn', () => {
    Object.assign(state, { pathname: '/create/abc', signedIn: true, board: 'abc' });
    const { rerender } = render(shell);
    state.pathname = '/projects';
    rerender(<AppShell><p>page</p></AppShell>);
    expect(screen.getByTestId('place')).toHaveAttribute('data-world', '/create/abc');
    expect(screen.queryByTestId('whole-world')).toBeNull();
  });

  it('regression: an account that may not open the World has the page by itself', () => {
    Object.assign(state, { pathname: '/freelancer/dashboard', signedIn: true, accountType: 'freelancer' });
    const { unmount } = render(shell);
    expect(screen.queryByTestId('place')).toBeNull();
    unmount();
    state.pathname = '/settings';
    render(shell);
    expect(screen.queryByTestId('place')).toBeNull();
    expect(screen.queryByTestId('whole-world')).toBeNull();
    expect(screen.getByText('page')).toBeInTheDocument();
  });
});

describe('every other page', () => {
  it.each(['/create/join/token', '/create/invitations/token'])('regression: %s keeps the guest header without a board band', (pathname) => {
    state.pathname = pathname;
    render(shell);
    expect(screen.getByTestId('marketing-header')).toBeInTheDocument();
    expect(screen.queryByTestId('world-header-ground')).toBeNull();
    expect(screen.queryByTestId('world-stage-base')).toBeNull();
    expect(frame()).not.toHaveAttribute('data-board-header');
    expect(frame()).not.toHaveAttribute('data-phone-chrome');
  });

  it.each([[false, 'marketing-header', 'top-bar'], [true, 'top-bar', 'marketing-header']] as const)('keeps its one bar over the page (signed in: %s)', (signedIn, drawn, absent) => {
    // A single project keeps the whole screen, so it is no place in the World.
    Object.assign(state, { pathname: '/projects/7', signedIn });
    render(shell);
    expect(screen.getByTestId(drawn)).toBeInTheDocument();
    expect(screen.queryByTestId(absent)).toBeNull();
    expect(frame()).not.toHaveAttribute('data-board-header');
    expect(frame()).not.toHaveAttribute('data-phone-chrome');
    expect(screen.getByTestId('team-band')).toBeInTheDocument();
    if (signedIn) expect(screen.getByTestId('top-bar')).toHaveAttribute('data-slot', 'inline');
  });
});

it('regression: the brand cell is as high as the World\'s header, by one token', () => {
  const css = readFileSync(resolve(__dirname, '../app/globals.css'), 'utf8');
  const header = readFileSync(resolve(__dirname, '../../../packages/knowledge-graph-view/src/viewSpec/worldHeader.css'), 'utf8');
  const cell = /\.shell\[data-board-header='merged'\]\s*\{\s*--shell-topbar-height:\s*var\(--aw-header-height,\s*(\d+px)\)/.exec(css)?.[1];
  // Before the World's stylesheet has loaded, the cell is already as high.
  expect(cell).toBe(/--aw-header-height:\s*(\d+px)/.exec(header)?.[1]);
  expect(cell).toBe('52px');
});
