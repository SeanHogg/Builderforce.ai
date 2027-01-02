/**
 * A tab a person asked for comes in front of whatever is open in the World's one left panel: the session's details, a place, an
 * object, the inside of one, the room design. What it covers stays open behind it, nothing under way in it is dropped, and it is
 * back once the tab is closed. Opening something else there puts that in front again.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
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
    /** Shows a tab a person asked for, in front of what is open. */
    ask(tab: AgentWorldTab): void;
    /** Puts what is open in front again and gives it the keyboard: it was asked for a second time. */
    focusOpened(): void;
}

export interface PanelFrontInputs {
    focusTab: FocusTab | undefined;
    /** The panel itself is open. */
    open: boolean;
    /** What is open in the panel, by kind, each named (false or undefined ⇒ nothing of that kind). */
    opened: readonly (string | false | undefined)[];
    choose(tab: AgentWorldTab): void;
    /** The shell, where the open object's own controls are found. */
    surface: RefObject<HTMLElement | null>;
}

/** The tabs the knowledge view draws into the panel itself: one of them in front takes the panel from the place tab it draws there. */
const GRAPH_TABS: ReadonlySet<AgentWorldTab> = new Set(['selected', 'reviews', 'changes']);

/** The place tab the knowledge view draws now. One that is covered goes on being drawn, so what is typed in it is still there after. */
export const drawnPlace = <Place extends string>(place: Place | null, front: boolean, tab: AgentWorldTab): Place | null =>
    (front && GRAPH_TABS.has(tab) ? null : place);

export function usePanelFront({ focusTab, open, opened, choose, surface }: PanelFrontInputs): PanelFront {
    const [front, setFront] = useState(false);
    const bring = useCallback(() => setFront(true), []);
    const drop = useCallback(() => setFront(false), []);
    const ask = useCallback((tab: AgentWorldTab) => { bring(); choose(tab); }, [bring, choose]);
    // What was covered can take the keyboard only once it is shown again, so that waits for the render.
    const [asked, setAsked] = useState(0);
    const focusOpened = useCallback(() => { drop(); setAsked((times) => times + 1); }, [drop]);
    useEffect(() => { if (asked) surface.current?.querySelector<HTMLButtonElement>('[data-testid="agent-world-object-close"]')?.focus(); }, [asked, surface]);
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
    return { front: front && open, bring, drop, ask, focusOpened };
}
