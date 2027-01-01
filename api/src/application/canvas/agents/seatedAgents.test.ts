import { describe, expect, it } from 'vitest';
import type { AgentAssignment } from '../../agent/AgentAssignmentService';
import { builtinAgentByKind } from '../../agent/builtinAgentRef';
import { agentRefSpellings, builtinKindOf, canonicalAgentRef } from './builtinAgentSpelling';
import { agentRefsFrom, oneRowPerAgent } from './seatedAgents';

const [EARLY, LATE] = ['2027-01-01T00:00:00.000Z', '2027-01-02T00:00:00.000Z'];
const allow = (level: string) => ({ objects: {}, default: level, askFirst: [], acceptance: [] });
const row = (agentRef: string, updatedAt: string, access: unknown = allow('edit'), agentKind = agentRef.startsWith('seat:') ? 'builtin' : 'workforce') =>
  ({ id: `${agentRef}@${updatedAt}`, agentKind, agentRef, updatedAt, session: { taskTemplate: updatedAt, model: null, access } }) as AgentAssignment;
const cfo = (active: boolean) => agentRefsFrom(12, [{ id: 'cfo-t12', kind: 'cfo', active }]);

describe('regression: a built-in agent is known by its kind, however it is spelled', () => {
  it('reads the kind from the seat and from this workspace\'s own row, and from no other workspace\'s', () => {
    expect(['seat:finance', 'cfo-t12', 'incident-manager-t12'].map((ref) => builtinKindOf(12, ref))).toEqual(['cfo', 'cfo', 'incident_manager']);
    expect(['cfo-t99', 'cfo-t112', 'cfo', 'agent-1', 'manifest:cfo', 'seat:nowhere'].map((ref) => builtinKindOf(12, ref))).toEqual(Array(6).fill(undefined));
  });

  it('compares and stores both spellings as one, and names every spelling to look for', () => {
    expect(['seat:finance', 'cfo-t12', 'cfo-t99', 'agent-1'].map((ref) => canonicalAgentRef(12, ref))).toEqual(['cfo-t12', 'cfo-t12', 'cfo-t99', 'agent-1']);
    expect(agentRefSpellings(12, 'cfo-t12').sort()).toEqual(['cfo-t12', 'seat:finance']);
    expect(agentRefSpellings(12, 'seat:finance').sort()).toEqual(['cfo-t12', 'seat:finance']);
    expect(agentRefSpellings(12, 'cto-t12')).toEqual(['cto-t12']);
    expect(agentRefSpellings(12, 'agent-1')).toEqual(['agent-1']);
  });

  it.each([['switched off', cfo(false)], ['deleted', agentRefsFrom(12, [])]])('shows the seat under both spellings once its row is %s', (_what, refs) => {
    expect(['seat:finance', 'cfo-t12'].map(refs.shown)).toEqual(['seat:finance', 'seat:finance']);
    expect(refs.canonical('seat:finance')).toBe(refs.canonical('cfo-t12'));
  });

  it('shows the row while it is active, and an agent with no seat under its own id', () => {
    expect(['seat:finance', 'cfo-t12', 'seat:growth', 'cto-t12', 'agent-1'].map(cfo(true).shown)).toEqual(['cfo-t12', 'cfo-t12', 'seat:growth', 'cto-t12', 'agent-1']);
  });

  it('knows a built-in agent whose row has an older id', () => {
    const refs = agentRefsFrom(12, [{ id: 'old-manager', kind: 'manager', active: true }]);
    expect(['seat:delivery', 'manager-t12', 'old-manager'].map(refs.shown)).toEqual(Array(3).fill('old-manager'));
    expect(refs.canonical('old-manager')).toBe(refs.canonical('seat:delivery'));
  });

  it('two rows of one kind: the same one fills the seat whatever order they come in', () => {
    const rows = [{ id: 'b', kind: 'cfo' }, { id: 'a', kind: 'cfo' }];
    expect(builtinAgentByKind(rows).get('cfo')).toBe(rows[1]);
    expect(builtinAgentByKind([...rows].reverse()).get('cfo')).toBe(rows[1]);
  });
});

describe('oneRowPerAgent', () => {
  it.each([['active', cfo(true), 'cfo-t12', 'workforce'], ['switched off', cfo(false), 'seat:finance', 'builtin']])(
    'regression: two saves for one agent are one row while its row is %s: what the last one says', (_what, refs, agentRef, agentKind) => {
      for (const rows of [[row('seat:finance', LATE), row('cfo-t12', EARLY)], [row('seat:finance', EARLY), row('cfo-t12', LATE)]]) {
        expect(oneRowPerAgent(rows, refs)).toMatchObject([{ agentRef, agentKind, updatedAt: LATE, session: { taskTemplate: LATE } }]);
      }
    });

  it('regression: two saves for one agent keep the stricter access, whichever came last', () => {
    for (const [first, last] of [['read', 'edit'], ['edit', 'read']] as const) {
      expect(oneRowPerAgent([row('seat:finance', EARLY, allow(first)), row('cfo-t12', LATE, allow(last))], cfo(true)))
        .toMatchObject([{ session: { access: { default: 'read' } } }]);
    }
    expect(oneRowPerAgent([row('seat:finance', EARLY, { broken: true }), row('cfo-t12', LATE)], cfo(true))).toMatchObject([{ session: { access: null } }]);
  });

  it('two different agents with one id stay two, so the call is refused as unclear', () => {
    expect(oneRowPerAgent([row('x', EARLY), row('x', EARLY, allow('edit'), 'registered')], agentRefsFrom(12, []))).toHaveLength(2);
  });
});
