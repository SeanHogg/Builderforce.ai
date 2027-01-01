import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { latestRun } from '@/lib/sessionAgents/runSteps';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import { useSessionRuns } from '@/lib/sessionAgents/sessionRuns';
import type { SessionAgent } from '@/lib/sessionAgentsApi';
import { AgentIcon } from './AgentIcon';
import styles from './sessionAgents.module.css';

/** Below this, the whole list is quicker to read than to search. */
const SEARCH_FROM = 13;

interface SessionAgentPickerProps {
  sessionId: string;
  options: readonly SessionAgentOption[];
  assigned: readonly SessionAgent[];
  onPick: (agentRef: string) => void;
}

/** Every agent that can work in the session: the suggested lead of each area first, then the others, each with what it is doing. */
export function SessionAgentPicker({ sessionId, options, assigned, onPick }: SessionAgentPickerProps) {
  const t = useTranslations('sessionAgents.picker');
  const { runs } = useSessionRuns(sessionId);
  const [query, setQuery] = useState('');
  const wanted = query.trim().toLowerCase();
  const matching = options.filter(({ name, role }) => !wanted || `${name} ${role ?? ''}`.toLowerCase().includes(wanted));
  const stateOf = (ref: string) => {
    const run = latestRun(runs ?? [], ref);
    if (run) return t(`run.${run.status}`);
    return t(assigned.some((agent) => agent.agentRef === ref) ? 'assigned' : 'free');
  };
  const sections = [
    { id: 'leads', title: t('leads'), rows: matching.filter(({ area }) => area !== null) },
    { id: 'others', title: t('others'), rows: matching.filter(({ area }) => area === null) },
  ];
  return (
    <section className={styles.panel} aria-label={t('title')} data-testid="session-agent-picker">
      <h3>{t('title')}</h3>
      <p className={styles.hint}>{t('intro')}</p>
      {options.length >= SEARCH_FROM && <input className="ui-input" type="search" value={query} aria-label={t('search')} placeholder={t('search')} onChange={(event) => setQuery(event.target.value)} />}
      {sections.filter(({ rows }) => rows.length > 0).map(({ id, title, rows }) => (
        <div key={id}>
          <h4 className={styles.section}>{title}</h4>
          <ul className={styles.rows}>
            {rows.map((option) => (
              <li key={option.ref}>
                <button type="button" className={styles.agentRow} onClick={() => onPick(option.ref)}>
                  <AgentIcon agentRef={option.ref} name={option.name} />
                  <span className={styles.agentName}>
                    <strong>{option.name}</strong>
                    <small>{[option.area && t(`area.${option.area}`), option.role].filter(Boolean).join(' · ')}</small>
                  </span>
                  <span className={styles.state}>{stateOf(option.ref)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {matching.length === 0 && <p role="status" className={styles.hint}>{t('none')}</p>}
    </section>
  );
}
