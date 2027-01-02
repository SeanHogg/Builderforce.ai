import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { settleRoomDesignVersion, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { roomTitleOf } from './roomWords';
import type { RoomDesignerRooms } from './roomDesignerTypes';

/** An office that was opened from a file, until the next change. Held above the rail of one room, as opening it moves on to another. */
export interface OpenedOffice {
    /** The room it is in. */
    roomId: string | null;
    /** The office as it was stored, to tell whether anything was changed since. */
    after: string;
    /** How many pieces lost their model. */
    dropped: number;
    /** How many pictures and models were left out, because they are not the account's own uploads. */
    outside: number;
    /** Whether the room before is still in the host's list. */
    kept: boolean;
    undo(editRoom: EditRoom): void;
}

type EditRoom = (edit: (design: CanvasRoomDesign) => CanvasRoomDesign) => void;

/** Every key in its order, whatever host the design went through on its way back. */
const storedAs = (design: CanvasRoomDesign): string => JSON.stringify(design, (_key, value: unknown) =>
    (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value));

/**
 * The ONE way an office from a file comes in, and the way back from it until the next change. A host with rooms adds it as a room of its
 * own (`RoomDesignerRooms.open`), so nothing is written over and Undo takes that room away again. A host with one room has it written
 * there, through the designer's ONE writer. When either fails, nothing is said to be open.
 */
export function useOpenedOffice({ design, rooms, editRoom, opened, setOpened }: {
    design: CanvasRoomDesign;
    rooms: RoomDesignerRooms | undefined;
    editRoom: EditRoom;
    opened: OpenedOffice | null;
    setOpened: Dispatch<SetStateAction<OpenedOffice | null>>;
}) {
    const roomId = rooms?.activeId ?? null;
    const notice = opened && opened.roomId === roomId && storedAs(design) === opened.after ? opened : null;
    /** `now`: the host's rooms as they are, which may be others than when this rail was drawn. */
    const take = useCallback((office: CanvasRoomDesign, left: Pick<OpenedOffice, 'dropped' | 'outside'>, fileName: string, now: RoomDesignerRooms | undefined) => {
        // As the writer will store it: at the version it needs.
        const settled = settleRoomDesignVersion(office);
        const told = { after: storedAs(settled), ...left };
        const added = now?.open?.(settled, roomTitleOf(fileName));
        if (added) {
            setOpened({ ...told, roomId: added.id, kept: (now?.activeId ?? null) !== null, undo: added.undo });
            return;
        }
        let before = design;
        editRoom((current) => { before = current; return settled; });
        setOpened({ ...told, roomId, kept: false, undo: (edit) => edit(() => before) });
    }, [design, editRoom, roomId, setOpened]);
    const undo = () => {
        notice?.undo(editRoom);
        setOpened(null);
    };
    return { notice, take, undo };
}
