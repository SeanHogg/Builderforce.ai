/*
 * No `'use client'` here on purpose. Reached only through `canvasLazyPanels` (client-only,
 * `ssr: false`) from `CanvasSurfaceStage`, which already sits behind the canvas client
 * boundary, so a directive would mark a second entry point that does not exist.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { KnowledgeGraphView, type KnowledgePanelRenderProps } from '@builderforce/knowledge-graph-view';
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

/**
 * THE KNOWLEDGE SURFACE (PRD 38) — point it at a folder and see what it knows.
 *
 * Board-scoped: a knowledge graph is about the session's PROJECT, not one card, so there
 * is no card to enter it from. The view is the ONE `KnowledgeGraphView`; this host
 * supplies only ports — the shared browser source (`@builderforce/knowledge-browser`: API
 * client, Web Worker review) over the web's VFS/upload/Drive directories, the catalog
 * labels, `SlideOutPanel` for its side panels, `useConfirm` for the one destructive act (deleting a fact), and the canvas's ONE composer for
 * *Fix with agent* (`composeDraft` seeds it; the person presses send).
 *
 * Every host that mounts `CreationCanvas` gets it — the VS Code editor tab included —
 * because it is a key in `CanvasSurfaceStage`'s map, not a branch in a host.
 */
export interface CanvasKnowledgeSurfaceProps {
  /** The project this board belongs to; knowledge is stored per project. Null ⇒ explained empty state. */
  projectId: number | null;
  onExit?: () => void;
  composeDraft?: (text: string) => void;
}

export function CanvasKnowledgeSurface({ projectId, onExit, composeDraft }: CanvasKnowledgeSurfaceProps) {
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
}
