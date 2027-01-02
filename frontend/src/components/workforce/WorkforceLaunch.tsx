import { useTranslations } from 'next-intl';
import { usePlayWorkforce } from './usePlayWorkforce';
import styles from '@/components/preview/LivePreviewPanel.module.css';

/** `siteId`: the card whose run the agents are launched in. */
export function WorkforceLaunch({ projectId, siteId }: { projectId: string; siteId?: string }) {
  const t = useTranslations('agentWorkforce');
  const { play, playing: launching, problem } = usePlayWorkforce(projectId, siteId);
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
