import { useCallback, useMemo, useRef } from 'react';
import {
    ROOM_FURNITURE_SPECS, addRoomFurniture, moveRoomFurniture, removeRoomFurniture, resizeRoomFloorInWorld, settleRoomDesignVersion, turnRoomFurniture,
    updateRoomFurniture, type CanvasRoomDesign, type RoomFurniture, type RoomFurnitureKind, type RoomFurnitureModel,
} from '@builderforce/creation-canvas-contract';
import type { RoomPieceSelection } from './roomDesignerTypes';

export type RoomPiecePatch = Partial<Omit<RoomFurniture, 'id' | 'kind'>>;

export interface FurnitureDesigner {
    selected: RoomFurniture | null;
    add(kind: RoomFurnitureKind, extra?: { imageUrl?: string; model?: RoomFurnitureModel }): void;
    patchSelected(patch: RoomPiecePatch): void;
    /** Patch one piece by id — what an upload that resolves later uses, so it lands on the piece it started on. */
    patchPiece(id: string, patch: RoomPiecePatch): void;
    rotateSelected(delta: number): void;
    removeSelected(): void;
    /** Resize the floor through the contract's rule (`resizeRoomFloorInWorld`): a piece outside HQ is never walled in. */
    resizeFloor(patch: Partial<CanvasRoomDesign['floor']>): void;
    /** Any other edit of the room (wall height, colours), made on the latest design and written by the ONE settling writer. */
    editRoom(edit: (design: CanvasRoomDesign) => CanvasRoomDesign): void;
}

/**
 * THE ROOM DESIGN TAB'S HANDS — adding, turning, stretching, colouring and removing the picked piece.
 *
 * The piece it works on is the ONE picked piece (`RoomPieceSelection`), the same one the World's Design mode picks on stage, so
 * moving a piece, its gizmo and its R / Delete keys are the World's (`DesignGrips`, `hqFurniture.tsx`) and this hook only holds the
 * tab's buttons. Every rule about where a piece may be is the contract's (`addRoomFurniture`, `moveRoomFurniture`), so the tab,
 * the World, Brain and the tests cannot disagree about whether a screen belongs on the floor.
 *
 * Every edit starts from the LATEST design (a ref, refreshed each render and by each commit), never the one a callback closed over:
 * an upload that resolves after the person changed something else adds to their change instead of writing over it. Every commit
 * settles the design's version (`settleRoomDesignVersion`), so removing the last piece standing outside HQ writes a v1 room again.
 */
export function useFurnitureDesigner(design: CanvasRoomDesign, commit: (next: CanvasRoomDesign) => void, selection: RoomPieceSelection): FurnitureDesigner {
    const { id: activeId, select } = selection;
    const latest = useRef(design);
    latest.current = design;
    const selected = useMemo(() => design.furniture.find((item) => item.id === activeId) ?? null, [design, activeId]);

    const write = useCallback((next: CanvasRoomDesign) => {
        if (next === latest.current) return;
        const settled = settleRoomDesignVersion(next);
        latest.current = settled;
        commit(settled);
    }, [commit]);

    const add = useCallback((kind: RoomFurnitureKind, extra: { imageUrl?: string; model?: RoomFurnitureModel } = {}) => {
        const current = latest.current;
        const { design: withPiece, furniture } = addRoomFurniture(current, { kind, ...extra });
        // Put it down through the placement rule: a wall piece goes onto the back wall, a floor piece in front of the table.
        const z = ROOM_FURNITURE_SPECS[kind].wallMounted ? -current.floor.depth / 2 : Math.min(2, current.floor.depth / 2 - 1);
        write(moveRoomFurniture(withPiece, furniture.id, 0, z));
        select(furniture.id);
    }, [write, select]);

    const patchPiece = useCallback((id: string, patch: RoomPiecePatch) => {
        if (latest.current.furniture.some((item) => item.id === id)) write(updateRoomFurniture(latest.current, id, patch));
    }, [write]);

    const patchSelected = useCallback((patch: RoomPiecePatch) => {
        if (activeId) patchPiece(activeId, patch);
    }, [activeId, patchPiece]);

    const rotateSelected = useCallback((delta: number) => {
        if (activeId) write(turnRoomFurniture(latest.current, activeId, delta));
    }, [activeId, write]);

    const removeSelected = useCallback(() => {
        if (!activeId) return;
        write(removeRoomFurniture(latest.current, activeId));
        select(null);
    }, [activeId, write, select]);

    const editRoom = useCallback((edit: (current: CanvasRoomDesign) => CanvasRoomDesign) => write(edit(latest.current)), [write]);
    const resizeFloor = useCallback((patch: Partial<CanvasRoomDesign['floor']>) => editRoom((current) => resizeRoomFloorInWorld(current, patch)), [editRoom]);

    return { selected, add, patchSelected, patchPiece, rotateSelected, removeSelected, resizeFloor, editRoom };
}
