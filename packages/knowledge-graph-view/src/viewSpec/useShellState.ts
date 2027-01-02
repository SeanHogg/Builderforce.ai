/** The shell's navigation state: the drawer's tab and openness, the place tab, the world mode and the open full view. The surface only renders. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AGENT_WORLD_TABS, type AgentWorldTab, type FullView, type PlaceTab } from './agentWorldTypes';
import { readRaw, readStored, remember, SHELL_KEYS } from './shellStorage';
import { askedAfter, type FocusTab } from './usePanelFront';
import { WORLD_MODES, type WorldMode, type WorldModeValue } from './worldMode';

interface Inputs {
    initialTab: AgentWorldTab;
    initiallyOpen: boolean;
    focusTab: FocusTab | undefined;
    selectedId: string | undefined;
    onTab: ((tab: AgentWorldTab) => void) | undefined;
    /** The session the person is in, null over the whole World; undefined while none is known. */
    entered?: string | null | undefined;
}

export function useShellState({ initialTab, initiallyOpen, focusTab, selectedId, onTab, entered }: Inputs) {
    const [drawerOpen, setOpen] = useState(initiallyOpen);
    // A saved tab retired from the menu falls back to the initial tab.
    const [tab, setTab] = useState<AgentWorldTab>(() => focusTab?.tab ?? readStored<AgentWorldTab>(SHELL_KEYS.tab, AGENT_WORLD_TABS, initialTab));
    const [pickedPlace, setPickedPlace] = useState<string>();
    const [placeTab, setPlaceTab] = useState<PlaceTab | null>(null);
    const [fullView, setFullView] = useState<FullView | null>(null);
    const seenInitial = useRef(initialTab);

    const choose = useCallback((next: AgentWorldTab) => {
        setTab(next);
        setOpen(true);
        setFullView(null);
        remember(SHELL_KEYS.tab, next);
        onTab?.(next);
    }, [onTab]);

    useEffect(() => {
        if (seenInitial.current === initialTab) return;
        seenInitial.current = initialTab;
        choose(initialTab);
    }, [initialTab, choose]);

    const answered = useRef<FocusTab>(undefined);
    useEffect(() => {
        // Each request once: an older one that is given again, after the one that replaced it went, is not a new one.
        if (!focusTab || !askedAfter(focusTab, answered.current)) return;
        answered.current = focusTab;
        setPickedPlace(undefined);
        choose(focusTab.tab);
    }, [focusTab, choose]);

    useEffect(() => {
        if (!selectedId) return;
        setPickedPlace(undefined);
        choose('selected');
    }, [selectedId, choose]);

    // A full view temporarily reveals the drawer without changing the previous tab or openness.
    const open = drawerOpen || fullView !== null;
    const openFull = useCallback((view: FullView) => setFullView(view), []);
    // A What's where link can open another full view before closing the map.
    const closeFull = useCallback(() => setFullView(current => current === fullView ? null : current), [fullView]);
    const toggleDrawer = useCallback(() => { setFullView(null); setOpen(!open); }, [open]);

    /** Puts down what is picked and open here; `close`: the drawer too. */
    const letGo = useCallback((close: boolean) => { setPickedPlace(undefined); setPlaceTab(null); setFullView(null); if (close) setOpen(false); }, []);

    // Design mode IS the HQ's Room design: the surface draws it in the ONE object panel while the mode is on (never the drawer).
    const [mode, setModeState] = useState<WorldMode>(() => readStored(SHELL_KEYS.mode, WORLD_MODES, 'look'));
    const modeRef = useRef(mode);
    modeRef.current = mode;
    const setMode = useCallback((next: WorldMode) => {
        modeRef.current = next;
        setModeState(next);
        remember(SHELL_KEYS.mode, next);
    }, []);
    // Every session starts in Look: Walk and Design are chosen in one, and a reload of that one keeps them.
    const modeIn = useRef<string | null>(null);
    useLayoutEffect(() => {
        if (entered === undefined) return;
        const at = entered ?? '', was = modeIn.current ?? readRaw(SHELL_KEYS.modeIn);
        if (was !== null && was !== at) setMode('look');
        modeIn.current = at;
        remember(SHELL_KEYS.modeIn, at);
    }, [entered, setMode]);
    const modeValue = useMemo<WorldModeValue>(() => ({ mode, setMode }), [mode, setMode]);

    return {
        open, toggleDrawer, tab, setTab, choose, pickedPlace, setPickedPlace, placeTab, setPlaceTab,
        fullView, openFull, closeFull, letGo, mode, modeRef, setMode, modeValue,
    };
}
