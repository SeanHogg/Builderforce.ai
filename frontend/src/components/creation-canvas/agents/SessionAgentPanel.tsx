import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar, IconBarDanger } from '@builderforce/design-system/react';
import { useConfirm } from '@/components/ConfirmProvider';
import { Button } from '@/components/ui';
import { useErrorText } from '@/i18n/useErrorMessage';
import { useDockedBrain } from '@/lib/brain/dockedBrain';
import { mentionTokens } from '@/lib/canvas/agentMentions';
import { AGENT_STEPS, BUSY_ACTIONS, nextAction, RUN_ACTIONS, stepAt, workStatus, type AgentFacts, type AgentStep, type NextAction } from '@/lib/sessionAgents/agentSteps';
import { isOpenRun } from '@/lib/sessionAgents/runSteps';
import { reviewSessionRun, saveRunResult, startSessionAgent } from '@/lib/sessionAgents/sessionAgentHost';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { cancelStart, forgetStartFailure, startFailureOf } from '@/lib/sessionAgents/tabRuns';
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
  /** May say what the agent does here, and answer what it asks. */
  canEdit: boolean;
  /** May run it, which takes more than the right to change it. */
  canRun: boolean;
  onBack: () => void;
  /** Bring this panel back in front: starting the app put the app there. */
  onShow: () => void;
  /** Open what waits for a person's answer. */
  onAnswer: () => void;
}

/**
 * One agent's work in a session, from saying what it does to seeing it checked: Describe, Save, Run, Watch, Validate. The
 * highlighted button is always the next thing to do and says what it does. Mount it once per agent (`key`).
 */
export function SessionAgentPanel({ sessionId, option, assigned, objects, app, canEdit, canRun, onBack, onShow, onAnswer }: SessionAgentPanelProps) {
  const t = useTranslations('sessionAgents');
  const errorText = useErrorText();
  const confirm = useConfirm();
  /** The session's chat, where a task is written to the agent by name: the page's Brain, or its host's chat. */
  const chat = useDockedBrain();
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
  const status = reviewing ? 'checking' : run.lost && !facts.starting ? 'unsaved' : workStatus(facts);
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
    const appOpens = facts.app !== 'running';
    const started = await startSessionAgent(sessionId, ref, app);
    // A wait that was given up neither started nor failed: whoever gave it up is where they want to be.
    if (appOpens && (started || startFailureOf(sessionId, ref))) onShow();
    if (started) setPicked(null);
  };
  const save = async () => {
    if (!(await duty.save())) return;
    forgetStartFailure(sessionId, ref);
    setPicked(null);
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
    save,
    openApp: () => app.open(),
    ...(app.openNew && { makeApp: app.openNew }),
    startApp: start, run: start, runAgain: start,
    watch: () => setPicked('watch'),
    seeResult: () => setPicked('validate'),
    check: review, answer: onAnswer,
    saveResult: () => saveRunResult(sessionId, ref),
  };
  const remove = async () => {
    if (!(await confirm({ message: t('danger.confirm', { name }), confirmLabel: t('danger.remove'), destructive: true }))) return;
    if (await duty.remove()) onBack();
  };

  const waiting = { count: facts.waiting ?? null, onAnswer: canEdit ? onAnswer : null };
  const undescribed = duty.state === 'saved' && !facts.hasInstructions;
  const statusText = () => {
    // Assigned, and nothing said yet about what it does here.
    if (!status) return undescribed ? t('save.empty') : t(`save.state.${duty.state}`);
    // "Your answer" is said only to somebody who may give it.
    return status === 'waiting' && !canEdit ? t('changes.waitingOthers', { count: waiting.count ?? 0 }) : t(`panel.status.${status}`);
  };
  const unsaved = Boolean(facts.unsaved) || run.lost !== null;
  const body: Record<AgentStep, () => ReactNode> = {
    describe: () => <AgentDutyForm name={name} role={option.role} duty={duty.duty} objects={objects} disabled={!canEdit || facts.saving} instructionsRef={instructions} onChange={(patch) => { setPicked('describe'); duty.change(patch); }} />,
    save: () => <AgentSaveSummary name={name} duty={duty.duty} state={duty.state} />,
    run: () => <AgentRunPane sessionId={sessionId} name={name} app={facts.app} start={run.start} canSchedule={canRun && duty.state === 'saved'} />,
    watch: () => <AgentWatchPane sessionId={sessionId} name={name} run={run.detail} nameOf={nameOf} canControl={canRun} waiting={waiting} unsaved={unsaved} />,
    validate: () => <AgentValidatePane name={name} run={run.detail} checking={action === 'checking'} nameOf={nameOf} waiting={waiting} unsaved={unsaved} changedSince={facts.changedSinceCheck === true} />,
  };
  const refused = !canEdit ? t('panel.viewOnly') : !canRun && RUN_ACTIONS.has(action) ? t('panel.cannotRun', { name }) : null;
  const open = facts.run !== null && isOpenRun(facts.run);
  // Where the work stands is known once its runs have been read: until then no button could say the right thing.
  if (run.loading) return <p role="status" className={styles.hint}>{t('loading')}</p>;

  return (
    <section className={styles.panel} aria-label={t('panel.label', { name })} data-testid="session-agent-panel">
      <header className={styles.head}>
        <IconBar label={t('panel.navigation')} mode="actions" value={null} onPick={onBack} items={[{ id: 'back', label: t('panel.back'), icon: 'chevron-left' }]} />
        <AgentIcon agentRef={ref} name={name} />
        <h3>{name}{option.role && <small>{option.role}</small>}</h3>
        <span role="status" className={styles.state} data-state={status ?? (undescribed ? 'new' : duty.state)}>{statusText()}</span>
      </header>
      <IconBar
        label={t('panel.steps')} mode="tabs" value={shown} onPick={(id) => setPicked(id as AgentStep)}
        items={AGENT_STEPS.map((step) => ({ id: step, label: t(`panel.step.${step}`), icon: STEP_ICON[step] }))}
      />
      {refused === null
        ? <Button variant="primary" size="lg" block className={styles.next} data-testid="session-agent-next" loading={BUSY_ACTIONS.has(action)} disabled={DO[action] === undefined} onClick={() => void DO[action]?.()}>{t(`next.${action}`, { name })}</Button>
        : <p className={styles.hint}>{refused}</p>}
      {canEdit && chat && duty.stored && <Button size="lg" block data-testid="session-agent-task" onClick={() => chat.seedComposer(`${mentionTokens([option])} `)}>{t('panel.giveTask')}</Button>}
      {canRun && run.start.phase === 'app' && <Button size="lg" block onClick={() => cancelStart(sessionId, ref)}>{t('panel.cancelStart')}</Button>}
      {facts.unsaved === 'failed' && <p role="alert" className={styles.bad}>{t('validate.unsaved', { name })}</p>}
      {run.lost && <p role="alert" className={styles.bad}>{t('validate.lost', { name, reason: errorText(run.lost.error) })}</p>}
      {duty.error && <p role="alert" className={styles.bad}>{t('save.failed', { reason: duty.error })}</p>}
      {reviewError && <p role="alert" className={styles.bad}>{t('validate.failed', { reason: reviewError })}</p>}
      {run.failed && <p role="alert" className={styles.bad}>{t('panel.stale')}</p>}
      <div role="tabpanel" aria-label={t(`panel.step.${shown}`)}>{body[shown]()}</div>
      {canEdit && duty.stored && (
        <div className={styles.danger}>
          <IconBarDanger block label={t('danger.title')} note={t(open ? 'danger.running' : 'danger.hint', { name })}
            items={[{ id: 'remove', label: t('danger.remove'), icon: 'trash', disabled: open || facts.saving, run: () => void remove() }]} />
        </div>
      )}
    </section>
  );
}
