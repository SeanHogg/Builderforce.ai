import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { workStatus, type AgentFacts, type WorkStatus } from '@/lib/sessionAgents/agentSteps';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import { AgentIcon } from './AgentIcon';
import type { DutyState } from './useAgentDuty';
import styles from './sessionAgents.module.css';

interface AgentPanelHeadProps {
  option: SessionAgentOption;
  facts: AgentFacts;
  dutyState: DutyState;
  /** Its result is being checked from this panel. */
  reviewing: boolean;
  /** How its run ended will never be stored. */
  lost: boolean;
  canEdit: boolean;
  onBack: () => void;
}

/** Who the agent is, and in one line how its work stands. */
export function AgentPanelHead({ option: { name, ref, role }, facts, dutyState, reviewing, lost, canEdit, onBack }: AgentPanelHeadProps) {
  const t = useTranslations('sessionAgents');
  const status: WorkStatus | null = reviewing ? 'checking' : lost && !facts.starting ? 'unsaved' : workStatus(facts);
  const undescribed = dutyState === 'saved' && !facts.hasInstructions;
  const statusText = () => {
    // Assigned, and nothing said yet about what it does here.
    if (!status) return undescribed ? t('save.empty') : t(`save.state.${dutyState}`);
    // "Your answer" is said only to somebody who may give it.
    return status === 'waiting' && !canEdit ? t('changes.waitingOthers', { count: facts.waiting ?? 0 }) : t(`panel.status.${status}`);
  };
  return (
    <header className={styles.head}>
      <IconBar label={t('panel.navigation')} mode="actions" value={null} onPick={onBack} items={[{ id: 'back', label: t('panel.back'), icon: 'chevron-left' }]} />
      <AgentIcon agentRef={ref} name={name} />
      <h3>{name}{role && <small>{role}</small>}</h3>
      <span role="status" className={styles.state} data-state={status ?? (undescribed ? 'new' : dutyState)}>{statusText()}</span>
    </header>
  );
}
