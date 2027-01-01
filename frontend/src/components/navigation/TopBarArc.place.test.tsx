// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ pathname: '/finance', search: '' }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock('@/lib/useFounderJourney', () => ({ useFounderJourney: () => ({ stage: 'idea' }) }));
vi.mock('@/lib/useStageNavigate', () => ({ useStageNavigate: () => vi.fn() }));

const { TopBarArc } = await import('./TopBarArc');

const show = (pathname: string, search = '') => {
  Object.assign(state, { pathname, search });
  const { container } = render(<TopBarArc />);
  return {
    place: container.querySelector('.topbar-place')?.textContent,
    stage: screen.getAllByRole('button').find((button) => button.getAttribute('data-active') === 'true')?.getAttribute('data-stage'),
  };
};

beforeEach(() => Object.assign(state, { pathname: '/finance', search: '' }));

describe('the top bar over real places', () => {
  it('regression: names the open place next to the arc', () => {
    expect(show('/finance', 'tab=cashflow')).toEqual({ place: 'nav.place.money', stage: 'run' });
  });

  it('highlights the area of the open view, where its page belongs to another', () => {
    expect(show('/projects', 'tab=rfp')).toEqual({ place: 'nav.place.customers', stage: 'run' });
  });

  it('names no place on a page outside the menu', () => {
    expect(show('/nowhere')).toEqual({ place: undefined, stage: 'idea' });
  });
});
