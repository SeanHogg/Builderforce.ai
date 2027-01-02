/**
 * WHERE A THING OF THE WORLD MAY BE PUT: on dry land, and on nothing else. The World asks while a person drags and the API asks before
 * it stores a step, so the two cannot disagree. What the ground holds is given by the caller; each knows it from its own side. Pure.
 */

import { areasOverlap, type SessionAreaRect } from './sessionArea.js';
import type { FixedSite } from './worldGround/groundRule.js';
import {
  overfullPart, patchedLayout, siteOfThing, sitesAsLaid, spotRect, worldThingKind,
  type Decoration, type DecorationKind, type SceneryChange, type ThingSpot, type WorldLayout, type WorldLayoutPatch, type WorldThingKind,
} from './worldLayout.js';

/** The ground a decoration covers, and whether it lies flat: what stands may stand on what lies. */
const DECOR_GROUND: Readonly<Record<DecorationKind, { w: number; d: number; flat: boolean }>> = {
  pine: { w: 2.2, d: 2.2, flat: false }, lamp: { w: 0.6, d: 0.6, flat: false },
  path: { w: 1, d: 4, flat: true }, plaza: { w: 5, d: 4, flat: true },
  grass: { w: 6, d: 5, flat: true }, sand: { w: 6, d: 5, flat: true }, water: { w: 6, d: 5, flat: true },
};

export function decorationRect({ kind, x, z, turned }: Decoration): SessionAreaRect {
  const { w, d } = DECOR_GROUND[kind];
  return turned ? spotRect({ x, z, w: d, d: w }) : spotRect({ x, z, w, d });
}

const mayShare = (a: Decoration, b: Decoration): boolean => {
  const one = DECOR_GROUND[a.kind].flat, other = DECOR_GROUND[b.kind].flat;
  return one !== other && a.kind !== 'water' && b.kind !== 'water';
};

/** What the ground holds besides the layout itself. */
export interface LayoutGround {
  /** The always-taken ground as the design has it. */
  sites: readonly FixedSite[];
  isDry(rect: SessionAreaRect): boolean;
  /** The sessions' areas. */
  sessions: readonly SessionAreaRect[];
  /** What the World draws inside its zones, by thing id: the other kiosks, the other buildings. The API cannot know it. */
  standing?: readonly { id: string; rect: SessionAreaRect }[];
  /** The ground a piece of scenery would stand on with the layout that is asked about. Absent: its place is not checked. */
  scenery?(id: string, layout: WorldLayout): SessionAreaRect | null;
}

export type LayoutRefusal =
  | { reason: 'water'; id: string }
  /** `by`: a site, a thing or a decoration by its id, or `session`. */
  | { reason: 'taken'; id: string; by: string }
  /** It does not stand any more as whoever asks believed (`changedSince`). */
  | { reason: 'changed'; id: string }
  | { reason: 'full'; part: keyof WorldLayout };

/** The refusal in the details of an answered 409; null when there is none to read. */
export function readLayoutRefusal(details: unknown): LayoutRefusal | null {
  const refusal = (details as { refusal?: unknown } | null | undefined)?.refusal;
  if (typeof refusal !== 'object' || refusal === null) return null;
  const { reason, id, by, part } = refusal as Record<string, unknown>;
  if (reason === 'full') return part === 'things' || part === 'scenery' || part === 'decor' ? { reason, part } : null;
  if (typeof id !== 'string') return null;
  if (reason === 'water' || reason === 'changed') return { reason, id };
  return reason === 'taken' && typeof by === 'string' ? { reason, id, by } : null;
}

/** The zones of the design a kind of thing may be moved about in: they are kept for things of that kind. */
const OWN_ZONES: Readonly<Record<WorldThingKind, RegExp | null>> = {
  town: null, hq: null, kiosk: /^(kiosks|yard)/, landmark: /^(kiosks|yard)/, district: /^city/, building: /^city/,
};

/** A building stands on its district's ground. */
const standsOn = (a: WorldThingKind | null, b: WorldThingKind | null): boolean => (a === 'building' && b === 'district') || (a === 'district' && b === 'building');

interface OnGround { readonly id: string; readonly rect: SessionAreaRect }

/** The ground with the whole patch on it, which each thing of the patch is judged on. */
interface LaidGround {
  readonly ground: LayoutGround;
  readonly next: WorldLayout;
  readonly sites: readonly FixedSite[];
  readonly decor: readonly (OnGround & { readonly piece: Decoration })[];
  readonly standing: readonly OnGround[];
}

const inTheWay = (rects: readonly OnGround[], rect: SessionAreaRect): string | undefined => rects.find((one) => areasOverlap(one.rect, rect))?.id;

function refusalOn(ground: LayoutGround, id: string, rect: SessionAreaRect, by: string | undefined): LayoutRefusal | null {
  if (!ground.isDry(rect)) return { reason: 'water', id };
  return by === undefined ? null : { reason: 'taken', id, by };
}

function thingRefusal({ ground, sites, standing, decor }: LaidGround, id: string, spot: ThingSpot | null): LayoutRefusal | null {
  const kind = worldThingKind(id), siteId = siteOfThing(id), zone = kind && OWN_ZONES[kind];
  // What is no site of its own goes back to ground that was kept for it.
  const rect = siteId ? sites.find((site) => site.id === siteId)?.rect : spot && spotRect(spot);
  if (!rect) return null;
  const others = sites.filter((site) => site.id !== id && site.id !== siteId && !zone?.test(site.id) && !standsOn(kind, worldThingKind(site.id)));
  const by = inTheWay(others, rect)
    ?? inTheWay(standing.filter((one) => one.id !== id && !standsOn(kind, worldThingKind(one.id))), rect)
    ?? (ground.sessions.some((area) => areasOverlap(area, rect)) ? 'session' : undefined)
    ?? inTheWay(decor, rect);
  return refusalOn(ground, id, rect, by);
}

function decorRefusal({ ground, sites, decor }: LaidGround, id: string, piece: Decoration | null): LayoutRefusal | null {
  if (!piece) return null;
  const rect = decorationRect(piece);
  return refusalOn(ground, id, rect, inTheWay(sites, rect) ?? inTheWay(decor.filter((one) => one.id !== id && !mayShare(one.piece, piece)), rect));
}

function sceneryRefusal({ ground, next, sites, decor }: LaidGround, id: string, change: SceneryChange | null): LayoutRefusal | null {
  const rect = change && !('off' in change) ? ground.scenery?.(id, next) : null;
  return rect ? refusalOn(ground, id, rect, inTheWay(sites, rect) ?? inTheWay(decor, rect)) : null;
}

function firstRefused<Entry>(part: Readonly<Record<string, Entry>> | undefined, judge: (id: string, entry: Entry) => LayoutRefusal | null): LayoutRefusal | null {
  for (const [id, entry] of Object.entries(part ?? {})) {
    const refused = judge(id, entry);
    if (refused) return refused;
  }
  return null;
}

/** The first thing of a patch that may not go where the patch puts it, and why; null when the whole step may be taken. */
export function layoutRefusal(layout: WorldLayout, patch: WorldLayoutPatch, ground: LayoutGround): LayoutRefusal | null {
  const next = patchedLayout(layout, patch);
  const part = overfullPart(next);
  // A layout that was full already can still be tidied up.
  if (part && Object.keys(next[part]).length > Object.keys(layout[part]).length) return { reason: 'full', part };
  const laid: LaidGround = {
    ground, next, sites: sitesAsLaid(ground.sites, next),
    decor: Object.entries(next.decor).map(([id, piece]) => ({ id, piece, rect: decorationRect(piece) })),
    standing: (ground.standing ?? []).filter(({ id }) => next.things[id] === undefined),
  };
  return firstRefused(patch.things, (id, spot) => thingRefusal(laid, id, spot))
    ?? firstRefused(patch.decor, (id, piece) => decorRefusal(laid, id, piece))
    ?? firstRefused(patch.scenery, (id, change) => sceneryRefusal(laid, id, change));
}

/** What a session's move takes along of what people put down: every decoration whose middle is in its area. */
export function decorInArea(layout: WorldLayout, { x, y, w, h }: SessionAreaRect): readonly string[] {
  return Object.entries(layout.decor).flatMap(([id, piece]) => (piece.x >= x && piece.x < x + w && piece.z >= y && piece.z < y + h ? [id] : []));
}
