/**
 * The world's picked object, shared with the other world layers (`WorldLayerProps.selected`): the interaction layer
 * writes the key it picked (a mark key, a place id, `agentKey(id)`), and `WorldScene` hands it to every layer, so the
 * agent figures ring the selected agent. One small store per stage bus (each stage has its own selection).
 */

import { useCallback, useSyncExternalStore } from 'react';
import type { StageBus } from '../anchor/stageBus';

interface SelectionStore { key: string | null; fns: Set<() => void> }

const STORES = new WeakMap<StageBus, SelectionStore>();

function storeOf(bus: StageBus): SelectionStore {
    let store = STORES.get(bus);
    if (!store) { store = { key: null, fns: new Set() }; STORES.set(bus, store); }
    return store;
}

export function setWorldSelected(bus: StageBus, key: string | null): void {
    const store = storeOf(bus);
    if (store.key === key) return;
    store.key = key;
    for (const fn of store.fns) fn();
}

/** The picked key on this stage right now (null without a pick). */
export function worldSelectedOf(bus: StageBus): string | null {
    return storeOf(bus).key;
}

/**
 * Calls `fn` with the key whenever the stage's pick changes, whoever set it (a layer that picks for the host, such as the HQ room
 * picking the piece the Room design tab chose). Returns the unsubscribe.
 */
export function watchWorldSelected(bus: StageBus, fn: (key: string | null) => void): () => void {
    const store = storeOf(bus);
    const listener = () => fn(store.key);
    store.fns.add(listener);
    return () => { store.fns.delete(listener); };
}

/** The picked key on this stage (null without a bus or a pick); re-renders when it changes. */
export function useWorldSelected(bus: StageBus | null): string | null {
    const subscribe = useCallback((fn: () => void) => {
        if (!bus) return () => {};
        const store = storeOf(bus);
        store.fns.add(fn);
        return () => { store.fns.delete(fn); };
    }, [bus]);
    const get = () => (bus ? storeOf(bus).key : null);
    return useSyncExternalStore(subscribe, get, get);
}
