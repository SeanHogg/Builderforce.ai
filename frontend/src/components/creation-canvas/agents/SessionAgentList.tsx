import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { seatLineOf } from '@/lib/sessionAgents/agentSeatLine';
import { latestRun } from '@/lib/sessionAgents/runSteps';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import { useSessionRuns } from '@/lib/sessionAgents/sessionRuns';
import type { SessionAgent } from '@/lib/sessionAgentsApi';
import type { BoardObjectName } from './AgentAccessFields';
import { SessionAgentRow } from './SessionAgentRow';
import styles from './sessionAgents.module.css';

interface SessionAgentListProps {
  sessionId: string;
  /** Every agent known here, by area. */
  options: readonly SessionAgentOption[];
  assigned: readonly SessionAgent[];
  objects: readonly BoardObjectName[];
  canAssign: boolean;
  onOpen: (agentRef: string) => void;
  onAssign: () => void;
}

/** The agents that work in the session, by area: what each may do here, how its last run went, and who is working now. */
export function SessionAgentList({ sessionId, options, assigned, objects, canAssign, onOpen, onAssign }: SessionAgentListProps) {
  const t = useTranslations('sessionAgents.picker');
  const { runs } = useSessionRuns(sessionId);
  const objectIds = objects.map(({ id }) => id);
  const jobs = new Map(assigned.map((agent) => [agent.agentRef, agent]));
  const rows = options.flatMap((option) => {
    const job = jobs.get(option.ref);
    return job ? [{ option, job, status: latestRun(runs ?? [], option.ref)?.status ?? null }] : [];
  });
  const working = rows.filter(({ status }) => status === 'running');
  const seatLine = (job: SessionAgent) => {
    const { key, changes, reads, asksFirst } = seatLineOf(job.access, objectIds);
    const line = t(`seat.${key}`, { changes, reads });
    return asksFirst ? t('seat.asksFirst', { line }) : line;
  };
  return (
    <section className={styles.panel} aria-label={t('title')} data-testid="session-agent-list">
      <h3>{t('title')}</h3>
      <ul className={styles.rows}>
        {rows.map(({ option, job, status }) => (
          <SessionAgentRow key={option.ref} option={option} small={status === null || status === 'running' ? seatLine(job) : `${seatLine(job)} · ${t(`run.${status}`)}`} onPick={onOpen} />
        ))}
      </ul>
      {canAssign && <Button variant="primary" size="lg" block onClick={onAssign}>{t('assign')}</Button>}
      {working.length > 0 && (
        <section aria-label={t('runningNow')}>
          <h4 className={styles.section}>{t('runningNow')}</h4>
          <ul className={styles.rows}>
            {working.map(({ option }) => <SessionAgentRow key={option.ref} option={option} small={t('run.running')} onPick={onOpen} />)}
          </ul>
        </section>
      )}
    </section>
  );
}
