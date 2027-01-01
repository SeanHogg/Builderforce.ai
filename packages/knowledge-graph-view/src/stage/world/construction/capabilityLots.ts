/**
 * The empty lots the missing fundamentals stand on ("What am I missing?", the mockup's `GHOSTS`, M:2054-2059): one lot per
 * ghost, in the row kept for them along the city's front edge (`LOT_ROW`), a building-width of road between two. A ghost that
 * targets a file (`MissingGhost.target`, the mockup's `GHOSTS[].file`) stands in front of that file's building (`at`, its x), or
 * as near to it as the row goes; the rest fill the row from the left; no two lots overlap. Pure; mockup units, like the rest of the
 * construction plan. Each lot is a `SiteBuilding`, so `ghostBoxes` draws its shell and `writeGhostEdges` its dashed edges, as for
 * any ghost.
 */

import { LOT_FOOT, LOT_ROW } from './constructionGround';
import type { SiteBuilding, SiteLayout } from './constructionModel';

/** The mockup's ghost height (`GHOSTS[].h`) and the footprint used when the city has no buildings yet. */
export const LOT_HEIGHT = 4.2;
const BARE_FOOT = 2.4;
/** More lots than the row has room for all stand smaller: each try is this much smaller than the last. */
const SMALLER = 0.9;
const ROUNDING = 1e-9;
const STRETCHES = [LOT_ROW.west, LOT_ROW.east];

export interface CapabilityLot extends SiteBuilding { id: string }

/** A ghost to stand: its id, and the x of the building it targets when it has one. */
export interface LotRequest { id: string; at?: number }

/** The free middle of a lot nearest to where it is wanted; undefined when the row is full. */
function nearestFree(want: number, foot: number, taken: readonly number[]): number | undefined {
    const step = foot * 2;
    const ends = STRETCHES.map(({ x, w }) => [x + foot / 2, x + w - foot / 2] as const);
    const isFree = (x: number) => ends.some(([from, to]) => x >= from - ROUNDING && x <= to + ROUNDING) && taken.every((t) => Math.abs(t - x) >= step - ROUNDING);
    // The nearest free one is the wanted one, or lies against the end of a stretch or against a lot that is taken.
    return [want, ...ends.flat(), ...taken.flatMap((t) => [t - step, t + step])].filter(isFree)
        .reduce<number | undefined>((best, x) => (best === undefined || Math.abs(x - want) < Math.abs(best - want) ? x : best), undefined);
}

/** The middle of each ghost's lot, the targeted ones placed first; null when they do not all fit at this size. */
function standsAt(ghosts: readonly LotRequest[], foot: number): number[] | null {
    const xs: number[] = [], taken: number[] = [];
    const wanted = ghosts.map(({ at }, i) => ({ i, at: at ?? LOT_ROW.west.x, targeted: at !== undefined }))
        .sort((p, q) => Number(q.targeted) - Number(p.targeted) || p.at - q.at || p.i - q.i);
    for (const { i, at } of wanted) {
        const x = nearestFree(at, foot, taken);
        if (x === undefined) return null;
        xs[i] = x;
        taken.push(x);
    }
    return xs;
}

export function capabilityLots(layout: Pick<SiteLayout, 'buildings'>, ghosts: readonly LotRequest[]): CapabilityLot[] {
    if (!ghosts.length) return [];
    const b = layout.buildings;
    const usual = b.length ? Math.min(LOT_FOOT, Math.max(...b.map((x) => x.foot))) : BARE_FOOT;
    const z = LOT_ROW.west.y + LOT_ROW.west.h / 2;
    for (let size = 1; ; size *= SMALLER) {
        const foot = usual * size, xs = standsAt(ghosts, foot);
        if (xs) return ghosts.map((g, i) => ({ id: g.id, key: `ghost:${g.id}`, slot: -1 - i, x: xs[i]!, z, top: LOT_HEIGHT * size, foot, files: 0, district: -1 }));
    }
}
