/**
 * THE ROOM DESIGNER — the World's Room design tab (mockup M:773, M:859, M:3969-3990), ONE component for the web canvas and the
 * VS Code World. Sections in the mockup's order (`RoomRailSections.tsx`): the rooms (what this room holds), a layout to start from,
 * furniture to add (or a 3D model of one's own), the picked piece, the levels and layers, the walls and floor; then the pinned footer:
 * Sell, Download, Upload. Importing and exporting a 3D file are pages of their own, in the panel's place.
 *
 * Host-agnostic by contract (`roomDesignerTypes.ts`): the words are labels, and storing a file, saving a download, opening a
 * design and selling are ports. Every edit goes through the host's ONE writer (`change`), the same one the World's Design mode uses.
 */

import { useEffect, useRef, useState, type Dispatch, type ReactNode, type Ref, type SetStateAction } from 'react';
import { isRoomDesignReadOnly, type CanvasRoomDesign, type RoomLayoutId } from '@builderforce/creation-canvas-contract';
import { IconBar } from '@builderforce/design-system/react';
import type { RoomPalette } from '@builderforce/stage3d';
import { RailAnswer } from './railParts';
import { RoomExportPage } from './RoomExportPage';
import { RoomImportPage } from './RoomImportPage';
import { RoomPieceInspector } from './RoomPieceInspector';
import { FurnitureSection, OpenedNotice, PresetsSection, RoomsSection, ShareFooter, WallsAndFloorSection, layoutNameOf } from './RoomRailSections';
import { RoomStructureSections } from './RoomStructureSections';
import { useFurnitureDesigner } from './useFurnitureDesigner';
import { useOfficeFiles } from './useOfficeFiles';
import { useOpenedOffice, type OpenedOffice } from './useOpenedOffice';
import { useRailWork, type RailWork } from './useRailWork';
import { useRoomStay } from './useRoomStay';
import type { RoomDesignerLabels, RoomDesignerPorts, RoomDesignerRooms, RoomPieceSelection, RoomSurroundings, RoomUnavailable } from './roomDesignerTypes';
import '../dsButton.css';
import './roomDesigner.css';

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
    /** What an export of the whole World puts around the office, and what a World file arranges. Absent ⇒ there is only the office. */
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

function Rail({ railRef, labels, children }: { railRef?: Ref<HTMLElement>; labels: RoomDesignerLabels; children: ReactNode }) {
    return <aside ref={railRef} className="aw-rd" aria-label={labels.rail} data-testid="room-designer">{children}</aside>;
}

/** There is no room to show: why, or that it is still being read. */
function UnavailableSection({ message, labels }: RoomUnavailable & { labels: RoomDesignerLabels }) {
    return <section className="aw-rd-sect" data-testid="room-designer-unavailable">
        {message ? <p className="aw-rd-error" role="alert">{message}</p> : <p className="aw-rd-status" role="status">{labels.importReading}</p>}
    </section>;
}

interface RoomRailProps extends RoomDesignerRailProps {
    work: RailWork;
    opened: OpenedOffice | null;
    setOpened: Dispatch<SetStateAction<OpenedOffice | null>>;
}

function RoomRail({ design, unavailable, change, applyPreset, title, rooms, selection, surroundings, palette, labels, ports, modelFiles = true, work, ...held }: RoomRailProps) {
    const designInput = useRef<HTMLInputElement>(null);
    const opensAnywhere = rooms?.open !== undefined;
    const { page, setPage, rail, close } = useRailPage();
    const designer = useFurnitureDesigner(design, change, selection);
    const opened = useOpenedOffice({ design, rooms, editRoom: designer.editRoom, ...held });
    const files = useOfficeFiles({ work, opened, opensAnywhere, labels, ports });
    /** The address of the model that was placed last. */
    const [placed, setPlaced] = useState<string | null>(null);
    if (unavailable) return <Rail labels={labels}><UnavailableSection {...unavailable} labels={labels} /></Rail>;

    const name = title || layoutNameOf(labels, design.layout);
    const readOnly = isRoomDesignReadOnly(design);
    if (page === 'import') return <Rail railRef={rail} labels={labels}>
        <RoomImportPage designer={designer} surroundings={surroundings} palette={palette} labels={labels} ports={ports} locked={readOnly} opensAnywhere={opensAnywhere} follow={work.follow} onFailed={work.tell} onClose={close}
            onPlaced={(url) => { setPlaced(url); close(); }} onOpened={(office, dropped, fileName) => { files.openOffice(office, dropped, fileName); close(); }} />
    </Rail>;
    if (page === 'export' && !readOnly) return <Rail railRef={rail} labels={labels}>
        <RoomExportPage design={design} title={name} picked={designer.selected?.id ?? null} surroundings={surroundings} palette={palette} labels={labels} ports={ports} onClose={close} />
    </Rail>;

    const fileIcons = modelFiles && <IconBar className="aw-rd-icons" mode="actions" label={labels.models} value={null} onPick={(id) => setPage(id as Page)} items={[
        { id: 'import', label: labels.uploadModel, icon: 'three-d' },
        ...(ports.saveFile && !readOnly ? [{ id: 'export', label: labels.exportModel, icon: 'download' }] : []),
    ]} />;
    const uploadButton = <button type="button" className="ds-btn sm" onClick={() => void files.openDesign(() => designInput.current?.click())}>{labels.uploadDesign}</button>;
    const problem = work.error && <p className="aw-rd-error" role="alert">{work.error}</p>;
    const uploadInput = <>
        <input ref={designInput} className="aw-rd-file" type="file" accept="application/json,.json" aria-label={labels.uploadDesign}
            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void files.uploadDesign(file); }} />
        {problem}
    </>;
    const roomsSection = <RoomsSection design={design} rooms={rooms} labels={labels} />;

    // This one can only be looked at. Another can be chosen, and one from a file opens where it is not written over this one.
    if (readOnly) return <Rail railRef={rail} labels={labels}>
        <div className="aw-rd-scroll">
            {roomsSection}
            <section className="aw-rd-sect">
                <p className="aw-rd-hint" data-testid="room-designer-newer">{labels.newerVersion}</p>
                {opensAnywhere ? <>{fileIcons}<div className="aw-rd-row">{uploadButton}</div>{uploadInput}</> : problem}
            </section>
        </div>
    </Rail>;

    return <Rail railRef={rail} labels={labels}>
        <div className="aw-rd-scroll">
            {opened.notice && <OpenedNotice notice={opened.notice} labels={labels} onUndo={files.undo} />}
            {roomsSection}
            <PresetsSection design={design} labels={labels} applyPreset={applyPreset} />
            <FurnitureSection designer={designer} labels={labels}>
                {modelFiles && <h4>{labels.models}</h4>}
                {fileIcons}
                {/* Until another piece is picked, or this one is undone. */}
                {placed !== null && designer.selected?.model?.url === placed && <RailAnswer>{labels.importPlaced}</RailAnswer>}
            </FurnitureSection>
            <section className="aw-rd-sect">
                <h4>{labels.selected}</h4>
                <RoomPieceInspector designer={designer} design={design} view={selection.view} palette={palette} labels={labels} ports={ports} />
            </section>
            <RoomStructureSections design={design} designer={designer} view={selection.view} labels={labels} />
            <WallsAndFloorSection design={design} designer={designer} palette={palette} labels={labels} />
        </div>
        <ShareFooter design={design} name={name} labels={labels} ports={ports} upload={uploadButton}>{uploadInput}</ShareFooter>
    </Rail>;
}
