import { useTranslations } from 'next-intl';
import { usePlayWorkforce } from './usePlayWorkforce';
import styles from '@/components/preview/LivePreviewPanel.module.css';

export function WorkforceLaunch({ projectId }: { projectId: string }) {
  const t = useTranslations('agentWorkforce');
  const { play, playing: launching, problem } = usePlayWorkforce(projectId);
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
