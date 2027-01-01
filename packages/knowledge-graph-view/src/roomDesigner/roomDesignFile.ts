/** A room's design as a file of its own (`.room.json`). */
import { canvasRoomDesignFrom, isRoomDesignDocument, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';

/** A design read from an uploaded file, or null when it is not a room (the contract's ONE predicate, `isRoomDesignDocument`). */
export function roomDesignFromUpload(parsed: unknown): CanvasRoomDesign | null {
    return isRoomDesignDocument(parsed) ? canvasRoomDesignFrom(parsed) : null;
}

/** The `.room.json` name for a room titled `title`. */
export function roomFileName(title: string): string {
    return `${title.replace(/[^\w-]+/g, '-').toLowerCase() || 'room'}.room.json`;
}
