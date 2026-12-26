import { useTranslations } from 'next-intl';
import { Select } from '@/components/Select';
import { useLlmModels } from '@/lib/useLlmModels';
import { formatPricePerMillion } from '@/lib/modelCatalog';

/**
 * ModelSelect — the ONE picker that merges the tenant's named "LLM" configs
 * (migration 0211, selected by their `tenant_model:<slug>` ref) with the gateway
 * model pool. Reused by the run picker, the cloud-agent base-model field, and the
 * Designer Brain so every surface shows the same list and a tenant LLM is
 * selectable everywhere. The option-list composition lives here only — consumers
 * pass value/onChange and styling, never re-build the list.
 */
export interface ModelSelectProps {
  value: string;
  onChange: (value: string) => void;
  /** 'coding' restricts the pool to the curated tool-calling subset (cloud-agent
   *  runs pin one model for the whole loop); 'all' uses the full plan pool. */
  variant?: 'all' | 'coding';
  /** Render a leading "default" option (value ''). */
  includeDefault?: boolean;
  defaultLabel?: string;
  /** Keep a previously-saved model selectable even if it's no longer in the current
   *  plan list (so opening an existing config never silently drops its model). */
  preserveValue?: string;
  style?: React.CSSProperties;
  title?: string;
  disabled?: boolean;
}

export function ModelSelect({
  value,
  onChange,
  variant = 'all',
  includeDefault = true,
  defaultLabel = 'builderforce.ai (default)',
  preserveValue,
  style,
  title,
  disabled,
}: ModelSelectProps) {
  const t = useTranslations('modelSelect');
  const tList = useTranslations('chatInput');
  const { models, codingModels, tenantModels, byoModels, canUsePremiumModels, premiumModels } = useLlmModels();
  const pool = variant === 'coding' && codingModels.length > 0 ? codingModels : models;
  // Premium = any paid OpenRouter model, unlocked by billing details + a validated card.
  // The hook only populates the list when the tenant is entitled, so rendering the
  // group off `premiumModels.length` can never show a paywalled option. `useLlmModels`
  // resolves entitlement from the SAME server rule the gateway enforces, so a selection
  // offered here is always one the gateway will accept.
  //
  // The 'coding' variant pins ONE model for a whole agent tool-loop, so it must only
  // offer premium models the gateway advertises as tool-capable — a non-tool model
  // there would pin an agent to something that cannot call a single tool.
  const premiumChoices = variant === 'coding'
    ? premiumModels.filter((m) => m.supportedParameters?.includes('tools'))
    : premiumModels;
  const showPremium = canUsePremiumModels && premiumChoices.length > 0;
  const known = preserveValue
    && !pool.includes(preserveValue)
    && !byoModels.includes(preserveValue)
    && !premiumModels.some((m) => m.id === preserveValue)
    && !tenantModels.some((m) => m.ref === preserveValue);

  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} style={style} title={title} disabled={disabled}>
      {includeDefault && <option value="">{defaultLabel}</option>}
      {tenantModels.length > 0 && (
        <optgroup label={t('yourLlms')}>
          {/* One no engine can serve is listed with the reason and cannot be picked; one saved earlier still shows. */}
          {tenantModels.map((m) => (
            <option key={m.id} value={m.ref} disabled={!!m.unavailableReason}>
              {m.unavailableReason ? `${m.name} · ${tList('localReasonArchitecture')}` : m.name}
            </option>
          ))}
        </optgroup>
      )}
      {/* Models the tenant's OWN connected providers (BYO) can serve — the model
          choices follow the connected providers, and run on the tenant's account. */}
      {byoModels.length > 0 && (
        <optgroup label={t('connectedProviders')}>
          {byoModels.map((m) => <option key={m} value={m}>{m}</option>)}
        </optgroup>
      )}
      {pool.length > 0 && (
        <optgroup label={t('models')}>
          {pool.map((m) => <option key={m} value={m}>{m}</option>)}
        </optgroup>
      )}
      {/* Premium — any paid OpenRouter model, paid for from the workspace's AI credits at the
          model's price. Only rendered with a validated billing profile/card;
          everyone else gets the unlock CTA from PremiumModelUnlock. */}
      {showPremium && (
        <optgroup label={t('premiumModels')}>
          {premiumChoices.map((m) => (
            <option key={m.id} value={m.id}>
              {t('premiumOption', { name: m.name, price: formatPricePerMillion(m.pricing.prompt) })}
            </option>
          ))}
        </optgroup>
      )}
      {known && preserveValue && <option value={preserveValue}>{t('current', { model: preserveValue })}</option>}
    </Select>
  );
}
