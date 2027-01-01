import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { AGENT_AREAS, type AgentArea } from '@builderforce/agent-world/identity';
import { Select } from '@/components/Select';
import { Button, LabelField, TextAreaField, TextField } from '@/components/ui';
import { useErrorText } from '@/i18n/useErrorMessage';
import { createCloudAgent } from '@/lib/api';
import { assignSessionAgent } from '@/lib/sessionAgents/assignAgent';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import { forgetUnfinishedAgent, keepUnfinishedAgent, type MadeAgent } from '@/lib/sessionAgents/unfinishedAgents';
import { invalidateTeamRoster } from '@/lib/team/useTeamRoster';
import styles from './sessionAgents.module.css';

const NAME_MAX = 40;
const DOES_MAX = 120;

interface NewAgentFormProps {
  sessionId: string;
  /** Made for this session before, and still without its job: the form goes on with it. */
  unfinished?: MadeAgent | null;
  /** The new agent is being made and given its job. */
  onBusy?: (busy: boolean) => void;
  /** The new agent, by its ref: it exists and has its job here. */
  onDone: (agentRef: string) => void;
  onCancel: () => void;
}

/** A new agent for the workspace, given its first job in this session: its name, what it does and the area it works for. */
export function NewAgentForm({ sessionId, unfinished = null, onBusy, onDone, onCancel }: NewAgentFormProps) {
  const t = useTranslations('sessionAgents');
  const errorText = useErrorText();
  const id = useId();
  const [name, setName] = useState(unfinished?.option.name ?? '');
  const [does, setDoes] = useState(unfinished?.does ?? '');
  const [area, setArea] = useState<AgentArea>(unfinished?.option.area ?? AGENT_AREAS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Made, but not given its job yet: pressing again must not make a second one. */
  const [made, setMade] = useState<SessionAgentOption | null>(unfinished?.option ?? null);
  const ready = name.trim() !== '' && does.trim() !== '' && !busy;

  const make = async (): Promise<SessionAgentOption> => {
    const agent = await createCloudAgent({ name: name.trim(), bio: does.trim(), area });
    invalidateTeamRoster();
    const option: SessionAgentOption = { kind: 'workforce', ref: agent.id, name: agent.name, role: null, area };
    setMade(option);
    // Kept outside the form: it may have closed by now.
    keepUnfinishedAgent(sessionId, { option, does: does.trim() });
    return option;
  };
  const working = (now: boolean) => { setBusy(now); onBusy?.(now); };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    working(true);
    setError(null);
    let option = made;
    try {
      option ??= await make();
      await assignSessionAgent(sessionId, option, does.trim());
      forgetUnfinishedAgent(sessionId);
      onDone(option.ref);
    } catch (reason) {
      // error-logging: the API client has reported the failed request; the form says which step failed and why, and keeps what was typed.
      const why = errorText(reason);
      setError(option ? t('assign.failed', { name: option.name, reason: why }) : t('create.failed', { reason: why }));
    } finally {
      working(false);
    }
  };

  return (
    <form className={styles.newAgent} aria-label={t('create.title')} onSubmit={(event) => void submit(event)}>
      <TextField id={`${id}-name`} label={t('create.name')} placeholder={t('create.namePlaceholder')} value={name} maxLength={NAME_MAX} required disabled={busy || made !== null} onChange={(event) => setName(event.target.value)} />
      <TextAreaField id={`${id}-does`} rows={3} label={t('create.does')} value={does} maxLength={DOES_MAX} required disabled={busy} onChange={(event) => setDoes(event.target.value)} />
      <LabelField label={t('create.area')}>
        <Select className={styles.select} aria-label={t('create.area')} value={area} disabled={busy || made !== null} onChange={(event) => setArea(event.target.value as AgentArea)}>
          {AGENT_AREAS.map((option) => <option key={option} value={option}>{t(`picker.section.${option}`)}</option>)}
        </Select>
      </LabelField>
      {error && <p role="alert" className={styles.bad}>{error}</p>}
      <div className={styles.formActions}>
        <Button type="submit" size="lg" variant="primary" disabled={!ready}>{t(busy ? 'create.creating' : 'create.submit')}</Button>
        <Button type="button" size="lg" variant="ghost" disabled={busy} onClick={onCancel}>{t('create.cancel')}</Button>
      </div>
    </form>
  );
}
