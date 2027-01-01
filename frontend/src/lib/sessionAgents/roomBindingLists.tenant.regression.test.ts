import { expect, it, vi } from 'vitest';

/** The lists are kept for a minute: for the workspace they were read in, and no other. */
const tenant = vi.hoisted(() => ({ id: 1 }));
const team = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth', async (original) => ({ ...(await original<object>()), getStoredTenant: () => ({ id: tenant.id }) }));
vi.mock('@/lib/kernel/kernelApi', () => ({ getTeamRoster: team }));
vi.mock('@/lib/meetingsApi', () => ({ meetingsApi: { list: async () => ({ meetings: [] }) } }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { list: async () => ({ sessions: [] }) } }));

import { loadRoomBindingLists } from './roomBindingLists';

it('regression: after a switch of workspace its own people are offered, never the ones of the workspace before', async () => {
  team.mockImplementation(async () => [{ kind: 'human', id: `u${tenant.id}`, name: `Person ${tenant.id}`, role: null, seat: null }]);
  const people = async () => (await loadRoomBindingLists({ sessionId: null, manifestAgents: [], sessionName: String })).choices.person?.map(({ id }) => id);
  expect(await people()).toEqual(['u1']);
  tenant.id = 2;
  expect(await people()).toEqual(['u2']);
  tenant.id = 1;
  expect(await people()).toEqual(['u1']);
  expect(team).toHaveBeenCalledTimes(2);
});
