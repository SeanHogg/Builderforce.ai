import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { Button } from '@/components/ui';
import { AGENT_STEPS, type AgentStep } from '@/lib/sessionAgents/agentSteps';
import { isOpenRun } from '@/lib/sessionAgents/runSteps';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { cancelStart } from '@/lib/sessionAgents/tabRuns';
import type { SessionAgent } from '@/lib/sessionAgentsApi';
import type { BoardObjectName } from './AgentAccessFields';
import { AgentDutyForm } from './AgentDutyForm';
import { AgentNextButton } from './AgentNextButton';
import { AgentPanelHead } from './AgentPanelHead';
import { AgentPanelProblems } from './AgentPanelProblems';
import { AgentRemoveZone } from './AgentRemoveZone';
import { AgentRunPane } from './AgentRunPane';
import { AgentSaveSummary } from './AgentSaveSummary';
import { AgentTaskButton } from './AgentTaskButton';
import { AgentValidatePane } from './AgentValidatePane';
import { AgentWatchPane } from './AgentWatchPane';
import { useAgentDuty } from './useAgentDuty';
import { useAgentPanelWork } from './useAgentPanelWork';
import { useAgentRunState } from './useAgentRunState';
import { useBoardObjectNames } from './useBoardObjectNames';
import styles from './sessionAgents.module.css';

const STEP_ICON: Record<AgentStep, string> = { describe: 'edit', save: 'archive', run: 'play', watch: 'eye', validate: 'check-square' };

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
  const { name, ref } = option;
  const duty = useAgentDuty(sessionId, option, assigned);
  const run = useAgentRunState(sessionId, ref, app);
  const { facts, shown, action, act, look, instructions, reviewing, reviewError } = useAgentPanelWork({ sessionId, agentRef: ref, app, duty, runFacts: run.facts, onShow, onAnswer });
  const nameOf = useBoardObjectNames(objects);

  const waiting = { count: facts.waiting ?? null, onAnswer: canEdit ? onAnswer : null };
  const unsaved = Boolean(facts.unsaved) || run.lost !== null;
  const body: Record<AgentStep, () => ReactNode> = {
    describe: () => <AgentDutyForm name={name} role={option.role} duty={duty.duty} objects={objects} disabled={!canEdit || facts.saving} instructionsRef={instructions} onChange={(patch) => { look('describe'); duty.change(patch); }} />,
    save: () => <AgentSaveSummary name={name} duty={duty.duty} state={duty.state} />,
    run: () => <AgentRunPane sessionId={sessionId} name={name} app={facts.app} start={run.start} canSchedule={canRun && duty.state === 'saved'} />,
    watch: () => <AgentWatchPane sessionId={sessionId} name={name} run={run.detail} nameOf={nameOf} canControl={canRun} waiting={waiting} unsaved={unsaved} />,
    validate: () => <AgentValidatePane name={name} run={run.detail} checking={action === 'checking'} nameOf={nameOf} waiting={waiting} unsaved={unsaved} changedSince={facts.changedSinceCheck === true} />,
  };
  // Where the work stands is known once its runs have been read: until then no button could say the right thing.
  if (run.loading) return <p role="status" className={styles.hint}>{t('loading')}</p>;

  return (
    <section className={styles.panel} aria-label={t('panel.label', { name })} data-testid="session-agent-panel">
      <AgentPanelHead option={option} facts={facts} dutyState={duty.state} reviewing={reviewing} lost={run.lost !== null} canEdit={canEdit} onBack={onBack} />
      <IconBar
        label={t('panel.steps')} mode="tabs" value={shown} onPick={(id) => look(id as AgentStep)}
        items={AGENT_STEPS.map((step) => ({ id: step, label: t(`panel.step.${step}`), icon: STEP_ICON[step] }))}
      />
      <AgentNextButton name={name} action={action} act={act} canEdit={canEdit} canRun={canRun} />
      {canEdit && duty.stored && <AgentTaskButton option={option} app={app} />}
      {canRun && run.start.phase === 'app' && <Button size="lg" block onClick={() => cancelStart(sessionId, ref)}>{t('panel.cancelStart')}</Button>}
      <AgentPanelProblems name={name} notStored={facts.unsaved === 'failed'} lost={run.lost} saveError={duty.error} reviewError={reviewError} stale={run.failed} />
      <div role="tabpanel" aria-label={t(`panel.step.${shown}`)}>{body[shown]()}</div>
      {canEdit && duty.stored && (
        <AgentRemoveZone name={name} running={facts.run !== null && isOpenRun(facts.run)} saving={facts.saving} remove={duty.remove} onRemoved={onBack} />
      )}
    </section>
  );
}
