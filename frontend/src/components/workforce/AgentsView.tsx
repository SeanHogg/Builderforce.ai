'use client';

/**
 * The preview's Agents view: the app's own agents (its manifest's `agents`), launched as a workforce INSIDE this
 * browser run — the web Studio's `/launch`. Before a launch it offers one (PLAY, `workspacePlay.ts`: launched, reviewed,
 * then kicked off on its objectives once accepted); after, it is the Agent World. An agent can launch the same workforce
 * (`runtime.workforce_launch`); this view then shows it, because both read the one registry.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { playSession } from '@/lib/workspace/workspacePlay';
import { AgentWorldView } from './AgentWorldView';
import { useLaunchedWorkforce } from './useLaunchedWorkforce';
import styles from '@/components/preview/LivePreviewPanel.module.css';

export function AgentsView({ projectId, session }: { projectId: string; session: RunSession }) {
  const t = useTranslations('agentWorkforce');
  const launched = useLaunchedWorkforce(projectId);
  const [launching, setLaunching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (launched?.session === session) return <AgentWorldView launched={launched} />;

  const launch = async () => {
    setLaunching(true);
    setProblem(null);
    try {
      // The run is up (this view is its preview's): Play plays it as it is.
      const result = await playSession(projectId, () => undefined, { acceptHeld: true }).played;
      if (result?.status === 'no-model' || result?.status === 'no-agents') setProblem(t('noModel'));
    } catch (error) {
      setProblem(t('failed', { message: error instanceof Error ? error.message : String(error) }));
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className={styles.runCta}>
      <button type="button" className={styles.runButton} onClick={() => void launch()} disabled={launching}>
        {t('launch')}
      </button>
      <p className={styles.hint}>{t('hint')}</p>
      {problem && <p className={styles.failure} role="alert">{problem}</p>}
    </div>
  );
}
