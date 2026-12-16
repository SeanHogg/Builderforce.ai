/**
 * The HQ's shell from its room design (M:1690-1694), HQ-local and in the design's units: a 0.1 floor, a back wall and two
 * side walls the full height, and two front walls at 45% height either side of a 3.2 door gap. Pure, so it is tested
 * without a canvas.
 */

export const HQ_FLOOR_HEIGHT = 0.1;
export const HQ_WALL_THICKNESS = 0.2;
export const HQ_DOOR_GAP = 3.2;
/** The front walls stand this share of the wall height, so the room reads from outside (M:1694). */
export const HQ_FRONT_SHARE = 0.45;

export interface ShellPart {
    id: 'back' | 'left' | 'right' | 'frontLeft' | 'frontRight';
    at: readonly [number, number, number];
    size: readonly [number, number, number];
}

export interface HqShell {
    floor: { at: readonly [number, number, number]; size: readonly [number, number, number] };
    /** The floor's top, where the furniture stands. */
    floorTop: number;
    walls: ShellPart[];
}

export function hqShell(width: number, depth: number, height: number): HqShell {
    const t = HQ_WALL_THICKNESS;
    const front = height * HQ_FRONT_SHARE;
    const segment = Math.max(0, (width - HQ_DOOR_GAP) / 2);
    const walls: ShellPart[] = [
        { id: 'back', at: [0, height / 2, -depth / 2], size: [width, height, t] },
        { id: 'left', at: [-width / 2, height / 2, 0], size: [t, height, depth] },
        { id: 'right', at: [width / 2, height / 2, 0], size: [t, height, depth] },
    ];
    if (segment > 0) {
        walls.push(
            { id: 'frontLeft', at: [-width / 2 + segment / 2, front / 2, depth / 2], size: [segment, front, t] },
            { id: 'frontRight', at: [width / 2 - segment / 2, front / 2, depth / 2], size: [segment, front, t] },
        );
    }
    return { floor: { at: [0, 0, 0], size: [width, HQ_FLOOR_HEIGHT, depth] }, floorTop: HQ_FLOOR_HEIGHT / 2, walls };
}
