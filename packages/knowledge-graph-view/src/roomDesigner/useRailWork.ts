import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { fillTemplate } from '../template';
import type { RoomDesignerLabels, RoomDesignerRooms, RoomPieceSelection } from './roomDesignerTypes';
import { useGoneSignal } from './useRoomStay';

/** What the host gives the rail that matters to work which outlives the room it began in. */
interface RailHost {
    rooms?: RoomDesignerRooms | undefined;
    selection: RoomPieceSelection;
    labels: RoomDesignerLabels;
}

/** A file being brought in. */
export interface FileWork {
    /** Aborted once nothing is to come of it. */
    signal: AbortSignal;
    /** It is over, so leaving changes nothing any more. */
    done(): void;
}

/**
 * Begin with a file, for a part of the rail that `left` ends. Going Back or closing the tab ends it. So does going to another room, and the
 * person is told, unless it `carriesOn`: then it goes on, whichever room is on show when it is done.
 */
export type FollowFile = (left: AbortSignal, name: string, carriesOn: boolean) => FileWork;

export interface RailWork {
    /** As it is now, not as it was when the work began. */
    latest: RefObject<RailHost>;
    /** What went wrong, in words, while the room it was told in is on show. */
    error: string | null;
    /** Say what went wrong, in the room on show now. */
    tell(error: string | null): void;
    follow: FollowFile;
}

/** What is under way in the rail, held above the rail of one room, so a file does not vanish without a word when the person goes to another. */
export function useRailWork(host: RailHost, stay: number): RailWork {
    const latest = useRef(host);
    /** Set while rendering, as `stay` is: what the rail before this one leaves behind is asked about before any effect of this one. */
    const shown = useRef(stay);
    shown.current = stay;
    useLayoutEffect(() => { latest.current = host; });
    const closed = useGoneSignal();
    const [told, setTold] = useState<{ stay: number; error: string } | null>(null);
    const tell = useCallback((error: string | null) => setTold(error === null ? null : { stay: shown.current, error }), []);
    const follow = useCallback<FollowFile>((left, name, carriesOn) => {
        const from = shown.current;
        const ended = closed.current.signal;
        const work = new AbortController();
        const done = () => {
            left.removeEventListener('abort', leave);
            ended.removeEventListener('abort', end);
        };
        const end = () => { done(); work.abort(); };
        const leave = () => {
            const moved = shown.current !== from;
            if (moved && carriesOn) return;
            end();
            if (moved) tell(fillTemplate(latest.current.labels.importLeft, { name }));
        };
        left.addEventListener('abort', leave);
        ended.addEventListener('abort', end);
        return { signal: work.signal, done };
    }, [closed, tell]);
    return { latest, error: told?.stay === stay ? told.error : null, tell, follow };
}
