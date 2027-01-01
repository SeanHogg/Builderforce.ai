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

it('regression: the role, then both, then a number tell apart agents whose area does not; an id never does', () => {
  expect(called([agent('w-1', 'Ada', { area: 'idea', role: 'Writer' }), agent('w-2', 'Ada', { area: 'idea', role: 'Editor' })])).toEqual({ 'w-1': 'Ada (Writer)', 'w-2': 'Ada (Editor)' });
  expect(called([agent('w-1', 'Ada', { area: 'idea' }), agent('w-2', 'Ada', { role: 'Writer' })])).toEqual({ 'w-1': 'Ada (Idea)', 'w-2': 'Ada (Writer)' });
  expect(called([agent('w-2', 'Ada'), agent('w-1', 'Ada')])).toEqual({ 'w-1': 'Ada (1)', 'w-2': 'Ada (2)' });
});

it('an agent really called like that keeps its name', () => {
  expect(called([agent('w-1', 'Ada', { area: 'idea' }), agent('w-2', 'Ada', { area: 'reach' }), agent('w-3', 'Ada (Reach)')])).toEqual({ 'w-1': 'Ada (Idea)', 'w-2': 'Ada (Reach 2)', 'w-3': 'Ada (Reach)' });
});
