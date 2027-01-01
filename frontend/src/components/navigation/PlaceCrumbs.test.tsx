// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ pathname: '/finance', search: '', navigate: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock('@/lib/useStageNavigate', () => ({ useStageNavigate: () => state.navigate }));

const { PlaceCrumbs } = await import('./PlaceCrumbs');

const show = (pathname: string, search = '') => {
  Object.assign(state, { pathname, search });
  render(<PlaceCrumbs />);
  const crumbs = screen.getByRole('navigation', { name: 'nav.crumbs.label' });
  return {
    place: crumbs.querySelector('[aria-current="page"]')?.textContent,
    town: crumbs.querySelector('[data-stage]')?.getAttribute('data-stage'),
  };
};

beforeEach(() => { Object.assign(state, { pathname: '/finance', search: '' }); state.navigate.mockClear(); });

describe('the top bar over real places', () => {
  it('regression: names the open place after its town', () => {
    expect(show('/finance', 'tab=cashflow')).toEqual({ place: 'nav.place.money', town: 'run' });
  });

  it('names the area of the open view, where its page belongs to another', () => {
    expect(show('/projects', 'tab=rfp')).toEqual({ place: 'nav.place.customers', town: 'run' });
  });

  it('names no place on a page outside the menu', () => {
    expect(show('/nowhere')).toEqual({ place: undefined, town: undefined });
    expect(screen.getByRole('link', { name: 'nav.crumbs.world' })).toBeInTheDocument();
  });

  it('regression: World › town › place, in that order, and no strip of stages', () => {
    show('/finance');
    const crumbs = screen.getByTestId('place-crumbs');
    expect(crumbs).toHaveTextContent(/^nav\.crumbs\.worldnav\.stage\.runnav\.place\.money$/);
    expect(crumbs.querySelectorAll('span[aria-hidden] svg')).toHaveLength(2);
    expect(within(crumbs).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('navigation', { name: 'nav.journey.label' })).toBeNull();
  });

  it('regression: World leads to the World, and the town to its first place', () => {
    show('/finance');
    expect(screen.getByRole('link', { name: 'nav.crumbs.world' })).toHaveAttribute('href', '/create');
    fireEvent.click(screen.getByRole('button', { name: 'nav.stage.run' }));
    expect(state.navigate).toHaveBeenCalledWith('run');
  });
});
