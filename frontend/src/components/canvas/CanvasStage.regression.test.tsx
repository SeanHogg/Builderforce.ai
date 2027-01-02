import { fireEvent, render, screen } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveCanvasProvider, useOptionalActiveCanvas, type ActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { rememberWorld } from '@/lib/canvas/worldAddress';
import { CanvasStage } from './CanvasStage';

/** The kept board: when it is the screen on show, a page being open over it or not. */

const state = vi.hoisted(() => ({ pathname: '/incidents', isAuthenticated: true, push: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push }),
}));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ isAuthenticated: state.isAuthenticated, tenant: { id: 'workspace' } });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/components/TenantProjectSwitcher', () => ({
  TenantProjectSwitcher: () => <button type="button">Workspace picker</button>,
}));
vi.mock('@/components/creation-canvas/CreationCanvas', () => ({
  CreationCanvas: ({ workspaceSwitcher, onExitToLibrary }: { workspaceSwitcher?: ReactNode; onExitToLibrary?: () => void }) => (
    <section data-testid="board" data-on-screen={String(useBoardOnScreen())}>{workspaceSwitcher}<button type="button" onClick={onExitToLibrary}>Back to your library</button></section>
  ),
}));

const BOARD: ActiveCanvas = {
  sessionId: 'local-abc', persistence: 'local', focusId: null, shareOpen: false, lens: 'canvas',
  surface: null, prompt: null, present: false, modelComparisonIds: [],
};

function SeedBoard() {
  const open = useOptionalActiveCanvas()?.open;
  useEffect(() => { open?.(BOARD); }, [open]);
  return null;
}

const mount = (pathname: string) => {
  state.pathname = pathname;
  const { container } = render(<ActiveCanvasProvider stageHosted><SeedBoard /><CanvasStage /></ActiveCanvasProvider>);
  return container.querySelector<HTMLElement>('.stage-split__stage')!;
};

beforeEach(() => {
  state.isAuthenticated = true;
  rememberWorld('/create');
});

describe('a page open over the World', () => {
  it('regression: opened from a board, it leaves that board on screen and in use', () => {
    rememberWorld('/create/local-abc');
    const stage = mount('/incidents');
    expect(stage.hasAttribute('inert')).toBe(false);
    expect(stage).not.toHaveAttribute('aria-hidden');
    expect(stage).toHaveAttribute('data-visible', 'true');
    expect(screen.getByTestId('board')).toHaveAttribute('data-on-screen', 'true');
  });

  it('regression: opened over the whole World, the board waits behind it, out of reach', () => {
    const stage = mount('/incidents');
    expect(stage.hasAttribute('inert')).toBe(true);
    expect(stage).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('board')).toHaveAttribute('data-on-screen', 'false');
  });
});

it.each([
  ['/create/local-abc', 'true'], ['/create/another', 'false'], ['/create', 'false'], ['/projects/7', 'false'],
])('regression: at %s the last board is on screen: %s, so one left for another session is not entered again', (pathname, onScreen) => {
  mount(pathname);
  expect(screen.getByTestId('board')).toHaveAttribute('data-on-screen', onScreen);
});

it('regression: back to your library opens the library, not only the World', () => {
  mount('/create/local-abc');
  fireEvent.click(screen.getByRole('button', { name: 'Back to your library' }));
  expect(state.push).toHaveBeenCalledWith('/create?filter=all');
});

it.each([true, false])('offers workspace selection on board routes with authentication set to %s', (isAuthenticated) => {
  state.isAuthenticated = isAuthenticated;
  mount('/create/local-abc');
  expect(screen.queryAllByRole('button', { name: 'Workspace picker' })).toHaveLength(isAuthenticated ? 1 : 0);
});
