import { describe, expect, it } from 'vitest';
import { lastUserSaid, worldPeople } from './worldPeople';

describe('the room\'s people in the world', () => {
  const seats = [
    { userId: 'u1', displayName: 'Sam', kind: 'human' as const },
    { userId: 'u2', displayName: null },
    { userId: 'agent:a1', displayName: 'Builder', kind: 'agent' as const },
  ];

  it('regression: the viewer is marked as you and carries what they last sent; agents are not people', () => {
    expect(worldPeople(seats, 'u1', 'Make it blue')).toEqual([
      { id: 'person:u1', title: 'Sam', you: true, said: 'Make it blue' },
      { id: 'person:u2', title: 'u2' },
    ]);
  });

  it('with no viewer nobody is you and nobody speaks', () => {
    expect(worldPeople(seats, null, 'Make it blue')).toEqual([{ id: 'person:u1', title: 'Sam' }, { id: 'person:u2', title: 'u2' }]);
    expect(worldPeople(undefined, 'u1')).toBeUndefined();
  });

  // The Brain conversation's messages (`BrainMessage`: role, content) — the shape CanvasSurfaceStage hands it.
  it('regression: what the viewer last sent is their latest user message', () => {
    expect(lastUserSaid([
      { role: 'user', content: 'First' },
      { role: 'assistant', content: 'Done' },
      { role: 'user', content: ' Make it blue ' },
      { role: 'assistant', content: 'On it' },
    ])).toBe('Make it blue');
    expect(lastUserSaid([{ role: 'assistant', content: 'Hi' }])).toBeUndefined();
    expect(lastUserSaid(undefined)).toBeUndefined();
  });
});
