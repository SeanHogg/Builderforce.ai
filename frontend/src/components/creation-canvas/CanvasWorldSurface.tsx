import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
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
  agentId?: string;
  workforceKey?: string;
  places?: AgentWorldSurfaceProps['places'];
  onPlace?: AgentWorldSurfaceProps['onPlace'];
  prompt?: ReactNode;
  placeContent?: ReactNode;
}

/** The board and preview supply project ports to the same World used by the editor. */
export function CanvasWorldSurface({ projectId, onExit, composeDraft, sessionId, siteName, agentId, workforceKey, places, onPlace, prompt, placeContent }: CanvasWorldSurfaceProps) {
  const t = useTranslations('creationCanvas.surface.knowledge');
  const labels = useKnowledgeGraphLabels();
  const confirm = useConfirm();
  const workspaceTitle = t('workspaceTitle');
  // What a chat's knowledge chip opened the board on (focused refs, or the review
  // launcher) — read once: the view takes it as its initial state.
  const [intent] = useState(() => knowledgeIntentFromQuery(typeof window === 'undefined' ? '' : window.location.search));

  // A dossier link's ViewSpec (`?view=`), read once like the intent.
  const [viewSpec] = useState(() => knowledgeViewFromQuery(typeof window === 'undefined' ? '' : window.location.search));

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

  const copy = useAgentWorldCopy();
  const focus = focusFromViewSpec(agentId ? { ...viewSpec, agents: { focus: agentId } } : viewSpec);
  const stationTab = useMemo(() => agentId ? { tab: 'agents' as const, nonce: 0 } : undefined, [agentId]);
  const workforce = useWorldWorkforce(workforceKey ?? projectId?.toString(), sessionId, agentId);
  const runs = useWorldRun(sessionId ? canvasRunKey(sessionId) : null, workforce.world, workforce.onAnswer);
  const activity = useWorldApprovalInbox(runs);
  const stage = (
    <section
      className={styles.placeSurface}
      data-testid="canvas-knowledge-surface"
      aria-label={t('regionLabel')}
      onKeyDown={(event) => { if (event.key === 'Escape' && onExit && event.target === event.currentTarget) { event.stopPropagation(); onExit(); } }}
    >
      {source ? (
        <KnowledgeGraphView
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
  return (
    <AgentWorldSurface
      stage={stage}
      siteName={siteName}
      replayHistory={replayWorldHistory}
      places={places}
      onPlace={onPlace}
      prompt={prompt}
      {...activity}
      copy={copy}
      site={projectId === null ? { status: 'empty' } : undefined}
      listedAgentIds={workforce.world?.agents.map(agent => agent.id)}
      tabPanels={{ agents: workforce.controls, places: placeContent }}
      chats={focus.chats}
      agents={focus.agents}
      replay={focus.replay}
      initialTab={focus.initialTab}
      focusTab={stationTab}
    />
  );
}
