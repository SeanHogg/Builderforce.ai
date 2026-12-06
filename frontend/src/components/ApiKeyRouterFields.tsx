'use client';

import { useTranslations } from 'next-intl';
import { useLlmModels } from '@/lib/useLlmModels';
import { routerInputErrors, type RouterInputs } from '@/lib/apiKeyRouterSettings';

/**
 * The per-key router fields shared by the create form and the key editor: default baseline
 * (a model from `/llm/v1/models`), monthly budget and requests-per-minute. One component so the
 * two surfaces never drift; empty means "no override".
 */
export function ApiKeyRouterFields({
  value, onChange, disabled,
}: {
  value: RouterInputs;
  onChange: (next: RouterInputs) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('apiKeys');
  const { models } = useLlmModels();
  const errors = routerInputErrors(value);
  // A saved baseline the current list no longer carries stays selectable, so editing never drops it.
  const options = value.baseline && !models.includes(value.baseline) ? [value.baseline, ...models] : models;

  return (
    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', marginBottom: 14 }}>
      <label style={fieldStyle}>
        <span style={labelStyle}>{t('baselineLabel')}</span>
        <select
          className="ui-input"
          value={value.baseline}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, baseline: event.target.value })}
          style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}
        >
          <option value="" style={optionStyle}>{t('baselineDefault')}</option>
          {options.map((model) => <option key={model} value={model} style={optionStyle}>{model}</option>)}
        </select>
        <span style={hintStyle}>{t('baselineHint')}</span>
      </label>
      <label style={fieldStyle}>
        <span style={labelStyle}>{t('budgetLabel')}</span>
        <input
          type="text"
          inputMode="decimal"
          className="ui-input"
          value={value.budget}
          disabled={disabled}
          aria-invalid={errors.budget || undefined}
          onChange={(event) => onChange({ ...value, budget: event.target.value })}
        />
        <span style={errors.budget ? { ...hintStyle, color: 'var(--danger)' } : hintStyle}>{errors.budget ? t('budgetInvalid') : t('budgetHint')}</span>
      </label>
      <label style={fieldStyle}>
        <span style={labelStyle}>{t('rpmLabel')}</span>
        <input
          type="text"
          inputMode="numeric"
          className="ui-input"
          value={value.rpm}
          disabled={disabled}
          aria-invalid={errors.rpm || undefined}
          onChange={(event) => onChange({ ...value, rpm: event.target.value })}
        />
        <span style={errors.rpm ? { ...hintStyle, color: 'var(--danger)' } : hintStyle}>{errors.rpm ? t('rpmInvalid') : t('rpmHint')}</span>
      </label>
    </div>
  );
}

const fieldStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 };
const labelStyle: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' };
const hintStyle: React.CSSProperties = { fontSize: 11, color: 'var(--text-secondary)' };
const optionStyle: React.CSSProperties = { background: 'var(--bg-base)', color: 'var(--text-primary)' };
