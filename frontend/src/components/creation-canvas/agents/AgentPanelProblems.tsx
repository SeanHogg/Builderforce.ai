import { useTranslations } from 'next-intl';
import { useErrorText } from '@/i18n/useErrorMessage';
import type { DiscardedResult } from '@/lib/sessionAgents/tabRuns';
import styles from './sessionAgents.module.css';

interface AgentPanelProblemsProps {
  name: string;
  /** How its run ended could not be stored yet. */
  notStored: boolean;
  /** How its run ended will never be stored. */
  lost: DiscardedResult | null;
  saveError: string | null;
  reviewError: string | null;
  /** Its runs could not be read again: what is shown may be old. */
  stale: boolean;
}

/** Everything that went wrong with one agent's work, each with its reason. */
export function AgentPanelProblems({ name, notStored, lost, saveError, reviewError, stale }: AgentPanelProblemsProps) {
  const t = useTranslations('sessionAgents');
  const errorText = useErrorText();
  return (
    <>
      {notStored && <p role="alert" className={styles.bad}>{t('validate.unsaved', { name })}</p>}
      {lost && <p role="alert" className={styles.bad}>{t('validate.lost', { name, reason: errorText(lost.error) })}</p>}
      {saveError && <p role="alert" className={styles.bad}>{t('save.failed', { reason: saveError })}</p>}
      {reviewError && <p role="alert" className={styles.bad}>{t('validate.failed', { reason: reviewError })}</p>}
      {stale && <p role="alert" className={styles.bad}>{t('panel.stale')}</p>}
    </>
  );
}
