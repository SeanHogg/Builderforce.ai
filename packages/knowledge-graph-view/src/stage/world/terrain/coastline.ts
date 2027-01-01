/**
 * The island's coast, as one function of a ground point: how far inland it is. The ground's mesh, the dashed shoreline, the
 * scenery and the rule for dry land all read it, so the land that is drawn is the land that counts. The south shore is the
 * design's curve; the other three sides lie far out. Design units. Pure.
 */

/** Where each side of the island ends, from the HQ. */
const WEST = -112, EAST = 112, NORTH = -158, SOUTH = 61;
/** How far a curved corner reaches along the two sides it joins. */
const CORNER = 30;
/** The south shore turns away from here on, east of the beach. */
const BEACH_END = 9;

/** The lesser of two distances, rounded where they are nearly equal: two straight shores meet in a curve. */
function roundedMin(a: number, b: number): number {
    const near = Math.max(CORNER - Math.abs(a - b), 0);
    return Math.min(a, b) - (near * near) / (4 * CORNER);
}

/** Distance from the shore, positive inland. Measured across each side, so near a corner it is a little short. */
export function shoreDistance(x: number, z: number): number {
    const south = SOUTH + 1.8 * Math.sin(x * 0.22) + 0.9 * Math.cos(x * 0.39) - Math.max(0, x - BEACH_END) * 0.31 - z;
    const north = z - NORTH + 2 * Math.sin(x * 0.1);
    const west = x - WEST + 2 * Math.sin(z * 0.11);
    const east = EAST - x + 2 * Math.cos(z * 0.09);
    return roundedMin(roundedMin(roundedMin(south, north), west), east);
}

/** Beyond every point of the island. */
const FAR_OUT = 260;
const HALVINGS = 24;

/** How far out from the HQ, in the direction `angle` (0 is +x, a quarter turn is +z), the land is `inland` from the shore. */
function reachAt(angle: number, inland: number): number {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let near = 0, far = FAR_OUT;
    for (let i = 0; i < HALVINGS; i += 1) {
        const middle = (near + far) / 2;
        if (shoreDistance(cos * middle, sin * middle) > inland) near = middle; else far = middle;
    }
    return near;
}

/** The closed line that lies `inland` from the shore (negative: out at sea), as `segments` points of x, z. */
export function coastRing(inland: number, segments: number): Float32Array {
    const ring = new Float32Array(segments * 2);
    for (let i = 0; i < segments; i += 1) {
        const angle = (i / segments) * Math.PI * 2, reach = reachAt(angle, inland);
        ring[i * 2] = Math.cos(angle) * reach;
        ring[i * 2 + 1] = Math.sin(angle) * reach;
    }
    return ring;
}
