// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ signedIn: true, unread: 0, projectId: 3 as number | null, openProductUpdates: vi.fn(), openFeedback: vi.fn() }));

vi.mock('@/lib/betaPrograms', () => ({ useProductUpdatesUnread: () => state.unread }));
vi.mock('@/lib/productUpdates', () => ({ openProductUpdates: state.openProductUpdates }));
vi.mock('@/lib/feedbackEvents', () => ({ openFeedback: state.openFeedback }));
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => ({ currentProjectId: state.projectId, projects: [] }) }));
vi.mock('@/components/legal/useLegalDocs', () => ({
  useLegalDocs: () => ({ appVersion: '2027.1.1', apiVersion: '2027.1.2', legal: null, termsVersion: '2.1.0', privacyVersion: '2.0.0' }),
}));
vi.mock('@/components/legal/LegalDocModal', () => ({ default: ({ type }: { type: string | null }) => (type ? <div data-testid="reader">{type}</div> : null) }));

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.signedIn, hasTenant: state.signedIn }) }));

const { PUBLIC_NAV, destTitleKey } = await import('@/lib/publicDestinations');
const { learnColumns, productColumns } = await import('@/lib/publicMenus');
const { HelpMenu } = await import('./HelpMenu');
const { default: en } = await import('@/i18n/messages/en.json');

const button = () => screen.getByRole('button', { name: 'nav.help.open' });
const openHelp = () => { fireEvent.click(button()); return within(screen.getByRole('dialog', { name: 'nav.help.open' })); };

beforeEach(() => {
  vi.clearAllMocks();
  state.signedIn = true;
  state.unread = 0;
  state.projectId = 3;
});

describe('the Help button', () => {
  it('opens docs, support and what is new, and says it is open', () => {
    render(<HelpMenu />);
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    const help = openHelp();
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    expect(help.getByRole('link', { name: 'nav.help.docs' })).toHaveAttribute('href', '/docs');
    expect(help.getByRole('link', { name: 'nav.help.support' })).toHaveAttribute('href', '/agents/contact');
    fireEvent.click(help.getByRole('button', { name: /nav\.help\.whatsNew/ }));
    expect(state.openProductUpdates).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a row that opens something closes the menu behind it', () => {
    const onNavigate = vi.fn();
    render(<HelpMenu onNavigate={onNavigate} />);
    fireEvent.click(openHelp().getByRole('button', { name: 'nav.help.feedback' }));
    expect(state.openFeedback).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('offers feedback only where there is a project to send it to', () => {
    state.projectId = null;
    render(<HelpMenu />);
    expect(openHelp().queryByRole('button', { name: 'nav.help.feedback' })).toBeNull();
  });

  it('regression: the legal documents stay reachable, with their versions', () => {
    render(<HelpMenu />);
    const help = openHelp();
    const [terms, privacy] = ['/legal/terms', '/legal/privacy'].map((href) => help.getAllByRole('link').find((link) => link.getAttribute('href') === href));
    expect(terms).toHaveTextContent('v2.1.0');
    expect(privacy).toHaveTextContent('v2.0.0');
    fireEvent.click(terms!);
    expect(screen.getByTestId('reader')).toHaveTextContent('terms');
  });

  it('regression: a signed-out visitor reaches Home and every link of the site\'s header, which the World does not draw', async () => {
    state.signedIn = false;
    render(<HelpMenu />);
    const help = openHelp();
    expect(await help.findByRole('link', { name: 'marketingNav.home' })).toHaveAttribute('href', '/');
    expect(PUBLIC_NAV.map(({ id }) => id)).toEqual(expect.arrayContaining(['features', 'pricing', 'about']));
    for (const entry of PUBLIC_NAV) expect(help.getByRole('link', { name: destTitleKey(entry) })).toHaveAttribute('href', entry.marketingHref);
  });

  it.each([['product', productColumns], ['learn', learnColumns]] as const)('regression: %s opens the rows of the site\'s own menu, and goes back', async (menu, columns) => {
    state.signedIn = false;
    render(<HelpMenu />);
    const help = openHelp();
    fireEvent.click(await help.findByRole('button', { name: `marketingNav.${menu}` }));
    const hrefs = (await help.findAllByRole('link')).map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(columns().flatMap(({ rows }) => rows.map(({ href }) => href)));
    fireEvent.click(help.getByRole('button', { name: `marketingNav.${menu}` }));
    expect(help.getByRole('link', { name: 'nav.help.docs' })).toBeInTheDocument();
  });

  it('regression: signed in, the site\'s pages are not in it', () => {
    render(<HelpMenu />);
    const help = openHelp();
    expect(help.queryByRole('link', { name: 'marketingNav.home' })).toBeNull();
    expect(help.queryByRole('button', { name: 'marketingNav.product' })).toBeNull();
  });

  it('brings the keyboard to its first row, and back to the button when it closes', async () => {
    render(<HelpMenu />);
    const help = openHelp();
    await waitFor(() => expect(help.getByRole('link', { name: 'nav.help.docs' })).toHaveFocus());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button()).toHaveFocus();
  });

  it('regression: another view brings the keyboard to its first row', async () => {
    render(<HelpMenu />);
    const help = openHelp();
    await waitFor(() => expect(help.getByRole('link', { name: 'nav.help.docs' })).toHaveFocus());
    fireEvent.click(help.getByRole('button', { name: 'nav.help.shortcuts' }));
    await waitFor(() => expect(help.getByRole('button', { name: 'nav.help.shortcuts' })).toHaveFocus());
  });

  it('regression: the search row names both of its keys', () => {
    render(<HelpMenu />);
    const help = openHelp();
    fireEvent.click(help.getByRole('button', { name: 'nav.help.shortcuts' }));
    expect(help.getByText('nav.help.keySearch').nextElementSibling).toHaveTextContent(/keyEither (Ctrl|⌘) K \/$/);
    expect(en.nav.help.keyEither).toBe('{first} or {second}');
  });

  it('regression: Tab past its end closes it and goes on from the button', async () => {
    render(<HelpMenu />);
    const help = openHelp();
    fireEvent.click(help.getByRole('button', { name: 'nav.help.shortcuts' }));
    const only = help.getByRole('button', { name: 'nav.help.shortcuts' });
    await waitFor(() => expect(only).toHaveFocus());
    fireEvent.keyDown(only, { key: 'Tab' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button()).toHaveFocus();
  });

  it('marks the button while there is something new', () => {
    state.unread = 2;
    render(<HelpMenu />);
    expect(button().querySelector('.nav-mini__dot')).not.toBeNull();
  });
});
