import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { Button } from '@/components/ui';
import { useErrorText } from '@/i18n/useErrorMessage';
import { objectBeingTouched } from '@/lib/sessionAgents/runSteps';
import { steerSessionRun, stopSessionRun } from '@/lib/sessionAgents/sessionAgentHost';
import type { SessionAgentRunDetail } from '@/lib/sessionAgentsApi';
import { AgentRunChanges, type WaitingChanges } from './AgentRunChanges';
import { RunStepLine, type ObjectNameOf } from './RunStepLine';
import styles from './sessionAgents.module.css';

/** The newest steps are the ones being watched; the run keeps them all. */
const STEPS_SHOWN = 60;
const MESSAGE_MAX = 4_000;

interface AgentWatchPaneProps {
  sessionId: string;
  name: string;
  /** Null: nothing ran yet, or it is being read. */
  run: SessionAgentRunDetail | null;
  nameOf: ObjectNameOf;
  canControl: boolean;
  waiting: WaitingChanges;
  /** It finished, and the API does not know: what the API says of it is not how it stands. */
  unsaved: boolean;
}

/** Watch: what the agent is doing now and did before, with Steer and Stop acting on the real run. */
export function AgentWatchPane({ sessionId, name, run, nameOf, canControl, waiting, unsaved }: AgentWatchPaneProps) {
  const t = useTranslations('sessionAgents.watch');
  const errorText = useErrorText();
  const [steering, setSteering] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null);
  if (!run) return <p className={styles.hint}>{t('nothing', { name })}</p>;

  /** Say what really happened: done only once the API has taken it. */
  const control = async (action: () => Promise<void>, done: string): Promise<boolean> => {
    setBusy(true);
    setOutcome(null);
    try {
      await action();
      setOutcome({ ok: true, text: done });
      return true;
    } catch (error) {
      // error-logging: the API client has reported the failed request; its reason is shown here.
      setOutcome({ ok: false, text: t('refused', { reason: errorText(error) }) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (await control(() => steerSessionRun(sessionId, run.id, message.trim()), t('steered', { name }))) { setMessage(''); setSteering(false); }
  };
  const pick = (id: string) => {
    if (id === 'steer') setSteering((open) => !open);
    else if (!busy) void control(() => stopSessionRun(sessionId, run.id), t('stopped', { name }));
  };

  const working = run.status === 'running';
  const at = working ? objectBeingTouched(run.steps) : null;
  const steps = run.steps.filter((step) => step.type !== 'object').slice(-STEPS_SHOWN).reverse();
  return (
    <div className={styles.pane}>
      {!unsaved && (
        <p role="status" className={run.status === 'unresponsive' ? styles.bad : undefined}>
          {t(`status.${run.status}`, { name })}{at && ` ${t('at', { object: nameOf(at) ?? t('anObject') })}`}
        </p>
      )}
      <AgentRunChanges steps={run.steps} nameOf={nameOf} ended={!working && run.status !== 'unresponsive'} waiting={waiting} />
      {canControl && (working || run.status === 'unresponsive') && (
        <IconBar
          label={t('actions')} mode="actions" value={steering ? 'steer' : null} onPick={pick}
          items={[
            { id: 'steer', label: t('steer'), icon: 'message', expands: true, disabled: !working },
            { id: 'stop', label: t('stop'), icon: 'stop', disabled: busy },
          ]}
        />
      )}
      {steering && working && (
        <form className={styles.addRow} onSubmit={(event) => void send(event)}>
          <input className="ui-input" autoFocus value={message} maxLength={MESSAGE_MAX} aria-label={t('steerLabel', { name })} placeholder={t('steerPlaceholder')} onChange={(event) => setMessage(event.target.value)} />
          <Button size="lg" type="submit" disabled={busy || !message.trim()}>{t('send')}</Button>
        </form>
      )}
      {outcome && <p role={outcome.ok ? 'status' : 'alert'} className={outcome.ok ? styles.good : styles.bad}>{outcome.text}</p>}
      {steps.length > 0
        ? <ol className={styles.steps} aria-label={t('steps')}>{steps.map((step) => <RunStepLine key={step.id} step={step} nameOf={nameOf} />)}</ol>
        : <p className={styles.hint}>{t('noSteps')}</p>}
    </div>
  );
}
