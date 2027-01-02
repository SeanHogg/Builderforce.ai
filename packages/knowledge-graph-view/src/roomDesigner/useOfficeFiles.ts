import { ROOM_DESIGN_FILE_MAX_BYTES, isRoomDesignReadOnly, roomDesignOfOwnMedia, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { fillTemplate } from '../template';
import { roomDesignFromUpload } from './roomDesignFile';
import type { RoomDesignerLabels, RoomDesignerPorts } from './roomDesignerTypes';
import type { useOpenedOffice } from './useOpenedOffice';
import type { RailWork } from './useRailWork';
import { useGoneSignal } from './useRoomStay';

/** How an office in a file becomes the room on show: a room design is read here, and the import page hands over the one in a 3D file. */
export function useOfficeFiles({ work, opened, opensAnywhere, labels, ports }: {
    work: RailWork;
    opened: ReturnType<typeof useOpenedOffice>;
    /** An office from a file becomes a room of its own, so which room is on show does not matter to it. */
    opensAnywhere: boolean;
    labels: RoomDesignerLabels;
    ports: Pick<RoomDesignerPorts, 'openDesign' | 'isOwnMedia'>;
}) {
    /** This room's rail is gone, as another room or none is on show. */
    const gone = useGoneSignal();
    const { tell, latest, follow } = work;

    /** Move on to another room. A fault of the host's writer is told: the person would else wait for a room that never comes. */
    const replacing = (put: () => void) => {
        tell(null);
        try {
            put();
        } catch (reason) {
            console.error('[room] the office could not be opened', reason);
            tell(labels.replaceFailed);
        }
    };
    /** The ONE way an office from a file opens, whatever kind of file it is: Undo takes it away again until the next change. */
    const openOffice = (next: CanvasRoomDesign, dropped: number, fileName: string) => {
        const now = latest.current;
        // The file may be anybody's: the room shows nothing of an address it names outside the account.
        const own = ports.isOwnMedia ? roomDesignOfOwnMedia(next, ports.isOwnMedia) : { design: next, dropped: 0 };
        // The host took its rooms away meanwhile. There is only the room this rail was for, and that one is not on show.
        if (gone.current.signal.aborted && !now.rooms?.open) tell(fillTemplate(labels.importLeft, { name: fileName }));
        else replacing(() => { opened.take(own.design, { dropped, outside: own.dropped }, fileName, now.rooms); now.selection.select(null); });
    };
    const takeDesign = (parsed: unknown, fileName: string) => {
        const next = roomDesignFromUpload(parsed);
        if (!next) tell(labels.uploadDesignFailed);
        // Taking it would write back only the part of it this version understands.
        else if (isRoomDesignReadOnly(next)) tell(labels.newerVersion);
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
            if (!signal.aborted) tell(labels.uploadDesignFailed);
            return;
        } finally {
            done();
        }
        if (parsed !== null && !signal.aborted) takeDesign(parsed, fileName);
    };
    const uploadDesign = async (file: File) => {
        tell(null);
        // Never read a file bigger than any room could be into memory.
        if (file.size > ROOM_DESIGN_FILE_MAX_BYTES) { tell(labels.uploadDesignTooBig); return; }
        // A file that holds only `null` was chosen all the same, and is no room.
        await readDesign(async () => (JSON.parse(await file.text()) as unknown) ?? {}, file.name);
    };
    /** Ask for a design: the host's own way of opening one, or else `choose` (the page's file input). */
    const openDesign = async (choose: () => void) => {
        tell(null);
        if (!ports.openDesign) { choose(); return; }
        await readDesign(async () => ports.openDesign?.());
    };
    return { openOffice, uploadDesign, openDesign, undo: () => replacing(opened.undo) };
}
