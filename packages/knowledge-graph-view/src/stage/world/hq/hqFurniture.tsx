/**
 * The HQ room's furniture as world objects (WP-H design mode, AE-G104). Each piece the Room's `RoomFurnitureLayer` draws is
 * wrapped, through the layer's own grip seam, in a group carrying its interaction tag (`handleTag`): kind `furniture`, a `move`
 * to the dragged ground point and the Turn left / Turn right / Remove actions. Every change is the contract's placement rule
 * (`placeRoomFurnitureInWorld` — anywhere in the world, the room's own rule on its floor — `turnRoomFurniture`, `removeRoomFurniture`) written through the host's ONE room writer
 * (`WorldRoom.onChange`, the web board's room node) — no store of its own. A drag moves a PREVIEW, and only putting the piece
 * down writes the design, once — the Room designer's ONE drag preview (`useRoomDragPreview`), not a copy of it.
 * Only Design mode moves a piece: in Look and Walk the furniture is scenery, with no badge, no action bar and no click-to-turn,
 * but for a piece with others nested in it, which can be gone into (kind `nested`, `WorldRoom.view`).
 * A room with no writer is read-only: Design mode draws no grip on it.
 */

import { createContext, useContext, useMemo, useRef } from 'react';
import { Vector3, type Group } from 'three';
import {
    ROOM_FURNITURE_SPECS, ROOM_ROTATE_STEP, immovableRoomPieces, isRoomDesignReadOnly, placeRoomFurnitureInWorld, removeRoomFurniture, roomPieceWorldTransform, turnRoomFurniture,
    type CanvasRoomDesign, type RoomFurniture,
} from '@builderforce/creation-canvas-contract';
import { useRoomDragPreview, type RoomFurnitureDesigning, type RoomPieceGripProps } from '@builderforce/stage3d';
import { handleTag, type HandleTag } from '../../interaction/affordances';
import type { WorldRoom } from '../../../viewSpec/agentWorldTypes';
import { furnitureKey } from './pickedPiece';

/** Where a piece is drawn: a ground point (world x, z) in its room frame, and the world height of the floor it stands on. */
interface PieceFrame {
    /** Null before the piece is drawn. */
    toRoom(x: number, z: number): readonly [number, number] | null;
    /** The world y of a height above the room's floor (the HQ stands raised on the plaza); 0 before the piece is drawn. */
    floorY(height?: number): number;
}
type PieceTag = (id: string, frame: PieceFrame) => HandleTag | null;

const PieceTagContext = createContext<PieceTag | null>(null);
const ground = new Vector3();
const floor = new Vector3();

/** What the tags read of a design: its pieces, the ones others are nested in, and the ones that stay where they are. */
interface PieceFacts { pieces: ReadonlyMap<string, RoomFurniture>; parents: ReadonlySet<string | undefined>; fixed: ReadonlySet<string> }
const factsByDesign = new WeakMap<CanvasRoomDesign, PieceFacts>();

/** Worked out once per design: every piece asks for its tag on every render, and a drag makes a design per step. */
function factsOf(design: CanvasRoomDesign): PieceFacts {
    let facts = factsByDesign.get(design);
    if (!facts) {
        facts = {
            pieces: new Map(design.furniture.map((item) => [item.id, item])),
            parents: new Set(design.furniture.map((item) => item.parentId)),
            fixed: immovableRoomPieces(design),
        };
        factsByDesign.set(design, facts);
    }
    return facts;
}

/** One piece in its tagged group. A stable component, as `RoomFurnitureLayer` asks of a grip; the tag comes from context. */
function FurniturePiece({ itemId, children }: RoomPieceGripProps) {
    const tagOf = useContext(PieceTagContext);
    const group = useRef<Group>(null);
    // The wrapper stands at the layer's origin, so its local frame is the room's and its world y is the floor's top: the HQ's
    // scale and floor height drop out of a move, and a drag picks its ground point on that floor.
    const frame = useMemo<PieceFrame>(() => ({
        toRoom: (x, z) => {
            const node = group.current;
            if (!node) return null;
            node.updateWorldMatrix(true, false);
            const at = node.worldToLocal(ground.set(x, node.getWorldPosition(floor).y, z));
            return [at.x, at.z];
        },
        floorY: (height = 0) => {
            const node = group.current;
            if (!node) return 0;
            node.updateWorldMatrix(true, false);
            return node.localToWorld(floor.set(0, height, 0)).y;
        },
    }), []);
    const tag = tagOf?.(itemId, frame);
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
export function useRoomFurnitureTags(design: CanvasRoomDesign, room: WorldRoom | undefined, fallbackName: string, designing: boolean, picked: string | null = null): RoomFurnitureTags {
    const writable = designing && Boolean(room?.onChange) && !isRoomDesignReadOnly(design);
    const drag = useRoomDragPreview(design, writable);
    const live = useRef({ room, fallbackName, drag });
    live.current = { room, fallbackName, drag };

    // Something can be gone into: a host that keeps where a person is, and a piece with others nested in it.
    const nests = Boolean(room?.view) && design.furniture.some((item) => item.parentId !== undefined);
    const tagOf = useMemo<PieceTag | null>(() => {
        if (!writable && !nests) return null;
        const write = (next: CanvasRoomDesign) => { if (next !== live.current.drag.latest()) live.current.room?.onChange?.(next); };
        const nameOf = (piece: RoomFurniture) => live.current.room?.pieceName?.(piece) ?? live.current.fallbackName;
        /** Into a piece that holds others; none for the one a person is already inside. */
        const enterOf = (id: string): (() => void) | undefined => {
            const view = live.current.room?.view;
            return nests && view && view.inside !== id && factsOf(live.current.drag.current()).parents.has(id) ? () => live.current.room?.view?.enter(id) : undefined;
        };
        return (id, frame) => {
            const { drag: d } = live.current;
            const { pieces, fixed } = factsOf(d.current());
            const piece = pieces.get(id);
            const enter = piece && enterOf(id);
            // A locked layer's pieces stay where they are: no grip, as in a room without a writer. Going inside moves nothing.
            if (!piece || !writable || fixed.has(id)) {
                return piece && enter ? { key: furnitureKey(id), kind: 'nested', name: nameOf(piece), actions: { enter } } : null;
            }
            const turns = !ROOM_FURNITURE_SPECS[piece.kind].wallMounted;
            return {
                key: furnitureKey(id), kind: 'furniture', name: nameOf(piece),
                // Anywhere in the world (M:773): on the HQ floor the room's own rule, off it where it was dropped.
                move: (x, z) => {
                    const at = frame.toRoom(x, z);
                    if (at) d.show(placeRoomFurnitureInWorld(d.current(), id, at[0], at[1]));
                },
                moveStart: () => d.begin(),
                moveEnd: () => d.end(write),
                moveCancel: () => d.cancel(),
                // The plane the piece slides on: the floor of its level, or the foot of the piece it is nested in.
                moveHeight: () => {
                    const now = d.current();
                    const item = now.furniture.find((entry) => entry.id === id);
                    return frame.floorY(item ? (roomPieceWorldTransform(now, id)?.position[1] ?? 0) - item.position[1] : 0);
                },
                actions: {
                    ...(enter ? { enter } : {}),
                    ...(turns ? {
                        turnLeft: () => write(turnRoomFurniture(d.latest(), id, -ROOM_ROTATE_STEP)),
                        turnRight: () => write(turnRoomFurniture(d.latest(), id, ROOM_ROTATE_STEP)),
                    } : {}),
                    remove: () => write(removeRoomFurniture(d.latest(), id)),
                },
            };
        };
    }, [writable, nests]);

    // The picked piece is drawn with its selection ring (the mockup's glow on the picked piece, M:3616-3618).
    const seam = useMemo<RoomFurnitureDesigning | undefined>(() => (tagOf ? { selectedId: picked, Grip: FurniturePiece } : undefined), [tagOf, picked]);
    return { shown: drag.shown, designing: seam, Provider: PieceTagContext.Provider, tagOf };
}
