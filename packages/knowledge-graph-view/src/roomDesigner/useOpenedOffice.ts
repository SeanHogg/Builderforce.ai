import { useCallback, useState } from 'react';
import { settleRoomDesignVersion, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';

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
 * The office opened from a file, and the way back from it: Undo puts the room back as it was. Once anything else is changed the offer
 * goes, so it never undoes more than the opening. It goes through the designer's ONE writer like every other edit.
 */
export function useOpenedOffice(design: CanvasRoomDesign, editRoom: (edit: (design: CanvasRoomDesign) => CanvasRoomDesign) => void) {
    const [opened, setOpened] = useState<Opened | null>(null);
    const notice = opened && storedAs(design) === opened.after ? opened : null;
    const take = useCallback((office: CanvasRoomDesign, dropped: number) => editRoom((before) => {
        // As the writer will store it: at the version it needs.
        const settled = settleRoomDesignVersion(office);
        setOpened({ before, after: storedAs(settled), dropped });
        return settled;
    }), [editRoom]);
    const undo = useCallback(() => {
        if (opened) editRoom(() => opened.before);
        setOpened(null);
    }, [opened, editRoom]);
    return { notice, take, undo };
}
