/**
 * THE ROOM DESIGNER'S CONTRACT — what a host hands the ONE Room design tab (`RoomDesignerRail`), the same in the web canvas and
 * in the VS Code World (mockup M:773, M:859, M:3969-3990: presets, furniture, uploaded models, walls and floor, Download / Upload
 * `.room.json`, Sell). The rail is host-agnostic: its words are labels the host translates, and everything that leaves the page
 * (storing a file, saving a download, selling) is a port the host implements in its own way.
 */

import type { CanvasRoomDesign, RoomBindingKind, RoomFurnitureKind, RoomLayoutId, WorldLayout } from '@builderforce/creation-canvas-contract';
import type { ReadModelFile } from '@builderforce/stage3d';
import type { WorldArranger } from '../stage/world/worldFile/arrangement';
import type { AgentWorldCopy } from '../viewSpec/agentWorldCopyTypes';
import type { AgentWorldRow } from '../viewSpec/agentWorldTypes';
import type { WorldSessions } from '../viewSpec/sessions/worldSessions';
import type { WorldEditing } from '../viewSpec/worldEditing';
import type { WorldTown } from '../viewSpec/worldTowns';
import type { RoomStructureLabels } from './roomStructureLabels';
import type { RoomView } from './roomView';

/** Every word the rail and its Selected section show. The host's catalog (web) or label bundle (VS Code) fills them. */
export interface RoomDesignerLabels extends RoomStructureLabels {
    rail: string;
    rooms: string;
    /** "{seats} seats · {pieces} pieces · {area} m²", in the host's plural rules. */
    summary: (counts: { seats: number; pieces: number; area: number }) => string;
    standupNote: string;
    meetHere: string;
    meetingHere: string;
    presets: string;
    presetHint: string;
    layout: Record<RoomLayoutId | 'custom', string>;
    furniture: string;
    kind: Record<RoomFurnitureKind, string>;
    uploadModel: string;
    uploadModelHint: string;
    uploading: string;
    uploadFailed: string;
    /** There is no workspace to keep the file in (`UploadNeedsAccount`). */
    uploadNeedsAccount: string;
    selected: string;
    noSelection: string;
    rotateLeft: string;
    rotateRight: string;
    pieceWidth: string;
    pieceHeight: string;
    pieceDepth: string;
    color: string;
    resetColor: string;
    image: string;
    imagePlaceholder: string;
    uploadImage: string;
    clearImage: string;
    /** The typed address of a picture is not one a room may show (`roomSafeUrl`). */
    imageRefused: string;
    remove: string;
    room: string;
    floorWidth: string;
    floorDepth: string;
    wallHeight: string;
    floorColor: string;
    wallColor: string;
    resetColors: string;
    share: string;
    download: string;
    uploadDesign: string;
    uploadDesignFailed: string;
    /** The picked design file is bigger than any room could be (`ROOM_DESIGN_FILE_MAX_BYTES`). */
    uploadDesignTooBig: string;
    /** In place of the editing sections: a newer version saved this room (`isRoomDesignReadOnly`). */
    newerVersion: string;
    sell: string;
    sellHint: string;
    saveFirst: string;
}

/** Somebody or something a piece can belong to. */
export interface RoomBindingChoice { id: string; name: string }

/** The host's real people, agents, meetings and sessions. */
export interface RoomBindingLists {
    choices: Partial<Record<RoomBindingKind, readonly RoomBindingChoice[]>>;
    /** One of the lists could not be loaded. */
    incomplete?: boolean;
}

/** What stands around the office, for an export of the whole World and for the arrangement of one from a file: what the World draws. */
export interface RoomSurroundings {
    /** The host's rows, without the towns and without where people moved them. */
    places: readonly AgentWorldRow[];
    /** Rows whose title is confidential or restricted: they go into the file without a name. */
    privateIds?: ReadonlySet<string> | undefined;
    towns?: readonly WorldTown[] | undefined;
    /** Where people moved things. Absent ⇒ everything stands where it was designed. */
    layout?: WorldLayout | undefined;
    sessions?: WorldSessions | undefined;
    /** What may be done to the open session's objects. Absent ⇒ nothing. */
    editing?: Pick<WorldEditing, 'editable' | 'carried'> | undefined;
    /** Writes the arrangement of a file. Absent ⇒ the page says what the file holds, and changes nothing. */
    arrange?: WorldArranger | undefined;
    /** The World's words, for why something may not stand somewhere. Absent ⇒ English. */
    copy?: AgentWorldCopy | undefined;
}

/** What leaves the page: each host does it its own way (the web's storage and browser download; VS Code's dialogs and account). */
export interface RoomDesignerPorts {
    /** An uploaded model's bytes, for the export. Absent ⇒ the office's uploaded models are exported as plain boxes, and listed. */
    readModel?: ReadModelFile;
    /** Save an exported 3D model as `fileName` (a `.glb`). Absent ⇒ no export. */
    saveFile?(data: ArrayBuffer, fileName: string): void;
    /** Whom a piece can belong to, asked for when a piece is picked. The same function between renders. Absent ⇒ no such field. */
    bindings?(): Promise<RoomBindingLists>;
    /** Store a file the person chose (an uploaded model or a picture) and answer its URL; null when it could not be stored. Rejects with
     *  `UploadNeedsAccount` when nobody is signed in. */
    upload(file: File): Promise<string | null>;
    /** Whether an address is one of the account's own uploads. An office from a file keeps no other picture or model. Absent ⇒ it keeps all. */
    isOwnMedia?(url: string): boolean;
    /** Save the design as `fileName` (a `.room.json`). */
    download(design: CanvasRoomDesign, fileName: string): void;
    /** The host's own open dialog for a `.room.json`, answering its parsed JSON (null: cancelled). Absent ⇒ the rail's file picker. */
    openDesign?(): Promise<unknown | null>;
    /** List this room (the design as it is now) in the marketplace. Absent ⇒ the rail says what makes the room sellable. */
    sell?(design: CanvasRoomDesign): void;
}

/** One of the session's rooms, when the host has more than one (the web board's room objects). */
export interface RoomDesignerRoom {
    id: string;
    title: string;
    layout: string;
    seats: number;
    pieces: number;
    area: number;
}

/** A room that was added for an office from a file. */
export interface RoomOpened {
    id: string;
    /** Take it away again: the rooms are then as they were before, and the one in use before is in use. */
    undo(): void;
}

/** The rooms a host can switch between. Absent ⇒ the one HQ room. */
export interface RoomDesignerRooms {
    list: readonly RoomDesignerRoom[];
    activeId: string | null;
    choose(id: string): void;
    /**
     * Add an office from a file as a room of its own and meet in it, in one edit. Every other room stays in the list as it is. Throws when
     * that fails. An empty title is one the file does not give. Absent ⇒ the office takes the place of the room on show.
     */
    open?(design: CanvasRoomDesign, title: string): RoomOpened;
}

/** The host does not have the stored room: it is still being read, or, with a message in words, could not be. */
export interface RoomUnavailable { message?: string }

/** The ONE picked piece, shared with the World's Design mode (`WorldRoom.picked` / `onPick`). */
export interface RoomPieceSelection {
    id: string | null;
    select(id: string | null): void;
    /** The level and piece the World shows (`WorldRoom.view`), the same one. Absent ⇒ no Show and no Enter. */
    view?: RoomView | undefined;
}
