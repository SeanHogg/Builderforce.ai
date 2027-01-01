import { useTranslations } from 'next-intl';
import { Icon, type IconName } from '@builderforce/design-system/react';
import { shownVerdict } from '@/lib/sessionAgents/agentSteps';
import { evidenceReader, isOpenRun } from '@/lib/sessionAgents/runSteps';
import { RUNTIME_STOPPED, STEP_LIMIT } from '@builderforce/agent-workforce/session-run/contract';
import type { RunVerdict, SessionAgentRunDetail } from '@/lib/sessionAgentsApi';
import { RunStepLine, type ObjectNameOf } from './RunStepLine';
import styles from './sessionAgents.module.css';

const VERDICT_ICON: Record<RunVerdict, IconName> = { passed: 'check', failed: 'close', not_checked: 'help' };
/** The ends this tab reports by code; any other error is shown as it was given. */
const WORDED_ERRORS = [RUNTIME_STOPPED, STEP_LIMIT] as const;

interface AgentValidatePaneProps {
  name: string;
  /** Null: nothing ran yet, or it is being read. */
  run: SessionAgentRunDetail | null;
  /** The check is on its way. */
  checking: boolean;
  nameOf: ObjectNameOf;
}

/** Validate: how the run ended, and each "done when" sentence passed, failed or not checked, with the evidence behind it. */
export function AgentValidatePane({ name, run, checking, nameOf }: AgentValidatePaneProps) {
  const t = useTranslations('sessionAgents.validate');
  if (!run) return <p className={styles.hint}>{t('nothing', { name })}</p>;
  if (isOpenRun(run)) return <p className={styles.hint}>{t('stillOpen', { name })}</p>;
  const worded = WORDED_ERRORS.find((code) => code === run.error);
  const verdicts = run.checks.map(shownVerdict);
  const evidenceOf = evidenceReader(run.steps);
  const count = (verdict: RunVerdict) => verdicts.filter((other) => other === verdict).length;
  return (
    <div className={styles.pane}>
      <p role="status">
        {t(`ended.${run.status as 'succeeded' | 'failed' | 'cancelled'}`, { name })}
        {checking ? ` ${t('checking')}` : run.checks.length > 0 && ` ${t('totals', { passed: count('passed'), failed: count('failed'), unchecked: count('not_checked') })}`}
      </p>
      {run.error && <p className={styles.bad}>{worded ? t(`error.${worded}`, { name }) : run.error}</p>}
      {run.summary && <p className={styles.summary}>{run.summary}</p>}
      {run.checks.length === 0 && <p className={styles.hint}>{t('noCriteria')}</p>}
      <ul className={styles.rows}>
        {run.checks.map((check, index) => {
          const verdict = verdicts[index]!;
          const evidence = evidenceOf(check.evidence);
          return (
            <li key={check.criterionId} className={styles.verdict} data-verdict={verdict}>
              <p><span className={styles.badge}><Icon name={VERDICT_ICON[verdict]} size={16} /> {t(`verdict.${verdict}`)}</span> {check.text}</p>
              {check.reason && <p className={styles.hint}>{check.reason}</p>}
              {evidence.length > 0 && (
                <details className={styles.more}>
                  <summary>{t('evidence', { count: evidence.length })}</summary>
                  <ul className={styles.steps}>{evidence.map((step) => <RunStepLine key={step.id} step={step} nameOf={nameOf} />)}</ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {run.review?.problem && <p className={styles.bad}>{t(`problem.${run.review.problem}`)}</p>}
      {run.review?.model && <p className={styles.hint}>{t('models', { worker: run.models.join(', '), reviewer: run.review.model })}</p>}
    </div>
  );
}
