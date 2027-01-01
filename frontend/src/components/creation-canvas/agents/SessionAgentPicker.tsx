import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { latestRun } from '@/lib/sessionAgents/runSteps';
import { pickerGroups, type SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import { useSessionRuns } from '@/lib/sessionAgents/sessionRuns';
import { useUnfinishedAgent } from '@/lib/sessionAgents/unfinishedAgents';
import type { SessionAgent } from '@/lib/sessionAgentsApi';
import { AgentIcon } from './AgentIcon';
import { NewAgentForm } from './NewAgentForm';
import styles from './sessionAgents.module.css';

/** Below this, the whole list is quicker to read than to search. */
const SEARCH_FROM = 13;

interface SessionAgentPickerProps {
  sessionId: string;
  options: readonly SessionAgentOption[];
  assigned: readonly SessionAgent[];
  /** Whether this person may make an agent and give it a job here. */
  canCreate: boolean;
  onPick: (agentRef: string) => void;
}

/** Every agent that can work in the session: the areas' leads, the workspace's own, then the specialists, each with its area and what it is doing. */
export function SessionAgentPicker({ sessionId, options, assigned, canCreate, onPick }: SessionAgentPickerProps) {
  const t = useTranslations('sessionAgents.picker');
  const tCreate = useTranslations('sessionAgents.create');
  const { runs } = useSessionRuns(sessionId);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  // While an agent is made, opening another one would close the form over it.
  const [busy, setBusy] = useState(false);
  const made = useUnfinishedAgent(sessionId);
  // Made here and still without a job: opening the form again goes on with it instead of making a second one.
  const unfinished = made && !assigned.some(({ agentRef }) => agentRef === made.option.ref) ? made : null;
  const wanted = query.trim().toLowerCase();
  const matching = options.filter(({ name, role }) => !wanted || `${name} ${role ?? ''}`.toLowerCase().includes(wanted));
  const stateOf = (ref: string) => {
    const run = latestRun(runs ?? [], ref);
    if (run) return t(`run.${run.status}`);
    return t(assigned.some((agent) => agent.agentRef === ref) ? 'assigned' : 'free');
  };
  const areaOf = ({ area, lead }: SessionAgentOption) => (area ? t(`${lead ? 'area' : 'section'}.${area}`) : t('noArea'));
  return (
    <section className={styles.panel} aria-label={t('title')} data-testid="session-agent-picker">
      <div className={styles.head}>
        <h3>{t('title')}</h3>
        {canCreate && !creating && <Button size="lg" onClick={() => setCreating(true)}>{tCreate('title')}</Button>}
      </div>
      <p className={styles.hint}>{t('intro')}</p>
      {creating && <NewAgentForm sessionId={sessionId} unfinished={unfinished} onBusy={setBusy} onDone={onPick} onCancel={() => setCreating(false)} />}
      {!creating && unfinished && <p role="status" className={styles.hint}>{tCreate('kept', { name: unfinished.option.name })}</p>}
      {options.length >= SEARCH_FROM && <input className="ui-input" type="search" value={query} aria-label={t('search')} placeholder={t('search')} onChange={(event) => setQuery(event.target.value)} />}
      {pickerGroups(matching).map(({ group, options: rows }) => (
        <section key={group} aria-label={t(`group.${group}`)}>
          <h4 className={styles.section}>{t(`group.${group}`)}</h4>
          <ul className={styles.rows}>
            {rows.map((option) => (
              <li key={option.ref}>
                <button type="button" className={styles.agentRow} disabled={busy} onClick={() => onPick(option.ref)}>
                  <AgentIcon agentRef={option.ref} name={option.name} />
                  <span className={styles.agentName}>
                    <strong>{option.name}</strong>
                    <small>{[areaOf(option), option.role].filter(Boolean).join(' · ')}</small>
                  </span>
                  <span className={styles.state}>{stateOf(option.ref)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {matching.length === 0 && <p role="status" className={styles.hint}>{t('none')}</p>}
    </section>
  );
}
