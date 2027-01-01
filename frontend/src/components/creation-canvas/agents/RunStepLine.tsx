import { useTranslations } from 'next-intl';
import { Icon } from '@builderforce/design-system/react';
import { isCanvasAgentToolKey } from '@builderforce/creation-canvas-contract';
import { toolLabelKey } from '@/lib/sessionAgents/agentDuty';
import { RUN_STEP_TOOLS } from '@builderforce/agent-workforce/session-run/contract';
import { objectsOfStep } from '@/lib/sessionAgents/runSteps';
import type { SessionAgentRunStep } from '@/lib/sessionAgentsApi';
import styles from './sessionAgents.module.css';

/** The name of a board object, or null when it is not on the board any more. */
export type ObjectNameOf = (objectId: string) => string | null;

/** The host reports a service as `<name>: <state>`, in the words its evidence is checked in. */
const serviceName = (title: string) => title.replace(/: (live|failed)$/, '');

/** One thing a run did, in the reader's language: what, to which object, and why not when it was refused. */
export function RunStepLine({ step, nameOf }: { step: SessionAgentRunStep; nameOf: ObjectNameOf }) {
  const t = useTranslations('sessionAgents.step');
  const tTool = useTranslations('sessionAgents.access.tool');
  const names = objectsOfStep(step).map((id) => nameOf(id) ?? t('goneObject'));
  const text = () => {
    if (step.tool === RUN_STEP_TOOLS.service) return t(step.ok ? 'serviceUp' : 'serviceDown', { name: serviceName(step.title) });
    if (step.tool === RUN_STEP_TOOLS.message) return t('message', { text: step.title });
    if (step.tool === RUN_STEP_TOOLS.unread) return t('messageUnread', { text: step.title });
    if (step.type === 'canvas' && step.tool && isCanvasAgentToolKey(step.tool)) return tTool(toolLabelKey(step.tool) as 'objects_add');
    return step.title;
  };
  // A canvas call that worked keeps its raw arguments as the detail: for a check, not for reading.
  const detail = step.ok && step.type === 'canvas' ? null : step.detail;
  return (
    <li className={styles.step} data-ok={step.ok}>
      <Icon name={step.ok ? (step.type === 'note' ? 'message' : 'check') : 'warning'} size={16} />
      <span>
        <span>{text()}</span>
        {names.length > 0 && <strong> {names.join(', ')}</strong>}
        {!step.ok && step.tool !== RUN_STEP_TOOLS.unread && <span className={styles.bad}> {t('refused')}</span>}
        {detail && detail !== step.title && <span className={styles.stepDetail}>{detail}</span>}
      </span>
    </li>
  );
}
