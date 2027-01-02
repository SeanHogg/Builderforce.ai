import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { SessionScheduleSettings } from '@/components/creation-sessions/SessionScheduleSettings';
import { useErrorText } from '@/i18n/useErrorMessage';
import type { AgentFacts } from '@/lib/sessionAgents/agentSteps';
import type { RunStart } from '@/lib/sessionAgents/sessionAgentHost';
import styles from './sessionAgents.module.css';

/** The refusals the panel words itself; any other is shown with the reason the API gave. */
export const START_FAILURES = [
  'runtime_unavailable', 'already_running', 'no_instructions', 'access_unreadable', 'agent_not_declared', 'not_yours', 'app_failed', 'app_stopped', 'timed_out', 'no_preview',
  'nothing_to_run', 'not_assigned', 'author_may_not_run',
] as const;
type WordedFailure = (typeof START_FAILURES)[number];
const isWorded = (code: string | null): code is WordedFailure => START_FAILURES.some((known) => known === code);

interface AgentRunPaneProps {
  sessionId: string;
  name: string;
  app: AgentFacts['app'];
  start: RunStart;
  canSchedule: boolean;
}

/** Run: where the agent will work, why it did not start, and the session's schedule. The button itself is the panel's next step. */
export function AgentRunPane({ sessionId, name, app, start, canSchedule }: AgentRunPaneProps) {
  const t = useTranslations('sessionAgents.run');
  const errorText = useErrorText();
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const { failure, phase } = start;
  return (
    <div className={styles.pane}>
      <p>{t(`app.${app}`, { name })}</p>
      {phase && <p role="status">{t(`phase.${phase}`, { name })}</p>}
      {failure && (
        <p role="alert" className={styles.bad}>
          {isWorded(failure.code) ? t(`failure.${failure.code}`, { name }) : t('failure.other', { reason: errorText(failure.error) })}
        </p>
      )}
      {canSchedule && (
        <details className={styles.more} onToggle={(event) => setScheduleOpen(event.currentTarget.open)}>
          <summary>{t('schedule')}</summary>
          <p className={styles.hint}>{t('scheduleHint', { name })}</p>
          {scheduleOpen && <SessionScheduleSettings sessionId={sessionId} />}
        </details>
      )}
    </div>
  );
}
