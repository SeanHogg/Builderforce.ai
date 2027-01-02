import { describe, expect, it } from 'vitest';
import { BUILTIN_AGENT_AREAS } from '@builderforce/agent-world/identity';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import { agentIdentities, assignedNames, figureIdOf, sessionAgentOptions } from './sessionAgentRoster';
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

  it('regression: an assigned agent is called what it is called now, and what it was saved as once nobody knows it', () => {
    const names = assignedNames([member('w-1', 'Grace')], [
      assignment({ agentKind: 'workforce', agentRef: 'w-1', name: 'Ada' }), assignment({ agentKind: 'workforce', agentRef: 'w-gone', name: 'Scout' }),
    ]);
    expect([names.get('w-1'), names.get('w-gone')]).toEqual(['Grace', 'Scout']);
  });

  it('regression: a built-in agent hired from another workspace keeps its own name, and ours goes by what it is called now', () => {
    const ours = [member('seat:finance', 'Priya', { seat: 'CFO' })];
    const named = (agentRef: string) => assignedNames(ours, [assignment({ agentKind: 'workforce', agentRef, name: 'CFO' })], 12).get(agentRef);
    expect([named('cfo-t99'), named('cfo-t12')]).toEqual(['CFO', 'Priya']);
  });

  it('regression: a built-in agent\'s seat and its row are one agent; one hired from elsewhere, or anybody else, is not it', () => {
    const is = agentIdentities([member('made-early', 'CMO', { seat: 'CMO' }), member('cfo-t99', 'CFO', { hired: true })], 12);
    expect(is('seat:finance')).toBe(is('cfo-t12'));
    expect(is('seat:growth')).toBe(is('made-early'));
    for (const other of ['cfo-t99', 'cfo-t7', 'w-1']) expect(is(other)).toBe(other);
  });

  it('a manifest agent\'s figure goes by its bare id', () => {
    expect(figureIdOf('manifest:content')).toBe('content');
    expect(figureIdOf('seat:finance')).toBe('seat:finance');
  });
});
