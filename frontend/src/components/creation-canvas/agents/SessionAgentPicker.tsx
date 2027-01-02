import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { pickerGroups, type SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import { useUnfinishedAgent } from '@/lib/sessionAgents/unfinishedAgents';
import type { SessionAgent } from '@/lib/sessionAgentsApi';
import { NewAgentForm } from './NewAgentForm';
import { SessionAgentRow } from './SessionAgentRow';
import styles from './sessionAgents.module.css';

/** Below this, the whole list is quicker to read than to search. */
const SEARCH_FROM = 13;

interface SessionAgentPickerProps {
  sessionId: string;
  options: readonly SessionAgentOption[];
  assigned: readonly SessionAgent[];
  /** Whether this person may make an agent and give it a job here. */
  canCreate: boolean;
  /** One is being assigned now. */
  busy?: boolean;
  /** Why the last one was not assigned. */
  problem?: string | null;
  onPick: (agentRef: string) => void;
  /** Back to the agents that work here. Absent: nobody does yet. */
  onBack?: () => void;
}

/** Assign an agent: every one that does not work in the session yet. The areas' leads, the workspace's own, then the specialists. */
export function SessionAgentPicker({ sessionId, options, assigned, canCreate, busy = false, problem = null, onPick, onBack }: SessionAgentPickerProps) {
  const t = useTranslations('sessionAgents.picker');
  const tCreate = useTranslations('sessionAgents.create');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  // While an agent is made, opening another one would close the form over it.
  const [making, setMaking] = useState(false);
  const made = useUnfinishedAgent(sessionId);
  const here = new Set(assigned.map(({ agentRef }) => agentRef));
  // Made here and still without a job: opening the form again goes on with it instead of making a second one.
  const unfinished = made && !here.has(made.option.ref) ? made : null;
  const free = options.filter(({ ref }) => !here.has(ref));
  const wanted = query.trim().toLowerCase();
  const matching = free.filter(({ name, role }) => !wanted || `${name} ${role ?? ''}`.toLowerCase().includes(wanted));
  const dutyOf = ({ area, lead, builtin, role }: SessionAgentOption) => {
    if (role) return role;
    if (!area) return '';
    return lead ? t(`area.${area}`) : t(builtin ? 'duty.builtin' : 'duty.own', { area: t(`section.${area}`) });
  };
  return (
    <section className={styles.panel} aria-label={t('title')} data-testid="session-agent-picker">
      <div className={styles.head}>
        {onBack && <Button size="lg" variant="ghost" disabled={making} onClick={onBack}>{t('back')}</Button>}
        <h3>{t('title')}</h3>
        {canCreate && !creating && <Button size="lg" onClick={() => setCreating(true)}>{tCreate('title')}</Button>}
      </div>
      {!onBack && canCreate && <p className={styles.hint}>{t('empty')}</p>}
      {problem && <p role="alert" className={styles.bad}>{problem}</p>}
      {creating && <NewAgentForm sessionId={sessionId} unfinished={unfinished} onBusy={setMaking} onDone={onPick} onCancel={() => setCreating(false)} />}
      {!creating && unfinished && <p role="status" className={styles.hint}>{tCreate('kept', { name: unfinished.option.name })}</p>}
      {free.length >= SEARCH_FROM && <input className="ui-input" type="search" value={query} aria-label={t('search')} placeholder={t('search')} onChange={(event) => setQuery(event.target.value)} />}
      {pickerGroups(matching).map(({ group, options: rows }) => (
        <section key={group} aria-label={t(`group.${group}`)}>
          <h4 className={styles.section}>{t(`group.${group}`)}</h4>
          <ul className={styles.rows}>
            {rows.map((option) => <SessionAgentRow key={option.ref} option={option} small={dutyOf(option)} disabled={busy || making} onPick={onPick} />)}
          </ul>
        </section>
      ))}
      {matching.length === 0 && <p role="status" className={styles.hint}>{t('none')}</p>}
    </section>
  );
}
