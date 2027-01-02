import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { BUSY_ACTIONS, RUN_ACTIONS, type NextAction } from '@/lib/sessionAgents/agentSteps';
import styles from './sessionAgents.module.css';

interface AgentNextButtonProps {
  name: string;
  action: NextAction;
  /** Undefined: there is nothing to press, and the button says what is going on. */
  act: (() => unknown) | undefined;
  canEdit: boolean;
  canRun: boolean;
}

/** The one thing to do next, or why this person may not do it. */
export function AgentNextButton({ name, action, act, canEdit, canRun }: AgentNextButtonProps) {
  const t = useTranslations('sessionAgents');
  if (!canEdit) return <p className={styles.hint}>{t('panel.viewOnly')}</p>;
  if (!canRun && RUN_ACTIONS.has(action)) return <p className={styles.hint}>{t('panel.cannotRun', { name })}</p>;
  return (
    <Button variant="primary" size="lg" block className={styles.next} data-testid="session-agent-next" loading={BUSY_ACTIONS.has(action)} disabled={act === undefined} onClick={() => void act?.()}>
      {t(`next.${action}`, { name })}
    </Button>
  );
}
