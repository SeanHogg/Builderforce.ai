/** The shared World shell owns the header (or, under a host's page header, just its tools), the HUD, the left drawer and the timeline. An embedded knowledge view publishes its root, review and history through WorldGraphContext. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@builderforce/design-system/react';
import { ACTIONS, AFFORD, kindOfPlace } from '../stage/interaction/affordances';
import '../stage/interaction/interaction.css';
import { WorkspaceSiteContext } from '../stage/world/hq/siteContext';
import { ConstructionSiteContext } from '../stage/world/construction/constructionSite';
import { useWorldSite } from './useWorldSite';
import { fillTemplate } from '../template';
import { reviewCrewAgents, withReviewCrew } from '@builderforce/agent-world/stage';
import { personAgent, WorldActivityContext } from './worldActivity';
import { useWorldActivity } from './useWorldActivity';
import { EmptyAgentLot } from '../stage/agents/EmptyAgentLot';
import { StageRegistryContext, useStageRegistry } from '../stage/stageRegistry';
import { panelShareOf } from '../stage/interaction/frameBeside';
import { replayCommits, WorldGraphContext, type GraphChrome, type RigChrome, type SceneChrome } from './worldGraph';
import type { AgentWorldSurfaceProps, ReplaySelection, SiteSignState } from './agentWorldTypes';
import { isPlaceTab, placeGroupOf } from './agentWorldTypes';
import { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
import { CONNECT_HOSTS } from './connectHosts';
import { CONSOLIDATION_ROWS } from './consolidationMap';
import { FullViews, type FullViewContext } from './FullViews';
import { LeftDrawer } from './LeftDrawer';
import { ObjectPanel } from './ObjectPanel';
import { SelectedPane } from './SelectedPane';
import { readRaw, remember, SHELL_KEYS } from './shellStorage';
import { SiteSign, visibleSignAction } from './SiteSign';
import { StageVeil } from './StageVeil';
import { useShellState } from './useShellState';
import { useWorldKeys } from './useWorldKeys';
import { useStageWatchdog } from './useStageWatchdog';
import { ToastContext, useToast } from './useToast';
import { WorldCoach } from './WorldCoach';
import { goTo, type GoContext } from './worldGo';
import { WorldHeader } from './WorldHeader';
import { WorldHeaderTools, type WorldHeaderToolsProps } from './WorldHeaderTools';
import { WorldHud } from './WorldHud';
import { DEFAULT_STAGES, type MenuContext } from './worldMenus';
import { WorldModeContext } from './worldMode';
import { WorldNavRail } from './WorldNavRail';
import { WorldTimeline } from './WorldTimeline';
import { MAX_IMAGE_BYTES } from '../surface/usePinpoint';
import './agentWorldSurface.css';
import './worldHud.css';

/** Where each default stage flies (mockup §13): the Board, the code city, then the yards and kiosks the host draws. */
const DEFAULT_STAGE_TARGETS: Readonly<Record<(typeof DEFAULT_STAGES)[number]['id'], string>> = {
    idea: 'panel:board', make: 'ptab:places', run: 'place:OPS', measure: 'place:INSIGHTS', reach: 'place:LAUNCH',
};

/** The header and HUD menus What's where's `pop:` targets open (mockup ids). */
const POP_MENUS: Readonly<Record<string, string>> = {
    proj: '[data-testid="agent-world-project"]', views: '[data-testid="agent-world-views"]', more: '[data-testid="agent-world-more"]', q: '.aw-hud-slot button[aria-haspopup="menu"]',
};
const PINPOINT_TYPES = 'image/png,image/jpeg,image/webp';

export function AgentWorldSurface({
    copy: copyProp, stage, worldState, replayHistory, listedAgentIds, people, onAnswer, onPause, canPause, site, onSiteAction, replay: replayProp, onReplay,
    initialTab = 'needsYou', initiallyOpen = true, widePanel, stageLabels, onTab, focusTab, interactive = true,
    asks = [], chats = [], agents = [], selected = null, reviews = [], changes = [], places = [], tabPanels, placePanels, onPlace,
    siteName, onSearch, onMore, hud, prompt, notInView, stages, onStage, projects, onProject, onLibrary, onPinpoint, onOpenOnGithub,
    budget, branch, events, editorTree, objectView, room, board, connectHosts = CONNECT_HOSTS, onConnect, consolidation = CONSOLIDATION_ROWS, onGo, rewind,
    header = 'shell',
}: AgentWorldSurfaceProps) {
    // A host with its own page header: no header row here, and the tools go into the host's mount.
    const hostTools = header === 'shell' ? undefined : header.tools;
    const copy = useMemo(() => ({ ...AGENT_WORLD_COPY_EN, ...copyProp }), [copyProp]);
    const shell = useShellState({ initialTab, initiallyOpen, focusTab, selectedId: selected?.id, onTab });
    const { open, setOpen, tab, setTab, choose, pickedPlace, setPickedPlace, hostPlace, setHostPlace, placeTab, setPlaceTab, pickPlaceTab, fullView, openFull, closeFull } = shell;
    const siteSelection = places.find(row => row.id === pickedPlace);
    const drawerSelection = siteSelection ?? people?.find(row => row.id === pickedPlace) ?? selected;
    const [replay, setReplay] = useState<ReplaySelection>(replayProp ?? { mode: 'live' });
    const toast = useToast();
    const [coachOpen, setCoachOpen] = useState(false);
    const closeCoach = () => { setCoachOpen(false); remember(SHELL_KEYS.coachSeen, '1', 'local'); };
    const searchRef = useRef<{ focus(): void }>(null);
    const surface = useRef<HTMLElement>(null);
    const pinpointInput = useRef<HTMLInputElement>(null);
    // The timeline's scrub cursor (ms); undefined at the live head.
    const [scrubAt, setScrubAt] = useState<number>();

    useEffect(() => { if (replayProp) setReplay(replayProp); }, [replayProp]);
    const [scene, publishScene] = useState<SceneChrome | null>(null);
    // A stored or requested Editor tab has nothing to show until a host passes its panel or tree, or the stage has a code pane.
    const stageCode = !!scene?.code && !tabPanels?.editor;
    const hasEditor = Boolean(tabPanels?.editor || editorTree || stageCode);
    useEffect(() => { if (tab === 'editor' && !hasEditor) setTab('needsYou'); }, [tab, hasEditor, setTab]);
    // An object opened while the drawer is shut opens it (object mode lives in the drawer).
    const hasObject = objectView != null;
    useEffect(() => { if (hasObject) setOpen(true); }, [hasObject, setOpen]);

    const [query, setQuery] = useState('');
    const [graph, publish] = useState<GraphChrome | null>(null);
    const [rig, publishRig] = useState<RigChrome | null>(null);
    // WP-F's gate-anchored sign: the stage publishes the anchor, and the shell's one SiteSign is portalled into it.
    const [signAnchor, publishSiteSign] = useState<HTMLElement | null>(null);
    const [views, setViews] = useState<HTMLDivElement | null>(null);
    const [hudSlot, setHudSlot] = useState<HTMLDivElement | null>(null);
    const [panel, setPanel] = useState<HTMLDivElement | null>(null);
    const [elevator, setElevator] = useState<HTMLDivElement | null>(null);
    const [editorMount, setEditorMount] = useState<HTMLDivElement | null>(null);
    // The coach shows once per person, when the 3D world first draws (mockup: `if (glOk && !coachSeen())`).
    const worldDraws = !!rig && !!graph && !graph.noWebgl;
    useEffect(() => {
        if (!worldDraws) setCoachOpen(false);
        else if (interactive && !readRaw(SHELL_KEYS.coachSeen, 'local')) setCoachOpen(true);
    }, [interactive, worldDraws]);
    const tabVisible = open && !fullView && !hasObject;
    // The drawer's share of the stage, read when the stage frames an opened object beside it.
    const panelShare = useCallback(() => {
        const root = surface.current;
        return panelShareOf(root?.querySelector<HTMLElement>('.aw-drawer')?.offsetWidth ?? 0, root?.querySelector<HTMLElement>('.aw-stage')?.clientWidth ?? 0);
    }, []);
    const graphShell = useMemo(() => ({ copy, tab, open: tabVisible, placeTab, panel, views, hud: hudSlot, elevator, editor: editorMount, choose, place: pickPlaceTab, replay, publish, publishScene, publishRig, publishSiteSign, panelShare }),
        [copy, tab, tabVisible, placeTab, panel, views, hudSlot, elevator, editorMount, choose, pickPlaceTab, replay, panelShare]);
    const watchdog = useStageWatchdog({ hasStage: stage != null, published: graph != null });
    const effectiveSite: SiteSignState = graph?.site ?? site ?? watchdog;
    // A published stage that is loading keeps the world visible (a run is live); only an unpublished stage is veiled while loading.
    const veilSite: SiteSignState = graph && effectiveSite.status === 'loading' ? { status: 'ready' } : effectiveSite;
    const actOnSite = graph ? graph.act : onSiteAction;
    const replaying = replay.mode !== 'live';
    // A new replay source starts from its own head.
    useEffect(() => { setScrubAt(undefined); }, [replay]);
    // Scrubbed back in the live session (with a host that can rewind): the world as it was then, under the replay bar.
    const rewound = scrubAt !== undefined && !replaying && !!rewind;
    const live = !replaying && !rewound;
    const activityState = useMemo(() => {
        if (rewound) return rewind!(scrubAt!);
        if (!replaying) return worldState;
        if (!graph || !replayHistory) return undefined;
        const commits = replayCommits(graph.commits, replay);
        return replayHistory(scrubAt === undefined ? commits : commits.filter(c => Date.parse(c.at) <= scrubAt));
    }, [rewound, rewind, scrubAt, replaying, worldState, graph?.commits, replayHistory, replay]);
    // A live review run's workers stand in the World as crew (P7.1); a replay or scrub draws the past from history alone.
    const reviewCrew = graph?.reviewCrew ?? null;
    const crew = useMemo(() => live ? reviewCrewAgents(reviewCrew, lane => fillTemplate(copy.reviewerName, { n: lane.id + 1 })) : [], [live, reviewCrew, copy.reviewerName]);
    const crewState = useMemo(() => withReviewCrew(activityState, crew), [activityState, crew]);
    // The stages drawing here, counted whether or not an agent is active (the lot covers only a shell with none).
    const stageRegistry = useStageRegistry();
    const workforce = useWorldActivity({ world: crewState, copy, tab, open: tabVisible, live, choose, onAnswer, onPause, canPause, chats, listed: live && tabPanels?.agents ? listedAgentIds : undefined });
    const stageActivity = useMemo(() => {
        const activity = workforce.activity;
        if (!live || !people?.length || !activity) return activity;
        return { ...activity, agents: [...activity.agents, ...people.map(personAgent)],
            selectAgent(id: string) {
                if (!people.some(row => row.id === id)) return activity.selectAgent(id);
                setPickedPlace(id);
                choose('selected');
            } };
    }, [workforce.activity, people, live, choose, setPickedPlace]);

    // The shell's DOM: its own section, plus the host header's mount its tools are portalled into.
    const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
        surface.current?.querySelector<T>(selector) ?? hostTools?.querySelector<T>(selector) ?? null;
    useWorldKeys(interactive, {
        find, coachOpen: !!graph && coachOpen, closeCoach, fullView: !!fullView, closeFull, drawerOpen: open, closeDrawer: shell.toggleDrawer,
        walking: () => shell.modeRef.current === 'walk', stopWalking: () => shell.setMode('look'), focus: workforce.focus, toggleDrawer: shell.toggleDrawer, showSelected: () => choose('selected'),
    });

    const hostRoster = live ? tabPanels?.agents : undefined;
    const hostChats = live ? tabPanels?.chats : undefined;
    const openShellPlace = (id: string) => {
        setHostPlace(!isPlaceTab(id));
        if (isPlaceTab(id)) setPlaceTab(id);
        choose('places');
        onPlace?.(id);
    };
    const pickSitePlace = (id: string) => {
        setPickedPlace(id);
        choose('selected');
    };
    const focusPanel = useCallback(() => { setOpen(true); choose('selected'); }, [setOpen, choose]);
    // The world's places, their run state and the host's ONE place-action source (the object panel's Play / Publish).
    const { site: worldSite, openPlace } = useWorldSite({ places, openPlace: openShellPlace, pickPlace: pickSitePlace, picked: pickedPlace,
        objectView, canOpen: !!onPlace, focusPanel, room });
    const search = (value: string) => { setQuery(value); graph?.search(value); onSearch?.(value); };
    const changeReplay = useCallback((next: ReplaySelection) => {
        setReplay(next);
        onReplay?.(next);
    }, [onReplay]);
    const notWired = (label: string) => toast.api.say(fillTemplate(copy.notWired, { name: label }));
    const focusSearch = () => searchRef.current?.focus();
    const backToLive = () => { setScrubAt(undefined); changeReplay({ mode: 'live' }); };
    const menu: MenuContext = { openFull, focusSearch, act: graph?.act, setFlat: graph?.setFlat, nav: rig?.nav, host: onMore, notWired };
    const openMenu = (id: string) => {
        const selector = POP_MENUS[id];
        const menuEl = selector ? find(selector) : null;
        if (!menuEl) return false;
        if (menuEl instanceof HTMLDetailsElement) menuEl.open = true;
        else if (menuEl.getAttribute('aria-expanded') !== 'true') menuEl.click();
        return true;
    };
    const openSource = () => {
        const pop = surface.current?.querySelector<HTMLElement>('.aw-srcpop');
        if (pop?.hidden) surface.current?.querySelector<HTMLButtonElement>('.aw-source__more')?.click();
    };
    const go: GoContext = { choose, openPlace, openFull, focusSearch, graph, rig, scene, openSource, openMenu, pickStage: id => pickStage(id), more: onMore, host: onGo, hasPlace: id => !!onPlace && places.some(p => p.id === id), hasEditor, hasBoard: board != null };
    // Pinpoint without a host picker: the stage reads the screenshot; too large a file is refused here, with a reason.
    const pinpoint = () => {
        if (onPinpoint) return onPinpoint();
        if (graph?.pinpoint) return pinpointInput.current?.click();
        toast.api.say(copy.pinpointToast);
    };
    const pinpointFile = (file: File | undefined) => {
        if (!file) return;
        if (file.size > MAX_IMAGE_BYTES) { toast.api.say(copy.pinpointTooLarge); return; }
        graph?.pinpoint?.(file);
    };
    const pickStage = (id: string) => {
        if (onStage) return onStage(id);
        const target = DEFAULT_STAGE_TARGETS[id as keyof typeof DEFAULT_STAGE_TARGETS];
        if (!target || !goTo(target, go)) notWired(stages?.find(s => s.id === id)?.title ?? id);
    };
    const needsCount = worldState ? activityState?.asks.length ?? 0 : asks.length;
    const hostLine = [graph && hud?.breadcrumb, hud?.question, hud?.colourBy, hud?.height].filter(Boolean).join(' · ');
    const fullCtx: FullViewContext = { copy, board, connectHosts, onConnect, consolidation, onGo: target => { if (goTo(target, go)) closeFull(); else notWired(target); } };
    const override = objectView ? <ObjectPanel copy={copy} view={objectView} /> : fullView ? <FullViews view={fullView} ctx={fullCtx} onBack={closeFull} /> : undefined;
    const placeGroup = placeGroupOf(placeTab);
    const stageCard = graph && !drawerSelection && !tabPanels?.selected;
    // A host's opened object is object mode, drawn by the ONE ObjectPanel (`objectView`, the drawer's override above).
    const selectedPane = (
        <SelectedPane key={drawerSelection?.id ?? 'none'} copy={copy} events={events} initial={tabPanels?.selected || (drawerSelection && !siteSelection) ? 'agent' : 'object'}
            agent={tabPanels?.selected ?? (drawerSelection && !siteSelection ? <p className="aw-rows"><span>{drawerSelection.title}</span>{drawerSelection.detail ? <small> {drawerSelection.detail}</small> : null}</p> : undefined)}
            object={siteSelection ? <span className="aw-actbar__name">
                <Icon name={AFFORD[kindOfPlace(siteSelection) ?? 'door'].icon} size={13} /><span>{siteSelection.title}</span>
                <button className="aw-btn aw-actbar__chip" type="button" data-act="open" onClick={() => openPlace(siteSelection.id)}>
                    <Icon name={ACTIONS.open.icon} size={13} /><span>{copy[ACTIONS.open.label]}</span></button></span>
                : stageCard ? <div ref={setPanel} data-world-graph-panel="" /> : undefined} />
    );
    // The stage's code pane is portalled into the Editor's pane while the tab is open.
    const editor = hasEditor ? <div className="aw-edwrap">{editorTree ? <div className="aw-edtree" aria-label={copy.editorFiles}>{editorTree}</div> : null}
        <div className="aw-edpane">{tabPanels?.editor ?? (stageCode ? <div ref={setEditorMount} data-world-editor="" /> : <p className="aw-empty">{copy.emptyEditor}</p>)}</div></div> : undefined;
    // The empty lot draws its own Flat control; the control column stands for a stage, before and after it publishes.
    const lotShown = stageRegistry.needsLot && (!stage || effectiveSite.status === 'empty' || effectiveSite.status === 'idle');
    const siteSign = <SiteSign site={effectiveSite} plan={graph?.plan} diagnostics={graph?.diagnostics} copy={copy} onAction={actOnSite} />;
    const headerTools: WorldHeaderToolsProps = { copy, graph, stages, onStage: pickStage, places, query, onQuery: search, onPickPlace: openPlace, setViews, menu, onPinpoint: pinpoint, searchRef };

    return (
        <ToastContext.Provider value={toast.api}>
        <section ref={surface} className="aw-shell" data-testid="agent-world-surface" aria-label={copy.aria} data-open={open || undefined}>
            {header === 'shell' ? <WorldHeader {...headerTools} siteName={siteName} projects={projects} onProject={onProject}
                onLibrary={(action, label) => (onLibrary ? onLibrary(action) : notWired(label))} />
                : hostTools ? createPortal(<div className="aw-header-tools" role="group" aria-label={copy.headerTools} data-testid="agent-world-header-tools">
                    <WorldHeaderTools {...headerTools} compact /></div>, hostTools) : null}
            <input ref={pinpointInput} type="file" accept={PINPOINT_TYPES} hidden data-testid="agent-world-pinpoint-file"
                onChange={event => { pinpointFile(event.target.files?.[0]); event.target.value = ''; }} />
            <WorldModeContext.Provider value={shell.modeValue}>
            <div className="aw-stage" data-site-status={effectiveSite.status} data-mode={shell.mode}>
                <WorkspaceSiteContext.Provider value={worldSite}><ConstructionSiteContext.Provider value={effectiveSite}><WorldActivityContext.Provider value={stageActivity}>
                    <div className="aw-stage__content"><StageRegistryContext.Provider value={stageRegistry.registry}><WorldGraphContext.Provider value={graphShell}>{stage}</WorldGraphContext.Provider></StageRegistryContext.Provider></div>
                    {veilSite.status !== 'ready' ? <StageVeil site={veilSite} copy={copy} diagnostics={graph?.diagnostics} onAction={actOnSite}
                        actionShown={Boolean(actOnSite && visibleSignAction(veilSite, graph?.plan, graph?.diagnostics))} /> : null}
                    {lotShown ? <EmptyAgentLot labels={stageLabels} /> : null}
                </WorldActivityContext.Provider></ConstructionSiteContext.Provider></WorkspaceSiteContext.Provider>
                {workforce.overlay}
                {signAnchor ? createPortal(siteSign, signAnchor) : siteSign}
                <WorldHud copy={copy} scene={graph ? scene : null} breadcrumb={hostLine || undefined} setHudSlot={setHudSlot} needsCount={needsCount} onNeeds={() => choose('needsYou')}
                    notInView={notInView} onNotInView={graph ? () => { if (!graph.showView('list')) notWired(copy.tabPlaces); } : undefined}
                    live={live} onBackToLive={backToLive} onOpenOnGithub={replaying && onOpenOnGithub ? () => onOpenOnGithub(replay) : undefined} focus={workforce.focus} />
                {graph?.noWebgl ? <p className="hud aw-nogl" role="status" data-testid="agent-world-nogl">{copy.noWebgl}</p> : null}
                {graph || (stage != null && !lotShown) ? <WorldNavRail copy={copy} rig={rig} flat={graph?.flat} onFlat={graph?.setFlat} onHelp={worldDraws ? () => setCoachOpen(true) : undefined} /> : null}
                {graph ? <div ref={setElevator} className="hud aw-elevator" data-testid="agent-world-elevator" /> : null}
                {graph && coachOpen ? <WorldCoach copy={copy} onClose={closeCoach} /> : null}
                {toast.node}
                <LeftDrawer
                    copy={copy}
                    open={open}
                    tab={tab}
                    wide={!!override || tab === 'selected' && (widePanel || selected != null)}
                    onToggle={shell.toggleDrawer}
                    onClose={shell.toggleDrawer}
                    onTab={choose}
                    selected={drawerSelection}
                    needsCount={needsCount}
                    placeGroup={placeGroup}
                    override={override}
                    panels={{ ...tabPanels, selected: selectedPane, editor, ...workforce.panels, places: hostPlace ? tabPanels?.places : undefined,
                        chats: hostChats && workforce.panels.chats ? <>{hostChats}{workforce.panels.chats}</> : hostChats ?? workforce.panels.chats,
                        agents: hostRoster && workforce.panels.agents ? <>{hostRoster}{workforce.panels.agents}</> : hostRoster ?? workforce.panels.agents }}
                    placeTab={placeTab}
                    onPlaceTab={pickPlaceTab}
                    onPlace={openPlace}
                    placePanel={tab === 'places' && !hostPlace ? placePanels?.[placeTab] : undefined}
                    graphMount={graph && (tab === 'reviews' || tab === 'changes' && graph.hasChanges || tab === 'places' && placeGroup !== 'app' && !placePanels?.[placeTab] && !(hostPlace && tabPanels?.places)) ? setPanel : undefined}
                    rows={{ needsYou: worldState ? [] : asks, chats, agents: crewState?.agents.map(agent => ({ id: agent.id, title: agent.name ?? agent.role, ...(agent.task && { detail: agent.task }) })) ?? agents, selected: [], reviews, changes, places, editor: [] }}
                />
            </div>
            </WorldModeContext.Provider>
            <WorldTimeline activity={worldState?.files} waits={worldState?.asks} pauses={worldState?.pauses} reviews={graph?.reviewMarks} onScrub={setScrubAt} openChanges={() => choose('changes')} copy={copy} value={replay} commits={graph?.commits} historyMessage={graph?.historyMessage}
                onChange={changeReplay} branch={branch} budget={budget} />
            {prompt ? <div className="aw-prompt">{prompt}</div> : null}
        </section>
        </ToastContext.Provider>
    );
}

export type { AgentWorldSurfaceProps, WorldStage, SiteSignState, AgentWorldCopy, AgentWorldTab, PlaceTab, ReplaySelection, ObjectViewModel, ConnectHost, WorldBudget, LibraryAction, WorldHeaderHost } from './agentWorldTypes';
export { focusFromViewSpec } from './agentWorldTypes';
export { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
export { StageVeil } from './StageVeil';
