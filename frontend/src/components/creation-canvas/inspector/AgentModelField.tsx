import { useTranslations } from 'next-intl';
import { ModelSelect } from '@/components/llm/ModelSelect';

/** The stored value for "no model of its own": the agent uses the workspace's default. */
export const AGENT_MODEL_AUTO = 'auto';

/**
 * An agent card's model picker. The options are the app's real model catalog (`ModelSelect`, the same
 * picker the run and cloud-agent forms use), never a hard-coded list; the leading option is the
 * workspace default, stored as 'auto'.
 */
export function AgentModelField({ value, onChange }: { value: unknown; onChange: (model: string) => void }) {
  const t = useTranslations('creationCanvas');
  const stored = typeof value === 'string' && value.trim() !== '' ? value : AGENT_MODEL_AUTO;
  return (
    <label>{t('agentModel')}
      <ModelSelect
        value={stored === AGENT_MODEL_AUTO ? '' : stored}
        onChange={(model) => onChange(model === '' ? AGENT_MODEL_AUTO : model)}
        defaultLabel={t('modelAuto')}
        preserveValue={stored === AGENT_MODEL_AUTO ? undefined : stored}
      />
    </label>
  );
}
