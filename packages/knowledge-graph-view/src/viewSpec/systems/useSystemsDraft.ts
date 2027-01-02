/**
 * What a person has typed in the Systems panel and not finished: the search, and the name of the System being renamed. The panel is taken
 * away when another tab is shown, so whoever outlives it keeps the last of it in a ref. A ref, so typing draws the panel alone again.
 */
import { useState, type RefObject } from 'react';

export interface SystemsDraft {
    query: string;
    /** The System being renamed. `name` is null until something is typed: the field then shows the name the System has. */
    renaming: { system: string; name: string | null } | null;
}

export const NO_SYSTEMS_DRAFT: SystemsDraft = { query: '', renaming: null };

/** The draft, from where it was left, and the way to change it. Without `kept` it goes with the panel. */
export function useSystemsDraft(kept?: RefObject<SystemsDraft>): [SystemsDraft, (change: Partial<SystemsDraft>) => void] {
    const [draft, setDraft] = useState(() => kept?.current ?? NO_SYSTEMS_DRAFT);
    return [draft, (change) => {
        const next = { ...draft, ...change };
        if (kept) kept.current = next;
        setDraft(next);
    }];
}
