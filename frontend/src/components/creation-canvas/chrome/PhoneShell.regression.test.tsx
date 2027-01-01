// @vitest-environment jsdom
/** regression: on a phone the shell draws no brand cell on a World page, so the World's header holds the logo. A visitor's account rows are in the bar's Account, and nowhere twice. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMatchMedia, type PhoneViewportHandle } from '@/test/phoneViewport';

const seen = vi.hoisted(() => ({ signedIn: false, held: [] as unknown[], count: 0, openCart: vi.fn(), visitTown: vi.fn() }));

vi.mock('next/navigation', () => ({ usePathname: () => '/create', useSearchParams: () => new URLSearchParams(''), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => (seen.signedIn ? { isAuthenticated: true, tenant: { id: 't' } } : { isAuthenticated: false, tenant: null });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/canvas/worldTown', () => ({ visitTown: seen.visitTown }));
vi.mock('@/lib/pendingWork', () => ({ listLocalCreationSessions: () => seen.held, reportStudioFailure: vi.fn() }));
vi.mock('@/lib/CartContext', () => ({ useCart: () => ({ count: seen.count, openCart: seen.openCart }) }));
vi.mock('@/lib/brain', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/brain')>()), useOptionalBrainContext: () => null }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@/components/account/AccountPlaces', () => ({ AccountPlaces: () => null }));
vi.mock('@/components/TenantProjectSwitcher', () => ({ TenantProjectSwitcher: () => null }));
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: vi.fn() }) }));
vi.mock('@/components/apps/CanvasAppPanel', () => ({ CanvasAppPanel: () => null }));

import { TestTopChrome } from '../testing/topChrome';
import { WholeWorldHeader } from '../worldBoard/WholeWorldHeader';
import { WorldHeaderToolsProvider } from './worldHeaderTools';

const HEADERS = [
  ['the whole World', () => <WorldHeaderToolsProvider><WholeWorldHeader /></WorldHeaderToolsProvider>],
  ['a board', () => <TestTopChrome worldTools title="Shop" />],
] as const;
const logo = () => screen.getByTestId('agent-world-header').querySelector<HTMLElement>('[data-header-part="logo"] a');
const openProject = () => fireEvent.click(within(screen.getByTestId('project-menu')).getByRole('button'));

let viewport: PhoneViewportHandle;
beforeEach(() => {
  viewport = installMatchMedia(390);
  Object.assign(seen, { signedIn: false, held: [], count: 0 });
  seen.openCart.mockReset();
  seen.visitTown.mockReset();
});
afterEach(() => viewport.restore());

describe.each(HEADERS)('the header of %s on a phone', (_name, page) => {
  it('regression: begins with the logo, which shows the whole World', () => {
    render(page());
    expect(screen.getByTestId('agent-world-header').querySelector('[data-header-part]')).toContainElement(logo());
    expect(logo()).toHaveAttribute('href', '/create');
    expect(logo()).toHaveAccessibleName();
    fireEvent.click(logo()!);
    expect(seen.visitTown).toHaveBeenCalledWith(null, '/create');
  });

  it.each([true, false])('regression: the project menu says nothing of the account (signed in: %s)', (signedIn) => {
    Object.assign(seen, { signedIn, held: [{ id: 'local-1' }], count: 2 });
    render(page());
    openProject();
    expect(screen.queryByText('common.keepYourWork')).toBeNull();
    expect(screen.queryByText('accountMenu.theme')).toBeNull();
    expect(screen.queryByText('accountMenu.cart')).toBeNull();
  });

  it('regression: where the shell draws its brand cell, the header has no logo', () => {
    viewport.setWidth(1280);
    render(page());
    expect(logo()).toBeNull();
  });
});
