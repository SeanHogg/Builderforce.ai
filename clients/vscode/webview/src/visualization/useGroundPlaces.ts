import { useCallback, useMemo } from 'react';
import { groundPlaceAbsence, placesOfBoth, useAnsweredPlace, type AgentWorldCopy, type BoardState, type WorldGround } from '@builderforce/knowledge-graph-view';
import type { WorldPlaceRow } from './worldPlaceRows';

/** What the places that stand without a board need to know: where they come from, how far the board is, and the reader's words. */
export interface GroundHalf {
  ground: WorldGround | null;
  state: BoardState;
  copy: Partial<AgentWorldCopy>;
}

const NONE_PRIVATE: ReadonlySet<string> = new Set();

/**
 * The editor's World while no board is drawn in it: its own pages and the session's objects as they were read, with the places every
 * World has between them. A press on one of those opens it in a session, or its panel says why it cannot (`useAnsweredPlace`).
 */
export function useGroundPlaces(pages: readonly WorldPlaceRow[], read: readonly WorldPlaceRow[], { ground, state, copy }: GroundHalf) {
  const whole = ground?.whole;
  const { press, hush, objectView } = useAnsweredPlace(ground && groundPlaceAbsence(state, ground), copy);
  const places = useMemo<readonly WorldPlaceRow[]>(() => {
    if (!whole) return read;
    const standing = placesOfBoth(pages, { places: whole.places, privateIds: NONE_PRIVATE });
    const ids = new Set(standing.map(({ id }) => id));
    return [...standing, ...read.filter(({ id }) => !ids.has(id))];
  }, [pages, read, whole]);
  /** Opens a place of the ground; false when `id` is none of them. */
  const open = useCallback((id: string): boolean => {
    const place = whole?.places.find((row) => row.id === id);
    if (!whole || !place || read.some((row) => row.id === id)) { hush(); return false; }
    press(place, () => whole.onPlace(id));
    return true;
  }, [hush, press, read, whole]);
  return { places, open, objectView };
}
