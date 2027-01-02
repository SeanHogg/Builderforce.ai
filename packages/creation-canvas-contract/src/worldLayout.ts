/**
 * WHAT PEOPLE CHANGED ON THE WORLD'S GROUND: the one layout of a workspace. It holds only what stands somewhere else than the
 * design puts it: the towns, the HQ, kiosks, landmarks, districts and buildings a person moved, the scenery they moved or took away,
 * and what they put down themselves. Everything else keeps its own place. This is the one reader of a value from outside and the one
 * way to change a layout: by a patch, so two people who move different things both keep what they did. Design units. Pure.
 */

import { groundSettled, type SessionAreaRect } from './sessionArea.js';
import type { FixedSite } from './worldGround/groundRule.js';
import { TOWN_SITES, type TownId, type TownSite } from './worldGround/townSites.js';

export const WORLD_THING_KINDS = ['town', 'hq', 'kiosk', 'landmark', 'district', 'building'] as const;
export type WorldThingKind = (typeof WORLD_THING_KINDS)[number];

/** Where a thing was put: the middle of the ground it stands on, and how much of it that is. */
export interface ThingSpot { x: number; z: number; w: number; d: number }

/** A piece of the island's own scenery: carried this far from where it grew, or taken away. */
export type SceneryChange = { dx: number; dz: number } | { off: true };

export const DECORATION_KINDS = ['pine', 'path', 'lamp', 'plaza', 'grass', 'sand', 'water'] as const;
export type DecorationKind = (typeof DECORATION_KINDS)[number];
export interface Decoration { kind: DecorationKind; x: number; z: number; /** A path laid the other way. */ turned?: true }

export interface WorldLayout {
  /** By `worldThingId`. */
  things: Readonly<Record<string, ThingSpot>>;
  /** By the piece's own id (`sceneryLayout`). */
  scenery: Readonly<Record<string, SceneryChange>>;
  decor: Readonly<Record<string, Decoration>>;
}

/** What one step changes, by the same ids; null puts a thing or a piece back where the design has it, and takes a decoration away. */
export type WorldLayoutPatch = { [Part in keyof WorldLayout]?: Readonly<Record<string, WorldLayout[Part][string] | null>> };

export const DESIGN_LAYOUT: WorldLayout = { things: {}, scenery: {}, decor: {} };

/** What `GET /api/creation-sessions/world-layout` answers. `canEdit`: the person may change the ground everybody shares. */
export interface WorldLayoutResponse { layout: WorldLayout; canEdit: boolean }

/** The most of each that one workspace keeps: what is drawn of them stays bounded. */
export const WORLD_LAYOUT_MAX: Readonly<Record<keyof WorldLayout, number>> = { things: 300, scenery: 400, decor: 200 };

/** The HQ is one; every other thing is named by its kind and its own id. */
export const HQ_THING = 'hq:main';
export const worldThingId = (kind: WorldThingKind, ref: string): string => `${kind}:${ref}`;
export function worldThingKind(id: string): WorldThingKind | null {
  const kind = id.slice(0, Math.max(0, id.indexOf(':')));
  return (WORLD_THING_KINDS as readonly string[]).includes(kind) ? (kind as WorldThingKind) : null;
}

// ---- reading ----

const REACH = 400, MOST_GROUND = 120, LONGEST_ID = 300;
const SCENERY_ID = /^[a-z]+:[a-z0-9:-]{1,60}$/;
const DECOR_ID = /^d-[a-z0-9-]{1,60}$/;

const within = (value: unknown, least: number, most: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most;
const fieldsOf = (value: unknown): Record<string, unknown> | null =>
  (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

function readSpot(value: unknown): ThingSpot | null {
  const { x, z, w, d } = fieldsOf(value) ?? {};
  if (!within(x, -REACH, REACH) || !within(z, -REACH, REACH) || !within(w, 0.1, MOST_GROUND) || !within(d, 0.1, MOST_GROUND)) return null;
  return { x: groundSettled(x), z: groundSettled(z), w: groundSettled(w), d: groundSettled(d) };
}

function readChange(value: unknown): SceneryChange | null {
  const { off, dx, dz } = fieldsOf(value) ?? {};
  if (off === true) return { off: true };
  return within(dx, -REACH, REACH) && within(dz, -REACH, REACH) ? { dx: groundSettled(dx), dz: groundSettled(dz) } : null;
}

function readDecoration(value: unknown): Decoration | null {
  const { kind, x, z, turned } = fieldsOf(value) ?? {};
  if (!DECORATION_KINDS.includes(kind as DecorationKind) || !within(x, -REACH, REACH) || !within(z, -REACH, REACH)) return null;
  return { kind: kind as DecorationKind, x: groundSettled(x), z: groundSettled(z), ...(turned === true && { turned: true as const }) };
}

type Parts = { [Part in keyof WorldLayout]: { named: (id: string) => boolean; read: (value: unknown) => WorldLayout[Part][string] | null } };
const PARTS: Parts = {
  things: { named: (id) => id.length <= LONGEST_ID && worldThingKind(id) !== null, read: readSpot },
  scenery: { named: (id) => SCENERY_ID.test(id), read: readChange },
  decor: { named: (id) => DECOR_ID.test(id), read: readDecoration },
};
const PART_NAMES = Object.keys(PARTS) as (keyof WorldLayout)[];

/** A stored layout. What cannot be read of it is left out, so one bad entry never costs a workspace the rest. */
export function readWorldLayout(value: unknown): WorldLayout {
  const stored = fieldsOf(value) ?? {};
  const read = <Part extends keyof WorldLayout>(part: Part): WorldLayout[Part] => Object.fromEntries(
    Object.entries(fieldsOf(stored[part]) ?? {}).flatMap(([id, entry]) => {
      const own = PARTS[part].named(id) ? PARTS[part].read(entry) : null;
      return own ? [[id, own]] : [];
    }).slice(0, WORLD_LAYOUT_MAX[part]),
  ) as unknown as WorldLayout[Part];
  return { things: read('things'), scenery: read('scenery'), decor: read('decor') };
}

/** A sent patch; null when any of it is not one. A patch is a person's one step, so it is taken whole or not at all. */
export function readWorldLayoutPatch(value: unknown): WorldLayoutPatch | null {
  const sent = fieldsOf(value);
  if (!sent) return null;
  const patch: Record<string, Record<string, unknown>> = {};
  for (const part of PART_NAMES) {
    if (sent[part] === undefined) continue;
    const entries = fieldsOf(sent[part]);
    if (!entries) return null;
    const own: Record<string, unknown> = {};
    for (const [id, entry] of Object.entries(entries)) {
      const read = entry === null ? null : PARTS[part].read(entry);
      if (!PARTS[part].named(id) || (entry !== null && read === null)) return null;
      own[id] = read;
    }
    if (Object.keys(own).length > WORLD_LAYOUT_MAX[part]) return null;
    patch[part] = own;
  }
  return patch as WorldLayoutPatch;
}

/** A step as it is sent: the patch, and with `expected` how the things it names stood for whoever asks. They may have been changed since. */
export type WorldLayoutChange = WorldLayoutPatch & { readonly expected?: WorldLayoutPatch };

/** A sent step; null when any of it is not one. `expected` is null for who says nothing of it: the step is then put on whatever stands. */
export function readWorldLayoutChange(value: unknown): { patch: WorldLayoutPatch; expected: WorldLayoutPatch | null } | null {
  const patch = readWorldLayoutPatch(value), sent = fieldsOf(value)?.expected;
  const expected = sent === undefined ? null : readWorldLayoutPatch(sent);
  return patch && (expected || sent === undefined) ? { patch, expected } : null;
}

/** The first thing that does not stand in the layout as `expected` has it (null there: as it was designed); null when all of them do. */
export function changedSince(layout: WorldLayout, expected: WorldLayoutPatch): string | null {
  const settled = (part: keyof WorldLayout, entry: unknown): string => JSON.stringify(entry ? PARTS[part].read(entry) : null);
  for (const part of PART_NAMES) {
    const found = Object.entries(expected[part] ?? {}).find(([id, entry]) => settled(part, layout[part][id]) !== settled(part, entry));
    if (found) return found[0];
  }
  return null;
}

// ---- changing ----

export const isEmptyPatch = (patch: WorldLayoutPatch): boolean => PART_NAMES.every((part) => Object.keys(patch[part] ?? {}).length === 0);

/** The layout with a patch put on it. The one it was is left as it is. */
export function patchedLayout(layout: WorldLayout, patch: WorldLayoutPatch): WorldLayout {
  const next: Record<string, unknown> = { ...layout };
  for (const part of PART_NAMES) {
    const changes = patch[part];
    if (!changes) continue;
    const own: Record<string, unknown> = { ...layout[part] };
    for (const [id, entry] of Object.entries(changes)) { if (entry === null) delete own[id]; else own[id] = entry; }
    next[part] = own;
  }
  return next as unknown as WorldLayout;
}

/** The patch that takes `patch` back, for a layout that does not have it yet: what each thing it names is now. */
export function inversePatch(layout: WorldLayout, patch: WorldLayoutPatch): WorldLayoutPatch {
  const back: Record<string, unknown> = {};
  for (const part of PART_NAMES) {
    if (patch[part]) back[part] = Object.fromEntries(Object.keys(patch[part]).map((id) => [id, layout[part][id] ?? null]));
  }
  return back as WorldLayoutPatch;
}

/** The part a layout has too much of; null while all of it can be kept. */
export const overfullPart = (layout: WorldLayout): keyof WorldLayout | null =>
  PART_NAMES.find((part) => Object.keys(layout[part]).length > WORLD_LAYOUT_MAX[part]) ?? null;

// ---- what it does to the ground ----

/** The ground a spot covers, as a rectangle from its north-west corner. */
export const spotRect = ({ x, z, w, d }: ThingSpot): SessionAreaRect => ({ x: x - w / 2, y: z - d / 2, w, h: d });

/** The fixed site a thing is, by that site's id; null for one that only takes ground once it was moved. */
export function siteOfThing(id: string): string | null {
  return id === HQ_THING ? 'hq' : worldThingKind(id) === 'town' ? id.slice('town:'.length) : null;
}

/** A town as people laid it: the design's own, or where they put it. */
export function townSiteOn({ things }: Pick<WorldLayout, 'things'>, town: TownId): TownSite {
  const spot = things[worldThingId('town', town)], site = TOWN_SITES[town];
  return spot ? { ...site, x: spot.x, z: spot.z } : site;
}

/** What a moved thing is, for code and diagnostics (a person reads the host's own names), and what its ground counts as. */
const THING_SITES: Readonly<Record<WorldThingKind, Pick<FixedSite, 'name' | 'site'>>> = {
  town: { name: 'Town', site: 'town' }, hq: { name: 'HQ', site: 'hq' }, kiosk: { name: 'Kiosk', site: 'kiosks' },
  landmark: { name: 'Landmark', site: 'yard' }, district: { name: 'District', site: 'city' }, building: { name: 'Building', site: 'city' },
};

/** A town or the HQ on its new ground. The HQ takes its square plaza along; the strip behind it, where the board lies, stays taken. */
function siteAt(site: FixedSite, spot: ThingSpot): FixedSite[] {
  const { rect } = site;
  if (site.id !== 'hq') return [{ ...site, rect: { ...rect, x: spot.x - rect.w / 2, y: spot.z - rect.h / 2 } }];
  const behind = rect.h - rect.w;
  return [
    { ...site, rect: { x: spot.x - rect.w / 2, y: spot.z - rect.w / 2, w: rect.w, h: rect.w } },
    ...(behind > 0 ? [{ id: 'hq-behind', name: site.name, site: site.site, rect: { ...rect, h: behind } }] : []),
  ];
}

/**
 * The always-taken ground as people laid it: a moved town or HQ takes its new ground and gives its old ground free, and any other
 * moved thing takes ground of its own. The place a kiosk or a building came from stays kept for it, so putting it back always works.
 */
export function sitesAsLaid(sites: readonly FixedSite[], { things }: Pick<WorldLayout, 'things'>): readonly FixedSite[] {
  const moved = Object.entries(things);
  if (!moved.length) return sites;
  const bySite = new Map(moved.flatMap(([id, spot]) => { const site = siteOfThing(id); return site ? [[site, spot] as const] : []; }));
  return [
    ...sites.flatMap((site) => { const spot = bySite.get(site.id); return spot ? siteAt(site, spot) : [site]; }),
    ...moved.filter(([id]) => siteOfThing(id) === null).map(([id, spot]): FixedSite => ({ id, ...THING_SITES[worldThingKind(id)!], rect: spotRect(spot) })),
  ];
}
