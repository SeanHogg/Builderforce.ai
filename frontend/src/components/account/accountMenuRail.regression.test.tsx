// @vitest-environment jsdom
/** The Account row of the menu, signed in or not: one menu, opened by its key, closed by whatever is chosen in it. */
import { useRef } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { visitTown } from '@/lib/canvas/worldTown';
import { NAV_GROUPS } from '@/lib/navGroups';

const state = vi.hoisted(() => ({ signedIn: false, pathname: '/billing', push: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push, replace: state.push }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.signedIn }) }));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS }));
vi.mock('@/lib/usePlanSummary', () => ({ usePlanSummary: () => null }));
vi.mock('@/lib/CartContext', () => ({ useCart: () => ({ count: 0, openCart: () => {} }) }));
vi.mock('@/lib/useKeepWorkOffer', () => ({ useKeepWorkOffer: () => ({ keeping: false, labelKey: 'getStarted', href: '/register' }) }));
vi.mock('./AccountAppearance', () => ({ AccountAppearance: () => null }));
vi.mock('./useAccountMenu', () => ({
  useAccountMenu: () => (state.signedIn ? { name: 'Dana', email: 'dana@example.com', workspace: 'Acme', imageUrl: null, totalCount: 0, sections: [] } : null),
}));
vi.mock('@/components/UsageMeter', () => ({ default: () => null }));
vi.mock('@/components/legal/LegalStrip', () => ({ LegalStrip: () => null }));
vi.mock('@/components/navigation/HelpMenu', () => ({ HelpMenu: () => null }));

const { RailBottom } = await import('@/components/navigation/RailBottom');
const { useMenuKeys } = await import('@/components/navigation/useMenuKeys');

function Menu({ onNavigate }: { onNavigate?: () => void }) {
  const menu = useRef<HTMLElement | null>(null);
  useMenuKeys(menu);
  return <nav ref={menu}><RailBottom collapsed onNavigate={onNavigate} /></nav>;
}

const button = () => screen.getByRole('button', { name: /^accountMenu\.(menuLabel|open)/ });
const follow = (link: HTMLElement) => {
  link.addEventListener('click', (event) => event.preventDefault());
  fireEvent.click(link);
};

beforeEach(() => {
  Object.assign(state, { signedIn: false, pathname: '/billing' });
  state.push.mockClear();
  act(() => visitTown(null, ''));
});

/** Opened as a person does, once the keyboard has been brought into it. */
const openWithKeyboard = async () => {
  fireEvent.click(button());
  const stops = within(screen.getByRole('dialog')).getAllByRole('link');
  await waitFor(() => expect(stops[0]).toHaveFocus());
  return stops;
};

describe('signed out', () => {
  it('regression: key 6 opens the account menu and goes nowhere', () => {
    render(<Menu />);
    fireEvent.keyDown(document.body, { key: '6' });
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    expect(button()).toHaveFocus();
    expect(screen.getByRole('dialog')).toHaveTextContent('accountMenu.signedOut');
    expect(state.push).not.toHaveBeenCalled();
  });

  it('regression: its menu offers sign-in and shows the account\'s places locked, not hidden', () => {
    render(<Menu />);
    fireEvent.click(button());
    expect(screen.getByRole('link', { name: 'nav.bottom.signIn' }).getAttribute('href')).toContain('/login');
    const locked = screen.getAllByRole('link').filter((row) => row.getAttribute('aria-disabled') === 'true');
    expect(locked.length).toBeGreaterThan(0);
    for (const row of locked) expect(row).toHaveAttribute('title', 'nav.stage.lockHint');
    // Locked is no way out of the menu either.
    fireEvent.click(locked[0]!);
    expect(button()).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('signed in', () => {
  it('regression: choosing the page that is already open closes the menu', () => {
    state.signedIn = true;
    const onNavigate = vi.fn();
    render(<Menu onNavigate={onNavigate} />);
    fireEvent.click(button());
    const here = screen.getAllByRole('link').find((row) => row.getAttribute('href') === state.pathname)!;
    follow(here);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('Escape closes it', () => {
    state.signedIn = true;
    render(<Menu />);
    fireEvent.click(button());
    act(() => { fireEvent.keyDown(document.body, { key: 'Escape' }); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the keyboard', () => {
  beforeEach(() => { state.signedIn = true; });

  it('regression: it is brought into the menu, and back to the button when the menu closes', async () => {
    render(<Menu />);
    await openWithKeyboard();
    act(() => { fireEvent.keyDown(document.activeElement!, { key: 'Escape' }); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button()).toHaveFocus();
  });

  it.each([['past its end', -1, false], ['back from its start', 0, true]])('regression: Tab %s closes it and goes on from the button', async (_name, at, shiftKey) => {
    render(<Menu />);
    const stop = (await openWithKeyboard()).at(at)!;
    act(() => stop.focus());
    fireEvent.keyDown(stop, { key: 'Tab', shiftKey });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button()).toHaveFocus();
  });

  it('regression: going on to something outside closes it', async () => {
    render(<><Menu /><input /></>);
    const [first] = await openWithKeyboard();
    fireEvent.blur(first!, { relatedTarget: screen.getByRole('textbox') });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

it('regression: it is a dialog, whose rows are links and buttons, and its button says so', () => {
  render(<Menu />);
  expect(button()).toHaveAttribute('aria-haspopup', 'dialog');
  fireEvent.click(button());
  expect(screen.getByRole('dialog', { name: 'accountMenu.menuLabel' })).toBeInTheDocument();
  expect(document.querySelector('[role="menu"], [role="menuitem"]')).toBeNull();
});

describe.each([['signed in', true], ['signed out', false]])('the current item, %s', (_name, signedIn) => {
  beforeEach(() => { state.signedIn = signedIn; });

  it.each([['/billing', 'true'], ['/settings', 'true'], ['/insights', null], ['/create', null]])('regression: on %s Account is marked: %s', (pathname, marked) => {
    state.pathname = pathname;
    render(<Menu />);
    expect(button().getAttribute('aria-current')).toBe(marked);
  });
});
