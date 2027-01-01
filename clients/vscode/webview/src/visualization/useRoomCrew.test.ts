// @vitest-environment jsdom
/** Who stands at a piece of the HQ room: the agent it belongs to, now and in a replay, while its work is nowhere else. */
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from './reactHarness.test-util';
import { foldProtocol, initialWorld, worldObjectPlace, worldPiecePlace, type WorldState } from '@builderforce/agent-world';
import { addRoomFurniture, roomLayoutDesign, updateRoomFurniture } from '@builderforce/creation-canvas-contract';
import { useRoomCrew } from './useRoomCrew';

const AGENT = 'chat:7';
const { design: free, furniture: desk } = addRoomFurniture(roomLayoutDesign('standup'), { kind: 'desk' });
const bound = updateRoomFurniture(free, desk.id, { binding: { kind: 'agent', id: AGENT } });
const AT_DESK = worldPiecePlace(desk.id);

const join = (state: WorldState, agentId: string, seq: number) => foldProtocol(state, { type: 'agent.joined', agentId, role: 'coder', source: 'chat' }, { seq, ts: seq });
const idle = join(join(initialWorld(), AGENT, 1), 'chat:8', 2);
const busy = foldProtocol(idle, { type: 'agent.tool', agentId: AGENT, tool: 'canvas', phase: 'start', place: worldObjectPlace('plan') }, { seq: 3, ts: 3 });
const standing = (state: Pick<WorldState, 'agents'>) => Object.fromEntries(state.agents.map(({ id, focus }) => [id, focus]));

afterEach(cleanup);

it('stands an agent with no work elsewhere at its desk, and moves nobody else', () => {
  const { result } = renderHook(() => useRoomCrew(bound, idle, () => idle));
  expect(standing(result.current.crew)).toEqual({ [AGENT]: AT_DESK, 'chat:8': undefined });
});

it('leaves an agent at the object it works on', () => {
  const { result } = renderHook(() => useRoomCrew(bound, busy, () => busy));
  expect(standing(result.current.crew)[AGENT]).toBe(worldObjectPlace('plan'));
});

it('a replay stands them by the same rule, at the moment that was asked for', () => {
  const rewind = vi.fn((at: number) => (at < 3 ? idle : busy));
  const { result } = renderHook(() => useRoomCrew(bound, busy, rewind));
  expect(standing(result.current.rewind(2))[AGENT]).toBe(AT_DESK);
  expect(standing(result.current.rewind(3))[AGENT]).toBe(worldObjectPlace('plan'));
  expect(rewind.mock.calls).toEqual([[2], [3]]);
});

it('an agent leaves the desk that stops being theirs, in the World and in a replay', () => {
  const { result } = renderHook(() => {
    const [design, setDesign] = useState(bound);
    return { ...useRoomCrew(design, idle, () => idle), setDesign };
  });
  act(() => result.current.setDesign(free));
  expect(standing(result.current.crew)[AGENT]).toBeUndefined();
  expect(standing(result.current.rewind(1))[AGENT]).toBeUndefined();
});
