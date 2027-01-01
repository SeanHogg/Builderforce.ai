import { describe, expect, it } from 'vitest';
import { BUILTIN_AGENT_AREAS } from '@builderforce/agent-world/identity';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import { figureIdOf, sessionAgentOptions } from './sessionAgentRoster';
import { assignment } from './sessionAgentTestkit';

const member = (id: string, name: string, patch: Partial<TeamRosterMember> = {}) => ({
  kind: 'agent', id, name, role: null, availability: 'available', avatarUrl: null, seat: null, domain: null, alwaysOn: false, locked: false, ...patch,
}) as TeamRosterMember;

describe('the agents a session may give work to', () => {
  it('suggests one lead for each area', () => {
    expect(BUILTIN_AGENT_AREAS.filter(({ lead }) => lead).map(({ area, seat }) => `${seat} ${area}`)).toEqual(['CEO idea', 'CTO make', 'CRO run', 'CFO measure', 'CMO reach']);
  });

  it('regression: lists the executives with nothing set up behind them, the CTO without a seat included, leads first', () => {
    const options = sessionAgentOptions([
      member('w-1', 'Ada'), member('cto-t1', 'CTO'), member('seat:finance', 'CFO', { seat: 'CFO', locked: true }), member('seat:ceo', 'CEO', { seat: 'CEO' }),
      member('p1', 'Person', { kind: 'human' }),
    ], [], []);
    expect(options.map(({ name, kind, area }) => [name, kind, area])).toEqual([
      ['CEO', 'builtin', 'idea'], ['CTO', 'workforce', 'make'], ['CFO', 'builtin', 'measure'], ['Ada', 'workforce', null],
    ]);
  });

  it('regression: an agent somebody called "CTO" leads nothing, and a renamed CTO still does', () => {
    expect(sessionAgentOptions([member('w-1', 'CTO'), member('cto-t12', 'Grace')], [], [])).toMatchObject([
      { ref: 'cto-t12', name: 'Grace', area: 'make', lead: true }, { ref: 'w-1', name: 'CTO', area: null },
    ]);
    expect(sessionAgentOptions([member('w-1', 'CTO')], [], [])[0]).not.toHaveProperty('lead');
  });

  it('adds the app\'s own agents, and an assigned agent no list knows any more', () => {
    const options = sessionAgentOptions([], [{ id: 'content', role: 'Writer' }], [assignment(), assignment({ agentKind: 'registered', agentRef: 'r-9', name: 'Scout' })]);
    expect(options).toEqual([
      { kind: 'manifest', ref: 'manifest:content', name: 'content', role: 'Writer', area: null },
      { kind: 'registered', ref: 'r-9', name: 'Scout', role: null, area: null },
    ]);
  });

  it('a manifest agent\'s figure goes by its bare id', () => {
    expect(figureIdOf('manifest:content')).toBe('content');
    expect(figureIdOf('seat:finance')).toBe('seat:finance');
  });
});
