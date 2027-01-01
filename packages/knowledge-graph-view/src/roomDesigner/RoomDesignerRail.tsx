/**
 * THE ROOM DESIGNER — the World's Room design tab (mockup M:773, M:859, M:3969-3990), ONE component for the web canvas and the
 * VS Code World. Sections in the mockup's order: the rooms (what this room holds), a layout to start from, furniture to add (or a
 * 3D model of one's own), the picked piece, the levels and layers, the walls and floor; then the pinned footer: Sell, Download,
 * Upload. Importing and exporting a 3D file are pages of their own, in the panel's place.
 *
 * Host-agnostic by contract (`roomDesignerTypes.ts`): the words are labels, and storing a file, saving a download, opening a
 * design and selling are ports. Every edit goes through the host's ONE writer (`change`), the same one the World's Design mode uses.
 */

import { useEffect, useRef, useState } from 'react';
import {
    ROOM_DESIGN_FILE_MAX_BYTES, ROOM_FURNITURE_KINDS, ROOM_LAYOUT_PRESETS, canvasRoomDesignFrom, isRoomDesignDocument, isRoomDesignReadOnly, isRoomLayoutId,
    lockedRoomPieces, resizeRoomWalls, roomDesignSummary,
    updateRoomFloor, updateRoomWall, type CanvasRoomDesign, type RoomFurnitureKind, type RoomLayoutId,
} from '@builderforce/creation-canvas-contract';
import { IconBar } from '@builderforce/design-system/react';
import { hexColor } from '@builderforce/design-system/tokens';
import type { RoomPalette } from '@builderforce/stage3d';
import { fillTemplate } from '../template';
import { NumberField } from './NumberField';
import { RoomExportPage } from './RoomExportPage';
import { RoomImportPage } from './RoomImportPage';
import { RoomPieceInspector } from './RoomPieceInspector';
import { RoomStructureSections } from './RoomStructureSections';
import { useFurnitureDesigner } from './useFurnitureDesigner';
import { useOpenedOffice } from './useOpenedOffice';
import { useRoomStay } from './useRoomStay';
import type { RoomDesignerLabels, RoomDesignerPorts, RoomDesignerRooms, RoomPieceSelection, RoomPrevious, RoomSurroundings, RoomUnavailable } from './roomDesignerTypes';
import '../dsButton.css';
import './roomDesigner.css';

/** Everything a person can place by pressing a tile. An uploaded model has its own button. */
const FURNITURE_TILES: readonly RoomFurnitureKind[] = ROOM_FURNITURE_KINDS.filter((kind) => kind !== 'model');

/** A design read from an uploaded file, or null when it is not a room (the contract's ONE predicate, `isRoomDesignDocument`). */
export function roomDesignFromUpload(parsed: unknown): CanvasRoomDesign | null {
    return isRoomDesignDocument(parsed) ? canvasRoomDesignFrom(parsed) : null;
}

/** The `.room.json` name for a room titled `title`. */
export function roomFileName(title: string): string {
    return `${title.replace(/[^\w-]+/g, '-').toLowerCase() || 'room'}.room.json`;
}

type Page = 'import' | 'export';

/** The open page, and the keyboard back on the button that opened it once it closes. */
function useRailPage() {
    const [page, setPage] = useState<Page | null>(null);
    const rail = useRef<HTMLElement>(null);
    const from = useRef<Page | null>(null);
    useEffect(() => {
        if (page) { from.current = page; return; }
        if (from.current) rail.current?.querySelector<HTMLElement>(`[data-iconbar-item="${from.current}"]`)?.focus();
        from.current = null;
    }, [page]);
    return { page, setPage, rail, close: () => setPage(null) };
}

export interface RoomDesignerRailProps {
    design: CanvasRoomDesign;
    /** The stored room is not here, so `design` is not it: the rail says so and offers nothing to change. */
    unavailable?: RoomUnavailable | null | undefined;
    /** The host's ONE room writer. */
    change(next: CanvasRoomDesign): void;
    applyPreset(layout: RoomLayoutId): void;
    /** The room's name (its download's file name). Absent ⇒ its layout's name. */
    title?: string | undefined;
    /** Absent ⇒ the one HQ room, nothing to switch between. */
    rooms?: RoomDesignerRooms | undefined;
    /** The room a file replaced, when the host keeps it. Absent ⇒ Undo is offered until the next change (the host has an undo of its own). */
    previous?: RoomPrevious | undefined;
    selection: RoomPieceSelection;
    /** What an export of the whole World puts around the office. Absent ⇒ the office is all there is to export. */
    surroundings?: RoomSurroundings | undefined;
    palette: RoomPalette;
    labels: RoomDesignerLabels;
    ports: RoomDesignerPorts;
}

/** One rail per room: moving to another room starts it over, so nothing under way for the first lands in the second. */
export function RoomDesignerRail(props: RoomDesignerRailProps) {
    const stay = useRoomStay(props.rooms?.activeId ?? null);
    return <RoomRail key={stay} {...props} />;
}

function RoomRail({ design, unavailable, change, applyPreset, title, rooms, previous, selection, surroundings, palette, labels, ports }: RoomDesignerRailProps) {
    const designInput = useRef<HTMLInputElement>(null);
    const [error, setError] = useState<string | null>(null);
    const { page, setPage, rail, close } = useRailPage();
    const designer = useFurnitureDesigner(design, change, selection);
    const opened = useOpenedOffice(design, designer.editRoom, previous);
    const summary = roomDesignSummary(design);
    const layoutName = (layout: string) => labels.layout[isRoomLayoutId(layout) ? layout : 'custom'];
    const counts = (seats: number, pieces: number, area: number) => labels.summary({ seats, pieces, area: Math.round(area) });
    const name = title || layoutName(design.layout);
    // A layout replaces every piece, and a locked one may not be deleted.
    const presetsLocked = lockedRoomPieces(design).size > 0;

    /** The ONE way a file replaces the whole room, whatever kind of file it is: the room before it is kept, and can be brought back. */
    const replaceRoom = (next: CanvasRoomDesign, dropped: number) => { opened.take(next, dropped); selection.select(null); };
    const takeDesign = (parsed: unknown) => {
        const next = roomDesignFromUpload(parsed);
        if (!next) setError(labels.uploadDesignFailed);
        // Taking it would write back only the part of it this version understands.
        else if (isRoomDesignReadOnly(next)) setError(labels.newerVersion);
        else replaceRoom(next, 0);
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
    if (unavailable) return <aside className="aw-rd" aria-label={labels.rail} data-testid="room-designer">
        <section className="aw-rd-sect" data-testid="room-designer-unavailable">
            {unavailable.message ? <p className="aw-rd-error" role="alert">{unavailable.message}</p> : <p className="aw-rd-status" role="status">{labels.importReading}</p>}
        </section>
    </aside>;
    // Another room can still be chosen; this one can only be looked at.
    if (isRoomDesignReadOnly(design)) return <aside className="aw-rd" aria-label={labels.rail} data-testid="room-designer">
        <div className="aw-rd-scroll">
            {roomsSection}
            <section className="aw-rd-sect"><p className="aw-rd-hint" data-testid="room-designer-newer">{labels.newerVersion}</p></section>
        </div>
    </aside>;

    if (page) return <aside ref={rail} className="aw-rd" aria-label={labels.rail} data-testid="room-designer">
        {page === 'import'
            ? <RoomImportPage designer={designer} palette={palette} labels={labels} ports={ports} onClose={close}
                onOpened={(office, dropped) => { replaceRoom(office, dropped); close(); }} />
            : <RoomExportPage design={design} title={name} picked={designer.selected?.id ?? null} surroundings={surroundings} palette={palette} labels={labels} ports={ports} onClose={close} />}
    </aside>;

    return <aside ref={rail} className="aw-rd" aria-label={labels.rail} data-testid="room-designer">
        <div className="aw-rd-scroll">
            {opened.notice && <section className="aw-rd-sect aw-rd-notice" role="status">
                <p>{opened.notice.fresh ? labels.importOpened : labels.previousKept}</p>
                {opened.notice.dropped > 0 && <p>{fillTemplate(labels.importDropped, { n: opened.notice.dropped })}</p>}
                <div className="aw-rd-row">
                    <button type="button" className="ds-btn sm" onClick={opened.undo}>{labels.undo}</button>
                    {opened.forget && <button type="button" className="ds-btn sm" onClick={opened.forget}>{labels.previousForget}</button>}
                </div>
            </section>}
            {roomsSection}

            <section className="aw-rd-sect">
                <h4>{labels.presets}</h4>
                <div className="aw-rd-tiles">
                    {ROOM_LAYOUT_PRESETS.map((preset) => <button key={preset.id} type="button" className="aw-rd-tile" aria-pressed={design.layout === preset.id} disabled={presetsLocked}
                        onClick={() => applyPreset(preset.id)}>{labels.layout[preset.id]}</button>)}
                </div>
                <p className="aw-rd-hint">{presetsLocked ? labels.presetsLocked : labels.presetHint}</p>
            </section>

            <section className="aw-rd-sect">
                <h4>{labels.furniture}</h4>
                <div className="aw-rd-tiles">
                    {FURNITURE_TILES.map((kind) => <button key={kind} type="button" className="aw-rd-tile" data-testid={`room-add-${kind}`}
                        onClick={() => designer.add(kind)}>{labels.kind[kind]}</button>)}
                </div>
                <h4>{labels.models}</h4>
                <IconBar className="aw-rd-icons" mode="actions" label={labels.models} value={null} onPick={(id) => setPage(id as Page)} items={[
                    { id: 'import', label: labels.uploadModel, icon: 'three-d' },
                    ...(ports.saveFile ? [{ id: 'export', label: labels.exportModel, icon: 'download' }] : []),
                ]} />
            </section>

            <section className="aw-rd-sect">
                <h4>{labels.selected}</h4>
                <RoomPieceInspector designer={designer} design={design} view={selection.view} palette={palette} labels={labels} ports={ports} />
            </section>

            <RoomStructureSections design={design} designer={designer} view={selection.view} labels={labels} />

            <section className="aw-rd-sect">
                <h4>{labels.room}</h4>
                <NumberField label={labels.floorWidth} min={6} max={60} step={0.5} value={design.floor.width} onCommit={(width) => designer.resizeFloor({ width })} />
                <NumberField label={labels.floorDepth} min={6} max={60} step={0.5} value={design.floor.depth} onCommit={(depth) => designer.resizeFloor({ depth })} />
                <NumberField label={labels.wallHeight} min={2.4} max={10} step={0.1} value={design.wall.height} onCommit={(height) => designer.editRoom((current) => resizeRoomWalls(current, height))} />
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
                <button type="button" className="ds-btn sm" onClick={() => ports.download(design, roomFileName(name))}>{labels.download}</button>
                <button type="button" className="ds-btn sm" onClick={() => void openDesign()}>{labels.uploadDesign}</button>
            </div>
            <input ref={designInput} className="aw-rd-file" type="file" accept="application/json,.json" aria-label={labels.uploadDesign}
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadDesign(file); }} />
            {error && <p className="aw-rd-error" role="alert">{error}</p>}
        </section>
    </aside>;
}
