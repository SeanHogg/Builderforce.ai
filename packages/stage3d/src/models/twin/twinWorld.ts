/**
 * THE ARRANGEMENT A WORLD FILE CARRIES: where every thing of the World stood when it was written, by stable id, next to what people had
 * changed on the ground. Both are the workspace's own layout (`WorldLayout`) and are read by its own reader, so a file can say nothing a
 * stored layout could not say. In world units; nothing here is drawn, and nothing here makes a session or an object.
 */

import { readSessionArea, readWorldLayout, WORLD_LAYOUT_MAX, type SessionArea, type ThingSpot, type WorldLayout } from '@builderforce/creation-canvas-contract';
import { isObject } from '../mesh/gltfDocument';
import type { ModelWarning } from '../modelLimits';

/** Raised when an older reader would misread the arrangement. The office in the file then still opens. */
export const TWIN_WORLD_VERSION = 1;

/**
 * The most of each that is read from one file, and the longest id and name. `around`: the pieces that stand around the office, and their
 * models: one for each object that is a 3D file, and the shapes of all the rest.
 */
export const TWIN_WORLD_MAX = { stands: 2_000, objects: 2_000, sessions: 500, around: 2_500, id: 300, name: 200 } as const;

export interface TwinWorldSession {
  id: string;
  area: SessionArea;
}

export interface TwinWorld {
  version: number;
  /** What people changed: things moved, scenery moved or taken away, decorations put down. */
  layout: WorldLayout;
  /** Where each town, kiosk, landmark and building stands, moved or not, by its thing id. */
  stands: Readonly<Record<string, ThingSpot>>;
  sessions: readonly TwinWorldSession[];
  /** Where each object of the session that was open stands, by its row id. */
  objects: Readonly<Record<string, ThingSpot>>;
  /** What a person reads for an id the World no longer has. Only names that may be shared are in it. */
  names: Readonly<Record<string, string>>;
  /** Parts of the code city were moved, and whoever wrote the file left their places out. */
  cityLeftOut?: true;
}

const entriesOf = (value: unknown): [string, unknown][] => (isObject(value) ? Object.entries(value) : []);

/** Spots by any id, each read as the layout reads a thing's. `named` is the thing id an entry is read under. */
function readSpots(value: unknown, most: number, named: (id: string, index: number) => string): Record<string, ThingSpot> {
  const entries = entriesOf(value).slice(0, most), read: [string, ThingSpot][] = [], atOnce = WORLD_LAYOUT_MAX.things;
  for (let from = 0; from < entries.length; from += atOnce) {
    const some = entries.slice(from, from + atOnce).map(([id, spot], index) => ({ id, under: named(id, index), spot }));
    const { things } = readWorldLayout({ things: Object.fromEntries(some.map(({ under, spot }) => [under, spot])) });
    for (const { id, under } of some) {
      const spot = Object.hasOwn(things, under) ? things[under] : undefined;
      if (spot && id.length <= TWIN_WORLD_MAX.id) read.push([id, spot]);
    }
  }
  return Object.fromEntries(read);
}

function readSessions(value: unknown): TwinWorldSession[] {
  const known = new Map<string, TwinWorldSession>();
  for (const entry of (Array.isArray(value) ? value as unknown[] : []).slice(0, TWIN_WORLD_MAX.sessions)) {
    if (!isObject(entry) || typeof entry.id !== 'string' || !entry.id || entry.id.length > TWIN_WORLD_MAX.id) continue;
    const area = readSessionArea(entry.area);
    if (area && !known.has(entry.id)) known.set(entry.id, { id: entry.id, area });
  }
  return [...known.values()];
}

/** The names of what the arrangement holds, and no others. */
function readNames(value: unknown, held: ReadonlySet<string>): Record<string, string> {
  return Object.fromEntries(entriesOf(value).flatMap(([id, name]) =>
    (held.has(id) && typeof name === 'string' && name ? [[id, name.slice(0, TWIN_WORLD_MAX.name)]] : [])));
}

const sizeOf = (value: unknown): number => (Array.isArray(value) ? value.length : entriesOf(value).length);

/**
 * The arrangement in our own block of a file. What cannot be read of it is left out and warned of; one a newer version wrote is not
 * read at all. `world` is absent when the file holds none.
 */
export function readTwinWorld(raw: unknown): { world?: TwinWorld; warning?: ModelWarning } {
  if (raw === undefined) return {};
  if (!isObject(raw) || typeof raw.version !== 'number') return { warning: 'damaged-world' };
  if (raw.version > TWIN_WORLD_VERSION) return { warning: 'newer-world' };
  const layout = readWorldLayout(raw.layout);
  const stands = readSpots(raw.stands, TWIN_WORLD_MAX.stands, (id) => id);
  // An object's id names no thing of the ground, so its spot is read under the name of one.
  const objects = readSpots(raw.objects, TWIN_WORLD_MAX.objects, (_, index) => `kiosk:${index}`);
  const sessions = readSessions(raw.sessions);
  const names = readNames(raw.names, new Set([...Object.keys(stands), ...Object.keys(objects), ...sessions.map(({ id }) => id)]));
  const stored = isObject(raw.layout) ? raw.layout : {};
  const whole = isObject(raw.layout) && isObject(raw.stands) && isObject(raw.objects) && Array.isArray(raw.sessions)
    && (['things', 'scenery', 'decor'] as const).every((part) => sizeOf(stored[part]) === sizeOf(layout[part]))
    && sizeOf(raw.stands) === sizeOf(stands) && sizeOf(raw.objects) === sizeOf(objects) && sizeOf(raw.sessions) === sessions.length;
  const world: TwinWorld = { version: TWIN_WORLD_VERSION, layout, stands, sessions, objects, names, ...(raw.cityLeftOut === true ? { cityLeftOut: true } : {}) };
  return { world, ...(whole ? {} : { warning: 'damaged-world' as const }) };
}
