// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { foldProtocol, initialWorld } from '@builderforce/agent-world';
import { defaultCanvasRoomDesign, type CanvasRoomDesign, type RoomPieceBinding } from '@builderforce/creation-canvas-contract';
import { peopleAtBindings, useWorldBindings } from './useWorldBindings';

const piece = (id: string, binding?: RoomPieceBinding) => ({ id, kind: 'desk' as const, position: [0, 0, 0] as [number, number, number], yaw: 0, scale: [1, 1, 1] as [number, number, number], ...(binding ? { binding } : {}) });
const design: CanvasRoomDesign = {
  ...defaultCanvasRoomDesign(), schemaVersion: 3,
  furniture: [piece('desk-1', { kind: 'person', id: 'ann' }), piece('desk-2', { kind: 'agent', id: 'agent-7' }), piece('room-1', { kind: 'session', id: 's1' }), piece('spare')],
};
const world = foldProtocol(initialWorld(), { type: 'agent.joined', agentId: 'agent-7', role: 'Bob', source: 'workforce' }, { seq: 1, ts: 1 });
const people = [{ id: 'person:ann', title: 'Ann' }, { id: 'person:vic', title: 'Vic' }];

it("stands agents and people at the active room's pieces that are bound to them", () => {
  const { result } = renderHook(() => useWorldBindings(design, world, people));
  expect(result.current.bindings).toHaveLength(3);
  expect(result.current.crew.agents.map((agent) => agent.focus)).toEqual(['piece:desk-2']);
  expect(result.current.people).toEqual([{ id: 'person:ann', title: 'Ann', at: 'piece:desk-1' }, { id: 'person:vic', title: 'Vic' }]);
});

it('regression: a run stands at the piece given to the workspace agent it works as', () => {
  const run = foldProtocol(initialWorld(), { type: 'agent.joined', agentId: 'chat:3', role: 'chat', source: 'chat', agentRef: 'agent-7' }, { seq: 1, ts: 1 });
  const { result } = renderHook(() => useWorldBindings(design, run, people));
  expect(result.current.crew.agents.map((agent) => agent.focus)).toEqual(['piece:desk-2']);
});

it("the people of a session stand at the room bound to it", () => {
  const { result } = renderHook(() => useWorldBindings(design, world, people, 's1'));
  expect(result.current.people?.map((person) => person.at)).toEqual(['piece:room-1', 'piece:room-1']);
});

it('regression: with no design, or one that binds nothing, the World and its people are the ones given', () => {
  const plain = renderHook(() => useWorldBindings(undefined, world, people)).result.current;
  expect(plain.crew).toBe(world);
  expect(plain.people).toBe(people);
  expect(peopleAtBindings(undefined, [])).toBeUndefined();
});
