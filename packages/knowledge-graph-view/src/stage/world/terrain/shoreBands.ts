/**
 * The colours of the ground as bands that follow the coast: from deep water over the foam and the beach into the meadow and the
 * woodland, each edge with the design's own waves. The coast is the contract's (`coastline.ts`); a band's edge is a line that lies so
 * far inland of it. The lines are found along rays that leave the middle of the island at right angles to its sides, so the south
 * shore keeps its fine waves. Design units. Pure.
 */

import type { WorldTone } from '../../../scene/themeTokens';
import { shoreDistance } from './coastline';

/** From the open sea inland. Between two of them lies one line of {@link edgesOf}. */
export const GROUND_TONES = [
    'seaDeep', 'sea', 'seaBright', 'shallows', 'surf', 'foam', 'sandWet', 'sand', 'sandDry', 'dune', 'meadowEdge', 'meadow', 'meadowMid', 'meadowDeep', 'woodland',
] as const satisfies readonly WorldTone[];

// ---- the rays ----

interface ShoreRay {
    /** Where it starts, and the unit direction it goes out in. */
    readonly x: number;
    readonly z: number;
    readonly dx: number;
    readonly dz: number;
    /** How far along the shore it is: x on the south shore, and on from there both ways round. The waves run by it. */
    readonly along: number;
    /** 1 on the south shore, 0 on the other three sides, between them round a corner. */
    readonly south: number;
}

/** The rays start on this rectangle, well inside the coast. */
const SPINE = { west: -80, east: 80, north: -126, south: 14 } as const;
/** From one ray to the next: fine on the south shore, which a person sees from near. */
const STEP = { south: 1, other: 4 } as const;
/** The rays that turn round one corner, and the length of shore they stand for. */
const FAN = { rays: 32, shore: 60 } as const;

function shoreRays(): ShoreRay[] {
    const { west, east, north, south } = SPINE, rays: ShoreRay[] = [], quarter = Math.PI / 2;
    const side = (length: number, step: number, at: (run: number) => ShoreRay) => {
        const count = Math.round(length / step);
        for (let i = 0; i <= count; i += 1) rays.push(at((i / count) * length));
    };
    /** Round a corner, from the direction `turns` quarter turns past east to the next; the two sides have its first and last ray. */
    const corner = (x: number, z: number, turns: number, along: number, southAt: (share: number) => number) => {
        for (let i = 1; i < FAN.rays; i += 1) {
            const share = i / FAN.rays, angle = (turns + share) * quarter;
            rays.push({ x, z, dx: Math.cos(angle), dz: Math.sin(angle), along: along - share * FAN.shore, south: southAt(share) });
        }
    };
    const depth = south - north, width = east - west, eastEnd = east + FAN.shore, westEnd = west - FAN.shore;
    side(depth, STEP.other, (run) => ({ x: east, z: north + run, dx: 1, dz: 0, along: eastEnd + depth - run, south: 0 }));
    corner(east, south, 0, eastEnd, (share) => share);
    side(width, STEP.south, (run) => ({ x: east - run, z: south, dx: 0, dz: 1, along: east - run, south: 1 }));
    corner(west, south, 1, west, (share) => 1 - share);
    side(depth, STEP.other, (run) => ({ x: west, z: south - run, dx: -1, dz: 0, along: westEnd - run, south: 0 }));
    corner(west, north, 2, westEnd - depth, () => 0);
    side(width, STEP.other, (run) => ({ x: west + run, z: north, dx: 0, dz: -1, along: westEnd - depth - FAN.shore - run, south: 0 }));
    corner(east, north, 3, westEnd - depth - FAN.shore - width, () => 0);
    return rays;
}

/** All the way round the island: east, south, west, north. */
const RAYS: readonly ShoreRay[] = shoreRays();
export const RAY_COUNT = RAYS.length;

// ---- the edges ----

/** The water's edges and the sand's, as they lie out from the shore; the first four sway. */
const SHORE_EDGES = [12, 7, 3.8, 1.55, 0.52, 0, -0.68, -2.2] as const;
const SWAYING = 4;
/** The meadow's edges, inland from where the beach ends; the last three roll, each in its own phase. */
const MEADOW_EDGES = [{ inland: -0.8 }, { inland: -0.3 }, { inland: 0 }, { inland: 2, phase: 3 }, { inland: 6, phase: 4 }, { inland: 14, phase: 5 }] as const;
const ROLL = 2;
/** How wide the beach is on the sides nobody looks at, and the least it ever is. */
const BEACH = { plain: 5, least: 3.2 } as const;
/** Near where the two ends of the shore meet, behind the island, the waves die down so that the ends fit. */
const CALM = 20;
const ENDS = [RAYS.at(-1)!.along, RAYS[0]!.along] as const;

/** Where the south beach turns into meadow. */
export const meadowLine = (x: number): number => 46 + 1.2 * Math.cos(x * 0.43) + 1.8 * Math.sin(x * 0.17);

/** Where the south shore itself is. */
export const southShore = (x: number): number => meadowLine(x) + shoreDistance(x, meadowLine(x));

/** How far inland each edge lies on a ray, from the sea inland (negative: out at sea). */
function edgesOf({ x, along, south }: ShoreRay): number[] {
    const calm = Math.min(1, Math.min(along - ENDS[0], ENDS[1] - along) / CALM);
    const beach = BEACH.plain + (Math.max(BEACH.least, shoreDistance(x, meadowLine(x))) - BEACH.plain) * south;
    return [
        ...SHORE_EDGES.map((out, i) => -out - (i < SWAYING ? Math.sin(along * 0.53 + i) * 0.4 * calm : 0)),
        ...MEADOW_EDGES.map((edge) => beach + edge.inland - ('phase' in edge ? Math.cos(along * 0.24 + edge.phase) * ROLL * calm : 0)),
    ];
}

/** Beyond every coast, from where the rays start. */
const FAR_OUT = 90;
const HALVINGS = 20;

/** How far out on a ray the land is `inland` from the shore. */
function reachOn({ x, z, dx, dz }: ShoreRay, inland: number): number {
    let near = 0, far = FAR_OUT;
    for (let i = 0; i < HALVINGS; i += 1) {
        const middle = (near + far) / 2;
        if (shoreDistance(x + dx * middle, z + dz * middle) > inland) near = middle; else far = middle;
    }
    return near;
}

/** One point on every ray, as x, z. */
function ringAt(reach: (ray: ShoreRay, index: number) => number): Float32Array {
    const ring = new Float32Array(RAY_COUNT * 2);
    RAYS.forEach((ray, i) => {
        const far = reach(ray, i);
        ring[i * 2] = ray.x + ray.dx * far;
        ring[i * 2 + 1] = ray.z + ray.dz * far;
    });
    return ring;
}

/** The closed line that lies `inland` from the shore. */
export const shoreLine = (inland: number): Float32Array => ringAt((ray) => reachOn(ray, inland));

/** The sea goes out to here, far behind the fog. */
const HORIZON = 420;

/** The lines round the bands: the horizon, every edge from the sea inland, and the rectangle the rays start on. One more than there are tones. */
export function bandLines(): readonly Float32Array[] {
    const edges = RAYS.map(edgesOf);
    return [ringAt(() => HORIZON), ...GROUND_TONES.slice(1).map((_, band) => ringAt((ray, i) => reachOn(ray, edges[i]![band]!))), ringAt(() => 0)];
}

/** The middle of the rectangle the rays start on. */
export const GROUND_MIDDLE = [(SPINE.west + SPINE.east) / 2, (SPINE.north + SPINE.south) / 2] as const;
