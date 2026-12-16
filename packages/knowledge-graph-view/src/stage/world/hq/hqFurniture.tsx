/**
 * The HQ room's furniture as world objects (WP-H design mode, AE-G104). Each piece the Room's `RoomFurnitureLayer` draws is
 * wrapped, through the layer's own grip seam, in a group carrying its interaction tag (`handleTag`): kind `furniture`, a `move`
 * to the dragged ground point and the Turn left / Turn right / Remove actions. Every change is the contract's placement rule
 * (`moveRoomFurniture`, `turnRoomFurniture`, `removeRoomFurniture`) written through the host's ONE room writer
 * (`WorldRoom.onChange`, the web board's room node) — no store of its own. A drag moves a PREVIEW, and only putting the piece
 * down writes the design, once — the Room designer's ONE drag preview (`useRoomDragPreview`), not a copy of it.
 * Only Design mode tags a piece: in Look and Walk the furniture is scenery, with no badge, no action bar and no click-to-turn.
 * A room with no writer is read-only: no tag in any mode, so Design mode draws no grip on it.
 */

import { createContext, useCallback, useContext, useMemo, useRef } from 'react';
import { Vector3, type Group } from 'three';
import {
    ROOM_FURNITURE_SPECS, ROOM_ROTATE_STEP, moveRoomFurniture, removeRoomFurniture, turnRoomFurniture,
    type CanvasRoomDesign, type RoomFurniture,
} from '@builderforce/creation-canvas-contract';
import { useRoomDragPreview, type RoomFurnitureDesigning, type RoomPieceGripProps } from '@builderforce/stage3d';
import { handleTag, type HandleTag } from '../../interaction/affordances';
import type { WorldRoom } from '../../../viewSpec/agentWorldTypes';

/** A ground point (world x, z) in the piece's room frame; null before the piece is drawn. */
type ToRoom = (x: number, z: number) => readonly [number, number] | null;
type PieceTag = (id: string, toRoom: ToRoom) => HandleTag | null;

const PieceTagContext = createContext<PieceTag | null>(null);
const ground = new Vector3();

/** One piece in its tagged group. A stable component, as `RoomFurnitureLayer` asks of a grip; the tag comes from context. */
function FurniturePiece({ itemId, children }: RoomPieceGripProps) {
    const tagOf = useContext(PieceTagContext);
    const group = useRef<Group>(null);
    // The wrapper stands at the layer's origin, so its local frame is the room's: the HQ's scale and floor height drop out.
    const toRoom = useCallback<ToRoom>((x, z) => {
        const node = group.current;
        if (!node) return null;
        node.updateWorldMatrix(true, false);
        const at = node.worldToLocal(ground.set(x, 0, z));
        return [at.x, at.z];
    }, []);
    const tag = tagOf?.(itemId, toRoom);
    return <group ref={group} userData={tag ? handleTag(tag) : {}}>{children}</group>;
}

export interface RoomFurnitureTags {
    /** What to draw: the design, or the drag in flight over it. */
    shown: CanvasRoomDesign;
    /** The layer's grip seam, or undefined for a read-only room (no writer). */
    designing: RoomFurnitureDesigning | undefined;
    /** Wraps the layer so each piece can read its tag. */
    Provider: typeof PieceTagContext.Provider;
    tagOf: PieceTag | null;
}

/**
 * The pieces' tags over `design`, written through `room.onChange`, while `designing` (the world is in Design mode). Every
 * handler reads the latest design, drag and writer through refs, so a tag the interaction layer captured at pointer down still
 * moves and puts down the right piece.
 */
export function useRoomFurnitureTags(design: CanvasRoomDesign, room: WorldRoom | undefined, fallbackName: string, designing: boolean): RoomFurnitureTags {
    const writable = designing && Boolean(room?.onChange);
    const drag = useRoomDragPreview(design, writable);
    const live = useRef({ room, fallbackName, drag });
    live.current = { room, fallbackName, drag };

    const tagOf = useMemo<PieceTag | null>(() => {
        if (!writable) return null;
        const write = (next: CanvasRoomDesign) => { if (next !== live.current.drag.latest()) live.current.room?.onChange?.(next); };
        const nameOf = (piece: RoomFurniture) => live.current.room?.pieceName?.(piece) ?? live.current.fallbackName;
        return (id, toRoom) => {
            const { drag: d } = live.current;
            const piece = d.current().furniture.find((item) => item.id === id);
            if (!piece) return null;
            const turns = !ROOM_FURNITURE_SPECS[piece.kind].wallMounted;
            return {
                key: `furniture:${id}`, kind: 'furniture', name: nameOf(piece),
                move: (x, z) => {
                    const at = toRoom(x, z);
                    if (at) d.show(moveRoomFurniture(d.current(), id, at[0], at[1]));
                },
                moveStart: () => d.begin(),
                moveEnd: () => d.end(write),
                actions: {
                    ...(turns ? {
                        turnLeft: () => write(turnRoomFurniture(d.latest(), id, -ROOM_ROTATE_STEP)),
                        turnRight: () => write(turnRoomFurniture(d.latest(), id, ROOM_ROTATE_STEP)),
                    } : {}),
                    remove: () => write(removeRoomFurniture(d.latest(), id)),
                },
            };
        };
    }, [writable]);

    const seam = useMemo<RoomFurnitureDesigning | undefined>(() => (tagOf ? { selectedId: null, Grip: FurniturePiece } : undefined), [tagOf]);
    return { shown: drag.shown, designing: seam, Provider: PieceTagContext.Provider, tagOf };
}
