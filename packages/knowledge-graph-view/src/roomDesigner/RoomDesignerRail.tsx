/**
 * THE ROOM DESIGNER — the World's Room design tab (mockup M:773, M:859, M:3969-3990), ONE component for the web canvas and the
 * VS Code World. Sections in the mockup's order: the rooms (what this room holds), a layout to start from, furniture to add (or a
 * 3D model of one's own), the picked piece, the levels and layers, the walls and floor; then the pinned footer: Sell, Download,
 * Upload. Importing and exporting a 3D file are pages of their own, in the panel's place.
 *
 * Host-agnostic by contract (`roomDesignerTypes.ts`): the words are labels, and storing a file, saving a download, opening a
 * design and selling are ports. Every edit goes through the host's ONE writer (`change`), the same one the World's Design mode uses.
 */

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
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
import { RailAnswer } from './railParts';
import { RoomExportPage } from './RoomExportPage';
import { RoomImportPage } from './RoomImportPage';
import { RoomPieceInspector } from './RoomPieceInspector';
import { RoomStructureSections } from './RoomStructureSections';
import { useFurnitureDesigner } from './useFurnitureDesigner';
import { useOpenedOffice, type OpenedOffice } from './useOpenedOffice';
import { useRailWork, type RailWork } from './useRailWork';
import { useGoneSignal, useRoomStay } from './useRoomStay';
import type { RoomDesignerLabels, RoomDesignerPorts, RoomDesignerRooms, RoomPieceSelection, RoomSurroundings, RoomUnavailable } from './roomDesignerTypes';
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
    selection: RoomPieceSelection;
    /** What an export of the whole World puts around the office. Absent ⇒ the office is all there is to export. */
    surroundings?: RoomSurroundings | undefined;
    palette: RoomPalette;
    labels: RoomDesignerLabels;
    ports: RoomDesignerPorts;
    /** Whether 3D model files can be imported and exported here. Absent ⇒ they can. */
    modelFiles?: boolean;
}

/**
 * One rail per room: moving to another room starts it over, so nothing under way for the first lands in the second. An office that is being
 * opened is for neither, as it becomes a room of its own: it opens all the same.
 */
export function RoomDesignerRail(props: RoomDesignerRailProps) {
    const stay = useRoomStay(props.rooms?.activeId ?? null);
    const [opened, setOpened] = useState<OpenedOffice | null>(null);
    const work = useRailWork(props, stay);
    return <RoomRail key={stay} {...props} work={work} opened={opened} setOpened={setOpened} />;
}

interface RoomRailProps extends RoomDesignerRailProps {
    work: RailWork;
    opened: OpenedOffice | null;
    setOpened: Dispatch<SetStateAction<OpenedOffice | null>>;
}

function RoomRail({ design, unavailable, change, applyPreset, title, rooms, selection, surroundings, palette, labels, ports, modelFiles = true, work, ...held }: RoomRailProps) {
    const designInput = useRef<HTMLInputElement>(null);
    /** This room's rail is gone, as another room or none is on show. */
    const gone = useGoneSignal();
    const { error, tell: setError, latest, follow } = work;
    /** An office from a file becomes a room of its own, so which room is on show does not matter to it. */
    const opensAnywhere = rooms?.open !== undefined;
    const { page, setPage, rail, close } = useRailPage();
    const designer = useFurnitureDesigner(design, change, selection);
    const opened = useOpenedOffice({ design, rooms, editRoom: designer.editRoom, ...held });
    /** The address of the model that was placed last. */
    const [placed, setPlaced] = useState<string | null>(null);
    const summary = roomDesignSummary(design);
    const layoutName = (layout: string) => labels.layout[isRoomLayoutId(layout) ? layout : 'custom'];
    const counts = (seats: number, pieces: number, area: number) => labels.summary({ seats, pieces, area: Math.round(area) });
    const name = title || layoutName(design.layout);
    // A layout replaces every piece, and a locked one may not be deleted.
    const presetsLocked = lockedRoomPieces(design).size > 0;

    /** Move on to another room. A fault of the host's writer is told: the person would else wait for a room that never comes. */
    const replacing = (put: () => void) => {
        setError(null);
        try {
            put();
        } catch (reason) {
            console.error('[room] the office could not be opened', reason);
            setError(labels.replaceFailed);
        }
    };
    /** The ONE way an office from a file opens, whatever kind of file it is: Undo takes it away again until the next change. */
    const openOffice = (next: CanvasRoomDesign, dropped: number, fileName: string) => {
        const now = latest.current;
        // The host took its rooms away meanwhile. There is only the room this rail was for, and that one is not on show.
        if (gone.current.signal.aborted && !now.rooms?.open) setError(fillTemplate(labels.importLeft, { name: fileName }));
        else replacing(() => { opened.take(next, dropped, fileName, now.rooms); now.selection.select(null); });
    };
    const takeDesign = (parsed: unknown, fileName: string) => {
        const next = roomDesignFromUpload(parsed);
        if (!next) setError(labels.uploadDesignFailed);
        // Taking it would write back only the part of it this version understands.
        else if (isRoomDesignReadOnly(next)) setError(labels.newerVersion);
        else openOffice(next, 0, fileName);
    };
    /** Take the design `read` answers with; null is a person who chose none. */
    const readDesign = async (read: () => Promise<unknown>, fileName = '') => {
        const { signal, done } = follow(gone.current.signal, fileName, opensAnywhere);
        let parsed: unknown;
        try {
            parsed = await read();
        } catch (reason) {
            console.error('[room] the room design could not be read', reason);
            if (!signal.aborted) setError(labels.uploadDesignFailed);
            return;
        } finally {
            done();
        }
        if (parsed !== null && !signal.aborted) takeDesign(parsed, fileName);
    };
    const uploadDesign = async (file: File) => {
        setError(null);
        // Never read a file bigger than any room could be into memory.
        if (file.size > ROOM_DESIGN_FILE_MAX_BYTES) { setError(labels.uploadDesignTooBig); return; }
        // A file that holds only `null` was chosen all the same, and is no room.
        await readDesign(async () => (JSON.parse(await file.text()) as unknown) ?? {}, file.name);
    };
    const openDesign = async () => {
        setError(null);
        if (!ports.openDesign) { designInput.current?.click(); return; }
        await readDesign(async () => ports.openDesign?.());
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
    const readOnly = isRoomDesignReadOnly(design);
    const fileIcons = modelFiles && <IconBar className="aw-rd-icons" mode="actions" label={labels.models} value={null} onPick={(id) => setPage(id as Page)} items={[
        { id: 'import', label: labels.uploadModel, icon: 'three-d' },
        ...(ports.saveFile && !readOnly ? [{ id: 'export', label: labels.exportModel, icon: 'download' }] : []),
    ]} />;
    const uploadButton = <button type="button" className="ds-btn sm" onClick={() => void openDesign()}>{labels.uploadDesign}</button>;
    const problem = error && <p className="aw-rd-error" role="alert">{error}</p>;
    const uploadInput = <>
        <input ref={designInput} className="aw-rd-file" type="file" accept="application/json,.json" aria-label={labels.uploadDesign}
            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadDesign(file); }} />
        {problem}
    </>;

    if (page && !(readOnly && page === 'export')) return <aside ref={rail} className="aw-rd" aria-label={labels.rail} data-testid="room-designer">
        {page === 'import'
            ? <RoomImportPage designer={designer} palette={palette} labels={labels} ports={ports} locked={readOnly} opensAnywhere={opensAnywhere} follow={follow} onFailed={setError} onClose={close}
                onPlaced={(url) => { setPlaced(url); close(); }} onOpened={(office, dropped, fileName) => { openOffice(office, dropped, fileName); close(); }} />
            : <RoomExportPage design={design} title={name} picked={designer.selected?.id ?? null} surroundings={surroundings} palette={palette} labels={labels} ports={ports} onClose={close} />}
    </aside>;

    // This one can only be looked at. Another can be chosen, and one from a file opens where it is not written over this one.
    if (readOnly) return <aside ref={rail} className="aw-rd" aria-label={labels.rail} data-testid="room-designer">
        <div className="aw-rd-scroll">
            {roomsSection}
            <section className="aw-rd-sect">
                <p className="aw-rd-hint" data-testid="room-designer-newer">{labels.newerVersion}</p>
                {opensAnywhere ? <>{fileIcons}<div className="aw-rd-row">{uploadButton}</div>{uploadInput}</> : problem}
            </section>
        </div>
    </aside>;

    return <aside ref={rail} className="aw-rd" aria-label={labels.rail} data-testid="room-designer">
        <div className="aw-rd-scroll">
            {opened.notice && <section className="aw-rd-sect aw-rd-notice" role="status">
                <p>{labels.importOpened}</p>
                {opened.notice.kept && <p>{labels.importBefore}</p>}
                {opened.notice.dropped > 0 && <p>{fillTemplate(labels.importDropped, { n: opened.notice.dropped })}</p>}
                <div className="aw-rd-row">
                    <button type="button" className="ds-btn sm" onClick={() => replacing(opened.undo)}>{labels.undo}</button>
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
                {modelFiles && <h4>{labels.models}</h4>}
                {fileIcons}
                {/* Until another piece is picked, or this one is undone. */}
                {placed !== null && designer.selected?.model?.url === placed && <RailAnswer>{labels.importPlaced}</RailAnswer>}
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
                {uploadButton}
            </div>
            {uploadInput}
        </section>
    </aside>;
}
