import { useCallback, useState } from 'react';
import { isRoomDesignReadOnly, settleRoomDesignVersion, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomPrevious } from './roomDesignerTypes';

interface Opened {
    before: CanvasRoomDesign;
    /** The office as it was stored, to tell whether anything was changed since. */
    after: string;
    dropped: number;
}

/** Every key in its order, whatever host the design went through on its way back. */
const storedAs = (design: CanvasRoomDesign): string => JSON.stringify(design, (_key, value: unknown) =>
    (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value));

/**
 * The office opened from a file, and the way back from it: Undo puts the room back as it was. It goes through the designer's ONE
 * writer like every other edit. A host that keeps the room it had before (`RoomPrevious`) offers the way back for as long as it keeps
 * it; what was changed since is then kept in its place, so Undo loses nothing. Without one, the offer goes with the next change.
 */
export function useOpenedOffice(design: CanvasRoomDesign, editRoom: (edit: (design: CanvasRoomDesign) => CanvasRoomDesign) => void, kept?: RoomPrevious) {
    const [opened, setOpened] = useState<Opened | null>(null);
    const fresh = opened && storedAs(design) === opened.after ? opened : null;
    // A kept room that a newer version wrote can be shown but not stored from here, so it is not offered. The host still has it.
    const stored = kept?.design && !isRoomDesignReadOnly(kept.design) ? kept.design : null;
    const before = fresh?.before ?? stored;
    const notice = before && { fresh: fresh !== null, dropped: fresh?.dropped ?? 0 };
    const take = useCallback((office: CanvasRoomDesign, dropped: number) => editRoom((current) => {
        // As the writer will store it: at the version it needs.
        const settled = settleRoomDesignVersion(office);
        kept?.keep(current);
        setOpened({ before: current, after: storedAs(settled), dropped });
        return settled;
    }), [editRoom, kept]);
    const undo = useCallback(() => {
        if (before) editRoom((current) => { kept?.keep(fresh ? null : current); return before; });
        setOpened(null);
    }, [before, fresh, editRoom, kept]);
    const forget = kept && !fresh ? () => kept.keep(null) : undefined;
    return { notice, take, undo, forget };
}
