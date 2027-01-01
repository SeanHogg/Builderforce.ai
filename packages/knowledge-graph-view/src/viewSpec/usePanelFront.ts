/**
 * A tab a person asked for comes in front of whatever is open in the World's one left panel: the session's details, a place, an
 * object, the inside of one, the room design. What it covers stays open behind it, nothing under way in it is dropped, and it is
 * back once the tab is closed. Opening something else there puts that in front again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentWorldTab } from './agentWorldTypes';

export interface FocusTab {
    tab: AgentWorldTab;
    nonce: number;
    /** The World shows this tab by itself (a run's changes): it does not come in front of what a person has open. */
    quiet?: boolean;
}

export interface PanelFront {
    /** The tab is in front of what is open. */
    front: boolean;
    bring(): void;
    drop(): void;
}

/** `opened`: what is open in the panel, by kind, each named (false or undefined ⇒ nothing of that kind). `open`: the panel itself is. */
export function usePanelFront({ focusTab, open, opened }: { focusTab: FocusTab | undefined; open: boolean; opened: readonly (string | false | undefined)[] }): PanelFront {
    const [front, setFront] = useState(false);
    const bring = useCallback(() => setFront(true), []);
    const drop = useCallback(() => setFront(false), []);
    const was = useRef(opened);
    useEffect(() => {
        const before = was.current;
        was.current = opened;
        if (opened.some((name, kind) => name && name !== before[kind])) drop();
    });
    useEffect(() => { if (!open) drop(); }, [open, drop]);
    // After the two above: what is asked for together with opening something is in front of it. An old request a World mounts with is not new.
    const seen = useRef(focusTab);
    useEffect(() => {
        const last = seen.current;
        if (!focusTab || (last?.nonce === focusTab.nonce && last.tab === focusTab.tab)) return;
        seen.current = focusTab;
        if (!focusTab.quiet) bring();
    }, [focusTab, bring]);
    // A closed panel has no tab in front, from that very render: one render without either would drop what is open behind it.
    return { front: front && open, bring, drop };
}
