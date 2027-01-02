/**
 * Whether the open place is in front in the World's one left panel. What was opened last is: a place just opened covers an object,
 * the session's details or a room; one of those opened after it covers the place, which is back once that is closed.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface PlaceInFront {
    shown: boolean;
    /** Brings it in front again (its building is pressed while something covers it). */
    raise(): void;
    /** Puts what it covers in front of it. */
    lower(): void;
}

/** `others`: what else is open in the panel, by kind, each named (false or undefined ⇒ nothing of that kind). */
export function usePlaceInFront(key: string | undefined, others: readonly (string | false | undefined)[]): PlaceInFront {
    const [behind, setBehind] = useState(false);
    const raise = useCallback(() => setBehind(false), []);
    const lower = useCallback(() => setBehind(true), []);
    const was = useRef({ key, others });
    useEffect(() => {
        const before = was.current;
        was.current = { key, others };
        if (key !== before.key) setBehind(false);
        else if (others.some((name, kind) => name && name !== before.others[kind])) setBehind(true);
    });
    return { shown: key !== undefined && !(behind && others.some(Boolean)), raise, lower };
}
