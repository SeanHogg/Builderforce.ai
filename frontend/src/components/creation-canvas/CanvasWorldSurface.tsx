import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { replayWorldHistory } from '@builderforce/agent-world';
import { useTranslations } from 'next-intl';
import { AgentWorldSurface, focusFromViewSpec, KnowledgeGraphView, type AgentWorldSurfaceProps, type KnowledgePanelRenderProps } from '@builderforce/knowledge-graph-view';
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
import styles from './styles/surfaces.module.css';

import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { useWorldApprovalInbox } from './useWorldApprovalInbox';
import { useWorldRun } from '@/lib/brain/useWorldRun';
import { useWorldWorkforce } from '../workforce/useWorldWorkforce';
import { canvasRunKey } from './brainTurn/canvasRunKey';

export interface CanvasWorldSurfaceProps {
  /** The project this board belongs to; knowledge is stored per project. Null ⇒ explained empty state. */
  projectId: number | null;
  onExit?: () => void;
  composeDraft?: (text: string) => void;
  sessionId?: string;
  siteName?: string;
  reading?: 'room' | 'knowledge';
  interactive?: boolean;
  canRun?: boolean;
  stage?: ReactNode;
  agentsRequest?: { agentId?: string; nonce: number };
  workforceKey?: string;
  places?: AgentWorldSurfaceProps['places'];
  onPlace?: AgentWorldSurfaceProps['onPlace'];
  prompt?: ReactNode;
  placeContent?: ReactNode;
}

const LIVE_REPLAY = { mode: 'live' } as const;

/** The board and preview supply project ports to the same World used by the editor. */
export function CanvasWorldSurface({ projectId, onExit, composeDraft, sessionId, siteName, reading = 'knowledge', interactive, canRun, stage, agentsRequest, workforceKey, places, onPlace, prompt, placeContent }: CanvasWorldSurfaceProps) {
  const roomRequest = reading === 'room' ? agentsRequest : undefined;
  const { agentId } = roomRequest ?? {};
  const stationTab = useMemo(() => roomRequest ? { tab: 'agents' as const, nonce: roomRequest.nonce } : undefined, [roomRequest]);
  const workforce = useWorldWorkforce(workforceKey, sessionId, agentId, canRun);
  const runs = useWorldRun(sessionId ? canvasRunKey(sessionId) : null, workforce.world, workforce.onAnswer);
  const activity = useWorldApprovalInbox(runs);
  const copy = useAgentWorldCopy();
  const params = useSearchParams();
  const search = reading === 'knowledge' ? params?.toString() ?? '' : '';
  const knowledgeView = useMemo(() => knowledgeViewFromQuery(search), [search]);
  const focus = focusFromViewSpec(agentId ? { ...knowledgeView, agents: { focus: agentId } } : knowledgeView);
  return (
    <AgentWorldSurface
      stage={reading === 'knowledge' ? <CanvasKnowledgeStage search={search} viewSpec={knowledgeView} projectId={projectId} onExit={onExit} composeDraft={composeDraft} /> : stage}
      siteName={siteName}
      replayHistory={replayWorldHistory}
      places={places}
      onPlace={onPlace}
      prompt={prompt}
      {...activity}
      copy={copy}
      listedAgentIds={workforce.world?.agents.map(agent => agent.id)}
      tabPanels={{ agents: workforce.controls, places: placeContent }}
      chats={focus.chats}
      agents={focus.agents}
      replay={focus.replay ?? LIVE_REPLAY}
      initialTab={focus.initialTab}
      focusTab={stationTab}
      interactive={interactive}
    />
  );
}

function CanvasKnowledgeStage({ projectId, onExit, composeDraft, viewSpec, search }: Pick<CanvasWorldSurfaceProps, 'projectId' | 'onExit' | 'composeDraft'> & { viewSpec: ReturnType<typeof knowledgeViewFromQuery>; search: string }) {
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
    if (projectId === null) return null;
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
  useEffect(() => () => { void source?.dispose(); }, [source]);

  // What the project's agents have written, from the cloud record (no local checkout needed). It polls
  // only while the view is subscribed to it; a replaced or unmounted port stops its timer.
  const changes = useMemo(() => (projectId === null ? null : createCloudChangesPort(projectId)), [projectId]);
  useEffect(() => () => { changes?.dispose(); }, [changes]);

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
      {source ? (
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
          {...(changes ? { changes } : {})}
        />
      ) : (
        <div className={styles.placeSurfaceBody} role="status">
          <strong>{t('noProjectTitle')}</strong>
          <p>{t('noProjectBody')}</p>
        </div>
      )}
    </section>
  );
}
