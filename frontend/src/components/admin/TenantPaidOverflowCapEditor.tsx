import { useTranslations } from 'next-intl';
import { millicentsToUsdInput, usdToMillicents } from '@builderforce/spend-contract';
import { adminApi } from '@/lib/adminApi';
import { TenantIntegerOverrideEditor } from './TenantIntegerOverrideEditor';

/**
 * Superadmin override for a tenant's daily FUNDED paid-overflow ceiling.
 * Stored in MILLICENTS (1/100000 USD); presented in dollars.
 *   null → plan default (free $0.50/day · pro unlimited) · -1 → unlimited · >= 0 → millicents/day.
 * Thin config over the shared {@link TenantIntegerOverrideEditor}.
 */

interface Props {
  tenantId: number;
  value: number | null;
  onChange: (next: number | null) => void;
}

export function TenantPaidOverflowCapEditor({ tenantId, value, onChange }: Props) {
  const t = useTranslations('admin');
  return (
    <TenantIntegerOverrideEditor
      tenantId={tenantId}
      value={value}
      onChange={onChange}
      config={{
        label: t('tenants.overflowCap.label'),
        fieldKey: 'pofc',
        summary: (v) =>
          v === null ? t('tenants.overflowCap.summaryPlanDefault')
          : v === -1 ? t('tenants.overflowCap.summaryUnlimited')
          : t('tenants.overflowCap.summaryCustom', { value: millicentsToUsdInput(v) }),
        toInput: (stored) => millicentsToUsdInput(stored),
        fromInput: (input) => {
          const dollars = Number(input);
          if (!Number.isFinite(dollars) || dollars < 0) return null;
          return usdToMillicents(dollars);
        },
        customPrefix: '$',
        customSuffix: t('tenants.overflowCap.suffix'),
        placeholder: t('tenants.overflowCap.placeholder'),
        step: 0.25,
        save: async (id, next) => (await adminApi.setTenantPaidOverflowCap(id, next)).paidOverflowDailyCap,
      }}
    />
  );
}
