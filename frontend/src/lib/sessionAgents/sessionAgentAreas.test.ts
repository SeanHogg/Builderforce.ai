import { expect, it } from 'vitest';
import { BUILTIN_AGENT_AREAS } from '@builderforce/agent-world/identity';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import { memberAreas, pickerGroups, sessionAgentOptions } from './sessionAgentRoster';
import { assignment } from './sessionAgentTestkit';

const member = (id: string, name: string, patch: Partial<TeamRosterMember> = {}) => ({
  kind: 'agent', id, name, role: null, availability: 'available', avatarUrl: null, seat: null, domain: null, alwaysOn: false, locked: false, ...patch,
}) as TeamRosterMember;
const grouped = (...input: Parameters<typeof sessionAgentOptions>) =>
  Object.fromEntries(pickerGroups(sessionAgentOptions(...input)).map(({ group, options }) => [group, options.map(({ name, area }) => `${name} ${area}`)]));

it('regression: the built-in agents are the leads, one for each area in order, and the specialists, each with its area', () => {
  // Out of order on purpose: the roster's order decides nothing.
  const members = [...BUILTIN_AGENT_AREAS].reverse().map(({ kind }) => member(`${kind.replaceAll('_', '-')}-t1`, kind));
  const { leads, own, specialists } = grouped(members, [], []);
  expect(leads).toEqual(['ceo idea', 'cto make', 'cro run', 'cfo measure', 'cmo reach']);
  expect(own).toBeUndefined();
  expect([...specialists!].sort()).toEqual(BUILTIN_AGENT_AREAS.filter(({ lead }) => !lead).map(({ kind, area }) => `${kind} ${area}`).sort());
});

it('regression: the workspace\'s own agents stand between them, with the area each was given', () => {
  const members = [member('w-1', 'Ada', { area: 'reach' }), member('cmo-t1', 'CMO'), member('w-2', 'Bo'), member('designer-t1', 'Dee')];
  const groups = pickerGroups(sessionAgentOptions(members, [{ id: 'content' }], [assignment({ agentKind: 'registered', agentRef: 'r-9', name: 'Scout' })]));
  expect(groups.map(({ group }) => group)).toEqual(['leads', 'own', 'specialists']);
  expect(groups.map(({ options }) => options.map(({ name }) => name))).toEqual([['CMO'], ['Ada', 'Bo', 'content', 'Scout'], ['Dee']]);
  expect([...memberAreas(members)]).toEqual([['w-1', 'reach']]);
});

it('regression: a built-in agent hired from another workspace is a teammate and leads nothing here', () => {
  const members = [member('seat:finance', 'CFO', { seat: 'CFO', locked: true }), member('cfo-t99', 'Bought', { hired: true })];
  expect(grouped(members, [], [])).toEqual({ leads: ['CFO measure'], own: ['Bought measure'] });
});

it('a lead that has a job here is a lead before the team is known', () => {
  expect(grouped([], [], [assignment({ agentKind: 'builtin', agentRef: 'seat:finance', name: 'CFO' })])).toEqual({ leads: ['CFO measure'] });
});
