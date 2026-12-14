/**
 * The one Agent World shell (§4.7): a left slide-out over the stage, no right inspector,
 * a timeline (Live / commit / range), and the construction site sign (§4.6).
 *
 * `site` is a prop. The review/load state machine lives outside `viewSpec/` (knowledge
 * surface and the VS Code review host). Stage files are not imported or edited.
 *
 * The header carries the site name, search and More. It has no status chips. Views and
 * the stage strip stay on the stage the host mounts — this shell does not invent a second one.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WorldActivityContext } from './worldActivity';
import { useWorldActivity } from './useWorldActivity';
import { EmptyAgentLot } from '../stage/agents/EmptyAgentLot';
import type { AgentWorldSurfaceProps, AgentWorldTab, PlaceTab, ReplaySelection } from './agentWorldTypes';
import { AGENT_WORLD_TABS, isPlaceTab } from './agentWorldTypes';
import { AGENT_WORLD_COPY_EN, fillCopy } from './agentWorldCopy';
import { LeftDrawer } from './LeftDrawer';
import { SiteSign } from './SiteSign';
import { WorldTimeline } from './WorldTimeline';
import './agentWorldSurface.css';

const TAB_KEY = 'bf.agentWorld.tab';

function readStoredTab(fallback: AgentWorldTab): AgentWorldTab {
    if (typeof sessionStorage === 'undefined') return fallback;
    try {
        const stored = sessionStorage.getItem(TAB_KEY);
        return (AGENT_WORLD_TABS as readonly string[]).includes(stored ?? '') ? (stored as AgentWorldTab) : fallback;
    } catch {
        // error-logging: private mode can throw on sessionStorage; the in-memory tab is enough
        return fallback;
    }
}

function rememberTab(tab: AgentWorldTab): void {
    if (typeof sessionStorage === 'undefined') return;
    try {
        sessionStorage.setItem(TAB_KEY, tab);
    } catch {
        // error-logging: private mode can throw on sessionStorage; the in-memory tab is enough
    }
}

export function AgentWorldSurface({
    copy: copyProp,
    stage,
    worldState,
    listedAgentIds,
    onAnswer,
    site = { status: 'ready' },
    onSiteAction,
    replay: replayProp,
    onReplay,
    initialTab = 'needsYou',
    initiallyOpen = true,
    onTab,
    focusTab,
    asks = [],
    chats = [],
    agents = [],
    selected = null,
    reviews = [],
    changes = [],
    places = [],
    tabPanels,
    placePanels,
    onPlace,
    siteName,
    onSearch,
    onMore,
    hud,
    prompt,
    notInView,
}: AgentWorldSurfaceProps) {
    const copy = useMemo(() => ({ ...AGENT_WORLD_COPY_EN, ...copyProp }), [copyProp]);
    const [open, setOpen] = useState(initiallyOpen);
    const [tab, setTab] = useState<AgentWorldTab>(() => focusTab?.tab ?? readStoredTab(initialTab));
    const [placeTab, setPlaceTab] = useState<PlaceTab>('room');
    const [replay, setReplay] = useState<ReplaySelection>(replayProp ?? { mode: 'live' });
    const seenInitial = useRef(initialTab);
    const selectedId = selected?.id;

    useEffect(() => {
        if (seenInitial.current === initialTab) return;
        seenInitial.current = initialTab;
        setTab(initialTab);
        setOpen(true);
        rememberTab(initialTab);
        onTab?.(initialTab);
    }, [initialTab, onTab]);

    useEffect(() => {
        if (!focusTab) return;
        setTab(focusTab.tab);
        setOpen(true);
        rememberTab(focusTab.tab);
        onTab?.(focusTab.tab);
    }, [focusTab, onTab]);

    useEffect(() => {
        if (!selectedId) return;
        setTab('selected');
        setOpen(true);
        rememberTab('selected');
        onTab?.('selected');
    }, [selectedId, onTab]);

    useEffect(() => { if (replayProp) setReplay(replayProp); }, [replayProp]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== '[' || event.metaKey || event.ctrlKey || event.altKey) return;
            const target = event.target as HTMLElement | null;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
            event.preventDefault();
            setOpen((value) => !value);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const choose = useCallback((next: AgentWorldTab) => {
        setTab(next);
        setOpen(true);
        rememberTab(next);
        onTab?.(next);
    }, [onTab]);
    const live = replay.mode === 'live';
    const workforce = useWorldActivity({ world: worldState, copy, tab, open, live, choose, onAnswer, chats, listed: live && tabPanels?.agents ? listedAgentIds : undefined });
    const hostRoster = live ? tabPanels?.agents : undefined;
    const openPlace = (id: string) => {
        if (isPlaceTab(id)) setPlaceTab(id);
        choose('places');
        onPlace?.(id);
    };
    const changeReplay = (next: ReplaySelection) => {
        setReplay(next);
        onReplay?.(next);
    };
    const hudLine = [hud?.breadcrumb, hud?.question, hud?.colourBy, hud?.height].filter(Boolean).join(' · ');

    return (
        <section className="aw-shell" data-testid="agent-world-surface" aria-label={copy.aria} data-open={open || undefined}>
            <header className="aw-header" data-testid="agent-world-header">
                <p className="aw-header__site">{siteName ?? copy.signTitle}</p>
                <label className="aw-field aw-header__search">
                    <span className="aw-sr">{copy.search}</span>
                    <input aria-label={copy.search} onChange={(event) => onSearch?.(event.target.value)} />
                </label>
                {onMore ? <button type="button" className="aw-btn" onClick={onMore}>{copy.more}</button> : null}
            </header>
            <div className="aw-stage">
                <WorldActivityContext.Provider value={workforce.activity}>
                    {stage}
                    {worldState?.agents.length && workforce.needsLot && (!stage || site.status === 'empty' || site.status === 'idle') ? <EmptyAgentLot /> : null}
                </WorldActivityContext.Provider>
                {workforce.overlay}
                <SiteSign site={site} copy={copy} onAction={onSiteAction} />
                {hudLine ? <p className="aw-hud aw-hud--top">{hudLine}</p> : null}
                {notInView ? <p className="aw-hud">{fillCopy(copy.notInView, { n: notInView })}</p> : null}
                <LeftDrawer
                    copy={copy}
                    open={open}
                    tab={tab}
                    wide={tab === 'selected' && selected != null}
                    onToggle={() => setOpen((value) => !value)}
                    onClose={() => setOpen(false)}
                    onTab={choose}
                    selected={selected}
                    panels={{ ...tabPanels, ...workforce.panels, agents: hostRoster && workforce.panels.agents
                        ? <>{hostRoster}{workforce.panels.agents}</> : hostRoster ?? workforce.panels.agents }}
                    placeTab={placeTab}
                    onPlaceTab={setPlaceTab}
                    onPlace={openPlace}
                    placePanel={placePanels?.[placeTab]}
                    rows={{ needsYou: worldState ? [] : asks, chats, agents: worldState ? [] : agents, selected: [], reviews, changes, places }}
                />
            </div>
            <WorldTimeline copy={copy} value={replay} onChange={changeReplay} />
            {prompt ? <div className="aw-prompt">{prompt}</div> : null}
        </section>
    );
}

export type { AgentWorldSurfaceProps, SiteSignState, AgentWorldCopy, AgentWorldTab, PlaceTab, ReplaySelection } from './agentWorldTypes';
export { focusFromViewSpec } from './agentWorldTypes';
export { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
