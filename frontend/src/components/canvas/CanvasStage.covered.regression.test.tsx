import { act, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActiveCanvasProvider, useOptionalActiveCanvas, type ActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { useBoardCovered } from '@/lib/canvas/BoardOnScreenContext';
import { setPanelAnchored } from '@/lib/canvas/panelDockLink';
import { CanvasStage } from './CanvasStage';

/** regression: the board could not tell that a destination panel was open over it, so the World's introduction opened underneath. */

const state = vi.hoisted(() => ({ pathname: '/create' }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ isAuthenticated: true, tenant: { id: 'workspace' } });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/components/TenantProjectSwitcher', () => ({ TenantProjectSwitcher: () => null }));
vi.mock('@/components/creation-canvas/CreationCanvas', () => ({
  CreationCanvas: () => <output data-testid="covered">{String(useBoardCovered())}</output>,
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
  render(<ActiveCanvasProvider stageHosted><SeedBoard /><CanvasStage /></ActiveCanvasProvider>);
};

afterEach(() => setPanelAnchored(false));

describe('regression: a board knows a destination panel is open over it', () => {
  it('regression: the Create library over the board covers it, also when anchored beside the Brain', () => {
    mount('/create');
    expect(screen.getByTestId('covered')).toHaveTextContent('true');
    act(() => setPanelAnchored(true));
    expect(screen.getByTestId('covered')).toHaveTextContent('true');
  });

  it('regression: the board\'s own route is uncovered', () => {
    mount('/create/local-abc');
    expect(screen.getByTestId('covered')).toHaveTextContent('false');
  });
});
