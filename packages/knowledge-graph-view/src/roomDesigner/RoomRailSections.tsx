/** The Room designer's own sections, one component each: what is in them, and nothing of which of them a room gets (`RoomDesignerRail`). */

import type { ReactNode } from 'react';
import {
    ROOM_FURNITURE_KINDS, ROOM_LAYOUT_PRESETS, isRoomLayoutId, lockedRoomPieces, resizeRoomWalls, roomDesignSummary, updateRoomFloor, updateRoomWall,
    type CanvasRoomDesign, type RoomFurnitureKind, type RoomLayoutId,
} from '@builderforce/creation-canvas-contract';
import { hexColor } from '@builderforce/design-system/tokens';
import type { RoomPalette } from '@builderforce/stage3d';
import { fillTemplate } from '../template';
import { NumberField } from './NumberField';
import { roomFileName } from './roomDesignFile';
import type { RoomDesignerLabels, RoomDesignerPorts, RoomDesignerRooms } from './roomDesignerTypes';
import type { FurnitureDesigner } from './useFurnitureDesigner';
import type { OpenedOffice } from './useOpenedOffice';

/** Everything a person can place by pressing a tile. An uploaded model has its own button. */
const FURNITURE_TILES: readonly RoomFurnitureKind[] = ROOM_FURNITURE_KINDS.filter((kind) => kind !== 'model');

/** What a layout is called; one this version does not know goes by "custom". */
export const layoutNameOf = (labels: RoomDesignerLabels, layout: string): string => labels.layout[isRoomLayoutId(layout) ? layout : 'custom'];

/** The office that was opened from a file, and the way back from it. */
export function OpenedNotice({ notice, labels, onUndo }: { notice: Pick<OpenedOffice, 'kept' | 'dropped' | 'outside'>; labels: RoomDesignerLabels; onUndo(): void }) {
    return <section className="aw-rd-sect aw-rd-notice" role="status">
        <p>{labels.importOpened}</p>
        {notice.kept && <p>{labels.importBefore}</p>}
        {notice.dropped > 0 && <p>{fillTemplate(labels.importDropped, { n: notice.dropped })}</p>}
        {notice.outside > 0 && <p>{fillTemplate(labels.importOutside, { n: notice.outside })}</p>}
        <div className="aw-rd-row">
            <button type="button" className="ds-btn sm" onClick={onUndo}>{labels.undo}</button>
        </div>
    </section>;
}

/** What this room holds, and the other rooms to meet in. */
export function RoomsSection({ design, rooms, labels }: { design: CanvasRoomDesign; rooms: RoomDesignerRooms | undefined; labels: RoomDesignerLabels }) {
    const counts = ({ seats, pieces, area }: { seats: number; pieces: number; area: number }) => labels.summary({ seats, pieces, area: Math.round(area) });
    return <section className="aw-rd-sect">
        <h4>{labels.rooms}</h4>
        <p className="aw-rd-status" role="status">{counts(roomDesignSummary(design))}</p>
        {rooms && rooms.list.length === 0 && <p className="aw-rd-hint">{labels.standupNote}</p>}
        {rooms && rooms.list.length > 1 && rooms.list.map((candidate) => {
            const here = rooms.activeId === candidate.id;
            return <div key={candidate.id} className="aw-rd-roomrow">
                <span className="aw-rd-roomname">
                    <strong>{candidate.title || layoutNameOf(labels, candidate.layout)}</strong>
                    <small>{counts(candidate)}</small>
                </span>
                <button type="button" className="ds-btn sm" aria-pressed={here} disabled={here} onClick={() => rooms.choose(candidate.id)}>
                    {here ? labels.meetingHere : labels.meetHere}
                </button>
            </div>;
        })}
    </section>;
}

/** A layout to start from. */
export function PresetsSection({ design, labels, applyPreset }: { design: CanvasRoomDesign; labels: RoomDesignerLabels; applyPreset(layout: RoomLayoutId): void }) {
    // A layout replaces every piece, and a locked one may not be deleted.
    const locked = lockedRoomPieces(design).size > 0;
    return <section className="aw-rd-sect">
        <h4>{labels.presets}</h4>
        <div className="aw-rd-tiles">
            {ROOM_LAYOUT_PRESETS.map((preset) => <button key={preset.id} type="button" className="aw-rd-tile" aria-pressed={design.layout === preset.id} disabled={locked}
                onClick={() => applyPreset(preset.id)}>{labels.layout[preset.id]}</button>)}
        </div>
        <p className="aw-rd-hint">{locked ? labels.presetsLocked : labels.presetHint}</p>
    </section>;
}

/** Furniture to add; `children` is what stands under it, about a 3D model of one's own. */
export function FurnitureSection({ designer, labels, children }: { designer: Pick<FurnitureDesigner, 'add'>; labels: RoomDesignerLabels; children?: ReactNode }) {
    return <section className="aw-rd-sect">
        <h4>{labels.furniture}</h4>
        <div className="aw-rd-tiles">
            {FURNITURE_TILES.map((kind) => <button key={kind} type="button" className="aw-rd-tile" data-testid={`room-add-${kind}`}
                onClick={() => designer.add(kind)}>{labels.kind[kind]}</button>)}
        </div>
        {children}
    </section>;
}

/** The size and the colours of the walls and the floor. */
export function WallsAndFloorSection({ design, designer, palette, labels }: {
    design: CanvasRoomDesign; designer: Pick<FurnitureDesigner, 'resizeFloor' | 'editRoom'>; palette: RoomPalette; labels: RoomDesignerLabels;
}) {
    const { floor, wall } = design;
    return <section className="aw-rd-sect">
        <h4>{labels.room}</h4>
        <NumberField label={labels.floorWidth} min={6} max={60} step={0.5} value={floor.width} onCommit={(width) => designer.resizeFloor({ width })} />
        <NumberField label={labels.floorDepth} min={6} max={60} step={0.5} value={floor.depth} onCommit={(depth) => designer.resizeFloor({ depth })} />
        <NumberField label={labels.wallHeight} min={2.4} max={10} step={0.1} value={wall.height} onCommit={(height) => designer.editRoom((current) => resizeRoomWalls(current, height))} />
        <label className="aw-rd-field"><span>{labels.floorColor}</span>
            <input type="color" value={hexColor(floor.color ?? palette.floor)} onChange={(event) => { const color = event.target.value; designer.editRoom((current) => updateRoomFloor(current, { color })); }} /></label>
        <label className="aw-rd-field"><span>{labels.wallColor}</span>
            <input type="color" value={hexColor(wall.color ?? palette.wall)} onChange={(event) => { const color = event.target.value; designer.editRoom((current) => updateRoomWall(current, { color })); }} /></label>
        {(floor.color || wall.color) && <button type="button" className="ds-btn sm"
            onClick={() => designer.editRoom((current) => updateRoomWall(updateRoomFloor(current, { color: undefined }), { color: undefined }))}>{labels.resetColors}</button>}
    </section>;
}

/** The pinned footer: Sell, Download, and Upload, which the rail hands in (`upload` is its button, `children` what stands under it). */
export function ShareFooter({ design, name, labels, ports, upload, children }: {
    design: CanvasRoomDesign; name: string; labels: RoomDesignerLabels; ports: Pick<RoomDesignerPorts, 'sell' | 'download'>; upload: ReactNode; children: ReactNode;
}) {
    return <section className="aw-rd-sect aw-rd-foot" data-testid="room-designer-share">
        <h4>{labels.share}</h4>
        {ports.sell
            ? <><button type="button" className="ds-btn sm primary" onClick={() => ports.sell?.(design)}>{labels.sell}</button><p className="aw-rd-hint">{labels.sellHint}</p></>
            : <p className="aw-rd-hint">{labels.saveFirst}</p>}
        <div className="aw-rd-row">
            <button type="button" className="ds-btn sm" onClick={() => ports.download(design, roomFileName(name))}>{labels.download}</button>
            {upload}
        </div>
        {children}
    </section>;
}
