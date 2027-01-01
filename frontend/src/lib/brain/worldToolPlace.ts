/**
 * Where on the board's World a canvas tool call works (mockup M:1325-1329: a shell call at the TERMINAL, a call on a place at
 * that place, M:1174 `place: 'card:…'`):
 * - a shell command at the Terminal kiosk;
 * - any other build tool at the kiosk of the build it is about (the tools' own selection rule, `pickCanvasBuild`);
 * - any other tool at the board object its arguments name (`objectId`, a diagram's `sourceObjectId`, a link's
 *   `sourceId`): that object's card or landmark, under the ONE id `BoardAgentWorld` gives it (`objectPlaceId`).
 * The agent then walks to that place's door (`agent.tool`'s `place`). A call naming no place clears the agent's place
 * (the reducer clears its focus), as the mockup's does. Pure.
 */

import { RUN_COMMAND_TOOL } from '@builderforce/agent-tools';
import type { CallPlace } from '@builderforce/agent-world';
import { CANVAS_SHELL_TOOLS } from '@builderforce/creation-canvas-contract';
import { toolObjectIds } from '@seanhogg/builderforce-brain-embedded';
import { CANVAS_BUILD_TOOLS } from '@/lib/canvasBuildToolNames';
import { pickCanvasBuild } from '@/lib/canvasBuildPick';
import { TERMINAL_PLACE_ID, objectPlaceId } from '@/lib/canvas/worldPlaceIds';

/** What the board's World stands: the app kiosks and board objects (by node id) and whether its Terminal kiosk is there. */
export interface WorldToolPlaces {
  readonly appNodeIds: readonly string[];
  /** Every board object that stands as a place (its card, or its landmark). Absent ⇒ only builds and the Terminal. */
  readonly objectIds?: readonly string[];
  readonly terminal: boolean;
}

const ID_SEPARATOR = '\u0000';

/** A list of ids as one stable string, so a host memoises its {@link WorldToolPlaces} on the ids alone. */
export function idsKey(ids: readonly string[]): string {
  return ids.join(ID_SEPARATOR);
}

/** The ids {@link idsKey} joined (empty key ⇒ no ids). */
export function idsOfKey(key: string): string[] {
  return key ? key.split(ID_SEPARATOR) : [];
}

const SHELL_TOOLS: ReadonlySet<string> = new Set(Object.values(CANVAS_SHELL_TOOLS));
/** Provisions a build that is not on the board yet: no kiosk to walk to. */
const CREATE_BUILD = 'canvas_create_build';

const argsOf = (args: unknown): Record<string, unknown> =>
  args && typeof args === 'object' && !Array.isArray(args) ? args as Record<string, unknown> : {};

/** The board object a canvas tool's arguments name (the ONE reading of them, `toolObjectIds`), if it is one the board stands. */
function namedObject(args: unknown, objectIds: readonly string[]): string | undefined {
  return toolObjectIds(args).find((id) => objectIds.includes(id));
}

/** The World place a tool call works at, or undefined for a call that names no place on this board. */
export function worldToolPlace(tool: string, args: unknown, places: WorldToolPlaces): string | undefined {
  // The editor's own shell works at the same Terminal; with none on this board it names no place.
  if (tool === RUN_COMMAND_TOOL) return places.terminal ? TERMINAL_PLACE_ID : undefined;
  const given = argsOf(args);
  if (CANVAS_BUILD_TOOLS.has(tool)) {
    if (tool === CREATE_BUILD) return undefined;
    if (SHELL_TOOLS.has(tool) && places.terminal) return TERMINAL_PLACE_ID;
    const pick = pickCanvasBuild(places.appNodeIds.map((objectId) => ({ objectId })), given.objectId);
    return 'build' in pick ? objectPlaceId(pick.build.objectId) : undefined;
  }
  const object = namedObject(args, places.objectIds ?? []);
  return object ? objectPlaceId(object) : undefined;
}

/** {@link worldToolPlace} for a call known by its tool and the objects it names (`placeCalls`): a host's run whose arguments stay with it. */
export const callPlaceOn = (places: WorldToolPlaces): CallPlace => (tool, objects) => {
  for (const objectId of objects) {
    const place = worldToolPlace(tool, { objectId }, places);
    if (place) return place;
  }
  return objects.length ? undefined : worldToolPlace(tool, undefined, places);
};
