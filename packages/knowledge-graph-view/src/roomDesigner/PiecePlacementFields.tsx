import { useCallback, useMemo, useState, type RefObject } from 'react';
import {
    ROOM_FURNITURE_SPECS, ROOM_PIECE_LIMITS, ROOM_STRUCTURE_LIMITS, roomPieceElevation, roomPieceFamily, roomPieceFootprint, setRoomPieceElevation, turnRoomFurniture,
    type CanvasRoomDesign, type RoomFurniture,
} from '@builderforce/creation-canvas-contract';
import { fillTemplate } from '../template';
import { NumberField } from './NumberField';
import { metres } from './roomWords';
import type { RoomDesignerLabels } from './roomDesignerTypes';
import type { FurnitureDesigner, RoomNestingRefusal } from './useFurnitureDesigner';

type Axis = 0 | 1 | 2;
const AXIS_LABEL = { 0: 'pieceWidth', 1: 'pieceHeight', 2: 'pieceDepth' } as const satisfies Record<Axis, keyof RoomDesignerLabels>;

/** The sides a piece can be stretched along on their own, by what kind of piece it is. */
function stretchAxes({ kind }: RoomFurniture): readonly Axis[] {
    if (kind === 'model') return [0, 1, 2];
    // A board on a wall is as wide and as tall as you like; its depth is its frame. What stands on the floor keeps its height — a
    // taller table is not a table.
    return ROOM_FURNITURE_SPECS[kind].wallMounted ? [0, 1] : [0, 2];
}

const DEGREES = 180 / Math.PI;
const degrees = (yaw: number): number => Math.round((((yaw * DEGREES) % 360) + 360) % 360 * 10) / 10 % 360;
const NONE = '';

/** Where the picked piece is and how big: its height, turn and real size, its level and layer, and what it is inside. */
export function PiecePlacementFields({ item, design, designer, names, labels, insideRef }: {
    item: RoomFurniture;
    design: CanvasRoomDesign;
    designer: FurnitureDesigner;
    names: ReadonlyMap<string, string>;
    labels: RoomDesignerLabels;
    /** "Put inside" puts the keyboard here. */
    insideRef: RefObject<HTMLSelectElement | null>;
}) {
    const [problem, setProblem] = useState<RoomNestingRefusal | null>(null);
    const { locked, editRoom, patchSelected, nestSelected } = designer;
    const { scale } = item;
    const footprint = useMemo(() => roomPieceFootprint(item), [item]);
    const size = footprint.map((side, axis) => side * scale[axis]!) as [number, number, number];
    // A model may have been drawn in any unit, so it may need to be made much smaller or larger than furniture.
    const limits = item.kind === 'model' ? ROOM_STRUCTURE_LIMITS : ROOM_PIECE_LIMITS;
    const rescale = useCallback((next: readonly number[]) => patchSelected({ scale: next.map((value) => Math.min(limits.maxScale, Math.max(limits.minScale, value))) as [number, number, number] }), [limits, patchSelected]);
    const resizeAxis = useMemo(() => ([0, 1, 2] as const).map((axis) => (length: number) => {
        const next = [...scale];
        next[axis] = length / footprint[axis];
        rescale(next);
    }), [scale, footprint, rescale]);
    const family = roomPieceFamily(design, item.id);
    const levels = design.levels ?? [];
    const layers = design.layers ?? [];

    return <>
        <p className="aw-rd-status">{labels.importSize}: {fillTemplate(labels.importSizeValue, { width: metres(size[0]), height: metres(size[1]), depth: metres(size[2]) })}</p>
        <NumberField label={labels.elevation} disabled={locked} value={roomPieceElevation(design, item.id)} step={0.1}
            min={ROOM_STRUCTURE_LIMITS.minElevation} max={ROOM_STRUCTURE_LIMITS.maxElevation}
            onCommit={(height) => editRoom((room) => setRoomPieceElevation(room, item.id, height))} />
        {/* What hangs on a wall faces into the room. */}
        {!ROOM_FURNITURE_SPECS[item.kind].wallMounted && <NumberField label={labels.rotation} disabled={locked} value={degrees(item.yaw)} min={0} max={360} step={15}
            onCommit={(angle) => editRoom((room) => turnRoomFurniture(room, item.id, (angle - degrees(item.yaw)) / DEGREES))} />}
        {stretchAxes(item).map((axis) => <NumberField key={axis} label={fillTemplate(labels.metres, { name: labels[AXIS_LABEL[axis]] })} disabled={locked}
            value={size[axis]} min={0.01} max={1_000} step={0.1}
            onCommit={resizeAxis[axis]!} />)}
        {/* All sides together, in their own proportions: "2" on the way to "200" would flatten them against the least allowed. */}
        <NumberField whenDone label={labels.scale} disabled={locked} value={scale[0] * 100} min={limits.minScale * 100} max={limits.maxScale * 100} step={10}
            onCommit={(percent) => rescale(scale.map((value) => value * (percent / 100 / scale[0])))} />

        {levels.length > 0 && <label className="aw-rd-field"><span>{labels.level}</span>
            <select value={item.levelId ?? NONE} disabled={locked || item.parentId !== undefined} onChange={(event) => patchSelected({ levelId: event.target.value || undefined })}>
                <option value={NONE}>{labels.ground}</option>
                {levels.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select></label>}
        {levels.length > 0 && item.parentId !== undefined && <p className="aw-rd-hint">{labels.levelOfParent}</p>}
        {layers.length > 0 && <label className="aw-rd-field"><span>{labels.layer}</span>
            <select value={item.layerId ?? NONE} disabled={locked} onChange={(event) => patchSelected({ layerId: event.target.value || undefined })}>
                <option value={NONE}>{labels.noLayer}</option>
                {layers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select></label>}
        <label className="aw-rd-field"><span>{labels.inside}</span>
            <select ref={insideRef} value={item.parentId ?? NONE} disabled={locked} onChange={(event) => setProblem(nestSelected(event.target.value || null))}>
                <option value={NONE}>{labels.notInside}</option>
                {/* Never in itself or in what is already inside it; a choice that is still refused says why. */}
                {design.furniture.filter(({ id }) => !family.has(id)).map(({ id }) => <option key={id} value={id}>{names.get(id)}</option>)}
            </select></label>
        {problem && <p className="aw-rd-error" role="alert">{problem === 'locked' ? labels.pieceLocked : labels.nesting[problem]}</p>}
    </>;
}
