/**
 * Where on the board's World a canvas tool call works (mockup M:1325-1329: a shell call at the TERMINAL, a call on a place at
 * that place, M:1174 `place: 'card:…'`):
 * - a shell command at the Terminal kiosk;
 * - any other build tool at the kiosk of the build it is about (the tools' own selection rule, `pickCanvasBuild`);
 * - any other canvas tool at the board object its arguments name (`objectId`, a diagram's `sourceObjectId`, a link's
 *   `sourceId`): that object's card or landmark, under the ONE id `BoardAgentWorld` gives it (`objectPlaceId`).
 * The agent then walks to that place's door (`agent.tool`'s `place`). A call naming no place clears the agent's place
 * (the reducer clears its focus), as the mockup's does. Pure.
 */

import { CANVAS_SHELL_TOOLS } from '@builderforce/creation-canvas-contract';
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
/** The canvas tools' arguments that name the ONE board object a call works on, in the order they are read. */
const OBJECT_ID_ARGS = ['objectId', 'sourceObjectId', 'sourceId'] as const;

const argsOf = (args: unknown): Record<string, unknown> =>
  args && typeof args === 'object' && !Array.isArray(args) ? args as Record<string, unknown> : {};

/** The board object a canvas tool's arguments name, if it is one the board stands. */
function namedObject(args: Record<string, unknown>, objectIds: readonly string[]): string | undefined {
  for (const name of OBJECT_ID_ARGS) {
    const id = args[name];
    if (typeof id === 'string' && objectIds.includes(id.trim())) return id.trim();
  }
  return undefined;
}

/** The World place a tool call works at, or undefined for a call that names no place on this board. */
export function worldToolPlace(tool: string, args: unknown, places: WorldToolPlaces): string | undefined {
  const given = argsOf(args);
  if (CANVAS_BUILD_TOOLS.has(tool)) {
    if (tool === CREATE_BUILD) return undefined;
    if (SHELL_TOOLS.has(tool) && places.terminal) return TERMINAL_PLACE_ID;
    const pick = pickCanvasBuild(places.appNodeIds.map((objectId) => ({ objectId })), given.objectId);
    return 'build' in pick ? objectPlaceId(pick.build.objectId) : undefined;
  }
  if (!tool.startsWith('canvas_')) return undefined;
  const object = namedObject(given, places.objectIds ?? []);
  return object ? objectPlaceId(object) : undefined;
}
