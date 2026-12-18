/**
 * Roving tabindex over the node list's rows (`[data-node-row]`): ONE row is the tab stop, ArrowUp / ArrowDown / Home /
 * End move focus through the rows in their rendered order, and Enter activates the focused row (opens the inspector).
 * The rows stay buttons (Space and a click work as ever); Enter is handled here so it opens the inspector once.
 */

import { useCallback, useMemo, useState, type FocusEvent, type KeyboardEvent } from 'react';

/** The row index a key moves to from `at` of `count` rows; null when the key does not move. */
export function nextRowIndex(key: string, at: number, count: number): number | null {
    if (count === 0) return null;
    switch (key) {
        case 'ArrowDown': return Math.min(count - 1, at + 1);
        case 'ArrowUp': return Math.max(0, at - 1);
        case 'Home': return 0;
        case 'End': return count - 1;
        default: return null;
    }
}

export interface RovingList {
    /** 0 for the row that is the tab stop, -1 for the rest. */
    tabIndexOf(ref: string): 0 | -1;
    /** On the list container: arrows move focus, Enter activates. */
    onKeyDown(e: KeyboardEvent<HTMLElement>): void;
    /** On the list container: the focused row becomes the tab stop. */
    onFocus(e: FocusEvent<HTMLElement>): void;
}

const rowOf = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>('[data-node-row]') : null;

/** `refs` are the rows in their rendered order. */
export function useRovingList(refs: readonly string[], onActivate: (ref: string) => void): RovingList {
    const [active, setActive] = useState<string | null>(null);
    const known = useMemo(() => new Set(refs), [refs]);
    const stop = active !== null && known.has(active) ? active : refs[0] ?? null;
    const tabIndexOf = useCallback((ref: string): 0 | -1 => (ref === stop ? 0 : -1), [stop]);
    const onFocus = useCallback((e: FocusEvent<HTMLElement>) => {
        const ref = rowOf(e.target)?.getAttribute('data-node-row');
        if (ref) setActive(ref);
    }, []);
    const onKeyDown = useCallback((e: KeyboardEvent<HTMLElement>) => {
        const ref = rowOf(e.target)?.getAttribute('data-node-row');
        if (!ref) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            onActivate(ref);
            return;
        }
        const next = nextRowIndex(e.key, refs.indexOf(ref), refs.length);
        if (next === null) return;
        e.preventDefault();
        const target = refs[next]!;
        setActive(target);
        const rows = e.currentTarget.querySelectorAll<HTMLElement>('[data-node-row]');
        for (const row of rows) if (row.getAttribute('data-node-row') === target) { row.focus(); break; }
    }, [refs, onActivate]);
    return { tabIndexOf, onKeyDown, onFocus };
}
