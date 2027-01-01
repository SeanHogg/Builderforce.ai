// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FREELANCER_NAV_GROUPS, NAV_GROUPS, type NavGroup } from '@/lib/navGroups';

const state = vi.hoisted(() => ({ groups: [] as unknown[], plan: null as { label: string } | null, signedIn: true }));

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.signedIn }) }));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => state.groups as NavGroup[] }));
vi.mock('@/lib/usePlanSummary', () => ({ usePlanSummary: () => state.plan }));

const { AccountPlaces, PlanName } = await import('./AccountPlaces');

const hrefs = () => screen.queryAllByRole('link').map((row) => row.getAttribute('href'));

beforeEach(() => Object.assign(state, { groups: NAV_GROUPS, plan: null, signedIn: true }));

describe('the account\'s own places', () => {
  it('regression: what left the menu for Account is in the account menu, billing and the workspace switch by name', () => {
    render(<AccountPlaces />);
    expect(hrefs()).toEqual(expect.arrayContaining(['/billing', '/tenants']));
    expect(new Set(hrefs()).size).toBe(hrefs().length);
  });

  it('regression: locks a row a guest cannot open instead of hiding it', () => {
    Object.assign(state, { groups: FREELANCER_NAV_GROUPS, signedIn: false });
    render(<AccountPlaces />);
    const rows = screen.getAllByRole('link');
    // A gig account has no résumé page, so the Profile section goes by the one view it has left.
    expect(rows.map((row) => row.getAttribute('data-label'))).toEqual(['nav.section.myWork', 'nav.group.myProfile']);
    for (const row of rows) {
      const open = row.tagName === 'A';
      expect(row.getAttribute('aria-disabled')).toBe(open ? null : 'true');
      expect(row.getAttribute('title')).toBe(open ? null : 'nav.stage.lockHint');
    }
  });

  it('a gig account that is signed in opens both', () => {
    state.groups = FREELANCER_NAV_GROUPS;
    render(<AccountPlaces />);
    expect(hrefs()).toHaveLength(2);
    expect(hrefs().every((href) => href?.startsWith('/'))).toBe(true);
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
