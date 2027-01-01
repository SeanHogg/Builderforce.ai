/** Whom a piece of the room can belong to on the web: the workspace's own lists, and what is left of them when one cannot be read. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { roomBindings, standAtBindings, worldPiecePlace } from '@builderforce/agent-world';
import { UNNAMED_SESSION, givenBoardName } from '@builderforce/creation-canvas-contract';
import { invalidateClientCache } from '@/infrastructure/http/readThrough';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import { loadRoomBindingLists } from './roomBindingLists';
import { figureIdOf } from './sessionAgentRoster';
import { assignment } from './sessionAgentTestkit';

const api = vi.hoisted(() => ({ team: vi.fn(), meetings: vi.fn(), sessions: vi.fn(), assigned: vi.fn() }));
vi.mock('@/lib/kernel/kernelApi', () => ({ getTeamRoster: api.team }));
vi.mock('@/lib/meetingsApi', () => ({ meetingsApi: { list: api.meetings } }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { list: api.sessions } }));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: { list: api.assigned } }));

const member = (kind: TeamRosterMember['kind'], id: string, name: string) => ({ kind, id, name, role: null, seat: null });
const scout = assignment({ agentKind: 'registered', agentRef: 'r-9', name: 'Scout' });

beforeEach(() => {
  // What one test read is not the next one's.
  invalidateClientCache('');
  // A list that cannot be read is also reported.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
  api.team.mockReset().mockResolvedValue([member('human', 'u1', 'Ada'), member('agent', 'w-1', 'Scribe')]);
  api.meetings.mockReset().mockResolvedValue({ meetings: [{ meeting: { id: 'm1', title: 'Weekly' }, attendees: [] }] });
  api.sessions.mockReset().mockResolvedValue({ sessions: [{ id: 's1', title: 'Launch plan' }], hasMore: false });
  api.assigned.mockReset().mockResolvedValue([scout]);
});
afterEach(() => { vi.unstubAllGlobals(); });

const load = (sessionId: string | null = 's1') => loadRoomBindingLists({ sessionId, manifestAgents: [{ id: 'content', role: 'Writer' }], sessionName: (title) => givenBoardName(title) ?? 'Sitzung ohne Namen' });
const names = (list: readonly { name: string }[] | undefined) => (list ?? []).map(({ name }) => name).sort();

it('is the workspace\'s people, its agents and the session\'s own, its meetings and its sessions', async () => {
  const { choices, incomplete } = await load();
  expect(choices.person).toEqual([{ id: 'u1', name: 'Ada' }]);
  expect(names(choices.agent)).toEqual(['Scout', 'Scribe', 'content']);
  expect(choices.meeting).toEqual([{ id: 'm1', name: 'Weekly' }]);
  expect(choices.session).toEqual([{ id: 's1', name: 'Launch plan' }]);
  expect(incomplete).toBe(false);
});

it('regression: a session nobody named is offered under the default of the person\'s language, not under the text the API keeps for it', async () => {
  api.sessions.mockResolvedValue({ sessions: [{ id: 's1', title: 'Launch plan' }, { id: 's2', title: UNNAMED_SESSION }], hasMore: false });
  expect((await load()).choices.session).toEqual([{ id: 's1', name: 'Launch plan' }, { id: 's2', name: 'Sitzung ohne Namen' }]);
});

it('a desk given to any agent offered is where that agent\'s figure comes to stand', async () => {
  const { choices } = await load();
  // The refs these agents work under, and so the figures the World has for them.
  const figures = { Scribe: figureIdOf('w-1'), Scout: figureIdOf('r-9'), content: figureIdOf('manifest:content') };
  for (const [name, figure] of Object.entries(figures)) {
    const { id } = choices.agent!.find((agent) => agent.name === name)!;
    const world = { agents: [{ id: figure }] } as Parameters<typeof standAtBindings>[0];
    const bindings = roomBindings({ furniture: [{ id: 'desk-1', binding: { kind: 'agent', id } }] });
    expect(standAtBindings(world, bindings).agents[0]!.focus, name).toBe(worldPiecePlace('desk-1'));
  }
});

it('a draft on this device has no assignments to ask for, and misses nothing', async () => {
  const { choices, incomplete } = await load(null);
  expect(api.assigned).not.toHaveBeenCalled();
  expect(names(choices.agent)).toEqual(['Scribe', 'content']);
  expect(incomplete).toBe(false);
});

it('another session\'s agents are not offered here', async () => {
  api.assigned.mockImplementation(async (sessionId: string) => (sessionId === 's1' ? [scout] : []));
  expect(names((await load('s1')).choices.agent)).toContain('Scout');
  expect(names((await load('s2')).choices.agent)).toEqual(['Scribe', 'content']);
});

describe('a list that cannot be read', () => {
  const sizes = ({ person, agent, meeting, session }: Awaited<ReturnType<typeof load>>['choices']) =>
    ({ person: person?.length, agent: agent?.length, meeting: meeting?.length, session: session?.length });

  it.each([
    ['team', { person: 0, agent: 2, meeting: 1, session: 1 }],
    ['assigned', { person: 1, agent: 2, meeting: 1, session: 1 }],
    ['meetings', { person: 1, agent: 3, meeting: 0, session: 1 }],
    ['sessions', { person: 1, agent: 3, meeting: 1, session: 0 }],
  ] as const)('(%s) leaves the others whole, is said to be missing, and is read again the next time', async (which, left) => {
    api[which].mockRejectedValueOnce(new Error('offline'));
    const { choices, incomplete } = await load();
    expect(incomplete).toBe(true);
    expect(sizes(choices)).toEqual(left);

    const again = await load();
    expect(again.incomplete).toBe(false);
    expect(sizes(again.choices)).toEqual({ person: 1, agent: 3, meeting: 1, session: 1 });
  });
});
