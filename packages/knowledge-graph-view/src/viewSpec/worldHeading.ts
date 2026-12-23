/**
 * The compass heading, apart from the rest of the rig's chrome: it changes every whole degree while the camera turns, and
 * only the rail's compass reads it. The rig writes it here (`useWorldRig`), the compass subscribes (`useWorldHeading`), so a
 * turn re-renders the compass and never the whole shell; `publishRig` stays for a settle and a flat ↔ 3D crossing.
 */
import { createContext, useContext, useSyncExternalStore } from 'react';

export interface HeadingStore {
    /** The heading in whole degrees; null before the rig writes one. */
    get(): number | null;
    set(degrees: number): void;
    subscribe(listener: () => void): () => void;
}

export function createHeadingStore(): HeadingStore {
    let value: number | null = null;
    const listeners = new Set<() => void>();
    return {
        get: () => value,
        set: (degrees) => {
            const next = Math.round(degrees);
            if (next === value) return;
            value = next;
            for (const listener of listeners) listener();
        },
        subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    };
}

/** The shell's heading store; null outside the world shell (the rig then publishes the heading with its chrome). */
export const WorldHeadingContext = createContext<HeadingStore | null>(null);

const NO_SUBSCRIBE = () => () => undefined;

/** The heading the compass shows: the store's, else `fallback` (the published chrome's, before the rig writes one). */
export function useWorldHeading(fallback: number): number {
    const store = useContext(WorldHeadingContext);
    const value = useSyncExternalStore(store ? store.subscribe : NO_SUBSCRIBE, () => store?.get() ?? null, () => null);
    return value ?? fallback;
}
