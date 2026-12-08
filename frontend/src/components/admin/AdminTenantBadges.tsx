import { useTranslations } from 'next-intl';
import type { AdminPlanState, AdminTenant } from '@/lib/adminApi';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { usePlanName } from '@/lib/usePlanName';
import { useAdminFormat } from '@/components/admin/adminShared';
import { useOpenTenantDetail } from '@/components/admin/tenantDetail/useOpenTenantDetail';

/**
 * A workspace's plan as every admin directory shows it: the tier (labelled by the
 * shared `common.plan.*` copy), then paid / trial / legacy-limits markers. Reads
 * only the API's canonical `effectivePlan` / `isPaid` / `isTrialing` / `legacyLimits`
 * — no panel re-derives "paid" from the stored plan.
 */
export function PlanStateBadges({ state }: { state: Pick<AdminPlanState, 'effectivePlan' | 'isPaid'> & Partial<AdminPlanState> }) {
  const t = useTranslations('admin');
  const planName = usePlanName();
  const { fmtDate } = useAdminFormat();
  return (
    <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
      <span className={`badge ${state.isPaid ? 'badge-success' : 'badge-neutral'}`}>{planName(state.effectivePlan)}</span>
      {state.isPaid && <span className="badge badge-success">{t('tenants.paid')}</span>}
      {state.isTrialing && (
        <span className="badge badge-warning">
          {state.trialEndsAt ? t('tenants.trialEnds', { date: fmtDate(state.trialEndsAt) }) : t('tenants.trialing')}
        </span>
      )}
      {state.legacyLimits && <span className="badge badge-neutral" title={t('tenants.legacyLimitsHint')}>{t('tenants.legacyLimits')}</span>}
    </span>
  );
}

/** The two prepaid balances: API wallet (cents) and AI credits. */
export function WalletBalances({ tenant }: { tenant: Pick<AdminTenant, 'apiWalletBalanceCents' | 'aiCreditsBalance'> }) {
  const t = useTranslations('admin');
  const { formatCents, formatCredits } = useMoneyFormat();
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', fontSize: 12 }}>
      <span>{t('tenants.apiWallet', { amount: formatCents(tenant.apiWalletBalanceCents ?? 0) })}</span>
      <span className="text-muted">{t('tenants.aiCredits', { amount: formatCredits(tenant.aiCreditsBalance ?? 0) })}</span>
    </span>
  );
}

/** Opens the workspace detail drawer over the current panel. */
export function TenantDetailsButton({ tenantId }: { tenantId: number }) {
  const t = useTranslations('admin');
  const openTenantDetail = useOpenTenantDetail();
  return (
    <button
      type="button"
      className="btn-ghost"
      onClick={(event) => { event.stopPropagation(); openTenantDetail(tenantId); }}
    >
      {t('common.details')}
    </button>
  );
}
