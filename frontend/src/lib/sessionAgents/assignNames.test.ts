import { expect, it } from 'vitest';
import type { SessionAgentOption } from './sessionAgentRoster';
import { assignNames } from './assignNames';

const agent = (ref: string, name: string, patch: Partial<SessionAgentOption> = {}): SessionAgentOption => ({ kind: 'workforce', ref, name, role: null, area: null, ...patch });
const areaName = (area: string) => area[0]!.toUpperCase() + area.slice(1);
const called = (options: SessionAgentOption[]) => Object.fromEntries(assignNames(options, areaName).agents.map((entry) => [entry.option.ref, entry.called]));

it('an agent nobody shares a name with is called by it', () => {
  const names = assignNames([agent('w-1', 'Ada "Ace" Lee'), agent('w-2', 'Bo')], areaName);
  expect(names.agents.map((entry) => entry.called)).toEqual(['Ada "Ace" Lee', 'Bo']);
  expect(names.shared.size).toBe(0);
});

it('regression: a shared name stands for nobody, whatever its capitals, and each agent has a name of its own', () => {
  const names = assignNames([agent('w-1', 'Ada', { area: 'idea' }), agent('w-2', 'ada', { area: 'reach' })], areaName);
  expect(names.agents.map((entry) => entry.called)).toEqual(['Ada (Idea)', 'ada (Reach)']);
  expect([...names.shared]).toEqual([['Ada', ['Ada (Idea)', 'ada (Reach)']]]);
});

it('regression: the role, then both, then a piece of the id tell apart agents whose area does not', () => {
  expect(called([agent('w-1', 'Ada', { area: 'idea', role: 'Writer' }), agent('w-2', 'Ada', { area: 'idea', role: 'Editor' })])).toEqual({ 'w-1': 'Ada (Writer)', 'w-2': 'Ada (Editor)' });
  expect(called([agent('w-1', 'Ada', { area: 'idea' }), agent('w-2', 'Ada', { role: 'Writer' })])).toEqual({ 'w-1': 'Ada (Idea)', 'w-2': 'Ada (Writer)' });
  expect(called([agent('w-2', 'Ada'), agent('w-1', 'Ada')])).toEqual({ 'w-1': 'Ada (#w-1)', 'w-2': 'Ada (#w-2)' });
  const [one, two] = ['0b6f2a10-1111-4222-8333-444455abc123', '0b6f2a10-1111-4222-8333-444455def456'];
  expect(called([agent(one!, 'Ada', { area: 'idea' }), agent(two!, 'Ada', { area: 'idea' })])).toEqual({ [one!]: 'Ada (Idea, #abc123)', [two!]: 'Ada (Idea, #def456)' });
});

it('regression: what an agent is called never passes to another one when agents come and go', () => {
  const all = ['w-1', 'w-2', 'w-3'].map((ref) => agent(ref, 'Ada'));
  const before = called(all);
  expect(called(all.slice(1))).toEqual({ 'w-2': before['w-2'], 'w-3': before['w-3'] });
});

it('regression: a numbered name from the history stands for nobody, only for the name that is shared', () => {
  const names = assignNames([agent('w-1', 'Ada', { role: '1' }), agent('w-2', 'Ada', { role: '2' })], areaName);
  expect(names.agents.map((entry) => entry.called)).toEqual(['Ada (1, #w-1)', 'Ada (2, #w-2)']);
  expect(names.numbered.get('Ada (2)')).toBe('Ada');
  const areas = assignNames([agent('w-1', 'Ada', { area: 'idea' }), agent('w-2', 'Ada', { area: 'idea' }), agent('w-3', 'Ada (3)')], areaName);
  expect(areas.numbered.get('Ada (Idea 2)')).toBe('Ada');
  // Somebody's real name is theirs.
  expect(areas.numbered.has('Ada (3)')).toBe(false);
  expect(assignNames([agent('w-1', 'Ada')], areaName).numbered.size).toBe(0);
});

it('an agent really called like that keeps its name', () => {
  expect(called([agent('w-1', 'Ada', { area: 'idea' }), agent('w-2', 'Ada', { area: 'reach' }), agent('w-3', 'Ada (Reach)')])).toEqual({ 'w-1': 'Ada (Idea)', 'w-2': 'Ada (Reach, #w-2)', 'w-3': 'Ada (Reach)' });
});
