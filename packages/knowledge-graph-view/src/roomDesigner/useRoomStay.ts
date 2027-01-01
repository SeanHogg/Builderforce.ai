import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * A number that changes when the host moves on to another room: the rail's key, so nothing it holds for one room (an open page, an
 * upload under way, the way back from a replaced room) reaches another. A room made by the first edit (no id, then one) is the same room.
 */
export function useRoomStay(activeId: string | null): number {
    const at = useRef({ id: activeId, stay: 0 });
    if (activeId !== at.current.id) at.current = { id: activeId, stay: at.current.stay + (at.current.id === null ? 0 : 1) };
    return at.current.stay;
}

/** Aborted once the component is gone: what it was waiting for is then nobody's. */
export function useGoneSignal(): RefObject<AbortController> {
    const here = useRef<AbortController>(null!);
    here.current ??= new AbortController();
    useLayoutEffect(() => {
        if (here.current.signal.aborted) here.current = new AbortController();
        return () => here.current.abort();
    }, []);
    return here;
}
