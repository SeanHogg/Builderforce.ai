/**
 * The ONE spelling of a board's World place ids: what `BoardAgentWorld` names its destinations, what the presentation opens
 * and where an agent's tool call stands it (`worldToolPlace`). Pure.
 */

const OBJECT_PLACE = 'object:';

/** The World place a board object stands as: ONE spelling for every object and app. */
export function objectPlaceId(nodeId: string): string {
  return `${OBJECT_PLACE}${nodeId}`;
}

/** The Terminal kiosk: the session app's terminal. */
export const TERMINAL_PLACE_ID = 'canvas:terminal';

/** The board object a World place stands for; null for a place that is not one. */
export function nodeIdOfPlace(placeId: string): string | null {
  return placeId.startsWith(OBJECT_PLACE) ? placeId.slice(OBJECT_PLACE.length) : null;
}
