/**
 * THE ROOM DESIGNER — the World's Room design tab (mockup M:773, M:859, M:3969-3990), ONE component for the web canvas and the
 * VS Code World. Sections in the mockup's order: the rooms (what this room holds), a layout to start from, furniture to add (or a
 * model of one's own), the picked piece, the walls and floor; then the pinned footer: Sell, Download, Upload.
 *
 * Host-agnostic by contract (`roomDesignerTypes.ts`): the words are labels, and storing a file, saving a download, opening a
 * design and selling are ports. Every edit goes through the host's ONE writer (`change`), the same one the World's Design mode uses.
 */

import { useRef, useState } from 'react';
import {
    ROOM_DESIGN_FILE_MAX_BYTES, ROOM_FURNITURE_KINDS, ROOM_LAYOUT_PRESETS, canvasRoomDesignFrom, isRoomDesignDocument, isRoomDesignReadOnly, isRoomLayoutId,
    meshFormatFromFileName, roomDesignSummary,
    updateRoomFloor, updateRoomWall, type CanvasRoomDesign, type RoomFurnitureKind, type RoomLayoutId,
} from '@builderforce/creation-canvas-contract';
import { hexColor } from '@builderforce/design-system/tokens';
import type { RoomPalette } from '@builderforce/stage3d';
import { RoomPieceInspector } from './RoomPieceInspector';
import { useFurnitureDesigner } from './useFurnitureDesigner';
import type { RoomDesignerLabels, RoomDesignerPorts, RoomDesignerRooms, RoomPieceSelection } from './roomDesignerTypes';
import '../dsButton.css';
import './roomDesigner.css';

/** Everything a person can place by pressing a tile. An uploaded model has its own button. */
const FURNITURE_TILES: readonly RoomFurnitureKind[] = ROOM_FURNITURE_KINDS.filter((kind) => kind !== 'model');
const MODEL_ACCEPT = '.stl,.obj,.gltf,.glb,.step,.stp';

function numberIn(value: string, min: number, max: number): number | null {
    const n = Number.parseFloat(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
}

/** A design read from an uploaded file, or null when it is not a room (the contract's ONE predicate, `isRoomDesignDocument`). */
export function roomDesignFromUpload(parsed: unknown): CanvasRoomDesign | null {
    return isRoomDesignDocument(parsed) ? canvasRoomDesignFrom(parsed) : null;
}

/** The `.room.json` name for a room titled `title`. */
export function roomFileName(title: string): string {
    return `${title.replace(/[^\w-]+/g, '-').toLowerCase() || 'room'}.room.json`;
}

export interface RoomDesignerRailProps {
    design: CanvasRoomDesign;
    /** The host's ONE room writer. */
    change(next: CanvasRoomDesign): void;
    applyPreset(layout: RoomLayoutId): void;
    /** The room's name (its download's file name). Absent ⇒ its layout's name. */
    title?: string | undefined;
    /** Absent ⇒ the one HQ room, nothing to switch between. */
    rooms?: RoomDesignerRooms | undefined;
    selection: RoomPieceSelection;
    palette: RoomPalette;
    labels: RoomDesignerLabels;
    ports: RoomDesignerPorts;
}

export function RoomDesignerRail({ design, change, applyPreset, title, rooms, selection, palette, labels, ports }: RoomDesignerRailProps) {
    const modelInput = useRef<HTMLInputElement>(null);
    const designInput = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const designer = useFurnitureDesigner(design, change, selection);
    const summary = roomDesignSummary(design);
    const layoutName = (layout: string) => labels.layout[isRoomLayoutId(layout) ? layout : 'custom'];
    const counts = (seats: number, pieces: number, area: number) => labels.summary({ seats, pieces, area: Math.round(area) });

    const uploadModel = async (file: File) => {
        setError(null);
        const format = meshFormatFromFileName(file.name);
        if (!format) { setError(labels.refusal['unsupported-format']); return; }
        setBusy(true);
        const url = await ports.upload(file);
        setBusy(false);
        // `add` starts from the latest design, so an edit made while the model uploaded is kept.
        if (url) designer.add('model', { model: { url, format } });
        else setError(labels.uploadFailed);
    };
    const takeDesign = (parsed: unknown) => {
        const next = roomDesignFromUpload(parsed);
        if (!next) setError(labels.uploadDesignFailed);
        // Taking it would write back only the part of it this version understands.
        else if (isRoomDesignReadOnly(next)) setError(labels.newerVersion);
        else change(next);
    };
    const uploadDesign = async (file: File) => {
        setError(null);
        // Never read a file bigger than any room could be into memory.
        if (file.size > ROOM_DESIGN_FILE_MAX_BYTES) { setError(labels.uploadDesignTooBig); return; }
        try { takeDesign(JSON.parse(await file.text())); } catch { setError(labels.uploadDesignFailed); }
    };
    const openDesign = async () => {
        setError(null);
        if (!ports.openDesign) { designInput.current?.click(); return; }
        try {
            const parsed = await ports.openDesign();
            if (parsed !== null) takeDesign(parsed);
        } catch { setError(labels.uploadDesignFailed); }
    };

    const roomsSection = <section className="aw-rd-sect">
        <h4>{labels.rooms}</h4>
        <p className="aw-rd-status" role="status">{counts(summary.seats, summary.pieces, summary.area)}</p>
        {rooms && rooms.list.length === 0 && <p className="aw-rd-hint">{labels.standupNote}</p>}
        {rooms && rooms.list.length > 1 && rooms.list.map((candidate) => {
            const here = rooms.activeId === candidate.id;
            return <div key={candidate.id} className="aw-rd-roomrow">
                <span className="aw-rd-roomname">
                    <strong>{candidate.title || layoutName(candidate.layout)}</strong>
                    <small>{counts(candidate.seats, candidate.pieces, candidate.area)}</small>
                </span>
                <button type="button" className="ds-btn sm" aria-pressed={here} disabled={here} onClick={() => rooms.choose(candidate.id)}>
                    {here ? labels.meetingHere : labels.meetHere}
                </button>
            </div>;
        })}
    </section>;
    // Another room can still be chosen; this one can only be looked at.
    if (isRoomDesignReadOnly(design)) return <aside className="aw-rd" aria-label={labels.rail} data-testid="room-designer">
        <div className="aw-rd-scroll">
            {roomsSection}
            <section className="aw-rd-sect"><p className="aw-rd-hint" data-testid="room-designer-newer">{labels.newerVersion}</p></section>
        </div>
    </aside>;

    return <aside className="aw-rd" aria-label={labels.rail} data-testid="room-designer">
        <div className="aw-rd-scroll">
            {roomsSection}

            <section className="aw-rd-sect">
                <h4>{labels.presets}</h4>
                <div className="aw-rd-tiles">
                    {ROOM_LAYOUT_PRESETS.map((preset) => <button key={preset.id} type="button" className="aw-rd-tile" aria-pressed={design.layout === preset.id}
                        onClick={() => applyPreset(preset.id)}>{labels.layout[preset.id]}</button>)}
                </div>
                <p className="aw-rd-hint">{labels.presetHint}</p>
            </section>

            <section className="aw-rd-sect">
                <h4>{labels.furniture}</h4>
                <div className="aw-rd-tiles">
                    {FURNITURE_TILES.map((kind) => <button key={kind} type="button" className="aw-rd-tile" data-testid={`room-add-${kind}`}
                        onClick={() => designer.add(kind)}>{labels.kind[kind]}</button>)}
                </div>
                <button type="button" className="ds-btn sm" disabled={busy} onClick={() => modelInput.current?.click()}>{busy ? labels.uploading : labels.uploadModel}</button>
                <p className="aw-rd-hint">{labels.uploadModelHint}</p>
                <input ref={modelInput} className="aw-rd-file" type="file" accept={MODEL_ACCEPT} aria-label={labels.uploadModel}
                    onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadModel(file); }} />
            </section>

            <section className="aw-rd-sect">
                <h4>{labels.selected}</h4>
                <RoomPieceInspector designer={designer} design={design} view={selection.view} palette={palette} labels={labels} ports={ports} />
            </section>

            <section className="aw-rd-sect">
                <h4>{labels.room}</h4>
                <label className="aw-rd-field"><span>{labels.floorWidth}</span>
                    <input type="number" min={6} max={60} step={0.5} value={design.floor.width}
                        onChange={(event) => { const n = numberIn(event.target.value, 6, 60); if (n !== null) designer.resizeFloor({ width: n }); }} /></label>
                <label className="aw-rd-field"><span>{labels.floorDepth}</span>
                    <input type="number" min={6} max={60} step={0.5} value={design.floor.depth}
                        onChange={(event) => { const n = numberIn(event.target.value, 6, 60); if (n !== null) designer.resizeFloor({ depth: n }); }} /></label>
                <label className="aw-rd-field"><span>{labels.wallHeight}</span>
                    <input type="number" min={2.4} max={10} step={0.1} value={design.wall.height}
                        onChange={(event) => { const n = numberIn(event.target.value, 2.4, 10); if (n !== null) designer.editRoom((current) => updateRoomWall(current, { height: n })); }} /></label>
                <label className="aw-rd-field"><span>{labels.floorColor}</span>
                    <input type="color" value={hexColor(design.floor.color ?? palette.floor)} onChange={(event) => { const color = event.target.value; designer.editRoom((current) => updateRoomFloor(current, { color })); }} /></label>
                <label className="aw-rd-field"><span>{labels.wallColor}</span>
                    <input type="color" value={hexColor(design.wall.color ?? palette.wall)} onChange={(event) => { const color = event.target.value; designer.editRoom((current) => updateRoomWall(current, { color })); }} /></label>
                {(design.floor.color || design.wall.color) && <button type="button" className="ds-btn sm"
                    onClick={() => designer.editRoom((current) => updateRoomWall(updateRoomFloor(current, { color: undefined }), { color: undefined }))}>{labels.resetColors}</button>}
            </section>
        </div>

        <section className="aw-rd-sect aw-rd-foot" data-testid="room-designer-share">
            <h4>{labels.share}</h4>
            {ports.sell
                ? <><button type="button" className="ds-btn sm primary" onClick={() => ports.sell?.(design)}>{labels.sell}</button><p className="aw-rd-hint">{labels.sellHint}</p></>
                : <p className="aw-rd-hint">{labels.saveFirst}</p>}
            <div className="aw-rd-row">
                <button type="button" className="ds-btn sm" onClick={() => ports.download(design, roomFileName(title || layoutName(design.layout)))}>{labels.download}</button>
                <button type="button" className="ds-btn sm" onClick={() => void openDesign()}>{labels.uploadDesign}</button>
            </div>
            <input ref={designInput} className="aw-rd-file" type="file" accept="application/json,.json" aria-label={labels.uploadDesign}
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadDesign(file); }} />
            {error && <p className="aw-rd-error" role="alert">{error}</p>}
        </section>
    </aside>;
}
