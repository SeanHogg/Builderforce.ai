/** The shared World shell owns the header (or, under a host's page header, just the location in it), the HUD, the view controls, the left drawer and the timeline. An embedded knowledge view publishes its root, review and history through WorldGraphContext. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import '../stage/interaction/interaction.css';
import { WorkspaceSiteContext } from '../stage/world/hq/siteContext';
import { ConstructionSiteContext } from '../stage/world/construction/constructionSite';
import { useWorldSite } from './useWorldSite';
import { useWorldInterior } from './interior/useWorldInterior';
import { InteriorStage } from '../stage/interior/InteriorStage';
import { fillTemplate } from '../template';
import { reviewCrewAgents, withLeads, withReviewCrew } from '@builderforce/agent-world/stage';
import { personAgent, WorldActivityContext } from './worldActivity';
import { useWorldActivity } from './useWorldActivity';
import { EmptyAgentLot } from '../stage/agents/EmptyAgentLot';
import { StageRegistryContext, useStageRegistry } from '../stage/stageRegistry';
import { panelShareOf } from '../stage/interaction/frameBeside';
import { CITY_VIEW, replayCommits, WorldGraphContext, WorldRigContext, type GraphChrome, type RigChrome, type SceneChrome } from './worldGraph';
import { railFlat, railRig, railSetFlat } from './worldRail';
import { createHeadingStore, WorldHeadingContext } from './worldHeading';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS } from '../labels';
import { isPlaceTab, type AgentWorldRow, type AgentWorldSurfaceProps, type LibraryAction, type ObjectViewModel, type ReplaySelection, type SiteSignState } from './agentWorldTypes';
import { PLACE_COPY } from './placeTitle';
import { useCodeTools } from './useCodeTools';
import { useTownFlights } from './useTownFlights';
import { useAwayFromSession } from './useAwayFromSession';
import { useWorldTowns } from './useWorldTowns';
import { WorldNotices } from './worldNotices';
import { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
import { CONNECT_HOSTS } from './connectHosts';
import { CONSOLIDATION_ROWS } from './consolidationMap';
import { FullViews, type FullViewContext } from './FullViews';
import { WorldSidePanel } from './WorldSidePanel';
import { LeftDrawer } from './LeftDrawer';
import { tabBodies } from './tabBodies';
import { isGroundTab, useGroundTools } from './systems/useGroundTools';
import { ObjectPanel } from './ObjectPanel';
import { DrawerSelection } from './DrawerSelection';
import { SessionList } from './sessions/SessionList';
import { PlacePanel } from './places/PlacePanel';
import { useOpenPlace } from './places/useOpenPlace';
import { useSessionChange } from './useSessionChange';
import { useSessionAsks, useSessionDetails } from './useSessionDetails';
import { readRaw, remember, SHELL_KEYS } from './shellStorage';
import { SiteSign, visibleSignAction } from './SiteSign';
import { StageVeil } from './StageVeil';
import { narrowViewport } from './WorldViewsMenu';
import { useShellState } from './useShellState';
import { usePanelFocus } from './usePanelFocus';
import { drawnPlace } from './usePanelFront';
import { useWorldKeys } from './useWorldKeys';
import { useRoomInside } from './useRoomInside';
import { useStageWatchdog } from './useStageWatchdog';
import { ToastContext, useToast } from './useToast';
import { WorldCoach } from './WorldCoach';
import { goTo, type GoContext } from './worldGo';
import { HeaderBrain } from './HeaderBrain';
import { WorldHeader } from './WorldHeader';
import { HeaderCrumbs, HeaderInPage, HeaderLogo, HeaderNeeds, HeaderSearch, worldCrumbs } from './WorldHeaderPlace';
import { WorldProjectMenu } from './WorldProjectMenu';
import { WorldViewTools } from './WorldViewTools';
import { WorldHud } from './WorldHud';
import { DEFAULT_STAGES, type MenuContext } from './worldMenus';
import { WorldModeContext } from './worldMode';
import { WorldNavRail } from './WorldNavRail';
import { WorldTimeline } from './WorldTimeline';
import { WorldFiguresContext } from '../stage/agents/figureMotion';
import { MAX_IMAGE_BYTES } from '../surface/usePinpoint';
import '../dsButton.css';
import './agentWorldSurface.css';
import './worldHud.css';

/**
 * Where each default stage flies (mockup §13), the first target here that can take it: the Board, the App kiosk (else the code
 * city's own tabs, where the editor's Make is), then the yards and kiosks the host draws. Every one is an object in the world.
 */
const DEFAULT_STAGE_TARGETS: Readonly<Record<(typeof DEFAULT_STAGES)[number]['id'], readonly string[]>> = {
    idea: ['panel:board'], make: ['place:APP', 'ptab:tests'], run: ['place:OPS'], measure: ['place:INSIGHTS'], reach: ['place:LAUNCH'],
};

/** The header, view and HUD menus What's where's `pop:` targets open (mockup ids). */
const POP_MENUS: Readonly<Record<string, string>> = {
    proj: '[data-testid="agent-world-project"]', views: '[data-testid="agent-world-views"]', more: '[data-testid="agent-world-more"]', q: '.aw-hud-slot button[aria-haspopup="menu"]',
};
const NO_PLACES: readonly AgentWorldRow[] = [];
/** The project has no city to draw, whatever the reason: the lot is the ground. */
const NO_CITY: ReadonlySet<SiteSignState['status']> = new Set(['idle', 'empty', 'not-here', 'error', 'load-failed'] as const);
const PINPOINT_TYPES = 'image/png,image/jpeg,image/webp';

export function AgentWorldSurface({
    copy: copyProp, stage, worldState, replayHistory, listedAgentIds, people, onAnswer, onPause, canPause, site, onSiteAction, replay: replayProp, onReplay,
    initialTab = 'needsYou', initiallyOpen, widePanel, stageLabels, onTab, focusTab, interactive = true, place, covered = place !== undefined,
    asks = [], chats = [], agents = [], selected = null, reviews = [], changes = [], places: hostPlaces = NO_PLACES, towns, tabPanels, placePanels, onPlace,
    siteName, onSearch, onMore, hud, notInView, stages, onStage, workspacePicker, projects, onProject, onLibrary, onPinpoint, onOpenOnGithub,
    budget, branch, events, editorTree, objectView: hostObject, room, board, connectHosts = CONNECT_HOSTS, onConnect, consolidation = CONSOLIDATION_ROWS, onGo, rewind, recorded, editing, interior,
    header = 'shell', hostNeedsCount = 0, notices = [], logo, controls, absent, visit, onVisited, spot, onVisit, onLeftTown, session, tools = session?.tools, viewsPlace = session?.views, onSearchReady, brain, fullScreen, sessions, build,
}: AgentWorldSurfaceProps) {
    // A host with its own page header: no header row here, and the location goes into the host's mount.
    const hostTools = header === 'shell' ? undefined : header.tools;
    const copy = useMemo(() => ({ ...AGENT_WORLD_COPY_EN, ...copyProp }), [copyProp]);
    // On a narrow screen an open drawer covers the sign's guidance, so there it starts collapsed unless the host says otherwise.
    const shell = useShellState({ initialTab, initiallyOpen: initiallyOpen ?? !(site?.guidance && narrowViewport()), focusTab, selectedId: selected?.id, onTab, entered: sessions?.entered });
    const { open, tab, setTab, choose, pickedPlace, setPickedPlace, placeTab, setPlaceTab, fullView, openFull, closeFull, setMode } = shell;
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
    // So it is with All sessions where the host has none.
    const sessionList = tabPanels?.sessions ?? (sessions && <SessionList sessions={sessions} copy={copy} />);
    const nothingAt = tab === 'editor' ? !hasEditor : tab === 'sessions' ? !sessionList : isGroundTab(tab) && !editing && !sessions;
    useEffect(() => { if (nothingAt) setTab('needsYou'); }, [nothingAt, setTab]);
    const [placePanel, setPlacePanel] = useState<HTMLDivElement | null>(null);
    const localPlace = shell.mode === 'design' ? 'room' : placeTab;
    // The compass's own store: a turning camera writes it, and only the rail's compass re-renders (`worldHeading.ts`).
    const [headingStore] = useState(createHeadingStore);
    const inside = useWorldInterior({ source: interior, copy, hostOpen: !!localPlace || hostObject != null, heading: headingStore });
    const closePlace = () => {
        setPlaceTab(null);
        if (shell.mode === 'design') setMode('look');
    };
    const details = useSessionDetails({ session, sessions, copy, openedTitle: hostObject?.title });
    // What is open in the panel, and what is shown there: a tab a person asked for comes in front of it, and it stays as it was behind.
    const placed = useOpenPlace({ place, focusTab, open, choose, surface, others: [inside.view?.title, details.shows, localPlace ?? undefined, hostObject?.title] }), { front, drop, ask } = placed;
    // The towns stand among the host's places; what a town or a building does is theirs.
    const town = useWorldTowns({ towns, places: hostPlaces, worldName: copy.worldCrumb, spot, onVisit, opened: placed.opened, layout: build?.layout }), { places } = town;
    const siteSelection = places.find(row => row.id === pickedPlace);
    const drawerSelection = siteSelection ?? people?.find(row => row.id === pickedPlace) ?? selected;
    const openedView = inside.view ?? details.view ?? (localPlace ? {
        title: copy[PLACE_COPY[localPlace]], chromeless: true, running: false, onClose: closePlace,
        body: placePanels?.[localPlace] ?? (localPlace === 'room' ? <p>{copy.modeDesignHint}</p> : <div ref={setPlacePanel} data-world-graph-panel="" />),
    } : hostObject);
    const objectView = front ? undefined : placed.view ?? openedView, { shown: shownPlace, covered: behind } = drawnPlace(localPlace, front, tab);
    const hasObject = objectView != null, objectShown = hasObject && !placed.view;
    const [query, setQuery] = useState('');
    const [graph, publish] = useState<GraphChrome | null>(null);
    const [rig, publishRig] = useState<RigChrome | null>(null);
    // The figures' ONE owner for this shell: its lot and its city stage share where every agent stands (`figureMotion.ts`).
    const [figures] = useState(() => ({}));
    // WP-F's gate-anchored sign: the stage publishes the anchor, and the shell's one SiteSign is portalled into it.
    const [signAnchor, publishSiteSign] = useState<HTMLElement | null>(null);
    const [views, setViews] = useState<HTMLDivElement | null>(null);
    const [diagrams, setDiagrams] = useState<HTMLDivElement | null>(null);
    const [hudSlot, setHudSlot] = useState<HTMLDivElement | null>(null);
    const [panel, setPanel] = useState<HTMLDivElement | null>(null);
    const [elevator, setElevator] = useState<HTMLDivElement | null>(null);
    const [editorMount, setEditorMount] = useState<HTMLDivElement | null>(null);
    // The coach shows once per person, when the 3D world first draws (mockup: `if (glOk && !coachSeen())`).
    // A published rig is a drawn world: the reviewed city, or the empty lot before anything is reviewed.
    const worldDraws = !!rig && !rig.noWebgl && !graph?.noWebgl;
    // Under a host's panel it could be neither read nor clicked, so it goes without being marked seen and opens once uncovered.
    useEffect(() => {
        if (!worldDraws || covered) setCoachOpen(false);
        else if (interactive && !readRaw(SHELL_KEYS.coachSeen, 'local')) setCoachOpen(true);
    }, [interactive, worldDraws, covered]);
    const tabVisible = open && !fullView && !hasObject;
    // The drawer's share of the stage, read when the stage frames an opened object beside it.
    const panelShare = useCallback(() => {
        const root = surface.current;
        return panelShareOf(root?.querySelector<HTMLElement>('.aw-drawer')?.offsetWidth ?? 0, root?.querySelector<HTMLElement>('.aw-stage')?.clientWidth ?? 0);
    }, []);
    const reviewOpen = !inside.view && !details.view && !localPlace && hostObject?.graphReview === true, graphReview = reviewOpen && !front;
    // A panel lays a diagram out through the scene the stage last published (read at call time: no re-render per scene).
    const sceneNow = useRef(scene);
    sceneNow.current = scene;
    const showDiagram = useCallback((id: string) => sceneNow.current?.showDiagram(id) ?? false, []);
    const graphShell = useMemo(() => ({ copy, tab: graphReview ? 'reviews' as const : shownPlace ? 'object' as const : tab, open: tabVisible || !!shownPlace || graphReview, placeTab: shownPlace, covered: behind && placePanel && { tab: behind, panel: placePanel }, panel: shownPlace || graphReview ? placePanel : panel, views, diagrams, hud: hudSlot, elevator, editor: editorMount, choose, place: setPlaceTab, replay, publish, publishScene, publishRig, publishSiteSign, panelShare, showDiagram }),
        [copy, tab, graphReview, tabVisible, shownPlace, behind, placePanel, panel, views, diagrams, hudSlot, elevator, editorMount, choose, setPlaceTab, replay, panelShare, showDiagram]);
    const watchdog = useStageWatchdog({ hasStage: stage != null, published: graph != null });
    const effectiveSite: SiteSignState = graph?.site ?? site ?? watchdog;
    // Once the stage has published, what its city is at is the site sign's to say: the ground, the towns and the sessions stay in view.
    // A card covers the World only before that, and where the stage itself fell.
    const veilSite: SiteSignState = graph && effectiveSite.status !== 'view-crashed' ? { status: 'ready' } : effectiveSite;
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
    // The towns' leads stand in the live World and in the session as it was; a replayed review shows its history alone.
    const ledState = useMemo(() => (activityState && !replaying ? withLeads(activityState, town.leads) : activityState), [activityState, replaying, town.leads]);
    const crewState = useMemo(() => withReviewCrew(ledState, crew), [ledState, crew]);
    // The stages drawing here, counted whether or not an agent is active (the lot covers only a shell with none).
    const stageRegistry = useStageRegistry();
    const workforce = useWorldActivity({ world: crewState, copy, tab, open: tabVisible, live, choose, onAnswer, onPause, canPause, chats, leads: town.leads, listed: live && tabPanels?.agents ? listedAgentIds : undefined });
    // What was picked, opened or asked for in the last session is let go, and another one opens uncovered (unless a link names a tab).
    useSessionChange(sessions?.entered, next => { shell.letGo(next !== null && !initiallyOpen); drop(); details.close(); workforce.letGo(); setScrubAt(undefined); setReplay(replayProp ?? { mode: 'live' }); });
    const stageActivity = useMemo(() => {
        const activity = workforce.activity;
        if (!live || !people?.length || !activity) return activity;
        return { ...activity, agents: [...activity.agents, ...people.map(personAgent)],
            selectAgent(id: string) {
                if (!people.some(row => row.id === id)) return activity.selectAgent(id);
                setPickedPlace(id);
                ask('selected');
            } };
    }, [workforce.activity, people, live, ask, setPickedPlace]);
    // Away from the city (another view of the same marks): the "View: X" crumb, and home or Esc comes back.
    const atView = !!graph?.view && graph.view !== CITY_VIEW;
    const viewCrumb = graph && atView ? { label: graph.views?.find(v => v.id === graph.view)?.label ?? graph.view!, onHome: () => { graph.showView(CITY_VIEW); } } : null;

    // The shell's DOM: its own section, plus the host header's mount its location is portalled into.
    const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
        surface.current?.querySelector<T>(selector) ?? hostTools?.querySelector<T>(selector) ?? null;
    const hq = useRoomInside({ room, copy, labels: stageLabels, outer: inside.crumbs(graph ? scene : null), away: atView || !!inside.scene });
    // The joined trail's first crumb is the city: climbing to it leaves a building, an object and the HQ room alike.
    const comeOut = () => { if (atView) graph!.showView(CITY_VIEW); hq.scene?.climb(0); };
    const noWebgl = !!(graph?.noWebgl || rig?.noWebgl), away = atView || !!inside.scene || (hq.scene?.crumbs.length ?? 0) > 1;
    useSessionAsks(sessions, { agents: () => ask('agents'), ground: () => { shell.letGo(true); drop(); setMode('look'); if (away) comeOut(); placed.close(openedView, true); } }, Boolean(build?.tool));
    const worldMode = useCodeTools(shell.modeValue, { places, sessions: sessions?.list, spot, rest: rig?.rest, inCode: atView || (!inside.scene && !!graph && (scene?.crumbs.length ?? 0) > 1) });
    const townsListed = useTownFlights({ town, towns, places, room, sessions, rig, comeOut, noWebgl, heading: copy.townsHeading, visit, onVisited, spot, onLeftTown, away });
    const awayFromSession = useAwayFromSession(visit, rig?.rest, sessions);
    const groundTools = useGroundTools({ tab, copy, places, sessions, editing, rig, away, comeOut, closePanel: () => { shell.toggleDrawer(); placed.close(openedView, true); } });
    const drawerFocus = usePanelFocus(surface, open || hasObject);
    const objectFocus = usePanelFocus(surface, hasObject);
    const panelFocus = hasObject ? objectFocus : drawerFocus;
    useWorldKeys(interactive, {
        panelOpened: panelFocus.opened, openSearch: covered ? undefined : () => searchRef.current?.focus(),
        find, coachOpen, closeCoach, leaveObject: inside.leave && (front ? drop : placed.view?.onClose ?? inside.leave), leavePiece: hq.leave, closeDiagram: scene?.diagram ? scene.diagram.close : undefined,
        leaveView: atView ? () => graph!.showView(CITY_VIEW) : undefined, fullView: !!fullView, closeFull, drawerOpen: open || hasObject, closeDrawer: () => { panelFocus.leave(); (objectView?.onClose ?? shell.toggleDrawer)(); },
        walking: () => shell.modeRef.current === 'walk', stopWalking: () => shell.setMode('look'), foldAsk: workforce.foldAsk, focus: workforce.focus, toggleDrawer: objectView?.onClose ?? shell.toggleDrawer, showSelected: () => ask('selected'),
    });

    const openShellPlace = (id: string) => {
        placed.uncover();
        inside.yieldPanel();
        details.close();
        if (id === 'room') setMode('design');
        else if (shell.mode === 'design') setMode('look');
        setPlaceTab(id !== 'room' && isPlaceTab(id) ? id : null);
        onPlace?.(id);
    };
    const pickSitePlace = (id: string) => { setPickedPlace(id); ask('selected'); };
    // The world's places, their run state and the host's ONE place-action source (the object panel's Play / Publish).
    const { site: worldSite, openPlace } = useWorldSite({ places, go: town.go, openPlace: openShellPlace, pickPlace: pickSitePlace, picked: pickedPlace,
        objectView: localPlace ? undefined : hostObject, canOpen: !!onPlace, focusPanel: placed.focusCovered, room, editing, interior: inside.door, sessions, build, towns: townsListed, openBuilding: placed.building, panelShare, copy });
    inside.opener.current = openPlace;
    const openId = worldSite.openId;
    const enterOpen = !inside.scene && !localPlace && openId && inside.door?.can(openId) ? () => inside.door!.enter(openId) : undefined;
    const search = (value: string) => { setQuery(value); graph?.search(value); onSearch?.(value); };
    const changeReplay = useCallback((next: ReplaySelection) => {
        setReplay(next);
        onReplay?.(next);
    }, [onReplay]);
    const notWired = (label: string) => toast.api.say(fillTemplate(copy.notWired, { name: label }));
    const focusSearch = useCallback(() => searchRef.current?.focus(), []);
    useEffect(() => { onSearchReady?.(focusSearch); return () => onSearchReady?.(null); }, [focusSearch, onSearchReady]);
    const backToLive = () => { setScrubAt(undefined); changeReplay({ mode: 'live' }); };
    const menu: MenuContext = { openFull, focusSearch, act: graph?.act, setFlat: railSetFlat(rig, graph), nav: rig?.nav, host: onMore, notWired };
    // The rail drives the rig through the mockup's rules: − leaves a building, reset drops the pick (`worldRail.ts`).
    const clearSelection = () => { setPickedPlace(undefined); graph?.clearSelection?.(); };
    const navRig = railRig(inside.rig ?? rig, { scene, clearSelection });
    const openMenu = (id: string) => {
        if (id === 'views' && viewsPlace) { viewsPlace.open?.(); return !!viewsPlace.open; }
        const selector = POP_MENUS[id];
        const menuEl = selector ? find(selector) : null;
        if (!menuEl) return false;
        if (id === 'q') worldMode.code?.show(true);
        if (menuEl instanceof HTMLDetailsElement) menuEl.open = true;
        else if (menuEl.getAttribute('aria-expanded') !== 'true') menuEl.click();
        return true;
    };
    const openSource = () => {
        const pop = surface.current?.querySelector<HTMLElement>('.aw-srcpop');
        if (pop?.hidden) surface.current?.querySelector<HTMLButtonElement>('.aw-source__more')?.click();
    };
    const go: GoContext = { choose: ask, openPlace, openFull, focusSearch, graph, rig, scene, openSource, openMenu, pickStage: id => pickStage(id), more: onMore, host: onGo, hasPlace: id => !!onPlace && places.some(p => p.id === id),
        landmarkPlace: landmark => (onPlace ? places.find(p => p.landmark === landmark)?.id : undefined), hasEditor, hasBoard: board != null };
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
        const targets = Object.hasOwn(DEFAULT_STAGE_TARGETS, id) ? DEFAULT_STAGE_TARGETS[id as keyof typeof DEFAULT_STAGE_TARGETS] : [];
        if (!targets.some(target => goTo(target, go))) notWired(stages?.find(s => s.id === id)?.title ?? id);
    };
    const needsCount = (worldState ? activityState?.asks.length ?? 0 : asks.length) + (live ? hostNeedsCount : 0);
    const hostLine = [graph && hud?.breadcrumb, hud?.question, hud?.colourBy, hud?.height].filter(Boolean).join(' · ');
    const fullCtx: FullViewContext = { copy, board, connectHosts, onConnect, consolidation, onGo: target => { if (goTo(target, go)) closeFull(); else notWired(target); } };
    const opened = openedView && enterOpen ? { ...openedView, onEnter: enterOpen } : openedView;
    const panelObject: ObjectViewModel | null | undefined = reviewOpen && opened ? {
        ...opened, body: <>{opened.body}<div ref={setPlacePanel} data-world-graph-panel="" /></>,
    } : opened;
    const override = fullView ? <FullViews view={fullView} ctx={fullCtx} onBack={closeFull} /> : undefined;
    const selectedPane = <DrawerSelection copy={copy} events={events} drawerSelection={drawerSelection} siteSelection={siteSelection}
        custom={tabPanels?.selected} graph={!!graph} setPanel={setPanel} openPlace={openPlace} />;
    // The stage's code pane is portalled into the Editor's pane while the tab is open.
    const editor = hasEditor ? <div className="aw-edwrap">{editorTree ? <div className="aw-edtree" aria-label={copy.editorFiles}>{editorTree}</div> : null}
        <div className="aw-edpane">{tabPanels?.editor ?? (stageCode ? <div ref={setEditorMount} data-world-editor="" /> : <p className="aw-empty">{copy.emptyEditor}</p>)}</div></div> : undefined;
    // The empty lot publishes its rig to the ONE control column, which stands for a stage before and after it publishes;
    // the List view has no world to move around in (mockup: `body[data-view="list"] #zoomrail { display: none }`).
    const lotShown = stageRegistry.needsLot && (!stage || NO_CITY.has(effectiveSite.status));
    const railShown = (!!graph || stage != null || lotShown) && graph?.view !== 'list';
    const siteSign = <SiteSign siteName={siteName} site={effectiveSite} plan={graph?.plan} diagnostics={graph?.diagnostics} copy={copy} onAction={actOnSite} />;
    const labels = stageLabels ?? DEFAULT_KNOWLEDGE_GRAPH_LABELS;
    // A host that keeps where the person is flies out over the whole World, its towns with it; else the camera goes to its resting view.
    const backToWorld = () => {
        placed.close(openedView);
        comeOut();
        if (onVisit) { clearSelection(); onVisit(null); } else navRig?.nav('reset');
    };
    const inHeader = {
        place: <HeaderCrumbs label={copy.location} crumbs={worldCrumbs({ copy, onWorld: backToWorld, trail: town.trail, climb: town.climb, session: awayFromSession ? undefined : session && { name: session.name, onDetails: details.view && !objectShown ? placed.uncover : details.toggle }, opened: (placed.view ? placed.building && town.trail[2] : details.view) ? undefined : objectView?.title })} />,
        search: <HeaderSearch copy={copy} onSearch={focusSearch} />,
        needs: <HeaderNeeds copy={copy} needs={needsCount} onNeeds={() => { details.close(); ask('needsYou'); }} />,
    };
    const library = (action: LibraryAction, label: string) => (onLibrary ? onLibrary(action) : notWired(label));

    return (
        <ToastContext.Provider value={toast.api}>
        <section ref={surface} className="aw-shell" data-testid="agent-world-surface" aria-label={copy.aria} data-open={open || hasObject || undefined}>
            {header === 'shell' ? <WorldHeader {...inHeader} logo={logo && <HeaderLogo copy={copy} mark={logo} onWorld={backToWorld} />} create={{ label: copy.newProject, run: () => library('new', copy.newProject) }} session={controls} share={session?.share} brain={brain && <HeaderBrain copy={copy} brain={brain} />}
                project={<WorldProjectMenu copy={copy} graph={graph} siteName={siteName} workspacePicker={workspacePicker} projects={projects} onProject={onProject} onLibrary={library} />} />
                : <HeaderInPage host={header} {...inHeader} />}
            <input ref={pinpointInput} type="file" accept={PINPOINT_TYPES} hidden data-testid="agent-world-pinpoint-file"
                onChange={event => { pinpointFile(event.target.files?.[0]); event.target.value = ''; }} />
            <WorldModeContext.Provider value={worldMode}><WorldHeadingContext.Provider value={headingStore}>
            <div className="aw-stage" data-site-status={effectiveSite.status} data-mode={shell.mode} data-build={build?.tool?.mode} data-inside={inside.scene ? '' : undefined}>
                <WorldFiguresContext.Provider value={figures}><WorkspaceSiteContext.Provider value={worldSite}><ConstructionSiteContext.Provider value={effectiveSite}><WorldActivityContext.Provider value={stageActivity}>
                    <div className="aw-stage__content" inert={!!inside.scene}><StageRegistryContext.Provider value={stageRegistry.registry}><WorldGraphContext.Provider value={graphShell}>{stage}</WorldGraphContext.Provider></StageRegistryContext.Provider></div>
                    {veilSite.status !== 'ready' ? <StageVeil site={veilSite} copy={copy} diagnostics={graph?.diagnostics} onAction={actOnSite}
                        actionShown={Boolean(actOnSite && visibleSignAction(veilSite, graph?.plan, graph?.diagnostics))} /> : null}
                    {lotShown ? <WorldRigContext.Provider value={publishRig}><EmptyAgentLot labels={stageLabels} inert={!!inside.scene} /></WorldRigContext.Provider> : null}
                    {inside.scene ? <InteriorStage scene={inside.scene} shell={graphShell} labels={stageLabels} copy={copy} /> : null}
                </WorldActivityContext.Provider></ConstructionSiteContext.Provider></WorkspaceSiteContext.Provider></WorldFiguresContext.Provider>
                {workforce.overlay}
                {signAnchor && effectiveSite.status !== 'loading' ? createPortal(siteSign, signAnchor) : siteSign}
                <WorldHud copy={copy} scene={hq.scene} view={inside.scene ? null : viewCrumb} breadcrumb={hostLine || undefined} setHudSlot={setHudSlot} pending={graph ? null : labels}
                    notInView={notInView ?? (graph && !inside.scene ? scene?.notInView : undefined)} onNotInView={graph ? () => { if (!graph.showView('list')) notWired(copy.views); } : undefined}
                    live={live} onBackToLive={backToLive} onOpenOnGithub={replaying && onOpenOnGithub ? () => onOpenOnGithub(replay) : undefined} focus={workforce.focus}
                    elevator={<>{graph ? <div ref={setElevator} className="hud aw-elevator" data-testid="agent-world-elevator" /> : null}{hq.elevator}</>} />
                {noWebgl ? <p className="hud aw-nogl" role="status" data-testid="agent-world-nogl">{copy.noWebgl}</p> : null}
                <div className="aw-viewcol">
                    <WorldViewTools copy={copy} graph={graph} scene={graph ? scene : null} labels={labels} places={places} query={query} onQuery={search} onPickPlace={openPlace} setViews={setViews} setDiagrams={setDiagrams}
                        menu={menu} onPinpoint={pinpoint} onOpenViews={() => openMenu('views')} viewsPlace={viewsPlace} searchRef={searchRef} absent={absent?.more} />
                    {railShown ? <WorldNavRail copy={copy} rig={navRig} flat={railFlat(rig, graph)} onFlat={railSetFlat(rig, graph)} onHelp={worldDraws ? () => setCoachOpen(true) : undefined} fullScreen={fullScreen} /> : null}
                </div>
                {tools ? <div className="hud aw-tools" role="group" aria-label={copy.headerTools} data-testid="agent-world-tools">{tools}</div> : null}
                {coachOpen ? <WorldCoach copy={copy} onClose={closeCoach} /> : null}
                {toast.node}<WorldNotices notices={details.notices(notices)} />
                <WorldSidePanel copy={copy} open={open || hasObject} wide={hasObject || !!override || tab === 'selected' && !!(widePanel || selected)} full={placed.full} onToggle={shell.toggleDrawer}>
                    {hasObject ? null : <LeftDrawer
                        copy={copy} tab={tab} onClose={shell.toggleDrawer} onTab={choose}
                        selected={drawerSelection}
                        needsCount={needsCount}
                        override={override}
                        panels={{ ...tabPanels, sessions: sessionList, selected: selectedPane, editor, ...groundTools, ...workforce.panels, ...tabBodies(live ? tabPanels : undefined, workforce.panels) }}
                        graphMount={graph && (tab === 'reviews' || tab === 'changes' && graph.hasChanges) ? setPanel : undefined}
                        rows={{ needsYou: worldState ? [] : asks, chats, agents: crewState?.agents.map(agent => ({ id: agent.id, title: agent.name ?? agent.role, ...(agent.task && { detail: agent.task }) })) ?? agents, reviews, changes }}
                    />}
                    {/* Behind a tab it stays mounted, with what is under way in it. A page the host lays over its slot goes: it would cover the tab. */}
                    {panelObject && (objectShown || !panelObject.bodySlot) ? <div className="aw-drawer__panel" hidden={!objectShown}><ObjectPanel copy={copy} view={panelObject} /></div> : null}
                    {place ? <PlacePanel copy={copy} view={place} shown={!!placed.view} town={placed.building ? town.trail[1] : undefined} onTown={town.climb} onWorld={backToWorld} /> : null}
                </WorldSidePanel>
            </div>
            </WorldHeadingContext.Provider></WorldModeContext.Provider>
            <WorldTimeline agents={worldState?.agents} activity={worldState?.files} waits={worldState?.asks} pauses={worldState?.pauses} reviews={graph?.reviewMarks} onScrub={setScrubAt} openChanges={() => ask('changes')} copy={copy} value={replay} commits={graph?.commits} historyMessage={graph?.historyMessage}
                onChange={changeReplay} branch={branch} budget={budget} recorded={rewind && recorded} recordedAbsent={absent?.timeline} />
        </section>
        </ToastContext.Provider>
    );
}

export type { AgentWorldSurfaceProps, WorldStage, SiteSignState, AgentWorldCopy, AgentWorldTab, PlaceTab, ReplaySelection, ObjectViewModel, ConnectHost, WorldBudget, LibraryAction, WorldHeaderHost } from './agentWorldTypes';
export { focusFromViewSpec } from './agentWorldTypes';
export { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
export { StageVeil } from './StageVeil';
