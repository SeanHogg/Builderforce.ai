/**
 * The ONE spelling of a board's World place ids: what `BoardAgentWorld` names its destinations, what the presentation opens
 * and where an agent's tool call stands it (`worldToolPlace`). Pure.
 */

/** The World place a board object stands as: ONE spelling for every object and app. */
export function objectPlaceId(nodeId: string): string {
  return `object:${nodeId}`;
}

/** The Terminal kiosk: the session app's terminal. */
export const TERMINAL_PLACE_ID = 'canvas:terminal';
