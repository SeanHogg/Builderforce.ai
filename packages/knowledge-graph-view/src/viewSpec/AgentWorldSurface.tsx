/** The shared World shell owns the left drawer and timeline. An embedded knowledge view publishes its root, review and history through WorldGraphContext. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@builderforce/design-system/react';
import { WorkspaceSiteContext } from '../stage/agents/WorkspaceSite';
import { WorldActivityContext } from './worldActivity';
import { useWorldActivity } from './useWorldActivity';
import { EmptyAgentLot } from '../stage/agents/EmptyAgentLot';
import { replayCommits, WorldGraphContext, type GraphChrome } from './worldGraph';
import type { AgentWorldSurfaceProps, AgentWorldTab, PlaceTab, ReplaySelection } from './agentWorldTypes';
import { AGENT_WORLD_TABS, isPlaceTab } from './agentWorldTypes';
import { fillTemplate } from '../template';
import { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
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
    replayHistory,
    listedAgentIds,
    people,
    onAnswer,
    site = { status: 'ready' },
    onSiteAction,
    replay: replayProp,
    onReplay,
    initialTab = 'needsYou',
    initiallyOpen = true,
    widePanel,
    stageLabels,
    onTab,
    focusTab,
    interactive = true,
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
    const [pickedPlace, setPickedPlace] = useState<string>();
    const siteSelection = places.find(row => row.id === pickedPlace);
    const drawerSelection = siteSelection ?? people?.find(row => row.id === pickedPlace) ?? selected;
    const [hostPlace, setHostPlace] = useState(true);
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
        setPickedPlace(undefined);
        setTab(focusTab.tab);
        if (focusTab.tab === 'places') setHostPlace(true);
        setOpen(true);
        rememberTab(focusTab.tab);
        onTab?.(focusTab.tab);
    }, [focusTab, onTab]);

    useEffect(() => {
        if (!selectedId) return;
        setPickedPlace(undefined);
        setTab('selected');
        setOpen(true);
        rememberTab('selected');
        onTab?.('selected');
    }, [selectedId, onTab]);

    useEffect(() => { if (replayProp) setReplay(replayProp); }, [replayProp]);

    useEffect(() => {
        if (!interactive) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== '[' || event.metaKey || event.ctrlKey || event.altKey) return;
            const target = event.target as HTMLElement | null;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
            event.preventDefault();
            setOpen((value) => !value);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [interactive]);

    const choose = useCallback((next: AgentWorldTab) => {
        setTab(next);
        setOpen(true);
        rememberTab(next);
        onTab?.(next);
    }, [onTab]);
    const [destinationsOpen, setDestinationsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [graph, publish] = useState<GraphChrome | null>(null);
    const [views, setViews] = useState<HTMLDivElement | null>(null);
    const [panel, setPanel] = useState<HTMLDivElement | null>(null);
    const pickPlaceTab = useCallback((next: PlaceTab) => { setPlaceTab(next); setHostPlace(false); }, []);
    const graphShell = useMemo(() => ({ copy, tab, open, placeTab, panel, views, choose, place: pickPlaceTab, replay, publish }), [copy, tab, open, placeTab, panel, views, choose, pickPlaceTab, replay]);
    const effectiveSite = graph?.site ?? site;
    const live = replay.mode === 'live';
    const activityState = useMemo(() => live ? worldState : graph && replayHistory ? replayHistory(replayCommits(graph.commits, replay)) : undefined, [live, worldState, graph?.commits, replayHistory, replay]);
    const workforce = useWorldActivity({ world: activityState, copy, tab, open, live, choose, onAnswer, chats, listed: live && tabPanels?.agents ? listedAgentIds : undefined });
    const stageActivity = useMemo(() => {
        const activity = workforce.activity;
        if (!live || !people?.length || !activity) return activity;
        return { ...activity, agents: [...activity.agents, ...people.map(row => ({ id: row.id, name: row.title, role: row.title }))],
            selectAgent(id: string) {
                if (!people.some(row => row.id === id)) return activity.selectAgent(id);
                setPickedPlace(id);
                choose('selected');
            } };
    }, [workforce.activity, people, live, choose]);
    const hostRoster = live ? tabPanels?.agents : undefined;
    const hostChats = live ? tabPanels?.chats : undefined;
    const openPlace = (id: string) => {
        setHostPlace(!isPlaceTab(id));
        if (isPlaceTab(id)) setPlaceTab(id);
        choose('places');
        onPlace?.(id);
    };
    const pickSitePlace = (id: string) => {
        setPickedPlace(id);
        choose('selected');
    };
    const search = (value: string) => { setQuery(value); graph?.search(value); onSearch?.(value); };
    const changeReplay = (next: ReplaySelection) => {
        setReplay(next);
        onReplay?.(next);
    };
    const hudLine = [hud?.breadcrumb, hud?.question, hud?.colourBy, hud?.height].filter(Boolean).join(' · ');

    return (
        <section className="aw-shell" data-testid="agent-world-surface" aria-label={copy.aria} data-open={open || undefined}>
            <header className="aw-header" data-testid="agent-world-header">
                <Icon name="apps" size={19} />
                {graph && graph.sites.length > 1 ? <select className="aw-header__site" aria-label={graph.sitesLabel} value={graph.root ?? ''} onChange={event => graph.selectRoot(event.target.value)}>
                    {graph.sites.map(s => <option key={s.rootId} value={s.rootId}>{s.title}</option>)}
                </select> : <p className="aw-header__site">{siteName ?? graph?.sites[0]?.title ?? copy.signTitle}</p>}
                <details className="aw-destinations" onToggle={event => setDestinationsOpen(event.currentTarget.open)}><summary className="aw-btn"><Icon name="pin" size={14} />{copy.tabPlaces}</summary>
                    <div className="aw-views__body">{destinationsOpen && places.map(row => <button type="button" key={row.id} onClick={event => {
                        event.currentTarget.closest('details')?.removeAttribute('open'); openPlace(row.id);
                    }}>{row.title}</button>)}</div>
                </details>
                {graph && <details className="aw-views"><summary className="aw-btn">{graph.viewsLabel}</summary><div ref={setViews} className="aw-views__body" /></details>}
                <div className="aw-field aw-header__search">
                    <span className="aw-sr">{copy.search}</span>
                    <input type="search" placeholder={copy.search} aria-label={copy.search} value={query} onChange={event => search(event.target.value)} onKeyDown={event => {
                        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); search(''); }
                    }} />
                    {query.trim() && <span className="aw-search-results">{places.filter(row => row.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(row =>
                        <button key={row.id} type="button" onClick={() => { search(''); openPlace(row.id); }}>{row.title}</button>)}</span>}
                </div>
                {onMore ? <button type="button" className="aw-btn" onClick={onMore}>{copy.more}</button> : null}
            </header>
            <div className="aw-stage" data-site-status={effectiveSite.status}>
                <WorkspaceSiteContext.Provider value={{ places, openPlace: pickSitePlace }}><WorldActivityContext.Provider value={stageActivity}>
                    <div className="aw-stage__content"><WorldGraphContext.Provider value={graphShell}>{stage}</WorldGraphContext.Provider></div>
                    {workforce.needsLot && (!stage || effectiveSite.status === 'empty' || effectiveSite.status === 'idle') ? <EmptyAgentLot labels={stageLabels} /> : null}
                </WorldActivityContext.Provider></WorkspaceSiteContext.Provider>
                {workforce.overlay}
                <SiteSign site={effectiveSite} plan={graph?.plan} diagnostics={graph?.diagnostics} copy={copy} onAction={graph ? graph.act : onSiteAction} />
                {hudLine ? <p className="aw-hud aw-hud--top">{hudLine}</p> : null}
                {notInView ? <p className="aw-hud">{fillTemplate(copy.notInView, { n: notInView })}</p> : null}
                <LeftDrawer
                    copy={copy}
                    open={open}
                    tab={tab}
                    wide={tab === 'selected' && (widePanel || selected != null)}
                    onToggle={() => setOpen((value) => !value)}
                    onClose={() => setOpen(false)}
                    onTab={choose}
                    selected={drawerSelection}
                    panels={{ ...tabPanels, selected: tabPanels?.selected ?? (siteSelection && <button className="aw-btn" type="button" onClick={() => openPlace(siteSelection.id)}>{siteSelection.title} <Icon name="external-link" size={14} /></button>), ...workforce.panels, places: hostPlace ? tabPanels?.places : undefined,
                        chats: hostChats && workforce.panels.chats ? <>{hostChats}{workforce.panels.chats}</> : hostChats ?? workforce.panels.chats,
                        agents: hostRoster && workforce.panels.agents ? <>{hostRoster}{workforce.panels.agents}</> : hostRoster ?? workforce.panels.agents }}
                    placeTab={placeTab}
                    onPlaceTab={pickPlaceTab}
                    onPlace={openPlace}
                    placePanel={tab === 'places' && !hostPlace ? placePanels?.[placeTab] : undefined}
                    graphMount={graph && (tab === 'selected' && !drawerSelection && !tabPanels?.selected || tab === 'reviews' || tab === 'changes' && graph.hasChanges || tab === 'places' && placeTab !== 'app' && !placePanels?.[placeTab] && !(hostPlace && tabPanels?.places)) ? setPanel : undefined}
                    rows={{ needsYou: worldState ? [] : asks, chats, agents: activityState?.agents.map(agent => ({ id: agent.id, title: agent.name ?? agent.role, ...(agent.task && { detail: agent.task }) })) ?? agents, selected: [], reviews, changes, places }}
                />
            </div>
            <WorldTimeline activity={worldState?.files} openChanges={() => choose('changes')} copy={copy} value={replay} commits={graph?.commits} historyMessage={graph?.historyMessage} onChange={changeReplay} />
            {prompt ? <div className="aw-prompt">{prompt}</div> : null}
        </section>
    );
}

export type { AgentWorldSurfaceProps, SiteSignState, AgentWorldCopy, AgentWorldTab, PlaceTab, ReplaySelection } from './agentWorldTypes';
export { focusFromViewSpec } from './agentWorldTypes';
export { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
