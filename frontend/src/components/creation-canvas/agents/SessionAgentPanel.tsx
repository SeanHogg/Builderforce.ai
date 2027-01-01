import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { useConfirm } from '@/components/ConfirmProvider';
import { Button } from '@/components/ui';
import { useErrorText } from '@/i18n/useErrorMessage';
import { AGENT_STEPS, BUSY_ACTIONS, nextAction, stepAt, type AgentFacts, type AgentStep, type NextAction } from '@/lib/sessionAgents/agentSteps';
import { isOpenRun } from '@/lib/sessionAgents/runSteps';
import { reviewSessionRun, startSessionAgent } from '@/lib/sessionAgents/sessionAgentHost';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import type { SessionAgent } from '@/lib/sessionAgentsApi';
import type { BoardObjectName } from './AgentAccessFields';
import { AgentDutyForm } from './AgentDutyForm';
import { AgentIcon } from './AgentIcon';
import { AgentRunPane } from './AgentRunPane';
import { AgentSaveSummary } from './AgentSaveSummary';
import { AgentValidatePane } from './AgentValidatePane';
import { AgentWatchPane } from './AgentWatchPane';
import { useAgentDuty } from './useAgentDuty';
import { useAgentRunState } from './useAgentRunState';
import { useBoardObjectNames } from './useBoardObjectNames';
import styles from './sessionAgents.module.css';

const STEP_ICON: Record<AgentStep, string> = { describe: 'edit', save: 'archive', run: 'play', watch: 'eye', validate: 'check-square' };
/** What is on screen while the next thing to do is a step: saving is done from the form it saves. */
const bodyOf = (step: AgentStep): AgentStep => (step === 'save' ? 'describe' : step);

interface SessionAgentPanelProps {
  sessionId: string;
  option: SessionAgentOption;
  assigned: SessionAgent | undefined;
  objects: readonly BoardObjectName[];
  app: SessionAppRuntime;
  canEdit: boolean;
  onBack: () => void;
}

/**
 * One agent's work in a session, from saying what it does to seeing it checked: Describe, Save, Run, Watch, Validate. The
 * highlighted button is always the next thing to do and says what it does. Mount it once per agent (`key`).
 */
export function SessionAgentPanel({ sessionId, option, assigned, objects, app, canEdit, onBack }: SessionAgentPanelProps) {
  const t = useTranslations('sessionAgents');
  const errorText = useErrorText();
  const confirm = useConfirm();
  const { name, ref } = option;
  const duty = useAgentDuty(sessionId, option, assigned);
  const run = useAgentRunState(sessionId, ref, app);
  /** The step a person chose to look at; null follows the work. */
  const [picked, setPicked] = useState<AgentStep | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const instructions = useRef<HTMLTextAreaElement>(null);

  const facts: AgentFacts = {
    ...run.facts,
    hasInstructions: duty.duty.instructions.trim() !== '',
    saved: duty.state === 'saved',
    saving: duty.state === 'saving',
    savedAt: duty.stored?.updatedAt ?? null,
  };
  const shown = picked ?? bodyOf(stepAt(facts));
  const action = reviewing ? 'checking' : nextAction(facts, shown);
  // "Describe" pressed from another step: the form is drawn first, then takes the focus.
  const focusForm = useRef(false);
  useEffect(() => {
    if (!focusForm.current) return;
    focusForm.current = false;
    instructions.current?.focus();
  }, [shown]);
  const nameOf = useBoardObjectNames(objects);

  const start = async () => {
    // The run step stays on screen while it starts, and when it could not: it says why.
    setPicked('run');
    if (await startSessionAgent(sessionId, ref, app)) setPicked(null);
  };
  const review = async () => {
    if (!facts.run) return;
    setReviewing(true);
    setReviewError(null);
    try {
      await reviewSessionRun(sessionId, facts.run.id);
    } catch (error) {
      // error-logging: the API client has reported the failed request; its reason is shown here.
      setReviewError(errorText(error));
    } finally {
      setReviewing(false);
    }
  };
  const describe = () => {
    focusForm.current = instructions.current === null;
    setPicked('describe');
    instructions.current?.focus();
  };
  const DO: Partial<Record<NextAction, () => unknown>> = {
    describe, addCriteria: describe,
    save: async () => { if (await duty.save()) setPicked(null); },
    openApp: app.open,
    startApp: start, run: start, runAgain: start,
    watch: () => setPicked('watch'),
    seeResult: () => setPicked('validate'),
    check: review,
  };
  const remove = async () => {
    if (!(await confirm({ message: t('danger.confirm', { name }), confirmLabel: t('danger.remove'), destructive: true }))) return;
    if (await duty.remove()) onBack();
  };

  const body: Record<AgentStep, () => ReactNode> = {
    describe: () => <AgentDutyForm name={name} duty={duty.duty} objects={objects} disabled={!canEdit || facts.saving} instructionsRef={instructions} onChange={(patch) => { setPicked('describe'); duty.change(patch); }} />,
    save: () => <AgentSaveSummary name={name} duty={duty.duty} state={duty.state} />,
    run: () => <AgentRunPane sessionId={sessionId} name={name} app={facts.app} start={run.start} canSchedule={canEdit && duty.state === 'saved'} />,
    watch: () => <AgentWatchPane sessionId={sessionId} name={name} run={run.detail} nameOf={nameOf} canControl={canEdit} />,
    validate: () => <AgentValidatePane name={name} run={run.detail} checking={action === 'checking'} nameOf={nameOf} />,
  };
  const open = facts.run !== null && isOpenRun(facts.run);
  // Where the work stands is known once its runs have been read: until then no button could say the right thing.
  if (run.loading) return <p role="status" className={styles.hint}>{t('loading')}</p>;

  return (
    <section className={styles.panel} aria-label={t('panel.label', { name })} data-testid="session-agent-panel">
      <header className={styles.head}>
        <IconBar label={t('panel.navigation')} mode="actions" value={null} onPick={onBack} items={[{ id: 'back', label: t('panel.back'), icon: 'chevron-left' }]} />
        <AgentIcon agentRef={ref} name={name} />
        <h3>{name}{option.role && <small>{option.role}</small>}</h3>
        <span role="status" className={styles.state} data-state={duty.state}>{t(`save.state.${duty.state}`)}</span>
      </header>
      <IconBar
        label={t('panel.steps')} mode="tabs" value={shown} onPick={(id) => setPicked(id as AgentStep)}
        items={AGENT_STEPS.map((step) => ({ id: step, label: t(`panel.step.${step}`), icon: STEP_ICON[step] }))}
      />
      {canEdit
        ? <Button variant="primary" size="lg" block className={styles.next} data-testid="session-agent-next" loading={BUSY_ACTIONS.has(action)} onClick={() => void DO[action]?.()}>{t(`next.${action}`, { name })}</Button>
        : <p className={styles.hint}>{t('panel.viewOnly')}</p>}
      {duty.error && <p role="alert" className={styles.bad}>{t('save.failed', { reason: duty.error })}</p>}
      {reviewError && <p role="alert" className={styles.bad}>{t('validate.failed', { reason: reviewError })}</p>}
      {run.failed && <p role="alert" className={styles.bad}>{t('panel.stale')}</p>}
      <div role="tabpanel" aria-label={t(`panel.step.${shown}`)}>{body[shown]()}</div>
      {canEdit && duty.stored && (
        <details className={styles.danger}>
          <summary>{t('danger.title')}</summary>
          <p className={styles.hint}>{t(open ? 'danger.running' : 'danger.hint', { name })}</p>
          <Button variant="danger" size="lg" disabled={open || facts.saving} onClick={() => void remove()}>{t('danger.remove')}</Button>
        </details>
      )}
    </section>
  );
}
