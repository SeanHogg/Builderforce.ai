import { describe, expect, it } from 'vitest';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import type { SessionAgent, SessionAgentKind } from '@/lib/sessionAgentsApi';
import { namedAssignedAgents } from './assignedAgents';

const agent = (agentRef: string, name: string | null, agentKind: SessionAgentKind = 'workforce') => ({ agentRef, name, agentKind }) as SessionAgent;
const member = (id: string, name: string, seat: string | null = null) => ({ kind: 'agent', id, name, role: null, seat }) as TeamRosterMember;
const ASSIGNED = [agent('w-1', 'Ada Price'), agent('cfo-t12', 'CFO'), agent('seat:legal', 'Counsel', 'builtin'), agent('manifest:research', 'research', 'manifest')];

describe('namedAssignedAgents', () => {
  it('regression: an agent of the session that the prompt names answers though it has no card on the board', () => {
    expect(namedAssignedAgents('@AdaPrice check the prices', ASSIGNED, [])).toEqual([{ ref: 'w-1', name: 'Ada Price' }]);
  });

  it('one that is in the turn already is not asked twice, and one the prompt does not name is not asked', () => {
    expect(namedAssignedAgents('@CFO and @AdaPrice', ASSIGNED, [{ ref: 'cfo-t12', name: 'CFO' }])).toEqual([{ ref: 'w-1', name: 'Ada Price' }]);
    expect(namedAssignedAgents('check the prices', ASSIGNED, [])).toEqual([]);
  });

  it('regression: a built-in seat with a job in the session answers as itself; an agent of the app is not asked here', () => {
    expect(namedAssignedAgents('@Counsel and @research', ASSIGNED, [])).toEqual([{ ref: 'seat:legal', name: 'Counsel', kind: 'builtin' }]);
  });

  it('regression: a renamed agent is named by what it is called now, and its old name names whoever has it now', () => {
    const saved = [agent('w-1', 'Ada'), agent('w-2', 'Bo')];
    const members = [member('w-1', 'Grace'), member('w-2', 'Ada')];
    expect(namedAssignedAgents('@Grace check the prices', saved, [], members)).toEqual([{ ref: 'w-1', name: 'Grace' }]);
    expect(namedAssignedAgents('@Ada check the prices', saved, [], members)).toEqual([{ ref: 'w-2', name: 'Ada' }]);
  });

  it('regression: the name it was saved with names an agent the team no longer lists', () => {
    expect(namedAssignedAgents('@Ada check the prices', [agent('w-1', 'Ada')], [], [member('w-2', 'Bo')])).toEqual([{ ref: 'w-1', name: 'Ada' }]);
  });

  it('regression: a name two agents have asks both, never one of them', () => {
    const members = [member('w-1', 'Ada'), member('w-2', 'Ada')];
    expect(namedAssignedAgents('@Ada check the prices', [agent('w-1', 'Ada'), agent('w-2', 'Bo')], [], members).map(({ ref }) => ref)).toEqual(['w-1', 'w-2']);
  });

  it('regression: an agent whose card names its row is not asked again by its seat, nor the other way round', () => {
    const seat = [agent('seat:finance', 'CFO', 'builtin')], row = [agent('cfo-t12', 'CFO')];
    expect(namedAssignedAgents('@CFO check the budget', seat, [{ ref: 'cfo-t12', name: 'CFO' }], [], 12)).toEqual([]);
    expect(namedAssignedAgents('@CFO check the budget', row, [{ ref: 'seat:finance', name: 'CFO' }], [], 12)).toEqual([]);
    // Hired from another workspace it is somebody else, and both answer.
    expect(namedAssignedAgents('@CFO check the budget', seat, [{ ref: 'cfo-t99', name: 'CFO' }], [], 12)).toHaveLength(1);
  });

  it('regression: what our own built-in agent is called now does not address one hired from another workspace', () => {
    const members = [member('seat:finance', 'Priya', 'CFO')];
    const hired = [agent('cfo-t99', 'CFO')];
    expect(namedAssignedAgents('@Priya check the budget', hired, [], members, 12)).toEqual([]);
    expect(namedAssignedAgents('@CFO check the budget', hired, [], members, 12)).toEqual([{ ref: 'cfo-t99', name: 'CFO' }]);
  });

  it('a turn asks no more agents than it may address', () => {
    const many = Array.from({ length: 12 }, (_, n) => agent(`w-${n}`, `Agent ${n}`));
    expect(namedAssignedAgents(many.map((_, n) => `@Agent${n}`).join(' '), many, [{ ref: 'x', name: 'X' }])).toHaveLength(7);
  });
});
