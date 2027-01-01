/**
 * An object's server half: read when a person goes in, again when they ask, and never in the way of what the board already says.
 * A failed read keeps nothing from before it, so the rules that need it answer "not known" rather than an old answer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { InteriorSource } from './interiorSource';

export interface InteriorLive {
    /** `none`: everything about this object is on the board. */
    state: 'none' | 'loading' | 'ready' | 'failed';
    readings?: unknown;
}

const NONE: InteriorLive = { state: 'none' };

export function useInteriorLive(source: InteriorSource | undefined, placeId: string | null): { liveOf(placeId: string): InteriorLive; reload(): void } {
    const [byPlace, setByPlace] = useState<Readonly<Record<string, InteriorLive>>>({});
    const [asked, setAsked] = useState(0);
    // A board edit makes a new source many times a second: only going in, or asking again, reads the server.
    const latest = useRef(source);
    latest.current = source;
    useEffect(() => {
        if (placeId === null) return undefined;
        const put = (next: (was: InteriorLive | undefined) => InteriorLive) => setByPlace((all) => ({ ...all, [placeId]: next(all[placeId]) }));
        const request = latest.current?.load?.(placeId) ?? null;
        if (!request) { put(() => NONE); return undefined; }
        let current = true;
        put((was) => ({ state: 'loading', readings: was?.readings }));
        request.then(
            (readings) => { if (current) put(() => ({ state: 'ready', readings })); },
            // The host reports the error itself; the person is told here, with Retry.
            () => { if (current) put(() => ({ state: 'failed' })); },
        );
        return () => { current = false; };
    }, [placeId, asked]);
    return { liveOf: useCallback((id: string) => byPlace[id] ?? NONE, [byPlace]), reload: useCallback(() => setAsked((n) => n + 1), []) };
}
