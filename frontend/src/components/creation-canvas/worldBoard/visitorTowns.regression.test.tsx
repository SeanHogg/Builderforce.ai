// @vitest-environment jsdom
/** Signed out, the towns hold what an account holds, the menu lists the same, and only choosing a place asks for the account. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readGuestWall, resetGuestWall } from '@/domains/guest/application/guestWall';
import { groundRows, railRows } from '@/lib/navPlaces';

const state = vi.hoisted(() => ({ auth: null as unknown, push: vi.fn() }));
vi.mock('next/navigation', () => {
  const router = { push: state.push, replace: state.push };
  return { usePathname: () => '/create', useSearchParams: () => new URLSearchParams(), useRouter: () => router };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => state.auth, useOptionalAuth: () => state.auth }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

const { useNavPlaces } = await import('@/lib/destinations/useNavPlaces');
const { useWorldTowns } = await import('./useWorldTowns');

const session = (user: Record<string, unknown> | null, authReady = true) => ({ authReady, isAuthenticated: user !== null, hasTenant: false, tenant: null, user });
const VISITOR = session(null);
const MEMBER = session({ id: 'u', accountType: 'standard' });
const FOR_HIRE = session({ id: 'u', accountType: 'standard', availableForHire: true });

const seenBy = (auth: unknown) => {
  state.auth = auth;
  return renderHook(() => ({ towns: useWorldTowns(), places: useNavPlaces().places })).result.current;
};
const listed = (auth: unknown) => seenBy(auth).towns.map(({ id, places }) => [id, places.map((place) => place.id)]);
const account = (auth: unknown) => seenBy(auth).towns.find(({ id }) => id === 'account')!.places;
const enter = (auth: unknown, id: string) => {
  const chosen = account(auth).find((place) => place.id === id)!;
  act(() => { chosen.open(); });
};

const request = vi.fn(() => Promise.reject(new Error('no request is made here')));
beforeEach(() => {
  vi.stubGlobal('fetch', request);
  request.mockClear();
  state.push.mockClear();
  resetGuestWall();
  window.history.replaceState(null, '', '/create');
});
afterEach(() => { vi.unstubAllGlobals(); });

it('regression: a visitor sees the same towns, with the same places, as an account that has everything but the platform\'s own', () => {
  expect(listed(VISITOR)).toEqual(listed(FOR_HIRE));
  expect(account(VISITOR).map(({ id }) => id)).toEqual(['account.myWork', 'account.profile', 'account.settings']);
});

it('regression: the menu and the town list the same places for a visitor', () => {
  const { towns, places } = seenBy(VISITOR);
  for (const stage of ['make', 'run', 'measure', 'reach'] as const) {
    expect(towns.find(({ id }) => id === stage)!.places.map(({ id }) => id)).toEqual([...groundRows(stage), ...railRows(places, stage)].map(({ id }) => id));
  }
});

it('regression: what an account does not have stays away: My work from a member who is not for hire, Admin from everybody but the platform\'s own', () => {
  expect(account(MEMBER).map(({ id }) => id)).toEqual(['account.profile', 'account.settings']);
  expect(account(session({ id: 'u', accountType: 'standard', isSuperadmin: true })).map(({ id }) => id)).toContain('account.admin');
  // Nobody is a visitor before the session has been read.
  expect(account(session(null, false)).map(({ id }) => id)).not.toContain('account.myWork');
});

it('regression: drawing the towns asks for nothing: no request, and no account', () => {
  seenBy(VISITOR);
  expect(request).not.toHaveBeenCalled();
  expect(readGuestWall().pathname).toBeNull();
});

it('regression: a place only an account opens asks for one when it is chosen; any other opens', () => {
  enter(VISITOR, 'account.settings');
  expect(readGuestWall()).toMatchObject({ pathname: '/create', dismissed: null });
  expect(state.push).not.toHaveBeenCalled();
  enter(VISITOR, 'account.myWork');
  expect(state.push).toHaveBeenCalledWith('/freelancer/dashboard');
});

it('a member is never asked', () => {
  enter(MEMBER, 'account.settings');
  expect(state.push).toHaveBeenCalledWith('/settings');
  expect(readGuestWall().pathname).toBeNull();
});
