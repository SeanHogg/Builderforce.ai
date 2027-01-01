import { act, cleanup, render, screen } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActiveCanvasProvider, useOptionalActiveCanvas, type ActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { setPanelAnchored } from '@/lib/canvas/panelDockLink';
import { CanvasStage } from './CanvasStage';

/**
 * A destination panel over the board makes the board `inert` — except when the panel
 * sits BESIDE a live Brain, where the Brain is the thing the person came to keep using.
 */

const state = vi.hoisted(() => ({ pathname: '/incidents', isAuthenticated: true }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ isAuthenticated: state.isAuthenticated, tenant: { id: 'workspace' } });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/components/TenantProjectSwitcher', () => ({
  TenantProjectSwitcher: () => <button type="button">Workspace picker</button>,
}));
vi.mock('@/components/creation-canvas/CreationCanvas', () => ({
  CreationCanvas: ({ workspaceSwitcher }: { workspaceSwitcher?: ReactNode }) => (
    <aside data-testid="brain-dock">{workspaceSwitcher}</aside>
  ),
}));

const BOARD: ActiveCanvas = {
  sessionId: 'local-abc',
  persistence: 'local',
  focusId: null,
  shareOpen: false,
  lens: 'canvas',
  surface: null,
  prompt: null,
  present: false,
  modelComparisonIds: [],
};

function SeedBoard() {
  const open = useOptionalActiveCanvas()?.open;
  useEffect(() => { open?.(BOARD); }, [open]);
  return null;
}

const stage = (container: HTMLElement) => container.querySelector('.stage-split__stage') as HTMLElement;

afterEach(() => {
  cleanup();
  setPanelAnchored(false);
  state.pathname = '/incidents';
  state.isAuthenticated = true;
});

function mount() {
  return render(
    <ActiveCanvasProvider stageHosted>
      <SeedBoard />
      <CanvasStage />
    </ActiveCanvasProvider>,
  );
}

describe('CanvasStage under a panel', () => {
  it('is inert and hidden from assistive tech under a panel that covers it', () => {
    const { container } = mount();
    expect(stage(container).hasAttribute('inert')).toBe(true);
    expect(stage(container)).toHaveAttribute('aria-hidden', 'true');
    expect(stage(container)).not.toHaveAttribute('data-panel-anchored');
  });

  it('regression: an anchored panel leaves the Brain dock interactive — not inert, not aria-hidden', () => {
    const { container } = mount();
    act(() => setPanelAnchored(true));
    expect(stage(container).hasAttribute('inert')).toBe(false);
    expect(stage(container)).not.toHaveAttribute('aria-hidden');
    expect(stage(container)).toHaveAttribute('data-panel-anchored', 'true');
  });

  it('goes back to inert when the panel widens to full over the dock', () => {
    const { container } = mount();
    act(() => setPanelAnchored(true));
    act(() => setPanelAnchored(false));
    expect(stage(container).hasAttribute('inert')).toBe(true);
  });
});

describe('CanvasStage workspace picker', () => {
  it.each([true, false])('offers workspace selection on board routes with authentication set to %s', (isAuthenticated) => {
    state.pathname = '/create/local-abc';
    state.isAuthenticated = isAuthenticated;
    mount();
    expect(screen.queryAllByRole('button', { name: 'Workspace picker' })).toHaveLength(isAuthenticated ? 1 : 0);
  });
});
