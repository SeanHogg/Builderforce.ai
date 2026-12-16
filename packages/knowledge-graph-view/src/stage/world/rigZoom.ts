/**
 * The zoom the world's rail shows (`RigChrome.zoom`, mockup 3727 / 4500): the camera's distance inside its dolly limits,
 * 0 at the farthest (the flat map, the track's top) to 1 at the nearest (3D, the track's bottom), linear in distance as
 * the mockup's track is. No limits (a placement without a camera model) ⇒ undefined, and the knob reads the depth instead.
 */
export function rigZoom(distance: number, limits: readonly [number, number] | null | undefined): number | undefined {
    if (!limits || !Number.isFinite(distance)) return undefined;
    const lo = Math.min(limits[0], limits[1]), hi = Math.max(limits[0], limits[1]);
    if (!(hi > lo)) return undefined;
    return Math.min(1, Math.max(0, (hi - distance) / (hi - lo)));
}
