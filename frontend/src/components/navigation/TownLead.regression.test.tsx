// @vitest-environment jsdom
/** Who leads a town, in the list of its places: named with what it does there, and nothing asked for a visitor. */
import { render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';

const state = vi.hoisted(() => ({ auth: {} as Record<string, unknown>, members: [] as unknown[], read: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => state.auth, useOptionalAuth: () => state.auth }));
vi.mock('@/lib/team/useTeamRoster', () => ({
  useTeamRoster: (read: boolean) => { state.read(read); return { members: read ? state.members : [], loading: false, failed: false }; },
}));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { TownLead } = await import('./TownLead');

const MEMBER = { authReady: true, hasTenant: true, tenant: { id: '12' } };
const cto = {
  kind: 'agent', id: 'cto-t12', name: 'Grace', role: null, availability: 'available', avatarUrl: null, seat: null, domain: null, alwaysOn: false, locked: false,
} as unknown as TeamRosterMember;
const line = (stage: 'make' | 'run') => render(<TownLead stage={stage} />).container.textContent;

beforeEach(() => { Object.assign(state, { auth: MEMBER, members: [cto] }); state.read.mockClear(); });

it('regression: a visitor is told of the built-in leads, and the team is not asked for', () => {
  state.auth = { authReady: true, hasTenant: false, tenant: null };
  expect(line('run')).toBe('CRO Leads Run');
  expect(state.read.mock.calls.flat()).not.toContain(true);
});

it('regression: a workspace\'s own lead is named, and a town nobody leads names nobody', () => {
  expect(line('make')).toBe('Grace Leads Make');
  expect(line('run')).toBe('');
});

it('regression: a name the line has no room for can be read whole', () => {
  state.members = [{ ...cto, name: 'Grace Brewster Murray Hopper' } as TeamRosterMember];
  const { getByTitle } = render(<TownLead stage="make" />);
  expect(getByTitle('Grace Brewster Murray Hopper · Leads Make')).toHaveTextContent('Grace Brewster Murray Hopper Leads Make');
});
