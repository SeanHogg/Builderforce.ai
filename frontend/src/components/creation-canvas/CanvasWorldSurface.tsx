import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { foldProtocol, initialWorld, replayWorldHistory, worldBudgetMeter } from '@builderforce/agent-world';
import { useTranslations } from 'next-intl';
import { AgentWorldSurface, focusFromViewSpec, KnowledgeGraphView, WorldProjectSitesContext, type AgentWorldSurfaceProps, type KnowledgePanelRenderProps, type ObjectViewModel, type WorldRoom } from '@builderforce/knowledge-graph-view';
import { worldPeople, type RoomSeat } from './stage/worldPeople';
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
import { useBoardCovered } from '@/lib/canvas/BoardOnScreenContext';
import styles from './styles/surfaces.module.css';

import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { SessionAgentsTab } from './agents/SessionAgentsTab';
import { useSessionAgentWorld } from './agents/useSessionAgentWorld';
import { useCanvasBoardBridge } from './canvasBoardBridge';
import { useWorldApprovalInbox } from './useWorldApprovalInbox';
import { useWorldBindings } from './useWorldBindings';
import { useWorldReplay } from './useWorldReplay';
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
  roomDesigner?: ReactNode;
  /**
   * What is open, drawn by the World's ONE object panel over the still-visible world: the app (its page frame filled by the
   * kept-alive app), or any other surface as the panel's body (`useSurfacePanelView`).
   */
  objectView?: ObjectViewModel | undefined;
  /** The HQ room's design and its writer (the board's room node). Absent ⇒ the stand-up room, read-only. */
  room?: WorldRoom | undefined;
  agentsRequest?: { agentId?: string; nonce: number };
  workforceKey?: string;
  occupants?: readonly RoomSeat[];
  /** The viewer's roster id (their figure reads "you") and what they last sent (a brief bubble over it). */
  selfId?: string | null;
  userSaid?: string;
  places?: AgentWorldSurfaceProps['places'];
  /** The board's editing on the World's ground (`useWorldEditing`). Absent ⇒ the World shows its places and opens them. */
  editing?: AgentWorldSurfaceProps['editing'];
  onPlace?: AgentWorldSurfaceProps['onPlace'];
  /** What the board's objects are made of, so a person can go inside one (`useCanvasInterior`). */
  interior?: AgentWorldSurfaceProps['interior'];
  prompt?: ReactNode;
  /** The board's app kiosks and Terminal: where a build tool's call stands the agent. Absent ⇒ agents go by file only. */
  toolPlaces?: WorldToolPlaces;
}

const LIVE_REPLAY = { mode: 'live' } as const;

/** The board and preview supply project ports to the same World used by the editor. */
export function CanvasWorldSurface({ projectId, onExit, composeDraft, sessionId, siteName, reading = 'knowledge', interactive, canRun, roomDesigner, objectView, room, agentsRequest, workforceKey, occupants, selfId, userSaid, places, editing, onPlace, interior, prompt, toolPlaces }: CanvasWorldSurfaceProps) {
  const roomRequest = reading === 'room' ? agentsRequest : undefined;
  const { agentId } = roomRequest ?? {};
  const stationTab = useMemo(() => roomRequest ? { tab: 'agents' as const, nonce: roomRequest.nonce } : undefined, [roomRequest]);
  const workforce = useWorldWorkforce(workforceKey, sessionId, agentId, canRun);
  const people = useMemo(() => worldPeople(occupants, selfId, userSaid), [occupants, selfId, userSaid]);
  const roster = useMemo(() => {
    let state = workforce.world ?? initialWorld();
    for (const seat of occupants ?? []) {
      if (seat.kind !== 'agent') continue;
      const ref = seat.userId.replace(/^agent:/, '');
      if (state.agents.some(agent => agent.id === ref || agent.id === seat.userId)) continue;
      state = foldProtocol(state, { type: 'agent.joined', agentId: ref, role: seat.displayName || ref, source: 'workforce' }, { seq: 0, ts: 0 });
    }
    return state;
  }, [workforce.world, occupants]);
  // A build tool's call stands the chat agent at its build's kiosk, a shell command at the Terminal (`worldToolPlace`).
  const placeOf = useMemo(() => toolPlaces && ((tool: string, args: unknown) => worldToolPlace(tool, args, toolPlaces)), [toolPlaces]);
  const board = useCanvasBoardBridge();
  // The session's assigned agents, each at the object its run is working on.
  const assigned = useSessionAgentWorld(roster);
  // Agents and people stand at what the active room design binds to them, now and in the past.
  const { bindings, crew, people: present } = useWorldBindings(room?.design, assigned, people, sessionId);
  const runs = useWorldRun(sessionId ? canvasRunKey(sessionId) : null, crew, workforce.onAnswer, placeOf);
  const activity = useWorldApprovalInbox(runs);
  const replay = useWorldReplay({ projectId, log: runs.log, roster: crew, bindings });
  const copy = useAgentWorldCopy();
  const covered = useBoardCovered();
  // The header's areas: the SAME ones the rail and the top bar read.
  const areas = useWorldAreas();
  // With no project there is no stage: the World draws its empty lot, and its ONE site sign says what to do first.
  const t = useTranslations('creationCanvas.surface.knowledge');
  const noProject = projectId === null;
  const site = useMemo(() => (noProject ? { status: 'idle' as const, guidance: { title: t('noProjectTitle'), body: t('noProjectBody') } } : undefined), [noProject, t]);
  const stageLabels = useKnowledgeGraphLabels();
  const params = useSearchParams();
  const search = reading === 'knowledge' ? params?.toString() ?? '' : '';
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
  return (
    <WorldProjectSitesContext.Provider value={header === 'shell' ? null : sitesSink}>
    <AgentWorldSurface
      stage={projectId !== null ? <CanvasKnowledgeStage search={search} viewSpec={knowledgeView} projectId={projectId} onExit={onExit} composeDraft={composeDraft} /> : null}
      {...(site && { site })}
      placePanels={{ room: roomDesigner }}
      siteName={siteName}
      replayHistory={replayWorldHistory}
      places={places}
      {...(editing && { editing })}
      {...(interior && { interior })}
      {...areas}
      people={present}
      {...replay}
      onPlace={onPlace}
      prompt={prompt}
      {...activity}
      // Pause / Resume of an agent's run from the world (its chip beside Follow), through the run store's ONE verb.
      onPause={runs.onPause} canPause={runs.canPause}
      copy={copy}
      stageLabels={stageLabels}
      listedAgentIds={workforce.world?.agents.map(agent => agent.id)}
      header={header}
      {...(objectView && { objectView })}
      {...(room && { room })}
      tabPanels={{ agents: board ? <SessionAgentsTab board={board} focus={roomRequest} canRun={canRun !== false} workforce={workforce.controls} /> : workforce.controls }}
      chats={focus.chats}
      agents={focus.agents}
      replay={focus.replay ?? LIVE_REPLAY}
      initialTab={focus.initialTab}
      // As in the mockup, the World opens uncovered; only a link that names a chat or an agent opens the panel on it.
      initiallyOpen={focus.chats.length > 0 || focus.agents.length > 0}
      focusTab={stationTab}
      interactive={interactive}
      covered={covered}
      onGo={onGo}
      {...(budget && { budget })}
    />
    </WorldProjectSitesContext.Provider>
  );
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
