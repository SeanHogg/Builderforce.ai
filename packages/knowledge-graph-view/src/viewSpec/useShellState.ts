/** The shell's navigation state: the drawer's tab and openness, the place tab, the world mode and the open full view. The surface only renders. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AGENT_WORLD_TABS, type AgentWorldTab, type FullView, type PlaceTab } from './agentWorldTypes';
import { readStored, remember, SHELL_KEYS } from './shellStorage';
import { WORLD_MODES, type WorldMode, type WorldModeValue } from './worldMode';

interface Inputs {
    initialTab: AgentWorldTab;
    initiallyOpen: boolean;
    focusTab: { tab: AgentWorldTab; nonce: number } | undefined;
    selectedId: string | undefined;
    onTab: ((tab: AgentWorldTab) => void) | undefined;
}

export function useShellState({ initialTab, initiallyOpen, focusTab, selectedId, onTab }: Inputs) {
    const [drawerOpen, setOpen] = useState(initiallyOpen);
    const [tab, setTab] = useState<AgentWorldTab>(() => focusTab?.tab ?? readStored(SHELL_KEYS.tab, AGENT_WORLD_TABS, initialTab));
    const [pickedPlace, setPickedPlace] = useState<string>();
    const [hostPlace, setHostPlace] = useState(true);
    const [placeTab, setPlaceTab] = useState<PlaceTab>('room');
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

    useEffect(() => {
        if (!focusTab) return;
        setPickedPlace(undefined);
        if (focusTab.tab === 'places') setHostPlace(true);
        choose(focusTab.tab);
    }, [focusTab, choose]);

    useEffect(() => {
        if (!selectedId) return;
        setPickedPlace(undefined);
        choose('selected');
    }, [selectedId, choose]);

    const pickPlaceTab = useCallback((next: PlaceTab) => { setPlaceTab(next); setHostPlace(false); }, []);
    // A full view temporarily reveals the drawer without changing the previous tab or openness.
    const open = drawerOpen || fullView !== null;
    const openFull = useCallback((view: FullView) => setFullView(view), []);
    // A What's where link can open another full view before closing the map.
    const closeFull = useCallback(() => setFullView(current => current === fullView ? null : current), [fullView]);
    const toggleDrawer = useCallback(() => { setFullView(null); setOpen(!open); }, [open]);

    const [mode, setModeState] = useState<WorldMode>(() => readStored(SHELL_KEYS.mode, WORLD_MODES, 'look'));
    const modeRef = useRef(mode);
    modeRef.current = mode;
    const setMode = useCallback((next: WorldMode) => {
        const leaving = modeRef.current;
        modeRef.current = next;
        setModeState(next);
        remember(SHELL_KEYS.mode, next);
        if (next === 'design') { choose('places'); pickPlaceTab('room'); }
        else if (leaving === 'design') setHostPlace(true);
    }, [choose, pickPlaceTab]);
    const modeValue = useMemo<WorldModeValue>(() => ({ mode, setMode }), [mode, setMode]);

    return {
        open, setOpen, toggleDrawer, tab, setTab, choose, pickedPlace, setPickedPlace, hostPlace, setHostPlace, placeTab, setPlaceTab, pickPlaceTab,
        fullView, openFull, closeFull, mode, modeRef, setMode, modeValue,
    };
}
