/**
 * Whether the stage's note card is collapsed to its header row. ONE global flag (not per card), so a viewer who collapsed
 * it keeps it collapsed while they click other marks, and every mounted card agrees. Kept per viewer through the ONE
 * guarded storage access (`viewerStorage`): a blocked store just means "not remembered".
 */

import { useCallback, useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../viewerStorage';

export const CARD_COLLAPSED_KEY = 'kg.noteCardCollapsed.v1';

let collapsed: boolean | null = null;
const listeners = new Set<() => void>();

const current = (): boolean => (collapsed ??= readStored(CARD_COLLAPSED_KEY) === true);
const subscribe = (fn: () => void): (() => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function useCardCollapsed(): [boolean, () => void] {
    const value = useSyncExternalStore(subscribe, current, () => false);
    const toggle = useCallback(() => {
        collapsed = !current();
        writeStored(CARD_COLLAPSED_KEY, collapsed);
        listeners.forEach((fn) => fn());
    }, []);
    return [value, toggle];
}

/** Test seam: forget the in-memory flag so the next read goes back to storage. */
export function resetCardCollapsed(): void { collapsed = null; }
