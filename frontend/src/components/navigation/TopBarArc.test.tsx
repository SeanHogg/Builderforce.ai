// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ pathname: '/dashboard', journeyStage: 'run' as string | null, navigate: vi.fn() }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('@/lib/useFounderJourney', () => ({ useFounderJourney: () => ({ stage: state.journeyStage }) }));
vi.mock('@/lib/useStageNavigate', () => ({ useStageNavigate: () => state.navigate }));
vi.mock('@/lib/navGroups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/navGroups')>()),
  findActiveGroup: (pathname: string) => (pathname === '/admin-page' ? { stage: 'admin' } : pathname === '/measure-page' ? { stage: 'measure' } : undefined),
}));

const { TopBarArc } = await import('./TopBarArc');

const active = () => screen.getAllByRole('button').filter((b) => b.getAttribute('data-active') === 'true').map((b) => b.getAttribute('data-stage'));

beforeEach(() => {
  state.pathname = '/dashboard';
  state.journeyStage = 'run';
  state.navigate.mockClear();
});

describe('TopBarArc', () => {
  it('draws the journey nav with the five stages', () => {
    render(<TopBarArc />);
    expect(screen.getByRole('navigation', { name: 'nav.journey.label' })).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('data-stage'))).toEqual(['idea', 'make', 'run', 'measure', 'reach']);
  });

  it('highlights the stage of the destination the person is on', () => {
    state.pathname = '/measure-page';
    render(<TopBarArc />);
    expect(active()).toEqual(['measure']);
  });

  it('falls back to the journey stage when the destination is no method stage (admin)', () => {
    state.pathname = '/admin-page';
    render(<TopBarArc />);
    expect(active()).toEqual(['run']);
  });

  it('falls back to idea with no destination stage and no journey stage', () => {
    state.journeyStage = null;
    render(<TopBarArc />);
    expect(active()).toEqual(['idea']);
  });

  it('marks the journey position and navigates on a stage click', () => {
    render(<TopBarArc />);
    const run = screen.getAllByRole('button').find((b) => b.getAttribute('data-stage') === 'run')!;
    expect(run).toHaveAttribute('aria-current', 'step');
    fireEvent.click(screen.getAllByRole('button').find((b) => b.getAttribute('data-stage') === 'reach')!);
    expect(state.navigate).toHaveBeenCalledWith('reach');
  });

  it('regression: the top bar copy is the bare compact nav (the panel header copy is the phone-only wrapper)', () => {
    const { container } = render(<TopBarArc />);
    expect(container.firstElementChild?.tagName).toBe('NAV');
    expect(container.firstElementChild).toHaveAttribute('data-compact', 'true');
  });
});
