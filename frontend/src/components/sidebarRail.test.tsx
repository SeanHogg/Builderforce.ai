import { readFile } from 'node:fs/promises';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NAV_GROUPS } from '@/lib/navGroups';
import Sidebar from './Sidebar';

/**
 * WHERE THE RAIL'S BOTTOM CHROME IS DRAWN.
 *
 * The copyright/version/Terms strip trailed the stage list instead of sitting in
 * the bottom-left corner, leaving four hundred pixels of empty rail UNDER it. The
 * cause was `.nav-main { flex: 0 1 auto }` — itself a fix for the opposite
 * complaint, that growing the nav spaced the stage rows out down the rail. Both
 * are true, which is why neither element can own the pin: the leftover height
 * belongs to a margin BETWEEN them, not to either box.
 *
 * So there are two halves to hold, and a test for each. Nothing here can see
 * layout — jsdom computes none — so neither asserts a pixel. They assert the two
 * facts that produce the pixels: the strip is inside the pinned box, and the box
 * is what carries the auto margin.
 */

vi.mock('next/navigation', () => ({ usePathname: () => '/create/abc' }));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ user: null, isAuthenticated: false });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS }));
vi.mock('./navigation/PendingRenames', () => ({ PendingRenames: () => null }));
vi.mock('./UsageMeter', () => ({ default: () => <div data-testid="usage" /> }));
vi.mock('./navigation/RailTop', () => ({ RailTop: () => <div data-testid="rail-top" /> }));
vi.mock('./workspace/CommandPalette', () => ({ CommandPalette: () => <div data-testid="palette" /> }));
vi.mock('@/components/account/AccountMenu', () => ({
  AccountMenu: ({ variant }: { variant?: string }) => <button type="button" data-testid="account" data-variant={variant}>account</button>,
}));
// Signed out, the same place in the rail holds the guest's own control.
vi.mock('@/components/account/GuestAccountMenu', () => ({
  GuestAccountMenu: ({ variant }: { variant?: string }) => <button type="button" data-testid="account" data-variant={variant}>account</button>,
}));
vi.mock('./legal/LegalStrip', () => ({
  LegalStrip: ({ className }: { className: string }) => <div className={className} data-testid="legal" />,
}));

describe('the sidebar rail', () => {
  it('draws its legal strip inside the pinned bottom box, not after the stage list', () => {
    render(<Sidebar collapsed={false} onToggleCollapsed={() => {}} />);
    const bottom = document.querySelector('.nav-rail-bottom');
    expect(bottom).not.toBeNull();
    // Containment, not sibling order: a strip that merely FOLLOWS the box is drawn
    // below the pin and back in the corner the bug put it in.
    expect(bottom!.contains(screen.getByTestId('legal'))).toBe(true);
  });

  it('regression: the icon rail keeps Help and the account trigger, and drops usage and legal', () => {
    render(<Sidebar collapsed onToggleCollapsed={() => {}} />);
    const bottom = document.querySelector('.nav-rail-bottom')!;
    expect(bottom.contains(screen.getByTestId('account'))).toBe(true);
    expect(screen.getByTestId('account')).toHaveAttribute('data-variant', 'rail');
    expect(bottom.contains(screen.getByRole('button', { name: 'nav.help.open' }))).toBe(true);
    expect(screen.queryByTestId('legal')).toBeNull();
    expect(screen.queryByTestId('usage')).toBeNull();
  });

  it('regression: the rail bottom renders the account trigger in the wide rail too, above the legal strip', () => {
    render(<Sidebar collapsed={false} onToggleCollapsed={() => {}} />);
    const bottom = document.querySelector('.nav-rail-bottom')!;
    const kids = Array.from(bottom.querySelectorAll('[data-testid]')).map((el) => el.getAttribute('data-testid'));
    expect(kids.indexOf('account')).toBeGreaterThan(-1);
    expect(kids.indexOf('account')).toBeLessThan(kids.indexOf('legal'));
  });

  it('mounts the command palette exactly once, outside the nav', () => {
    render(<Sidebar collapsed={false} onToggleCollapsed={() => {}} />);
    expect(screen.getAllByTestId('palette')).toHaveLength(1);
    expect(document.querySelector('nav')!.contains(screen.getByTestId('palette'))).toBe(false);
  });

  it('pins the bottom box by its own margin and lets the nav above it stay content-sized', async () => {
    // Path from the vitest root (`frontend/`), not `import.meta.url`: the dom
    // environment rewrites module URLs to a non-file scheme and `readFile` refuses them.
    const css = await readFile('src/app/globals.css', 'utf8');
    const ruleFor = (selector: string) => {
      const start = css.indexOf(`\n${selector} {`);
      expect(start, `${selector} has no rule`).toBeGreaterThan(-1);
      return css.slice(start, css.indexOf('\n}', start));
    };

    expect(ruleFor('.nav-rail-bottom')).toMatch(/margin-top: *auto/);
    // The regression is re-adding grow here: the height then goes to the stage
    // list and the rows spread out again.
    expect(ruleFor('.nav-main')).toMatch(/flex: *0 /);
  });
});
