// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { foldProtocol, initialWorld, type WorldState } from '@builderforce/agent-world';
import { describe, expect, it, vi } from 'vitest';
import type { RoomSeat } from '../stage/worldPeople';

/* regression: one agent stood in the World twice, once for its run and once for its seat in the room, whose id carries `agent:`. */
vi.mock('../agents/SessionAgentsTab', () => ({ SessionAgentsTab: () => null }));
vi.mock('../agents/useSessionAgentWorld', () => ({ useSessionAgentWorld: (world: WorldState) => world }));
vi.mock('../useWorldReplay', () => ({ useWorldReplay: () => ({}) }));

const { useBoardCrew } = await import('./useBoardWorld');

const joined = (agentId: string) => foldProtocol(initialWorld(), { type: 'agent.joined', agentId, role: agentId, source: 'workforce' }, { seq: 0, ts: 0 });
/** The agents that stand there beyond those a World always has. */
function crewOf(already: WorldState | undefined, occupants: readonly RoomSeat[]) {
  const always = new Set(initialWorld().agents.map(({ id }) => id));
  const { result } = renderHook(() => useBoardCrew(already, { occupants, selfId: null, userSaid: undefined, sessionId: undefined, design: undefined }));
  return result.current.crew.agents.map(({ id }) => id).filter((id) => !always.has(id));
}

describe('who stands in the World', () => {
  it('regression: an agent seated twice, with and without the prefix, stands there once', () => {
    expect(crewOf(undefined, [{ userId: 'agent:scout', kind: 'agent', displayName: 'Scout' }, { userId: 'scout', kind: 'agent' }, { userId: 'agent:scout', kind: 'agent' }])).toEqual(['scout']);
  });

  it.each(['scout', 'agent:scout'])('regression: a seat adds nobody who is already there as %s', (id) => {
    expect(crewOf(joined(id), [{ userId: 'agent:scout', kind: 'agent' }])).toEqual([id]);
  });

  it('different agents each stand there, and a person is not one of them', () => {
    expect(crewOf(undefined, [{ userId: 'agent:scout', kind: 'agent' }, { userId: 'agent:writer', kind: 'agent' }, { userId: 'u1', kind: 'human' }])).toEqual(['scout', 'writer']);
  });
});
