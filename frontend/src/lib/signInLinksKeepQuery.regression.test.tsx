// @vitest-environment jsdom
/** regression: every wall that offers an account leads back to the page with its query, read again as the link is pressed. */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';

vi.mock('next/navigation', () => ({ usePathname: () => '/projects' }));
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ ready: true, hasTenant: false, tenantId: null, user: null }) }));
vi.mock('@/lib/team/useTeamRoster', () => ({
  useTeamRoster: () => ({
    members: [{ kind: 'agent', id: 'a1', name: 'Ada', role: 'CEO', availability: 'available', avatarUrl: null, seat: 'CEO', domain: null, alwaysOn: true, locked: false } satisfies TeamRosterMember],
    loading: false,
  }),
}));

import { GuestGateNotice } from '@/components/guest/GuestGateNotice';
import { TeamBar } from '@/components/team/TeamBar';

const next = (name: string) => new URL(screen.getByRole('link', { name }).getAttribute('href')!, 'https://app.invalid').searchParams.get('next');

beforeEach(() => window.history.replaceState(null, '', '/projects?tab=rfp'));
afterEach(() => window.history.replaceState(null, '', '/'));

it.each([
  ['the team bar', () => <TeamBar />, ['team.inviteSignedOut']],
  ['a guest wall', () => <GuestGateNotice reason="why" variant="stacked"><button type="button">act</button></GuestGateNotice>, ['guest.gate.create', 'guest.gate.signIn']],
])('regression: %s keeps it', (_name, draw, links) => {
  render(draw());
  for (const name of links) expect(next(name)).toBe('/projects?tab=rfp');
  window.history.replaceState(null, '', '/projects?tab=pm');
  for (const name of links) {
    fireEvent.pointerDown(screen.getByRole('link', { name }));
    expect(next(name)).toBe('/projects?tab=pm');
  }
});
