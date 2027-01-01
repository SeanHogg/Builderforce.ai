import { useCallback, useMemo, useRef } from 'react';
import {
    ROOM_FURNITURE_SPECS, addRoomFurniture, isRoomPieceLocked, lockedRoomPieces, moveRoomFurniture, nestRoomFurniture, removeRoomFurniture, resizeRoomFloorInWorld,
    settleRoomDesignVersion, turnRoomFurniture, updateRoomFurniture,
    type CanvasRoomDesign, type RoomFurniture, type RoomFurnitureKind, type RoomFurnitureModel, type RoomNestingProblem,
} from '@builderforce/creation-canvas-contract';
import type { RoomPieceSelection } from './roomDesignerTypes';
import { useGoneSignal } from './useRoomStay';

/** What a piece is nested in is not a field to set: `nestSelected`. */
export type RoomPiecePatch = Partial<Omit<RoomFurniture, 'id' | 'kind' | 'parentId'>>;

export interface FurnitureDesigner {
    selected: RoomFurniture | null;
    /** The picked piece is on a locked layer, or joined to one that is: it can be looked at, not changed. */
    locked: boolean;
    add(kind: RoomFurnitureKind, extra?: { imageUrl?: string; model?: RoomFurnitureModel }): void;
    patchSelected(patch: RoomPiecePatch): void;
    /** Patch one piece by id — what an upload that resolves later uses, so it lands on the piece it started on. */
    patchPiece(id: string, patch: RoomPiecePatch): void;
    rotateSelected(delta: number): void;
    /** Put the picked piece inside another, or take it out (null). Answers why it cannot be. */
    nestSelected(parentId: string | null): RoomNestingRefusal | null;
    removeSelected(): void;
    /** Resize the floor through the contract's rule (`resizeRoomFloorInWorld`): a piece outside HQ is never walled in. */
    resizeFloor(patch: Partial<CanvasRoomDesign['floor']>): void;
    /** Any other edit of the room (wall height, colours), made on the latest design and written by the ONE settling writer. */
    editRoom(edit: (design: CanvasRoomDesign) => CanvasRoomDesign): void;
}

/** Why a piece cannot go inside another. `locked`: the other one is on a locked layer, and what is put in it could not be taken out. */
export type RoomNestingRefusal = RoomNestingProblem | 'locked';

/** The ONE way this tab nests a piece: the contract's rule, and nothing goes into a piece on a locked layer. */
function nestPiece(design: CanvasRoomDesign, id: string, parentId: string | null): { design: CanvasRoomDesign; problem: RoomNestingRefusal | null } {
    return parentId !== null && lockedRoomPieces(design).has(parentId) ? { design, problem: 'locked' } : nestRoomFurniture(design, id, parentId);
}

/** A new piece goes where the person is: inside the piece they entered, when it may go in there, or on the level they look at. */
function putWhereLooked(design: CanvasRoomDesign, id: string, view: RoomPieceSelection['view']): CanvasRoomDesign {
    if (view?.inside) {
        const { design: nested, problem } = nestPiece(design, id, view.inside);
        if (!problem) return updateRoomFurniture(nested, id, { position: [0, 0, 0] });
    }
    return typeof view?.level === 'string' ? updateRoomFurniture(design, id, { levelId: view.level }) : design;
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
 * A piece on a locked layer is changed by none of them.
 */
export function useFurnitureDesigner(design: CanvasRoomDesign, commit: (next: CanvasRoomDesign) => void, selection: RoomPieceSelection): FurnitureDesigner {
    const { id: activeId, select, view } = selection;
    const latest = useRef(design);
    latest.current = design;
    const looked = useRef(view);
    looked.current = view;
    const selected = useMemo(() => design.furniture.find((item) => item.id === activeId) ?? null, [design, activeId]);
    const locked = useMemo(() => selected !== null && isRoomPieceLocked(design, selected.id), [design, selected]);

    /** The rail is gone, or is on another room now: an upload that ends after that changes nothing. */
    const here = useGoneSignal();

    const write = useCallback((next: CanvasRoomDesign) => {
        if (next === latest.current || here.current.signal.aborted) return;
        const settled = settleRoomDesignVersion(next);
        latest.current = settled;
        commit(settled);
    }, [commit, here]);

    const add = useCallback((kind: RoomFurnitureKind, extra: { imageUrl?: string; model?: RoomFurnitureModel } = {}) => {
        if (here.current.signal.aborted) return;
        const current = latest.current;
        const { design: withPiece, furniture } = addRoomFurniture(current, { kind, ...extra });
        // Put it down through the placement rule: a wall piece goes onto the back wall, a floor piece in front of the table.
        const z = ROOM_FURNITURE_SPECS[kind].wallMounted ? -current.floor.depth / 2 : Math.min(2, current.floor.depth / 2 - 1);
        const put = putWhereLooked(moveRoomFurniture(withPiece, furniture.id, 0, z), furniture.id, looked.current);
        write(put);
        // It could not go into the piece the person is in: step out, to where it stands.
        if (looked.current?.inside && put.furniture.at(-1)?.parentId === undefined) looked.current.enter(null);
        select(furniture.id);
    }, [write, select, here]);

    /** An edit of one piece that is there and not locked. */
    const editPiece = useCallback((id: string | null, edit: (design: CanvasRoomDesign, id: string) => CanvasRoomDesign): boolean => {
        const current = latest.current;
        if (!id || !current.furniture.some((item) => item.id === id) || isRoomPieceLocked(current, id)) return false;
        write(edit(current, id));
        return true;
    }, [write]);

    const patchPiece = useCallback((id: string, patch: RoomPiecePatch) => { editPiece(id, (current) => updateRoomFurniture(current, id, patch)); }, [editPiece]);
    const patchSelected = useCallback((patch: RoomPiecePatch) => { if (activeId) patchPiece(activeId, patch); }, [activeId, patchPiece]);
    const rotateSelected = useCallback((delta: number) => { editPiece(activeId, (current, id) => turnRoomFurniture(current, id, delta)); }, [activeId, editPiece]);
    const nestSelected = useCallback((parentId: string | null) => {
        let problem: RoomNestingRefusal | null = null;
        editPiece(activeId, (current, id) => {
            const nested = nestPiece(current, id, parentId);
            problem = nested.problem;
            return nested.design;
        });
        return problem;
    }, [activeId, editPiece]);
    const removeSelected = useCallback(() => { if (editPiece(activeId, removeRoomFurniture)) select(null); }, [activeId, editPiece, select]);

    const editRoom = useCallback((edit: (current: CanvasRoomDesign) => CanvasRoomDesign) => { if (!here.current.signal.aborted) write(edit(latest.current)); }, [write, here]);
    const resizeFloor = useCallback((patch: Partial<CanvasRoomDesign['floor']>) => editRoom((current) => resizeRoomFloorInWorld(current, patch)), [editRoom]);

    return { selected, locked, add, patchSelected, patchPiece, rotateSelected, nestSelected, removeSelected, resizeFloor, editRoom };
}
