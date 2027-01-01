import { useMemo } from 'react';
import { boundPlace, roomBindings, standAtBindings, worldSessionPlace, type WorldBinding, type WorldState } from '@builderforce/agent-world';
import type { AgentWorldRow, WorldRoom } from '@builderforce/knowledge-graph-view';

/** The people of the board's session, each at the room bound to it, else at their own desk. The same list when no one has one. */
export function peopleAtBindings(people: readonly AgentWorldRow[] | undefined, bindings: readonly WorldBinding[], sessionId?: string): readonly AgentWorldRow[] | undefined {
  if (!bindings.length) return people;
  return people?.map((person) => {
    const at = boundPlace({ agentId: person.id, ...(sessionId ? { place: worldSessionPlace(sessionId) } : {}) }, bindings);
    return at ? { ...person, at } : person;
  });
}

/** Who the active room design's pieces belong to, and the World's agents and people standing at them while they have nowhere else to be. */
export function useWorldBindings(design: WorldRoom['design'] | undefined, world: WorldState, people: readonly AgentWorldRow[] | undefined, sessionId?: string) {
  const bindings = useMemo(() => roomBindings(design), [design]);
  const crew = useMemo(() => standAtBindings(world, bindings), [world, bindings]);
  const present = useMemo(() => peopleAtBindings(people, bindings, sessionId), [people, bindings, sessionId]);
  return { bindings, crew, people: present };
}
