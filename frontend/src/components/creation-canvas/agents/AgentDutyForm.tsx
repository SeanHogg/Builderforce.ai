import type { RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { ModelSelect } from '@/components/llm/ModelSelect';
import { LabelField, TextAreaField } from '@/components/ui';
import { isReadOnly, type AgentDuty } from '@/lib/sessionAgents/agentDuty';
import { AcceptanceFields } from './AcceptanceFields';
import { AgentAccessFields, type BoardObjectName } from './AgentAccessFields';
import styles from './sessionAgents.module.css';

const INSTRUCTIONS_MAX = 20_000;

interface AgentDutyFormProps {
  name: string;
  /** What it does for the workspace: an example of what it could do here. */
  role: string | null;
  duty: AgentDuty;
  objects: readonly BoardObjectName[];
  disabled: boolean;
  instructionsRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (patch: Partial<AgentDuty>) => void;
}

/** Describe: what the agent does in this session, what it may touch, when it is done, and the model it thinks with. */
export function AgentDutyForm({ name, role, duty, objects, disabled, instructionsRef, onChange }: AgentDutyFormProps) {
  const t = useTranslations('sessionAgents.describe');
  return (
    <fieldset className={styles.form} disabled={disabled} aria-label={t('label', { name })}>
      <TextAreaField
        ref={instructionsRef} id="session-agent-instructions" rows={4} maxLength={INSTRUCTIONS_MAX}
        label={t('instructions', { name })} placeholder={role ?? t('placeholder')} value={duty.instructions}
        onChange={(event) => onChange({ instructions: event.target.value })}
      />
      <AcceptanceFields criteria={duty.acceptance} onChange={(acceptance) => onChange({ acceptance })} />
      <AgentAccessFields access={duty.access} objects={objects} onChange={(access) => onChange({ access })} />
      {isReadOnly(duty) && <p className={styles.hint}>{t('readOnly', { name })}</p>}
      <LabelField label={t('model')}>
        {/* One model for a whole run of tool calls: only models that can call tools. */}
        <ModelSelect
          variant="coding" value={duty.model ?? ''} defaultLabel={t('modelAuto')} disabled={disabled}
          {...(duty.model ? { preserveValue: duty.model } : {})}
          onChange={(model) => onChange({ model: model || null })}
        />
      </LabelField>
    </fieldset>
  );
}
