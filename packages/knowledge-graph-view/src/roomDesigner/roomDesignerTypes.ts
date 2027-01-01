/**
 * THE ROOM DESIGNER'S CONTRACT — what a host hands the ONE Room design tab (`RoomDesignerRail`), the same in the web canvas and
 * in the VS Code World (mockup M:773, M:859, M:3969-3990: presets, furniture, uploaded models, walls and floor, Download / Upload
 * `.room.json`, Sell). The rail is host-agnostic: its words are labels the host translates, and everything that leaves the page
 * (storing a file, saving a download, selling) is a port the host implements in its own way.
 */

import type { CanvasRoomDesign, RoomFurnitureKind, RoomLayoutId } from '@builderforce/creation-canvas-contract';

/** Every word the rail and its Selected section show. The host's catalog (web) or label bundle (VS Code) fills them. */
export interface RoomDesignerLabels {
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
    modelFormat: string;
    uploading: string;
    uploadFailed: string;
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

/** What leaves the page: each host does it its own way (the web's storage and browser download; VS Code's dialogs and account). */
export interface RoomDesignerPorts {
    /** Store a file the person chose (an uploaded model or a picture) and answer its URL; null when it could not be stored. */
    upload(file: File): Promise<string | null>;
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

/** The rooms a host can switch between. Absent (the VS Code World) ⇒ the one HQ room. */
export interface RoomDesignerRooms {
    list: readonly RoomDesignerRoom[];
    activeId: string | null;
    choose(id: string): void;
}

/** The ONE picked piece, shared with the World's Design mode (`WorldRoom.picked` / `onPick`). */
export interface RoomPieceSelection {
    id: string | null;
    select(id: string | null): void;
}
