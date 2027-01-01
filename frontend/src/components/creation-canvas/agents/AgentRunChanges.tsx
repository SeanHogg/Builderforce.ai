import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { changedObjects } from '@/lib/sessionAgents/runSteps';
import type { SessionAgentRunStep } from '@/lib/sessionAgentsApi';
import type { ObjectNameOf } from './RunStepLine';
import styles from './sessionAgents.module.css';

/** The changes of a run that wait for an answer, and where it is given. */
export interface WaitingChanges {
  count: number;
  onAnswer: () => void;
}

interface AgentRunChangesProps {
  steps: readonly SessionAgentRunStep[];
  nameOf: ObjectNameOf;
  /** The run is over, so "nothing" is an answer. */
  ended: boolean;
  waiting: WaitingChanges;
}

/** What a run changed on the board, by name, and what it may not change until somebody answers. */
export function AgentRunChanges({ steps, nameOf, ended, waiting }: AgentRunChangesProps) {
  const t = useTranslations('sessionAgents');
  const names = changedObjects(steps).map((id) => nameOf(id) ?? t('step.goneObject'));
  return (
    <>
      {names.length > 0 && <p>{t('changes.some', { count: names.length, objects: names.join(', ') })}</p>}
      {waiting.count > 0 && <Button size="lg" block className={styles.next} data-testid="session-agent-waiting" onClick={waiting.onAnswer}>{t('changes.waiting', { count: waiting.count })}</Button>}
      {ended && names.length === 0 && waiting.count === 0 && <p className={styles.hint}>{t('changes.none')}</p>}
    </>
  );
}
