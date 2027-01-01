// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NAV_GROUPS, type NavGroup } from '@/lib/navGroups';

const state = vi.hoisted(() => ({ groups: [] as unknown[], plan: null as { label: string } | null }));

vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => state.groups as NavGroup[] }));
vi.mock('@/lib/usePlanSummary', () => ({ usePlanSummary: () => state.plan }));

const { AccountPlaces, PlanName } = await import('./AccountPlaces');

const hrefs = () => screen.queryAllByRole('menuitem').map((row) => row.getAttribute('href'));

beforeEach(() => Object.assign(state, { groups: NAV_GROUPS, plan: null }));

describe('the account\'s own places', () => {
  it('regression: what left the menu for Account is in the account menu, billing and the workspace switch by name', () => {
    render(<AccountPlaces />);
    expect(hrefs()).toEqual(expect.arrayContaining(['/billing', '/tenants']));
    expect(new Set(hrefs()).size).toBe(hrefs().length);
  });

  it('draws nothing for an account that has none of them', () => {
    state.groups = [];
    const { container } = render(<AccountPlaces />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('the plan beside the name', () => {
  it('is said once it is known', () => {
    const { container, rerender } = render(<PlanName />);
    expect(container).toBeEmptyDOMElement();
    state.plan = { label: 'Pro' };
    rerender(<PlanName />);
    expect(container).toHaveTextContent(', Pro');
  });
});
