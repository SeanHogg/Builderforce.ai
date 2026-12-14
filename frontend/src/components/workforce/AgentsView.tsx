'use client';

/**
 * The preview's Agents view: the app's own agents (its manifest's `agents`), launched as a workforce INSIDE this
 * browser run — the web Studio's `/launch`. Before a launch it offers one (PLAY, `workspacePlay.ts`: launched, reviewed,
 * then kicked off on its objectives once accepted); after, it is the Agent World. An agent can launch the same workforce
 * (`runtime.workforce_launch`); this view then shows it, because both read the one registry.
 */
import { useTranslations } from 'next-intl';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { CanvasWorldSurface } from '../creation-canvas/canvasLazyPanels';
import { useLaunchedWorkforce } from './useLaunchedWorkforce';
import { usePlayWorkforce } from './usePlayWorkforce';
import styles from '@/components/preview/LivePreviewPanel.module.css';

export function AgentsView({ projectId, session }: { projectId: string; session: RunSession }) {
  const t = useTranslations('agentWorkforce');
  const launched = useLaunchedWorkforce(projectId);
  // The run is up (this view is its preview's): the one Play plays it as it is.
  const { play, playing: launching, problem } = usePlayWorkforce(projectId);

  if (launched?.session === session) {
    const numericId = Number(projectId);
    return <CanvasWorldSurface projectId={Number.isSafeInteger(numericId) && numericId > 0 ? numericId : null} workforceKey={projectId} />;
  }

  return (
    <div className={styles.runCta}>
      <button type="button" className={styles.runButton} onClick={() => void play()} disabled={launching}>
        {t('launch')}
      </button>
      <p className={styles.hint}>{t('hint')}</p>
      {problem && <p className={styles.failure} role="alert">{problem}</p>}
    </div>
  );
}
