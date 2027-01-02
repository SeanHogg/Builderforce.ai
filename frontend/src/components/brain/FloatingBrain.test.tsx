import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, cleanup, fireEvent } from '@testing-library/react';

// Shared, mutable mock state (hoisted so the vi.mock factories can read it).
const state = vi.hoisted(() => ({ pathname: '/', behind: null as string | null, hasTenant: false, open: true, inlineBrain: false }));
const setOpen = vi.hoisted(() => vi.fn());
const takePendingPrompt = vi.hoisted(() => vi.fn((): string | null => null));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ hasTenant: state.hasTenant }) }));
vi.mock('@/lib/brain', () => ({
  useBrainContext: () => ({
    open: state.open,
    setOpen,
    projectId: null,
    modality: 'designer',
    extraSystem: undefined,
    initialChatId: null,
  }),
  takePendingPrompt,
}));
vi.mock('@/lib/canvas/worldAddress', () => ({ useShownRoute: () => state.behind ?? state.pathname }));
vi.mock('@/lib/brain/inlineBrainHost',() => ({ useInlineBrainMounted: () => state.inlineBrain }));
// BrainPanel (authed) and GuestBrainPanel (logged-out) both pull in the whole
// brain runtime; stub both — we only assert WHICH branch FloatingBrain renders,
// not the panel internals.
vi.mock('./BrainPanel', () => ({ BrainPanel: () => <div data-testid="brain-panel" /> }));
vi.mock('./GuestBrainPanel', () => ({ GuestBrainPanel: () => <div data-testid="guest-brain-panel" /> }));

const reported = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', async (original) => ({
  ...await original<typeof import('@/lib/reportError')>(),
  recordedFailure: (what: string, fallback: unknown) => (caught: unknown) => { reported(what, caught); return fallback; },
}));

import { markWorldBrainPlace } from '@/lib/brain/worldBrainPlace';
import { pendingPromptsApi } from '@/lib/builderforceApi';
import { FloatingBrain } from './FloatingBrain';

/** The World's page, with its place for Brain under the header. */
function worldPage(): HTMLElement {
  const place = document.body.appendChild(document.createElement('div'));
  place.dataset.testid = 'world-page';
  markWorldBrainPlace(place);
  return place;
}

describe('FloatingBrain visibility + auth gating', () => {
  beforeEach(() => {
    state.pathname = '/';
    state.behind = null;
    state.hasTenant = false;
    state.open = true;
    state.inlineBrain = false;
    setOpen.mockClear();
    reported.mockClear();
    takePendingPrompt.mockClear();
    takePendingPrompt.mockReturnValue(null);
  });
  afterEach(() => {
    cleanup();
    act(() => markWorldBrainPlace(null));
    document.querySelector('[data-testid="world-page"]')?.remove();
  });

  it('regression: over the World, Brain is a panel in the page under its header: no dimming, no scroll lock, not modal, and Escape closes it', () => {
    state.pathname = '/create';
    const place = worldPage();
    const { getByRole, queryByRole } = render(<FloatingBrain />);
    expect(place).toContainElement(getByRole('complementary', { name: 'brainLauncher.title' }));
    expect(queryByRole('dialog')).toBeNull();
    expect(document.querySelector('[role="presentation"]')).toBeNull();
    expect(document.body.style.overflow).not.toBe('hidden');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setOpen).toHaveBeenCalledWith(false);
  });

  it('regression: on any other page it is still a modal drawer over a page that does not scroll', () => {
    const { getByRole } = render(<FloatingBrain />);
    expect(getByRole('dialog', { name: 'brainLauncher.title' })).toHaveAttribute('aria-modal', 'true');
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(setOpen).toHaveBeenCalledWith(false);
  });

  it('renders the guest chat panel (not the authed Brain) when unauthenticated', () => {
    // Logged-out visitors get a real, metered GUEST chat (guest token +
    // localStorage) rather than a dead-end sign-in wall — the top-of-funnel
    // "try the Brain" experience. The authed BrainPanel must NOT mount.
    const { getByTestId, queryByTestId } = render(<FloatingBrain />);
    expect(getByTestId('guest-brain-panel')).toBeTruthy();
    expect(queryByTestId('brain-panel')).toBeNull();
  });

  it('does NOT consume the pending landing-page prompt while unauthenticated', () => {
    // Regression: the launcher now mounts on marketing pages too. If it read +
    // cleared the pending prompt before sign-in, the landing→auth→replay handoff
    // would silently lose the prompt.
    render(<FloatingBrain />);
    expect(takePendingPrompt).not.toHaveBeenCalled();
  });

  it('renders the full Brain panel and replays the pending prompt once authenticated', () => {
    state.hasTenant = true;
    const { getByTestId } = render(<FloatingBrain />);
    expect(getByTestId('brain-panel')).toBeTruthy();
    expect(takePendingPrompt).toHaveBeenCalledTimes(1);
  });

  it('renders nothing on /brainstorm (the full Brain page already is the Brain)', () => {
    state.pathname = '/brainstorm';
    const { container } = render(<FloatingBrain />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing in a Creation Session because Canvas Brain owns that conversation', () => {
    state.pathname = '/create/local-session';
    const { container } = render(<FloatingBrain />);
    expect(container.firstChild).toBeNull();
  });

  it('regression: over the whole World the header\'s Brain button is the launcher, and the drawer it opens is this one', () => {
    state.pathname = '/create';
    worldPage();
    const guest = render(<FloatingBrain />);
    expect(guest.getByTestId('guest-brain-panel')).toBeTruthy();
    cleanup();
    state.hasTenant = true;
    expect(render(<FloatingBrain />).getByTestId('brain-panel')).toBeTruthy();
    cleanup();
    state.open = false;
    expect(render(<FloatingBrain />).container.querySelector('.brain-launcher')).toBeNull();
  });

  it('regression: a page open over the World has no corner launcher, and its drawer stands beside that World', () => {
    Object.assign(state, { pathname: '/insights', behind: '/create' });
    const place = worldPage();
    expect(place).toContainElement(render(<FloatingBrain />).getByRole('complementary', { name: 'brainLauncher.title' }));
    cleanup();
    state.open = false;
    for (const behind of ['/create', '/create/local-session']) {
      state.behind = behind;
      expect(render(<FloatingBrain />).container.querySelector('.brain-launcher'), behind).toBeNull();
      cleanup();
    }
  });

  it('regression: a page open over a session can still open the drawer', () => {
    Object.assign(state, { pathname: '/insights', behind: '/create/local-session' });
    expect(render(<FloatingBrain />).getByRole('dialog', { name: 'brainLauncher.title' })).toBeInTheDocument();
  });

  it('renders nothing on the auth pages where a sign-in CTA would be redundant', () => {
    for (const path of ['/login', '/register']) {
      state.pathname = path;
      const { container } = render(<FloatingBrain />);
      expect(container.firstChild).toBeNull();
      cleanup();
    }
  });

  it('regression: a visitor id of a sign-in link that could not be adopted is reported, and Brain is there all the same', () => {
    const failure = new Error('refused');
    const adopt = vi.spyOn(pendingPromptsApi, 'setAnonId').mockImplementation(() => { throw failure; });
    window.history.replaceState(null, '', '/?aid=first-device');
    try {
      expect(render(<FloatingBrain />).getByTestId('guest-brain-panel')).toBeTruthy();
      expect(adopt).toHaveBeenCalledWith('first-device');
      expect(reported.mock.calls).toEqual([[expect.any(String), failure]]);
    } finally {
      window.history.replaceState(null, '', '/');
      adopt.mockRestore();
    }
  });

  it('shows the corner launcher while the drawer is closed', () => {
    state.open = false;
    const { container } = render(<FloatingBrain />);
    expect(container.querySelector('.brain-launcher')).not.toBeNull();
  });

  it('hides the corner launcher while a page docks the Brain inline (Studio / IDE column)', () => {
    // The launcher would only open a second copy of the conversation already on screen.
    state.open = false;
    state.inlineBrain = true;
    const { container } = render(<FloatingBrain />);
    expect(container.querySelector('.brain-launcher')).toBeNull();
  });
});
