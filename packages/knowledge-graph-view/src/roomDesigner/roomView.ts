/**
 * WHERE A PERSON IS IN THE BUILDING: the level they look at and the piece they are inside of. One value, held by the host beside the
 * picked piece and shared by the World (what it draws, its elevator, its breadcrumb) and the Room design tab (its levels, Enter).
 * It is navigation: nothing here is stored in the design.
 */

import { useCallback, useMemo, useState } from 'react';
import {
    roomLevelPieces, roomPieceChildren, roomPieceFamily, roomPieceFootprint, visibleRoomFurniture,
    type CanvasRoomDesign, type RoomFurniture, type RoomLevel,
} from '@builderforce/creation-canvas-contract';

/** A level's id, null for the ground, undefined for the whole building. */
export type RoomLevelChoice = string | null | undefined;

export interface RoomPlaceInView {
    level: RoomLevelChoice;
    /** The piece a person is inside of. */
    inside: string | null;
}

export interface RoomView extends RoomPlaceInView {
    showLevel(level: RoomLevelChoice): void;
    /** Go inside a piece, or out of all of them (null). */
    enter(id: string | null): void;
}

export const WHOLE_BUILDING: RoomPlaceInView = { level: undefined, inside: null };

/** The view with what the design no longer has let go of: a deleted level shows the whole building, a deleted piece lets you out. */
export function soundRoomView(design: CanvasRoomDesign, { level, inside }: RoomPlaceInView): RoomPlaceInView {
    return {
        level: typeof level === 'string' && !design.levels?.some((entry) => entry.id === level) ? undefined : level,
        inside: inside !== null && design.furniture.some((item) => item.id === inside) ? inside : null,
    };
}

/** The host's one view of its room. */
export function useRoomView(design: CanvasRoomDesign | undefined): RoomView {
    const [place, setPlace] = useState(WHOLE_BUILDING);
    const showLevel = useCallback((level: RoomLevelChoice) => setPlace({ level, inside: null }), []);
    const enter = useCallback((inside: string | null) => setPlace((was) => ({ ...was, inside })), []);
    return useMemo(() => ({ ...(design ? soundRoomView(design, place) : WHOLE_BUILDING), showLevel, enter }), [design, place, showLevel, enter]);
}

/** The pieces a person went through to stand inside `inside`, outermost first and itself last. */
export function roomTrail(design: Pick<CanvasRoomDesign, 'furniture'>, inside: string | null): RoomFurniture[] {
    const byId = new Map(design.furniture.map((item) => [item.id, item]));
    const trail = new Set<RoomFurniture>();
    for (let at = inside === null ? undefined : byId.get(inside); at && !trail.has(at); at = at.parentId === undefined ? undefined : byId.get(at.parentId)) trail.add(at);
    return [...trail].reverse();
}

const floorOf = (design: CanvasRoomDesign, level: string | null): number => design.levels?.find((entry) => entry.id === level)?.elevation ?? 0;

/** Whether the ground storey (the room's floor and walls) is on show: not below ground, and not inside a piece. */
export function groundInView(design: CanvasRoomDesign, { level, inside }: RoomPlaceInView): boolean {
    return inside === null && (level === undefined || floorOf(design, level) >= 0);
}

/** The levels whose floors are on show: every one, or the chosen one and those under it. */
export function levelsInView(design: CanvasRoomDesign, { level, inside }: RoomPlaceInView): readonly RoomLevel[] {
    if (inside !== null) return [];
    const levels = design.levels ?? [];
    return level === undefined ? levels : levels.filter((entry) => entry.elevation <= floorOf(design, level));
}

/** Whether something nested in `item` stands within its body, which would hide it. */
function wraps(design: CanvasRoomDesign, item: RoomFurniture): boolean {
    const [width, height, depth] = roomPieceFootprint(item).map((side, axis) => side * item.scale[axis]!) as [number, number, number];
    return roomPieceChildren(design, item.id).some(({ position: [x, y, z] }) => Math.abs(x) < width / 2 && Math.abs(z) < depth / 2 && y >= 0 && y < height * 0.9);
}

function hiddenFrom(design: CanvasRoomDesign, { level, inside }: RoomPlaceInView): (id: string) => boolean {
    if (inside !== null) {
        const family = roomPieceFamily(design, inside);
        const body = design.furniture.find((item) => item.id === inside);
        return (id) => !family.has(id) || (id === inside && !!body && wraps(design, body));
    }
    if (level === undefined) return () => false;
    const floor = floorOf(design, level);
    const above = (design.levels ?? []).filter((entry) => entry.elevation > floor).map((entry): string | null => entry.id);
    if (floor < 0) above.push(null);
    const ids = new Set(above.flatMap((entry) => roomLevelPieces(design, entry).map((item) => item.id)));
    return (id) => ids.has(id);
}

/**
 * The design as it is on show: without the pieces on the levels above the chosen one, or, inside a piece, with that piece's own
 * contents alone. The design itself while the whole building is on show; else one to DRAW (and to seat people in), never to store:
 * its pieces stand where they are in the room's own frame, free of their levels and parents.
 */
export function designInView(design: CanvasRoomDesign, view: RoomPlaceInView = WHOLE_BUILDING): CanvasRoomDesign {
    const place = soundRoomView(design, view);
    if (place.level === undefined && place.inside === null) return design;
    const hidden = hiddenFrom(design, place);
    return {
        ...design,
        furniture: visibleRoomFurniture(design).filter((item) => !hidden(item.id))
            .map(({ levelId: _level, layerId: _layer, parentId: _parent, ...item }): RoomFurniture => item),
    };
}

/** The ground a view is framed on: a piece's family, or the room's floor. Room metres; `y` is the height looked at. */
export function frameOfView(design: CanvasRoomDesign, view: RoomPlaceInView): { x: number; z: number; y: number; width: number; depth: number } {
    const { level, inside } = soundRoomView(design, view);
    if (inside === null) return { x: 0, z: 0, y: floorOf(design, level ?? null), width: design.floor.width, depth: design.floor.depth };
    const shown = designInView(design, { level, inside }).furniture;
    const pieces = shown.length ? shown : visibleRoomFurniture(design).filter((item) => item.id === inside);
    const box = pieces.reduce((at, item) => {
        const [width, , depth] = roomPieceFootprint(item);
        const reach = Math.hypot(width * item.scale[0], depth * item.scale[2]) / 2;
        const [x, y, z] = item.position;
        return { x0: Math.min(at.x0, x - reach), x1: Math.max(at.x1, x + reach), z0: Math.min(at.z0, z - reach), z1: Math.max(at.z1, z + reach), y: Math.min(at.y, y) };
    }, { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, y: Infinity });
    if (!Number.isFinite(box.x0)) return { x: 0, z: 0, y: 0, width: design.floor.width, depth: design.floor.depth };
    return { x: (box.x0 + box.x1) / 2, z: (box.z0 + box.z1) / 2, y: box.y, width: box.x1 - box.x0, depth: box.z1 - box.z0 };
}
