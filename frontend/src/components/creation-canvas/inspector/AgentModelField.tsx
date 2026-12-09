import { useTranslations } from 'next-intl';
import { ModelSelect } from '@/components/llm/ModelSelect';
import { AGENT_MODEL_AUTO, isAutoModel } from '../agentStatus';

/**
 * An agent card's model picker. The options are the app's real model catalog (`ModelSelect`, the same
 * picker the run and cloud-agent forms use), never a hard-coded list; the leading option is the
 * workspace default, stored as 'auto'.
 */
export function AgentModelField({ value, onChange }: { value: unknown; onChange: (model: string) => void }) {
  const t = useTranslations('creationCanvas');
  const auto = isAutoModel(value);
  const stored = auto ? AGENT_MODEL_AUTO : String(value).trim();
  return (
    <label>{t('agentModel')}
      <ModelSelect
        value={auto ? '' : stored}
        onChange={(model) => onChange(model === '' ? AGENT_MODEL_AUTO : model)}
        defaultLabel={t('modelAuto')}
        preserveValue={auto ? undefined : stored}
      />
    </label>
  );
}
