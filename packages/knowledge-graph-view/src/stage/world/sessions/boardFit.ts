/**
 * How an open board fits its session's area. The list of sessions only estimates a board; the open one is measured. What is settled
 * here is kept: an object that is moved or added never moves the ground under the others, unless there is no room round it. Pure.
 */

import type { BoardExtent } from '@builderforce/creation-canvas-contract';
import { GROUND_PER_PX } from '../field/boardGround';
import type { GroundRect } from '../terrain/worldTerrain';
import { cellsAround } from './freeGround';
import { SESSION_AREA_PAD, areaHolds, autoSize, boardOriginIn, boardSize, type SessionStand } from './sessionGround';

/** The board px that stand at the area's first corner; null: the board's (0, 0). */
export type BoardCorner = Pick<BoardExtent, 'minX' | 'minY'> | null;
/** `size` and `spot` are what the placement rule is given for the session while nobody placed it (`SessionToLay`). */
export interface BoardFit { corner: BoardCorner; size: { w: number; h: number }; spot?: { x: number; y: number } }

export interface BoardToFit {
    stand: SessionStand;
    corner: BoardCorner;
    /** The box round its objects with their own sizes; null: it has none. */
    extent: BoardExtent | null;
    /** How it has fitted since it was opened; absent ⇒ this is its opening. */
    held: BoardFit | undefined;
    /** Whether the session may have this ground instead of what it has. */
    mayStand(area: GroundRect): boolean;
}

const cornerOf = ({ minX, minY }: BoardExtent): BoardCorner => ({ minX, minY });

/** The ground a board's objects are on. */
function groundOf({ minX, minY, maxX, maxY }: BoardExtent, origin: { x: number; z: number }): GroundRect {
    return { x: origin.x + minX * GROUND_PER_PX, y: origin.z + minY * GROUND_PER_PX, w: (maxX - minX) * GROUND_PER_PX, h: (maxY - minY) * GROUND_PER_PX };
}

/** The rectangle round both, `pad` left free round the second. */
function roundBoth(a: GroundRect, b: GroundRect, pad: number): GroundRect {
    const x = Math.min(a.x, b.x - pad), y = Math.min(a.y, b.y - pad);
    return { x, y, w: Math.max(a.x + a.w, b.x + b.w + pad) - x, h: Math.max(a.y + a.h, b.y + b.h + pad) - y };
}

/**
 * The fit for a board from where it stands. An automatic area that holds all its objects is kept; else it grows where it stands, and
 * only when the ground round it is not free it is laid again somewhere else. An area a person placed is never changed: when the
 * board is opened its objects begin inside it, and after that they stay where they are.
 */
export function fitBoard({ stand, corner, extent, held, mayStand }: BoardToFit): BoardFit {
    if (stand.on !== 'ground') return extent ? { corner: cornerOf(extent), size: boardSize(extent) } : { corner, size: autoSize({ objectCount: 0, extent }) };
    const { auto, area } = stand, size = { w: area.w, h: area.h };
    // Measured, it holds the ground it has: the list may be laid again round it.
    const kept: BoardFit = { corner, size, ...(auto && { spot: { x: area.x, y: area.y } }) };
    if (!extent) return kept;
    const objects = groundOf(extent, boardOriginIn(area, corner));
    if (!auto) return held || areaHolds({ ...area, w: Infinity, h: Infinity }, objects) ? kept : { corner: cornerOf(extent), size };
    if (areaHolds(area, objects)) return kept;
    const grown = cellsAround(roundBoth(area, objects, SESSION_AREA_PAD));
    if (!mayStand(grown)) return { corner: cornerOf(extent), size: boardSize(extent) };
    return {
        // The area's corner moved out from under the objects, so another point of the board stands on it.
        corner: { minX: (corner?.minX ?? 0) - (area.x - grown.x) / GROUND_PER_PX, minY: (corner?.minY ?? 0) - (area.y - grown.y) / GROUND_PER_PX },
        size: { w: grown.w, h: grown.h }, spot: { x: grown.x, y: grown.y },
    };
}
