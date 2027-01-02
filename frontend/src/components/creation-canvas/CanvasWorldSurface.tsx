import { useCallback, useEffect, useMemo, type ReactElement, type ReactNode } from 'react';
import { replayWorldHistory, worldBudgetMeter } from '@builderforce/agent-world';
import { useTranslations } from 'next-intl';
import { focusFromViewSpec, IN_PAGE_HEADER, KnowledgeGraphView, notOffered, worldHostProps, type AgentWorldSurfaceProps, type HostRoom, type KnowledgePanelRenderProps, type ObjectViewModel, type WorldAgentsRequest } from '@builderforce/knowledge-graph-view';
import type { RoomSeat } from './stage/worldPeople';
import { StagedWorld, WorldShell, type WorldShellProps } from './stage/WorldShell';
import { useWorldStage } from './stage/worldStage';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { useConfirm } from '@/components/ConfirmProvider';
import { claimLastSeenMemory, createKnowledgeSource, lastSeenIdentity } from '@builderforce/knowledge-browser';
import { createWebKnowledgeClient } from '@/lib/knowledge/webKnowledgeClient';
import { webDirectoryProviders } from '@/lib/knowledge/webDirectoryProviders';
import { reportKnowledgeDegraded } from '@/lib/knowledge/webHost';
import { webPinpointHost } from '@/lib/knowledge/webPinpoint';
import { createCloudChangesPort } from '@/lib/knowledge/cloudChangesPort';
import { knowledgeIntentFromQuery } from '@builderforce/agent-tools/prefetch';
import { useKnowledgeGraphLabels } from '@/lib/knowledge/labels';
import { knowledgeViewFromQuery } from '@/lib/knowledge/knowledgeChipRoute';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { useWorldQuery } from '@/lib/canvas/placeOverWorld';
import { leftTown, townVisited, useTownVisit, useWorldSpot, visitFromWorld } from '@/lib/canvas/worldTown';
import { useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { offerWorldSearch } from '@/lib/canvas/worldAsked';
import styles from './styles/surfaces.module.css';

import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { useWorldApprovalInbox } from './useWorldApprovalInbox';
import { useBoardCrew, useBoardOffer } from './worldBoard/useBoardWorld';
import { useWorldAreas } from './worldBoard/worldAreas';
import { useWorldRun } from '@/lib/brain/useWorldRun';
import { worldToolPlace, type WorldToolPlaces } from '@/lib/brain/worldToolPlace';
import { useWorldWorkforce } from '../workforce/useWorldWorkforce';
import { canvasRunKey } from './brainTurn/canvasRunKey';
import { useOpenWorldProjectMenu, useWorldHeaderHost, useWorldProjectSitesSink } from './chrome/worldHeaderTools';

export interface CanvasWorldSurfaceProps {
  /** The project this board belongs to; knowledge is stored per project. Null ⇒ the World's empty lot, its site sign saying what to do. */
  projectId: number | null;
  onExit?: () => void;
  composeDraft?: (text: string) => void;
  sessionId?: string;
  siteName?: string;
  reading?: 'room' | 'knowledge';
  interactive?: boolean;
  canRun?: boolean;
  roomDesigner?: ReactElement;
  /**
   * What is open, drawn by the World's ONE object panel over the still-visible world: the app (its page frame filled by the
   * kept-alive app), or any other surface as the panel's body (`useSurfacePanelView`).
   */
  objectView?: ObjectViewModel | undefined;
  /** The HQ room's design and its writer (the board's room node). Absent ⇒ the stand-up room, read-only. */
  room?: HostRoom | undefined;
  agentsRequest?: WorldAgentsRequest;
  workforceKey?: string;
  /** The card of the app `workforceKey` is, where it is a board's: a copied card has the same key, and a workforce of its own. */
  workforceCard?: string;
  occupants?: readonly RoomSeat[];
  /** The viewer's roster id (their figure reads "you") and what they last sent (a brief bubble over it). */
  selfId?: string | null;
  userSaid?: string;
  places?: AgentWorldSurfaceProps['places'];
  /** The board's editing on the World's ground (`useWorldEditing`). Absent ⇒ the World shows its places and opens them. */
  editing?: AgentWorldSurfaceProps['editing'];
  onPlace?: AgentWorldSurfaceProps['onPlace'];
  /** Closes what the board has open in the object panel, when a place that is not the board's is opened (`HostedWorldSurface`). */
  onClosePlace?: () => void;
  /** The places whose name an exported World goes without (`HostedWorldSurface`; the web canvas's own room tab reads the board). */
  privatePlaces?: ReadonlySet<string> | undefined;
  /** What the board's objects are made of, so a person can go inside one (`useCanvasInterior`). */
  interior?: AgentWorldSurfaceProps['interior'];
  /** The board's app kiosks and Terminal: where a build tool's call stands the agent. Absent ⇒ agents go by file only. */
  toolPlaces?: WorldToolPlaces;
  /** The open session: its name in the header, and its details behind it. */
  session?: AgentWorldSurfaceProps['session'];
  fullScreen?: AgentWorldSurfaceProps['fullScreen'];
  /** At the level of the whole World: the page's list of sessions, shown in the World's left panel (`WholeWorld`). */
  library?: ReactNode;
  /** Where the page's bar holds the World's views, with no session to hand it over. */
  viewsPlace?: AgentWorldSurfaceProps['viewsPlace'];
}

const LIVE_REPLAY = { mode: 'live' } as const;
/** This surface also stands away from any board (the app preview's workforce), which then gives it none of these. */
const NO_SESSION = notOffered('noSession');
/** Towns are the web app's pages; away from its areas none stand. */
const ON_WEB = notOffered('onWeb');

/** The board and preview supply project ports to the same World used by the editor. */
export function CanvasWorldSurface({ projectId, onExit, composeDraft, sessionId, siteName, reading = 'knowledge', interactive, canRun, roomDesigner, objectView, room, agentsRequest, workforceKey, workforceCard, occupants, selfId, userSaid, places, editing, onPlace, interior, toolPlaces, library, session, fullScreen, viewsPlace }: CanvasWorldSurfaceProps) {
  const roomRequest = reading === 'room' || library !== undefined ? agentsRequest : undefined;
  const { agentId } = roomRequest ?? {};
  const stationTab = useMemo(() => roomRequest ? { tab: roomRequest.tab ?? 'agents' as const, nonce: roomRequest.nonce } : undefined, [roomRequest]);
  const workforce = useWorldWorkforce(workforceKey, sessionId, agentId, canRun, workforceCard);
  // A build tool's call stands the chat agent at its build's kiosk, a shell command at the Terminal (`worldToolPlace`).
  const placeOf = useMemo(() => toolPlaces && ((tool: string, args: unknown) => worldToolPlace(tool, args, toolPlaces)), [toolPlaces]);
  const { bindings, crew, people } = useBoardCrew(workforce.world, { occupants, selfId, userSaid, sessionId, design: room?.design });
  const runs = useWorldRun(sessionId ? canvasRunKey(sessionId) : null, crew, workforce.onAnswer, placeOf);
  const activity = useWorldApprovalInbox(runs);
  // The header's areas and the towns they are on the ground: the SAME ones the rail reads.
  const { towns, ...areas } = useWorldAreas();
  // Every capability of the World, or why it is not here (`worldHostContract.tsx`).
  const sessions = useWorldSessions(sessionId ?? null);
  const onScreen = useBoardOnScreen();
  const ofPage = sessionId !== undefined || library !== undefined, shownHere = ofPage && onScreen;
  const { contract, rewind } = useBoardOffer({
    onShow: shownHere, projectId, room: room ?? NO_SESSION, roomTab: roomDesigner ?? NO_SESSION, editing: editing ?? NO_SESSION, interior: interior ?? NO_SESSION, people: people ?? NO_SESSION,
    controls: room ? IN_PAGE_HEADER : NO_SESSION, sessions: sessions ?? NO_SESSION, towns: towns ?? ON_WEB, crew, canRun, agentsRequest: roomRequest, workforce: workforce.controls, log: runs.log, bindings,
  });
  const copy = useAgentWorldCopy();
  // The whole World's page and every board share the shell's ONE World; a World anywhere else is drawn where it stands.
  const shellStage = useWorldStage(), onStage = ofPage ? shellStage : null;
  // On it, a session of no project stands beside the same city as before it was entered.
  const scoped = useOptionalProjectScope()?.currentProjectId ?? null, ground = projectId ?? (onStage ? scoped : null);
  // The menu's choice of a town flies the board's World that is being looked at, and no other that is mounted.
  const visit = useTownVisit(shownHere);
  const spot = useWorldSpot(shownHere);
  // With no project there is no stage: the World draws its empty lot, and its ONE site sign says what to do first.
  const t = useTranslations('creationCanvas.surface.knowledge');
  const noProject = ground === null;
  const site = useMemo(() => (noProject ? { status: 'idle' as const, guidance: { title: t('noProjectTitle'), body: t('noProjectBody') } } : undefined), [noProject, t]);
  const stageLabels = useKnowledgeGraphLabels();
  const query = useWorldQuery(onStage !== null);
  const search = reading === 'knowledge' ? query : '';
  const knowledgeView = useMemo(() => knowledgeViewFromQuery(search), [search]);
  const focus = focusFromViewSpec(agentId ? { ...knowledgeView, agents: { focus: agentId } } : knowledgeView);
  // ONE header: the page's top bar is it, so the shell's own row stands down and its tools go into the bar.
  const header = useWorldHeaderHost();
  // The shell draws no project menu under the top bar: its Sites go to the bar's ONE picker, which also answers `pop:proj`.
  const sitesSink = useWorldProjectSitesSink();
  const openProjectMenu = useOpenWorldProjectMenu();
  const onGo = useCallback((target: string) => target === 'pop:proj' && openProjectMenu(), [openProjectMenu]);
  // The timeline's workforce meter: the same reading of the folded world as the editor's (`worldBudgetMeter`); no cap ⇒ no meter.
  const budget = useMemo(() => (workforce.world ? worldBudgetMeter(workforce.world) : undefined), [workforce.world]);
  const stageOf = (own?: Pick<CanvasWorldSurfaceProps, 'onExit' | 'composeDraft'>) => (ground !== null ? <CanvasKnowledgeStage search={search} viewSpec={knowledgeView} projectId={ground} {...own} /> : null);
  const world: WorldShellProps = {
    sitesSink: header === 'shell' ? null : sitesSink,
    stage: stageOf({ onExit, composeDraft }),
    ...(site && { site }),
    ...worldHostProps(contract, { copy, tabPanels: { agents: workforce.controls, ...(library !== undefined && { sessions: library }) } }),
    siteName,
    replayHistory: replayWorldHistory,
    places,
    ...areas,
    rewind,
    onPlace,
    ...(session && { session }),
    ...(fullScreen && { fullScreen }),
    ...(viewsPlace && { viewsPlace }),
    // The menu's Search opens the World's own, where there is no workspace to search.
    ...(shownHere && { onSearchReady: offerWorldSearch }),
    ...activity,
    // Pause / Resume of an agent's run from the world (its chip beside Follow), through the run store's ONE verb.
    onPause: runs.onPause, canPause: runs.canPause,
    copy,
    stageLabels,
    listedAgentIds: workforce.world?.agents.map(agent => agent.id),
    header,
    ...(objectView && { objectView }),
    chats: focus.chats,
    agents: focus.agents,
    replay: focus.replay ?? LIVE_REPLAY,
    initialTab: focus.initialTab,
    // As in the mockup, the World opens uncovered; only a link that names a chat or an agent opens the panel on it.
    initiallyOpen: focus.chats.length > 0 || focus.agents.length > 0,
    focusTab: stationTab,
    interactive,
    ...(visit && { visit }),
    onVisited: townVisited,
    // Where the person is, for the menu and the World alike: the World's own signs and breadcrumb write the same record.
    spot,
    onVisit: visitFromWorld,
    onLeftTown: leftTown,
    onGo,
    ...(budget && { budget }),
  };
  return onStage ? <StagedWorld on={onStage} world={world} resting={stageOf()} /> : <WorldShell {...world} />;
}

function CanvasKnowledgeStage({ projectId, onExit, composeDraft, viewSpec, search }: Pick<CanvasWorldSurfaceProps, 'onExit' | 'composeDraft'> & { projectId: number; viewSpec: ReturnType<typeof knowledgeViewFromQuery>; search: string }) {
  const t = useTranslations('creationCanvas.surface.knowledge');
  const labels = useKnowledgeGraphLabels();
  const confirm = useConfirm();
  const workspaceTitle = t('workspaceTitle');
  // Intent changes reset the graph's initial selection while keeping its project ports.
  const intent = useMemo(() => knowledgeIntentFromQuery(search), [search]);

  // The last-seen graphs are module-level: a sign-out or a workspace switch must not leave one person's graph for the next.
  const auth = useOptionalAuth();
  const identity = lastSeenIdentity(auth?.user?.id, auth?.tenant?.id);

  const source = useMemo(() => {
    claimLastSeenMemory(identity);
    const client = createWebKnowledgeClient(projectId);
    return createKnowledgeSource({
      projectId,
      client,
      history: client.history,
      callPrice: () => client.judgeEstimate(),
      directorySources: () => webDirectoryProviders({ projectId, workspaceTitle }),
      onDegraded: reportKnowledgeDegraded,
      pinpoint: webPinpointHost,
    });
  }, [projectId, workspaceTitle, identity]);

  // A replaced or unmounted source stops its replica pumps and closes its local database (the queues stay for the next open).
  useEffect(() => () => { void source.dispose(); }, [source]);

  // What the project's agents have written, from the cloud record (no local checkout needed). It polls
  // only while the view is subscribed to it; a replaced or unmounted port stops its timer.
  const changes = useMemo(() => createCloudChangesPort(projectId), [projectId]);
  useEffect(() => () => { changes.dispose(); }, [changes]);

  const renderPanel = useCallback(({ open, title, onClose, children }: KnowledgePanelRenderProps): ReactNode => (
    <SlideOutPanel open={open} onClose={onClose} title={title}>{children}</SlideOutPanel>
  ), []);
  const confirmDelete = useCallback(
    (message: string) => confirm({ message, confirmLabel: labels.deleteFact, destructive: true }),
    [confirm, labels.deleteFact],
  );

  return (
    <section
      className={styles.worldKnowledgeStage}
      data-testid="canvas-knowledge-surface"
      aria-label={t('regionLabel')}
      onKeyDown={(event) => { if (event.key === 'Escape' && onExit && event.target === event.currentTarget) { event.stopPropagation(); onExit(); } }}
    >
      <KnowledgeGraphView
        key={JSON.stringify([intent.focus, intent.review])}
        source={source}
        labels={labels}
        renderPanel={renderPanel}
        confirm={confirmDelete}
        {...(intent.focus.length > 0 ? { initialFocus: intent.focus } : {})}
        openReview={intent.review}
        {...(viewSpec ? { viewSpec } : {})}
        {...(composeDraft ? { onCompose: composeDraft } : {})}
        changes={changes}
      />
    </section>
  );
}
