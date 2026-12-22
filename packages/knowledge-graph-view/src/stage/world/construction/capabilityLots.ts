/**
 * The empty lots the missing fundamentals stand on ("What am I missing?", the mockup's `GHOSTS`, M:2054-2059): one lot per
 * ghost, in a row along the city's front edge, one building-width of road clear of it. A ghost that targets a file
 * (`MissingGhost.target`, the mockup's `GHOSTS[].file`) stands in front of that file's building (`at`, its x); the rest
 * fill the row from the left; no two lots overlap. Derived from the site layout every frame (no position table): the lots
 * move with the city. Pure; mockup units, like the rest of the construction plan. Each lot is a `SiteBuilding`, so
 * `ghostBoxes` draws its shell and `writeGhostEdges` its dashed edges, as for any ghost.
 */

import type { SiteBuilding, SiteLayout } from './constructionModel';

/** The mockup's ghost height (`GHOSTS[].h`) and the footprint used when the city has no buildings yet. */
export const LOT_HEIGHT = 4.2;
const BARE_FOOT = 2.4;

export interface CapabilityLot extends SiteBuilding { id: string }

/** A ghost to stand: its id, and the x of the building it targets when it has one. */
export interface LotRequest { id: string; at?: number }

export function capabilityLots(layout: Pick<SiteLayout, 'buildings'>, ghosts: readonly LotRequest[]): CapabilityLot[] {
    if (!ghosts.length) return [];
    const b = layout.buildings;
    const foot = b.length ? Math.max(...b.map((x) => x.foot)) : BARE_FOOT;
    const step = foot * 2;
    const left = b.length ? Math.min(...b.map((x) => x.x - x.foot / 2)) + foot / 2 : -((ghosts.length - 1) * step) / 2;
    const front = b.length ? Math.max(...b.map((x) => x.z + x.foot / 2)) + step : 0;
    // Targeted lots first, at their building (pushed right off one already taken); the rest take the free spots from the left.
    const xs: number[] = [];
    const taken: number[] = [];
    const free = (x: number) => taken.every((t) => Math.abs(t - x) >= step - 1e-9);
    const targeted = ghosts.map((g, i) => ({ i, at: g.at })).filter((t): t is { i: number; at: number } => t.at !== undefined).sort((p, q) => p.at - q.at || p.i - q.i);
    for (const t of targeted) { let x = t.at; while (!free(x)) x += step; xs[t.i] = x; taken.push(x); }
    let next = left;
    ghosts.forEach((g, i) => {
        if (g.at !== undefined) return;
        while (!free(next)) next += step;
        xs[i] = next; taken.push(next); next += step;
    });
    return ghosts.map((g, i) => ({
        id: g.id, key: `ghost:${g.id}`, slot: -1 - i, x: xs[i]!, z: front, top: LOT_HEIGHT, foot, files: 0, district: -1,
    }));
}
