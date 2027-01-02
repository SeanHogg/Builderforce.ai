import { describe, expect, it } from 'vitest';
import type { SessionAgent, SessionAgentKind } from '@/lib/sessionAgentsApi';
import { namedAssignedAgents } from './assignedAgents';

const agent = (agentRef: string, name: string | null, agentKind: SessionAgentKind = 'workforce') => ({ agentRef, name, agentKind }) as SessionAgent;
const ASSIGNED = [agent('w-1', 'Ada Price'), agent('cfo-t12', 'CFO'), agent('seat:legal', 'Counsel', 'builtin'), agent('manifest:research', 'research', 'manifest')];

describe('namedAssignedAgents', () => {
  it('regression: an agent of the session that the prompt names answers though it has no card on the board', () => {
    expect(namedAssignedAgents('@AdaPrice check the prices', ASSIGNED, [])).toEqual([{ ref: 'w-1', name: 'Ada Price' }]);
  });

  it('one that is in the turn already is not asked twice, and one the prompt does not name is not asked', () => {
    expect(namedAssignedAgents('@CFO and @AdaPrice', ASSIGNED, [{ ref: 'cfo-t12', name: 'CFO' }])).toEqual([{ ref: 'w-1', name: 'Ada Price' }]);
    expect(namedAssignedAgents('check the prices', ASSIGNED, [])).toEqual([]);
  });

  it('a seat with no agent behind it and an agent of the app are not asked here', () => {
    expect(namedAssignedAgents('@Counsel and @research', ASSIGNED, [])).toEqual([]);
  });

  it('a turn asks no more agents than it may address', () => {
    const many = Array.from({ length: 12 }, (_, n) => agent(`w-${n}`, `Agent ${n}`));
    expect(namedAssignedAgents(many.map((_, n) => `@Agent${n}`).join(' '), many, [{ ref: 'x', name: 'X' }])).toHaveLength(7);
  });
});
