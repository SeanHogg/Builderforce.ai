/**
 * Where the five towns and My account stand, and how their buildings are laid out on them: the ONE table of town positions. The
 * towns layer, its plates, the camera and the fixed ground (`islandGround.ts`) all read it. Design units. Pure.
 */

export const TOWN_IDS = ['idea', 'make', 'run', 'measure', 'reach', 'account'] as const;
export type TownId = (typeof TOWN_IDS)[number];

export const isTownId = (id: string): id is TownId => (TOWN_IDS as readonly string[]).includes(id);

export interface TownSite {
  /** The middle of the town. */
  readonly x: number;
  readonly z: number;
  /** How many buildings stand side by side, and how many rows of them there is ground for. */
  readonly columns: number;
  readonly rows: number;
  readonly scale: number;
}

/** From one building to the next, and the edge round all of them. */
export const TOWN_LOT = 5.4;
const TOWN_EDGE = 1;

/**
 * The design's map (mockup `SITES`, `LOOSE`): Idea Town stands on the beach beside the open meadow where sessions begin; the other
 * towns stand close round the city. Reach Town and My account are moved by less than a unit, to lie wholly on dry, free ground.
 */
export const TOWN_SITES: Readonly<Record<TownId, TownSite>> = {
  idea: { x: 14.5, z: 49.8, columns: 3, rows: 1, scale: 1 },
  make: { x: -47, z: 10, columns: 3, rows: 2, scale: 1 },
  run: { x: -41.5, z: 35, columns: 4, rows: 2, scale: 1 },
  measure: { x: 43, z: 31, columns: 4, rows: 2, scale: 1 },
  reach: { x: -35, z: 52.2, columns: 2, rows: 2, scale: 1 },
  account: { x: 42, z: 14.2, columns: 3, rows: 2, scale: 0.85 },
};

/** The towns a road joins. */
export const TOWN_ROADS: readonly (readonly [TownId, TownId])[] = [['make', 'run'], ['run', 'reach'], ['measure', 'account']];

/** A town's ground: its size round its middle. */
export function townSize({ columns, rows, scale }: TownSite): { width: number; depth: number } {
  return { width: (columns * TOWN_LOT + TOWN_EDGE) * scale, depth: (rows * TOWN_LOT + TOWN_EDGE) * scale };
}

export interface TownLot { x: number; z: number; scale: number }

/**
 * The lots of a town that holds `count` buildings, in reading order, the empty ones included. A town never grows over its
 * neighbours: with more buildings than it has lots for, every lot is divided and they all stand smaller.
 */
export function townLots(site: TownSite, count: number): TownLot[] {
  const split = Math.max(1, Math.ceil(Math.sqrt(count / (site.columns * site.rows))));
  const columns = site.columns * split, rows = site.rows * split, scale = site.scale / split, pitch = TOWN_LOT * scale;
  return Array.from({ length: columns * rows }, (_, i) => ({
    x: site.x + ((i % columns) - (columns - 1) / 2) * pitch,
    z: site.z + (Math.floor(i / columns) - (rows - 1) / 2) * pitch,
    scale,
  }));
}
